import fs from 'node:fs';
import { treatedRgba } from '../../../shared/pixelImage/treatment';
import type { ImagePaletteTreatment } from '../../../shared/imagePaletteTreatment';
import { managedExecFile, type BuildCancellation } from '../../services/BuildCancellation';
import { encodeSpriteBmp, indexedTransparency } from './spriteCanvasPixels';

/** Shared by the editor preview and build. Index zero is reserved for transparency. */
export function treatImagePixels(rgba: Uint8Array, width: number, height: number, treatment: ImagePaletteTreatment): Buffer {
  return encodeSpriteBmp(treatedRgba(rgba, width, height, treatment), width, height, undefined, treatment.limit || 256);
}

export async function prepareTreatedImage(source: string, magick: string, treatment: ImagePaletteTreatment, cancellation?: BuildCancellation): Promise<Buffer> {
  const exec = managedExecFile(cancellation);
  const { stdout } = await exec(magick, [source + '[0]', '-format', '%w %h', 'info:'], { windowsHide: true });
  const [width, height] = stdout.trim().split(/\s+/).map(Number);
  if (!Number.isSafeInteger(width * height) || width <= 0 || height <= 0) throw new Error('Invalid image dimensions');
  const decoded = await exec(magick, [source + '[0]', '-alpha', 'on', '-depth', '8', 'RGBA:-'],
    { encoding: 'buffer', maxBuffer: width * height * 4 + 1024, windowsHide: true });
  const rgba = new Uint8Array(decoded.stdout);
  if (rgba.length !== width * height * 4) throw new Error('Invalid decoded image data');
  const transparent = indexedTransparency(fs.readFileSync(source));
  if (transparent?.length === width * height) {
    for (let i = 0; i < transparent.length; i++) if (transparent[i]) rgba[i * 4 + 3] = 0;
  }
  return treatImagePixels(rgba, width, height, treatment);
}
