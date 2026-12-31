import fs from 'node:fs';
import path from 'node:path';
import { validate as isUuid } from 'uuid';
import {
  IMAGE_ASSET_FOLDERS, imageAssetFilename, validImageAssetName, type ImageAssetIdentity,
} from '../../../shared/imageAssetIdentity';

/** Existing files and all existing ancestors must remain inside this project. */
export function projectPath(root: string, ...segments: string[]): string {
  const base = path.resolve(root);
  const full = path.resolve(base, ...segments);
  const relative = path.relative(base, full);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative))
    throw new Error('pixelImage.invalidPath');
  let current = base;
  for (const part of relative.split(path.sep)) {
    current = path.join(current, part);
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (!stat) break;
    if (stat.isSymbolicLink()) throw new Error('pixelImage.invalidPath');
  }
  return full;
}

export function imageDocumentPath(root: string, id: string): string {
  if (!isUuid(id)) throw new Error('pixelImage.invalidId');
  return projectPath(root, 'project', 'image-sources', id + '.gbaimage');
}

export function imageRasterPath(root: string, folder: string, name: string): string {
  if (!IMAGE_ASSET_FOLDERS.some(value => value === folder) || !validImageAssetName(folder, name))
    throw new Error('pixelImage.invalidPath');
  return projectPath(root, 'assets', folder, name);
}

export function imageSourcePath(root: string, asset: ImageAssetIdentity) {
  return asset.sourceKind === 'gbaimage'
    ? imageDocumentPath(root, asset.id)
    : imageRasterPath(root, asset.folder, imageAssetFilename(asset));
}

export function assertNewImageName(name: string) {
  const stem = path.posix.parse(name).name;
  if (!stem.trim() || stem !== stem.trim() || stem.endsWith('.') || name.length > 210 ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem))
    throw new Error('pixelImage.invalidName');
}

export function listImageFiles(root: string, folder: string): string[] {
  const directory = projectPath(root, 'assets', folder);
  const result: string[] = [];
  function visit(dir: string, prefix: string) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const name = prefix + entry.name;
      if (entry.isDirectory() && folder === 'sprites') visit(path.join(dir, entry.name), name + '/');
      else if (entry.isFile() && validImageAssetName(folder, name)) result.push(name);
    }
  }
  visit(directory, '');
  return result;
}
