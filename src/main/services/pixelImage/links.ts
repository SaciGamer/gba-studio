import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DEFAULT_PALETTES } from '../../../shared/defaultPalettes';
import { imageAssetFilename, imageAssetStem, type ImageAssetIdentity } from '../../../shared/imageAssetIdentity';
import { adaptRaster, resolvePaletteLinks, type ProjectPalette } from '../../../shared/pixelImage/palette';
import { checkDocumentSize, documentFromRaster, mapLayers, walkLayers, type PixelDocument, type Raster } from '../../../shared/pixelImage/model';
import type { ImageRevision, ImportedPicture } from '../../../shared/pixelImage/contracts';
import { atomicProjectWrite } from '../atomicProjectFile';
import { imageSourcePath, projectPath } from './paths';
import { decodeRaster } from './raster';
import { fingerprint, outputRaster, readLimited, readSource, sourceDocument, storageOf } from './sources';
import { rootKey } from './transaction';

export type RasterDecoder = (bytes: Buffer, name: string) => { raster: Raster; converted?: boolean };

export function readProjectPalettes(root: string): ProjectPalette[] {
  const palettes: ProjectPalette[] = [];
  const dir = projectPath(root, 'project', 'palettes');
  if (fs.existsSync(dir)) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = projectPath(root, 'project', 'palettes', entry.name, 'palette.gbasres');
      if (!fs.existsSync(file)) continue;
      const palette = JSON.parse(readLimited(file, 1024 * 1024).toString('utf8'));
      if (typeof palette.id === 'string' && Array.isArray(palette.colors)) palettes.push(palette);
    }
  }
  return palettes.concat(DEFAULT_PALETTES);
}

/** Files must be selected in a native dialog in this project before we read or watch them. */
export class LinkPermissions {
  readonly #allowed = new Set<string>();
  private readonly file: string;
  constructor(state: string, root: string) {
    this.file = path.join(state, 'permissions', rootKey(root) + '.json');
    if (fs.existsSync(this.file)) {
      try {
        for (const filename of JSON.parse(readLimited(this.file, 1024 * 1024).toString('utf8')))
          if (typeof filename === 'string' && path.isAbsolute(filename)) this.#allowed.add(filename);
      } catch { /* A damaged local permission list grants no further access. */ }
    }
  }

