import { fontCharacterWidth, fontGlyphIndex, PREVIEW_FONTS } from '@/utils/fontMetrics';
import { FIRST_MAPPED_ASCII, MAPPED_ASCII_COUNT, MAPPED_FONT_ACCENTS,
  EXTENDED_FONT_GLYPH_COUNT, mappedFontFallbackRows } from '../../../../../../shared/mappedFontGlyphs';
import type { ImageRevision } from '../../../../../../shared/pixelImage/contracts';
import { FONT_PROFILES } from '../../../../../../shared/pixelImage/model';
import { profileFields, validDimensions } from '../../../../../../shared/pixelImage/requirements';
import type { Viewport } from '../../../../../../shared/pixelImage/viewport';

const characters = [
  ...Array.from({ length: MAPPED_ASCII_COUNT }, (_, index) => String.fromCharCode(FIRST_MAPPED_ASCII + index)),
  ...MAPPED_FONT_ACCENTS,
];

export function fontSheet(image: ImageRevision, settings: string[]) {
  if (image.folder !== 'fonts') return;
  const { width, height, fontProfile } = image.document;
  const profiles = FONT_PROFILES.filter(id => !validDimensions('fonts', width, height, id));
  const exact = profiles.filter(id => {
    const count = height / PREVIEW_FONTS[id].glyphHeight;
    return count === EXTENDED_FONT_GLYPH_COUNT || mappedFontFallbackRows(count).length;
  });
  // Flat sheets have no stored profile. Prefer the project binding and then
  // exact row counts, since an 8x16 strip is also a valid oversized 8x8 one.
  const likely = exact.length ? exact : profiles;
  const profile = profiles.find(id => id === fontProfile) ??
    profiles.find(id => settings.includes(profileFields[id])) ??
    likely.find(id => PREVIEW_FONTS[id].variable === /variable/i.test(image.filename)) ?? likely[0];
  if (!profile) return;
  const { glyphHeight, glyphWidth } = PREVIEW_FONTS[profile];
  const rows = characters.slice(0, height / glyphHeight).map(character => {
    const index = fontGlyphIndex(character);
    return { character, index, y: index * glyphHeight, advance: fontCharacterWidth(profile, character) };
  });
  return { profile, profiles, glyphHeight, glyphWidth, rows };
}

export type FontSheet = NonNullable<ReturnType<typeof fontSheet>>;

export function drawFontGuides(ctx: CanvasRenderingContext2D, sheet: FontSheet, view: Viewport,
  screen: { width: number; height: number }, tiled: boolean) {
  const { x, y, width, zoom } = view;
  const h = sheet.glyphHeight * zoom;
  if (h < 4 || x > screen.width || x + width < 0) return;
  const first = Math.max(0, Math.floor(-y / h));
  const end = Math.min(sheet.rows.length, Math.ceil((screen.height - y) / h));
  const left = x - 66 >= 0 ? x - 66 : x + width + 6;
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 12px monospace';
  ctx.direction = 'ltr';
  ctx.strokeStyle = '#ee823a';
  for (let i = first; i < end; i++) {
    const { character, advance } = sheet.rows[i];
    const top = y + i * h;
    const w = advance * zoom;
    ctx.fillStyle = 'rgba(18,26,42,.32)';
    if (w < width) ctx.fillRect(x + w, top, width - w, h);
    ctx.strokeRect(x, top, w, h);
    if (h >= 19 && !tiled && left + 60 <= screen.width) {
      ctx.fillStyle = '#253147';
      ctx.fillRect(left, top + h / 2 - 9, 60, 18);
      ctx.fillStyle = '#fff';
      ctx.fillText(character + '  ' + advance + 'px', left + 4, top + h / 2);
    }
  }
  ctx.restore();
}
