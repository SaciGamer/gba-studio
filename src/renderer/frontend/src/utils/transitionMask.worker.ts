import { compileTransitionMask, TRANSITION_HEIGHT, TRANSITION_WIDTH, type TransitionMask } from '../../../../shared/transitionMask';

export type TransitionMaskRequest = { id: number; bytes: ArrayBuffer; inverted: boolean };
export type TransitionMaskResponse = { id: number; mask: TransitionMask } | { id: number; error: string };

self.onmessage = async ({ data: { id, bytes, inverted } }: MessageEvent<TransitionMaskRequest>) => {
  try {
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { colorSpaceConversion: 'none' });
    try {
      if (image.width !== TRANSITION_WIDTH || image.height !== TRANSITION_HEIGHT) throw new Error('Invalid transition mask size');
      const canvas = new OffscreenCanvas(TRANSITION_WIDTH, TRANSITION_HEIGHT);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Unable to read transition mask pixels');
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, TRANSITION_WIDTH, TRANSITION_HEIGHT).data;
      const mask = compileTransitionMask(pixels, inverted);
      const transfer = mask.kind === 'window' ? [mask.rows.buffer, mask.indices.buffer] : [mask.pixels.buffer];
      self.postMessage({ id, mask } satisfies TransitionMaskResponse, { transfer });
    } finally {
      image.close();
    }
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) } satisfies TransitionMaskResponse);
  }
};
