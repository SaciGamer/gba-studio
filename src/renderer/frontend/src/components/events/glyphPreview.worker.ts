export {};

declare const self: {
  onmessage: (message: MessageEvent<WorkerRequest>) => void;
  postMessage(frame: { type: 'frame'; id: number; bitmap: ImageBitmap }, transfer: Transferable[]): void;
};

type GlyphRun = { text: string; x: number; y: number; width: number; align: 'left' | 'center' | 'right'; opacity: number };
type WorkerRequest =
  | { type: 'font'; key: string; bitmap: ImageBitmap }
  | { type: 'render'; id: number; key: string; width: number; height: number; glyphWidth: number; glyphHeight: number; widths: Record<string, number>; glyphs: Record<string, number>; runs: GlyphRun[] };

const fonts = new Map<string, ImageBitmap>();

self.onmessage = (message: MessageEvent<WorkerRequest>) => {
  const request = message.data;
  if (request.type === 'font') {
    fonts.get(request.key)?.close();
    fonts.set(request.key, request.bitmap);
    return;
  }

  const font = fonts.get(request.key);
  if (!font) return;
  const canvas = new OffscreenCanvas(request.width, request.height);
  const context = canvas.getContext('2d');
  if (!context) return;
  context.imageSmoothingEnabled = false;

  for (const run of request.runs) {
    context.save();
    context.beginPath();
    context.rect(run.x, run.y, run.width, request.glyphHeight);
    context.clip();
    context.globalAlpha = run.opacity;
    const characters = Array.from(run.text);
    const runWidth = characters.reduce((total, character) => total + (request.widths[character] ?? request.glyphWidth), 0);
    const offset = run.align === 'right' ? run.width - runWidth : run.align === 'center' ? (run.width - runWidth) / 2 : 0;
    let x = run.x + offset;
    for (const character of characters) {
      const advance = request.widths[character] ?? request.glyphWidth;
      const glyph = request.glyphs[character] ?? -1;
      if (glyph >= 0 && character !== ' ') {
        context.drawImage(font, 0, glyph * request.glyphHeight, advance, request.glyphHeight, x, run.y, advance, request.glyphHeight);
      }
      x += advance;
    }
    context.restore();
  }

  const bitmap = canvas.transferToImageBitmap();
  self.postMessage({ type: 'frame', id: request.id, bitmap }, [bitmap]);
};
