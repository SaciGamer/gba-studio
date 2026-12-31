import { type PixelDocument, walkLayers, layerPosition } from './model';
import { editablePlane, replacePlane, type LayerTarget } from './layers';
import { adaptRaster } from './palette';
import { between, inside, magicWand, type PixelClip, type Selection } from './selection';
import { bounds, intersect, plane, PlaneWriter, readPixel, union, withAlpha, type Point, type Rect } from './surface';

export const TOOLS = ['pencil', 'eraser', 'fill', 'eyedropper', 'line', 'rectangle', 'ellipse',
  'select', 'lasso', 'wand', 'move', 'text', 'hand'] as const;
export type PixelTool = typeof TOOLS[number];
export type Brush = 'square' | 'circle' | 'stamp';
export type PaintSettings = {
  size: number;
  shape: Brush;
  stamp?: PixelClip;
  primary: number;
  secondary: number;
  primaryBinding?: number;
  secondaryBinding?: number;
  dither: 0 | 25 | 50 | 75;
  pixelPerfect: boolean;
  symmetryX: boolean;
  symmetryY: boolean;
  tiled: boolean;
  filled: boolean;
};
export const defaultPaint: PaintSettings = {
  size: 1, shape: 'square', primary: 1, secondary: 0,
  dither: 0, pixelPerfect: true, symmetryX: false, symmetryY: false, tiled: false, filled: false,
};

export function line(from: Point, to: Point, mark: (x: number, y: number) => void): void {
  let x = from.x, y = from.y;
  const dx = Math.abs(to.x - x), sx = x < to.x ? 1 : -1;
  const dy = -Math.abs(to.y - y), sy = y < to.y ? 1 : -1;
  let error = dx + dy;
  for (;;) {
    mark(x, y);
    if (x === to.x && y === to.y) break;
    const twice = error * 2;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
  }
}

export const wrap = (value: number, length: number) => ((value % length) + length) % length;
export function brushContains(shape: Brush, size: number, x: number, y: number): boolean {
  if (shape !== 'circle') return true;
  return (x * 2 + 1 - size) ** 2 + (y * 2 + 1 - size) ** 2 <= size * size;
}

export function brushBounds(p: Point, settings: PaintSettings): Rect {
  const stamp = settings.shape === 'stamp' && settings.stamp;
  const width = stamp ? stamp.width : settings.size;
  const height = stamp ? stamp.height : settings.size;
  return { x: p.x - Math.floor(width / 2), y: p.y - Math.floor(height / 2), width, height };
}

export function constrained(start: Point, end: Point, square: boolean): Point {
  const dx = end.x - start.x, dy = end.y - start.y;
  if (!square && Math.abs(dx) > 2 * Math.abs(dy)) return { x: end.x, y: start.y };
  if (!square && Math.abs(dy) > 2 * Math.abs(dx)) return { x: start.x, y: end.y };
  const length = Math.max(Math.abs(dx), Math.abs(dy));
  return { x: start.x + (Math.sign(dx) || 1) * length, y: start.y + (Math.sign(dy) || 1) * length };
}

const bayer = [0, 2, 3, 1];
type SavedPoint = { x: number; y: number; value: number; binding: number };
function empty(value: number, channels: number) {
  return channels === 4 ? !(value >>> 24) : !value;
}

/**
 * Keep provisional changes in copy-on-write blocks for the lifetime of one
 * pointer gesture. Cancel simply discards this object, including corner fixes.
 */
export class Stroke {
  private readonly src: ReturnType<typeof editablePlane>;
  private readonly writer: PlaneWriter;
  private readonly updates = new Map<number, Rect>();
  private readonly refs?: PlaneWriter;
  private readonly stamp?: PixelClip;
  private last?: Point;
  private previous?: Point;
  private undoCorner: SavedPoint[] = [];

