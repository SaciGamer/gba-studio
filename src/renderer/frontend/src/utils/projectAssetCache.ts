import { joinLocalAssetPath, registerImageSources } from './localAssetUrl';
import { imageAssetFiles } from '../../../../shared/imageAssetIdentity';
import { renamedAssetPath, type ImageRename } from './imageAssetRename';

export interface ProjectAssetFile {
  id: string;
  name: string;
  path: string;
}

const assetCatalogs = new Map<string, Promise<ProjectAssetFile[]>>();
const responses = new Map<string, Promise<any>>();
const resources = new Map<string, Promise<any>>();
let revision = 0;
interface AudioAsset {
  filename: string;
  compatible: boolean;
  id: string;
  path: string;
}
interface TrackerMusicProject {
  filename: string;
  id: string;
  format: string;
}

export const musicAssetStem = (filename: string) => filename.replace(/\.[^/.]+$/, '');
export const loadMusicAssets = (scope: string) => loadCachedProjectResource(scope, 'music-assets', async (): Promise<AudioAsset[]> =>
  (await window.electronAPI.listMusicAssets()).assets);
export const loadSoundAssets = (scope: string) => loadCachedProjectResource(scope, 'sound-assets', async (): Promise<AudioAsset[]> =>
  (await window.electronAPI.listSoundAssets()).assets);
export const loadTrackerMusicProjects = (scope: string) => loadCachedProjectResource(scope, 'tracker-projects', async (): Promise<TrackerMusicProject[]> => {
  const response = await window.electronAPI.listTrackerProjects();
  if (response?.status !== 'success') throw new Error('Unable to load tracker projects');
  return response.projects ?? [];
});

export const projectAssetRevision = () => revision;
export function loadCachedProjectResource<T>(scope: string, key: string, loader: () => Promise<T>): Promise<T> {
  const cache = `${scope}::${key}`;
  const existing = resources.get(cache);
  if (existing) return existing;
  const pending = loader().catch(error => { if (resources.get(cache) === pending) resources.delete(cache); throw error; });
  resources.set(cache, pending);
  return pending;
}
export function fetchCachedProjectImages(folder: string, scope: string): Promise<any> {
  const key = `${scope}::${folder}`;
  const existing = responses.get(key);
  if (existing) return existing;
  const pending = window.electronAPI.fetchImages(folder).then((response: any) => {
    if (responses.get(key) === pending) {
      if (response?.status === 'success') registerImageSources(response);
      else responses.delete(key);
    }
    return response;
  }).catch((error: unknown) => { if (responses.get(key) === pending) responses.delete(key); throw error; });
  responses.set(key, pending);
  return pending;
}

const cacheKey = (folder: string, projectScope: string) => `${projectScope}::${folder}`;

/** All consumers share the same revisioned URL for a catalog entry. */
export function projectImageUrl(response: any, name: string, revision?: string | number, spriteId?: string) {
  const descriptor = response?.descriptors?.find((entry: { filename: string }) => entry.filename === name);
  const source: string = descriptor?.source ?? joinLocalAssetPath(response?.localPath, name);
  const parameters: string[] = [];
  if (spriteId) parameters.push('sprite=' + encodeURIComponent(spriteId));
  if (revision != null) parameters.push((descriptor?.revision ? 'v=' : 'revision=') + encodeURIComponent(revision));
  return !parameters.length ? source : source + (source.includes('?') ? '&' : '?') + parameters.join('&');
}

export function loadProjectAssetFiles(folder: string, projectScope: string): Promise<ProjectAssetFile[]> {
  const key = cacheKey(folder, projectScope);
  const cached = assetCatalogs.get(key);
  if (cached) return cached;

  const pending = fetchCachedProjectImages(folder, projectScope).then((response: any) => {
    if (response?.status !== 'success' || !Array.isArray(response.fileImages)) return [];
    return imageAssetFiles(response).map(asset => ({ ...asset, id: response.assets ? asset.id : asset.name.replace(/\.[^/.]+$/, ''), path: projectImageUrl(response, asset.name) }));
  }).catch((error: unknown) => {
    assetCatalogs.delete(key);
    throw error;
  });
  assetCatalogs.set(key, pending);
  return pending;
}

export function clearProjectAssetFileCache() {
  assetCatalogs.clear();
  responses.clear();
  resources.clear();
  revision++;
}

window.addEventListener('gba-studio:assets-reloaded', clearProjectAssetFileCache);
window.addEventListener('gba-studio:image-renamed', event => {
  const detail = (event as CustomEvent<ImageRename>).detail;
  for (const [key, pending] of responses) {
    if (!key.endsWith(`::${detail.asset.folder}`)) continue;
    responses.set(key, pending.then(response => ({ ...response,
      fileImages: response.fileImages?.map((name: string) => name === detail.oldFilename ? detail.asset.sourceFilename ?? detail.asset.filename : name),
      descriptors: response.descriptors?.map((entry: any) => entry.id === detail.asset.id
        ? { ...entry, filename: detail.asset.sourceFilename ?? detail.asset.filename, source: renamedAssetPath(entry.source, detail) } : entry),
      assets: response.assets?.map((asset: any) => asset.id === detail.asset.id ? detail.asset : asset),
    })).then(response => { registerImageSources(response); return response; }));
  }
  for (const [key, pending] of assetCatalogs) {
    if (!key.endsWith(`::${detail.asset.folder}`)) continue;
    assetCatalogs.set(key, pending.then(files => files.map(file => file.id === detail.asset.id
      ? { ...file, name: detail.asset.sourceFilename ?? detail.asset.filename, path: renamedAssetPath(file.path, detail) } : file)));
  }
});
