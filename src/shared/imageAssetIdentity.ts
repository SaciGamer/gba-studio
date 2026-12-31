import type { ImagePaletteTreatment } from './imagePaletteTreatment';
export const IMAGE_ASSET_FOLDERS = ['tilesets', 'auto-tiles', 'ui', 'fonts', 'avatars', 'emotes', 'cartridge', 'backgrounds', 'backgrounds-hd', 'sprites'] as const;
export type ImageAssetFolder = typeof IMAGE_ASSET_FOLDERS[number];
export type ImageAssetIdentity = {
  /** An absent discriminator is the original, flat-file layout. */
  sourceKind?: 'raster' | 'gbaimage';
  /** Imported non-BMP original retained when a layered document supersedes it. */
  originalFilename?: string;
  /** Allows undo of a conversion only while the retained file is unchanged. */
  originalFingerprint?: string;
  id: string; folder: ImageAssetFolder; filename: string; sourceFilename?: string; aliases?: string[]; fingerprint?: string; sourceSize?: number; sourceModifiedAt?: number; sourceFileId?: string; _resourceType?: string; paletteTreatment?: ImagePaletteTreatment };
/** Only sprite sheets may live in subdirectories. Store separators portably. */
export function validImageAssetName(folder: string, name: unknown): name is string {
  if (typeof name !== 'string' || !name || name.includes('\\') || (folder !== 'sprites' && name.includes('/'))) return false;
  return name.split('/').every(part => part !== '' && part !== '.' && part !== '..' && !/[<>:"|?*\x00-\x1f]/.test(part))
    && /\.(png|bmp|gif|jpe?g|webp)$/i.test(name);
}

export const imageAssetFilename = (asset: ImageAssetIdentity) => asset.sourceFilename ?? asset.filename;
const key = (value: string) => value.replace(/\\/g, '/').toLowerCase();
export const imageAssetStem = (value: string) => value.replace(/\.[^/.]+$/, '');
export const imageAssetSymbol = (value: string) => {
  let symbol = imageAssetStem(value).normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^A-Za-z0-9_]/g, '_').toLowerCase().replace(/_+/g, '_');
  if (!/^[a-z]/.test(symbol)) symbol = `a_${symbol}`;
  return symbol;
};

export function findImageAsset(assets: readonly ImageAssetIdentity[], folder: string, reference: unknown): ImageAssetIdentity | undefined {
  if (typeof reference !== 'string' || !reference) return;
  const exact = assets.find(asset => asset.folder === folder && asset.id === reference);
  if (exact) return exact;
  const matches = assets.filter(asset => asset.folder === folder && [imageAssetFilename(asset), imageAssetStem(imageAssetFilename(asset)), imageAssetSymbol(imageAssetFilename(asset)), ...(asset.aliases ?? [])].some(alias => key(alias) === key(reference)));
  return matches.length === 1 ? matches[0] : undefined;
}

/** Catalog responses keep filenames for browsing; references are the independent resource UUID. */
export function imageAssetFiles(response: any): Array<{ id: string; name: string; path: string; aliases?: string[] }> {
  if (response?.status !== 'success') return [];
  return (response.fileImages ?? []).map((name: string) => {
    const asset = (response.assets ?? []).find((item: ImageAssetIdentity) => imageAssetFilename(item) === name);
    const descriptor = response.descriptors?.find((entry: { filename: string }) => entry.filename === name);
    const encoded = name.split('/').map(encodeURIComponent).join('/');
    const path = descriptor?.source ?? String(response.localPath ?? '').replace(/[\\/]+$/, '') + '/' + encoded;
    return { id: asset?.id ?? name, name, path, ...(asset?.aliases ? { aliases: asset.aliases } : {}) };
  });
}

export function imageAssetFilenameFromResponse(response: any, reference: string | null | undefined): string | undefined {
  if (!reference) return;
  const asset = (response?.assets ?? []).find((item: ImageAssetIdentity) => item.id === reference || [imageAssetFilename(item), ...(item.aliases ?? [])].includes(reference));
  return asset ? imageAssetFilename(asset) : (response?.fileImages ?? []).find((filename: string) => filename === reference);
}