  constructor(readonly document: PixelDocument, readonly target: LayerTarget,
    readonly settings: PaintSettings, readonly selection?: Selection,
    readonly erase = false, readonly secondary = false, includeHidden = false) {
    this.src = editablePlane(document, target, !includeHidden);
    this.writer = new PlaneWriter(this.src.plane, this.updates);
    const config = this.settings;
    if (config.size < 1 || config.size > 256 || !Number.isInteger(config.size)) throw new Error('pixelImage.brushSize');
    if (config.shape === 'stamp' && config.stamp && !target.mask) {
      const clip = config.stamp;
      const same = clip.palette.every((rgb, i) => rgb === document.palette[i]);
      this.stamp = { ...clip, ...adaptRaster(clip, document.mode, document.palette, same ? 'indices' : 'match') };
    }
    if (!target.mask && document.mode === 'rgba' &&
        (this.src.bindings || settings.primaryBinding || settings.secondaryBinding || this.stamp?.bindings)) {
      this.refs = new PlaneWriter(this.src.bindings ?? plane(this.src.plane.width, this.src.plane.height), this.updates);
    }
  }

  private put(x: number, y: number, value: number, binding = 0, undo?: SavedPoint[]) {
    if (!inside(this.selection, x, y)) return;
    const u = x - this.src.x, v = y - this.src.y;
    const current = this.writer.get(u, v);
    if (this.src.alphaLocked) {
      if (empty(current, this.src.plane.channels) || empty(value, this.src.plane.channels)) return;
      if (this.src.plane.channels === 4) value = withAlpha(value, current >>> 24);
    }
    if (undo) undo.push({ x: u, y: v, value: current, binding: this.refs?.get(u, v) ?? 0 });
    this.writer.set(u, v, value);
    this.refs?.set(u, v, value ? binding : 0);
  }

  private paint(x: number, y: number, stamped?: number, stampIndex?: number, undo?: SavedPoint[]) {
    const { width, height } = this.document, { settings } = this;
    if (settings.tiled) {
      x = wrap(x, width);
      y = wrap(y, height);
    } else if (x < 0 || y < 0 || x >= width || y >= height) return;
    const swap = settings.dither > 0 && bayer[(x & 1) + ((y & 1) << 1)] * 25 < settings.dither;
    const second = this.secondary !== swap;
    const value = this.erase ? 0 : stamped ?? (second ? settings.secondary : settings.primary);
    const binding = stampIndex ?? (second ? settings.secondaryBinding : settings.primaryBinding);
    this.put(x, y, value, binding, undo);
    const mx = width - x - 1, my = height - y - 1;
    if (settings.symmetryX && mx !== x) this.put(mx, y, value, binding, undo);
    if (settings.symmetryY && my !== y) {
      this.put(x, my, value, binding, undo);
      if (settings.symmetryX && mx !== x) this.put(mx, my, value, binding, undo);
    }
  }

