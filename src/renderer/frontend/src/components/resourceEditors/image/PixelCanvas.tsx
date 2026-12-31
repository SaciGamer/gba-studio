import React, { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Spin } from 'antd';
import type { PixelDocument } from '../../../../../../shared/pixelImage/model';
import { compose, flatten, previewPixels, sampleColor } from '../../../../../../shared/pixelImage/compose';
import { editablePlane, positionLayer } from '../../../../../../shared/pixelImage/layers';
import { constrained, Stroke, wrap, type PixelTool } from '../../../../../../shared/pixelImage/paint';
import { floodInput, mergeFill, type FloodRequest } from '../../../../../../shared/pixelImage/flood';
import { startFlood } from './startFlood';
import { hexColor, indexedColor } from '../../../../../../shared/pixelImage/palette';
import { between, inside, lasso, magicWand, pastePixels, type Selection } from '../../../../../../shared/pixelImage/selection';
import { bounds, contains, intersect, readPixel, type Point, type Rect } from '../../../../../../shared/pixelImage/surface';
import { pixelAt, viewport, zoomAt } from '../../../../../../shared/pixelImage/viewport';
import { checkerPattern, renderCanvas } from './canvasView';
import { putPixels } from './Preview';
import type { PixelFrame } from './renderImage';
import type { FontSheet } from './fontSheet';
import type { DrawingTools } from './useDrawing';
import { usePixelText } from './controls';

interface Gesture {
  pointer: number;
  start: Point;
  last: Point;
  origin: Point;
  screen: Point;
  tool: PixelTool;
  doc: PixelDocument;
  secondary: boolean;
  stroke?: Stroke;
  flood?: FloodRequest;
  path?: Point[];
  selection?: Selection;
  dirty?: Rect;
  redraw?: boolean;
  moving?: Point;
  floating?: DrawingTools['floating'];
}

