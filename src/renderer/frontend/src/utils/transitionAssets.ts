import type { TransitionMask } from '../../../../shared/transitionMask';
import { transitionPresetFilename } from '../../../../shared/transitionPresets';
import { loadCachedProjectResource, loadProjectAssetFiles, type ProjectAssetFile } from './projectAssetCache';
import type { TransitionMaskRequest, TransitionMaskResponse } from './transitionMask.worker';

let maskWorker: Worker | undefined;
let nextMaskRequest = 0;
const maskRequests = new Map<number, { resolve: (mask: TransitionMask) => void; reject: (error: Error) => void }>();

function getMaskWorker() {
  if (maskWorker) return maskWorker;
  const worker = new Worker(new URL('./transitionMask.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<TransitionMaskResponse>) => {
    const request = maskRequests.get(data.id);
    if (!request) return;
    maskRequests.delete(data.id);
    if ('error' in data) request.reject(new Error(data.error));
    else request.resolve(data.mask);
  };
  const fail = (message: string) => {
    worker.terminate();
    maskWorker = undefined;
    for (const request of maskRequests.values()) request.reject(new Error(message));
    maskRequests.clear();
  };
  worker.onerror = event => fail(event.message || 'Transition mask worker failed');
  worker.onmessageerror = () => fail('Unable to receive the compiled transition mask');
  maskWorker = worker;
  return worker;
}

export function loadTransitionAssetFiles(scope: string) {
  return loadCachedProjectResource(scope, 'transition-asset-files', async () => {
    const [presets, projectFiles] = await Promise.all([
      loadProjectAssetFiles('transition-presets', scope).catch(() => []),
      loadProjectAssetFiles('transitions', scope),
    ]);
    const combined = new Map([...presets, ...projectFiles].map(file => [file.name, file]));
    return [...combined.values()].filter(file => /\.png$/i.test(file.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  });
}

export function findTransitionAsset(files: readonly ProjectAssetFile[], filename: string) {
  return files.find(file => file.name === filename)
    ?? files.find(file => file.name === transitionPresetFilename(filename));
}

export function loadTransitionMask(scope: string, source: string, inverted: boolean) {
  return loadCachedProjectResource(scope, `transition-mask:${JSON.stringify([source, inverted])}`, async () => {
    const received = await window.electronAPI.readImageBytes(source);
    const bytes = received instanceof ArrayBuffer ? received : Uint8Array.from(received).buffer;
    const worker = getMaskWorker();
    const id = ++nextMaskRequest;
    return new Promise<TransitionMask>((resolve, reject) => {
      maskRequests.set(id, { resolve, reject });
      try {
        worker.postMessage({ id, bytes, inverted } satisfies TransitionMaskRequest, [bytes]);
      } catch (error) {
        maskRequests.delete(id);
        reject(error);
      }
    });
  });
}
