import { deleteImageAsset } from './imageAssetCatalog';

/** Delete only the selected sheet, in both the project and its working copy. */
export async function deleteSpriteAsset(roots: Array<string | null | undefined>, filename: unknown) {
  if (typeof filename !== 'string' || filename.includes('\0') || /[\\/]/.test(filename) || !/\.(png|jpe?g|gif|bmp)$/i.test(filename)) {
    return { status: 'error', message: 'Invalid sprite filename.' };
  }
  return deleteImageAsset(roots, 'sprites', filename);
}
