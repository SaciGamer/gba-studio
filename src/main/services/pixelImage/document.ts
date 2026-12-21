import { deflateSync, inflateSync } from 'node:zlib';
import { validate as isUuid } from 'uuid';
import {
  BLENDS, FONT_PROFILES, IMAGE_FORMAT, IMAGE_VERSION, MAX_DEPTH, MAX_LAYERS, MODES, PROFILES,
  type Grid, type GlyphSource, type Layer, type LayerLink, type LayerText, type PixelDocument,
} from '../../../shared/pixelImage/model';
import { capacity } from '../../../shared/pixelImage/palette';
import {
  assertDimensions, BLOCK, fromBytes, MAX_DOCUMENT_BYTES, MAX_SIDE, storageBytes, toBytes,
  type Channels, type Plane,
} from '../../../shared/pixelImage/surface';

export const MAX_DOCUMENT_FILE = 192 * 1024 * 1024;
const PLANE_ENCODING = 'zlib-base64';

function fail(reason = 'invalidDocument'): never { throw new Error('pixelImage.' + reason); }
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail();
  return value as Record<string, unknown>;
}
function number(value: unknown, min: number, max: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max ? value : fail();
}
function string(value: unknown, length: number): string {
  return typeof value === 'string' && value.length <= length && !value.includes('\0') ? value : fail();
}
function bool(value: unknown): boolean { return typeof value === 'boolean' ? value : fail(); }
function choice<T extends string>(value: unknown, values: readonly T[]): T {
  return typeof value === 'string' && values.includes(value as T) ? value as T : fail();
}
function uuid(value: unknown): string {
  return typeof value === 'string' && isUuid(value) ? value : fail('invalidId');
}
function list(value: unknown, max: number): unknown[] {
  return Array.isArray(value) && value.length <= max ? value : fail();
}
function grid(value: unknown): Grid {
  const item = record(value);
  return { x: number(item.x, -MAX_SIDE, MAX_SIDE), y: number(item.y, -MAX_SIDE, MAX_SIDE),
    width: number(item.width, 1, MAX_SIDE), height: number(item.height, 1, MAX_SIDE) };
}

function readLink(value: unknown): LayerLink {
  const { name, assetId, path, fingerprint, mapping } = record(value);
  if (!!assetId === !!path) return fail('invalidLink');
  return { name: string(name, 512), fingerprint: string(fingerprint, 256),
    ...(mapping ? { mapping: choice(mapping, ['indices', 'match', 'insert'] as const) } : {}),
    ...(assetId ? { assetId: uuid(assetId) } : { path: string(path, 32767) }) };
}

function readText(value: unknown): LayerText {
  const text = record(value), f = record(text.font);
  let font: GlyphSource;
  if (f.kind === 'project') {
    font = { kind: 'project', profile: choice(f.profile, FONT_PROFILES),
      ...(f.assetId ? { assetId: uuid(f.assetId) } : {}) };
  } else if (f.kind === 'system') {
    font = { kind: 'system', family: string(f.family, 256), style: choice(f.style, ['normal','italic','bold','bold italic']) };
  } else return fail();
  return { font, value: string(text.value, 65536), align: choice(text.align, ['left', 'right', 'center']),
    color: number(text.color, 0, 0xffffffff), smooth: bool(text.smooth), size: number(text.size, 1, 1024),
    ...(text.signature ? { signature: string(text.signature, 256) } : {}) };
}

/**
 * One schema for disk and incoming IPC. Reconstruct only documented fields.
 * Check the accumulated *padded* allocation before touching compressed data.
 */
