import { deflateSync, inflateSync } from 'node:zlib';
import { type Raster } from '../../../shared/pixelImage/model';
import { assertDimensions, fromBytes, toBytes, type Plane } from '../../../shared/pixelImage/surface';
import { encodeIndexedBmp, indexedPalette, indexedPixelIndices } from '../../utils/builders/spriteCanvasPixels';

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const adam7 = [[0,0,8,8], [4,0,8,8], [0,4,4,8], [2,0,4,4], [0,2,2,4], [1,0,2,2], [0,1,1,2]];
export const MAX_RASTER_FILE = 128 * 1024 * 1024;
export interface RasterEncoding {
  format: 'png' | 'bmp';
  depth: number;
  /** Original PNG transparency table, independent from the GBA preview convention. */
  alpha?: number[];
}

export interface DecodedRaster {
  raster: Raster;
  encoding: RasterEncoding;
}

function invalid(): never { throw new Error('pixelImage.invalidRaster'); }
function unsupported(): never { throw new Error('pixelImage.unsupportedRaster'); }

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let value = n;
  for (let i = 0; i < 8; i++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const v of bytes) crc = crcTable[(crc ^ v) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(tag: string, payload: Buffer): Buffer {
  const data = Buffer.alloc(payload.length + 12);
  data.writeUInt32BE(payload.length);
  data.write(tag, 4, 4, 'ascii');
  payload.copy(data, 8);
  data.writeUInt32BE(crc32(data.subarray(4, data.length - 4)), data.length - 4);
  return data;
}

function indexed(data: Buffer, width: number, height: number, encoding: RasterEncoding): DecodedRaster {
  const palette = indexedPalette(data);
  if (!palette?.length || palette.length > 1 << encoding.depth ||
      (encoding.alpha && encoding.alpha.length > palette.length)) return invalid();
  const bytes = indexedPixelIndices(data);
  if (!bytes || bytes.length !== width * height || bytes.some(v => v >= palette.length)) return invalid();
  return { encoding, raster: {
    width, height, mode: palette.length <= 16 ? 'indexed16' : 'indexed256',
    palette, pixels: fromBytes(width, height, 1, bytes),
  } };
}

function direct(width: number, height: number, bytes: Uint8Array, encoding: RasterEncoding): DecodedRaster {
  return { encoding, raster: { width, height, mode: 'rgba', palette: [], pixels: fromBytes(width, height, 4, bytes) } };
}

function readBMP(data: Buffer): DecodedRaster {
  if (data.length < 54) return invalid();
  const header = data.readUInt32LE(14), offset = data.readUInt32LE(10);
  if (header < 40 || offset < header + 14 || offset >= data.length || data.readUInt16LE(26) !== 1) return unsupported();
  const width = data.readInt32LE(18), sh = data.readInt32LE(22), height = Math.abs(sh);
  assertDimensions(width, height);
  const depth = data.readUInt16LE(28), compression = data.readUInt32LE(30);
  const stride = Math.ceil(width * depth / 32) * 4;
  if (compression !== 0 && !(depth === 32 && compression === 3 && header >= 56 &&
    data.readUInt32LE(54) === 0xff0000 && data.readUInt32LE(58) === 0xff00 && data.readUInt32LE(62) === 0xff)) return unsupported();
  if (offset + height * stride > data.length) return invalid();
  if ([1, 4, 8].includes(depth)) {
    const count = data.readUInt32LE(46) || 1 << depth;
    if (header + 14 + count * 4 > offset) return invalid();
    return indexed(data, width, height, { format: 'bmp', depth });
  }
  if (depth !== 24 && depth !== 32) return unsupported();
  const rgba = new Uint8Array(width * height * 4);
  const alpha = depth === 32 && compression === 3 && data.readUInt32LE(66) === 0xff000000;
  for (let y = 0; y < height; y++) {
    const row = offset + stride * (sh < 0 ? y : height - 1 - y);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4, j = row + x * (depth / 8);
      rgba[i] = data[j + 2];
      rgba[i + 1] = data[j + 1];
      rgba[i + 2] = data[j];
      rgba[i + 3] = alpha ? data[j + 3] : 255;
    }
  }
  return direct(width, height, rgba, { format: 'bmp', depth });
}

