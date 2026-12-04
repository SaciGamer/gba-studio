import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';

const bundle = await build({ stdin: {
  contents: `export * from './src/main/utils/builders/composedSpriteScaleFrames';
    export { indexedPixelIndices } from './src/main/utils/builders/spriteCanvasPixels';`,
  resolveDir: process.cwd(),
}, bundle: true, platform: 'node', format: 'esm', write: false });
const { bakeComposedScaleFrames, packComposedScaleBlocks, COMPOSED_SCALE_BLOCK_SIZE: size, indexedPixelIndices } =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const width = 144, height = 80, originX = 72, originY = 68;
const pixels = new Uint8Array(width * height);
if (process.argv[2]) {
  const bmp = fs.readFileSync(process.argv[2]);
  const sheet = indexedPixelIndices(bmp);
  const sheetWidth = bmp.readInt32LE(18);
  assert.ok(sheet && sheetWidth >= 45 * 16);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const part = Math.floor(y / 16) * 9 + Math.floor(x / 16);
      pixels[y * width + x] = sheet[(y % 16) * sheetWidth + 16 * part + x % 16];
    }
} else {
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      pixels[y * width + x] = (x + 3 * y) % 17 < 4 ? 0 : (x * 7 + y * 11) % 255 + 1;
}

const percentages = Array.from({ length: 41 }, (_, i) => 80 + i);
percentages.push({ scaleX: 30, scaleY: 60 });
const { frames, graphics } = bakeComposedScaleFrames({ pixels, width, height, originX, originY }, percentages);
assert.equal(frames.length, percentages.length);
const packed = packComposedScaleBlocks(graphics, 8);
for (const { percent, percentY, parts } of frames) {
  const screen = new Uint8Array(240 * 160);
  for (const { x, y, graphicsIndex } of parts) {
    for (let row = 0; row < size; row++)
      for (let column = 0; column < size; column++) {
        const sx = 120 + x + column, sy = 90 + y + row;
        if (sx >= 0 && sx < 240 && sy >= 0 && sy < 160) {
          const tile = Math.floor(row / 8) * (size / 8) + Math.floor(column / 8);
          screen[sy * 240 + sx] = packed[graphicsIndex * size * size + tile * 64 + row % 8 * 8 + column % 8];
        }
      }
  }
  const reference = new Uint8Array(screen.length);
  for (let y = 0; y < 160; y++)
    for (let x = 0; x < 240; x++) {
      const sx = originX + Math.floor((x - 120 + 0.5) * 100 / percent);
      const sy = originY + Math.floor((y - 90 + 0.5) * 100 / percentY);
      if (sx >= 0 && sx < width && sy >= 0 && sy < height) reference[y * 240 + x] = pixels[sy * width + sx];
    }
  assert.deepEqual(screen, reference, `Scale ${percent}% × ${percentY}% must match a single canvas`);
}
const fourColorBlocks = graphics.slice(0, 3).map(block => block.map(index => index & 15));
const four = packComposedScaleBlocks(fourColorBlocks, 4);
const eight = packComposedScaleBlocks(fourColorBlocks, 8);
for (let i = 0; i < four.length; i++) {
  assert.equal(four[i] & 15, eight[i * 2]);
  assert.equal(four[i] >>> 4, eight[i * 2 + 1]);
}
console.log(`Build-time raster matches the full canvas at ${frames.length} scales. ${graphics.length} unique blocks (${packed.length} bytes), peak ${Math.max(...frames.map(frame => frame.parts.length))} visible blocks.`);
