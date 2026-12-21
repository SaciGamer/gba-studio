import { type ImagePaletteLimit } from '../imagePaletteTreatment';
import { mapLayers, type PixelDocument, type PixelMode, type Raster, walkLayers, checkDocumentSize } from './model';
import { fromBytes, plane, PlaneWriter, putRgba, readPixel, rgbAt, toBytes, withAlpha, type Plane } from './surface';
import { treatedRgba } from './treatment';

export const hexColor = (rgb: number) => '#' + (rgb & 0xffffff).toString(16).padStart(6, '0');
export function parseColor(value: string): number {
  if (!/^#?[0-9a-f]{6}$/i.test(value)) throw new Error('pixelImage.invalidColor');
  return parseInt(value.replace('#', ''), 16);
}
export const capacity = (mode: PixelMode) => mode === 'indexed16' ? 16 : 256;
export function nativeColor(rgb: number) {
  const channel = (c: number) => Math.round(Math.round((c & 255) * 31 / 255) * 255 / 31);
  return channel(rgb >> 16) << 16 | channel(rgb >> 8) << 8 | channel(rgb);
}

/** Never match an opaque pixel to palette zero, even if its RGB is identical. */
export function nearestIndex(palette: readonly number[], rgb: number): number {
  let best = 0, distance = Infinity;
  const r = rgb >> 16 & 255, g = rgb >> 8 & 255, b = rgb & 255;
  for (let i = 1; i < palette.length; i++) {
    const c = palette[i];
    const d = (r - (c >> 16 & 255)) ** 2 + (g - (c >> 8 & 255)) ** 2 + (b - (c & 255)) ** 2;
    if (!d) return i;
    if (d < distance) { best = i; distance = d; }
  }
  if (!best) throw new Error('pixelImage.emptyPalette');
  return best;
}

export const indexedColor = (palette: readonly number[], index: number) => withAlpha(palette[index] ?? 0, index ? 255 : 0);

export function toRgba(raster: Raster): Uint8Array {
  const bytes = toBytes(raster.pixels);
  if (raster.pixels.channels === 4) return bytes;
  const result = new Uint8Array(bytes.length * 4);
  for (let i = 0; i < bytes.length; i++) putRgba(result, i * 4, indexedColor(raster.palette, bytes[i]));
  return result;
}

export function indexRgba(bytes: Uint8Array, palette: number[], growTo = 0, bindings?: Uint8Array): Uint8Array {
  const indices = new Uint8Array(bytes.length / 4);
  const matches = new Map<number, number>();
  for (let i = 1; i < palette.length; i++) if (!matches.has(palette[i])) matches.set(palette[i], i);
  for (let i = 0; i < indices.length; i++) {
    if (bytes[i * 4 + 3] < 128) continue;
    const color = rgbAt(bytes, i * 4), preferred = bindings?.[i] ?? 0;
    if (preferred && palette[preferred] === color) {
      indices[i] = preferred;
      continue;
    }
    let index = matches.get(color);
    if (index === undefined) {
      index = palette.length < growTo ? palette.push(color) - 1 : nearestIndex(palette, color);
      // Limit temporary lookup storage for very large truecolor backgrounds.
      if (matches.size < 65536) matches.set(color, index);
    }
    indices[i] = index;
  }
  return indices;
}

/** Preserve exact colors if they fit. Otherwise reuse the build's RGB555 median cut. */
export function extractPalette(rgba: Uint8Array, limit: ImagePaletteLimit = 256, transparent = 0xff00ff): number[] {
  const max = limit || 256;
  const found = new Set<number>();
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    found.add(rgbAt(rgba, i));
    if (found.size >= max) break;
  }
  if (found.size >= max) {
    const reduced = treatedRgba(rgba, rgba.length / 4, 1, { limit, equalize: false });
    found.clear();
    for (let i = 0; i < reduced.length; i += 4) if (reduced[i + 3]) found.add(rgbAt(reduced, i));
  }
  return [transparent, ...(found.size ? found : [0])];
}

