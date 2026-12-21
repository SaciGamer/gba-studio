import type { ImageAssetFolder, ImageAssetIdentity } from '../../../../../../shared/imageAssetIdentity';
import { layoutChanged, type ImageConsumerRemap } from '../../../../../../shared/pixelImage/contracts';
import type { ImageChange, ImageEditorAPI, ImageEditorCommands, ImageRevision, ImageRevisionNotice, ImageSessionInfo, ImageSaveBatch, OpenImage } from '../../../../../../shared/pixelImage/contracts';
import { documentFromRaster, findLayer, newId, walkLayers, type PixelDocument } from '../../../../../../shared/pixelImage/model';
import { flatten } from '../../../../../../shared/pixelImage/compose';
import { defaultPaint, type PaintSettings, type PixelTool } from '../../../../../../shared/pixelImage/paint';
import { isLinked, resolvePaletteLinks, type ProjectPalette } from '../../../../../../shared/pixelImage/palette';
import type { PixelClip, Selection } from '../../../../../../shared/pixelImage/selection';
import { withAlpha, type Rect } from '../../../../../../shared/pixelImage/surface';

export type ImageOrigin = {
  view: 'images' | 'sprite' | 'scene' | 'other';
  spriteId?: string;
  sceneId?: string;
  layerId?: number;
  /** Optional consumer palette, never written into the drawing or its output. */
  previewPalette?: string;
  frame?: Rect;
  sourceFolder?: ImageAssetFolder;
  validate?: (image: ImageRevision) => void;
  /** The originating editor stays mounted. Its callback checks the current consumer by UUID. */
  attach?: (image: ImageRevision, asset: ImageAssetIdentity, copy: boolean) => void;
};

export interface ImageOpenOptions {
  id?: string;
  session?: string;
  source?: string;
  origin?: ImageOrigin;
  create?: ImageAssetFolder;
  import?: 'raster' | 'gbaimage';
}

export interface ViewState {
  active: string;
  mask: boolean;
  maskColor?: number;
  maskSecondary?: number;
  selection?: Selection;
  zoom: number;
  previewZoom: 1 | 2 | 5;
  x: number;
  y: number;
  grid: boolean;
  pixelGrid: boolean;
  guides: boolean;
  fontPositioned?: boolean;
  paint: PaintSettings;
  tool: PixelTool;
  mode: 'edit' | 'flat' | 'gba';
  sampleMerged: boolean;
  previewPalette?: string;
}

export interface Drawing {
  id: string;
  /** Fallback when reverting the very first action on this UUID. */
  initial?: ImageRevision;
  current?: ImageRevision;
  applied?: ImageRevision;
  saved?: ImageRevision;
  expected: string | null;
  missing: string[];
  view: ViewState;
  conflict?: boolean;
  overwrite?: boolean;
  convertedInput?: boolean;
  /** Consumer created by the library, distinct from the image's UUID. */
  backgroundId?: string;
  copy?: boolean;
  origin?: ImageOrigin;
  /** Last history step made visible to consumers by Apply or Save. */
  publishedThrough?: number;
  /** Replacing the source outside the editor invalidates older publications. */
  externalGeneration?: number;
}

export function drawingView(doc: PixelDocument): ViewState {
  const active = [...walkLayers(doc.layers)].filter(l => l.kind === 'pixels').at(-1)!;
  return {
    active: active.id, mask: false, zoom: 0, previewZoom: 1, x: 0, y: 0, grid: !!doc.grid, pixelGrid: true,
    guides: true, tool: 'pencil', mode: 'edit', sampleMerged: false,
    paint: { ...defaultPaint, primary: doc.mode === 'rgba' ? withAlpha(doc.palette[1] ?? 0) : Math.min(1, doc.palette.length - 1) },
  };
}

