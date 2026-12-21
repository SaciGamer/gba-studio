import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { atomicProjectWrite } from '../../services/atomicProjectFile';
import { assetDigest } from './DiskAssetCache';
import type { TranscodeResult } from '../types/BuildTypes';

const filename = '.build-preparation-cache.json';
/** Ordered content signatures; no pixels or compiled objects are retained in memory. */
export function preparationFingerprint(inputs: string[], options: unknown, indexFile?: string, projectRoot?: string,
  canonicalInput?: (location: string) => string | undefined): string {
  const hash = createHash('sha256').update(JSON.stringify(options));
  type FileDigest = { size: number; modified: number; changed: number; digest: string };
  let previous: Record<string, FileDigest> = {};
  const current: Record<string, FileDigest> = {};
  if (indexFile) try { previous = JSON.parse(fs.readFileSync(indexFile, 'utf8')); } catch { /* Cold input index. */ }
  const visit = (location: string) => {
    const relative = projectRoot ? path.relative(path.resolve(projectRoot), location) : undefined;
    const inProject = relative !== undefined && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
    hash.update(inProject ? 'project:/' + relative!.replace(/\\/g, '/') : location);
    if (!fs.existsSync(location)) { hash.update('missing'); return; }
    const stat = fs.lstatSync(location);
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(location).sort()) {
        if (name === '__pycache__' || name.endsWith('.pyc') || name.endsWith('.bak') || name.endsWith('.saving')) continue;
        visit(path.join(location, name));
      }
    } else if (stat.isFile()) {
      const canonical = canonicalInput?.(location);
      if (canonical !== undefined) {
        hash.update(assetDigest(canonical));
        return;
      }
      const stamp = { size: stat.size, modified: stat.mtimeMs, changed: stat.ctimeMs };
      const cached = previous[location];
      const toolBinary = /[\\/]image-magick[\\/]/i.test(location) && /\.(exe|dll)$/i.test(location);
      const digest = typeof cached?.digest === 'string' && /^[a-f0-9]{64}$/.test(cached.digest) && cached.size === stamp.size && cached.modified === stamp.modified && cached.changed === stamp.changed
        ? cached.digest : toolBinary ? assetDigest(JSON.stringify(stamp)) : assetDigest(fs.readFileSync(location));
      current[location] = { ...stamp, digest };
      hash.update(digest);
    }
  };
  for (const input of inputs) visit(path.resolve(input));
  if (indexFile) {
    const text = JSON.stringify(current);
    if (!fs.existsSync(indexFile) || fs.readFileSync(indexFile, 'utf8') !== text) atomicProjectWrite(indexFile, text);
  }
  return hash.digest('hex');
}

export function restoreBuildPreparation(root: string, fingerprint: string): TranscodeResult | null {
  try {
    const cache = JSON.parse(fs.readFileSync(path.join(root, filename), 'utf8'));
    if (cache.version !== 1 || cache.fingerprint !== fingerprint || !cache.result?.success || !cache.outputs
      || !Object.keys(cache.outputs).length || !fs.existsSync(path.join(root, 'Makefile'))) {
      console.log('..: Build preparation inputs changed or cache incomplete');
      return null;
    }
    if (path.resolve(cache.result.outputDir) !== path.resolve(root) || path.resolve(cache.result.buildDir) !== path.resolve(root)) return null;
    for (const [relative, digest] of Object.entries(cache.outputs)) {
      const absolute = path.resolve(root, relative);
      if (path.isAbsolute(relative) || !absolute.startsWith(path.resolve(root) + path.sep)) return null;
      if (assetDigest(fs.readFileSync(absolute)) !== digest) {
        console.log(`..: Build preparation output changed: ${relative}`);
        return null;
      }
    }
    return cache.result;
  } catch { return null; }
}

export function invalidateBuildPreparation(root: string): void {
  fs.rmSync(path.join(root, filename), { force: true });
}

export function storeBuildPreparation(root: string, fingerprint: string, result: TranscodeResult): void {
  const outputs: Record<string, string> = {};
  const visit = (directory: string) => {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else if (entry.isFile() && !/\.(o|d|gba|elf|map|bak|saving)$/i.test(entry.name)) {
        if (path.relative(root, absolute).split(path.sep)[0] === 'build' && !/\.(h|s|bin|inc|c|cpp)$/i.test(entry.name)) continue;
        outputs[path.relative(root, absolute).replace(/\\/g, '/')] = assetDigest(fs.readFileSync(absolute));
      }
    }
  };
  for (const directory of ['src', 'include', 'graphics', 'audio', 'dmg_audio', 'data', 'assets', 'common', 'build']) visit(path.join(root, directory));
  for (const name of ['runtime-feature-manifest.json', 'background-vram-plan.json', 'runtime-script-source-map.json', '.native-files.json', '.automatic-bg-outputs.json']) {
    if (fs.existsSync(path.join(root, name))) outputs[name] = assetDigest(fs.readFileSync(path.join(root, name)));
  }
  atomicProjectWrite(path.join(root, filename), JSON.stringify({ version: 1, fingerprint, outputs, result }, null, 2));
}
