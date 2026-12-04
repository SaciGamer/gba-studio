import { imageAssetFilename, type ImageAssetIdentity } from '../../../../shared/imageAssetIdentity';

export type ImageRename = { asset: ImageAssetIdentity; oldFilename: string };
const watcherRenames = new Map<string, { name: string; expires: number }>();
export function publishImageRename(detail: ImageRename) {
  watcherRenames.set(detail.asset.folder, { name: imageAssetFilename(detail.asset), expires: Date.now() + 2000 });
  window.dispatchEvent(new CustomEvent('gba-studio:image-renamed', { detail }));
}
export function consumeRenameWatch(directory: string, filenames: string[]): boolean {
  let decoded = directory;
  try { decoded = decodeURIComponent(directory); } catch { /* Keep undecodable source. */ }
  const folder = decoded.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? '';
  const pending = watcherRenames.get(folder);
  if (!pending) return false;
  watcherRenames.delete(folder);
  return pending.expires >= Date.now() && filenames.includes(pending.name);
}
export function renamedAssetPath(source: string, detail: ImageRename): string {
  const next = imageAssetFilename(detail.asset);
  if (source.includes(encodeURIComponent(detail.oldFilename))) return source.replace(encodeURIComponent(detail.oldFilename), encodeURIComponent(next));
  return source.replace(detail.oldFilename, next);
}