export function normalizeView(previous: ViewState, doc: PixelDocument, modeChanged: boolean): ViewState {
  const layer = findLayer(doc, previous.active);
  const view = { ...previous };
  if (!layer) view.active = drawingView(doc).active;
  if (!layer?.mask) view.mask = false;
  const maxIndex = doc.palette.length - 1;
  if (modeChanged) view.paint = { ...view.paint, primary: drawingView(doc).paint.primary, secondary: 0,
    primaryBinding: undefined, secondaryBinding: undefined };
  else if (doc.mode !== 'rgba') view.paint = { ...view.paint, primary: Math.min(view.paint.primary, maxIndex),
    secondary: Math.min(view.paint.secondary, maxIndex) };
  else {
    const paint = { ...view.paint };
    for (const ink of ['primary', 'secondary'] as const) {
      const key = ink === 'primary' ? 'primaryBinding' : 'secondaryBinding';
      const index = paint[key];
      if (!index) continue;
      if (index > maxIndex || !isLinked(doc, index)) paint[key] = undefined;
      else paint[ink] = withAlpha(doc.palette[index], paint[ink] >>> 24);
    }
    view.paint = paint;
  }
  return view;
}

export function needsLayers(doc: PixelDocument) {
  const layer = doc.layers[0];
  return doc.layers.length > 1 || !!doc.paletteLinks.length || !layer || layer.kind === 'group'
    || !!(layer.mask || layer.link || layer.text || layer.bindings) || layer.opacity !== 255
    || !layer.visible || layer.x !== 0 || layer.y !== 0
    || layer.pixels.width !== doc.width || layer.pixels.height !== doc.height;
}

export function flattenedRevision(image: ImageRevision): ImageRevision {
  const result = flatten(image.document, { treatment: image.treatment });
  const doc = documentFromRaster(result, image.document.assetId, image.folder, image.filename.replace(/\.[^.]+$/, ''));
  return { ...image, filename: image.filename.replace(/\.[^.]+$/, '.bmp'), storage: 'bmp', convert: true,
    document: { ...doc, grid: image.document.grid, fontProfile: image.document.fontProfile }, treatment: undefined };
}

// Opaque handles keep typed arrays out of the history serializer. They retain
// exactly their immutable revision for as long as any history entry needs it.
export type ImageHandle = (() => ImageRevision | undefined) & {
  step: number;
  selectionChange?: { before?: Selection; after: Selection };
  externalGeneration: number;
  /** Before explicit Apply, surrounding resources still use this layout. */
  layoutBase?: ImageRevision;
  origin?: ImageOrigin;
};
export type ImageHistory = Readonly<Record<string, ImageHandle>>;
type Listener = () => void;
type Report = { message: string; image?: string; id?: string; detail?: string };

export function isDirty(item: Drawing) {
  return item.current?.revision !== item.saved?.revision;
}

function changeOf(item: Drawing): ImageChange {
  return { id: item.id, image: item.current ?? null, expected: item.expected,
    ...(item.overwrite ? { overwrite: true } : {}) };
}

/** One controller for the life of the opened project, independent of the current panel. */
export class ImageSession {
  readonly items = new Map<string, Drawing>();
  info?: ImageSessionInfo;
  focus?: string;
  active = false;
  origin?: ImageOrigin;
  create?: ImageAssetFolder;
  createdFromOutside = false;
  clipboard?: { clip: PixelClip; marker: Promise<string | undefined> };
  catalog: ImageAssetIdentity[] = [];
  pendingCopy?: ImageRevision;
  copyMode?: 'exclusive' | 'conflict' | 'copy' | 'recovery' | 'import';
  contextual = false;
  entryId?: string;
  browsing = { search: '', scroll: 0, collapsed: [] as string[], hide: false };
  readonly hiddenEntries = new Set<string>();
  readonly thumbnails = new Map<string, string>();
  private readonly listeners = new Set<Listener>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly publishing = new Map<string, Promise<unknown>>();
  private painting?: Promise<void>;
  private readonly opening = new Map<string, Promise<Drawing>>();
  private sequence = 0;
  private readonly saveSteps = new WeakMap<ImageSaveBatch, ImageHistory>();
  /** HistoryProvider batches the image revision and its consumer in one React commit. */
  group: (action: () => void) => void = action => action();
  private recoveryCopy?: { id: string; revision: string };
  private readonly recoveredCopies = new Map<string, { id: string; revision: string }>();
  private readonly linked = new Map<string, string>();
  private live = 0;
  private version = 0;
  private history: ImageHistory = {};
  private requestNumber = 0;
  private opener?: HTMLElement;
  private api?: ImageEditorAPI;
  private library: ProjectPalette[] = [];
  report: (message: Report) => void = () => {};
  notify: (change: ImageRevisionNotice) => void = () => {};
  review?: (items: Drawing[]) => Promise<boolean>;
  validate?: (item: Drawing, forBuild: boolean) => boolean;
  remap?: (before: ImageRevision, after: ImageRevision) => void;
  buildRemaps?: () => ImageConsumerRemap[];

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  read = () => this.version;
  readHistory = () => this.history;
  get processing() { return !!this.painting; }
  dirty = () => this.processing || [...this.items.values()].some(isDirty);

