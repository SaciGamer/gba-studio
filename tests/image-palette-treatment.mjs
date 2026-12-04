import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { AssetBuilder } from '../dist/main/utils/builders/AssetBuilder.js';
import { prepareTreatedImage, treatImagePixels } from '../dist/main/utils/builders/treatedImagePalette.js';
import { encodeSpriteBmp, indexedPixelIndices } from '../dist/main/utils/builders/spriteCanvasPixels.js';
import { ensureImageAssetCatalog, updateImageAssetRecord } from '../dist/main/services/imageAssetCatalog.js';
import { transcodeProject } from '../dist/main/utils/projectTranscoder/transcode-project.js';

const similar = Uint8Array.from([16, 0, 0, 255, 25, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 255]);
const exact = indexedPixelIndices(treatImagePixels(similar, 4, 1, { equalize: false, limit: 16 }));
const merged = indexedPixelIndices(treatImagePixels(similar, 4, 1, { equalize: true, limit: 16 }));
assert.notEqual(exact[0], exact[1]);
assert.equal(merged[0], merged[1], 'Similar RGB555 colors share an index');
assert.equal(merged[2], 0);
assert.notEqual(merged[3], 0, 'Opaque black is distinct from transparency');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-image-palette-'));
try {
  const assets = path.join(temp, 'assets');
  const output = path.join(temp, 'output');
  const magick = path.resolve('bin/image-magick/magick.exe');
  const pixels = new Uint8Array(8 * 8 * 4);
  for (let i = 1; i < 64; i++) pixels.set([Math.round((i % 8) * 255 / 7), Math.round((i >> 3) * 255 / 7), 16, 255], i * 4);
  const bmp = path.join(temp, 'fixture.bmp');
  const thirtyTwo = treatImagePixels(pixels, 8, 8, { equalize: false, limit: 32 });
  assert.equal(thirtyTwo.readUInt32LE(46), 32);
  assert.ok(Math.max(...indexedPixelIndices(thirtyTwo)) < 32);
  fs.writeFileSync(bmp, encodeSpriteBmp(pixels, 8, 8));
  const originals = new Map();
  for (const folder of ['backgrounds', 'tilesets']) {
    fs.mkdirSync(path.join(assets, folder), { recursive: true });
    const file = path.join(assets, folder, folder + '.png');
    execFileSync(magick, [bmp, file], { windowsHide: true });
    originals.set(file, fs.readFileSync(file));
  }
  for (const asset of ensureImageAssetCatalog([temp])) {
    updateImageAssetRecord([temp], { ...asset, paletteTreatment: { equalize: true, limit: 16 } });
  }
  const metadata = ensureImageAssetCatalog([temp]);
  assert.ok(metadata.every(asset => asset.paletteTreatment.limit === 16));
  const bg = { _resourceType: 'background', id: '51e210c6-5121-470a-a331-56991ef8bf42', filename: 'backgrounds.png', imageWidth: 8, imageHeight: 8 };
  const untreatedOutput = path.join(temp, 'untreated');
  const untreatedBuilder = new AssetBuilder(path.resolve('dist'), untreatedOutput, magick);
  await untreatedBuilder.copyAssets(assets, [{ jsonContent: { ...bg } }], { preserveStructure: false });
  const untreated = indexedPixelIndices(fs.readFileSync(path.join(untreatedOutput, 'graphics/backgrounds.bmp')));
  const firstTile = Array.from({ length: 8 }, (_, y) => [...untreated.slice(y * 256, y * 256 + 8)]).flat();
  assert.equal(new Set(firstTile).size, 64, 'An untreated background retains all source palette indices in the first tile');
  const scene = {
    _resourceType: 'scene', id: '80ae5437-7846-49f7-845d-05ae77030a1b', width: 240, height: 160,
    backgrounds: [{ layerId: 0, selectedTilesetId: 'tilesets', tileMap: [[0]], tilePaletteIds: [['__slot__:0']] }],
  };
  const settings = { _resourceType: 'settings', colorPaletteIds: ['preset-gba'] };
  const projectScene = structuredClone(scene);
  projectScene.backgrounds[0].selectedTilesetId = metadata.find(asset => asset.folder === 'tilesets').id;
  fs.writeFileSync(path.join(temp, 'project/scene.gbasres'), JSON.stringify(projectScene));
  fs.writeFileSync(path.join(temp, 'project/background.gbasres'), JSON.stringify(bg));
  fs.writeFileSync(path.join(temp, 'project/settings.gbasres'), JSON.stringify({ ...settings, startSceneId: scene.id }));
  const files = [...metadata, bg, scene, settings].map(jsonContent => ({ jsonContent }));
  const builder = new AssetBuilder(path.resolve('dist'), output, magick);
  await builder.copyAssets(assets, files, { preserveStructure: false });
  const preview = await prepareTreatedImage(path.join(assets, 'backgrounds/backgrounds.png'), magick, metadata[0].paletteTreatment);
  const prepared = indexedPixelIndices(fs.readFileSync(path.join(output, 'graphics/backgrounds.bmp')));
  const previewIndices = indexedPixelIndices(preview);
  for (let y = 0; y < 8; y++) assert.deepEqual(prepared.slice(y * 256, y * 256 + 8), previewIndices.slice(y * 8, y * 8 + 8));
  const [painted] = await builder.materializeTileLayerEdits(files);
  const colors = new Set(painted.__slotPaletteBindings.map(binding => binding.color));
  assert.deepEqual(colors, new Set(previewIndices.filter(Boolean)), 'Colorize uses the treated tile index');
  assert.ok(colors.size <= 15);
  for (const [filename, bytes] of originals) assert.deepEqual(fs.readFileSync(filename), bytes);
  const transcodeOutput = path.join(temp, 'transcoded');
  const built = await transcodeProject({ projectDir: temp, outputDir: transcodeOutput, projectName: 'image_palette' });
  assert.equal(built.success, true, built.message);
  const plan = JSON.parse(fs.readFileSync(path.join(transcodeOutput, '.automatic-bg-plans', `auto_bg_${scene.id.replaceAll('-', '_')}.json`)));
  assert.deepEqual(new Set(plan.sharedBindings.map(binding => binding.color)), colors);
  for (const [filename, bytes] of originals) assert.deepEqual(fs.readFileSync(filename), bytes);
  console.log('Image palette treatment passed: persistence, shared preview/build indices, Colorize, transparency and original files.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
