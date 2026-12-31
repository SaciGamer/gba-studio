import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { validate as isUuid } from 'uuid';
import {
  findImageAsset, imageAssetFilename, imageAssetStem, imageAssetSymbol, type ImageAssetIdentity,
} from '../../../shared/imageAssetIdentity';
import type {
  ImageChange, ImageEditorCommands, ImageRevision, ImageRevisionNotice, ImageSaveBatch,
  ImageSessionInfo, ImageSourceRequest, OpenImage,
} from '../../../shared/pixelImage/contracts';
import { type ProjectPalette } from '../../../shared/pixelImage/palette';
import { imagePreviewParameters, resolveProjectImagePath } from '../../utils/projectImagePath';
import { readImageAssetCatalog } from '../imageAssetCatalog';
import { ImageLibrary } from './library';
import { ImageResolver, ImageWatchers, LinkPermissions, readProjectPalettes, type RasterDecoder } from './links';
import { imageRasterPath, imageSourcePath } from './paths';
import { decodeRaster, encodePng } from './raster';
import {
  fingerprint, normalizeImage, outputRaster, prepareImage, previewBytes, readSource,
  storageOf, validateDestination, verifyBase, type PreparedImage,
} from './sources';
import { plannedCatalog, writeImagePlan, type ImagePlan, type ProtectProjectFile } from './transaction';

export interface BuildImages {
  catalog: ImageAssetIdentity[];
  inputs: Map<string, ImageRevision>;
  remaps?: ImageSaveBatch['remaps'];
  permissions: LinkPermissions;
  decode: RasterDecoder;
}

interface ImageProjectOptions {
  state: string;
  root: string;
  sandbox: string;
  notify?: (notice: ImageRevisionNotice) => void;
  decode?: RasterDecoder;
}

type SavedFiles = ImageEditorCommands['saved'][1];

function identity(input: ImageRevision, prior?: ImageAssetIdentity): ImageAssetIdentity {
  const { folder, filename, document, storage, treatment } = input;
  return { ...prior, _resourceType: 'image-asset', folder, id: document.assetId,
    filename, sourceFilename: filename, sourceKind: storage === 'gbaimage' ? 'gbaimage' : 'raster',
    aliases: [...new Set([...(prior?.aliases ?? []), filename, imageAssetStem(filename), imageAssetSymbol(filename)])],
    paletteTreatment: treatment };
}

/** Immutable image revisions are separate from the physical sandbox mirror.
 * A file-system event may replace the mirror but never an applied revision.
 */
export class ImageProject {
  readonly session = randomUUID();
  readonly root: string;
  readonly sandbox: string;
  readonly library: ImageLibrary;
  readonly permissions: LinkPermissions;
  readonly decode: RasterDecoder;
  private readonly watchers: ImageWatchers;
  private readonly applied = new Map<string, PreparedImage>();
  private readonly removed = new Map<string, ImageAssetIdentity>();
  private readonly created = new Set<string>();
  private readonly drafts = new Map<string, ImageAssetIdentity>();
  private readonly paletteUses = new Map<string, string[]>();
  private readonly savedFiles = new Map<string, SavedFiles[string]>();
  private readonly originals = new Map<string, string>();
  private readonly fallback = new Map<string, { image: ImageRevision; expected: string }>();
  private readonly previews = new Map<string, Buffer>();
  private previewCatalog?: ImageAssetIdentity[];
  private editingPalettes?: ProjectPalette[];
  private build?: BuildImages;
  private saveAs?: ImagePlan;
  private closed = false;

  constructor(private readonly options: ImageProjectOptions) {
    this.root = path.resolve(options.root);
    this.sandbox = path.resolve(options.sandbox);
    this.decode = options.decode ?? decodeRaster;
    this.library = new ImageLibrary(options.state, this.root);
    this.permissions = new LinkPermissions(options.state, this.root);
    this.watchers = new ImageWatchers((id, file) => {
      if (this.closed) return;
      let asset = this.drafts.get(id) ?? this.applied.get(id)?.asset;
      try {
        const physical = this.physical().find(a => a.id === id);
        asset = physical ?? asset;
        if (!asset) return;
        if (physical && imageSourcePath(this.root, physical) === file) {
          if (fs.existsSync(file) && this.originals.get(id) === fingerprint(readSource(this.root, physical))) return;
          this.fallback.delete(id);
          this.notice(physical, 'external');
        } else this.notice(asset, 'link');
      } catch (error) {
        // External programs may replace the source and its record separately.
        // Signal a conflict instead of letting a timer terminate the application.
        if (asset) this.notice(asset, 'external');
        else console.warn('Image source temporarily unavailable', id, error);
      }
    });
  }

