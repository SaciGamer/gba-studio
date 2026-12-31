import { runFlood, type FloodRequest, type FloodResult } from '../../../../../../shared/pixelImage/flood';

/** One isolated job per large fill or magic wand. No retained worker or
 * shared buffers on cancel. Synchronous fallback for unsupported renderers. */
export function startFlood(input: FloodRequest) {
  let worker: Worker | undefined;
  let cancel: () => void = () => {};
  const result = new Promise<FloodResult | undefined>((resolve, reject) => {
    cancel = () => { worker?.terminate(); resolve(undefined); };
    const fallback = () => {
      worker?.terminate();
      try { resolve(runFlood(input)); } catch (error) { reject(error); }
    };
    try {
      worker = new Worker(new URL('./flood.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data.result);
      worker.onerror = event => { event.preventDefault(); fallback(); };
      worker.postMessage(input);
    } catch { fallback(); }
  });
  return { cancel, result: result.finally(() => worker?.terminate()) };
}
