import { type Blend, type Layer, type OutputOptions, type PixelDocument, type Raster, type PixelMode } from './model';
import { bounds, fromBytes, intersect, putRgba, readPixel, rgbaAt, rgbAt, withAlpha, type Rect } from './surface';
import { extractPalette, indexedColor, indexRgba, nativeColor, nearestIndex, toRgba } from './palette';
import { treatedRgba } from './treatment';

export interface Composite extends Rect {
  rgba: Uint8Array;
  /** A nonzero value records an exact, unmixed source index. */
  indices: Uint8Array;
}

function blendChannel(back: number, front: number, mode: Blend) {
  if (mode === 'multiply') return back * front / 255;
  if (mode === 'screen') return 255 - (255 - back) * (255 - front) / 255;
  if (mode === 'overlay') return back < 128 ? 2 * back * front / 255 : 255 - 2 * (255 - back) * (255 - front) / 255;
  return front;
}

/** Straight-alpha source-over. Coverage is applied after calculating the blend. */
export function over(back: number, front: number, mode: Blend = 'normal'): number {
  const fa = (front >>> 24) / 255, ba = (back >>> 24) / 255;
  if (!fa) return back;
  if (!ba || (fa === 1 && mode === 'normal')) return front;
  const alpha = fa + ba * (1 - fa);
  let result = Math.round(alpha * 255) << 24;
  for (let shift = 0; shift <= 16; shift += 8) {
    const b = (back >> shift) & 255, f = (front >> shift) & 255;
    const value = (fa * ((1 - ba) * f + ba * blendChannel(b, f, mode)) + ba * (1 - fa) * b) / alpha;
    result |= Math.round(value) << shift;
  }
  return result >>> 0;
}

function compositeRegion(doc: PixelDocument, rect: Rect, layers: readonly Layer[], ox: number, oy: number): Composite {
  const { width, height } = rect;
  const rgba = new Uint8Array(width * height * 4), indices = new Uint8Array(width * height);
  for (const layer of layers) {
    if (!layer.visible || !layer.opacity) continue;
    const left = layer.x + ox, top = layer.y + oy;
    const mask = layer.maskDisabled ? undefined : layer.mask;
    const group = layer.kind === 'group' ? compositeRegion(doc, rect, layer.children, left, top) : undefined;
    const area = layer.kind === 'group' ? rect :
      intersect(rect, { x: left, y: top, width: layer.pixels.width, height: layer.pixels.height });
    const src = layer.kind === 'pixels' ? layer.pixels : undefined;
    const bindings = layer.kind === 'pixels' ? layer.bindings : undefined;
    for (let y = area.y; y < area.y + area.height; y++) {
      let i = (y - rect.y) * width + area.x - rect.x;
      for (let x = area.x; x < area.x + area.width; x++, i++) {
        const sx = x - left, sy = y - top;
        let raw: number, index: number;
        if (src) {
          raw = readPixel(src, sx, sy);
          if (src.channels === 1) {
            if (raw === 0) continue;
            index = raw;
            raw = indexedColor(doc.palette, index);
          } else {
            index = bindings ? readPixel(bindings, sx, sy) : 0;
          }
        } else {
          raw = rgbaAt(group!.rgba, i * 4);
          index = group!.indices[i];
        }
        const opacity = mask ? layer.opacity * readPixel(mask, sx, sy) / 255 : layer.opacity;
        const alpha = opacity === 255 ? raw >>> 24 : Math.round((raw >>> 24) * opacity / 255);
        if (!alpha) continue;
        const p = i * 4;
        if (alpha === 255 && (layer.blend === 'normal' || !rgba[p + 3])) {
          putRgba(rgba, p, raw);
          indices[i] = index;
        } else {
          putRgba(rgba, p, over(rgbaAt(rgba, p), withAlpha(raw, alpha), layer.blend));
          indices[i] = 0;
        }
      }
    }
  }
  return { ...rect, rgba, indices };
}

/** Groups are isolated. Limit scratch space on large sheets by processing horizontal bands. */
export function compose(doc: PixelDocument, region: Rect = bounds(doc)): Composite {
  const rect = intersect(bounds(doc), region);
  const bandHeight = Math.max(1, Math.floor(262144 / Math.max(1, rect.width)));
  if (rect.height <= bandHeight) return compositeRegion(doc, rect, doc.layers, 0, 0);
  const rgba = new Uint8Array(rect.width * rect.height * 4);
  const indices = new Uint8Array(rect.width * rect.height);
  for (let row = 0; row < rect.height; row += bandHeight) {
    const part = compositeRegion(doc, { ...rect, y: rect.y + row, height: Math.min(bandHeight, rect.height - row) }, doc.layers, 0, 0);
    rgba.set(part.rgba, row * rect.width * 4);
    indices.set(part.indices, row * rect.width);
  }
  return { ...rect, rgba, indices };
}

