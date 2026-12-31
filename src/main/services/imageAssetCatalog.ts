import fs from 'fs';
import path from 'path';
import { createHash, randomUUID } from 'crypto';
import { validate as isUuid } from 'uuid';
import { archiveProjectResource, atomicProjectWrite } from './atomicProjectFile';
import { imageSourcePath, listImageFiles, projectPath } from './pixelImage/paths';
import { IMAGE_ASSET_FOLDERS, validImageAssetName, applyImageAssetRename, imageAssetFilename, imageAssetStem, imageAssetSymbol, type ImageAssetIdentity } from '../../shared/imageAssetIdentity';

const image = (filename: string) => /\.(png|bmp|gif|jpe?g|webp)$/i.test(filename);
const resourceMatchesImage = (resource: any, folder: string, filename: string) => {
  if (resource._resourceType === 'image-asset') return resource.folder === folder && imageAssetFilename(resource) === filename;
  if (resource._resourceType === 'sprite') return folder === (resource.sourceFolder ?? 'sprites') && resource.filename === filename;
  if (resource._resourceType === 'background') return (resource.hd ? 'backgrounds-hd' : 'backgrounds') === folder && resource.filename === filename;
  return false;
};
const assetResourceFolders = (folder: string) => new Set([
  folder, folder === 'backgrounds-hd' ? 'backgrounds' : folder,
  ...(folder === 'emotes' || folder === 'avatars' || folder === 'ui' ? ['sprites'] : []), 'image-assets',
]);
function visitActiveResources(directory: string, visit: (file: string, resource: any) => void) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) visitActiveResources(file, visit);
    else if (entry.isFile() && /\.gbasres$/i.test(entry.name)) visit(file, JSON.parse(fs.readFileSync(file, 'utf8')));
  }
}
const rootsOf = (roots: Array<string | null | undefined>) => [...new Set(roots.filter((root): root is string => Boolean(root)).map(root => path.resolve(root)))].filter(root => fs.existsSync(root));
export const catalogFiles = (root: string): string[] => {
  const files: string[] = [];
  const visit = (directory: string, legacy = false) => {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(filename, legacy);
      else if (entry.isFile() && (entry.name === 'image-asset.gbasres' || legacy && entry.name.endsWith('.gbasres'))) files.push(filename);
    }
  };
  for (const folder of IMAGE_ASSET_FOLDERS) visit(path.join(root, 'project', folder));
  visit(path.join(root, 'project', 'image-assets'), true);
  return files;
};
function parseAsset(filename: string, text: string): ImageAssetIdentity {
  const asset = JSON.parse(text);
  if (asset._resourceType !== 'image-asset' || !isUuid(asset.id) || !IMAGE_ASSET_FOLDERS.includes(asset.folder) || !validImageAssetName(asset.folder, imageAssetFilename(asset)) ||
      (asset.originalFilename !== undefined && !validImageAssetName(asset.folder, asset.originalFilename)) ||
      (asset.sourceKind !== undefined && !['raster', 'gbaimage'].includes(asset.sourceKind))) throw new Error(`Invalid image asset identity: ${filename}`);
  return asset as ImageAssetIdentity;
}
const read = (root: string): ImageAssetIdentity[] => catalogFiles(root).map(file => parseAsset(file, fs.readFileSync(file, 'utf8')));
export const readImageAssetCatalog = (root: string): ImageAssetIdentity[] => read(root);

export function updateImageAssetRecord(projectRoots: Array<string | null | undefined>, asset: ImageAssetIdentity): void {
  write(rootsOf(projectRoots), asset);
}

