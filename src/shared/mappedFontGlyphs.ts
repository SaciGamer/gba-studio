export const FIRST_MAPPED_ASCII = 33;
export const MAPPED_ASCII_COUNT = 94;
const LEGACY_ACCENTS = ['Á', 'É', 'Í', 'Ó', 'Ú', 'Ü', 'Ñ', 'á', 'é', 'í', 'ó', 'ú', 'ü', 'ñ', '¡', '¿'];
const PORTUGUESE_ACCENTS = ['Ç', 'ç', 'Ã', 'ã'];
export const CIRCUMFLEX_ACCENTS = ['Â', 'â', 'Ê', 'ê', 'Ô', 'ô'];
export const MAPPED_FONT_ACCENTS = [...LEGACY_ACCENTS, ...PORTUGUESE_ACCENTS, ...CIRCUMFLEX_ACCENTS];
export const LEGACY_FONT_GLYPH_COUNT = MAPPED_ASCII_COUNT + LEGACY_ACCENTS.length;
export const PORTUGUESE_FONT_GLYPH_COUNT = LEGACY_FONT_GLYPH_COUNT + PORTUGUESE_ACCENTS.length;
export const EXTENDED_FONT_GLYPH_COUNT = MAPPED_ASCII_COUNT + MAPPED_FONT_ACCENTS.length;

const fallbackRows = ['C', 'c', 'A', 'a', 'A', 'a', 'E', 'e', 'O', 'o']
  .map(character => character.charCodeAt(0) - FIRST_MAPPED_ASCII);

export function mappedFontFallbackRows(glyphCount: number): readonly number[] {
  if (glyphCount === LEGACY_FONT_GLYPH_COUNT) return fallbackRows;
  if (glyphCount === PORTUGUESE_FONT_GLYPH_COUNT) return fallbackRows.slice(PORTUGUESE_ACCENTS.length);
  return [];
}

const unsupportedMappedFontGlyph = new RegExp(`[^\\x20-\\x7E${MAPPED_FONT_ACCENTS.join('')}\\n]`, 'gu');

export function sanitizeMappedFontText(value: string): string {
  return value.normalize('NFC').replace(unsupportedMappedFontGlyph, '');
}

export function unsupportedMappedFontCharacters(value: string): string[] {
  return Array.from(new Set(value.normalize('NFC').match(unsupportedMappedFontGlyph) ?? []));
}