/** Convert a composited region back to the working mode, preserving exact surviving indices. */
export function rasterInMode(doc: PixelDocument, part: Composite): Raster {
  const { width, height, rgba, indices } = part;
  const base = { width, height, mode: doc.mode, palette: doc.palette };
  if (doc.mode === 'rgba') {
    return { ...base, pixels: fromBytes(width, height, 4, rgba),
      bindings: indices.some(Boolean) ? fromBytes(width, height, 1, indices) : undefined };
  }
  return { ...base, pixels: fromBytes(width, height, 1, indexRgba(rgba, doc.palette, 0, indices)) };
}

/** Resolve semi-transparent RGBA colors onto a user-selected opaque backdrop. */
export function opaqueColor(color: number, backdrop: number): number {
  return over(withAlpha(backdrop), color);
}

function indexedResult(width: number, height: number, mode: PixelMode, palette: number[], indices: Uint8Array): Raster {
  return { width, height, mode, palette, pixels: fromBytes(width, height, 1, indices) };
}

/**
 * The only composition-to-output conversion. It is used for the inspector, the
 * transient build material and confirmed permanent conversions. GBA simulation
 * and consumer-specific palette substitutions are a separate display step.
 */
export function flatten(doc: PixelDocument, options: OutputOptions = {}, part = compose(doc)): Raster {
  const { width, height, rgba, indices } = part, { treatment, preserveColor } = options;
  if (preserveColor) return rasterInMode(doc, part);
  const doTreatment = !!(treatment?.equalize || treatment?.limit);
  if (!doTreatment && (doc.outputProfile === 'direct' || doc.outputProfile === 'cover')) {
    if (doc.outputProfile === 'cover' && doc.mode !== 'rgba')
      return rasterInMode(doc, part);
    const bytes = rgba.slice();
    if (doc.outputProfile === 'direct') {
      for (let i = 0; i < bytes.length; i += 4) {
        if (bytes[i + 3] !== 255) putRgba(bytes, i, opaqueColor(rgbaAt(bytes, i), doc.backdrop));
      }
    }
    return { width, height, mode: 'rgba', pixels: fromBytes(width, height, 4, bytes), palette: [] };
  }
  const limit = treatment?.limit || (doc.outputProfile === 'indexed16' ? 16 : 256);
  const mode = limit <= 16 ? 'indexed16' : 'indexed256';
  if (doTreatment && treatment) {
    const reduced = treatedRgba(rgba, width, height, { ...treatment, limit });
    // Same order as encodeSpriteBmp for the existing image treatment.
    const palette = [0xff00ff], mapped = indexRgba(reduced, palette, limit);
    while (palette.length < (palette.length <= 16 ? 16 : limit)) palette.push(0);
    return indexedResult(width, height, mode, palette, mapped);
  }
  if (doc.mode !== 'rgba' && doc.palette.length <= limit) return rasterInMode(doc, part);
  // Free mode automatically generates colors unless a palette is explicitly bound.
  const palette = doc.paletteLinks.length || indices.some(Boolean)
    ? doc.palette.slice(0, limit) : extractPalette(rgba, limit, doc.palette[0]);
  const result = indexRgba(rgba, palette, limit, indices);
  return indexedResult(width, height, mode, palette, result);
}

export function previewPixels(output: Raster, gba: boolean, slot?: readonly number[]): Uint8Array {
  if (!gba) return toRgba(output);
  if (output.mode !== 'rgba') {
    const palette = output.palette.map((color, i) => nativeColor(slot?.[i] ?? color));
    return toRgba({ ...output, palette });
  }
  const bytes = toRgba(output);
  for (let i = 0; i < bytes.length; i += 4) {
    putRgba(bytes, i, withAlpha(nativeColor(rgbAt(bytes, i)), bytes[i + 3]));
  }
  return bytes;
}

export function sampleColor(doc: PixelDocument, x: number, y: number): number {
  const result = compose(doc, { x, y, width: 1, height: 1 });
  if (!result.width || !result.height || !result.rgba[3]) return 0;
  if (doc.mode === 'rgba') return rgbaAt(result.rgba, 0);
  return result.indices[0] || nearestIndex(doc.palette, rgbAt(result.rgba, 0));
}
