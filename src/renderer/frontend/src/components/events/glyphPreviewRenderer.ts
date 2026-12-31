import { fontCharacterWidth, fontGlyphIndex, PREVIEW_FONTS, type PreviewFontId } from '@/utils/fontMetrics';

export type GlyphPreviewRun = { text: string; x: number; y: number; width: number; align: 'left' | 'center' | 'right'; opacity?: number };
type PendingFrame = { canvas: HTMLCanvasElement; previewKey: string; requestId: number };

const worker = new Worker(new URL('./glyphPreview.worker.ts', import.meta.url), { type: 'module' });
let nextRequestId = 0;
const pending = new Map<number, PendingFrame>();
const registeredFonts = new Map<PreviewFontId, string>();
const imageLoads = new Map<string, Promise<HTMLImageElement>>();
const latestByPreview = new Map<string, number>();

worker.onmessage = (event: MessageEvent<{ type: 'frame'; id: number; bitmap: ImageBitmap }>) => {
  const { id, bitmap } = event.data;
  const frame = pending.get(id);
  pending.delete(id);
  if (!frame || latestByPreview.get(frame.previewKey) !== id || !frame.canvas.isConnected) {
    bitmap.close();
    return;
  }
  const context = frame.canvas.getContext('2d');
  if (context) {
    context.clearRect(0, 0, frame.canvas.width, frame.canvas.height);
    context.drawImage(bitmap, 0, 0);
  }
  bitmap.close();
};

function loadImage(source: string): Promise<HTMLImageElement> {
  let request = imageLoads.get(source);
  if (!request) {
    request = new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Unable to load preview font image'));
      image.src = source;
    });
    imageLoads.set(source, request);
    void request.then(() => imageLoads.delete(source), () => imageLoads.delete(source));
  }
  return request;
}

export async function renderGlyphPreview(canvas: HTMLCanvasElement, previewKey: string, font: PreviewFontId, source: string, width: number, height: number, runs: GlyphPreviewRun[]): Promise<() => void> {
  const requestId = ++nextRequestId;
  latestByPreview.set(previewKey, requestId);
  const metrics = PREVIEW_FONTS[font];
  // One bitmap per profile. The worker receives a replacement before the next render.
  const fontKey = font;
  try {
    if (registeredFonts.get(fontKey) !== source) {
      const image = await loadImage(source);
      const bitmap = await createImageBitmap(image);
      if (latestByPreview.get(previewKey) !== requestId || !canvas.isConnected) {
        bitmap.close();
        return () => undefined;
      }
      worker.postMessage({ type: 'font', key: fontKey, bitmap }, [bitmap]);
      registeredFonts.set(fontKey, source);
    }
    if (latestByPreview.get(previewKey) !== requestId || !canvas.isConnected) return () => undefined;
    const uniqueCharacters = new Set(runs.flatMap(run => Array.from(run.text)));
    const widths = Object.fromEntries([...uniqueCharacters].map(character => [character, fontCharacterWidth(font, character)]));
    const glyphs = Object.fromEntries([...uniqueCharacters].map(character => [character, fontGlyphIndex(character)]));
    pending.set(requestId, { canvas, previewKey, requestId });
    worker.postMessage({ type: 'render', id: requestId, key: fontKey, width, height, glyphWidth: metrics.glyphWidth, glyphHeight: metrics.glyphHeight, widths, glyphs, runs: runs.map(run => ({ ...run, opacity: run.opacity ?? 1 })) });
  } catch {
    // Keep an empty canvas if a custom font asset cannot be decoded.
  }
  return () => {
    if (latestByPreview.get(previewKey) === requestId) latestByPreview.delete(previewKey);
    pending.delete(requestId);
  };
}
