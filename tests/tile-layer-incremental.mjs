import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

// Bundle current sources: this test never needs build:main or modifies dist.
const root = path.resolve('.');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-tile-layer-cache-'));
try {
  const bundle = path.join(temporary, 'sources.cjs');
  await build({ stdin: { resolveDir: root, contents: `export { AssetBuilder } from './src/main/utils/builders/AssetBuilder'; export { encodeSpriteBmp } from './src/main/utils/builders/spriteCanvasPixels';` },
    bundle: true, platform: 'node', format: 'cjs', external: ['electron'], outfile: bundle });
  const { AssetBuilder, encodeSpriteBmp } = createRequire(import.meta.url)(bundle);
  const magick = path.join(root, 'bin/image-magick/magick.exe');
  const image = (reverse = false) => {
    const rgba = new Uint8Array(16 * 8 * 4);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) {
      const shade = ((x < 8) !== reverse) ? 68 : 204;
      rgba.set([shade, shade, shade, 255], (y * 16 + x) * 4);
    }
    return encodeSpriteBmp(rgba, 16, 8);
  };
  const source = path.join(temporary, 'tiles.bmp'), frames = path.join(temporary, 'frames.bmp');
  fs.writeFileSync(source, image()); fs.writeFileSync(frames, image());
  const recipe = { _resourceType: 'scene', id: '53df7979-8bdf-4ffa-ae2a-b0978671f934', width: 256, height: 256, gridSize: 8,
    backgrounds: [0, 1].map(layerId => ({ layerId, selectedTilesetId: 'tiles', tileMap: [[0, 1]], tilePaletteIds: [['preset-grayscale', '__slot__:0']],
      tileMapCellOverrides: [{ index: 1, tileIndex: 1, horizontalFlip: true }], name: `Layer ${layerId}` })),
    tileAnimations: [{ id: 'fb3b7182-0068-442f-a65c-61e6276e36e9', version: 1, layerId: 0, targetTilesetId: 'tiles', targetTileIndex: 0,
      frameTileIndices: [0, 1], frameTilesetIds: ['tiles', 'frames'], durationFrames: 2, loop: true }] };
  const file = jsonContent => ({ jsonContent });
  const contexts = new Map();
  for (const [method, counter] of [['composeTileLayer', 'compose'], ['createPaletteImage', 'palette'], ['readGraphicRgba', 'read']]) {
    const original = AssetBuilder.prototype[method];
    AssetBuilder.prototype[method] = async function (...args) {
      const calls = contexts.get(this.buildDir)?.calls;
      if (calls) {
        if (counter === 'compose') calls.compose.push(path.basename(args[2]));
        else calls[counter]++;
      }
      return original.apply(this, args);
    };
  }
  const uncached = AssetBuilder.prototype.materializeTileLayerEditsUncached;
  AssetBuilder.prototype.materializeTileLayerEditsUncached = async function (...args) {
    const context = contexts.get(this.buildDir);
    context.active++;
    context.peak = Math.max(context.peak, context.active);
    context.workers.add(this);
    context.scratchKeys.add(args[2]);
    try { return await uncached.apply(this, args); }
    finally { context.active--; }
  };
  const makeBuilder = output => {
    fs.mkdirSync(path.join(output, 'graphics'), { recursive: true });
    const builder = new AssetBuilder(root, output, magick);
    builder.tilesetSourcePaths.set('tiles', source);
    builder.backgroundSourcePaths.set('frames', frames);
    const context = { builder, calls: { compose: [], palette: 0, read: 0 }, output,
      active: 0, peak: 0, workers: new Set(), scratchKeys: new Set() };
    contexts.set(output, context);
    return context;
  };
  const run = async (context, input = recipe) => {
    context.calls.compose = []; context.calls.palette = 0; context.calls.read = 0;
    context.peak = 0; context.workers.clear(); context.scratchKeys.clear();
    const scene = structuredClone(input);
    const resources = await context.builder.materializeTileLayerEdits([
      file({ _resourceType: 'settings', colorPaletteIds: ['preset-grayscale'] }), file(scene),
    ], 2);
    const outputs = Object.fromEntries(fs.readdirSync(path.join(context.output, 'graphics')).sort().map(name =>
      [name, fs.readFileSync(path.join(context.output, 'graphics', name)).toString('base64')]));
    return { scene, resources, plans: structuredClone(context.builder.getTileAnimationPlans()), outputs };
  };
  const context = makeBuilder(path.join(temporary, 'incremental'));
  const first = await run(context);
  assert.equal(context.calls.compose.length, 3);
  assert.equal(context.peak, 2, 'cold layer misses must run concurrently at parallel=2');
  assert.equal(context.workers.size, 2, 'each miss owns an AssetBuilder');
  assert.ok(!context.workers.has(context.builder), 'parent only merges worker results');
  assert.equal(context.scratchKeys.size, 2, 'palette scratch directories are isolated');
  assert.ok(!fs.readdirSync(context.output).some(name => name.startsWith('.tile-palettes')), 'workers clean their own scratch');
  const manifest = JSON.parse(fs.readFileSync(path.join(context.output, '.tile-layer-cache.json'), 'utf8'));
  assert.equal(manifest.version, 1);
  assert.equal(Object.keys(manifest.entries).length, 2, 'only final manifest owns both layers');
  assert.deepEqual(first.resources.map(resource => resource.id.split('_')[0]), ['derived', 'animated', 'derived'], 'merge follows layer order');
  assert.ok(first.resources.some(resource => resource.__slotPaletteBindings?.length));
  assert.equal(first.plans.length, 1);
  assert.deepEqual(await run(context), first);
  assert.equal(context.workers.size, 0, 'cache hits spawn no workers');
  assert.deepEqual(context.calls, { compose: [], palette: 0, read: 0 }, 'default palette hits must do no image work');
  const changed = structuredClone(recipe);
  changed.backgrounds[1].tileMap[0][0] = 1;
  changed.backgrounds[0].name = 'Current unrelated metadata';
  const incremental = await run(context, changed);
  assert.equal(context.calls.compose.length, 1, 'only edited layer recomposes');
  assert.match(context.calls.compose[0], /layer_1.bmp$/);
  assert.deepEqual(incremental, await run(makeBuilder(path.join(temporary, 'clean')), changed), 'incremental final bytes and metadata match clean');
  fs.writeFileSync(frames, image(true));
  await run(context, changed);
  assert.equal(context.calls.compose.length, 2, 'dynamic frame source invalidates only animated owner');
  assert.ok(context.calls.compose.every(name => /layer_0.bmp$/.test(name)));
  const animated = `animated_${recipe.id.replaceAll('-', '_')}_layer_0`;
  fs.writeFileSync(path.join(context.output, 'graphics', `${animated}.json`), JSON.stringify({ __automaticBackgroundPlaceholder: true }));
  const repaired = await run(context, changed);
  assert.equal(context.calls.compose.length, 2, 'placeholder descriptor must never be reused');
  assert.deepEqual(repaired, await run(makeBuilder(path.join(temporary, 'clean-repaired')), changed));
  const removed = structuredClone(changed); removed.backgrounds.shift(); removed.tileAnimations = [];
  await run(context, removed);
  assert.equal(context.calls.compose.length, 0);
  assert.ok(!fs.existsSync(path.join(context.output, 'graphics', `${animated}.bmp`)), 'retire removed owner');
  assert.ok(fs.existsSync(path.join(context.output, 'graphics', `derived_${recipe.id.replaceAll('-', '_')}_layer_1.bmp`)));
  console.log('Per-layer final-output cache: default slots, isolated edits, animation dependencies, metadata, placeholders and retirement passed.');
} finally {
  assert.equal(path.dirname(temporary), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temporary).startsWith('gba-tile-layer-cache-'));
  fs.rmSync(temporary, { recursive: true, force: true });
}

