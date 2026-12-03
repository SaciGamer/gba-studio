import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import AssetBuilder from '../dist/main/utils/builders/AssetBuilder.js';
import { indexedTransparency } from '../dist/main/utils/builders/spriteCanvasPixels.js';

const common = 'tools/butano/common/graphics';
const font = 'common_fixed_8x16_font.bmp';
const cellHeight = 16;
const cellSize = 8 * cellHeight;
const full = await fs.readFile(path.join(common, font));
const offset = full.readUInt32LE(10);

// The default reserves the last six rows with placeholders. Give the test's
// 120-glyph asset a distinct final glyph so replacement would be detectable.
const fullWithArtwork = Buffer.from(full);
full.copy(fullWithArtwork, offset, offset + (119 - ('!'.charCodeAt(0) - 33)) * cellSize,
  offset + (120 - ('!'.charCodeAt(0) - 33)) * cellSize);
const sheet = count => {
  const result = Buffer.concat([fullWithArtwork.subarray(0, offset), fullWithArtwork.subarray(offset + (120 - count) * cellSize)]);
  result.writeUInt32LE(result.length, 2);
  result.writeInt32LE(count * cellHeight, 22);
  result.writeUInt32LE(result.length - offset, 34);
  return result;
};
const glyph = (pixels, index) => pixels.slice(index * cellSize, (index + 1) * cellSize);
const expectedFallbacks = ['C', 'c', 'A', 'a', 'A', 'a', 'E', 'e', 'O', 'o'].map(character => character.charCodeAt(0) - 33);
const formats = [110, 114, 120];
const fixtures = formats.map(sheet);
const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
  import { loadMappedFontPreview } from './src/renderer/frontend/src/utils/mappedFontPreview';
  import { fontGlyphIndex, fontCharacterWidth } from './src/renderer/frontend/src/utils/fontMetrics';
  import { sanitizeMappedFontText } from './src/shared/mappedFontGlyphs';
  Object.assign(window, { loadMappedFontPreview, fontGlyphIndex, fontCharacterWidth, sanitizeMappedFontText });
` }, bundle: true, write: false, platform: 'browser', format: 'iife' });
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'gba-mapped-font-formats-'));
let browser;
try {
  const fonts = path.join(temp, 'fonts');
  const buildDir = path.join(temp, 'build');
  await fs.mkdir(fonts);
  const assetBuilder = new AssetBuilder(process.cwd(), buildDir, path.resolve('bin/image-magick/magick.exe'));
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0].text });

  assert.deepEqual(await page.evaluate(() => [...'ÂâÊêÔô'].map(window.fontGlyphIndex)), [114, 115, 116, 117, 118, 119]);
  assert.deepEqual(await page.evaluate(() => [...'ilMWâ'].map(char => window.fontCharacterWidth('variable8x16', char))), [3, 3, 8, 8, 7]);
  assert.equal(await page.evaluate(() => window.sanitizeMappedFontText('A\u0302 â Ê ê Ô ô 🐈')), 'Â â Ê ê Ô ô ');
  for (const dimensions of ['8x8', '8x16', '16x16']) {
    const header = await fs.readFile(`tools/butano/common/include/common_variable_${dimensions}_sprite_font.h`, 'utf8');
    const characters = [...header.match(/utf8_characters\[\] = \{([^}]+)/)[1].matchAll(/"([^"]+)"/g)].map(match => match[1]);
    const nativeWidths = [...header.match(/character_widths\[\] = \{([\s\S]*?)\n\};/)[1].matchAll(/(\d+)(?: \* (2))?,\s*\/\//g)]
      .map(match => Number(match[1]) * Number(match[2] ?? 1));
    const text = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).concat(characters);
    assert.deepEqual(await page.evaluate(({ dimensions, text }) =>
      text.map(character => window.fontCharacterWidth('variable' + dimensions, character)), { dimensions, text }), nativeWidths);
  }
  for (const [index, count] of formats.entries()) {
    const input = fixtures[index];
    const filename = `font-${count}.bmp`;
    const source = path.join(fonts, filename);
    await fs.writeFile(source, input);
    await assetBuilder.applyFontOverrides(temp, { font8x16Image: filename });
    const output = await fs.readFile(path.join(buildDir, 'common/graphics', font));
    assert.deepEqual(await fs.readFile(source), input, 'Project bitmaps must stay intact');
    assert.equal(output.readInt32LE(22), 120 * cellHeight);
    const pixels = indexedTransparency(output);
    const original = indexedTransparency(input);
    assert.deepEqual(pixels.slice(0, original.length), original, `Preserve artwork and transparency in the first ${count} glyphs`);
    for (let row = count; row < 120; row++) assert.deepEqual(glyph(pixels, row), glyph(pixels, expectedFallbacks[row - 110]));
    const alpha = await page.evaluate(async url => {
      const canvas = await window.loadMappedFontPreview(url);
      const rgba = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      return Array.from({ length: rgba.length / 4 }, (_, i) => rgba[i * 4 + 3] === 0 ? 1 : 0);
    }, 'data:image/bmp;base64,' + input.toString('base64'));
    assert.deepEqual(Uint8Array.from(alpha), pixels, `Preview and build must agree for ${count} glyphs`);
  }
  console.log('Mapped fonts passed: 110, 114 and 120 glyphs, transparency, fallback rows, character advances and circumflex input.');
} finally {
  await browser?.close();
  await fs.rm(temp, { recursive: true, force: true });
}