  private dab(x: number, y: number, undo?: SavedPoint[]) {
    const { settings, stamp } = this;
    if (!stamp && settings.size === 1) return this.paint(x, y, undefined, undefined, undo);
    const width = stamp?.width ?? settings.size, height = stamp?.height ?? settings.size;
    const x0 = x - Math.floor(width / 2), y0 = y - Math.floor(height / 2);
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
      if (stamp) {
        if (stamp.mask && !stamp.mask[j * width + i]) continue;
        const color = readPixel(stamp.pixels, i, j);
        if (empty(color, stamp.pixels.channels)) continue;
        const binding = stamp.bindings ? readPixel(stamp.bindings, i, j) : 0;
        this.paint(x0 + i, y0 + j, this.secondary ? settings.secondary : color, this.secondary ? settings.secondaryBinding : binding);
      } else if (brushContains(settings.shape, width, i, j)) this.paint(x0 + i, y0 + j);
    }
  }

  private step(x: number, y: number) {
    const last = this.last, prior = this.previous;
    if (last && last.x === x && last.y === y) return;
    const cleanCorner = this.settings.pixelPerfect && !this.stamp && this.settings.size === 1;
    if (cleanCorner && last && prior && Math.abs(prior.x - x) === 1 && Math.abs(prior.y - y) === 1 &&
      (prior.x === last.x && last.y === y || prior.y === last.y && last.x === x)) {
      for (let i = this.undoCorner.length - 1; i >= 0; i--) {
        const point = this.undoCorner[i];
        this.writer.set(point.x, point.y, point.value);
        this.refs?.set(point.x, point.y, point.binding);
      }
      this.previous = prior;
    } else this.previous = last;
    this.undoCorner.length = 0;
    this.dab(x, y, cleanCorner ? this.undoCorner : undefined);
    this.last = { x, y };
  }

  add(point: Point) {
    if (!Number.isInteger(point.x) || !Number.isInteger(point.y)) return;
    line(this.last ?? point, point, (x, y) => this.step(x, y));
  }

  shape(kind: 'line' | 'rectangle' | 'ellipse', start: Point, end: Point) {
    const rect = between(start, end);
    if (kind === 'line' || rect.width === 1 || rect.height === 1)
      return line(start, end, (x, y) => this.dab(x, y));
    // Outline thickness respects the size setting without stamping the full brush at every interior pixel.
    const hit = (x: number, y: number, inset: number) => {
      const w = rect.width - inset * 2, h = rect.height - inset * 2;
      if (w <= 0 || h <= 0 || x < inset || y < inset || x >= rect.width - inset || y >= rect.height - inset) return false;
      return kind === 'rectangle' || ((2 * x + 1 - rect.width) / w) ** 2 + ((2 * y + 1 - rect.height) / h) ** 2 <= 1;
    };
    const visible = this.settings.tiled ? rect : intersect(rect, bounds(this.document));
    for (let y = visible.y; y < visible.y + visible.height; y++) for (let x = visible.x; x < visible.x + visible.width; x++) {
      if (hit(x - rect.x, y - rect.y, 0) && (this.settings.filled || !hit(x - rect.x, y - rect.y, this.settings.size)))
        this.paint(x, y);
    }
  }

  fill(point: Point) {
    const sel = magicWand(this.document, this.target, point, this.selection);
    if (!sel) return;
    for (let y = sel.y; y < sel.y + sel.height; y++) for (let x = sel.x; x < sel.x + sel.width; x++)
      if (inside(sel, x, y)) this.paint(x, y);
  }

  replace(from: number, to: number, binding = 0) {
    const area = intersect(this.selection ?? bounds(this.document), bounds(this.document));
    for (let y = area.y; y < area.y + area.height; y++) for (let x = area.x; x < area.x + area.width; x++) {
      if (readPixel(this.src.plane, x - this.src.x, y - this.src.y) === from) this.put(x, y, to, binding);
    }
  }

  outline() {
    const area = intersect(this.selection ?? bounds(this.document), bounds(this.document));
    const solid = (x: number, y: number) => inside(this.selection, x, y) &&
      !empty(readPixel(this.src.plane, x - this.src.x, y - this.src.y), this.src.plane.channels);
    for (let y = area.y; y < area.y + area.height; y++) for (let x = area.x; x < area.x + area.width; x++) {
      if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) this.paint(x, y);
    }
  }

  get dirty(): Rect | undefined {
    const binding = this.refs?.dirty;
    const region = binding ? union(this.writer.dirty, binding) : this.writer.dirty;
    if (region) return { ...region, x: this.src.x + region.x, y: this.src.y + region.y };
  }

  /** Damage since the last preview, in document coordinates. */
  takeRegions(): Rect[] {
    const result: Rect[] = [];
    for (const area of this.updates.values()) {
      area.x += this.src.x;
      area.y += this.src.y;
      result.push(area);
    }
    this.updates.clear();
    return result;
  }

  preview(): PixelDocument {
    return replacePlane(this.document, this.target, this.writer.preview, this.refs?.changed ? this.refs.preview : this.src.bindings);
  }
  finish(): PixelDocument {
    return replacePlane(this.document, this.target, this.writer.finish(), this.refs?.changed ? this.refs.finish() : this.src.bindings);
  }
}

export function replaceColors(doc: PixelDocument, target: LayerTarget, settings: PaintSettings, scope: 'selection' | 'layer' | 'image', selection?: Selection) {
  if (scope === 'selection' && !selection) throw new Error('pixelImage.noSelection');
  const skipped: string[] = [];
  let result = doc;
  const layers = scope === 'image' ? [...walkLayers(doc.layers)].filter(l => l.kind === 'pixels') : undefined;
  for (const layer of layers ?? [{ id: target.id, name: '' }]) {
    const dest = scope === 'image' ? { id: layer.id } : target;
    if (layers && ('link' in layer && layer.link || 'text' in layer && layer.text || layerPosition(doc.layers, layer.id).locked)) {
      skipped.push(layer.name);
      continue;
    }
    const stroke = new Stroke(result, dest, settings, scope === 'selection' ? selection : undefined, false, false, !!layers);
    stroke.replace(settings.primary, settings.secondary, settings.secondaryBinding);
    result = stroke.finish();
  }
  return { doc: result, skipped };
}