export type ColorMapping = 'indices' | 'match' | 'insert';

/** Map a raster into another document's mode. Only the supplied palette copy may grow. */
export function adaptRaster(input: Raster, mode: PixelMode, palette: number[], method: ColorMapping): Pick<Raster, 'pixels' | 'bindings'> {
  const { width, height, pixels } = input;
  if (mode === 'rgba') {
    if (input.mode === 'rgba') return { pixels, bindings: method === 'indices' ? input.bindings : undefined };
    return { pixels: fromBytes(width, height, 4, toRgba(input)), bindings: method === 'indices' ? pixels : undefined };
  }
  if (input.mode !== 'rgba' && method === 'indices') {
    const indices = toBytes(pixels);
    if (indices.some(index => index >= palette.length)) throw new Error('pixelImage.paletteTooSmall');
    return { pixels };
  }
  const bindings = method === 'indices' && input.bindings ? toBytes(input.bindings)
    : input.mode !== 'rgba' ? toBytes(input.pixels) : undefined;
  const indices = indexRgba(toRgba(input), palette, method === 'insert' ? capacity(mode) : 0, bindings);
  return { pixels: fromBytes(width, height, 1, indices) };
}

export function switchMode(doc: PixelDocument, mode: PixelMode, palette?: number[]): PixelDocument {
  if (mode === doc.mode && !palette) return doc;
  const target = (palette ?? doc.palette).slice(0, capacity(mode));
  const preserve = !palette && doc.palette.length <= capacity(mode);
  const layers = mapLayers(doc.layers, layer => {
    if (layer.kind === 'group') return layer;
    const { pixels, bindings } = adaptRaster({
      width: layer.pixels.width, height: layer.pixels.height, mode: doc.mode,
      palette: doc.palette, pixels: layer.pixels, bindings: layer.bindings,
    }, mode, target, preserve ? 'indices' : 'match');
    return { ...layer, pixels, bindings };
  });
  const outputProfile = mode === 'rgba' || doc.outputProfile === 'direct' || doc.outputProfile === 'cover' ? doc.outputProfile : mode;
  const result = { ...doc, mode, palette: target, layers, outputProfile,
    paletteLinks: palette ? [] : doc.paletteLinks.filter(link => link.start + 16 <= target.length) };
  checkDocumentSize(result);
  return result;
}

export function colorUsage(doc: PixelDocument): Uint32Array {
  const counts = new Uint32Array(256);
  for (const layer of walkLayers(doc.layers)) {
    if (layer.kind === 'group') continue;
    const indices = doc.mode === 'rgba' ? layer.bindings : layer.pixels;
    if (indices) for (const index of toBytes(indices)) counts[index]++;
  }
  return counts;
}

export function isLinked(doc: PixelDocument, index: number): boolean {
  return doc.paletteLinks.some(link => index >= link.start && index < link.start + 16);
}

/** Recolor all bound pixels, including those in hidden layers and behind masks. */
export function applyPalette(doc: PixelDocument, colors: number[], remap?: number[]): PixelDocument {
  const palette = colors.slice();
  if (!palette.length || palette.length > capacity(doc.mode) || palette.some(c => !Number.isInteger(c) || c < 0 || c > 0xffffff))
    throw new Error('pixelImage.invalidPalette');
  const layers = mapLayers(doc.layers, layer => {
    if (layer.kind === 'group') return layer;
    const source = doc.mode === 'rgba' ? layer.bindings : layer.pixels;
    if (!source) return layer;
    const indices = new PlaneWriter(source);
    const rgba = doc.mode === 'rgba' ? new PlaneWriter(layer.pixels) : undefined;
    if (!rgba && !remap && colors.length >= doc.palette.length) return layer;
    for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) {
      const before = readPixel(source, x, y);
      if (before === 0) continue;
      const after = remap?.[before] ?? before;
      if (after <= 0 || after >= palette.length) throw new Error('pixelImage.paletteTooSmall');
      if (after !== before) indices.set(x, y, after);
      if (rgba && palette[after] !== doc.palette[before]) rgba.set(x, y, withAlpha(palette[after], rgba.get(x, y) >>> 24));
    }
    if (!indices.changed && !rgba?.changed) return layer;
    return rgba ? { ...layer, pixels: rgba.finish(), bindings: indices.finish() } : { ...layer, pixels: indices.finish() };
  });
  return layers === doc.layers && palette.length === doc.palette.length && palette.every((v, i) => v === doc.palette[i])
    ? doc : { ...doc, palette, layers };
}