function paeth(a: number, b: number, c: number) {
  const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function readPNG(data: Buffer): DecodedRaster {
  if (data.length < 45 || data.readUInt32BE(8) !== 13 || data.toString('ascii', 12, 16) !== 'IHDR') return invalid();
  const width = data.readUInt32BE(16), height = data.readUInt32BE(20), depth = data[24], type = data[25];
  assertDimensions(width, height);
  if (data[26] || data[27] || data[28] > 1) return unsupported();
  let alpha: Buffer | undefined, palette = false, done = false;
  const chunks: Buffer[] = [];
  for (let offset = 8; offset + 12 <= data.length;) {
    const size = data.readUInt32BE(offset), tag = data.toString('ascii', offset + 4, offset + 8);
    const end = offset + 8 + size;
    if (end + 4 > data.length || data.readUInt32BE(end) !== crc32(data.subarray(offset + 4, end))) return invalid();
    if (tag === 'acTL') throw new Error('pixelImage.animatedRaster');
    if (tag === 'IHDR' && offset !== 8) return invalid();
    if (tag === 'PLTE') {
      if (palette || !size || size % 3 || size > 768 || chunks.length) return invalid();
      palette = true;
    }
    if (tag === 'tRNS') alpha = data.subarray(offset + 8, end);
    if (tag === 'IDAT') chunks.push(data.subarray(offset + 8, end));
    if (tag === 'IEND') { done = true; break; }
    offset = end + 4;
  }
  if (!done || !chunks.length) return invalid();
  if (type === 3) {
    if (!palette || ![1, 2, 4, 8].includes(depth)) return invalid();
    return indexed(data, width, height, { format: 'png', depth, alpha: alpha ? Array.from(alpha) : undefined });
  }
  if (depth !== 8 || ![0, 2, 4, 6].includes(type)) return unsupported();
  const channels = type === 0 ? 1 : type === 2 ? 3 : type === 4 ? 2 : 4;
  if (alpha && alpha.length !== (type === 0 ? 2 : type === 2 ? 6 : 0)) return invalid();
  const packed = inflateSync(Buffer.concat(chunks), { maxOutputLength: (width * channels + 8) * height });
  const bytes = new Uint8Array(width * height * 4);
  let ptr = 0;
  for (const [sx, sy, dx, dy] of data[28] ? adam7 : [[0, 0, 1, 1]]) {
    if (sx >= width || sy >= height) continue;
    const len = Math.ceil((width - sx) / dx) * channels;
    let prev = new Uint8Array(len);
    for (let y = sy; y < height; y += dy) {
      const filter = packed[ptr++], row = new Uint8Array(len);
      if (filter > 4 || ptr + len > packed.length) return invalid();
      for (let i = 0; i < len; i++) {
        const a = i < channels ? 0 : row[i - channels], b = prev[i], c = i < channels ? 0 : prev[i - channels];
        const predictor = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >>> 1 : paeth(a, b, c);
        row[i] = packed[ptr++] + predictor;
      }
      for (let x = sx, j = 0; x < width; x += dx, j += channels) {
        const i = (y * width + x) * 4;
        bytes[i] = row[j];
        bytes[i + 1] = channels <= 2 ? row[j] : row[j + 1];
        bytes[i + 2] = channels <= 2 ? row[j] : row[j + 2];
        const clear = alpha && alpha.length && row[j] === alpha.readUInt16BE(0) &&
          (type === 0 || row[j + 1] === alpha.readUInt16BE(2) && row[j + 2] === alpha.readUInt16BE(4));
        bytes[i + 3] = channels % 2 === 0 ? row[j + channels - 1] : clear ? 0 : 255;
      }
      prev = row;
    }
  }
  if (ptr !== packed.length) return invalid();
  return direct(width, height, bytes, { format: 'png', depth });
}

/** Only accept formats with a lossless editing path. Conversion of other inputs is explicit. */
export function decodeRaster(data: Buffer): DecodedRaster {
  if (data.length > MAX_RASTER_FILE) throw new Error('pixelImage.memoryLimit');
  if (data.subarray(0, 8).equals(pngSignature)) return readPNG(data);
  if (data.toString('ascii', 0, 2) === 'BM') return readBMP(data);
  return unsupported();
}

export function encodePng(raster: Raster, original?: RasterEncoding): Buffer {
  const { width, height, pixels, palette } = raster;
  assertDimensions(width, height);
  const usePalette = pixels.channels === 1;
  if (usePalette && (!palette.length || palette.length > 256)) return invalid();
  const depth = usePalette && original?.format === 'png' && [1, 2, 4, 8].includes(original.depth) &&
    palette.length <= 1 << original.depth ? original.depth : 8;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = depth;
  header[9] = usePalette ? 3 : 6;
  const parts = [pngSignature, chunk('IHDR', header)];
  if (usePalette) {
    const colors = Buffer.alloc(palette.length * 3);
    palette.forEach((c, i) => colors.writeUIntBE(c, 3 * i, 3));
    parts.push(chunk('PLTE', colors));
    const alpha = original?.format === 'png' ? original.alpha : [0];
    if (alpha?.length) parts.push(chunk('tRNS', Buffer.from(alpha.slice(0, palette.length))));
  }
  const stride = 1 + Math.ceil(width * pixels.channels * depth / 8);
  const data = Buffer.alloc(height * stride), raw = toBytes(pixels);
  for (let y = 0; y < height; y++) {
    const at = y * stride + 1;
    if (usePalette) {
      for (let x = 0; x < width; x++) {
        const value = raw[y * width + x], bit = x * depth;
        if (value >= palette.length) return invalid();
        data[at + (bit >> 3)] |= value << (8 - depth - (bit & 7));
      }
    } else data.set(raw.subarray(y * width * 4, (y + 1) * width * 4), at);
  }
  parts.push(chunk('IDAT', deflateSync(data)), chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

function encodeColorBmp(pixels: Plane): Buffer {
  const { width, height } = pixels;
  const raw = toBytes(pixels);
  const alpha = raw.some((v, i) => (i & 3) === 3 && v !== 255);
  const size = alpha ? 4 : 3, header = alpha ? 108 : 40, offset = 14 + header;
  const stride = Math.ceil(width * size / 4) * 4;
  const data = Buffer.alloc(offset + stride * height);
  data.write('BM');
  data.writeUInt32LE(data.length, 2);
  data.writeUInt32LE(offset, 10);
  data.writeUInt32LE(header, 14);
  data.writeInt32LE(width, 18);
  data.writeInt32LE(height, 22);
  data.writeUInt16LE(1, 26);
  data.writeUInt16LE(size * 8, 28);
  data.writeUInt32LE(stride * height, 34);
  if (alpha) {
    data.writeUInt32LE(3, 30);
    for (const [k, mask] of [0xff0000, 0xff00, 0xff, 0xff000000].entries()) data.writeUInt32LE(mask, 54 + 4 * k);
    data.writeUInt32LE(0x73524742, 70);
  }
  for (let y = 0; y < height; y++) {
    const row = offset + (height - y - 1) * stride;
    for (let x = 0; x < width; x++) {
      const at = row + x * size, i = 4 * (y * width + x);
      data[at] = raw[i + 2];
      data[at + 1] = raw[i + 1];
      data[at + 2] = raw[i];
      if (alpha) data[at + 3] = raw[i + 3];
    }
  }
  return data;
}

export function encodeBmp(raster: Raster, original?: RasterEncoding): Buffer {
  const { width, height, pixels, palette } = raster;
  assertDimensions(width, height);
  if (pixels.channels === 4) return encodeColorBmp(pixels);
  const candidate = original?.format === 'bmp' ? original.depth : 8;
  const depth = (candidate === 1 || candidate === 4) && palette.length <= 1 << candidate ? candidate : 8;
  return encodeIndexedBmp(toBytes(pixels), width, height, palette, palette.length, depth);
}
