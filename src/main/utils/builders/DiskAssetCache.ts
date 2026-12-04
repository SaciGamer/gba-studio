import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { atomicProjectWrite } from '../../services/atomicProjectFile';
import { retireBuildGraphic } from './RetireBuildGraphic';

type Entry = { fingerprint: string; outputs: Record<string, string>; metadata: Record<string, any> };
type Manifest = { version: 1; scope: string; converter: string; entries: Record<string, Entry> };
export const assetDigest = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const outputDigest = (filename: string) => {
  const bytes = fs.readFileSync(filename);
  // Packing stages restore descriptors with equivalent compact JSON.
  return assetDigest(filename.endsWith('.json') ? JSON.stringify(JSON.parse(bytes.toString('utf8'))) : bytes);
};

/** Disk-only conversion results. Never holds image pixels between builds. */
export class DiskAssetCache {
  private previous: Record<string, Entry> = {};
  private current: Record<string, Entry> = {};
  private owners = new Map<string, string>();
  private readonly manifest: string;
  constructor(private root: string, filename: string, private scope: string, private converter: string) {
    this.root = path.resolve(root);
    this.manifest = path.join(this.root, filename);
    try {
      const cached = JSON.parse(fs.readFileSync(this.manifest, 'utf8')) as Manifest;
      if (cached.version === 1 && cached.entries && typeof cached.entries === 'object') {
        this.previous = Object.fromEntries(Object.entries(cached.entries).filter(([, entry]) => {
          try {
            return entry && typeof entry.fingerprint === 'string' && entry.metadata && typeof entry.metadata === 'object'
              && entry.outputs && Object.keys(entry.outputs).length > 0
              && Object.entries(entry.outputs).every(([relative, digest]) => Boolean(this.output(relative)) && typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest));
          } catch { return false; }
        }));
        if (cached.scope !== scope || cached.converter !== converter) {
          for (const entry of Object.values(this.previous)) entry.fingerprint = '';
        }
      } else if (!cached.version) {
        // Old manifests had only destination -> hash. Never reuse them without
        // metadata, but retain ownership so removed legacy files can be retired.
        for (const [key, hash] of Object.entries(cached)) {
          if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) continue;
          const relative = /^(graphics|audio|data|assets)\//.test(key) ? key.replace(/\.(png|gif|jpe?g)$/i, '.bmp')
            : /^gbas_canvas_[a-z0-9_]+$/i.test(key) ? `graphics/${key}.bmp` : null;
          if (!relative) continue;
          this.output(relative);
          const descriptor = relative.replace(/\.[^/.]+$/, '.json');
          this.previous[key] = { fingerprint: '', outputs: { [relative]: '', [descriptor]: '' }, metadata: {} };
        }
      }
    } catch { this.previous = {}; /* Missing, old or interrupted manifests are cache misses. */ }
  }
  private output(relative: string): string {
    const target = path.resolve(this.root, relative);
    const local = path.relative(this.root, target);
    if (path.isAbsolute(relative) || !local || local.startsWith('..') || path.isAbsolute(local)
      || !['graphics', 'audio', 'data', 'assets'].includes(local.split(path.sep)[0])) throw new Error('Invalid cached asset output');
    return target;
  }
  private claim(key: string, entry: Entry) {
    for (const output of Object.keys(entry.outputs)) {
      const owner = this.owners.get(output);
      if (owner && owner !== key) throw new Error(`Assets ${owner} and ${key} generate the same build file: ${output}`);
      this.owners.set(output, key);
    }
    this.current[key] = entry;
  }
  restore(key: string, fingerprint: string, validMetadata: (metadata: Record<string, any>) => boolean = () => true): Record<string, any> | null {
    const entry = this.previous[key];
    if (!entry || entry.fingerprint !== fingerprint || !entry.outputs || !Object.keys(entry.outputs).length || !entry.metadata || !validMetadata(entry.metadata)) return null;
    try {
      for (const [output, hash] of Object.entries(entry.outputs)) {
        if (outputDigest(this.output(output)) !== hash) return null;
      }
    } catch { return null; }
    this.claim(key, entry);
    return entry.metadata;
  }
  store(key: string, fingerprint: string, outputs: string[], metadata: Record<string, any>) {
    const files: Record<string, string> = {};
    for (const output of outputs) {
      const relative = path.relative(this.root, output).replace(/\\/g, '/');
      files[relative] = outputDigest(this.output(relative));
    }
    this.claim(key, { fingerprint, outputs: files, metadata });
  }
  finish(retire = true) {
    // Only retire outputs owned by old manifest entries, after preparation succeeds.
    for (const entry of retire ? Object.values(this.previous) : []) {
      for (const relative of Object.keys(entry.outputs ?? {})) {
        if (this.owners.has(relative)) continue;
        const output = this.output(relative);
        fs.rmSync(output, { force: true });
        if (!relative.startsWith('graphics/')) continue;
        const stem = path.parse(output).name;
        if (!/^[a-zA-Z0-9_]+$/.test(stem)) continue;
        retireBuildGraphic(this.root, stem);
      }
    }
    const text = JSON.stringify({ version: 1, scope: this.scope, converter: this.converter, entries: retire ? this.current : { ...this.previous, ...this.current } } satisfies Manifest, null, 2);
    if (!fs.existsSync(this.manifest) || fs.readFileSync(this.manifest, 'utf8') !== text) atomicProjectWrite(this.manifest, text);
  }
}

/** Pipeline revisions change with conversion rules; tool changes invalidate conversions too. */
export function assetConverterSignature(revision: string, executable: string) {
  const stat = fs.statSync(executable);
  return `${revision}:${path.resolve(executable)}:${stat.size}:${stat.mtimeMs}`;
}
