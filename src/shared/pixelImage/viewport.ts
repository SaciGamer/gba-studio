import type { Point } from './surface';

type Size = { width: number; height: number };
export type Viewport = Point & Size & { zoom: number };
const zoomLevels = [1 / 128, 1 / 64, 1 / 32, 1 / 16, 1 / 8, .25, .5, .75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128];

/** Source region visible in the 170 × 87 label after centered object-fit: cover. */
export function cartridgeCrop(image: Size) {
  const scale = Math.min(image.width / 170, image.height / 87);
  const width = 170 * scale, height = 87 * scale;
  return { x: (image.width - width) / 2, y: (image.height - height) / 2, width, height };
}

export function viewport(size: Size, image: Size, scroll: Point & { zoom: number }, tiled: boolean): Viewport {
  const repeat = tiled ? 3 : 1;
  const fit = Math.min(Math.max(1, size.width - 40) / image.width, Math.max(1, size.height - 40) / image.height) / repeat;
  const zoom = scroll.zoom || Math.min(64, fit < 1 ? fit : Math.floor(fit));
  const width = image.width * zoom, height = image.height * zoom;
  return { zoom, width, height, x: (size.width - width) / 2 + scroll.x, y: (size.height - height) / 2 + scroll.y };
}

export function pixelAt(view: Viewport, point: Point) {
  return { x: Math.floor((point.x - view.x) / view.zoom), y: Math.floor((point.y - view.y) / view.zoom) };
}

export function zoomAt(view: Viewport, size: Size, focus: Point, by: number) {
  const zoom = by > 0 ? zoomLevels.find(level => level > view.zoom) ?? 128 :
    [...zoomLevels].reverse().find(level => level < view.zoom) ?? view.zoom;
  const ratio = zoom / view.zoom;
  return {
    zoom,
    x: focus.x - size.width / 2 - (focus.x - view.x - view.width / 2) * ratio,
    y: focus.y - size.height / 2 - (focus.y - view.y - view.height / 2) * ratio,
  };
}