  trackPainting(operation: Promise<void>) {
    this.painting = operation;
    this.update();
    const release = () => {
      if (this.painting !== operation) return;
      this.painting = undefined;
      this.update();
    };
    void operation.then(release, release);
  }
  get focused() { return this.items.get(this.focus ?? ''); }

  update() {
    this.version++;
    for (const listener of this.listeners) listener();
  }

  async request<K extends keyof ImageEditorCommands>(command: K, input: ImageEditorCommands[K][0]): Promise<ImageEditorCommands[K][1]> {
    const gen = this.live;
    if (!this.api) throw new Error('pixelImage.stale');
    const session = this.info?.session;
    const result = await this.api.request(session ?? '', command, input);
    if (this.live !== gen || session !== this.info?.session && command !== 'info') throw new Error('pixelImage.stale');
    if (!result.ok) throw Object.assign(new Error(result.error), { detail: result.detail });
    return result.value;
  }

  error = (error: unknown, item?: Drawing) => {
    const message = error instanceof Error ? error.message : 'pixelImage.operationFailed';
    if (message === 'pixelImage.stale') return;
    if (item && message === 'pixelImage.conflict') { item.conflict = true; this.update(); }
    this.report({ message, id: item?.id, image: item?.current?.filename,
      detail: error instanceof Error && 'detail' in error ? String(error.detail ?? '') : undefined });
  };

  connect(api: ImageEditorAPI) {
    const gen = ++this.live;
    this.api = api;
    const initialized = this.initialize();
    void initialized.catch(this.error);
    const stopChange = api.onChange(notice => {
      if (notice.session && this.info?.session !== notice.session) return;
      this.notify(notice);
      if (notice.kind === 'external' || notice.kind === 'link') void this.refresh(notice).catch(this.error);
      if (notice.kind === 'applied' || notice.kind === 'reset') {
        this.refreshDependents(notice.id);
        this.update();
      }
    });
    const stopError = api.onError(event => {
      const item = event.id && this.items.get(event.id);
      if (item && event.message === 'pixelImage.conflict') { item.conflict = true; this.update(); }
      this.report(event);
    });
    return () => {
      stopChange(); stopError();
      if (this.live !== gen) return;
      ++this.live;
      this.api = undefined;
      for (const timer of this.timers.values()) clearTimeout(timer);
      this.timers.clear();
    };
  }

  async initialize(copy = false) {
    const info = await this.request('info', undefined);
    if (this.info && this.info.session !== info.session && !copy) {
      this.items.clear(); this.history = {}; this.focus = undefined; this.active = false;
      this.opening.clear(); this.publishing.clear(); this.linked.clear();
      for (const timer of this.timers.values()) clearTimeout(timer);
      this.timers.clear(); this.recoveredCopies.clear(); this.thumbnails.clear(); this.hiddenEntries.clear();
      this.clipboard = this.origin = this.pendingCopy = this.create = this.entryId = undefined;
      this.copyMode = this.recoveryCopy = this.opener = undefined;
      this.browsing = { search: '', scroll: 0, collapsed: [], hide: false };
      this.catalog = []; this.requestNumber++;
    }
    const previous = this.info;
    this.info = previous?.session === info.session
      ? { ...info, recoveries: info.recoveries.filter(entry => previous.recoveries.some(r => r.id === entry.id)) }
      : info;
    this.update();
  }

