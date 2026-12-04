import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';

const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ entryPoints: [path.join(frontend, 'utils/sceneVramTiles.ts')], bundle: true, write: false, platform: 'node', format: 'esm', alias: { '@': frontend } });
const { collectGbaTileKeys, collectGbaTileCells, transparentGbaTile } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const pixels = new Uint8Array(16 * 16 * 4);
// Four orientations of the same asymmetric tile must use one graphics slot.
for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
  const localX = x >= 8 ? 15 - x : x, localY = y >= 8 ? 15 - y : y;
  pixels.set([localX * 24, localY * 24, 0, 255], (y * 16 + x) * 4);
}
assert.equal(collectGbaTileKeys(pixels, 16, 16).size, 1);
const original = pixels.slice(0, 8 * 4);
collectGbaTileKeys(pixels, 16, 16);
assert.deepEqual(pixels.slice(0, 8 * 4), original, 'Counting must not alter preview pixels');
const invisible = new Uint8Array(8 * 8 * 4).fill(127);
for (let at = 3; at < invisible.length; at += 4) invisible[at] = 0;
assert.deepEqual([...collectGbaTileKeys(invisible, 8, 8).values()], [transparentGbaTile], 'Hidden RGB values do not create distinct transparent tiles');
const almostBlack = new Uint8Array(8 * 8 * 4);
for (let at = 0; at < almostBlack.length; at += 4) almostBlack.set([1, 1, 1, 255], at);
const black = new Uint8Array(almostBlack.length);
for (let at = 3; at < black.length; at += 4) black[at] = 255;
const keys = collectGbaTileKeys(black, 8, 8);
collectGbaTileKeys(almostBlack, 8, 8, keys);
assert.equal(keys.size, 1, 'Colors identical in RGB555 must share pixels');
assert.notEqual([...keys.values()][0], transparentGbaTile, 'Opaque black must remain different from transparency');
const partial = [...collectGbaTileKeys(new Uint8Array([255, 0, 0, 255]), 1, 1).values()][0];
assert.equal(partial.length, 64);
assert.equal(partial.slice(1), transparentGbaTile.slice(1), 'Partial image edges are padded with transparent pixels');
assert.equal(collectGbaTileCells(black,8,8,false).length,1,'Animation frames must not create a padded 1024-tile map in the editor');
const wide = new Uint8Array(257 * 9 * 4);
for (let at = 0; at < wide.length; at += 4) wide.set([255, 0, 0, 255], at);
const cells = collectGbaTileCells(wide, 257, 9);
assert.equal(cells.length, 64 * 32);
assert.equal(cells[0], String.fromCharCode(31).repeat(64));
assert.equal(cells[32].charCodeAt(0), 31);
assert.equal(cells[32].charCodeAt(1), 0x8000, 'Partial right edge keeps transparent padding');
assert.equal(cells[33], transparentGbaTile, 'Screen-block padding adds no painted cells');
assert.equal(cells[64].slice(8), transparentGbaTile.slice(8), 'Partial bottom row keeps transparent padding');
assert.equal(cells[128], transparentGbaTile);
assert.equal(collectGbaTileKeys(wide,257,9).size,4,'Repeated graphics retain the four actual edge shapes without adding screen-block-only tiles');
console.log('VRAM tile identities passed: RGB555, transparent pixels, flipped graphics, partial tiles and immutable previews.');