/** Remove the source, its identity and its own resource configurations in both copies. */
export async function deleteImageAsset(projectRoots: Array<string | null | undefined>, folder: unknown, filename: unknown) {
  if (typeof folder !== 'string' || !IMAGE_ASSET_FOLDERS.includes(folder as ImageAssetIdentity['folder'])
    || !validImageAssetName(folder, filename) || !image(filename)) {
    return { status: 'error', message: 'Invalid image asset.' };
  }
  const roots = rootsOf(projectRoots);
  if (!roots.length) return { status: 'error', message: 'No project is currently open.' };
  try {
    const deletedResourceIds = new Set<string>();
    const deletedImageIds = new Set<string>();
    const candidates: Array<{ file: string; resource: any }> = [];
    for (const root of roots) {
      for (const category of assetResourceFolders(folder)) {
        visitActiveResources(path.join(root, 'project', category), (file, resource) => {
          candidates.push({ file, resource });
          if (resourceMatchesImage(resource, folder, filename) && typeof resource.id === 'string') {
            (resource._resourceType === 'image-asset' ? deletedImageIds : deletedResourceIds).add(resource.id);
          }
        });
      }
    }
    for (const root of roots) {
      const asset = read(root).find(a => a.folder === folder && imageAssetFilename(a) === filename);
      const target = asset ? imageSourcePath(root, asset) : projectPath(root, 'assets', folder, filename);
      await fs.promises.rm(target, { force: true });
    }
    for (const { file, resource } of candidates) {
      const ids = resource._resourceType === 'image-asset' ? deletedImageIds
        : ['sprite', 'background'].includes(resource._resourceType) ? deletedResourceIds : undefined;
      if (ids?.has(resource.id) || resourceMatchesImage(resource, folder, filename)) archiveProjectResource(file);
    }
    return { status: 'success', deletedResourceIds: [...deletedResourceIds] };
  } catch (error) {
    console.error('Unable to delete image asset:', error);
    return { status: 'error', message: 'Unable to delete image asset.' };
  }
}

// Copying a project changes its inodes and often the timestamps of every
// raster. Keep those local hints for rename detection without dirtying every
// identity on another computer. Source replacement is still checked by hash.
type SourceInfo = Pick<ImageAssetIdentity, 'fingerprint' | 'sourceSize' | 'sourceFileId' | 'sourceModifiedAt'>;
const observed = new Map<string, SourceInfo>();
const createCatalogWriter = (roots: string[], assets?: Map<string, ImageAssetIdentity>) => {
  const indexes = new Map(roots.map(root => {
    const files = catalogFiles(root).map(filename => ({ filename, text: fs.readFileSync(filename, 'utf8') }));
    return [root, files.map(file => {
      const asset = parseAsset(file.filename, file.text);
      if (assets && !assets.has(asset.id)) assets.set(asset.id, asset);
      return { ...file, id: asset.id };
    })] as const;
  }));
  return (asset: ImageAssetIdentity) => {
  const text = JSON.stringify(asset, null, 2);
  for (const root of roots) {
    const base = projectPath(root, 'project', asset.folder);
    const name = imageAssetStem(imageAssetFilename(asset)).toLowerCase().replace(/\s+/g, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '') || 'unnamed';
    let destination = path.join(base, name, 'image-asset.gbasres');
    let suffix = 1;
    const files = indexes.get(root)!;
    while (files.some(file => file.filename === destination && file.id !== asset.id)) {
      destination = path.join(base, `${name}_${suffix++}`, 'image-asset.gbasres');
    }
    const previousFiles = files.filter(file => file.filename !== destination && file.id === asset.id);
    const current = files.find(file => file.filename === destination);
    if (current?.text !== text) atomicProjectWrite(destination, text, true);
    // Keep the old named folder's last complete resource as a backup.
    for (const previous of previousFiles) {
      atomicProjectWrite(`${previous.filename}.bak`, previous.text);
      fs.unlinkSync(previous.filename);
    }
    indexes.set(root, [...files.filter(file => file.id !== asset.id), { filename: destination, id: asset.id, text }]);
  }
  };
};
const write = (roots: string[], asset: ImageAssetIdentity) => createCatalogWriter(roots)(asset);

