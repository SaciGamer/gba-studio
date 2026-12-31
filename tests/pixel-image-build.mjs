import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { transcodeProject } from '../dist/main/utils/projectTranscoder/transcode-project.js';
import { ImageBuild, assetEntries } from '../dist/main/services/pixelImage/build.js';
import { setImageProject } from '../dist/main/services/pixelImage/project.js';
import { imageDocumentPath } from '../dist/main/services/pixelImage/paths.js';
import { readCover } from '../dist/main/services/pixelImage/cover.js';
import { createDocument, defaultProfile, paintLayer } from '../dist/shared/pixelImage/model.js';
import { plane, PlaneWriter } from '../dist/shared/pixelImage/surface.js';
import { encodeBmp, decodeRaster } from '../dist/main/services/pixelImage/raster.js';
import { flatten } from '../dist/shared/pixelImage/compose.js';
import { readPaletteFile, writePaletteFile } from '../dist/main/services/pixelImage/paletteFile.js';
import { collectRomAssetUsage } from '../dist/main/utils/builders/RomAssetUsage.js';
import { AssetBuilder } from '../dist/main/utils/builders/AssetBuilder.js';
import { BuildCancellation } from '../dist/main/services/BuildCancellation.js';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-img-'));
const root = path.join(temp, 'source'), outputDir = path.join(temp, 'out');
const workspace = setImageProject({ root, sandbox: root, state: path.join(temp, 'local') });
const name = 'Game.gbaproj';
const sceneId = randomUUID(), backgroundId = randomUUID();
const save = (file, data) => fs.writeFileSync(path.join(root, file), JSON.stringify(data));
const record = jsonContent => ({ jsonContent });
const batch = changes => ({ _resourceType: 'image-edits', session: workspace.session, changes });
const image = (folder, filename, width, height) => {
  const document = createDocument({ folder, width, height, mode: 'indexed16', outputProfile: defaultProfile(folder),
    fill: 2, grid: { width: 8, height: 8, x: 0, y: 0 } }, 'ground');
  const pixels = new PlaneWriter(plane(width, height, 1));
  for (let y = 0; y < height; y++) pixels.set(y % width, y, 7);
  document.layers.push(paintLayer('foreground', pixels.finish()));
  return { filename, folder, revision: randomUUID(), storage: 'gbaimage', document };
};
const prepare = async () => {
  const result = await transcodeProject({ projectDir: root, outputDir, parallel: 2, includeAssets: true });
  assert.equal(result.success, true, result.message);
  return JSON.parse(fs.readFileSync(path.join(outputDir, 'build-logs/preparation-profile.json'))).reused;
};
const compilerModule = path.resolve('dist/main/utils/gbaCompiler/pixel-image-compiler-' + process.pid + '.mjs');
try {
  fs.mkdirSync(path.join(root, 'project'), { recursive: true });
  save(name, { _resourceType: 'project', id: randomUUID(), name: 'Image Test', projectFormatVersion: 2 });
  const settings = { _resourceType: 'settings', startSceneId: sceneId, startX: 0, startY: 0 };
  const scene = { _resourceType: 'scene', id: sceneId, name: 'Room', sceneType: 'Logo', width: 240, height: 160,
    backgrounds: [{ layerId: 0, backgroundId }], script: [] };
  const bg = { _resourceType: 'background', id: backgroundId, name: 'Room', filename: 'room.bmp', imageWidth: 240, imageHeight: 160 };
  save('project/settings.gbasres', settings);
  save('project/scene.gbasres', scene);
  save('project/background.gbasres', bg);
  const room = image('backgrounds', 'room.bmp', 240, 160), id = room.document.assetId;
  const unused = image('backgrounds', 'unused.bmp', 8, 8);
  const cover = image('cartridge', 'cover.bmp', 170, 87);
  const font = image('fonts', 'font.bmp', 8, 8 * 240);
  const sprites = image('sprites', 'sub/sheet.bmp', 16, 16);
  const tiles = image('tilesets', 'tiles.bmp', 16, 16);
  const auto = image('auto-tiles', 'auto.bmp', 16, 16);
  const hd = image('backgrounds-hd', 'photo.bmp', 240, 160);
  const all = [room, unused, cover, font, sprites, tiles, auto, hd];
  const pending = all.map(image => ({ image, id: image.document.assetId, expected: null }));
  const prepared = workspace.prepare(batch(pending), [], 'save');
  workspace.persist(prepared.plan, name, () => {});
  assert.equal(fs.existsSync(path.join(root, 'assets')), false);
  const coverPng = readCover([root], cover.document.assetId);
  assert.equal(coverPng.extension, '.png');
  assert.equal(decodeRaster(coverPng.bytes).raster.width, 170);
  const palette = room.document.palette;
  for (const format of ['.hex','.gpl','.pal']) assert.deepEqual(readPaletteFile(writePaletteFile(palette, 'Test', format)), palette);
  assert.throws(() => readPaletteFile('JASC-PAL\n0100\n2\n0 0 255'), /invalidPalette/);
  assert.throws(() => readPaletteFile('GIMP Palette\n999 10 20'), /invalidPalette/);

  // Simulate actual consumers. No folders or bitmaps have to exist under assets.
  const config = { ...settings, font8x8Image: font.filename, playerSpriteId: 'player' };
  const data = [config, bg, { _resourceType: 'sprite', filename: sprites.filename, id: 'player' },
    { _resourceType: 'background', id: 'photo', filename: hd.filename, hd: true },
    { ...scene, backgrounds: [{ layerId: 0, backgroundId, tileMap: [[0,1]], tileMapTilesetIds: [['tiles','auto-tile:auto']] },
      { layerId: 1, backgroundId: 'photo' }] }].map(record);
  const assets = new ImageBuild(root, workspace.physical());
  assets.capture(collectRomAssetUsage(data), () => assert.fail());
  const sources = assets.materialize();
  assert.equal(sources.paths.size, 6);
  for (const item of [room, font, sprites, tiles, auto, hd]) {
    const file = sources.paths.get(item.folder + '/' + item.filename);
    assert.ok(!file.startsWith(root) && !file.startsWith(outputDir));
    assert.deepEqual(fs.readFileSync(file), encodeBmp(flatten(item.document)));
  }
  assert.equal([...assetEntries(path.join(root, 'assets/sprites'), 'sprites', sources)][0].name, 'sub');
  const builder = new AssetBuilder(path.resolve('dist'), path.join(temp, 'font-test'));
  await builder.copyAssets(path.join(root, 'assets'), [], { images: sources, usage: collectRomAssetUsage([]) });
  await builder.applyFontOverrides(path.join(root, 'assets'), config);
  assert.ok(fs.existsSync(path.join(temp, 'font-test/common/graphics/common_fixed_8x8_font.bmp')));
  const temporary = [...sources.paths.values()];
  assets.cleanup();
  assert.ok(temporary.every(file => !fs.existsSync(file)));
  const cancelled = new ImageBuild(root, workspace.physical());
  cancelled.capture(collectRomAssetUsage(data), () => assert.fail());
  let checks = 0;
  assert.throws(() => cancelled.materialize(() => {
    if (++checks === 2) throw new Error('cancel');
  }), /cancel/);
  const [partial] = cancelled.sources.paths.values();
  assert.ok(fs.existsSync(partial));
  cancelled.cleanup();
  assert.equal(fs.existsSync(path.dirname(partial)), false);

  // A damaged unused source does not prevent a build. A used source must stop the build.
  fs.writeFileSync(imageDocumentPath(root, unused.document.assetId), '{');
  const native = imageDocumentPath(root, id);
  assert.equal(await prepare(), false);
  const preparedBmp = path.join(outputDir, 'graphics/room.bmp');
  const expected = fs.readFileSync(preparedBmp);
  assert.equal(await prepare(), true);
  assert.ok(!fs.readdirSync(outputDir, { recursive: true }).some(file => file.endsWith('.gbaimage')));
  assert.ok(!fs.existsSync(path.join(root, 'assets/backgrounds/room.bmp')));

  // Save real editor-only changes, including a new document digest and size.
  // Neither metadata nor hidden pixels should trigger a fresh conversion.
  const unchanged = workspace.open({ id });
  const hidden = { ...paintLayer('hidden', plane(240, 160, 1, 4)), visible: false };
  const renamed = { ...room, revision: randomUUID(), document: { ...room.document, layers: [
    { ...room.document.layers[0], name: 'Renamed ground' }, room.document.layers[1], hidden,
  ] } };
  const edited = workspace.prepare(batch([{ id, expected: unchanged.fingerprint, image: renamed }]), workspace.physical(), 'save');
  workspace.persist(edited.plan, name, () => {});
  const original = fs.readFileSync(native);
  assert.equal(await prepare(), true, 'A layer rename and a hidden layer keep the previous preparation');
  const opened = workspace.open({ id });
  assert.notEqual(unchanged.fingerprint, opened.fingerprint);
  const changePixel = (layer, value) => {
    const writer = new PlaneWriter(layer.pixels);
    writer.set(10, 5, value);
    return { ...layer, pixels: writer.finish() };
  };
  const preview = async document => {
    workspace.prepare(batch([{ id, expected: opened.fingerprint, image: { ...renamed, document, revision: randomUUID() } }]),
      workspace.physical(), 'build');
    return prepare();
  };
  assert.equal(await preview({ ...renamed.document, layers: [...room.document.layers, changePixel(hidden, 3)] }), true);
  assert.equal(await preview({ ...room.document, layers: [changePixel(room.document.layers[0], 3), room.document.layers[1]] }), false);
  assert.notDeepEqual(fs.readFileSync(preparedBmp), expected);
  assert.equal(await preview({ ...room.document, palette: room.document.palette.map((color, i) => i === 2 ? color ^ 0xffffff : color) }), false);
  assert.notDeepEqual(fs.readFileSync(preparedBmp), expected);
  assert.equal(await prepare(), false);
  assert.deepEqual(fs.readFileSync(preparedBmp), expected);
  const changed = { ...room, revision: randomUUID(), document: {
    ...room.document, layers: room.document.layers.map((l, i) => i ? { ...l, visible: false } : l),
  } };
  const change = { image: changed, expected: opened.fingerprint, id };
  workspace.prepare(batch([change]), workspace.physical(), 'build');
  assert.equal(await prepare(), false);
  assert.notDeepEqual(fs.readFileSync(preparedBmp), expected);
  assert.deepEqual(fs.readFileSync(native), original);
  workspace.prepare(batch([{ ...change, image: { ...changed, revision: randomUUID() } }]), workspace.physical(), 'build');
  assert.equal(await prepare(), true);
  assert.equal(await prepare(), false);
  assert.deepEqual(fs.readFileSync(preparedBmp), expected);

  if (process.argv.includes('--compile')) {
    await build({ entryPoints: ['src/main/utils/gbaCompiler/compile-gba.ts'], outfile: compilerModule, bundle: true,
      platform: 'node', format: 'esm', plugins: [{ name: 'headless', setup(builder) {
        builder.onResolve({ filter: /^(@\/main|electron-is-dev)$/ }, args => ({ path: args.path, namespace: 'fixture' }));
        builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: args.path === '@/main'
          ? 'export const sendMainWindowMessage = () => {};' : 'export default true;' }));
      } }] });
    const { default: compile } = await import(pathToFileURL(compilerModule).href);
    const nativeBuild = await compile({ buildDir: outputDir, parallel: 4, optimizationLevel: 'O2', managed: true, cancellation: new BuildCancellation() });
    assert.ok(nativeBuild.success && nativeBuild.gbaPath);
    console.log('Image ROM path: ' + nativeBuild.gbaPath);
    console.log('Image ELF path: ' + nativeBuild.elfPath);
  }

  fs.writeFileSync(native, '{');
  const failed = await transcodeProject({ projectDir: root, outputDir, includeAssets: true });
  assert.equal(failed.success, false);
  assert.match(failed.message, /room\.bmp/);
  fs.writeFileSync(native, original);
  const conversion = { ...opened.image, storage: 'bmp', revision: randomUUID(), convert: true };
  const converted = workspace.prepare(batch([{ id, expected: opened.fingerprint, image: conversion }]), workspace.physical(), 'save');
  workspace.persist(converted.plan, name, () => {});
  assert.equal(await prepare(), false);
  assert.equal(fs.existsSync(native), false);
  assert.deepEqual(fs.readFileSync(preparedBmp), expected);
  console.log('Image build passed: logical sheets, tiles, fonts, HD, cover, broken input, cache, draft, permanent conversion and Butano graphics.');
} finally {
  setImageProject();
  fs.rmSync(compilerModule, { force: true });
  if (process.argv.includes('--keep')) console.log('Retained verification directory: ' + temp);
  else fs.rmSync(temp, { recursive: true, force: true });
}
