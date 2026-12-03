import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { AssetBuilder } from '../dist/main/utils/builders/AssetBuilder.js';
import { DiskAssetCache } from '../dist/main/utils/builders/DiskAssetCache.js';
import { preparationFingerprint, restoreBuildPreparation, storeBuildPreparation, invalidateBuildPreparation } from '../dist/main/utils/builders/BuildPreparationCache.js';
import { encodeSpriteBmp } from '../dist/main/utils/builders/spriteCanvasPixels.js';
import { prepareAutomaticBackgrounds, emitAutomaticBackgrounds, restoreAutomaticBackgrounds } from '../dist/main/utils/builders/automaticBackgrounds.js';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-asset-cache-'));
const magick = path.resolve('bin/image-magick/magick.exe');
const output = path.join(temporary, 'build'), assets = path.join(temporary, 'assets');
const ids = { room: 'fc06fbbf-1dd0-4bdf-bb32-49c0fe309aac', keep: '3ae574fb-7aeb-4bb4-b2a9-7c89de3d7a09', scene: '87af2772-fdca-4dbf-be48-4d2664d9e14c', sprite: '0da7c1f1-b2c7-4ef5-a5f5-9c95b22e2459' };
const resource = jsonContent => ({ jsonContent, resourceType: 'gbasres', resourceName: '', headerContent: Buffer.alloc(0) });
const input = () => [
  resource({ _resourceType: 'image-asset', id: '8433d070-089a-4986-be70-7dc1ca7ac062', folder: 'backgrounds', filename: 'room.bmp' }),
  resource({ _resourceType: 'background', id: ids.room, name: 'Room', filename: 'room.bmp', imageWidth: 240, imageHeight: 160 }),
  resource({ _resourceType: 'background', id: ids.keep, name: 'Keep', filename: 'keep.png', imageWidth: 240, imageHeight: 160 }),
  resource({ _resourceType: 'sprite', id: ids.sprite, name: 'Hero', filename: 'hero.bmp', playerFrameWidth: 16, playerFrameHeight: 16 }),
  resource({ _resourceType: 'scene', id: ids.scene, name: 'Room', sceneType: 'Adventure', width: 240, height: 160, backgrounds: [{ layerId: 0, backgroundId: ids.room }] }),
];
const bmp = (width, height, color = [255, 0, 0, 255]) => {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) rgba.set(color, i * 4);
  return encodeSpriteBmp(rgba, width, height);
};
const run = async resources => {
  restoreAutomaticBackgrounds(output);
  const builder = new AssetBuilder(path.resolve('dist'), output, magick);
  const stats = await builder.copyAssets(assets, resources, { preserveStructure: false, onProgress: message => console.log(message) });
  return { stats, builder };
};
try {
  for (const directory of ['graphics', 'build']) fs.mkdirSync(path.join(output, directory), { recursive: true });
  for (const directory of ['backgrounds', 'sprites']) fs.mkdirSync(path.join(assets, directory), { recursive: true });
  fs.writeFileSync(path.join(assets, 'backgrounds/room.bmp'), bmp(240, 160));
  execFileSync(magick, [path.join(assets, 'backgrounds/room.bmp'), path.join(assets, 'backgrounds/keep.png')], { windowsHide: true });
  fs.writeFileSync(path.join(assets, 'sprites/hero.bmp'), bmp(16, 16));
  const first = input();
  assert.equal((await run(first)).stats.copiedCount, 2);
  assert.deepEqual(first[1].jsonContent.imageWidth, 256);
  const sprite = first[3].jsonContent.__spriteCanvas;
  const tracked = ['room.bmp', 'keep.bmp', `${sprite.graphicsName}.bmp`].map(file => path.join(output, 'graphics', file));
  const original = tracked.map(file => fs.readFileSync(file));
  const times = tracked.map(file => fs.statSync(file).mtimeMs);
  const preparation = prepareAutomaticBackgrounds(first, output, []);
  emitAutomaticBackgrounds(preparation, path.join(output, 'build'));
  const firstHeader = fs.readFileSync(path.join(output, 'build/bn_regular_bg_items_room.h'));
  const second = input();
  assert.equal((await run(second)).stats.copiedCount, 0);
  assert.equal(second[1].jsonContent.imageWidth, 256);
  assert.equal(second[1].jsonContent.imageHeight, 256);
  assert.equal(second[2].jsonContent.imageWidth, 256, 'PNG cache must track the converted BMP');
  assert.deepEqual(second[3].jsonContent.__spriteCanvas, sprite);
  assert.deepEqual(tracked.map(file => fs.readFileSync(file)), original);
  // Automatic BG recovery rewrites room.bmp; other cached inputs remain untouched.
  assert.equal(fs.statSync(tracked[1]).mtimeMs, times[1]);
  assert.equal(fs.statSync(tracked[2]).mtimeMs, times[2]);
  emitAutomaticBackgrounds(prepareAutomaticBackgrounds(second, output, []), path.join(output, 'build'));
  assert.deepEqual(fs.readFileSync(path.join(output, 'build/bn_regular_bg_items_room.h')), firstHeader);
  assert.match(fs.readFileSync(path.join(output, 'src', fs.readdirSync(path.join(output, 'src')).find(name => name.endsWith('_items.cpp'))), 'utf8'), /size\(32, 32\)/);
  fs.writeFileSync(path.join(assets, 'backgrounds/room.bmp'), bmp(240, 160, [0, 255, 0, 255]));
  assert.equal((await run(input())).stats.copiedCount, 1, 'Only changed pixels are reconverted');
  fs.writeFileSync(tracked[1], 'interrupted output');
  assert.equal((await run(input())).stats.copiedCount, 1, 'Corrupt cached outputs are regenerated');
  fs.unlinkSync(path.join(output, 'graphics/keep.json'));
  assert.equal((await run(input())).stats.copiedCount, 1, 'Incomplete cache entries are regenerated');
  const changedSettings = input(); changedSettings[2].jsonContent.tileColors = 'changed';
  assert.equal((await run(changedSettings)).stats.copiedCount, 1);
  const cacheFile = path.join(output, '.asset-copy-cache.json');
  const incomplete = JSON.parse(fs.readFileSync(cacheFile));
  incomplete.entries['backgrounds/keep.png'].metadata = {};
  fs.writeFileSync(cacheFile, JSON.stringify(incomplete));
  assert.equal((await run(input())).stats.copiedCount, 1, 'Missing conversion metadata must not be reused');
  const staleHeader = path.join(output, 'build/bn_regular_bg_items_keep.h');
  fs.writeFileSync(staleHeader, 'stale header');
  const retiredArtifacts = ['keep_bn_gfx.s', 'keep_bn_gfx.o', 'keep_bn_gfx.d', '_bn_keep_graphics_file_info.txt'];
  for (const file of retiredArtifacts) fs.writeFileSync(path.join(output, 'build', file), 'stale');
  fs.unlinkSync(path.join(assets, 'backgrounds/keep.png'));
  const remaining = input().filter(file => file.jsonContent.id !== ids.keep);
  await run(remaining);
  assert.equal(fs.existsSync(tracked[1]), false, 'Deleted images retire converted outputs');
  assert.equal(fs.existsSync(path.join(output, 'graphics/keep.json')), false);
  assert.equal(fs.existsSync(staleHeader), false, 'Deleted image headers cannot survive into the next build');
  for (const file of retiredArtifacts) assert.equal(fs.existsSync(path.join(output, 'build', file)), false, file);
  const manifest = JSON.parse(fs.readFileSync(path.join(output, '.asset-copy-cache.json')));
  assert.equal(manifest.version, 1);
  assert.ok(!JSON.stringify(manifest).includes('base64'), 'The manifest contains metadata, not pixel payloads');
  const differentProject = new DiskAssetCache(output, '.asset-copy-cache.json', 'different-project', manifest.converter);
  assert.equal(differentProject.restore('backgrounds/room.bmp', manifest.entries['backgrounds/room.bmp'].fingerprint), null);
  const changedConverter = new DiskAssetCache(output, '.asset-copy-cache.json', manifest.scope, 'new-converter');
  assert.equal(changedConverter.restore('backgrounds/room.bmp', manifest.entries['backgrounds/room.bmp'].fingerprint), null);
  const owned = path.join(output, 'graphics/owned.bmp');
  fs.writeFileSync(owned, 'old generated output');
  const ownership = new DiskAssetCache(output, '.ownership-cache.json', 'old-sandbox', 'converter');
  ownership.store('owned', 'source', [owned], {}); ownership.finish();
  const reopened = new DiskAssetCache(output, '.ownership-cache.json', 'new-sandbox', 'converter');
  assert.equal(reopened.restore('owned', 'source'), null);
  reopened.finish();
  assert.equal(fs.existsSync(owned), false, 'A new sandbox invalidates reuse but preserves ownership for stale-output cleanup');
  fs.writeFileSync(path.join(output, 'Makefile'), 'build');
  const signature = preparationFingerprint([assets], { mode: 'selective' });
  const index = path.join(output, '.input-index.json');
  const indexed = preparationFingerprint([assets], { mode: 'selective' }, index);
  assert.equal(indexed, signature);
  const originalRead = fs.readFileSync;
  let inputReads = 0;
  fs.readFileSync = (filename, ...args) => {
    if (String(filename).startsWith(assets + path.sep)) inputReads++;
    return originalRead(filename, ...args);
  };
  try { assert.equal(preparationFingerprint([assets], { mode: 'selective' }, index), indexed); }
  finally { fs.readFileSync = originalRead; }
  assert.equal(inputReads, 0, 'Unchanged input hashes must be reused from the disk index');
  const result = { success: true, message: 'prepared', outputDir: output, buildDir: output };
  storeBuildPreparation(output, signature, result);
  const manifestTime = fs.statSync(path.join(output, '.build-preparation-cache.json')).mtimeMs;
  assert.deepEqual(restoreBuildPreparation(output, signature), result);
  assert.equal(fs.statSync(path.join(output, '.build-preparation-cache.json')).mtimeMs, manifestTime, 'Cache hits do not rewrite prepared files');
  fs.writeFileSync(path.join(assets, 'backgrounds/room.bmp'), bmp(240, 160));
  assert.notEqual(preparationFingerprint([assets], { mode: 'selective' }), signature);
  assert.equal(restoreBuildPreparation(output, 'changed inputs'), null);
  fs.writeFileSync(tracked[0], 'broken preparation output');
  assert.equal(restoreBuildPreparation(output, signature), null);
  invalidateBuildPreparation(output);
  assert.equal(restoreBuildPreparation(output, signature), null);
  console.log('Disk asset cache passed: clean/incremental parity, BMP/PNG/sprite metadata, selective invalidation, corrupt/missing outputs, deletion and project/converter isolation.');
} finally {
  assert.equal(path.dirname(temporary), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temporary).startsWith('gba-asset-cache-'));
  fs.rmSync(temporary, { recursive: true, force: true });
}
