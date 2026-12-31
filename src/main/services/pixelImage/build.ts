import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { compose, flatten, type Composite } from '../../../shared/pixelImage/compose';
import type { ImageRevision } from '../../../shared/pixelImage/contracts';
import { imageAssetFilename, imageAssetSymbol, type ImageAssetIdentity } from '../../../shared/imageAssetIdentity';
import { toBytes } from '../../../shared/pixelImage/surface';
import type { RomAssetUsage } from '../../utils/builders/RomAssetUsage';
import { ImageResolver } from './links';
import type { BuildImages } from './project';
import { decodeRaster, encodeBmp } from './raster';
import { fingerprint, imageKey } from './sources';

export interface PreparedSources {
  paths: Map<string, string>;
  ignored: Set<string>;
}

/** Only graphics referenced by the retained resources are materialized. */
export function usedImages(usage: RomAssetUsage, catalog: ImageAssetIdentity[]) {
  const names = new Set<string>();
  const key = (folder: string, name: string) => folder + '/' + name.replace(/\\/g, '/').toLowerCase();
  const tile = (value: unknown) => {
    if (typeof value !== 'string' || !value) return;
    const auto = value.startsWith('auto-tile:');
    names.add(key(auto ? 'auto-tiles' : 'tilesets', imageAssetSymbol(auto ? value.slice(10) : value)));
  };
  for (const [folder, symbols] of usage.images) for (const symbol of symbols) names.add(key(folder, symbol));
  for (const file of usage.resources) {
    const resource = file.jsonContent as any;
    if (resource?._resourceType === 'settings') {
      for (const field of ['font8x8Image', 'font8x16Image', 'font8x8VariablesImage', 'font8x16VariablesImage', 'font16x16VariablesImage'])
        if (typeof resource[field] === 'string' && resource[field]) names.add(key('fonts', resource[field]));
    }
    if (resource?._resourceType === 'sprite' && typeof resource.filename === 'string') {
      const folder = resource.sourceFolder ?? 'sprites';
      const name = resource.filename.replace(/\\/g, '/');
      const sprites = catalog.filter(a => a.folder === folder);
      const exact = sprites.find(a => key(folder, imageAssetFilename(a)) === key(folder, name));
      if (exact) names.add(key(folder, imageAssetFilename(exact)));
      else {
        const candidates = sprites.filter(a => imageAssetSymbol(path.posix.basename(imageAssetFilename(a))) === imageAssetSymbol(path.posix.basename(name)));
        if (candidates.length > 1) throw new Error('Ambiguous sprite source: ' + name);
        if (candidates.length) names.add(key(folder, imageAssetFilename(candidates[0])));
      }
    }
    if (resource?._resourceType === 'scene') {
      for (const layer of resource.backgrounds ?? []) {
        for (const [y, row] of (layer.tileMap ?? []).entries()) for (const [x, index] of row.entries()) {
          if (Number(index) >= 0) tile(layer.tileMapTilesetIds?.[y]?.[x] ?? layer.selectedTilesetId ?? resource.selectedTilesetId);
        }
        for (const animation of resource.tileAnimations ?? []) {
          if (Number(animation.layerId) !== Number(layer.layerId)) continue;
          tile(animation.targetTilesetId || layer.selectedTilesetId || layer.backgroundId || resource.selectedTilesetId);
          for (const value of animation.frameTilesetIds ?? []) tile(value);
        }
      }
    }
  }
  return catalog.filter(asset => asset.folder !== 'cartridge' && (
    names.has(key(asset.folder, imageAssetFilename(asset))) ||
    names.has(key(asset.folder, imageAssetSymbol(imageAssetFilename(asset))))
  ));
}

// Keep both indices and colors. Two equal RGB entries can be recolored
// independently when the consumer applies a palette at runtime.
function visualDigest({ document: doc, treatment }: ImageRevision, part: Composite) {
  const metadata = [1, doc.width, doc.height, doc.mode, doc.outputProfile, doc.backdrop,
    doc.palette, Boolean(doc.paletteLinks.length), treatment?.equalize ?? false, treatment?.limit ?? 0];
  return createHash('sha256').update(JSON.stringify(metadata)).update(part.rgba).update(part.indices).digest('hex');
}

function checkedBmp(image: ImageRevision, part: Composite) {
  const raster = flatten(image.document, { treatment: image.treatment }, part);
  if (image.folder === 'backgrounds-hd' ? raster.mode !== 'rgba' : raster.mode === 'rgba')
    throw new Error('pixelImage.invalidProfile');
  const bytes = encodeBmp(raster);
  const decoded = decodeRaster(bytes).raster;
  if (decoded.width !== raster.width || decoded.height !== raster.height ||
      !Buffer.from(toBytes(decoded.pixels)).equals(toBytes(raster.pixels)) ||
      raster.palette.some((value, i) => value !== decoded.palette[i])) throw new Error('pixelImage.verifyFailed');
  return bytes;
}

/** Per-run snapshot. A cache hit needs no temporary files. */
export class ImageBuild {
  readonly sources: PreparedSources = { paths: new Map(), ignored: new Set() };
  readonly signature: Array<[string, string]> = [];
  private readonly buffers = new Map<string, Buffer | { image: ImageRevision; part: Composite }>();
  private readonly remaps = new Map<string, Record<string, unknown>>();
  private directory?: string;

