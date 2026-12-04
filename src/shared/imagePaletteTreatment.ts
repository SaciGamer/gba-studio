export const IMAGE_PALETTE_LIMITS = [0, 16, 32, 64, 128, 256] as const;
export type ImagePaletteLimit = typeof IMAGE_PALETTE_LIMITS[number];
export type ImagePaletteTreatment = { equalize: boolean; limit: ImagePaletteLimit };
export const IMAGE_PALETTE_FOLDERS = ['backgrounds', 'backgrounds-hd', 'tilesets', 'auto-tiles', 'avatars', 'emotes'] as const;

export function normalizeImagePaletteTreatment(value: unknown): ImagePaletteTreatment {
  const input = value as Partial<ImagePaletteTreatment> | null | undefined;
  const limit = input?.limit ?? 0;
  return {
    equalize: input?.equalize === true,
    limit: IMAGE_PALETTE_LIMITS.includes(limit) ? limit : 0,
  };
}