  private fromOpen(result: OpenImage): Drawing {
    const { image, fingerprint, missing, convertedInput, linkedUpdate } = result;
    const id = image.document.assetId;
    const item: Drawing = {
      id, initial: image, current: image, applied: image, saved: linkedUpdate ? { ...image, revision: newId() } : image,
      missing, expected: fingerprint, view: drawingView(image.document), convertedInput,
    };
    this.items.set(id, item);
    if (linkedUpdate) this.schedule(item);
    return item;
  }

  async restoreBackup(options: ImageOpenOptions) {
    const result = await this.request('backup', { id: options.id, source: options.source });
    const item = this.fromOpen(result);
    await this.open({ ...options, id: item.id });
  }

  async load(id: string): Promise<Drawing> {
    const existing = this.items.get(id);
    if (existing?.current) return existing;
    const loading = this.opening.get(id);
    if (loading) return loading;
    const pending = this.request('open', { id }).then(data => this.fromOpen(data))
      .finally(() => { this.opening.delete(id); });
    this.opening.set(id, pending);
    return pending;
  }

  async open(options: ImageOpenOptions) {
    if (options.session && this.info && options.session !== this.info.session) return;
    const request = ++this.requestNumber;
    if (this.painting) await this.painting;
    if (request !== this.requestNumber) return;
    if (!this.active) this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    if (!this.info) await this.initialize();
    if (options.session && options.session !== this.info?.session) return;
    if (options.import) {
      const folder = options.create ?? 'backgrounds';
      const layered = options.import === 'gbaimage';
      const input = layered ? await this.request('importDocument', undefined) : await this.request('import', { link: false });
      if (!input || request !== this.requestNumber) return;
      const document = 'document' in input ? input.document : documentFromRaster(input.raster, newId(), folder, input.name);
      if (options.origin) this.origin = options.origin;
      this.copyImage({ document, revision: newId(), storage: 'gbaimage', folder, filename: input.name }, 'import');
      return;
    }
    let item: Drawing | undefined;
    if (options.id) item = await this.load(options.id);
    else if (options.source) {
      const data = await this.request('open', { source: options.source });
      item = this.items.get(data.image.document.assetId) ?? this.fromOpen(data);
    }
    if (request !== this.requestNumber) return;
    this.createdFromOutside = !!options.create && !this.active;
    this.contextual = !!(options.create && options.origin?.attach);
    if (options.origin || !this.active) this.entryId = item?.id;
    this.origin = options.origin ?? this.origin ?? { view: 'images' };
    this.active = true;
    this.create = options.create;
    if (item) {
      this.focus = item.id;
      if (options.origin?.view === 'sprite' || options.origin?.view === 'scene')
        item.view = { ...item.view, previewPalette: options.origin.previewPalette };
      this.hiddenEntries.delete(item.id);
      this.refreshPalette(item);
    }
    this.update();
  }

  back() {
    ++this.requestNumber;
    this.active = false;
    this.recoveryCopy = undefined;
    this.copyMode = undefined;
    this.entryId = undefined;
    this.create = undefined;
    this.origin = undefined;
    this.pendingCopy = undefined;
    this.update();
    const target = this.opener;
    if (target) requestAnimationFrame(() => { if (target.isConnected) target.focus(); });
  }

  setView(changes: Partial<ViewState>) {
    const item = this.focused;
    if (!item) return;
    item.view = { ...item.view, ...changes };
    this.update();
  }

  paint(changes: Partial<PaintSettings>) {
    const view = this.focused?.view;
    if (!view) return;
    if (view.mask) {
      const { primary, secondary, primaryBinding, secondaryBinding, ...rest } = changes;
      this.setView({ paint: { ...view.paint, ...rest }, maskColor: primary ?? view.maskColor, maskSecondary: secondary ?? view.maskSecondary });
    } else this.setView({ paint: { ...view.paint, ...changes } });
  }

