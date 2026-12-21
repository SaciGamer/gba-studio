import {
  imageAssetFilename, imageAssetStem, imageAssetSymbol, validImageAssetName,
  type ImageAssetFolder, type ImageAssetIdentity,
} from '../imageAssetIdentity';
import { EXTENDED_FONT_GLYPH_COUNT, mappedFontFallbackRows } from '../mappedFontGlyphs';
import { checkDocumentSize, type FontProfile, type OutputProfile, type PixelDocument } from './model';
import { MAX_DOCUMENT_BYTES, MAX_PIXELS, MAX_SIDE, storageBytes } from './surface';

export const profileFields: Record<FontProfile, string> = {
  fixed8x8: 'font8x8Image', fixed8x16: 'font8x16Image', variable8x8: 'font8x8VariablesImage',
  variable8x16: 'font8x16VariablesImage', variable16x16: 'font16x16VariablesImage',
};

export function profilesFor(folder: ImageAssetFolder): OutputProfile[] {
  if (folder === 'backgrounds-hd') return ['direct'];
  if (folder === 'cartridge') return ['cover'];
  return ['indexed16', 'indexed256'];
}

export function validDimensions(folder: ImageAssetFolder, width: number, height: number, font?: FontProfile) {
  if (![width, height].every(value => Number.isInteger(value) && value >= 1 && value <= MAX_SIDE)) return 'invalidDimensions';
  if (width * height > MAX_PIXELS || storageBytes(width, height, 4) > MAX_DOCUMENT_BYTES) return 'memoryLimit';
  if (folder === 'backgrounds' && (width > 16384 || height > 16384)) return 'backgroundLimit';
  if (folder === 'avatars' && (width !== height || ![16, 32].includes(width))) return 'avatarSize';
  if (folder === 'emotes' && (width !== height || ![8, 16, 32].includes(width))) return 'emoteSize';
  if (folder === 'fonts') {
    const glyphWidth = font === 'variable16x16' ? 16 : 8;
    const heights = font ? [font.endsWith('x8') ? 8 : 16] : width === 16 ? [16] : [8, 16];
    if (font && width !== glyphWidth || ![8,16].includes(width) ||
        !heights.some(h => height % h === 0 &&
          (height / h >= EXTENDED_FONT_GLYPH_COUNT || mappedFontFallbackRows(height / h).length > 0))) return 'fontSize';
  }
  return undefined;
}

export function imageProblem(folder: ImageAssetFolder, doc: PixelDocument) {
  checkDocumentSize(doc);
  if (!profilesFor(folder).includes(doc.outputProfile)) return 'invalidProfile';
  return validDimensions(folder, doc.width, doc.height, doc.fontProfile);
}

export function availableName(folder: ImageAssetFolder, requested: string, assets: readonly ImageAssetIdentity[], exclude?: string): boolean {
  const name = imageAssetStem(requested);
  if (!name || name !== name.trim() || name.endsWith('.') || name.length > 200 ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) || name.includes('/') ||
      !validImageAssetName(folder, name + '.bmp')) return false;
  const symbol = imageAssetSymbol(name + '.bmp');
  if (folder === 'ui' && ['common_frame','common_cursor','common_frame_original'].includes(symbol)) return false;
  return !assets.some(asset => asset.id !== exclude && asset.folder === folder &&
    [imageAssetFilename(asset), asset.originalFilename ?? '', ...(asset.aliases ?? [])].some(value => value &&
      (value.toLowerCase() === name.toLowerCase() || imageAssetSymbol(value) === symbol)));
}

export function proposeName(folder: ImageAssetFolder, base: string, assets: readonly ImageAssetIdentity[]) {
  let name = base.replace(/\.(?:bmp|png|webp|jpe?g|gif|gbaimage)$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .trim().slice(0, 190).replace(/[. ]+$/g, '') || 'art';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = '_' + name;
  for (let i = 0; i < 10000; i++) {
    const proposed = i ? name + '_' + i : name;
    if (availableName(folder, proposed + '.bmp', assets)) return proposed;
  }
  throw new Error('pixelImage.nameConflict');
}