const referenceFolders: Record<string, ImageAssetFolder> = {
  selectedTilesetId: 'tilesets', targetTilesetId: 'tilesets', tilesetId: 'tilesets',
  autoTileId: 'auto-tiles', uiCursorImage: 'ui', uiFrameImage: 'ui', uiDialoguePauseImage: 'ui',
  font8x8Image: 'fonts', font8x16Image: 'fonts', font8x8VariablesImage: 'fonts', font8x16VariablesImage: 'fonts', font16x16VariablesImage: 'fonts',
  avatarImage: 'avatars', avatarId: 'avatars', emoteId: 'emotes', cartridgeImage: 'cartridge',
};

/** Resolve declared image references. Only sprites and backgrounds store
 * their source as a filename, independently of their own resource UUID. */
export function mapImageAssetReferences<T>(input: T, assets: readonly ImageAssetIdentity[], target: 'uuid' | 'filename' = 'uuid'): T {
  const reference = (value: any, folder: ImageAssetFolder): any => {
    if (typeof value !== 'string' || !value) return value;
    const auto = value.startsWith('auto-tile:');
    const actualFolder = auto ? 'auto-tiles' : folder;
    const asset = findImageAsset(assets, actualFolder, auto ? value.slice(10) : value);
    if (!asset) return value;
    const resolved = target === 'uuid' ? asset.id : actualFolder === 'emotes' ? imageAssetSymbol(imageAssetFilename(asset))
      : actualFolder === 'tilesets' || actualFolder === 'auto-tiles' ? imageAssetStem(imageAssetFilename(asset)) : imageAssetFilename(asset);
    return auto ? `auto-tile:${resolved}` : resolved;
  };
  const list = (value: any): any => {
    if (!Array.isArray(value)) return reference(value, 'tilesets');
    const next = value.map(list);
    return next.some((item, index) => item !== value[index]) ? next : value;
  };
  const visit = (value: any): any => {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) {
      const next = value.map(visit);
      return next.some((item, index) => item !== value[index]) ? next : value;
    }
    let changed = false;
    const next: Record<string, any> = {};
    const folder = value._resourceType === 'sprite' ? value.sourceFolder ?? 'sprites' :
      value._resourceType === 'background' ? value.hd ? 'backgrounds-hd' : 'backgrounds' : undefined;
    for (const [field, child] of Object.entries(value)) {
      const source = field === 'filename' && folder && typeof child === 'string' && child
        ? findImageAsset(assets, folder, child) : undefined;
      const updated = source ? imageAssetFilename(source)
        : Object.prototype.hasOwnProperty.call(referenceFolders, field) ? reference(child, referenceFolders[field])
        : field === 'tileMapTilesetIds' || field === 'frameTilesetIds' ? list(child)
        : field === 'tilesetViews' && child && typeof child === 'object' ? (() => { const entries = Object.entries(child); return entries.some(([id]) => reference(id, 'tilesets') !== id) ? Object.fromEntries(entries.map(([id, view]) => [reference(id, 'tilesets'), view])) : child; })()
        : visit(child);
      next[field] = updated;
      if (updated !== child) changed = true;
    }
    return changed ? { ...next, ...(value._resourceType && target === 'uuid' ? { _saved: false } : {}) } : value;
  };
  return visit(input);
}

/** Background/sprite resources already own UUIDs; renaming only changes their source filename. */
export function applyImageAssetRename<T>(input: T, asset: ImageAssetIdentity, oldFilename: string): T {
  const mapped = mapImageAssetReferences(input, [asset]);
  const visit = (value: any): any => {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) { const next = value.map(visit); return next.some((item, index) => item !== value[index]) ? next : value; }
    const folder = value._resourceType === 'sprite' ? value.sourceFolder ?? 'sprites' : value._resourceType === 'background' ? value.hd ? 'backgrounds-hd' : 'backgrounds' : undefined;
    const next = Object.fromEntries(Object.entries(value).map(([field, child]) => [field, visit(child)]));
    if (folder === asset.folder && value.filename === oldFilename) return { ...next, filename: imageAssetFilename(asset), _saved: false };
    return Object.keys(next).some(field => next[field] !== value[field]) ? next : value;
  };
  return visit(mapped);
}