  private schedule(item: Drawing) {
    const id = item.id;
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    if (!item.current || !isDirty(item)) {
      if (this.api) void this.request('discard', { id }).catch(this.error);
      return;
    }
    const timer = setTimeout(() => {
      this.timers.delete(id);
      if (!isDirty(item) || !item.current) return;
      const change = changeOf(item);
      const a = item.saved?.layout, b = item.current.layout;
      if (a || b) change.image = { ...item.current, layout: {
        x: (b?.x ?? 0) - (a?.x ?? 0), y: (b?.y ?? 0) - (a?.y ?? 0),
        scaled: a?.scaled !== b?.scaled ? b?.scaled ?? a?.scaled : undefined,
      } };
      void this.request('draft', change).catch(e => this.error(e, item));
    }, 320);
    this.timers.set(id, timer);
  }

  private record(item: Drawing, next?: ImageRevision, bindingChanged = false, selection?: Selection) {
    const old = item.current;
    if (old === next && this.history[item.id] && !bindingChanged) return;
    item.current = next;
    const id = item.id;
    const handle = Object.assign(() => next, { step: ++this.sequence, origin: item.origin,
      selectionChange: selection ? { before: item.view.selection, after: selection } : undefined,
      layoutBase: layoutChanged(item.applied, next) ? item.applied : undefined,
      externalGeneration: item.externalGeneration ?? 0 });
    this.history = { ...this.history, [id]: handle };
    if (next && old) {
      item.view = normalizeView(item.view, next.document, next.document.mode !== old.document.mode);
      if (selection) item.view.selection = selection;
      if (next.document.width !== old.document.width || next.document.height !== old.document.height)
        item.view = { ...item.view, selection: undefined, zoom: 0 };
    }
    this.schedule(item);
    this.update();
  }

  change(document: PixelDocument, extra?: Partial<Omit<ImageRevision, 'revision' | 'document'>>, selection?: Selection) {
    const item = this.focused, current = item?.current;
    if (!item || !current || item.id !== document.assetId) return;
    if (current.document === document && !extra) {
      if (selection) this.setView({ selection });
      return;
    }
    this.record(item, { ...current, ...extra, document, revision: newId() }, false, selection);
  }

  convert(item: Drawing, storage: 'bmp' | 'gbaimage') {
    this.convertMany([{ item, storage }]);
  }

  convertMany(changes: { item: Drawing; storage: 'bmp' | 'gbaimage' }[]) {
    // Resolve every output before changing history so an invalid image cannot
    // leave a half-converted batch behind when closing or saving the project.
    const results = changes.map(({ item, storage }) => {
      const image = item.current;
      if (!image) throw new Error('pixelImage.noImage');
      const result = storage === 'bmp' ? flattenedRevision(image)
        : { ...image, filename: image.filename.replace(/\.[^.]+$/, '.bmp'), storage, convert: false };
      return { item, next: { ...result, revision: newId() } };
    });
    this.group(() => results.forEach(({ item, next }) => this.record(item, next)));
  }

  copyImage(image: ImageRevision, mode: 'exclusive' | 'conflict' | 'copy' | 'import' = 'copy') {
    this.pendingCopy = image;
    this.copyMode = mode;
    this.create = image.folder;
    this.createdFromOutside = !this.active;
    this.active = true;
    this.contextual = false;
    this.update();
  }

  async createImage(image: ImageRevision, copy = false) {
    const id = image.document.assetId;
    if (this.items.has(id)) throw new Error('pixelImage.nameConflict');
    await this.request('check', image);
    const item: Drawing = { id, expected: null, missing: [], view: drawingView(image.document),
      origin: this.contextual || copy ? this.origin : undefined, copy };
    item.view.previewPalette = item.origin?.previewPalette;
    this.items.set(id, item);
    this.focus = id;
    this.active = true;
    this.create = undefined;
    this.createdFromOutside = false;
    if (this.recoveryCopy) {
      this.recoveredCopies.set(id, this.recoveryCopy);
      this.removeRecovery(this.recoveryCopy.id);
      this.recoveryCopy = undefined;
    }
    const conflict = this.copyMode === 'conflict' && this.pendingCopy ? this.items.get(this.pendingCopy.document.assetId) : undefined;
    this.pendingCopy = this.copyMode = undefined;
    this.contextual = false;
    this.record(item, image);
    if (conflict) await this.reload(conflict);
    return item;
  }

