import { EXTENDED_FONT_GLYPH_COUNT, mappedFontFallbackRows } from '../../../../shared/mappedFontGlyphs';
import { loadPaletteTransparentImage } from './paletteTransparency';

export async function loadMappedFontPreview(source: string): Promise<HTMLCanvasElement | null> {
  const canvas = await loadPaletteTransparentImage(source);
  if (!canvas) return null;

  if (canvas.width !== 8 && canvas.width !== 16) return canvas;
  const glyphHeight = canvas.width === 8 && mappedFontFallbackRows(canvas.height / 8).length ? 8 : 16;
  const glyphCount = canvas.height / glyphHeight;
  const fallbackRows = mappedFontFallbackRows(glyphCount);
  if (!fallbackRows.length) return canvas;

  const expanded = document.createElement('canvas');
  expanded.width = canvas.width;
  expanded.height = EXTENDED_FONT_GLYPH_COUNT * glyphHeight;
  const context = expanded.getContext('2d');
  if (!context) return canvas;
  context.drawImage(canvas, 0, 0);
  fallbackRows.forEach((row, index) => {
    context.drawImage(canvas, 0, row * glyphHeight, canvas.width, glyphHeight,
      0, (glyphCount + index) * glyphHeight, canvas.width, glyphHeight);
  });
  return expanded;
}
