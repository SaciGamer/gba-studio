import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { atomicProjectWrite } from './atomicProjectFile';

export type AudioFolder = 'musics' | 'sounds';
export type AudioAsset = { id: string; filename: string; path: string; compatible: boolean };
type StoredAudioAsset = AudioAsset & { resourceFile: string };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const resourceType = (folder: AudioFolder) => folder === 'musics' ? 'music' : 'sound';
const audioPath = (folder: AudioFolder, filename: string) => `assets/${folder}/${filename}`;
const resourceDirectoryName = (filename: string) => {
  const { name, ext } = path.parse(filename);
  return ext ? `${name}-${ext.slice(1).toLowerCase()}` : name;
};
export const isTrackerMusic = (filename: string) => /\.(mod|xm|s3m|it)$/i.test(filename);
const compatible = (folder: AudioFolder, filename: string) => folder === 'musics' ? isTrackerMusic(filename) : /\.wav$/i.test(filename);

export function audioResourcePath(root: string, folder: AudioFolder, directoryName: string): string {
  return path.join(root, 'project', folder, directoryName, `${resourceType(folder)}.gbasres`);
}

function readAudioAsset(resourceFile: string, folder: AudioFolder): StoredAudioAsset {
  const data = JSON.parse(fs.readFileSync(resourceFile, 'utf8'));
  if (data?._resourceType !== resourceType(folder) || typeof data.id !== 'string' || !uuid.test(data.id) || typeof data.filename !== 'string'
    || !data.filename || data.filename === '.' || data.filename === '..' || /[\\/]/.test(data.filename)
    || data.path !== audioPath(folder, data.filename)) throw new Error(`Invalid audio resource: ${resourceFile}`);
  return { id: data.id, filename: data.filename, path: data.path, compatible: compatible(folder, data.filename), resourceFile };
}

function audioResourceFiles(root: string, folder: AudioFolder): string[] {
  const directory = path.join(root, 'project', folder);
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isDirectory())
    .map(entry => audioResourcePath(root, folder, entry.name)).filter(resource => fs.existsSync(resource));
}

function readCatalog(root: string, folder: AudioFolder): StoredAudioAsset[] {
  const paths = new Set<string>();
  const ids = new Set<string>();
  return audioResourceFiles(root, folder).map(resourceFile => {
    const asset = readAudioAsset(resourceFile, folder);
    if (paths.has(asset.path) || ids.has(asset.id)) throw new Error(`Duplicate audio resource: ${resourceFile}`);
    paths.add(asset.path);
    ids.add(asset.id);
    return asset;
  });
}

export function readAudioAssets(root: string, folder: AudioFolder): AudioAsset[] {
  return readCatalog(root, folder).map(({ resourceFile, ...asset }) => asset);
}

function availableResourcePath(root: string, folder: AudioFolder, filename: string): string {
  const stem = resourceDirectoryName(filename);
  for (let suffix = 1; ; suffix++) {
    const candidate = audioResourcePath(root, folder, suffix === 1 ? stem : `${stem}_${suffix}`);
    if (!fs.existsSync(path.dirname(candidate))) return candidate;
  }
}

function removeAudioResource(resourceFile: string) {
  fs.rmSync(resourceFile, { force: true });
  const directory = path.dirname(resourceFile);
  if (fs.existsSync(directory) && fs.readdirSync(directory).length === 0) fs.rmdirSync(directory);
}

function writeAudioAsset(root: string, folder: AudioFolder, id: string, filename: string) {
  const relative = audioPath(folder, filename);
  atomicProjectWrite(availableResourcePath(root, folder, filename), JSON.stringify({
    _resourceType: resourceType(folder), id, name: path.parse(filename).name, filename, path: relative,
  }, null, 2) + '\n');
  return { id, filename, path: relative, compatible: compatible(folder, filename) };
}

export function listAudioAssets(root: string, folder: AudioFolder, migratedIds: ReadonlyMap<string, string> = new Map()): AudioAsset[] {
  const directory = path.join(root, 'assets', folder);
  if (!fs.existsSync(directory)) return [];
  const catalog = readAudioAssets(root, folder);
  const byName = new Map(catalog.map(asset => [asset.filename, asset]));
  const ids = new Set(catalog.map(asset => asset.id));
  return fs.readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isFile() && (
    folder === 'musics' ? /\.(mod|xm|s3m|it|mp3|wav|ogg|mid|midi)$/i : /\.(wav|raw|mp3|ogg)$/i
  ).test(entry.name)).sort((left, right) => left.name.localeCompare(right.name)).map(({ name }) => {
    const stored = byName.get(name);
    if (stored) return stored;
    const id = migratedIds.get(name) ?? randomUUID();
    if (!uuid.test(id) || ids.has(id)) throw new Error(`Invalid or duplicate audio asset UUID: ${name}`);
    ids.add(id);
    return writeAudioAsset(root, folder, id, name);
  });
}

export function updateAudioAssetPath(root: string, folder: AudioFolder, filename: string, nextFilename?: string) {
  const catalog = readCatalog(root, folder);
  const asset = catalog.find(item => item.filename === filename);
  if (!asset) return;
  if (nextFilename) {
    if (filename === nextFilename) return;
    if (catalog.some(item => item.id !== asset.id && item.filename === nextFilename)) throw new Error(`Audio path already registered: ${nextFilename}`);
    const destination = resourceDirectoryName(filename) === resourceDirectoryName(nextFilename)
      ? asset.resourceFile : availableResourcePath(root, folder, nextFilename);
    const data = JSON.parse(fs.readFileSync(asset.resourceFile, 'utf8'));
    atomicProjectWrite(destination, JSON.stringify({
      ...data, name: path.parse(nextFilename).name, filename: nextFilename, path: audioPath(folder, nextFilename),
    }, null, 2) + '\n');
    if (destination === asset.resourceFile) return;
  }
  removeAudioResource(asset.resourceFile);
}