  constructor(private readonly root: string, private readonly catalog: ImageAssetIdentity[], private readonly batch?: BuildImages) {
    const allowed: Record<string, string[]> = {
      scene: ['backgrounds', 'autoTileSlots', 'tileMap', 'selectedTiles', 'tileAnimations'],
      sprite: ['imageWidth', 'imageHeight', 'playerAnimations', 'playerAnimationStates'],
      background: ['imageWidth', 'imageHeight'],
      settings: ['autoTileSlots'],
    };
    for (const patch of batch?.remaps ?? []) {
      if (!Array.isArray(allowed[patch.type]) || !patch.fields || typeof patch.fields !== 'object' ||
          patch.type !== 'settings' && typeof patch.id !== 'string' ||
          Object.keys(patch.fields).some(key => !allowed[patch.type].includes(key)))
        throw new Error('pixelImage.resizeConflict');
      const key = patch.type + '/' + (patch.id ?? '');
      if (this.remaps.has(key)) throw new Error('pixelImage.resizeConflict');
      this.remaps.set(key, patch.fields);
      this.signature.push(['remap/' + key, fingerprint(Buffer.from(JSON.stringify(patch.fields)))]);
    }
    for (const asset of catalog) {
      if (asset.originalFilename) this.sources.ignored.add(asset.folder + '/' + asset.originalFilename);
      if (asset.sourceKind === 'gbaimage') this.sources.ignored.add(imageKey(asset));
    }
  }

  remap<T>(resource: T): T {
    if (!this.remaps.size) return resource;
    const { _resourceType: type, id } = resource as { _resourceType?: string; id?: string };
    const fields = this.remaps.get(type + '/' + (type === 'settings' ? '' : id));
    return fields ? { ...resource, ...fields } : resource;
  }

  get needed() {
    return this.remaps.size > 0 || !!this.batch?.inputs.size || this.catalog.some(asset => asset.sourceKind === 'gbaimage' && asset.folder !== 'cartridge');
  }

  /** capture() has verified every used document and resolved its links.
   * Keep catalog fields affecting consumers, ignoring only editor-only data. */
  preparationInput(location: string): string | undefined {
    if (location.endsWith('.gbaimage') && path.dirname(location) === path.resolve(this.root, 'project/image-sources'))
      return 'image-source';
    if (path.basename(location) !== 'image-asset.gbasres') return;
    const relative = path.relative(path.resolve(this.root, 'project'), location);
    if (relative.startsWith('..') || path.isAbsolute(relative)) return;
    const asset = JSON.parse(fs.readFileSync(location, 'utf8'));
    if (asset?._resourceType === 'image-asset' && asset.sourceKind === 'gbaimage') {
      const { fingerprint: _sourceHash, sourceSize: _sourceSize, ...identity } = asset;
      return JSON.stringify(identity);
    }
  }

  capture(usage: RomAssetUsage, warn: (image: string, source: string) => void, check: () => void = () => {}) {
    if (!this.needed) return;
    const resolver = new ImageResolver(this.root, this.catalog, this.batch?.inputs, this.batch?.permissions, undefined, this.batch?.decode);
    let retained = 0;
    for (const asset of usedImages(usage, this.catalog)) {
      if (asset.sourceKind !== 'gbaimage' && !this.batch?.inputs.has(asset.id)) continue;
      check();
      const key = imageKey(asset);
      try {
        const result = resolver.read(asset.id);
        for (const source of result.missing) warn(key, source);
        const part = compose(result.image.document);
        this.signature.push([key, visualDigest(result.image, part)]);
        // Defer quantization and encoding until a cache miss. Retain only the
        // output settings, never the layers. Cap extra memory on 32-bit hosts.
        const image = { ...result.image, document: { ...result.image.document, layers: [] } };
        const size = part.rgba.byteLength + part.indices.byteLength;
        if (retained + size <= 32 * 1024 * 1024) {
          retained += size;
          this.buffers.set(key, { image, part });
        } else this.buffers.set(key, checkedBmp(image, part));
      } catch (error) {
        throw new Error(key + ': ' + (error instanceof Error ? error.message : String(error)), { cause: error });
      }
    }
    this.signature.sort(([a], [b]) => a.localeCompare(b));
  }

  materialize(check: () => void = () => {}) {
    if (this.buffers.size) {
      const dir = this.directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-studio-images-'));
      for (const [key, entry] of this.buffers) {
        check();
        const filename = path.join(dir, fingerprint(Buffer.from(key)) + '.bmp');
        try {
          const bytes = Buffer.isBuffer(entry) ? entry : checkedBmp(entry.image, entry.part);
          this.sources.paths.set(key, filename);
          fs.writeFileSync(filename, bytes, { flag: 'wx' });
          this.buffers.delete(key);
        } catch (error) {
          throw new Error(key + ': ' + (error instanceof Error ? error.message : String(error)), { cause: error });
        }
      }
    }
    return this.sources;
  }

  cleanup() {
    this.buffers.clear();
    if (!this.directory) return;
    for (const file of this.sources.paths.values()) fs.rmSync(file, { force: true });
    fs.rmdirSync(this.directory);
    this.directory = undefined;
    this.sources.paths.clear();
  }
}

/** Merge logical entries with the real tree; never write them to assets/. */
export function assetEntries(dir: string, relativeBase: string, sources?: PreparedSources) {
  type Entry = Pick<fs.Dirent, 'name' | 'isFile' | 'isDirectory'>;
  const entries = new Map<string, Entry>();
  const prefix = relativeBase ? relativeBase.replace(/\\/g, '/') + '/' : '';
  if (fs.existsSync(dir)) for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (sources?.ignored.has(prefix + entry.name)) continue;
    entries.set(entry.name, entry);
  }
  if (sources) for (const key of sources.paths.keys()) {
    if (!key.startsWith(prefix)) continue;
    const [name, next] = key.slice(prefix.length).split('/');
    if (!entries.has(name)) entries.set(name, { name, isDirectory: () => !!next, isFile: () => !next });
  }
  return entries.values();
}
