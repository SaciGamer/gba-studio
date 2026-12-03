import { TRANSITION_HEIGHT, TRANSITION_STEPS, TRANSITION_WIDTH, type TransitionMask } from '../../../../../shared/transitionMask';
import { GBA_FRAME_MS, PREVIEW_PAUSE_MS, transitionMaskLevel } from './transitionPreviewTiming';

export type TransitionPreviewRequest = {
  canvas: OffscreenCanvas;
  mask: TransitionMask;
  frameCount: number;
  reveal: boolean;
  white: boolean;
};

self.onmessage = ({ data }: MessageEvent<TransitionPreviewRequest>) => {
  const { canvas, mask, frameCount, reveal, white } = data;
  const context = canvas.getContext('2d');
  if (!context) return;
  const image = context.createImageData(TRANSITION_WIDTH, TRANSITION_HEIGHT);
  const output = new Uint32Array(image.data.buffer);
  const shade = white ? 255 : 0;
  const opaque = new Uint32Array(Uint8Array.of(shade, shade, shade, 255).buffer)[0];
  const drawMask = mask.kind === 'sprites' ? spriteMaskPainter(mask.pixels, output, opaque, reveal)
    : windowMaskPainter(mask, output, opaque, reveal);
  let started = 0;
  let ready = false;

  const paint = (first = false) => {
    if (first) started = performance.now();
    const frame = first ? 0 : Math.floor((performance.now() - started) / GBA_FRAME_MS);
    if (frame >= frameCount - 1) {
      output.fill(reveal ? 0 : opaque);
      context.putImageData(image, 0, 0);
      setTimeout(() => paint(true), PREVIEW_PAUSE_MS + GBA_FRAME_MS);
      return;
    }
    if (drawMask(transitionMaskLevel(frame, frameCount), first)) context.putImageData(image, 0, 0);
    if (!ready) {
      ready = true;
      self.postMessage('ready');
    }
    const nextFrame = started + (frame + 1) * GBA_FRAME_MS;
    setTimeout(paint, Math.max(1, Math.ceil(nextFrame - performance.now())));
  };
  paint(true);
};

function windowMaskPainter(mask: Extract<TransitionMask, { kind: 'window' }>, output: Uint32Array, opaque: number, reveal: boolean) {
  const outsideCovered = reveal !== mask.outside;
  let previous = -1;
  return (level: number, reset: boolean) => {
    const step = mask.indices[level];
    if (!reset && step === previous) return false;
    previous = step;
    output.fill(outsideCovered ? opaque : 0);
    for (let y = 0; y < TRANSITION_HEIGHT; ++y) {
      const span = mask.rows[step * TRANSITION_HEIGHT + y];
      const row = y * TRANSITION_WIDTH;
      output.fill(outsideCovered ? 0 : opaque, row + (span >> 8), row + (span & 255));
    }
    return true;
  };
}

function spriteMaskPainter(pixels: Uint8Array, output: Uint32Array, opaque: number, reveal: boolean) {
  // Group pixels by gray level once. Each frame only touches pixels whose threshold was crossed.
  const offsets = new Uint16Array(TRANSITION_STEPS + 1);
  for (const tone of pixels) ++offsets[tone + 1];
  for (let tone = 1; tone < offsets.length; ++tone) offsets[tone] += offsets[tone - 1];
  const insertAt = offsets.slice();
  const byTone = new Uint16Array(pixels.length);
  for (let index = 0; index < pixels.length; ++index) byTone[insertAt[pixels[index]]++] = index;
  let previous = -1;
  return (level: number, reset: boolean) => {
    if (reset) {
      output.fill(reveal ? opaque : 0);
      previous = -1;
    }
    const from = offsets[previous + 1];
    const to = offsets[level + 1];
    for (let index = from; index < to; ++index) output[byTone[index]] = reveal ? 0 : opaque;
    previous = level;
    return reset || from < to;
  };
}
