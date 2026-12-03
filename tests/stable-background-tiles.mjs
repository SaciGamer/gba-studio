import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { planBackgroundVram } from '../dist/shared/backgroundVramPlan.js';
import { stabilizeBackgroundTiles } from '../dist/main/utils/builders/stableBackgroundTiles.js';
import { emitAutomaticBackgrounds } from '../dist/main/utils/builders/automaticBackgrounds.js';

const pixelTile = (seed, colors = 2) => String.fromCharCode(...Array.from({ length: 64 }, (_, i) => 1 + (i + (i < seed ? 1 : 0)) % colors));
const input = keys => ({ width: 32, height: 32, cells: Array.from({ length: 1024 }, (_, i) => keys[i % keys.length]) });
const pixels = plan => plan.layers.map(layer => layer.cells.map(cell => {
  const bank = cell >>> 28;
  return plan.tiles[cell & 65535].flatMap(byte => plan.bpp === 4 ? [byte & 15, byte >> 4] : [byte])
    .map(index => index ? plan.palette[(plan.bpp === 4 ? bank * 16 : 0) + index] : -1);
}));
for (const colors of [2, 20]) {
  const a = pixelTile(1, colors), b = pixelTile(2, colors), c = pixelTile(3, colors), d = pixelTile(4, colors);
  const original = planBackgroundVram([input([a, b, c]), input([c, b])]);
  const packed = planBackgroundVram([input([b, a, c]), input([c, b])]);
  const stable = stabilizeBackgroundTiles(packed, original);
  assert.deepEqual(pixels(stable), pixels(packed));
  assert.deepEqual(stable.layers[1], original.layers[1], 'Unedited layer indices stay unchanged');
  assert.deepEqual(stable.tiles, original.tiles, 'Map-only edits retain the entire pool');
  const replaced = stabilizeBackgroundTiles(planBackgroundVram([input([d, b, c]), input([c, b])]), stable);
  assert.deepEqual(replaced.layers[1], original.layers[1], 'Replacing one tile preserves unrelated maps');
  assert.equal(replaced.tiles.length, stable.tiles.length, 'A free slot is reused');
  const animationInput = { ...input([a, b]), animations: [{ targets: [0, 2], frames: [a, c, b] }] };
  const animation = planBackgroundVram([animationInput]);
  const moved = stabilizeBackgroundTiles(animation, original);
  assert.deepEqual(pixels(moved), pixels(animation));
  for (const [i, entry] of moved.layers[0].animations.entries()) {
    assert.equal(moved.layers[0].cells[0] & 65535, entry.target);
    assert.equal(moved.layers[0].cells[2] & 65535, entry.target);
    entry.frames.forEach((frame, j) => assert.deepEqual(moved.tiles[frame], animation.tiles[animation.layers[0].animations[i].frames[j]]));
  }
  const differentPalette = { ...original, palette: original.palette.map(color => color === 1 ? 31 : color) };
  assert.equal(stabilizeBackgroundTiles(packed, differentPalette), packed, 'Palette changes fall back to repacking');
  const overBudget = { ...original, tiles: Array.from({ length: 2048 }, () => original.tiles[0]) };
  if (!packed.streamed) assert.equal(stabilizeBackgroundTiles(packed, overBudget), packed, 'Resident pools cannot exceed VRAM');
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-stable-native-graphics-'));
try {
  const build = path.join(root, 'build'); fs.mkdirSync(build);
  const plan = planBackgroundVram([input([pixelTile(1), pixelTile(2)]), input([pixelTile(2)])]);
  const scene = { id: 'bc70b917-6eec-434a-a15f-54923aed1d6a' };
  const names = ['native_layer_a', 'native_layer_b'];
  const prepared = plan => ({ scenes: [{ scene, plan, names }], handledAnimations: new Set(), maxUploads: 32 });
  emitAutomaticBackgrounds(prepared(plan), build);
  const unchanged = ['src/auto_bg_bc70b917_6eec_434a_a15f_54923aed1d6a_items.cpp', 'src/auto_bg_bc70b917_6eec_434a_a15f_54923aed1d6a_data.s', 'build/native_layer_b_bn_gfx.s', 'build/bn_regular_bg_items_native_layer_a.h'];
  const stamps = unchanged.map(file => { fs.utimesSync(path.join(root, file), 1000000000, 1000000000); return fs.statSync(path.join(root, file)).mtimeMs; });
  const changed = structuredClone(plan); changed.layers[0].cells[0] = changed.layers[0].cells[1];
  emitAutomaticBackgrounds(prepared(changed), build);
  unchanged.forEach((file, i) => assert.equal(fs.statSync(path.join(root, file)).mtimeMs, stamps[i], file));
  for (const name of names) for (const stem of ['auto_bg_bc70b917_6eec_434a_a15f_54923aed1d6a_items', name + '_bn_gfx']) for (const extension of ['o', 'd']) fs.writeFileSync(path.join(build, `${stem}.${extension}`), 'old');
  emitAutomaticBackgrounds({ scenes: [], handledAnimations: new Set(), maxUploads: 32 }, build);
  assert.deepEqual(fs.readdirSync(path.join(root, 'src')), []);
  assert.deepEqual(fs.readdirSync(build), []);
} finally {
  assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
  assert.ok(path.basename(root).startsWith('gba-stable-native-graphics-'));
  fs.rmSync(root, { recursive: true, force: true });
}
console.log('Stable native graphics passed: 4/8bpp, unchanged layer maps, free-slot reuse, palette/VRAM fallback, animations, independent assembly and retirement.');
