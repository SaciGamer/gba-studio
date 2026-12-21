import { runFlood, type FloodRequest } from '../../../../../../shared/pixelImage/flood';

self.onmessage = ({ data }: MessageEvent<FloodRequest>) => {
  try {
    const result = runFlood(data);
    const transfer = result.tool === 'fill'
      ? [...result.pixels, ...result.bindings].map(([, block]) => block.buffer)
      : result.selection?.mask ? [result.selection.mask.buffer] : [];
    self.postMessage({ result }, { transfer });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'pixelImage.operationFailed' });
  }
};
