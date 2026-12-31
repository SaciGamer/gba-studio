import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PlaneWriter, fromBytes, plane, readPixel, toBytes } from '../dist/shared/pixelImage/surface.js';
import { decodeRaster, encodeBmp, encodePng } from '../dist/main/services/pixelImage/raster.js';
import { indexedPixelIndices, indexedPalette } from '../dist/main/utils/builders/spriteCanvasPixels.js';

for (const channels of [1, 4]) {
  const source = plane(240, 160, channels);
  const writer = new PlaneWriter(source);
  const color = channels === 4 ? 0x88ff00ff : 7;
  assert.equal(writer.set(-1, 2, color), false);
  assert.equal(writer.set(240, 2, color), false);
  writer.set(33, 2, color);
  writer.set(34, 2, color);
  assert.equal(readPixel(source, 33, 2), 0);
  assert.equal(readPixel(writer.preview, 33, 2), color);
  assert.deepEqual(writer.dirty, { x: 33, y: 2, width: 2, height: 1 });
  const edited = writer.finish();
  assert.equal(edited.blocks.filter((b, i) => b !== source.blocks[i]).length, 1);
  assert.throws(() => writer.set(33, 2, 0));
  const noop = new PlaneWriter(edited);
  noop.set(33, 2, 1);
  noop.set(33, 2, color);
  assert.equal(noop.finish(), edited);
}

const roundTrip = (raster, encoded) => {
  const { raster: decoded } = decodeRaster(encoded);
  assert.equal(decoded.width, raster.width);
  assert.equal(decoded.height, raster.height);
  assert.deepEqual(decoded.palette, raster.palette);
  assert.deepEqual(toBytes(decoded.pixels), toBytes(raster.pixels));
  if (raster.pixels.channels === 1) {
    assert.deepEqual(indexedPixelIndices(encoded), toBytes(raster.pixels));
    assert.deepEqual(indexedPalette(encoded), raster.palette);
  }
};

for (const [width, height] of [[1, 1], [35, 5], [240, 160], [8, 1920]]) {
  for (const depth of [1, 2, 4, 8]) {
    const count = 1 << depth;
    const palette = Array.from({ length: count }, (_, i) => [0, 3, 7].includes(i) ? 0x33aa99 : i * 0x010101);
    const indices = Uint8Array.from({ length: width * height }, (_, i) => i % count);
    const raster = { width, height, mode: depth <= 4 ? 'indexed16' : 'indexed256', palette, pixels: fromBytes(width, height, 1, indices) };
    const png = encodePng(raster, { format: 'png', depth, alpha: [0, 255] });
    roundTrip(raster, png);
    assert.deepEqual(decodeRaster(png).encoding.alpha, [0, 255]);
    const bmp = encodeBmp(raster, { format: 'bmp', depth });
    roundTrip(raster, bmp);
    const topDown = Buffer.from(bmp), start = bmp.readUInt32LE(10), stride = (bmp.length - start) / height;
    topDown.writeInt32LE(-height, 22);
    for (let y = 0; y < height; y++) {
      bmp.copy(topDown, start + y * stride, start + (height - y - 1) * stride, start + (height - y) * stride);
    }
    roundTrip(raster, topDown);
    assert.throws(() => decodeRaster(png.subarray(0, -1)));
    assert.throws(() => decodeRaster(bmp.subarray(0, -1)));
    png[16] ^= 1;
    assert.throws(() => decodeRaster(png));
  }
  for (const opaque of [true, false]) {
    const bytes = Uint8Array.from({ length: width * height * 4 }, (_, i) => opaque && i % 4 === 3 ? 255 : i * 7 % 256);
    const raster = { width, height, mode: 'rgba', palette: [], pixels: fromBytes(width, height, 4, bytes) };
    roundTrip(raster, encodePng(raster));
    roundTrip(raster, encodeBmp(raster));
  }
}
const root = 'templateEngineGame/sample_project_example/assets';
let checked = 0;
for (const item of fs.readdirSync(root, { recursive: true })) {
  if (!/\.(png|bmp)$/i.test(item)) continue;
  const bytes = fs.readFileSync(path.join(root, item));
  const { raster, encoding } = decodeRaster(bytes);
  roundTrip(raster, encoding.format === 'png' ? encodePng(raster, encoding) : encodeBmp(raster, encoding));
  checked++;
}
assert.ok(checked > 0);
console.log('Image planes, indexed and truecolor PNG/BMP round trips passed, including', checked, 'sample assets.');
