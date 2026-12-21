import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, transform } from 'esbuild';

const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ entryPoints: [path.join(frontend, 'utils/resizeSceneTileMaps.ts')], bundle: true, write: false, format: 'esm', platform: 'node' });
const { resizeSceneTileMaps } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const tilesetId = '9d073286-0808-4b8c-bb6c-0d2166d72b6b';
const paletteId = 'fb07614a-545a-4a26-8ecd-a0f0dde56c59';
const map = Array.from({ length: 20 }, () => Array(30).fill(-1));
map[1][5] = 1; map[2][5] = 2;
const layer = { layerId: 0, tileMap: map, tileMapCellOverrides: [
  { index: 35, tileIndex: 1, horizontalFlip: true },
  { index: 65, tileIndex: 2, verticalFlip: true, paletteId: 6 },
], tileMapTilesetIds: map.map(row => row.map(tile => tile >= 0 ? tilesetId : null)),
tilePaletteIds: map.map(row => row.map(tile => tile >= 0 ? paletteId : null)),
autoTileMap: map.map(row => row.map(() => -1)), autoTileMapVersion: 1 };
layer.autoTileMap[3][6] = 0;
const scene = { id: '449b6cd7-99d7-4ea5-a98c-e3d31ea787a2', name: 'Resize', width: 240, height: 160, gridSize: 8,
  backgrounds: [layer, structuredClone({ ...layer, layerId: 2 })] };
const snapshot = structuredClone(scene);
const expanded = resizeSceneTileMaps(scene, 320, 192);
for (const next of expanded.backgrounds) {
  assert.deepEqual(next.tileMapCellOverrides, [{ ...layer.tileMapCellOverrides[0], index: 45 }, { ...layer.tileMapCellOverrides[1], index: 85 }]);
  assert.equal(next.tileMap[1][5], 1); assert.equal(next.tileMap[2][5], 2);
  assert.equal(next.tileMapTilesetIds[1][5], tilesetId); assert.equal(next.tilePaletteIds[2][5], paletteId);
  assert.equal(next.autoTileMap[3][6], 0);
  assert.equal(next.tileMap.length, 24); assert.equal(next.tileMap[0].length, 40);
  assert.equal(next.tileMap[23][39], -1); assert.equal(next.tileMapTilesetIds[23][39], null);
}
assert.deepEqual(scene, snapshot, 'Resize must not mutate history snapshots');
assert.deepEqual(resizeSceneTileMaps(expanded, 240, 160).backgrounds, scene.backgrounds);
const clipped = resizeSceneTileMaps(scene, 32, 8);
assert.deepEqual(clipped.backgrounds[0].tileMapCellOverrides, []);
assert.deepEqual(clipped.backgrounds[0].tileMap, [[-1, -1, -1, -1]]);
assert.strictEqual(resizeSceneTileMaps(scene, 240, 160), scene);

// Exercise the actual map size handler used by the scene editor's W/H inputs.
const panel = fs.readFileSync(path.join(frontend, 'components/RightPanel.tsx'), 'utf8');
const handler = panel.slice(panel.indexOf('  const handleMapSizeChange ='), panel.indexOf('  const sceneTypes ='));
const js = (await transform(handler, { loader: 'ts' })).code;
let saved = [scene], selected = scene;
const resizeFromPanel = new Function('resizeSceneTileMaps', 'scenes', 'elementSelected', 'TILE_SIZE', 'setMapWidth', 'setMapHeight', 'setElementSelected', 'setScenes', js + '; return handleMapSizeChange;')(
  resizeSceneTileMaps, saved, selected, 8, () => {}, () => {}, value => { selected = value; }, update => { saved = update(saved); });
resizeFromPanel('width', 40, scene.id); // 40 tiles = 320 pixels
assert.deepEqual(saved[0].backgrounds[0].tileMapCellOverrides.map(cell => cell.index), [45, 85]);
assert.deepEqual(selected, saved[0], 'Selected scene and saved scene must use the same remapped attributes');
assert.equal(saved[0]._saved, false);
console.log('Scene resizing preserves flipped tile coordinates, layers, sources, palettes and autotiles; W/H handler persists remapped indices.');