  allow(filename: string) {
    const resolved = fs.realpathSync(filename);
    this.#allowed.add(resolved);
    atomicProjectWrite(this.file, JSON.stringify([...this.#allowed]));
    return resolved;
  }

  permitted(filename: string) {
    return this.#allowed.has(filename);
  }

  authorized(filename: string) {
    if (!this.permitted(filename) || fs.realpathSync(filename) !== filename) throw new Error('pixelImage.linkPermission');
    return filename;
  }
}

export interface ResolvedImage {
  image: ImageRevision;
  missing: string[];
  updated: boolean;
  dependencies: Set<string>;
  fingerprint: string;
  originalFingerprint?: string;
  converted?: boolean;
}

/**
 * One consistent set of reads per preview or build. A missing link retains
 * its last valid rendering. Cycles are errors, including indirect references.
 */
export class ImageResolver {
  private readonly resolved = new Map<string, ResolvedImage>();
  private readonly external = new Map<string, ImportedPicture>();
  private readonly visiting = new Set<string>();
  private readonly assets: Map<string, ImageAssetIdentity>;
  constructor(
    readonly root: string,
    assets: ImageAssetIdentity[],
    private readonly inputs: ReadonlyMap<string, ImageRevision> = new Map(),
    private readonly permissions?: LinkPermissions,
    private readonly palettes = readProjectPalettes(root),
    private readonly decode: RasterDecoder = decodeRaster,
  ) {
    this.assets = new Map(assets.map(a => [a.id, a]));
  }

  externalPicture(filename: string): ImportedPicture {
    const cached = this.external.get(filename);
    if (cached) return cached;
    if (!this.permissions) throw new Error('pixelImage.linkPermission');
    const bytes = readLimited(this.permissions.authorized(filename));
    const image = { name: path.basename(filename), path: filename, fingerprint: fingerprint(bytes), ...this.decode(bytes, filename) };
    this.external.set(filename, image);
    return image;
  }

  read(id: string): ResolvedImage {
    const cached = this.resolved.get(id);
    if (cached) return cached;
    const input = this.inputs.get(id);
    const asset = this.assets.get(id);
    let image: ImageRevision, hash: string, converted: boolean | undefined;
    const dependencies = new Set<string>();
    if (input) {
      image = input;
      hash = image.revision;
    } else {
      if (!asset) throw new Error('pixelImage.noImage');
      dependencies.add(imageSourcePath(this.root, asset));
      const bytes = readSource(this.root, asset);
      hash = fingerprint(bytes);
      const filename = imageAssetFilename(asset);
      let document: PixelDocument;
      if (asset.sourceKind === 'gbaimage') {
        document = sourceDocument(asset, bytes);
      } else {
        const info = this.decode(bytes, filename);
        converted = info.converted;
        document = documentFromRaster(info.raster, asset.id, asset.folder, imageAssetStem(filename));
      }
      image = { document, folder: asset.folder, filename, storage: storageOf(asset),
        revision: randomUUID(), treatment: asset.paletteTreatment };
    }
    const result = this.resolve(image, dependencies, hash);
    result.originalFingerprint = hash;
    result.converted = converted;
    this.resolved.set(id, result);
    return result;
  }

  resolve(image: ImageRevision, dependencies = new Set<string>(), hash = image.revision): ResolvedImage {
    const id = image.document.assetId;
    if (this.visiting.has(id) || this.visiting.size >= 32) throw new Error('pixelImage.linkCycle');
    this.visiting.add(id);
    const missing = new Set<string>();
    try {
      let doc = resolvePaletteLinks(image.document, this.palettes);
      for (const link of doc.paletteLinks)
        if (!this.palettes.some(p => p.id === link.paletteId)) missing.add(link.paletteId);
      const palette = doc.palette.slice();
      const layers = mapLayers(doc.layers, layer => {
        if (layer.kind !== 'pixels' || !layer.link) return layer;
        const { link } = layer;
        try {
          let source: () => Raster, revision: string;
          if (link.assetId) {
            const asset = this.assets.get(link.assetId);
            if (asset) dependencies.add(imageSourcePath(this.root, asset));
            const linked = this.read(link.assetId);
            linked.dependencies.forEach(name => dependencies.add(name));
            linked.missing.forEach(name => missing.add(name));
            revision = linked.fingerprint;
            source = () => outputRaster(linked.image, true);
          } else {
            if (this.permissions?.permitted(link.path!)) dependencies.add(link.path!);
            const linked = this.externalPicture(link.path!);
            revision = linked.fingerprint;
            source = () => linked.raster;
          }
          if (revision === link.fingerprint) return layer;
          const raster = source();
          // Keep the last valid rendition if a size change requires user input.
          if (raster.width !== layer.pixels.width || raster.height !== layer.pixels.height)
            throw new Error('pixelImage.linkSize');
          const converted = adaptRaster(raster, doc.mode, palette, link.mapping ?? 'match');
          return { ...layer, pixels: converted.pixels, bindings: converted.bindings, link: { ...link, fingerprint: revision } };
        } catch (error) {
          if (error instanceof Error && error.message === 'pixelImage.linkCycle') throw error;
          missing.add(link.name + ' (' + link.fingerprint.slice(0, 8) + ')');
          return layer;
        }
      });
      if (layers !== doc.layers) doc = { ...doc, palette, layers };
      const updated = doc !== image.document;
      if (updated) {
        checkDocumentSize(doc);
        hash = fingerprint(Buffer.from(JSON.stringify([hash, doc.palette,
          [...walkLayers(doc.layers)].map(l => l.kind === 'pixels' && l.link?.fingerprint)])));
        image = { ...image, document: doc };
      }
      return { image, missing: [...missing], dependencies, fingerprint: hash, updated };
    } finally {
      this.visiting.delete(id);
    }
  }
}

/** Share one low-frequency watcher per authorized file. Ignore timestamp-only changes. */
export class ImageWatchers {
  private readonly watchers = new Map<string, { ids: Set<string>; stop: () => void }>();
  constructor(private readonly changed: (id: string, file: string) => void) {}

  track(id: string, paths: Set<string>) {
    for (const [file, watcher] of this.watchers) {
      if (!paths.has(file)) watcher.ids.delete(id);
      if (!watcher.ids.size) {
        watcher.stop();
        this.watchers.delete(file);
      }
    }
    for (const file of paths) {
      let watcher = this.watchers.get(file);
      if (!watcher) {
        const ids = new Set<string>();
        let timer: NodeJS.Timeout | undefined;
        const readHash = () => {
          try { return fingerprint(readLimited(file)); } catch { return ''; }
        };
        let previous = readHash();
        const onChange = () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            const next = readHash();
            if (previous === next) return;
            previous = next;
            ids.forEach(owner => this.changed(owner, file));
          }, 260);
          timer.unref();
        };
        fs.watchFile(file, { interval: 700, persistent: false }, onChange);
        watcher = { ids, stop: () => { clearTimeout(timer); fs.unwatchFile(file, onChange); } };
        this.watchers.set(file, watcher);
      }
      watcher.ids.add(id);
    }
  }

  close() {
    for (const watcher of this.watchers.values()) watcher.stop();
    this.watchers.clear();
  }
}
