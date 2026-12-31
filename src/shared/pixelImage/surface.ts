/**
 * Immutable, structured-cloneable pixel planes. History retains references to
 * the changed blocks only. A byte plane contains indices, coverage or bindings;
 * a four-channel plane contains straight RGBA bytes, also used by ImageData.
 */
export type Channels = 1 | 4;
export interface Plane {
  readonly width: number;
  readonly height: number;
  readonly channels: Channels;
  readonly blocks: readonly Uint8Array[];
}
export interface Point { x: number; y: number }
export interface Rect extends Point { width: number; height: number }

export const BLOCK = 32;
// HD and sprite strips can be very wide (the sample has a 24,960 px panorama).
// The pixel and document limits below bound storage independently of aspect ratio.
export const MAX_SIDE = 32767;
export const MAX_PIXELS = 4096 * 4096;
export const MAX_DOCUMENT_BYTES = 256 * 1024 * 1024;

export function assertDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width < 1 || height < 1 || width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new RangeError('pixelImage.dimensions');
  }
}

export function bounds({ width, height }: Pick<Plane, 'width' | 'height'>): Rect {
  return { x: 0, y: 0, width, height };
}

export function intersect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x),
    height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) };
}

export function contains(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && y >= rect.y && x < rect.x + rect.width && y < rect.y + rect.height;
}

export function union(a: Rect | undefined, b: Rect): Rect {
  if (!a) return b;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

export function storageBytes(width: number, height: number, channels: Channels): number {
  return Math.ceil(width / BLOCK) * Math.ceil(height / BLOCK) * BLOCK * BLOCK * channels;
}

// Packed logical colors are 0xAARRGGBB. Palettes are 0xRRGGBB.
export const withAlpha = (rgb: number, alpha = 255) => ((alpha << 24) | (rgb & 0xffffff)) >>> 0;
export const rgbAt = (bytes: Uint8Array, at: number) => bytes[at] << 16 | bytes[at + 1] << 8 | bytes[at + 2];
export const rgbaAt = (bytes: Uint8Array, at: number) => withAlpha(rgbAt(bytes, at), bytes[at + 3]);
export function putRgba(bytes: Uint8Array, at: number, color: number): void {
  bytes[at] = color >>> 16;
  bytes[at + 1] = color >>> 8;
  bytes[at + 2] = color;
  bytes[at + 3] = color >>> 24;
}

export function plane(width: number, height: number, channels: Channels = 1, fill = 0): Plane {
  assertDimensions(width, height);
  const block = new Uint8Array(BLOCK * BLOCK * channels);
  if (fill && channels === 1) block.fill(fill);
  if (fill && channels === 4) for (let i = 0; i < block.length; i += 4) putRgba(block, i, fill);
  // Untouched blocks can share a single backing store until first write.
  return { width, height, channels, blocks: Array(Math.ceil(width / BLOCK) * Math.ceil(height / BLOCK)).fill(block) };
}

export function fromBytes(width: number, height: number, channels: Channels, bytes: Uint8Array): Plane {
  assertDimensions(width, height);
  if (bytes.length !== width * height * channels) throw new RangeError('pixelImage.invalidPlane');
  const blocks: Uint8Array[] = [];
  for (let y = 0; y < height; y += BLOCK) {
    for (let x = 0; x < width; x += BLOCK) {
      const block = new Uint8Array(BLOCK * BLOCK * channels);
      const rowBytes = Math.min(BLOCK, width - x) * channels;
      for (let r = 0; r < BLOCK && y + r < height; r++) {
        const start = ((y + r) * width + x) * channels;
        block.set(bytes.subarray(start, start + rowBytes), r * BLOCK * channels);
      }
      blocks.push(block);
    }
  }
  return { width, height, channels, blocks };
}

export function toBytes(source: Plane): Uint8Array {
  const { width, height, channels, blocks } = source;
  const result = new Uint8Array(width * height * channels);
  let index = 0;
  for (let y = 0; y < height; y += BLOCK) {
    for (let x = 0; x < width; x += BLOCK) {
      const block = blocks[index++], rowBytes = Math.min(BLOCK, width - x) * channels;
      for (let r = 0; r < BLOCK && y + r < height; r++) {
        const start = r * BLOCK * channels;
        result.set(block.subarray(start, start + rowBytes), ((y + r) * width + x) * channels);
      }
    }
  }
  return result;
}

function blockIndex(width: number, x: number, y: number) {
  return (y >>> 5) * ((width + 31) >>> 5) + (x >>> 5);
}
function pixelOffset(x: number, y: number) {
  return (y & 31) * BLOCK + (x & 31);
}

export function readPixel(source: Plane, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= source.width || y >= source.height) return 0;
  const data = source.blocks[blockIndex(source.width, x, y)], at = pixelOffset(x, y);
  return source.channels === 1 ? data[at] : rgbaAt(data, at * 4);
}

