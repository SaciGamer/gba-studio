import { type Stats } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

interface ProjectResourceUsage {
  binary: number;
  engine: number;
  graphics: number;
  audio: number;
  scripts: number;
  total: number;
  source: 'build' | 'assets';
  measuredAt: number;
}

const ENGINE_ROM_BASE_ESTIMATE = 256 * 1024;
const graphicsFolders = ['backgrounds', 'backgrounds-hd', 'sprites', 'tilesets', 'avatars', 'emotes', 'fonts', 'ui'];
const pendingScans = new Map<string, Promise<ProjectResourceUsage>>();

function ignoreMissing<T>(error: NodeJS.ErrnoException, fallback: T): T {
  if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return fallback;
  throw error;
}

async function* scanFiles(directory: string, matches: (name: string) => boolean): AsyncGenerator<Stats> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(error => ignoreMissing(error, []));
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* scanFiles(fullPath, matches);
    else if (entry.isFile() && matches(entry.name)) {
      const file = await stat(fullPath).catch(error => ignoreMissing(error, null));
      if (file?.isFile()) yield file;
    }
  }
}

async function sumSizes(directory: string, matches = (_name: string) => true) {
  let total = 0;
  for await (const file of scanFiles(directory, matches)) total += file.size;
  return total;
}

async function sumFolders(root: string, folders: string[]) {
  const sizes = await Promise.all(folders.map(folder => sumSizes(path.join(root, folder))));
  return sizes.reduce((total, size) => total + size, 0);
}

async function newestRomSize(directory: string) {
  let newest: Stats | undefined;
  for await (const rom of scanFiles(directory, name => /\.gba$/i.test(name))) {
    if (!newest || rom.mtimeMs > newest.mtimeMs) newest = rom;
  }
  return newest?.size ?? 0;
}

async function scanUsage(root: string, temporaryBuild: string): Promise<ProjectResourceUsage> {
  const buildObjects = path.join(temporaryBuild, 'build');
  const [binary, scripts, generatedGraphics, soundbank] = await Promise.all([
    newestRomSize(path.join(root, 'build')),
    sumFolders(root, ['scripts', 'data/scripts']),
    sumSizes(buildObjects, name => /_bn_gfx\.o$/i.test(name)),
    stat(path.join(buildObjects, 'bn_audio_soundbank.bin')).catch(error => ignoreMissing(error, null)),
  ]);
  const generatedAudio = soundbank?.size ?? 0;
  const hasBuildEstimate = generatedGraphics > 0 || generatedAudio > 0;
  const assets = path.join(root, 'assets');
  const [graphics, audio] = hasBuildEstimate ? [generatedGraphics, generatedAudio] : await Promise.all([
    sumFolders(assets, graphicsFolders),
    sumFolders(assets, ['musics', 'sounds']),
  ]);
  const estimatedContent = graphics + audio + scripts;
  const engine = Math.max(ENGINE_ROM_BASE_ESTIMATE, binary - estimatedContent);
  return { binary, engine, graphics, audio, scripts, total: engine + estimatedContent,
    source: hasBuildEstimate ? 'build' : 'assets', measuredAt: Date.now() };
}

/** Overlapping refreshes of the same workspace share one asynchronous filesystem scan. */
export function measureProjectResourceUsage(root: string, temporaryBuild: string): Promise<ProjectResourceUsage> {
  const key = JSON.stringify([root, temporaryBuild]);
  const pending = pendingScans.get(key);
  if (pending) return pending;
  const scan = scanUsage(root, temporaryBuild).finally(() => pendingScans.delete(key));
  pendingScans.set(key, scan);
  return scan;
}