/** Stable identities are persisted with the project, independently of the file's display name. */
export function ensureImageAssetCatalog(projectRoots: Array<string | null | undefined>, onlyFolder?: string, onRename?: (asset: ImageAssetIdentity, oldFilename: string) => void, protectedImage?: (id: string) => boolean): ImageAssetIdentity[] {
  const roots = rootsOf(projectRoots);
  const assets = new Map<string, ImageAssetIdentity>();
  const persist = createCatalogWriter(roots, assets);
  // Migrate legacy UUID filenames, including identities whose source is missing.
  for (const asset of assets.values()) persist(asset);
  for (const folder of IMAGE_ASSET_FOLDERS) {
    if (onlyFolder && folder !== onlyFolder) continue;
    const directory = roots.map(root => path.join(root, 'assets', folder)).find(candidate => fs.existsSync(candidate));
    if (!directory) continue;
    const reserved = new Set<string>();
    for (const item of assets.values()) {
      if (item.folder !== folder) continue;
      if (item.sourceKind === 'gbaimage') reserved.add(imageAssetFilename(item).toLowerCase());
      if (item.originalFilename) reserved.add(item.originalFilename.toLowerCase());
    }
    const filenames = listImageFiles(path.dirname(path.dirname(directory)), folder).filter(name => !reserved.has(name.toLowerCase()));
    const missing = [...assets.values()].filter(asset => asset.sourceKind !== 'gbaimage' && asset.folder === folder && !filenames.includes(imageAssetFilename(asset)));
    const newHashes = new Map<string, string>();
    const hash = (filename: string) => {
      if (!newHashes.has(filename)) newHashes.set(filename, createHash('sha256').update(fs.readFileSync(path.join(directory, filename))).digest('hex'));
      return newHashes.get(filename)!;
    };
    for (const filename of filenames) {
      let asset = [...assets.values()].find(item => item.folder === folder && imageAssetFilename(item) === filename);
      const stat = fs.statSync(path.join(directory, filename));
      const identity = fs.statSync(path.join(directory, filename), { bigint: true });
      const sourceFileId = identity.ino ? `${identity.dev}:${identity.ino}` : undefined;
      const source = path.join(directory, filename);
      const previous = observed.get(source);
      const known = previous?.fingerprint === asset?.fingerprint ? previous ?? asset : asset;
      const fingerprint = known?.fingerprint && known.sourceSize === stat.size && known.sourceModifiedAt === stat.mtimeMs
        && known.sourceFileId === sourceFileId ? known.fingerprint : hash(filename);
      if (observed.size >= 4096) observed.delete(observed.keys().next().value!);
      observed.set(source, { fingerprint, sourceSize: stat.size, sourceModifiedAt: stat.mtimeMs, sourceFileId });
      if (!asset) {
        const sameFile = sourceFileId ? missing.filter(item => {
          const hint = observed.get(path.join(directory, imageAssetFilename(item)));
          return (hint?.fingerprint === item.fingerprint ? hint?.sourceFileId ?? item.sourceFileId : item.sourceFileId) === sourceFileId;
        }) : [];
        const matches = missing.filter(item => item.fingerprint === fingerprint);
        const newMatches = matches.length === 1 && filenames.filter(candidate =>
          ![...assets.values()].some(item => item.folder === folder && imageAssetFilename(item) === candidate)
          && hash(candidate) === fingerprint);
        if (sameFile.length === 1) asset = sameFile[0];
        else if (newMatches && newMatches.length === 1) asset = matches[0];
      }
      const oldFilename = asset ? imageAssetFilename(asset) : undefined;
      const aliases = [...new Set([...(asset?.aliases ?? []), ...(asset ? [imageAssetFilename(asset), imageAssetStem(imageAssetFilename(asset)), imageAssetSymbol(imageAssetFilename(asset))] : []), filename, imageAssetStem(filename), imageAssetSymbol(filename)])];
      if (asset && oldFilename === filename && asset.fingerprint === fingerprint &&
          asset.filename === filename && asset.sourceFilename === filename &&
          aliases.length === asset.aliases?.length) continue;
      asset = { ...asset, id: asset?.id ?? randomUUID(), _resourceType: 'image-asset', folder, filename, sourceFilename: filename, aliases, fingerprint, sourceSize: stat.size, sourceModifiedAt: stat.mtimeMs, sourceFileId };
      assets.set(asset.id, asset);
      persist(asset);
      if (oldFilename && oldFilename !== filename) {
        updateRenamedImageReferences(roots, asset, oldFilename);
        onRename?.(asset, oldFilename);
      }
    }
  }
  // A rename can leave an older identity behind when the new filename was
  // catalogued first. Recover only missing files with one exact content match.
  // Layered sources have no raster in assets. Keep the identity even when
  // the document is missing so the editor can report the broken reference.
  const present = (asset: ImageAssetIdentity) => asset.sourceKind === 'gbaimage' || roots.some(root => fs.existsSync(path.join(root, 'assets', asset.folder, imageAssetFilename(asset))));
  const recovered = new Set<string>();
  const groups = new Map<string, ImageAssetIdentity[]>();
  for (const asset of assets.values()) {
    if (!present(asset)) continue;
    const key = `${asset.folder}:${imageAssetFilename(asset)}`;
    groups.set(key, [...(groups.get(key) ?? []), asset]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const target = [...group].sort((a, b) => (b.aliases?.length ?? 0) - (a.aliases?.length ?? 0) || a.id.localeCompare(b.id))[0];
    const aliases = [...new Set([...(target.aliases ?? []), ...group.filter(asset => asset.id !== target.id).flatMap(asset => [asset.id, ...(asset.aliases ?? [])])])];
    const repaired = { ...target, aliases };
    assets.set(target.id, repaired);
    for (const asset of group) if (asset.id !== target.id) recovered.add(asset.id);
    if (aliases.length !== (target.aliases?.length ?? 0)) {
      persist(repaired);
      updateRenamedImageReferences(roots, repaired, imageAssetFilename(target));
      onRename?.(repaired, imageAssetFilename(target));
    }
  }
  for (const missing of assets.values()) {
    if (protectedImage?.(missing.id) || (onlyFolder && missing.folder !== onlyFolder) || present(missing) || !missing.fingerprint) continue;
    const matches = [...assets.values()].filter(asset => !recovered.has(asset.id) && asset.sourceKind !== 'gbaimage' && asset.folder === missing.folder && asset.fingerprint === missing.fingerprint && present(asset));
    if (matches.length !== 1) continue;
    const target = matches[0];
    const repaired = { ...target, aliases: [...new Set([...(target.aliases ?? []), missing.id, imageAssetFilename(missing), ...(missing.aliases ?? [])])] };
    assets.set(target.id, repaired);
    if (!target.aliases?.includes(missing.id)) {
      persist(repaired);
      updateRenamedImageReferences(roots, repaired, imageAssetFilename(missing));
      onRename?.(repaired, imageAssetFilename(missing));
    }
    recovered.add(missing.id);
  }
  const missingAssets = [...assets.values()].filter(asset =>
    !protectedImage?.(asset.id) && (!onlyFolder || asset.folder === onlyFolder)
    && roots.some(root => fs.existsSync(path.join(root, 'assets', asset.folder))) && !present(asset),
  );
  const missingIds = new Set(missingAssets.map(asset => asset.id));
  for (const root of roots) {
    const folders = new Set(missingAssets.flatMap(asset => [...assetResourceFolders(asset.folder)]));
    for (const folder of folders) {
      visitActiveResources(path.join(root, 'project', folder), (file, resource) => {
        if (resource._resourceType === 'image-asset' ? missingIds.has(resource.id)
          : missingAssets.some(asset => resourceMatchesImage(resource, asset.folder, imageAssetFilename(asset)))) {
          archiveProjectResource(file);
        }
      });
    }
  }
  return [...assets.values()].filter(asset => !recovered.has(asset.id) && !missingIds.has(asset.id));
}

export function renameImageAssetIdentity(projectRoots: Array<string | null | undefined>, folder: string, oldFilename: string, newFilename: string): ImageAssetIdentity | undefined {
  const roots = rootsOf(projectRoots);
  const asset = roots.flatMap(read).find(item => item.folder === folder && imageAssetFilename(item) === oldFilename);
  if (!asset) return;
  const renamed = { ...asset, filename: newFilename, sourceFilename: newFilename, aliases: [...new Set([...(asset.aliases ?? []), oldFilename, imageAssetStem(oldFilename), imageAssetSymbol(oldFilename), newFilename, imageAssetStem(newFilename), imageAssetSymbol(newFilename)])] };
  write(roots, renamed);
  return renamed;
}

/** Collect updates without writing them, so a format change can journal
 * every consumer, including resources that were already marked as saved. */
export function renamedImageReferenceChanges(root: string, changes: { asset: ImageAssetIdentity; oldFilename: string }[]) {
  const records = new Map<string, string>();
  if (!changes.length) return records;
  const rewrite = (filename: string, before: any) => {
    if (before?._resourceType === 'image-asset') return;
    let after = before;
    for (const { asset, oldFilename } of changes) after = applyImageAssetRename(after, asset, oldFilename);
    if (after === before) return;
    records.set(filename, JSON.stringify(after, (key, value) => key === '_saved' ? undefined : value, 2));
  };
  visitActiveResources(projectPath(root, 'project'), rewrite);
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.gbaproj')) continue;
    const filename = projectPath(root, entry.name);
    rewrite(filename, JSON.parse(fs.readFileSync(filename, 'utf8')));
  }
  return records;
}

export function updateRenamedImageReferences(projectRoots: Array<string | null | undefined>, asset: ImageAssetIdentity, oldFilename: string): void {
  for (const root of rootsOf(projectRoots)) {
    for (const [file, content] of renamedImageReferenceChanges(root, [{ asset, oldFilename }]))
      atomicProjectWrite(file, content, true);
  }
}
