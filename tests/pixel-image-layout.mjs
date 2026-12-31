import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { build } from 'esbuild';
import { ImageBuild } from '../dist/main/services/pixelImage/build.js';
import { createDocument, defaultColors } from '../dist/shared/pixelImage/model.js';
import { resizeDocument } from '../dist/shared/pixelImage/layers.js';
import { plane, readPixel } from '../dist/shared/pixelImage/surface.js';

const { outputFiles } = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    export * from './src/renderer/frontend/src/components/resourceEditors/image/imageUses';
    export * from './src/renderer/frontend/src/components/resourceEditors/image/ImageSession';
  ` },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const { ImageSession, layoutRemap, buildRemaps, resizeLayout, imageUses } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
const image = (folder, filename, width = 32, height = 32, mode = 'indexed16') => ({
  folder, filename, storage: 'gbaimage', revision: randomUUID(),
  document: createDocument({ folder, width, height, mode, outputProfile: 'indexed16' }, 'Test'),
});
const resize = (original, width, height, x = 0, y = 0, scale = false) => ({
  ...original, revision: randomUUID(),
  layout: resizeLayout(original, { width, height, anchorX: x, anchorY: y, scale }),
  document: resizeDocument(original.document, width, height, scale, x, y),
});

const grid = image('tilesets', 'blocks.bmp');
const id = grid.document.assetId;
const other = randomUUID();
const scene = { id: randomUUID(), _resourceType: 'scene', selectedTilesetId: id, selectedTiles: [4, 5],
  backgrounds: [{ layerId: 0, selectedTilesetId: id, tileMap: [[4,5,-1],[14,15,3]],
    tileMapTilesetIds: [[id,other,null],[null,id,id]], selectedTiles: [4] }],
  tileAnimations: [{ targetTileIndex: 5, layerId: 0, frameTileIndices: [4,5,6], frameTilesetIds: [id,other,id] }] };
const initial = { scenes: [scene], settings: {}, spriteResources: [], backgrounds: [] };
const session = new ImageSession();
const remap = (before, after, data = initial) => layoutRemap(session, before, after, data);

const wider = resize(grid, 48, 40, .5, 1);
const mapped = remap(grid, wider).scenes[0];
assert.deepEqual(mapped.backgrounds[0].tileMap, [[13,5,-1],[27,28,10]]);
assert.deepEqual(mapped.selectedTiles, [13,14]);
assert.deepEqual(mapped.backgrounds[0].selectedTiles, [13]);
assert.deepEqual(mapped.tileAnimations[0].frameTileIndices, [13,5,15]);
assert.equal(mapped.tileAnimations[0].targetTileIndex, 14);
assert.throws(() => remap(grid, resize(grid, 16, 32)), /resizeConflict/);
assert.throws(() => remap(grid, resize(grid, 40, 32, .5)), /resizeConflict/);
assert.throws(() => remap(grid, resize(grid, 64, 64, 0, 0, true)), /resizeConflict/);
assert.deepEqual(scene.backgrounds[0].tileMap, [[4,5,-1],[14,15,3]]);
const auto = image('auto-tiles', 'island.bmp');
const slots = [{ autoTileId: auto.document.assetId, tileSize: 16, parts: [null,0,2,3] }];
const mixed = { ...initial, settings: { autoTileSlots: slots }, scenes: [{ ...scene, autoTileSlots: slots,
  backgrounds: [{ ...scene.backgrounds[0], tileMapTilesetIds: [['auto-tile:' + auto.document.assetId]] }] }] };
const autoNext = remap(auto, resize(auto,64,32), mixed);
assert.deepEqual(autoNext.settings.autoTileSlots[0].parts, [null,0,4,5]);
assert.deepEqual(autoNext.scenes[0].autoTileSlots[0].parts, [null,0,4,5]);
assert.deepEqual(autoNext.scenes[0].backgrounds[0].tileMap, [[8,5,-1],[14,15,3]]);
const sheet = image('sprites', 'sub/hero.bmp');
const animation = { frames: [0, 2], canvasFrames: [{ pieces: [{ sourceX: 0, sourceY: 16, width: 16, height: 16 }] }] };
const shared = { ...initial, spriteResources: ['A','B','C'].map(name => ({
  _resourceType: 'sprite', name, id: randomUUID(), filename: sheet.filename, playerAnimations: [animation],
  playerAnimationStates: [{ animations: [animation] }], playerFrameWidth: 16, playerFrameHeight: 16,
})) };
assert.deepEqual(imageUses(sheet, undefined, shared).names, ['A','B','C']);
const enlarged = remap(sheet, resize(sheet, 48,32,1), shared);
for (const sprite of enlarged.spriteResources) {
  assert.deepEqual(sprite.playerAnimations[0].frames, [1,4]);
  assert.equal(sprite.playerAnimationStates[0].animations[0].canvasFrames[0].pieces[0].sourceX,16);
}
assert.throws(() => remap(sheet, resize(sheet,32,16), shared), /resizeConflict/);
const bg = image('backgrounds', 'room.bmp');
const backgrounds = [{ id: randomUUID(), name: 'Room', filename: bg.filename, hd: false }];
const room = { ...initial, scenes: [{ ...scene, backgrounds: [{ layerId: 1, backgroundId: backgrounds[0].id }] }], backgrounds };
assert.throws(() => remap(bg, resize(bg,24,32), room), /resizeConflict/);
assert.equal(remap(bg, resize(bg,40,32), room).backgrounds[0].imageWidth,40);
const cartridge = image('cartridge', 'label.bmp');
assert.equal(imageUses(cartridge, undefined, { ...initial, project: { cartridgeImage: cartridge.document.assetId } }).count,1);

// Check the renderer-to-build handoff. A draft can be built and discarded
// without mutating live consumers, then restored and applied explicitly.
const requests = [];
const info = { session: randomUUID(), project: 'test', recoveries: [], templates: [] };
const api = {
  onChange: () => () => {}, onError: () => () => {},
  request: async (_session, command, input) => {
    requests.push([command, input]);
    const value = command === 'info' ? info : command === 'open' ?
      { image: grid, missing: [], fingerprint: 'saved' } : command === 'apply' ? { id, filename: grid.filename } : undefined;
    return { ok: true, value };
  },
};
const disconnect = session.connect(api);
try {
  await session.load(id);
  session.focus = id;
  const item = session.focused;
  const initialHistory = session.readHistory();
  const shape = { x: 2, y: 3, width: 2, height: 2, mask: new Uint8Array([1, 1, 0, 1]) };
  const moved = { ...shape, x: 7, y: 8 };
  session.setView({ selection: shape });
  session.change({ ...grid.document }, undefined, moved);
  const moveHistory = session.readHistory();
  session.restore(initialHistory);
  assert.deepEqual(item.view.selection, shape, 'undo the first move including its mask');
  session.restore(moveHistory);
  assert.deepEqual(item.view.selection, moved);
  session.setView({ selection: undefined });
  session.change({ ...grid.document }, undefined, shape);
  const pasteHistory = session.readHistory();
  session.restore(moveHistory);
  assert.equal(item.view.selection, undefined, 'undo paste without a prior selection');
  session.restore(pasteHistory);
  assert.deepEqual(item.view.selection, shape);
  session.restore(moveHistory);
  session.restore(initialHistory);
  await new Promise(resolve => setImmediate(resolve));
  session.setView({ selection: undefined });
  let live = initial;
  session.remap = (before, after) => { live = remap(before, after, live); };
  session.buildRemaps = () => buildRemaps(session, live);
  session.change(wider.document, { layout: wider.layout });
  const draft = session.readHistory();
  const batch = await session.saveBatch(true);
  assert.equal(batch.remaps.length,1);
  assert.equal(live, initial);
  const build = new ImageBuild('', [], { inputs: new Map(), remaps: batch.remaps });
  assert.deepEqual(build.remap(scene).backgrounds, mapped.backgrounds);
  assert.equal(build.remap({ ...scene, id: other }).backgrounds, scene.backgrounds);
  assert.throws(() => new ImageBuild('', [], { remaps: [{ type: 'scene', id: scene.id, fields: { id: other } }] }), /resizeConflict/);
  session.discard();
  assert.equal(session.dirty(),false);
  assert.equal(live, initial);
  session.restore(draft);
  await session.apply();
  assert.equal(item.applied, item.current);
  assert.deepEqual(live.scenes[0].backgrounds[0].tileMap, mapped.backgrounds[0].tileMap);
  const published = session.readHistory();
  session.restore(draft);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(item.current.document.width, 48);
  assert.equal(item.applied.document.width, 32, 'undo publication beside the consumer history snapshot');
  session.restore(published);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(item.applied.document.width, 48);
  assert.equal((await session.saveBatch(true)).remaps, undefined);
  assert.ok(requests.some(([command]) => command === 'unstage'));

  const colors = defaultColors.slice(0, 16).map(n => '#' + n.toString(16).padStart(6,'0'));
  const rgba = image('backgrounds', 'bound.bmp', 8, 8, 'rgba');
  const paletteId = randomUUID();
  rgba.document.layers[0].bindings = plane(8,8,1,1);
  rgba.document.layers[0].pixels = plane(8,8,4,(0xff000000 | defaultColors[1]) >>> 0);
  rgba.document.paletteLinks = [{ start: 0, paletteId }];
  const companion = { id: rgba.document.assetId, current: rgba, saved: rgba, applied: rgba,
    view: item.view, expected: 'hash', missing: [] };
  session.items.set(companion.id, companion);
  session.setPalettes([{ id: paletteId, colors: colors.map((c,i) => i === 1 ? '#123456' : c) }]);
  assert.equal(readPixel(companion.current.document.layers[0].pixels,0,0),0xff123456);
  session.setPalettes([{ id: paletteId, colors }]);
  assert.equal(companion.current,rgba,'undoing a linked palette edit returns to the saved RGBA revision');

  live = shared;
  const pending = resize(sheet, 48, 32, 1);
  const layered = { id: sheet.document.assetId, initial: sheet, current: pending, saved: sheet, applied: sheet,
    view: item.view, expected: 'hash', missing: [] };
  session.items.set(layered.id, layered);
  await session.renameLayered(layered.id, sheet.filename, 'sub/knight.bmp');
  assert.equal(layered.applied.document, sheet.document);
  assert.equal(layered.current.document, pending.document);
  assert.equal(layered.current.filename, 'sub/knight.bmp');
  assert.equal(session.focused, item);
  assert.deepEqual(live.spriteResources, shared.spriteResources.map(sprite => ({
    ...sprite, filename: 'sub/knight.bmp', _saved: false,
  })));
  await assert.rejects(session.renameLayered(layered.id, sheet.filename, 'sub/stale.bmp'), /staleTarget/);
} finally { disconnect(); }
console.log('Image layouts passed: draft/apply/discard, temporary build, undo, mixed tiles, slots, animations, shared sprites, backgrounds, cover and palette links.');