export function moveColor(doc: PixelDocument, from: number, to: number, remap: boolean): PixelDocument {
  if (from === to) return doc;
  const order = doc.palette.map((_, i) => i);
  if (from < 1 || to < 1 || from >= order.length || to >= order.length) throw new Error('pixelImage.reservedColor');
  for (let i = Math.min(from, to); i <= Math.max(from, to); i++)
    if (isLinked(doc, i)) throw new Error('pixelImage.linkedColor');
  order.splice(to, 0, order.splice(from, 1)[0]);
  const map = order.map((_, i) => order.indexOf(i));
  return applyPalette(doc, order.map(i => doc.palette[i]), remap ? map : undefined);
}

export function gradient(doc: PixelDocument, from: number, to: number): PixelDocument {
  if (from > to) return gradient(doc, to, from);
  if (from <= 0 || to >= doc.palette.length) throw new Error('pixelImage.reservedColor');
  const colors = doc.palette.slice();
  for (let i = from + 1; i < to; i++) {
    if (isLinked(doc, i)) throw new Error('pixelImage.linkedColor');
    let color = 0;
    for (const shift of [0, 8, 16]) {
      const a = (colors[from] >> shift) & 255, b = (colors[to] >> shift) & 255;
      color |= Math.round(a + (b - a) * (i - from) / (to - from)) << shift;
    }
    colors[i] = color;
  }
  return applyPalette(doc, colors);
}

export function removeUnused(doc: PixelDocument, reserved: readonly number[] = []): PixelDocument {
  const counts = colorUsage(doc);
  const locked = new Set([0, ...reserved]);
  for (const link of doc.paletteLinks) for (let i = 0; i < 16; i++) locked.add(i + link.start);
  const map = doc.palette.map((_, i) => i), palette = doc.palette.slice();
  let dest = 1, last = 1;
  for (let i = 1; i < palette.length; i++) {
    if (locked.has(i)) { last = Math.max(last, i); continue; }
    if (!counts[i]) continue;
    while (locked.has(dest)) dest++;
    map[i] = dest;
    palette[dest] = doc.palette[i];
    last = Math.max(last, dest++);
  }
  return applyPalette(doc, palette.slice(0, last + 1), map);
}

export function setPaletteBlock(doc: PixelDocument, start: number, colors: number[], paletteId?: string): PixelDocument {
  if (start < 0 || start % 16 || start + 16 > capacity(doc.mode) || colors.length !== 16)
    throw new Error('pixelImage.invalidPalette');
  const palette = doc.palette.slice();
  while (palette.length < start + 16) palette.push(0);
  palette.splice(start, 16, ...colors);
  const paletteLinks = doc.paletteLinks.filter(link => link.start !== start);
  if (paletteId) paletteLinks.push({ paletteId, start });
  return { ...applyPalette(doc, palette), paletteLinks };
}

export interface ProjectPalette { id: string; colors: string[]; name?: string }
export function resolvePaletteLinks(doc: PixelDocument, library: readonly ProjectPalette[]): PixelDocument {
  if (!doc.paletteLinks.length) return doc;
  const colors = doc.palette.slice();
  for (const link of doc.paletteLinks) {
    const linked = library.find(item => item.id === link.paletteId);
    if (linked?.colors.length === 16) colors.splice(link.start, 16, ...linked.colors.map(parseColor));
  }
  return colors.every((color, index) => color === doc.palette[index]) ? doc : applyPalette(doc, colors);
}
