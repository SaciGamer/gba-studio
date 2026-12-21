import { toRgba } from '../../../../../../shared/pixelImage/palette';
import type { PixelClip } from '../../../../../../shared/pixelImage/selection';

const markerType = 'web application/x-gba-studio-pixels';

// Keep palette indices, bindings and masks in the session. Only the PNG and
// an identifier for this copy operation go to the system clipboard.
export async function writePixelClipboard(clip: PixelClip) {
  try {
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return;
    const id = crypto.randomUUID();
    const canvas = new OffscreenCanvas(clip.width, clip.height);
    const rgba = toRgba(clip);
    const pixels = new Uint8ClampedArray(rgba.buffer as ArrayBuffer, rgba.byteOffset, rgba.byteLength);
    canvas.getContext('2d')!.putImageData(new ImageData(pixels, clip.width, clip.height), 0, 0);
    await navigator.clipboard.write([new ClipboardItem({
      'image/png': canvas.convertToBlob(),
      [markerType]: new Blob([id], { type: 'application/x-gba-studio-pixels' }),
    })]);
    return id;
  } catch {
    // A restricted clipboard must still allow local copy/cut and paste.
    return undefined;
  }
}

export async function readPixelClipboard(local?: { clip: PixelClip; marker: Promise<string | undefined> }) {
  const marker = await local?.marker;
  if (local && !marker) return local.clip;
  let entries: ClipboardItem[];
  try {
    entries = await navigator.clipboard.read();
  } catch (error) {
    if (local) return local.clip;
    throw error;
  }
  for (const entry of entries) {
    if (local && entry.types.includes(markerType) && await (await entry.getType(markerType)).text() === marker)
      return local.clip;
    if (entry.types.includes('image/png')) return entry.getType('image/png');
  }
  throw new Error('pixelImage.noImage');
}
