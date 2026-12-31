import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Flex, Spin, Typography } from 'antd';
import { usePixelText } from './controls';
import { hexColor } from '../../../../../../shared/pixelImage/palette';
import type { ImageRevision } from '../../../../../../shared/pixelImage/contracts';
import { renderImage, type PixelFrame } from './renderImage';
import { useImageController } from './ImageContext';

export function putPixels(canvas: HTMLCanvasElement, pixels: Uint8Array, width: number, height: number, x = 0, y = 0) {
  if (!width || !height) return;
  const data = new Uint8ClampedArray(pixels.buffer as ArrayBuffer, pixels.byteOffset, pixels.length);
  canvas.getContext('2d')?.putImageData(new ImageData(data, width, height), x, y);
}

export function useRenderedImage(image: ImageRevision, gba = false, slot?: number[]) {
  const session = useImageController();
  const [last, setLast] = useState<{
    frame: PixelFrame; image: ImageRevision; slot?: number[]; gba: boolean;
  }>();
  const doc = image.document;
  useLayoutEffect(() => {
    let live = true;
    let worker: Worker | undefined;
    const input = { image, gba, slot };
    const finish = (frame: PixelFrame) => {
      if (live) setLast({ frame, image, slot, gba });
      worker?.terminate();
    };
    const fail = (error: unknown) => { if (live) session.error(error); worker?.terminate(); };
    const render = () => {
      try { finish(renderImage(input)); } catch (e) { fail(e); }
    };
    if (doc.width * doc.height < 65536 || typeof Worker === 'undefined') render();
    else {
      // Cancelling the job also releases the worker's temporary pixel buffers.
      const delay = setTimeout(() => {
        if (!live) return;
        try {
          worker = new Worker(new URL('./renderImage.worker.ts', import.meta.url), { type: 'module' });
          worker.onmessage = ({ data }) => data.error ? fail(new Error(data.error)) : finish(data.result);
          worker.onerror = () => { if (live) render(); };
          worker.postMessage(input);
        } catch { render(); }
      }, 20);
      return () => { live = false; clearTimeout(delay); worker?.terminate(); };
    }
    return () => { live = false; };
  }, [session, doc, image, slot, gba]);
  const frame = last && last.image.document.assetId === doc.assetId &&
    last.frame.width === doc.width && last.frame.height === doc.height ? last.frame : undefined;
  return { frame, rendering: last?.image !== image || last.gba !== gba || last.slot !== slot };
}

export function Preview({ frame, label, fitted = false, mode = 'flat', canvasRef, zoom }: {
  frame?: PixelFrame; label: string; fitted?: boolean; mode?: 'edit' | 'flat' | 'gba'; zoom?: number;
  canvasRef?: React.RefObject<HTMLCanvasElement>;
}) {
  const local = useRef<HTMLCanvasElement>(null);
  const canvas = canvasRef ?? local;
  useLayoutEffect(() => {
    if (frame && canvas.current) putPixels(canvas.current, frame[mode] ?? frame.flat, frame.width, frame.height);
  }, [frame, mode, canvas]);
  return frame ? <canvas ref={canvas} width={frame.width} height={frame.height} aria-label={label} role="img"
    style={zoom ? { width: frame.width * zoom, height: frame.height * zoom } : undefined}
    className={'pixel-preview pixel-checker' + (fitted ? ' pixel-fitted' : '')} /> : <Spin size="small" />;
}

export function OutputSummary({ frame }: { frame: PixelFrame }) {
  const p = usePixelText();
  return <Flex vertical gap={4}>
    <Typography.Text>
      <bdi>{frame.width} × {frame.height}</bdi> · {p(frame.mode)} · {p('alphaPixels', { count: frame.transparent })}
    </Typography.Text>
    <Typography.Text type={frame.modified ? 'warning' : 'secondary'}>
      {p('changedPixels', { count: frame.modified })}
    </Typography.Text>
    {!!frame.palette.length && <details>
      <summary>{p('palette')} · {p('usedColors', { count: frame.colors ?? 0, total: frame.palette.length })}</summary>
      <Flex wrap gap={2} dir="ltr">
        {frame.palette.map((color, index) => {
          const name = '[' + index + '] ' + hexColor(color) + (index ? '' : ' · ' + p('transparent'));
          return <span key={index} role="img" aria-label={name} title={name}
            style={{ background: hexColor(color), width: 16, height: 16, border: '1px solid #8888' }} />;
        })}
      </Flex>
    </details>}
  </Flex>;
}

export function ImagePreview({ image, label, onReady }: {
  image: ImageRevision; label?: string; onReady?: (revision: string) => void;
}) {
  const { frame, rendering } = useRenderedImage(image);
  useEffect(() => {
    if (frame && !rendering) onReady?.(image.revision);
  }, [frame, rendering, image.revision, onReady]);
  return <div>
    <Preview frame={frame} label={label ?? image.filename} fitted />
    {onReady && frame && !rendering && <OutputSummary frame={frame} />}
  </div>;
}
