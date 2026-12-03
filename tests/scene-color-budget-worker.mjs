import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';

const utils = path.resolve('src/renderer/frontend/src/utils');
const origin = 'https://scene-budget.test';
const [fixture, worker] = await Promise.all([
  build({ stdin: { resolveDir: utils, contents: `import {createSceneLayerComposition} from './sceneLayerComposition';
    window.makeComposition = createSceneLayerComposition;` },
    define: { 'import.meta.url': JSON.stringify(origin + '/fixture.js') }, bundle: true, write: false }),
  build({ entryPoints: [path.join(utils, 'sceneLayerColorBudget.worker.ts')], bundle: true, write: false }),
]);

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const originPage = new URL('/', origin).href;
  await page.route(originPage, route => route.fulfill({ contentType: 'text/html', body: '<title>Scene budget fixture</title>' }));
  await page.route(origin + '/sceneLayerColorBudget.worker.ts', route => route.fulfill({
    contentType: 'text/javascript', body: worker.outputFiles[0].text,
  }));
  await page.goto(originPage);
  await page.addScriptTag({ content: fixture.outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const composition = window.makeComposition(16, 8);
    const far = composition.context(2);
    far.fillStyle = '#0000ff';
    far.fillRect(8, 0, 8, 8);
    const near = composition.context(0);
    near.fillStyle = '#ff0000';
    near.fillRect(0, 0, 8, 8);

    const frame = document.createElement('canvas');
    frame.width = frame.height = 8;
    const context = frame.getContext('2d');
    context.fillStyle = '#00ff00';
    context.fillRect(0, 0, 8, 8);
    const animations = new Map([[0, { targets: 1, frames: [frame], groups: [{ targets: [0], frames: [frame] }] }]]);
    const palettes = { grid: 8, idsByLayer: new Map([[0, [['slot']]]]),
      slots: new Map([['slot', { slot: 0, colors: ['#000000', '#ff0000', '#00ff00'] }]]) };
    const first = composition.colorBudget(animations, palettes, () => true);
    const obsolete = composition.colorBudget(animations, palettes, () => false);
    const result = await first;
    return { result, skipped: (await obsolete) === undefined, sourcePixel: [...near.getImageData(0, 0, 1, 1).data] };
  });
  assert.equal(result.skipped, true);
  assert.deepEqual(result.sourcePixel, [255, 0, 0, 255]);
  assert.deepEqual(result.result.colors, [31, 992, 31744]);
  const [near, far] = result.result.layers;
  assert.deepEqual(result.result.layers.map(layer => [layer.layerId, layer.colors, layer.tileCount]), [[0, 2, 2], [2, 1, 2]]);
  assert.equal(near.vramTiles.cells.length, 32 * 32);
  assert.equal(near.vramTiles.cells[1], String.fromCharCode(0x8000).repeat(64));
  assert.equal(near.vramTiles.animationTargets, 1);
  assert.deepEqual(near.vramTiles.animationGroups[0].targets, [0]);
  assert.equal(near.vramTiles.animationGroups[0].frames[0].charCodeAt(0), near.vramTiles.cells[0].charCodeAt(0) + 1);
  assert.equal(far.vramTiles.cells[1].charCodeAt(0), 31744);
  console.log('Scene budget worker passed: pixel parity, layer order, palette slots, animation destinations, padding and obsolete work.');
} finally {
  await browser.close();
}
