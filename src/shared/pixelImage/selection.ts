import { type PixelDocument, type Raster } from './model';
import { adaptRaster, type ColorMapping } from './palette';
import { editablePlane, replacePlane, type LayerTarget } from './layers';
import { bounds, contains, intersect, plane, PlaneWriter, readPixel, type Plane, type Point, type Rect } from './surface';

export interface Selection extends Rect {
  /** Absent for rectangles. Otherwise one byte per local pixel. */
  mask?: Uint8Array;
}
export interface PixelClip extends Raster { mask?: Uint8Array; isMask?: boolean }
export const inside = (sel: Selection | undefined, x: number, y: number) =>
  !sel || (contains(sel, x, y) && (!sel.mask || !!sel.mask[(y - sel.y) * sel.width + x - sel.x]));

export function between(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x) + 1, height: Math.abs(b.y - a.y) + 1 };
}

/** Even/odd scan conversion, clipped to the document before allocating. */
export function lasso(doc: PixelDocument, path: readonly Point[]): Selection | undefined {
  if (path.length < 3) return;
  let left = doc.width, right = 0, top = doc.height, bottom = 0;
  for (const p of path) {
    left = Math.min(left, p.x); right = Math.max(right, p.x);
    top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
  }
  const rect = intersect(bounds(doc), between({ x: left, y: top }, { x: right, y: bottom }));
  if (!rect.width || !rect.height) return;
  const mask = new Uint8Array(rect.width * rect.height);
  for (let y = 0; y < rect.height; y++) {
    const row = rect.y + y + .5;
    const edges: number[] = [];
    for (let i = 0; i < path.length; i++) {
      const a = path[i], b = path[(i + 1) % path.length];
      if ((a.y <= row) !== (b.y <= row))
        edges.push(Math.round(a.x + (row - a.y) * (b.x - a.x) / (b.y - a.y)) - rect.x);
    }
    edges.sort((a, b) => a - b);
    for (let i = 0; i + 1 < edges.length; i += 2) {
      const start = Math.max(0, edges[i]), end = Math.min(rect.width, edges[i + 1]);
      if (end > start) mask.fill(1, y * rect.width + start, y * rect.width + end);
    }
  }
  if (mask.some(Boolean)) return { ...rect, mask };
}

export function invertSelection(doc: PixelDocument, selection?: Selection): Selection | undefined {
  if (!selection) return bounds(doc);
  const mask = new Uint8Array(doc.width * doc.height);
  for (let y = 0; y < doc.height; y++)
    for (let x = 0; x < doc.width; x++) mask[y * doc.width + x] = +!inside(selection, x, y);
  if (mask.some(Boolean)) return { ...bounds(doc), mask };
}

/** Iterative scanline flood with one queued seed per open run. */
export function contiguous(area: Rect, start: Point, accepts: (x: number, y: number) => boolean): Selection | undefined {
  if (!contains(area, start.x, start.y) || !accepts(start.x, start.y)) return;
  const { width, height } = area;
  const mask = new Uint8Array(width * height);
  const seeds = [(start.y - area.y) * width + start.x - area.x];
  const open = (x: number, y: number) => !mask[y * width + x] && accepts(x + area.x, y + area.y);
  let left = width, right = 0, top = height, bottom = 0;
  while (seeds.length) {
    const seed = seeds.pop()!, y = Math.floor(seed / width);
    if (mask[seed]) continue;
    let x = seed % width;
    while (x > 0 && open(x - 1, y)) x--;
    left = Math.min(x, left);
    top = Math.min(y, top);
    bottom = Math.max(y, bottom);
    let above = false, below = false;
    for (; x < width && open(x, y); x++) {
      mask[y * width + x] = 1;
      const a = y > 0 && open(x, y - 1);
      const b = y + 1 < height && open(x, y + 1);
      if (a && !above) seeds.push((y - 1) * width + x);
      if (b && !below) seeds.push((y + 1) * width + x);
      above = a; below = b;
    }
    right = Math.max(right, x - 1);
  }
  const w = right - left + 1, h = bottom - top + 1;
  if (w === width && h === height) return { ...area, mask };
  const cropped = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) cropped.set(mask.subarray((top + r) * width + left, (top + r) * width + left + w), r * w);
  return { x: area.x + left, y: area.y + top, width: w, height: h, mask: cropped };
}

export function magicWand(doc: PixelDocument, target: LayerTarget, point: Point, limit?: Selection): Selection | undefined {
  const src = editablePlane(doc, target, false);
  const area = intersect(bounds(doc), { ...bounds(src.plane), x: src.x, y: src.y });
  const color = readPixel(src.plane, point.x - src.x, point.y - src.y);
  return contiguous(area, point, (x, y) => inside(limit, x, y) && readPixel(src.plane, x - src.x, y - src.y) === color);
}

