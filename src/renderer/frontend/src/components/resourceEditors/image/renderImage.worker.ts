import { renderImage, type RenderRequest } from './renderImage';

self.onmessage = ({ data }: MessageEvent<RenderRequest>) => {
  try {
    const result = renderImage(data);
    const transfer = [result.edit.buffer, result.flat.buffer];
    if (result.gba) transfer.push(result.gba.buffer);
    if (result.indices) transfer.push(result.indices.buffer);
    self.postMessage({ result }, { transfer });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'pixelImage.operationFailed' });
  }
};