  async recover(id: string, asCopy = false) {
    const change = await this.request('recover', { id });
    if (!change.image) return;
    const image = change.image;
    if (asCopy) {
      this.copyMode = 'recovery';
      this.recoveryCopy = { id, revision: image.revision };
      this.createdFromOutside = true;
      this.pendingCopy = image; this.create = image.folder;
      this.active = true; this.origin = { view: 'images' };
      this.update();
      return;
    }
    if (change.expected) {
      const item = await this.load(id);
      if (item.expected !== change.expected) throw new Error('pixelImage.conflict');
      this.record(item, image);
    } else {
      const previous = this.focus, active = this.active;
      await this.createImage(image);
      this.focus = previous; this.active = active;
    }
    this.removeRecovery(id);
  }

  removeRecovery(id: string) {
    if (this.info) this.info = { ...this.info, recoveries: this.info.recoveries.filter(entry => entry.id !== id) };
    this.update();
  }

  discard(item = this.focused) {
    if (!item || item.current === item.applied) return;
    this.record(item, item.applied);
    if (!item.applied) {
      this.focus = [...this.items.values()].find(i => !!i.current)?.id;
      if (!this.focus) this.back();
    }
  }

  /** A restoration arrives from HistoryProvider, never from a second undo stack. */
  restore(target: ImageHistory) {
    const current = this.history;
    this.history = target;
    for (const id of new Set([...Object.keys(current), ...Object.keys(target)])) {
      if (current[id] === target[id]) continue;
      const item = this.items.get(id);
      if (!item) continue;
      const handle = target[id];
      const previous = item.current;
      const next = handle ? handle() : item.initial;
      const wasAttached = !item.origin && !!handle?.origin;
      item.origin = handle?.origin;
      item.current = next;
      item.overwrite = false;
      if ((handle?.externalGeneration ?? 0) !== (item.externalGeneration ?? 0) && isDirty(item)) item.conflict = true;
      if (next) {
        item.view = normalizeView(item.view, next.document, previous?.document.mode !== next.document.mode);
        // The selection may have been drawn after the previous pixel edit.
        // Undo reads the departing step, redo reads the arriving one.
        const undo = (current[id]?.step ?? 0) > (handle?.step ?? 0);
        const selectionChange = (undo ? current[id] : handle)?.selectionChange;
        if (selectionChange) item.view.selection = undo ? selectionChange.before : selectionChange.after;
        if (!previous || previous.document.width !== next.document.width || previous.document.height !== next.document.height)
          item.view = { ...item.view, selection: undefined, zoom: 0 };
        this.refreshPalette(item);
        if (this.active && !this.focused?.current) this.focus = id;
      }
      this.schedule(item);
      // Undoing a stroke that has never been applied must not publish the
      // preceding draft. Crossing an Apply boundary restores the visible
      // revision (or removes the temporary entry on undo of a first binding).
      const visible = !item.origin && (handle?.step ?? 0) <= (item.publishedThrough ?? 0);
      if (item.conflict || (!visible && !wasAttached && next && isDirty(item))) continue;
      const published = handle?.layoutBase ?? next;
      if (!this.publishing.has(id) && item.applied === published && !wasAttached) continue;
      const change = { ...changeOf(item), image: published ?? null };
      const unstage = wasAttached || published?.revision === item.saved?.revision;
      const publish = async () => {
        if (unstage) await this.request('unstage', { id });
        else await this.request('apply', change);
        item.applied = wasAttached ? undefined : published;
      };
      // Serialize rapid undo/redo across the IPC boundary for this UUID.
      const previousWrite = this.publishing.get(id);
      this.track(item, previousWrite ? previousWrite.then(publish, publish) : publish());
    }
    if (this.active && !this.focused?.current) {
      this.focus = [...this.items.values()].find(item => !!item.current)?.id;
      if (!this.focus) this.back();
    }
    this.update();
  }