export default function PixelCanvas({ drawing: d, frame, rendering, sheet, flatPreview }: {
  flatPreview: React.RefObject<HTMLCanvasElement>;
  drawing: DrawingTools; sheet?: FontSheet; frame?: PixelFrame; rendering: boolean;
}) {
  const { session, view, doc, layer, target, paint, staged, preview } = d;
  const p = usePixelText();
  const surface = useRef<HTMLCanvasElement>(null), status = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [art] = useState(() => document.createElement('canvas'));
  const checker = useRef<CanvasPattern | null>(null);
  const gesture = useRef<Gesture>();
  const job = useRef<ReturnType<typeof startFlood>>();
  const held = useRef(false);
  const cursor = useRef<Point>();
  const raf = useRef(0);
  const transform = viewport(size, preview.document, view, paint.tiled);
  const selected = staged?.selection ?? view.selection;
  const raw = frame?.[view.mode] ?? frame?.flat;
  const map = (point: Point) => paint.tiled ? { x: wrap(point.x, doc.width), y: wrap(point.y, doc.height) } : point;
  const draw = () => {
    const canvas = surface.current;
    if (!canvas || !art.width || !art.height) return;
    checker.current ??= checkerPattern(canvas);
    const drag = gesture.current;
    let selection = drag?.selection ?? selected;
    if (drag?.stroke && raw && frame) {
      const freehand = drag.tool === 'pencil' || drag.tool === 'eraser';
      const inspector = flatPreview.current;
      // Only output profiles without global quantization can be updated by region.
      // A committed stroke always refreshes the full output, including its palette.
      const localOutput = !preview.treatment?.limit && !preview.treatment?.equalize &&
        (doc.outputProfile === 'direct' || doc.outputProfile === 'cover' ||
          doc.mode !== 'rgba' && doc.palette.length <= (doc.outputProfile === 'indexed16' ? 16 : 256));
      if (drag.dirty && !freehand) {
        // A shape may shrink or cease to affect any pixels as the pointer moves.
        const { x, y, width, height } = drag.dirty;
        const reset = (canvas: HTMLCanvasElement, bytes: Uint8Array) => {
          const data = new Uint8ClampedArray(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.byteLength);
          canvas.getContext('2d')!.putImageData(new ImageData(data, frame.width, frame.height), 0, 0, x, y, width, height);
        };
        reset(art, raw);
        if (localOutput && inspector) reset(inspector, frame.flat);
      }
      const dirty = drag.stroke.dirty;
      const updates = drag.stroke.takeRegions();
      const regions = freehand && !drag.redraw ? updates : dirty ? [dirty] : [];
      drag.redraw = false;
      drag.dirty = dirty;
      if (regions.length) {
        const current = drag.stroke.preview();
        for (const area of regions) {
          const part = compose(current, area);
          if (!part.width || !part.height) continue;
          putPixels(art, part.rgba, part.width, part.height, part.x, part.y);
          if (localOutput && inspector) {
            const pixels = previewPixels(flatten(current, {}, part), false);
            putPixels(inspector, pixels, part.width, part.height, part.x, part.y);
          }
        }
      }
    }
    if (drag?.moving && selected) {
      selection = { ...selected, ...drag.moving };
      const floating = drag.floating;
      if (floating && (drag.redraw || drag.dirty?.x !== selection.x || drag.dirty?.y !== selection.y)) {
        // Reuse the cut source throughout the gesture. Only the artwork changes until release.
        const moved = pastePixels(floating.source, target, floating.clip, drag.moving, floating.mapping);
        const update = (document: PixelDocument, area: Rect) => {
          const part = compose(document, area);
          putPixels(art, part.rgba, part.width, part.height, part.x, part.y);
        };
        update(floating.source, drag.redraw ? selected : drag.dirty ?? selected);
        update(moved, selection);
        drag.dirty = selection;
        drag.redraw = false;
      }
    } else if (drag?.moving && !selected && (drag.redraw || drag.dirty?.x !== drag.moving.x || drag.dirty?.y !== drag.moving.y)) {
      const moved = positionLayer(doc, layer.id, drag.moving.x, drag.moving.y);
      const part = compose(moved);
      putPixels(art, part.rgba, part.width, part.height);
      drag.dirty = { ...bounds(doc), ...drag.moving };
      drag.redraw = false;
    }
    renderCanvas({ canvas, artwork: art, checker: checker.current, selected: selection, path: drag?.path,
      drawing: d, sheet, cursor: cursor.current, view: transform, ...size });
    const info = status.current;
    if (info) {
      let content = '';
      if (cursor.current) {
        const pt = map(cursor.current);
        if (contains(bounds(doc), pt.x, pt.y)) {
          const color = sampleColor(doc, pt.x, pt.y);
          const rgb = doc.mode === 'rgba' ? color : indexedColor(doc.palette, color);
          const glyph = sheet?.rows[Math.floor(pt.y / sheet.glyphHeight)];
          const label = glyph && view.guides ? p('fontGuide', { index: glyph.index, character: glyph.character, width: glyph.advance }) + '  ·  ' : '';
          content = label + 'x ' + pt.x + '  y ' + pt.y + '  ·  ' + (doc.mode === 'rgba' ? '' : '[' + color + '] ') +
            hexColor(rgb).toUpperCase() + '  RGB(' + (rgb >>> 16 & 255) + ', ' + (rgb >>> 8 & 255) + ', ' + (rgb & 255) + ')';
        }
      }
      info.textContent = content;
    }
  };
  const latest = useRef(draw);
  latest.current = draw;
  const repaint = () => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      try { latest.current(); } catch (error) { d.error(error); }
    });
  };
  const restore = (cancelPreview = true) => {
    if (raw && frame) {
      putPixels(art, raw, frame.width, frame.height);
      if (cancelPreview && flatPreview.current) putPixels(flatPreview.current, frame.flat, frame.width, frame.height);
    }
    if (gesture.current) gesture.current.redraw = true;
    repaint();
  };
  const cancel = () => {
    if (job.current) {
      job.current.cancel();
      job.current = undefined;
      return true;
    }
    const action = gesture.current;
    if (!action) return false;
    gesture.current = undefined;
    if (action.tool === 'hand') session.setView(action.origin);
    if (surface.current?.hasPointerCapture(action.pointer)) surface.current.releasePointerCapture(action.pointer);
    restore(); return true;
  };
  const zoom = (by: number, focus = { x: size.width / 2, y: size.height / 2 }) => {
    if (!gesture.current) session.setView(zoomAt(transform, size, focus, by));
  };
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useLayoutEffect(() => {
    const canvas = surface.current!;
    canvas.focus({ preventScroll: true });
    const measure = () => setSize({ width: canvas.clientWidth, height: canvas.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    measure();
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      zoomRef.current(-Math.sign(event.deltaY), { x: event.clientX - rect.left, y: event.clientY - rect.top });
    };
    canvas.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect(); canvas.removeEventListener('wheel', wheel);
      window.removeEventListener('resize', measure);
      cancelAnimationFrame(raf.current); raf.current = 0;
      job.current?.cancel(); job.current = undefined;
      gesture.current = undefined; checker.current = null;
      art.width = art.height = 0;
    };
  }, [art]);
  useLayoutEffect(() => {
    art.width = preview.document.width;
    art.height = preview.document.height;
    restore(false);
  }, [frame, raw, art, preview.document.width, preview.document.height]);
  useLayoutEffect(() => {
    if (sheet && !view.fontPositioned && size.width > 1 && size.height > 1) {
      const zoom = sheet.glyphWidth > 8 ? 8 : 12;
      session.setView({ zoom, x: 0, y: (doc.height * zoom - size.height) / 2 + 16, fontPositioned: true });
    }
  }, [sheet, view.fontPositioned, size, doc.height, session]);
  useLayoutEffect(() => { repaint(); });
  useEffect(() => { cancel(); }, [doc, view.active, view.mask, view.tool]);

  const sample = (point: Point, secondary: boolean) => {
    const at = map(point);
    let color: number, binding: number | undefined;
    if (view.sampleMerged && !view.mask) color = sampleColor(doc, at.x, at.y);
    else {
      const src = editablePlane(doc, target, false);
      color = readPixel(src.plane, at.x - src.x, at.y - src.y);
      binding = src.bindings && readPixel(src.bindings, at.x - src.x, at.y - src.y) || undefined;
    }
    session.paint(secondary ? { secondary: color, secondaryBinding: binding } : { primary: color, primaryBinding: binding });
  };
  const move = (g: Gesture, point: Point, screen: Point, shift: boolean) => {
    if (g.tool === 'hand') {
      session.setView({ x: g.origin.x + screen.x - g.screen.x, y: g.origin.y + screen.y - g.screen.y });
      return;
    }
    const { start, tool, secondary } = g;
    if (shift && ['line', 'rectangle', 'ellipse', 'select'].includes(tool)) point = constrained(start, point, tool !== 'line');
    g.last = point;
    if (tool === 'pencil' || tool === 'eraser') g.stroke!.add(point);
    if (tool === 'line' || tool === 'rectangle' || tool === 'ellipse') {
      g.stroke = new Stroke(doc, target, paint, view.selection, false, secondary);
      g.stroke.shape(tool, start, point);
    }
    if (tool === 'select') g.selection = intersect(bounds(doc), between(start, point));
    if (tool === 'lasso') g.path!.push(point);
    if (tool === 'move' && (g.moving || point.x !== start.x || point.y !== start.y)) {
      if (selected) g.floating ??= d.floating ?? d.originalSelection();
      g.moving = { x: g.origin.x + point.x - start.x, y: g.origin.y + point.y - start.y };
    }
    repaint();
  };

  const start = (pointer: number, point: Point, screen: Point, button: number, alt: boolean, shift: boolean) => {
    if (gesture.current || job.current) return;
    const hand = button === 1 || held.current || (!d.floating && (view.tool === 'hand' || view.mode !== 'edit'));
    const at = map(point);
    const grabSelection = button === 0 && !alt && selected && ['select', 'lasso', 'wand'].includes(view.tool)
      && inside(selected, at.x, at.y);
    const tool = hand ? 'hand' : d.floating || grabSelection ? 'move' : alt ? 'eyedropper' : view.tool;
    if (tool !== 'hand' && (d.textAt || staged && !staged.floating || !frame)) return;
    const area = paint.tiled ? { x: -doc.width, y: -doc.height, width: 3 * doc.width, height: 3 * doc.height } : bounds(doc);
    if (tool !== 'hand' && !contains(area, point.x, point.y)) return;
    const secondary = button === 2;
    if (tool === 'eyedropper') return sample(point, secondary);
    if (tool === 'text') return d.setTextAt(at);
    const origin = hand ? { x: view.x, y: view.y } :
      selected ? { x: selected.x, y: selected.y } : { x: layer.x, y: layer.y };
    const g: Gesture = { doc, pointer, start: point, last: point, screen, origin, tool, secondary };
    if ((tool === 'fill' || tool === 'wand') && doc.width * doc.height >= 65536) {
      g.flood = floodInput({ revision: d.image.revision, document: doc, point: at, tool, target, paint,
        secondary, selection: view.selection });
    } else if (tool === 'wand') return session.setView({ selection: magicWand(doc, target, at) });
    else if (tool === 'pencil' || tool === 'eraser' || tool === 'fill') {
      g.stroke = new Stroke(doc, target, paint, view.selection, tool === 'eraser', secondary);
      if (tool === 'fill') g.stroke.fill(at);
    }
    if (tool === 'lasso') g.path = [];
    gesture.current = g;
    move(g, point, screen, shift);
  };
  const finish = () => {
    const action = gesture.current;
    gesture.current = undefined;
    if (!action || action.doc !== session.focused?.current?.document) { restore(); return; }
    if (action.flood) {
      const input = action.flood;
      const task = job.current = startFlood(input);
      const operation = task.result.then(result => {
        const item = session.focused;
        if (!result || job.current !== task || item?.current !== d.image ||
            result.revision !== d.image.revision || item.view.active !== target.id ||
            item.view.mask !== target.mask || item.view.selection !== input.selection) return;
        if (result.tool === 'wand') session.setView({ selection: result.selection });
        else d.change(mergeFill(doc, input.target, result));
      }).finally(() => { if (job.current === task) job.current = undefined; });
      session.trackPainting(operation);
      void operation.catch(d.error);
    }
    if (action.stroke) {
      const next = action.stroke.finish();
      if (next === doc) restore();
      else d.change(next);
    }
    if (action.selection) {
      const s = action.selection;
      session.setView({ selection: s.width && s.height ? s : undefined });
    }
    if (action.path) session.setView({ selection: lasso(doc, action.path) });
    if (action.moving) {
      const { x, y } = action.moving;
      if (x !== action.origin.x || y !== action.origin.y) {
        d.shift(x, y, action.floating);
      } else if (action.dirty) restore(false);
    }
    repaint();
  };
  useImperativeHandle(d.canvas, () => ({
    pastePosition(clip, selection) {
      surface.current?.focus({ preventScroll: true });
      const first = pixelAt(transform, { x: 0, y: 0 });
      const last = pixelAt(transform, { x: size.width, y: size.height });
      const visible = intersect(bounds(doc), { ...first, width: last.x - first.x + 1, height: last.y - first.y + 1 });
      if (!visible.width || !visible.height) {
        session.setView({ zoom: 0, x: 0, y: 0 });
        return { x: 0, y: 0 };
      }
      if (selection && contains(visible, selection.x, selection.y)) return { x: selection.x, y: selection.y };
      return {
        x: visible.x + Math.max(0, Math.floor((visible.width - clip.width) / 2)),
        y: visible.y + Math.max(0, Math.floor((visible.height - clip.height) / 2)),
      };
    },
    cancel, zoom, hand(value) {
      held.current = value;
      if (surface.current) surface.current.style.cursor = value ? 'grab' : '';
    },
    keyboard(key, secondary, fine) {
      if (gesture.current) return;
      const step = fine ? 8 : 1;
      const current = cursor.current ?? { x: 0, y: 0 };
      const point = {
        x: Math.min(doc.width - 1, Math.max(0, current.x + (Number(key === 'arrowright') - Number(key === 'arrowleft')) * step)),
        y: Math.min(doc.height - 1, Math.max(0, current.y + (Number(key === 'arrowdown') - Number(key === 'arrowup')) * step)),
      };
      cursor.current = point;
      if (key === 'enter') d.run(() => {
        start(-1, point, point, secondary ? 2 : 0, false, false);
        if (gesture.current) finish();
      });
      repaint();
    },
  }));
  const position = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const screen = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const pixel = pixelAt(transform, screen);
    const margin = paint.tiled ? 1 : 0;
    const point = {
      x: Math.max(-margin * doc.width - paint.size, Math.min((1 + margin) * doc.width + paint.size, pixel.x)),
      y: Math.max(-margin * doc.height - paint.size, Math.min((1 + margin) * doc.height + paint.size, pixel.y)),
    };
    cursor.current = point;
    return { point, screen };
  };
  const onDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!event.isPrimary || gesture.current) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    const { point, screen } = position(event);
    if (!staged && event.button === 0 && !held.current && view.selection && !paint.tiled && !contains(bounds(doc), point.x, point.y)) {
      session.setView({ selection: undefined });
      cursor.current = undefined;
      repaint();
      return;
    }
    try {
      start(event.pointerId, point, screen, event.button, event.altKey, event.shiftKey);
      if (gesture.current) event.currentTarget.setPointerCapture(event.pointerId);
    } catch (error) { cancel(); d.error(error); }
  };
  const onMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!event.isPrimary) return;
    const { point, screen } = position(event), action = gesture.current;
    if (action?.pointer === event.pointerId) {
      try { move(action, point, screen, event.shiftKey); }
      catch (error) { cancel(); d.error(error); }
    }
    repaint();
  };
  const onUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (gesture.current?.pointer !== event.pointerId) return;
    try { onMove(event); finish(); } catch (error) { cancel(); restore(); d.error(error); }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const onLost = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (gesture.current?.pointer === event.pointerId) cancel();
  };

  return <div className="pixel-stage" onPointerDown={event => {
    if (event.target !== event.currentTarget || staged || !view.selection || gesture.current) return;
    session.setView({ selection: undefined });
    cursor.current = undefined;
    repaint();
  }}>
    <div className="pixel-viewport" dir="ltr">
      <canvas tabIndex={0} data-pixel-canvas aria-label={p('canvas')} ref={surface}
        data-hand={!d.floating && (view.tool === 'hand' || view.mode !== 'edit')}
        data-floating={!!d.floating}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        onLostPointerCapture={onLost} onPointerCancel={onLost}
        onPointerLeave={() => { if (!gesture.current) { cursor.current = undefined; repaint(); } }}
        onContextMenu={e => e.preventDefault()} />
      {(rendering || session.processing) && <span className="pixel-wait" role="status">
        <Spin size="small" /> {session.processing ? p('tool.' + view.tool) + ' · Esc' : p('rendering')}
      </span>}
    </div>
    <footer className="pixel-status" dir="ltr">
      <span ref={status} />
      {selected && <span>{p('selection')} {selected.width} × {selected.height}</span>}
      <bdi>{Number((transform.zoom * 100).toFixed(1))}%</bdi>
    </footer>
  </div>;
}