  close() {
    this.closed = true;
    this.watchers.close();
    this.previews.clear();
  }

  assertSession(session: string) {
    if (this.closed || session !== this.session) throw new Error('pixelImage.stale');
  }

  info(): ImageSessionInfo {
    return { session: this.session, project: path.basename(this.root),
      recoveries: this.library.recoveries(this.physical()), templates: this.library.listTemplates() };
  }

  physical() { return readImageAssetCatalog(this.root); }

  catalog(raw = this.physical()) {
    const assets = plannedCatalog(raw, { writes: [...this.applied.values()], removals: [...this.removed.values()] });
    this.previewCatalog = assets;
    return assets;
  }

  protected(id: string) { return this.drafts.has(id) || this.applied.has(id) || this.removed.has(id); }

  lookup(request: ImageSourceRequest, assets = this.catalog()) {
    if (request.id) return assets.find(a => a.id === request.id);
    if (!request.source) return;
    const scoped = imagePreviewParameters(request.source);
    if (scoped) this.assertSession(scoped.get('session') ?? '');
    const roots = [this.root, this.sandbox];
    const full = resolveProjectImagePath(request.source, roots);
    for (const root of roots) {
      const rel = path.relative(path.join(root, 'assets'), full);
      if (rel.startsWith('..') || path.isAbsolute(rel)) continue;
      const [folder, ...segments] = rel.split(path.sep);
      const filename = segments.join('/');
      const asset = findImageAsset(assets, folder, filename);
      if (scoped && (!asset || !this.virtual(asset) || scoped.get('image') !== asset.id ||
          scoped.get('revision') !== (asset.fingerprint ?? asset.id) ||
          imageAssetFilename(asset) !== filename)) throw new Error('pixelImage.stale');
      return asset;
    }
  }

  private inputs() {
    const result = new Map<string, ImageRevision>();
    for (const [id, item] of this.fallback) result.set(id, item.image);
    for (const [id, item] of this.applied) result.set(id, item.image);
    return result;
  }

  private trackPaletteUses(image: ImageRevision) {
    const { assetId, paletteLinks } = image.document;
    if (paletteLinks.length) this.paletteUses.set(assetId, paletteLinks.map(link => link.paletteId));
    else this.paletteUses.delete(assetId);
  }

