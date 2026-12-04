import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';

const frontend = path.resolve('src/renderer/frontend/src');
const result = await build({
  entryPoints: [path.join(frontend, 'utils/sceneColorBudgetEligibility.ts')],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`;
const { usesIndexedBackgroundColorBudget } = await import(moduleUrl);

assert.equal(usesIndexedBackgroundColorBudget({ sceneType: 'Point Click', renderMode: 'direct_bitmap' }), false);
assert.equal(usesIndexedBackgroundColorBudget({ sceneType: 'Logo', renderMode: 'direct_bitmap' }), false);
assert.equal(usesIndexedBackgroundColorBudget({ sceneType: 'Adventure', renderMode: 'direct_bitmap' }), false);
assert.equal(usesIndexedBackgroundColorBudget({ sceneType: 'Adventure', renderMode: 'palette_bitmap' }), true);
assert.equal(usesIndexedBackgroundColorBudget({ sceneType: 'Adventure', renderMode: 'regular_tilemap' }), true);
console.log('Scene color budget eligibility passed for direct and indexed background modes.');
