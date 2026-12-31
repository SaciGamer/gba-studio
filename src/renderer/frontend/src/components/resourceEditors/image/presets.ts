import { PREVIEW_FONTS } from '@/utils/fontMetrics';
import { EXTENDED_FONT_GLYPH_COUNT } from '../../../../../../shared/mappedFontGlyphs';
import { type ImageAssetFolder } from '../../../../../../shared/imageAssetIdentity';
import { defaultColors, defaultProfile, FONT_PROFILES, type FontProfile, type ImageRecipe } from '../../../../../../shared/pixelImage/model';

function recipe(folder: ImageAssetFolder, width: number, height: number, cell = 8, name: string = folder, fontProfile?: FontProfile): ImageRecipe {
  const outputProfile = defaultProfile(folder);
  const preset = fontProfile && PREVIEW_FONTS[fontProfile];
  return { name, folder, width, height, outputProfile, fontProfile,
    mode: outputProfile === 'direct' || outputProfile === 'cover' ? 'rgba' : outputProfile,
    palette: defaultColors, grid: { width: preset ? preset.glyphWidth : cell, height: preset ? preset.glyphHeight : cell, x: 0, y: 0 } };
}

export const presets = [
  recipe('sprites', 64, 16, 16),
  recipe('backgrounds', 240, 160),
  recipe('backgrounds-hd', 240, 160),
  recipe('tilesets', 128, 128),
  recipe('auto-tiles', 64, 48),
  recipe('avatars', 32, 32),
  recipe('emotes', 16, 16),
  recipe('ui', 8, 8, 8, 'cursor'),
  recipe('ui', 16, 16, 8, 'pause'),
  recipe('ui', 32, 32, 8, 'frame'),
  ...FONT_PROFILES.map(profile => {
    const font = PREVIEW_FONTS[profile];
    return recipe('fonts', font.glyphWidth, font.glyphHeight * EXTENDED_FONT_GLYPH_COUNT, font.glyphWidth, profile, profile);
  }),
  recipe('cartridge', 170, 87),
];

export const imageFolders = [...new Set(presets.map(item => item.folder))];

// Sprite Editor assets remain available for creation and contextual editing.
export const imageLibraryFolders: readonly ImageAssetFolder[] = [
  'backgrounds', 'backgrounds-hd', 'auto-tiles', 'tilesets', 'fonts', 'cartridge',
];

export function presetFor(folder: ImageAssetFolder, frame?: { width: number; height: number }) {
  const item = presets.find(p => p.folder === folder)!;
  if (frame && folder === 'sprites' && frame.width && frame.height) return {
    ...item, width: frame.width * 4, height: frame.height, grid: { ...item.grid, width: frame.width, height: frame.height },
  };
  return item;
}
