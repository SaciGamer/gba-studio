import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const root = path.resolve('.');
const { AssetBuilder } = await import(pathToFileURL(path.join(root, 'dist/main/utils/builders/AssetBuilder.js')));
const { encodeSpriteBmp } = await import(pathToFileURL(path.join(root, 'dist/main/utils/builders/spriteCanvasPixels.js')));
const tempRoot = path.join(os.tmpdir(), 'gba-studio-temp');
fs.mkdirSync(tempRoot, { recursive: true });
const temporary = fs.mkdtempSync(path.join(tempRoot, 'painted-tile-flips-'));
try {
  const assets = path.join(temporary, 'assets');
  fs.mkdirSync(path.join(assets, 'tilesets'), { recursive: true });
  for (const folder of ['graphics', 'include', 'src']) fs.mkdirSync(path.join(temporary, folder));
  const pixels = new Uint8Array(16 * 16 * 4);
  const colors = [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 0, 255]];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) pixels.set(colors[(y >= 8 ? 2 : 0) + (x >= 8 ? 1 : 0)], (y * 16 + x) * 4);
  fs.writeFileSync(path.join(assets, 'tilesets', 'corners.bmp'), encodeSpriteBmp(pixels, 16, 16));
  const scene = { _resourceType: 'scene', id: '844d47b9-1918-4fc2-a9b8-005f51c986ec', width: 64, height: 16, gridSize: 16,
    backgrounds: [{ layerId: 0, selectedTilesetId: 'corners', tileMap: [[0, 0, 0, 0]], tileMapCellOverrides: [
      { index: 1, tileIndex: 0, horizontalFlip: true }, { index: 2, tileIndex: 0, verticalFlip: true }, { index: 3, tileIndex: 0, horizontalFlip: true, verticalFlip: true },
    ] }] };
  const recipe = structuredClone(scene);
  const builder = new AssetBuilder(path.join(root, 'dist'), temporary, path.join(root, 'bin/image-magick/magick.exe'));
  const resource = value => ({ jsonContent: value, resourceType: 'gbasres', resourceName: '', headerContent: Buffer.alloc(0) });
  await builder.copyAssets(assets, [resource(scene)], { preserveStructure: false });
  const verify = async value => {
    const [derived] = await builder.materializeTileLayerEdits([resource(value)]);
    assert.deepEqual(value.backgrounds[0].tileMapCellOverrides, [], 'baked source tile indices must not reach runtime maps');
    const image = await builder.readGraphicRgba(path.join(temporary, 'graphics', derived.filename), true);
    for (let cell = 0; cell < 4; cell++) for (const y of [0, 15]) for (const x of [0, 15]) {
      const sx = cell & 1 ? 15 - x : x, sy = cell & 2 ? 15 - y : y;
      const at = (y * image.width + cell * 16 + x) * 4;
      assert.deepEqual([...image.rgba.slice(at, at + 4)], colors[(sy >= 8 ? 2 : 0) + (sx >= 8 ? 1 : 0)]);
    }
  };
  await verify(scene);
  await verify(structuredClone(recipe)); // Cached materialization must consume overrides too.
  const changed = structuredClone(recipe);
  changed.backgrounds[0].tileMapCellOverrides = [];
  await builder.materializeTileLayerEdits([resource(changed)]);
  const image = await builder.readGraphicRgba(path.join(temporary, 'graphics', `${changed.backgrounds[0].backgroundId}.bmp`), true);
  assert.deepEqual([...image.rgba.slice(16 * 4, 16 * 4 + 4)], colors[0], 'changing only flip flags invalidates cached graphics');
  const erased = structuredClone(recipe);
  erased.backgrounds[0].tileMap[0][1] = -1;
  const [erasedGraphic] = await builder.materializeTileLayerEdits([resource(erased)]);
  assert.deepEqual(erased.backgrounds[0].tileMapCellOverrides, [], 'erased flip metadata must not reappear as runtime tiles');
  const erasedImage = await builder.readGraphicRgba(path.join(temporary, 'graphics', erasedGraphic.filename), true);
  assert.equal(erasedImage.rgba[16 * 4 + 3], 0, 'erased cell stays transparent');
  const empty = structuredClone(recipe);
  empty.backgrounds[0].tileMap = [[-1, -1, -1, -1]];
  await builder.materializeTileLayerEdits([resource(empty)]);
  assert.deepEqual(empty.backgrounds[0].tileMapCellOverrides, [], 'fully empty layers discard orphan flips too');
  assert.equal(recipe.backgrounds[0].tileMapCellOverrides.length, 3);
  console.log('Painted tile flips preserve all 16x16 quadrants, colors and cache behavior.');
} finally {
  assert.equal(path.dirname(temporary), tempRoot);
  fs.rmSync(temporary, { recursive: true, force: true });
}
