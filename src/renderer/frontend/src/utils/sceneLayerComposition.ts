import type { SceneColorBudget } from './sceneColorBudgets';
import type { LayerTileAnimation, SceneLayerBudgetPalettes, SceneLayerBudgetRequest, SceneLayerBudgetResponse } from './sceneLayerColorBudget.worker';

let colorWorker: Worker | undefined;
let colorQueue = Promise.resolve();

function calculateLayerColors(request: SceneLayerBudgetRequest, buffers: ArrayBuffer[]) {
  const worker = colorWorker ??= new Worker(new URL('./sceneLayerColorBudget.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<SceneColorBudget>((resolve, reject) => {
    const fail = (message: string) => {
      worker.terminate();
      colorWorker = undefined;
      reject(new Error(message));
    };
    worker.onmessage = ({ data }: MessageEvent<SceneLayerBudgetResponse>) => {
      if ('error' in data) reject(new Error(data.error));
      else resolve(data.budget);
    };
    worker.onerror = event => fail(event.message || 'Scene color worker failed');
    worker.onmessageerror = () => fail('Unable to receive the scene color budget');
    worker.postMessage(request, buffers);
  });
}

/** Compose each layer completely before placing it above lower layers. */
export function createSceneLayerComposition(width: number, height: number) {
  const layers = new Map<number, HTMLCanvasElement>();
  return {
    colorBudget(animationTiles: Map<number, LayerTileAnimation<HTMLCanvasElement>>, palettes: SceneLayerBudgetPalettes, isCurrent: () => boolean) {
      // Only snapshot pixels when the shared worker is free. Skip queued renders that were superseded.
      const pending = colorQueue.then(() => {
        if (!isCurrent()) return;
        const buffers: ArrayBuffer[] = [];
        const snapshot = (canvas: HTMLCanvasElement) => {
          const { width, height } = canvas;
          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (!context) throw new Error('Unable to read scene layer pixels');
          const { data } = context.getImageData(0, 0, width, height);
          buffers.push(data.buffer as ArrayBuffer);
          return { width, height, data };
        };
        const requestLayers = [...layers].sort(([a], [b]) => a - b).map(([layerId, canvas]) => {
          const animation = animationTiles.get(layerId);
          const image = snapshot(canvas);
          if (!animation) return { layerId, image };
          const frames = new Map(animation.frames.map(frame => [frame, snapshot(frame)]));
          const groups = animation.groups?.map(group => ({ targets: group.targets, frames: group.frames.map(frame => frames.get(frame)!) }));
          return { layerId, image, animation: { frames: [...frames.values()], targets: animation.targets, groups } };
        });
        return calculateLayerColors({ layers: requestLayers, palettes }, buffers);
      });
      colorQueue = pending.then(() => {}, () => {});
      return pending;
    },
    context(layerId: number): CanvasRenderingContext2D {
      let canvas = layers.get(layerId);
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        layers.set(layerId, canvas);
      }
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Unable to create scene layer canvas');
      context.imageSmoothingEnabled = false;
      return context;
    },
    draw(background: CanvasRenderingContext2D, foreground?: CanvasRenderingContext2D | null, onlyLayer?: number) {
      for (const [layerId, canvas] of [...layers].sort(([left], [right]) => left - right)) {
        if (onlyLayer !== undefined && layerId !== onlyLayer) continue;
        (foreground && layerId >= 2 ? foreground : background).drawImage(canvas, 0, 0);
      }
    },
  };
}
