import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { randomUUID } from 'node:crypto';
import { documentFromRaster, paintLayer } from '../dist/shared/pixelImage/model.js';
import { profileFields } from '../dist/shared/pixelImage/requirements.js';
import { PlaneWriter, plane, toBytes } from '../dist/shared/pixelImage/surface.js';
import { decodeRaster } from '../dist/main/services/pixelImage/raster.js';
import { setImageProject } from '../dist/main/services/pixelImage/project.js';
import { ImageBuild } from '../dist/main/services/pixelImage/build.js';
import { collectRomAssetUsage } from '../dist/main/utils/builders/RomAssetUsage.js';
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
  import { fontSheet, drawFontGuides } from './src/renderer/frontend/src/components/resourceEditors/image/fontSheet';
  import { renderText } from './src/renderer/frontend/src/components/resourceEditors/image/renderText';
  import { readPixel } from './src/shared/pixelImage/surface';
  Object.assign(window, { loadMappedFontPreview, fontGlyphIndex, fontCharacterWidth, sanitizeMappedFontText,
    fontSheet, drawFontGuides, renderText, readPixel });
` }, alias: { '@': path.resolve('src/renderer/frontend/src') }, bundle: true, write: false, platform: 'browser', format: 'iife' });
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
  // Exercise the native source path with no assets/fonts directory, including
  // a new layer whose pixels extend beyond a narrow character's advance.
  const root = path.join(temp, 'native');
  const workspace = setImageProject({ root, sandbox: root, state: path.join(temp, 'state') });
  await fs.mkdir(path.join(root, 'project'), { recursive: true });
  await fs.writeFile(path.join(root, 'Font.gbaproj'), JSON.stringify({
    _resourceType: 'project', id: randomUUID(), name: 'Font', projectFormatVersion: 2,
  }));
  const settings = { _resourceType: 'settings' };
  const images = [];
  for (const [profile, field] of Object.entries(profileFields)) {
    const file = 'common_' + profile.replace(/(\d+x\d+)/, '_$1') + '_font.bmp';
    const { raster } = decodeRaster(await fs.readFile(path.join(common, file)));
    const doc = documentFromRaster(raster, randomUUID(), 'fonts', 'Base');
    const h = doc.height / 120;
    const ink = new PlaneWriter(plane(doc.width, doc.height));
    for (let x = 0; x < doc.width; x++) ink.set(x, ('i'.charCodeAt(0) - 33) * h, 1);
    doc.layers.push(paintLayer('Edit', ink.finish()));
    const filename = settings[field] = profile + '.bmp';
    const image = { filename, folder: 'fonts', storage: 'gbaimage', document: doc, revision: randomUUID() };
    images.push({ image, field, file, profile });
  }
  const { plan } = workspace.prepare({ _resourceType: 'image-edits', session: workspace.session,
    changes: images.map(({ image }) => ({ id: image.document.assetId, image, expected: null })) }, [], 'save');
  workspace.persist(plan, 'Font.gbaproj', () => {});
  const assets = new ImageBuild(root, workspace.physical());
  try {
    assets.capture(collectRomAssetUsage([{ jsonContent: settings }]), () => assert.fail());
    const sources = assets.materialize();
    const nativeBuild = path.join(temp, 'artwork');
    const builder = new AssetBuilder(process.cwd(), nativeBuild);
    await builder.copyAssets(path.join(root, 'assets'), [], { images: sources, usage: collectRomAssetUsage([]) });
    await builder.applyFontOverrides(path.join(root, 'assets'), settings);
    assert.equal(sources.paths.size, images.length);
    for (const { image, field, file, profile } of images) {
      const target = path.join(nativeBuild, 'common/graphics', file);
      const bmp = await fs.readFile(target);
      const source = await fs.readFile(sources.paths.get('fonts/' + image.filename));
      assert.deepEqual(toBytes(decodeRaster(bmp).raster.pixels), toBytes(decodeRaster(source).raster.pixels));
      assert.deepEqual(JSON.parse(await fs.readFile(target.replace('.bmp', '.json'), 'utf8')),
        { type: 'sprite', height: image.document.height / 120 });
      const result = await page.evaluate(async ({ profile, field, width, height, reference, filename, source }) => {
        const document = { width, height, mode: 'rgba', palette: [], assetId: 'other' };
        const sheet = window.fontSheet({ folder: 'fonts', filename: 'anonymous.bmp', document }, [field]);
        const labels = [];
        const { glyphHeight, glyphWidth } = sheet;
        const row = sheet.rows[window.fontGlyphIndex('i')];
        const canvas = window.document.createElement('canvas');
        const context = canvas.getContext('2d');
        context.fillText = text => labels.push(text);
        window.drawFontGuides(context, sheet, { x: 80, y: -row.y * 8, zoom: 8, width: width * 8, height: height * 8 },
          { width: 340, height: 3 * glyphHeight * 8 }, false);
        window.electronAPI = { fetchImages: async () => ({ assets: [{ folder: 'fonts', id: reference, filename }],
          descriptors: [{ filename, source }] }) };
        const value = 'ilMW áêç\ni ';
        const data = await window.renderText(document, { value, font: { kind: 'project', profile }, align: 'left',
          color: 0xffeeeeee, size: 1, smooth: false }, reference);
        const sample = Array.from({ length: width }, (_, x) => !!window.readPixel(data.pixels, x, glyphHeight));
        const expected = Array.from({ length: width }, (_, x) => x < row.advance);
        const advances = Array.from(value.split('\n')[0], ch => window.fontCharacterWidth(profile, ch));
        return { sample, expected, labels, width: data.pixels.width, expectedWidth: advances.reduce((a, b) => a + b),
          height: data.pixels.height, glyphHeight, glyphWidth, profile: sheet.profile, advance: row.advance,
          name: data.text.font.assetId, count: sheet.rows.length, missing: data.missing };
      }, { field, profile, width: image.document.width, height: image.document.height,
        filename: image.filename, reference: image.document.assetId, source: 'data:image/bmp;base64,' + source.toString('base64') });
      assert.equal(result.count, 120);
      assert.equal(result.profile, profile);
      assert.equal(result.name, image.document.assetId);
      assert.equal(result.labels[0], 'i  ' + result.advance + 'px');
      assert.equal(result.labels.length, 3);
      assert.deepEqual(result.missing, []);
      assert.deepEqual(result.sample, result.expected);
      assert.equal(result.width, result.expectedWidth);
      assert.equal(result.height, 2 * result.glyphHeight);
    }
    await assert.rejects(fs.stat(path.join(root, 'assets/fonts')), /ENOENT/);
  } finally { assets.cleanup(); }
  console.log('Mapped fonts passed: legacy strips, five native sheets, guides, variable crop, text and build.');
} finally {
  await browser?.close();
  await fs.rm(temp, { recursive: true, force: true });
}