  setPalettes(palettes: ProjectPalette[]) {
    if (!Array.isArray(palettes) || palettes.some(p => typeof p?.id !== 'string' ||
        !Array.isArray(p.colors) || p.colors.length !== 16 ||
        p.colors.some((color: unknown) => typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color))))
      throw new Error('pixelImage.invalidPalette');
    const before = this.editingPalettes;
    this.editingPalettes = palettes;
    if (!this.paletteUses.size) return false;
    const signature = (library: ProjectPalette[], id: string) => library.find(p => p.id === id)?.colors.join();
    if (before && ![...this.paletteUses.values()].some(ids => ids.some(id => signature(before, id) !== signature(palettes, id))))
      return false;
    this.previews.clear();
    return true;
  }

  resolver(assets = this.catalog(), inputs = this.inputs(), palettes?: ProjectPalette[]) {
    return new ImageResolver(this.root, assets, inputs, this.permissions, palettes ?? this.editingPalettes ?? readProjectPalettes(this.sandbox), this.decode);
  }

  private notice(asset: ImageAssetIdentity, kind: ImageRevisionNotice['kind']) {
    this.previewCatalog = undefined;
    this.previews.clear();
    this.options.notify?.({ session: this.session, id: asset.id, folder: asset.folder,
      filename: imageAssetFilename(asset), revision: randomUUID(), kind });
  }

  open(request: ImageSourceRequest, backup = false): OpenImage {
    // Always compare against the real source, even when a local overlay exists.
    const assets = this.physical();
    const asset = this.lookup(request, assets);
    if (!asset) throw new Error('pixelImage.noImage');
    const { id, folder } = asset;
    if (backup) {
      const hash = fingerprint(readSource(this.root, asset));
      return { image: { folder, filename: imageAssetFilename(asset), storage: 'gbaimage',
        document: this.library.previous(id), revision: randomUUID(), treatment: asset.paletteTreatment },
        fingerprint: hash, missing: [], linkedUpdate: true };
    }
    const inputs = this.inputs();
    inputs.delete(id);
    const result = this.resolver(assets, inputs).read(id);
    const hash = result.originalFingerprint!;
    this.trackPaletteUses(result.image);
    this.originals.set(id, hash);
    this.watchers.track(id, result.dependencies);
    if (result.updated) this.fallback.set(id, { image: result.image, expected: hash });
    let image = result.image;
    if (result.converted) image = { ...image, storage: 'gbaimage', filename: imageAssetStem(image.filename) + '.bmp' };
    return { image, fingerprint: hash, missing: result.missing, linkedUpdate: result.updated, convertedInput: result.converted };
  }

  refresh(input: ImageRevision) {
    const id = input.document.assetId;
    const before = this.physical().find(a => a.id === id);
    const normalized = normalizeImage(this.root, input, id, before);
    const resolved = this.resolver().resolve(normalized);
    if (before) resolved.dependencies.add(imageSourcePath(this.root, before));
    this.watchers.track(id, resolved.dependencies);
    return { image: resolved.image, missing: resolved.missing, updated: resolved.updated };
  }

  virtual(asset: ImageAssetIdentity) {
    return asset.sourceKind === 'gbaimage' || this.applied.has(asset.id);
  }

  preview(asset: ImageAssetIdentity, kind: 'raw' | 'output' | 'png' = 'output') {
    if (!this.virtual(asset)) return;
    const key = asset.id + '/' + kind;
    const cached = this.previews.get(key);
    if (cached) return cached;
    const result = this.resolver().read(asset.id);
    if (!this.applied.has(asset.id)) {
      result.dependencies.add(imageSourcePath(this.root, asset));
      if (result.updated) this.fallback.set(asset.id, { image: result.image,
        expected: this.fallback.get(asset.id)?.expected ?? result.originalFingerprint! });
      this.watchers.track(asset.id, result.dependencies);
    }
    const bytes = kind === 'png' ? encodePng(outputRaster(result.image)) : previewBytes(result.image, kind === 'raw');
    // Bounded cache; a revision notification invalidates transitive dependents.
    if (this.previews.size >= 48 || [...this.previews.values()].reduce((n, b) => n + b.length, bytes.length) > 48 * 1024 * 1024)
      this.previews.clear();
    this.previews.set(key, bytes);
    return bytes;
  }

  // A scene or library may request hundreds of thumbnails in one frame.
  // Reuse only the display index. Opening, applying and saving re-read disk.
  previewAsset(source: string) {
    return this.lookup({ source }, this.previewCatalog ?? this.catalog());
  }

  invalidatePreview() {
    this.previewCatalog = undefined;
    this.previews.clear();
  }

  previewPath(source: string, kind: 'raw' | 'output' | 'png' = 'output') {
    const asset = this.previewAsset(source);
    if (asset) return this.preview(asset, kind);
  }

  check(input: ImageRevision) {
    const id = input.document.assetId;
    const assets = this.physical();
    const image = normalizeImage(this.root, input, id, assets.find(a => a.id === id));
    // A second Apply sees the original physical BMP as well as its own
    // layered working copy. Only other overlays can reserve this name.
    const destinations = this.catalog(assets).filter(asset => asset.id !== id);
    const previous = assets.find(asset => asset.id === id);
    if (previous) destinations.push(previous);
    validateDestination(this.root, destinations, image);
    this.resolver().resolve(image);
  }

  draft(change: ImageChange) {
    // A debounced renderer request can arrive after a matching save has
    // committed on disk but before the renderer receives its acknowledgment.
    if (!change.image || this.savedFiles.get(change.id)?.revision === change.image.revision) return;
    this.library.saveDraft(change);
    if (change.image) {
      const before = this.physical().find(a => a.id === change.id);
      this.drafts.set(change.id, identity(change.image, before));
      const deps = this.resolver().resolve(change.image).dependencies;
      if (before) deps.add(imageSourcePath(this.root, before));
      this.watchers.track(change.id, deps);
    }
  }

  discard(id: string, revision?: string) {
    this.library.discard(id, revision);
    if (!revision || !fs.existsSync(path.join(this.library.recovery, id + '.json'))) {
      if (this.drafts.delete(id) && !this.applied.has(id) && !this.originals.has(id))
        this.watchers.track(id, new Set());
    }
  }

  discardSession() {
    for (const id of this.drafts.keys()) this.library.discard(id);
    this.drafts.clear();
  }

  apply(change: ImageChange) {
    const assets = this.physical();
    const { id } = change;
    if (!change.image) {
      const before = assets.find(a => a.id === id);
      if (before) {
        if (!this.created.has(id)) throw new Error('pixelImage.invalidId');
        verifyBase(this.root, before, change);
        this.removed.set(id, before);
      }
      this.unstage(id, true);
      return;
    }
    this.check(change.image);
    const item = prepareImage(this.root, assets, change);
    if (this.applied.get(id)?.image.revision === item.image.revision) return item.asset;
    this.removed.delete(id);
    this.applied.set(id, item);
    this.trackPaletteUses(item.image);
    this.notice(item.asset, 'applied');
    return item.asset;
  }

  unstage(id: string, keepRemoval = false) {
    const asset = this.applied.get(id)?.asset ?? this.removed.get(id);
    if (!keepRemoval) this.removed.delete(id);
    this.applied.delete(id);
    if (asset) this.notice(asset, 'reset');
  }

  /** Revalidate unopened native sources as well. A broken, unused image must not block unrelated work. */
  trackSources() {
    const assets = this.physical();
    const resolver = this.resolver(assets, new Map());
    for (const asset of assets) {
      if (asset.sourceKind !== 'gbaimage') continue;
      try {
        const result = resolver.read(asset.id);
        this.trackPaletteUses(result.image);
        const expected = result.originalFingerprint!;
        this.originals.set(asset.id, expected);
        this.watchers.track(asset.id, result.dependencies);
        if (result.updated) this.fallback.set(asset.id, { image: result.image, expected });
      } catch (error) { console.warn('Image source unavailable', imageAssetFilename(asset), error); }
    }
  }

  /** Keep the last complete document even if a dependency disappears between saves. */
  private resolveChanges(assets: ImageAssetIdentity[], changes: ImageChange[], palettes?: ProjectPalette[]) {
    const inputs = this.inputs();
    const pending = new Map(changes.map(c => [c.id, c]));
    for (const change of changes) {
      if (change.image) inputs.set(change.id, change.image);
      else inputs.delete(change.id);
    }
    const resolver = this.resolver(assets, inputs, palettes);
    for (const asset of assets) {
      const { id } = asset;
      if (asset.sourceKind !== 'gbaimage' || pending.has(id)) continue;
      try {
        const resolved = resolver.read(id);
        const fallback = this.fallback.get(id);
        if (!resolved.updated && !fallback) continue;
        const expected = fallback?.expected ?? resolved.originalFingerprint!;
        pending.set(id, { id, expected, image: resolved.image });
      } catch (error) { console.warn('Image source unavailable', imageAssetFilename(asset), error); }
    }
    for (const change of changes) if (change.image) {
      const result = resolver.read(change.id);
      if (result.updated) pending.set(change.id, { ...change, image: result.image });
    }
    return [...pending.values()];
  }

  prepare(batch: ImageSaveBatch | undefined, assets: ImageAssetIdentity[], source: string, palettes?: ProjectPalette[]) {
    if (batch) this.assertSession(batch.session);
    const changes = batch?.changes ?? [];
    const ids = new Set<string>();
    const removals: ImageAssetIdentity[] = [];
    const inputs = this.inputs();
    let catalog = assets.slice();
    const temporary = source === 'build' || source === 'run-live';
    for (const change of changes) {
      const { id } = change;
      if (!isUuid(id) || ids.has(id)) throw new Error('pixelImage.invalidId');
      ids.add(id);
      const before = assets.find(a => a.id === id);
      if (change.image) {
        try {
          const image = normalizeImage(this.root, change.image, id, before);
          validateDestination(this.root, catalog, image);
          inputs.set(id, image);
          catalog = catalog.filter(a => a.id !== id);
          catalog.push(identity(image, before));
        } catch (error) {
          throw Object.assign(error instanceof Error ? error : new Error('pixelImage.writeFailed'),
            { image: change.image.filename, assetId: id });
        }
      } else {
        if (!before || !this.created.has(id)) throw new Error('pixelImage.invalidId');
        verifyBase(this.root, before, change);
        removals.push(before);
        inputs.delete(id);
        catalog = catalog.filter(a => a.id !== id);
      }
    }
    if (temporary) {
      this.build = { catalog, inputs, remaps: batch?.remaps, permissions: this.permissions, decode: this.decode };
      return { catalog, plan: { writes: [], removals: [] } as ImagePlan };
    }
    const writes: PreparedImage[] = [];
    for (const change of this.resolveChanges(assets, changes, palettes)) {
      if (!change.image) continue;
      try {
        const item = prepareImage(this.root, assets, change);
        if (item.before?.sourceKind === 'gbaimage') {
          try { this.library.savePrevious(item.before.id, readSource(this.root, item.before)); }
          catch (error) { if (!change.overwrite) throw error; }
        }
        writes.push(item);
      } catch (error) {
        throw Object.assign(error instanceof Error ? error : new Error('pixelImage.writeFailed'),
          { image: change.image.filename, assetId: change.id });
      }
    }
    const plan = { writes, removals };
    if (source === 'save-as') this.saveAs = plan;
    return { catalog: plannedCatalog(assets, plan), plan };
  }

  takeBuild() {
    const build = this.build;
    this.build = undefined;
    return build;
  }

  persist(plan: ImagePlan, projectFilename: string, saveProject: (protect: ProtectProjectFile) => void) {
    writeImagePlan([this.sandbox, this.root], plan, this.options.state, projectFilename, saveProject, this.root);
    this.committed(plan);
  }

  writeCopy(destination: string, projectFilename: string) {
    if (this.saveAs) writeImagePlan([destination], this.saveAs, this.options.state, projectFilename);
  }

  completeCopy(destination: ImageProject) {
    if (!this.saveAs) return;
    for (const item of this.saveAs.writes) {
      this.discard(item.asset.id, item.image.revision);
    }
    destination.committed(this.saveAs);
    this.saveAs = undefined;
  }

  private committed(plan: ImagePlan) {
    for (const item of plan.writes) {
      const { asset, image, before } = item, { id } = asset;
      if (!before) this.created.add(id);
      this.originals.set(id, asset.fingerprint!);
      this.trackPaletteUses(image);
      this.savedFiles.set(id, { fingerprint: asset.fingerprint!, revision: image.revision });
      this.applied.delete(id);
      this.fallback.delete(id);
      this.removed.delete(id);
      try {
        this.discard(id, image.revision);
        const deps = this.resolver().resolve(image).dependencies;
        deps.add(imageSourcePath(this.root, asset));
        this.watchers.track(id, deps);
      } catch (error) { console.warn('Image draft cleanup failed', id, error); }
      this.notice(asset, 'applied');
    }
    for (const asset of plan.removals) {
      this.savedFiles.set(asset.id, { fingerprint: null });
      this.paletteUses.delete(asset.id);
      this.removed.delete(asset.id);
      this.applied.delete(asset.id);
      this.watchers.track(asset.id, new Set());
      this.notice(asset, 'reset');
    }
  }

  saved(ids: string[]) {
    const result: SavedFiles = {};
    for (const id of ids) {
      const item = this.savedFiles.get(id);
      if (item) result[id] = item;
    }
    return result;
  }
}

let active: ImageProject | undefined;
export function setImageProject(options?: ImageProjectOptions) {
  active?.close();
  active = options && new ImageProject(options);
  return active;
}

export function imageProject(root?: string) {
  return !root || active?.sandbox === path.resolve(root) || active?.root === path.resolve(root) ? active : undefined;
}
