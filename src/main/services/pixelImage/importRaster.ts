import { execFileSync } from 'node:child_process';
import { decodeRaster, MAX_RASTER_FILE } from './raster';

/** Lossy or animated input is only imported, never written back in-place. */
export function decodeImport(bytes: Buffer, magick?: string) {
  try { return decodeRaster(bytes); }
  catch (error) {
    const signature = bytes.toString('ascii', 0, 12);
    const format = signature.startsWith('GIF8') ? 'gif'
      : bytes[0] === 255 && bytes[1] === 216 ? 'jpeg'
      : signature.startsWith('RIFF') && signature.endsWith('WEBP') ? 'webp'
      : bytes.readUInt32BE(0) === 0x89504e47 ? 'png'
      : signature.startsWith('BM') ? 'bmp' : '';
    if (!magick || !format || bytes.length > MAX_RASTER_FILE
        || error instanceof Error && error.message === 'pixelImage.memoryLimit') throw error;
    const png = execFileSync(magick, [
      '-limit', 'memory', '256MiB', '-limit', 'map', '256MiB',
      '-limit', 'width', '32767', '-limit', 'height', '32767', '-limit', 'disk', '0',
      format + ':-[0]', '-colorspace', 'sRGB', '-depth', '8', '-strip', 'PNG32:-',
    ], { input: bytes, maxBuffer: MAX_RASTER_FILE, timeout: 20000, windowsHide: true });
    return { raster: decodeRaster(png).raster, converted: true };
  }
}
