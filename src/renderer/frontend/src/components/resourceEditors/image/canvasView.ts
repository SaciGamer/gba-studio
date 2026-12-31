import { bounds, intersect, type Point, type Rect } from '../../../../../../shared/pixelImage/surface';
import { inside, type Selection } from '../../../../../../shared/pixelImage/selection';
import { brushBounds, wrap } from '../../../../../../shared/pixelImage/paint';
import { cartridgeCrop, pixelAt, type Viewport } from '../../../../../../shared/pixelImage/viewport';
import { drawFontGuides, type FontSheet } from './fontSheet';
import type { DrawingTools } from './useDrawing';

interface RenderCanvas {
  width: number; height: number; view: Viewport; drawing: DrawingTools;
  artwork: HTMLCanvasElement; canvas: HTMLCanvasElement;
  sheet?: FontSheet;
  selected?: Selection;
  cursor?: Point;
  path?: Point[];
  checker: CanvasPattern | null;
}

export function checkerPattern(canvas: HTMLCanvasElement) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 16;
  const ctx = tile.getContext('2d')!;
  ctx.fillStyle = '#c9cbd0'; ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = '#e3e5e9'; ctx.fillRect(0, 0, 8, 8); ctx.fillRect(8, 8, 8, 8);
  return canvas.getContext('2d')!.createPattern(tile, 'repeat');
}

function grid(ctx: CanvasRenderingContext2D, view: Viewport, screen: Rect, grid: Rect, color: string) {
  const { x, y, width, height, zoom } = view;
  const w = grid.width * zoom, h = grid.height * zoom;
  const from = (offset: number, size: number, start: number) =>
    start + Math.ceil((Math.max(0, -start) - offset * zoom) / size) * size + offset * zoom;
  ctx.beginPath();
  if (w >= 4) for (let u = from(grid.x, w, x); u < Math.min(x + width, screen.width); u += w) {
    ctx.moveTo(Math.floor(u) + .5, y); ctx.lineTo(Math.floor(u) + .5, y + height);
  }
  if (h >= 4) for (let v = from(grid.y, h, y); v < Math.min(y + height, screen.height); v += h) {
    ctx.moveTo(x, Math.floor(v) + .5); ctx.lineTo(x + width, Math.floor(v) + .5);
  }
  ctx.strokeStyle = color;
  ctx.stroke();
}

function selectionPath(ctx: CanvasRenderingContext2D, view: Viewport, s: Selection, limit: Rect) {
  const X = (x: number) => view.x + view.zoom * x;
  const Y = (y: number) => view.y + view.zoom * y;
  if (!s.mask || view.zoom < .8) {
    ctx.rect(X(s.x), Y(s.y), s.width * view.zoom, s.height * view.zoom); return;
  }
  const a = intersect(s, limit);
  for (let y = a.y; y < a.y + a.height; y++) for (let x = a.x; x < a.x + a.width; x++) {
    if (!inside(s, x, y)) continue;
    const u = X(x), v = Y(y), r = u + view.zoom, b = v + view.zoom;
    if (!inside(s, x - 1, y)) { ctx.moveTo(u, v); ctx.lineTo(u, b); }
    if (!inside(s, x + 1, y)) { ctx.moveTo(r, v); ctx.lineTo(r, b); }
    if (!inside(s, x, y - 1)) { ctx.moveTo(u, v); ctx.lineTo(r, v); }
    if (!inside(s, x, y + 1)) { ctx.moveTo(u, b); ctx.lineTo(r, b); }
  }
}

export function renderCanvas({ view, width, height, canvas, artwork, drawing, sheet, selected, path, cursor, checker }: RenderCanvas) {
  const ctx = canvas.getContext('2d')!;
  const { view: tools, doc, image, session } = drawing;
  const dpr = window.devicePixelRatio || 1;
  const cw = Math.round(width * dpr), ch = Math.round(height * dpr);
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);
  const { x, y, width: w, height: h, zoom } = view;
  const screen = bounds({ width, height });
  const repeats = tools.paint.tiled ? 1 : 0;
  for (let j = -repeats; j <= repeats; j++) for (let i = -repeats; i <= repeats; i++) {
    const left = x + i * w, top = y + j * h;
    if (left > width || top > height || left + w < 0 || top + h < 0) continue;
    ctx.fillStyle = checker ?? '#ccc';
    ctx.fillRect(left, top, w, h);
    ctx.drawImage(artwork, left, top, w, h);
    if (i || j) { ctx.fillStyle = 'rgba(15,18,32,.24)'; ctx.fillRect(left, top, w, h); }
  }
  ctx.strokeStyle = 'rgba(127,127,150,.6)';
  ctx.strokeRect(x - .5, y - .5, w + 1, h + 1);
  if (tools.pixelGrid && zoom >= 7)
    grid(ctx, view, screen, { x: 0, y: 0, width: 1, height: 1 }, 'rgba(60,64,78,.25)');
  if (tools.grid) grid(ctx, view, screen, doc.grid ?? { width: 8, height: 8, x: 0, y: 0 }, '#149bd5bb');
  const box = ({ x: u, y: v, width, height }: Rect) => ctx.rect(x + u * zoom, y + v * zoom, width * zoom, height * zoom);
  if (tools.guides) {
    if (sheet) drawFontGuides(ctx, sheet, view, screen, tools.paint.tiled);
    const frame = session.entryId === doc.assetId ? session.origin?.frame : undefined;
    ctx.beginPath();
    if (frame && image.folder === 'sprites') box(frame);
    if (image.folder === 'cartridge') box(cartridgeCrop(doc));
    if (image.folder === 'backgrounds' || image.folder === 'backgrounds-hd') box({ x: 0, y: 0, width: 240, height: 160 });
    if (tools.paint.symmetryX) { ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); }
    if (tools.paint.symmetryY) { ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); }
    ctx.strokeStyle = '#ee823a'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.lineWidth = 1;
  }
  if (selected || path) {
    ctx.beginPath();
    if (path?.length) {
      path.forEach(({ x: u, y: v }, i) => {
        const a = x + (u + .5) * zoom, b = y + (v + .5) * zoom;
        if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b);
      });
      ctx.closePath();
    } else if (selected) {
      const { x: u, y: v } = pixelAt(view, { x: 0, y: 0 });
      selectionPath(ctx, view, selected, { x: u - 1, y: v - 1, width: Math.ceil(width / zoom) + 3, height: Math.ceil(height / zoom) + 3 });
    }
    ctx.strokeStyle = '#141821';
    if (drawing.floating) ctx.lineWidth = 3;
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]); ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.setLineDash([]);
  }
  if (cursor && !drawing.floating && tools.tool !== 'hand' && tools.mode === 'edit') {
    const brush = ['pencil','eraser','line'].includes(tools.tool);
    const area = brush ? brushBounds(cursor, tools.paint) : { ...cursor, width: 1, height: 1 };
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.beginPath();
    const draw = (a: Rect) => {
      if (brush && tools.paint.shape === 'circle') ctx.ellipse(x + (a.x + a.width / 2) * zoom, y + (a.y + a.height / 2) * zoom,
        a.width * zoom / 2, a.height * zoom / 2, 0, 0, Math.PI * 2);
      else box(a);
    };
    draw(area);
    if (tools.paint.tiled) {
      const rx = wrap(cursor.x, doc.width) - cursor.x, ry = wrap(cursor.y, doc.height) - cursor.y;
      if (rx || ry) draw({ ...area, x: area.x + rx, y: area.y + ry });
    }
    ctx.strokeStyle = '#121212'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }
}