/** A writer lives for just one gesture or command. finish() seals it. */
export class PlaneWriter {
  private blocks?: Uint8Array[];
  private sealed = false;
  private x0: number;
  private y0: number;
  private x1 = -1;
  private y1 = -1;

  constructor(readonly source: Plane, private readonly updates?: Map<number, Rect>) {
    this.x0 = source.width;
    this.y0 = source.height;
  }

  get changed(): boolean { return !!this.blocks; }
  get dirty(): Rect | undefined {
    return this.blocks ? { x: this.x0, y: this.y0, width: this.x1 - this.x0 + 1, height: this.y1 - this.y0 + 1 } : undefined;
  }

  /** For live previews only. Never put this transient plane in history. */
  get preview(): Plane { return this.blocks ? { ...this.source, blocks: this.blocks } : this.source; }

  get(x: number, y: number): number {
    const { width, height, channels } = this.source;
    if (x < 0 || y < 0 || x >= width || y >= height) return 0;
    const data = (this.blocks ?? this.source.blocks)[blockIndex(width, x, y)], at = pixelOffset(x, y);
    return channels === 1 ? data[at] : rgbaAt(data, at * 4);
  }

  set(x: number, y: number, color: number): boolean {
    if (this.sealed) throw new Error('pixelImage.closedGesture');
    const { width, height, channels, blocks } = this.source;
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const id = blockIndex(width, x, y), at = pixelOffset(x, y);
    const prev = (this.blocks ?? blocks)[id];
    if ((channels === 1 ? prev[at] : rgbaAt(prev, at * 4)) === color) return false;
    this.blocks ??= blocks.slice();
    if (prev === blocks[id]) this.blocks[id] = prev.slice();
    if (channels === 1) this.blocks[id][at] = color;
    else putRgba(this.blocks[id], at * 4, color);
    if (this.updates) {
      // Keep small disjoint changes (e.g. symmetry or a wrap) separate. The
      // caller consumes these bounds independently of the whole gesture.
      const area = this.updates.get(id);
      if (!area) this.updates.set(id, { x, y, width: 1, height: 1 });
      else {
        if (x < area.x) { area.width += area.x - x; area.x = x; }
        else if (x >= area.x + area.width) area.width = x - area.x + 1;
        if (y < area.y) { area.height += area.y - y; area.y = y; }
        else if (y >= area.y + area.height) area.height = y - area.y + 1;
      }
    }
    if (x < this.x0) this.x0 = x;
    if (x > this.x1) this.x1 = x;
    if (y < this.y0) this.y0 = y;
    if (y > this.y1) this.y1 = y;
    return true;
  }

  finish(): Plane {
    this.sealed = true;
    if (!this.blocks) return this.source;
    // A gesture may, for example, restore a previous corner in Pixel Perfect.
    let changed = false;
    for (let i = 0; i < this.blocks.length; i++) {
      const old = this.source.blocks[i], next = this.blocks[i];
      if (old === next) continue;
      if (old.every((v, k) => v === next[k])) this.blocks[i] = old;
      else changed = true;
    }
    return changed ? this.preview : this.source;
  }
}