function clipPlane(p: Plane, sel: Selection, ox: number, oy: number): Plane {
  const dest = new PlaneWriter(plane(sel.width, sel.height, p.channels));
  for (let y = 0; y < sel.height; y++) for (let x = 0; x < sel.width; x++) {
    if (!sel.mask || sel.mask[y * sel.width + x]) dest.set(x, y, readPixel(p, x + sel.x - ox, y + sel.y - oy));
  }
  return dest.finish();
}

export function copyPixels(doc: PixelDocument, target: LayerTarget, sel: Selection = bounds(doc)): PixelClip {
  const src = editablePlane(doc, target, false);
  return { width: sel.width, height: sel.height, mode: target.mask ? 'indexed256' : doc.mode,
    palette: target.mask ? Array.from({ length: 256 }, (_, i) => i * 0x010101) : doc.palette,
    pixels: clipPlane(src.plane, sel, src.x, src.y), mask: sel.mask, isMask: target.mask,
    bindings: src.bindings && clipPlane(src.bindings, sel, src.x, src.y) };
}

export type Transform = 'flipX' | 'flipY' | 'rotateCW' | 'rotateCCW' | 'scale';

export function transformClip(clip: PixelClip, action: Transform, w?: number, h?: number): PixelClip {
  const rotate = action === 'rotateCW' || action === 'rotateCCW';
  const width = rotate ? clip.height : w ?? clip.width, height = rotate ? clip.width : h ?? clip.height;
  const writer = new PlaneWriter(plane(width, height, clip.pixels.channels));
  const labels = clip.bindings && new PlaneWriter(plane(width, height));
  const mask = clip.mask && new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let sx = x, sy = y;
    switch (action) {
      case 'flipX': sx = clip.width - x - 1; break;
      case 'flipY': sy = clip.height - y - 1; break;
      case 'rotateCW': sx = y; sy = clip.height - x - 1; break;
      case 'rotateCCW': sx = clip.width - y - 1; sy = x; break;
      case 'scale': sx = Math.floor(x * clip.width / width); sy = Math.floor(y * clip.height / height); break;
    }
    writer.set(x, y, readPixel(clip.pixels, sx, sy));
    if (clip.bindings && labels) labels.set(x, y, readPixel(clip.bindings, sx, sy));
    if (clip.mask && mask) mask[y * width + x] = clip.mask[sy * clip.width + sx];
  }
  return { ...clip, width, height, pixels: writer.finish(), bindings: labels?.finish(), mask };
}

function allows(alphaLocked: boolean, channels: number, previous: number): boolean {
  return !alphaLocked || !!(channels === 1 ? previous : previous >>> 24);
}

export function clearPixels(doc: PixelDocument, target: LayerTarget, sel: Selection = bounds(doc)): PixelDocument {
  const src = editablePlane(doc, target);
  if (src.alphaLocked) return doc;
  const pixels = new PlaneWriter(src.plane), refs = src.bindings && new PlaneWriter(src.bindings);
  const rect = intersect(sel, bounds(doc));
  for (let y = rect.y; y < rect.y + rect.height; y++) for (let x = rect.x; x < rect.x + rect.width; x++) {
    if (inside(sel, x, y)) {
      pixels.set(x - src.x, y - src.y, 0);
      refs?.set(x - src.x, y - src.y, 0);
    }
  }
  return replacePlane(doc, target, pixels.finish(), refs?.finish());
}

export function pastePixels(doc: PixelDocument, target: LayerTarget, clip: PixelClip, at: Point, method: ColorMapping = 'indices'): PixelDocument {
  const src = editablePlane(doc, target);
  if (!!target.mask !== !!clip.isMask) throw new Error('pixelImage.maskClipboard');
  const palette = doc.palette.slice();
  const mapped = target.mask ? clip : adaptRaster(clip, doc.mode, palette, method);
  const pixels = new PlaneWriter(src.plane);
  const refs = src.bindings || mapped.bindings ? new PlaneWriter(src.bindings ?? plane(src.plane.width, src.plane.height)) : undefined;
  const dest = intersect({ ...at, width: clip.width, height: clip.height }, bounds(doc));
  for (let y = dest.y; y < dest.y + dest.height; y++) for (let x = dest.x; x < dest.x + dest.width; x++) {
    const sx = x - at.x, sy = y - at.y, dx = x - src.x, dy = y - src.y;
    if (clip.mask && !clip.mask[sy * clip.width + sx]) continue;
    const value = readPixel(mapped.pixels, sx, sy), previous = pixels.get(dx, dy);
    if (!target.mask && !(mapped.pixels.channels === 1 ? value : value >>> 24)) continue;
    if (!allows(src.alphaLocked, src.plane.channels, previous)) continue;
    pixels.set(dx, dy, src.alphaLocked && src.plane.channels === 4 ? ((previous & 0xff000000) | (value & 0xffffff)) >>> 0 : value);
    refs?.set(dx, dy, mapped.bindings ? readPixel(mapped.bindings, sx, sy) : 0);
  }
  const next = replacePlane(doc, target, pixels.finish(), refs?.changed ? refs.finish() : src.bindings);
  return next === doc || palette.length === doc.palette.length ? next : { ...next, palette };
}