  private track(item: Drawing, operation: Promise<unknown>, report = true) {
    this.publishing.set(item.id, operation);
    void operation.catch(error => { if (report) this.error(error, item); }).finally(() => {
      if (this.publishing.get(item.id) === operation) this.publishing.delete(item.id);
      this.update();
    });
  }

  async renameLayered(id: string, oldFilename: string, filename: string) {
    const item = await this.load(id);
    const { current, applied } = item;
    if (!current || !applied || applied.storage !== 'gbaimage' || applied.filename !== oldFilename ||
        item.origin || this.publishing.has(id)) throw new Error('pixelImage.staleTarget');
    // Only publish the name. Keep any unapplied artwork in the draft.
    const image = { ...applied, filename, revision: newId() };
    const operation = this.publish(item, image, current);
    this.track(item, operation, false);
    await operation;
  }

  private async publish(item: Drawing, image: ImageRevision, expected = image) {
    if (item.conflict && !item.overwrite) throw new Error('pixelImage.conflict');
    const origin = item.origin;
    const previous = item.applied;
    const remapping = layoutChanged(previous, image);
    if (item.applied?.revision === image.revision && !origin) return;
    origin?.validate?.(image);
    const step = this.history[item.id]?.step ?? 0;
    const asset = await this.request('apply', { ...changeOf(item), image });
    if (!asset || this.items.get(item.id) !== item) return;
    if (origin?.attach || remapping) {
      try {
        if (expected !== item.current || origin !== item.origin) throw new Error('pixelImage.staleTarget');
        origin?.validate?.(image);
        this.group(() => {
          if (remapping && previous) this.remap?.(previous, image);
          origin?.attach?.(image, asset, !!item.copy);
          item.origin = undefined;
          item.applied = image;
          const draft = expected !== image && expected !== previous
            ? { ...expected, filename: image.filename, revision: newId() } : image;
          this.record(item, draft, true);
          item.publishedThrough = this.history[item.id].step;
        });
      } catch (error) {
        if (previous && previous !== item.saved) await this.request('apply', { ...changeOf(item), image: previous });
        else await this.request('unstage', { id: item.id });
        throw error;
      }
    } else {
      item.applied = image;
      item.publishedThrough = step;
      this.update();
    }
  }

  async apply(back = false) {
    if (this.painting) await this.painting;
    const item = this.focused, image = item?.current;
    if (!item || !image || this.publishing.has(item.id) || this.validate?.(item, false) === false) return;
    const operation = this.publish(item, image);
    this.track(item, operation);
    await operation;
    if (back && this.focus === item.id && item.current === image) this.back();
  }

  get pending() { return [...this.items.values()].filter(isDirty); }

  async saveBatch(temporary: boolean): Promise<ImageSaveBatch | undefined> {
    if (this.painting) await this.painting;
    if (!this.info || !this.dirty()) return;
    if (this.publishing.size) await Promise.all(this.publishing.values());
    if (!temporary) {
      const conflict = this.pending.find(item => item.conflict && !item.overwrite);
      if (conflict) throw Object.assign(new Error('pixelImage.conflict'), { item: conflict });
      const losses = this.pending.filter(({ current }) => current && current.storage !== 'gbaimage' &&
        (needsLayers(current.document) || current.document.mode === 'rgba' && current.storage === 'bmp'
          && current.document.outputProfile !== 'cover' && !current.convert));
      if (losses.length && !await this.review?.(losses)) throw new Error('pixelImage.cancelled');
      for (const item of this.pending) {
        if (item.current && this.validate?.(item, false) === false) throw new Error('pixelImage.cancelled');
        if (item.current) item.origin?.validate?.(item.current);
      }
      // Save from another panel must not leave an orphaned new sheet.
      for (const item of this.pending) {
        if (!item.current || !item.origin?.attach && !layoutChanged(item.applied, item.current)) continue;
        const operation = this.publish(item, item.current);
        this.track(item, operation);
        await operation;
      }
    }
    const batch: ImageSaveBatch = { _resourceType: 'image-edits', session: this.info.session, changes: this.pending.map(changeOf) };
    if (temporary) {
      const remaps = this.buildRemaps?.();
      if (remaps?.length) batch.remaps = remaps;
    }
    this.saveSteps.set(batch, this.history);
    return batch;
  }

