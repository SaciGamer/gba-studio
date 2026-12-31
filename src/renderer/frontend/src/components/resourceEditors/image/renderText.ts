import { fontCharacterWidth, fontGlyphIndex, measureFontText, PREVIEW_FONTS } from '@/utils/fontMetrics';
import { loadMappedFontPreview } from '@/utils/mappedFontPreview';
import { projectImageUrl } from '@/utils/projectAssetCache';
import { findImageAsset, imageAssetFilenameFromResponse } from '../../../../../../shared/imageAssetIdentity';
import { EXTENDED_FONT_GLYPH_COUNT, sanitizeMappedFontText, unsupportedMappedFontCharacters } from '../../../../../../shared/mappedFontGlyphs';
import type { GlyphSource, LayerText, PixelDocument } from '../../../../../../shared/pixelImage/model';
import { assertDimensions, fromBytes, putRgba, withAlpha } from '../../../../../../shared/pixelImage/surface';
import { indexRgba } from '../../../../../../shared/pixelImage/palette';

function canvas(width: number, height: number) {
  assertDimensions(width, height);
  const result = document.createElement('canvas');
  result.width = width; result.height = height;
  return result.getContext('2d', { willReadFrequently: true })!;
}

function signature(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas;
  const pixels = ctx.getImageData(0, 0, width, height).data;
  let value = 0;
  for (let i = 3; i < pixels.length; i += 4) value = Math.imul(value ^ pixels[i], 16777619);
  return width + 'x' + height + '/' + (value >>> 0).toString(16);
}

type SystemFont = Extract<GlyphSource, { kind: 'system' }>;
function family(font: SystemFont, size: number) {
  return font.style + ' ' + size + 'px ' + JSON.stringify(font.family);
}

async function projectFont(font: Extract<GlyphSource, { kind: 'project' }>, reference: string | undefined, doc: PixelDocument) {
  const metrics = PREVIEW_FONTS[font.profile];
  let source: string;
  if (reference) {
    const catalog = await window.electronAPI.fetchImages('fonts');
    const file = imageAssetFilenameFromResponse(catalog, reference);
    if (!file) throw new Error('pixelImage.fontMissing');
    const asset = findImageAsset(catalog.assets ?? [], 'fonts', reference);
    if (asset?.id === doc.assetId || reference === doc.assetId) throw new Error('pixelImage.linkCycle');
    source = projectImageUrl(catalog, file);
    font = { ...font, assetId: asset?.id };
  } else {
    source = (await window.electronAPI.getCommonFontImages())[metrics.image];
    font = { kind: 'project', profile: font.profile };
  }
  const bitmap = source && await loadMappedFontPreview(source);
  if (!bitmap || bitmap.width !== metrics.glyphWidth || bitmap.height < metrics.glyphHeight * EXTENDED_FONT_GLYPH_COUNT)
    throw new Error('pixelImage.fontMissing');
  return { bitmap, font, metrics };
}

export async function renderText(doc: PixelDocument, input: LayerText, reference?: string, preferred?: number) {
  const { value, align, size, color, smooth } = input;
  let { font } = input;
  let ctx: CanvasRenderingContext2D;
  let marker: string;
  const lines = (font.kind === 'project' ? sanitizeMappedFontText(value) : value).split('\n');
  const offset = (width: number, w: number) => align === 'left' ? 0 : Math.floor((width - w) / (align === 'right' ? 1 : 2));
  let missing: string[] = [];
  if (font.kind === 'project') {
    const { profile } = font;
    const result = await projectFont(font, reference, doc);
    font = result.font;
    const { bitmap, metrics: { glyphWidth, glyphHeight } } = result;
    marker = signature(bitmap.getContext('2d')!);
    missing = unsupportedMappedFontCharacters(value);
    const measured = measureFontText(profile, lines.join('\n'));
    const width = Math.max(1, measured.width * size);
    ctx = canvas(width, measured.height * size);
    ctx.imageSmoothingEnabled = false;
    lines.forEach((line, y) => {
      let x = offset(width, measureFontText(profile, line).width * size);
      for (const ch of line) {
        const glyph = fontGlyphIndex(ch);
        const advance = fontCharacterWidth(profile, ch), crop = Math.min(advance, glyphWidth);
        if (glyph >= 0) ctx.drawImage(bitmap, 0, glyph * glyphHeight, crop, glyphHeight,
          x, y * glyphHeight * size, crop * size, glyphHeight * size);
        x += advance * size;
      }
    });
  } else {
    const sample = canvas(360, 44);
    sample.font = family(font, 28);
    await document.fonts?.load(sample.font);
    sample.fillText('GBa 013 @ Çé国ع', 1, 32);
    marker = signature(sample);
    sample.font = family(font, size);
    const measures = lines.map(line => sample.measureText(line));
    const inset = Math.ceil(Math.max(0, ...measures.map(m => m.actualBoundingBoxLeft)));
    const width = inset + Math.ceil(Math.max(1, ...measures.map(m => Math.max(m.width, m.actualBoundingBoxRight))));
    const top = Math.ceil(Math.max(size, ...measures.map(m => m.actualBoundingBoxAscent)));
    const step = top + Math.ceil(Math.max(size * .2, ...measures.map(m => m.actualBoundingBoxDescent)));
    ctx = canvas(width, step * lines.length);
    ctx.font = family(font, size);
    ctx.textBaseline = 'alphabetic';
    lines.forEach((line, i) => ctx.fillText(line, inset + offset(width - inset, Math.ceil(measures[i].width)), i * step + top));
  }

  const { width, height } = ctx.canvas;
  const bytes = new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
  const binding = preferred && doc.palette[preferred] === (color & 0xffffff) ? new Uint8Array(width * height) : undefined;
  for (let i = 0; i < bytes.length; i += 4) {
    const coverage = font.kind === 'system' && smooth ? bytes[i + 3] : bytes[i + 3] >= 128 ? 255 : 0;
    const alpha = Math.round(coverage * (color >>> 24) / 255);
    putRgba(bytes, i, alpha ? withAlpha(color, alpha) : 0);
    if (binding && alpha) binding[i >> 2] = preferred!;
  }
  const text: LayerText = { ...input, font, signature: marker };
  const pixels = doc.mode === 'rgba' ? fromBytes(width, height, 4, bytes) :
    fromBytes(width, height, 1, indexRgba(bytes, doc.palette, 0, binding));
  return { text, pixels, missing, bindings: binding && doc.mode === 'rgba' ? fromBytes(width, height, 1, binding) : undefined };
}