function readDocument(input: unknown, encoded: boolean, expectedId?: string): PixelDocument {
  const data = record(input);
  if (data.format !== IMAGE_FORMAT) return fail();
  if (data.version !== IMAGE_VERSION) return fail('unsupportedVersion');
  const assetId = uuid(data.assetId);
  if (expectedId && assetId !== expectedId) return fail('invalidId');
  const width = number(data.width, 1, MAX_SIDE), height = number(data.height, 1, MAX_SIDE);
  assertDimensions(width, height);
  const mode = choice(data.mode, MODES), outputProfile = choice(data.outputProfile, PROFILES);
  const palette = list(data.palette, capacity(mode)).map(v => number(v, 0, 0xffffff));
  if (!palette.length || data.transparentIndex !== 0) return fail('invalidPalette');
  const occupied = new Set<number>();
  const paletteLinks = list(data.paletteLinks, 16).map(entry => {
    const item = record(entry), start = number(item.start, 0, palette.length - 16);
    if (start % 16 || occupied.has(start) || !item.paletteId) return fail('invalidPalette');
    occupied.add(start);
    return { start, paletteId: string(item.paletteId, 256) };
  });
  const ids = new Set<string>([assetId]);
  let allocated = 0, paints = 0;

  function decodePlane(value: unknown, channels: Channels, indices = false): Plane {
    const item = record(value);
    const w = number(item.width, 1, MAX_SIDE), h = number(item.height, 1, MAX_SIDE);
    assertDimensions(w, h);
    if (item.channels !== channels) return fail('invalidPlane');
    const allocation = storageBytes(w, h, channels);
    allocated += allocation;
    if (allocated > MAX_DOCUMENT_BYTES) return fail('memoryLimit');
    if (!encoded) {
      const count = allocation / (BLOCK * BLOCK * channels);
      const blocks = list(item.blocks, count);
      if (blocks.length !== count) return fail('invalidPlane');
      for (const block of blocks) {
        if (!(block instanceof Uint8Array) || block.length !== BLOCK * BLOCK * channels) return fail('invalidPlane');
        if (indices && palette.length < 256 && block.some(i => i >= palette.length)) return fail('invalidPalette');
      }
      return { width: w, height: h, channels, blocks: blocks as Uint8Array[] };
    }
    const bytes = w * h * channels;
    if (item.encoding !== PLANE_ENCODING || typeof item.data !== 'string' ||
        item.data.length > Math.ceil((bytes * 1.01 + 128) / 3) * 4 || item.data.length % 4) return fail('invalidPlane');
    const compressed = Buffer.from(item.data, 'base64');
    if (compressed.toString('base64') !== item.data) return fail('invalidPlane');
    let pixels: Buffer;
    try { pixels = inflateSync(compressed, { maxOutputLength: bytes }); }
    catch { return fail('invalidPlane'); }
    if (pixels.length !== bytes || indices && palette.length < 256 && pixels.some(i => i >= palette.length)) return fail('invalidPlane');
    return fromBytes(w, h, channels, pixels);
  }

  function readLayers(value: unknown, depth: number): Layer[] {
    if (depth > MAX_DEPTH) return fail('depth');
    return list(value, MAX_LAYERS).map((entry): Layer => {
      const layer = record(entry);
      const id = uuid(layer.id);
      if (ids.has(id)) return fail('invalidId');
      if (ids.size > MAX_LAYERS) return fail('layersLimit');
      ids.add(id);
      const base = {
        id, name: string(layer.name, 512), visible: bool(layer.visible), locked: bool(layer.locked),
        x: number(layer.x, -MAX_SIDE * 2, MAX_SIDE * 2), y: number(layer.y, -MAX_SIDE * 2, MAX_SIDE * 2),
        opacity: number(layer.opacity, 0, 255), blend: choice(layer.blend, BLENDS),
        ...(layer.mask ? { mask: decodePlane(layer.mask, 1), maskDisabled: bool(layer.maskDisabled ?? false) } : {}),
      };
      if (layer.kind === 'group') return { ...base, kind: 'group', children: readLayers(layer.children, depth + 1) };
      if (layer.kind !== 'pixels' || layer.text && layer.link) return fail();
      const pixels = decodePlane(layer.pixels, mode === 'rgba' ? 4 : 1, mode !== 'rgba');
      const bindings = layer.bindings && mode === 'rgba' ? decodePlane(layer.bindings, 1, true) : undefined;
      if (bindings && (bindings.width !== pixels.width || bindings.height !== pixels.height)) return fail('invalidPlane');
      const link = layer.link ? readLink(layer.link) : undefined;
      if (link?.assetId === assetId) return fail('linkCycle');
      paints++;
      return { ...base, kind: 'pixels', pixels, ...(bindings ? { bindings } : {}),
        ...(layer.alphaLocked ? { alphaLocked: bool(layer.alphaLocked) } : {}),
        ...(link ? { link } : {}), ...(layer.text ? { text: readText(layer.text) } : {}) };
    });
  }
  const layers = readLayers(data.layers, 1);
  if (!paints) return fail('lastLayer');
  return { format: IMAGE_FORMAT, version: IMAGE_VERSION, assetId, width, height, mode, outputProfile,
    palette, transparentIndex: 0, paletteLinks, layers, backdrop: number(data.backdrop, 0, 0xffffff),
    ...(data.grid ? { grid: grid(data.grid) } : {}),
    ...(data.fontProfile ? { fontProfile: choice(data.fontProfile, FONT_PROFILES) } : {}) };
}

export function validateDocument(input: unknown, expectedId?: string): PixelDocument {
  return readDocument(input, false, expectedId);
}

export function encodeDocument(doc: PixelDocument): Buffer {
  const checked = validateDocument(doc);
  let total = 0;
  const encodePlane = (p: Plane) => {
    const data = deflateSync(toBytes(p)).toString('base64');
    total += data.length;
    if (total > MAX_DOCUMENT_FILE) return fail('memoryLimit');
    return { width: p.width, height: p.height, channels: p.channels, encoding: PLANE_ENCODING, data };
  };
  const text = JSON.stringify(checked, (key, value) =>
    value && (key === 'pixels' || key === 'mask' || key === 'bindings') ? encodePlane(value) : value);
  if (Buffer.byteLength(text) > MAX_DOCUMENT_FILE) return fail('memoryLimit');
  return Buffer.from(text);
}

export function decodeDocument(input: Buffer, expectedId?: string): PixelDocument {
  if (input.length > MAX_DOCUMENT_FILE) return fail('memoryLimit');
  let json: unknown;
  try { json = JSON.parse(input.toString('utf8')); }
  catch { return fail(); }
  return readDocument(json, true, expectedId);
}