  async acknowledge(batch: ImageSaveBatch, copy = false) {
    if (copy) await this.initialize(true);
    if (!copy && this.info?.session !== batch.session) return;
    const saved = await this.request('saved', batch.changes.map(c => c.id));
    for (const { id, image } of batch.changes) {
      const item = this.items.get(id);
      const result = saved[id];
      if (!item || !result || result.revision !== image?.revision) continue;
      const recovered = this.recoveredCopies.get(id);
      if (recovered && image) {
        await this.request('discard', recovered);
        this.recoveredCopies.delete(id);
      }
      item.expected = result.fingerprint;
      item.publishedThrough = this.saveSteps.get(batch)?.[id]?.step ?? item.publishedThrough;
      item.saved = image ?? undefined;
      this.linked.delete(id);
      if (!this.publishing.has(id)) item.applied = item.saved;
      item.overwrite = item.conflict = item.convertedInput = false;
      this.schedule(item);
    }
    this.update();
  }

  async reload(item: Drawing, backup = false) {
    const result = await this.request(backup ? 'backup' : 'open', { id: item.id });
    const next = this.fromOpen(result);
    next.externalGeneration = (item.externalGeneration ?? 0) + 1;
    if (item.id in this.history) {
      // A reload discards just this draft. Other resources keep their undo entries.
      next.initial = item.initial;
      this.record(next, { ...result.image });
    }
    await this.request('unstage', { id: item.id });
    this.update();
  }

  private refreshPalette(item: Drawing) {
    const current = item.current;
    if (!current || !this.library.length || !current.document.paletteLinks.length) return;
    const document = resolvePaletteLinks(current.document, this.library);
    if (document === current.document) return;
    const saved = item.saved;
    const previousLink = this.linked.get(item.id);
    const derivedFromSaved = current === saved || previousLink === current.revision;
    const backToSaved = !!saved && derivedFromSaved && document.palette.length === saved.document.palette.length &&
      document.palette.every((c, i) => c === saved.document.palette[i]);
    item.view = normalizeView(item.view, document, false);
    item.current = backToSaved ? saved : { ...current, document, revision: newId() };
    if (!backToSaved && derivedFromSaved) this.linked.set(item.id, item.current.revision);
    else this.linked.delete(item.id);
    this.schedule(item);
  }

  setPalettes(library: ProjectPalette[]) {
    if (this.library === library) return;
    this.library = library;
    for (const item of this.items.values()) this.refreshPalette(item);
    this.update();
  }

  private refreshDependents(id: string) {
    for (const item of this.items.values()) {
      if (item.current && item.id !== id && [...walkLayers(item.current.document.layers)].some(l =>
        l.kind === 'pixels' && l.link?.assetId === id)) void this.reloadLinks(item).catch(this.error);
    }
  }

  async reloadLinks(item: Drawing) {
    const image = item.current;
    if (!image) return;
    const result = await this.request('refresh', image);
    if (item.current !== image) return;
    item.missing = result.missing;
    if (result.updated) {
      item.current = { ...result.image, revision: newId() };
      this.schedule(item);
    }
    this.update();
  }

  async refresh(notice: ImageRevisionNotice) {
    const item = this.items.get(notice.id);
    if (!item || !item.current) return;
    if (notice.kind === 'link') { await this.reloadLinks(item); return; }
    if (isDirty(item)) {
      item.conflict = true; item.overwrite = false; this.update();
    } else {
      try {
        const previous = item.current;
        const result = await this.request('open', { id: item.id });
        if (previous !== item.current) { item.conflict = true; this.update(); return; }
        if (result.fingerprint === item.expected && result.image.filename === previous.filename) return;
        const next = this.fromOpen(result);
        next.externalGeneration = (item.externalGeneration ?? 0) + 1;
        if (item.id in this.history) next.initial = item.initial;
        this.update();
      } catch (error) {
        item.conflict = true; this.update(); throw error;
      }
    }
  }
}
