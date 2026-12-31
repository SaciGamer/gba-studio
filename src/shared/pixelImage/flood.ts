import { editablePlane, replacePlane, type LayerTarget } from './layers';
import type { Layer, PixelDocument } from './model';
import { Stroke, type PaintSettings } from './paint';
import { magicWand, type Selection } from './selection';
import { plane, type Plane, type Point } from './surface';

export interface FloodRequest {
  revision: string;
  tool: 'wand' | 'fill';
  document: PixelDocument;
  target: LayerTarget;
  point: Point;
  paint: PaintSettings;
  secondary: boolean;
  selection?: Selection;
}

type Blocks = Array<[number, Uint8Array]>;
export type FloodResult =
  | { revision: string; tool: 'wand'; selection?: Selection }
  | { revision: string; tool: 'fill'; pixels: Blocks; bindings: Blocks };

/** Snapshot only the active plane, with the position accumulated through
 * groups. The worker does not need the other layers, stamp or text metadata. */
export function floodInput(request: FloodRequest): FloodRequest {
  const { document, target, tool, paint } = request;
  const source = editablePlane(document, target, tool === 'fill');
  const common = { id: target.id, x: source.x, y: source.y, visible: true, locked: false,
    opacity: 255, blend: 'normal' as const, name: '' };
  const layer: Layer = target.mask
    ? { ...common, kind: 'group', children: [], mask: source.plane }
    : { ...common, kind: 'pixels', pixels: source.plane, bindings: source.bindings, alphaLocked: source.alphaLocked };
  return { ...request, document: { ...document, layers: [layer] }, paint: { ...paint, stamp: undefined } };
}

function changes(before: Plane | undefined, after: Plane | undefined): Blocks {
  const patches: Blocks = [];
  if (after && before !== after) after.blocks.forEach((bytes, i) => {
    if (before ? bytes !== before.blocks[i] : bytes.some(Boolean)) patches.push([i, bytes]);
  });
  return patches;
}

export function runFlood({ revision, document, target, tool, point, paint, secondary, selection }: FloodRequest): FloodResult {
  if (tool === 'wand') return { revision, tool, selection: magicWand(document, target, point) };
  const before = editablePlane(document, target);
  const stroke = new Stroke(document, target, paint, selection, false, secondary);
  stroke.fill(point);
  const after = editablePlane(stroke.finish(), target);
  return { revision, tool, pixels: changes(before.plane, after.plane), bindings: changes(before.bindings, after.bindings) };
}

function patch(source: Plane, edits: Blocks): Plane {
  if (!edits.length) return source;
  const blocks = source.blocks.slice();
  for (const [index, bytes] of edits) blocks[index] = bytes;
  return { ...source, blocks };
}

/** Merge only the worker's changed blocks into the original history state. */
export function mergeFill(doc: PixelDocument, target: LayerTarget, result: Extract<FloodResult, { tool: 'fill' }>) {
  if (!result.pixels.length && !result.bindings.length) return doc;
  const { plane: previous, bindings } = editablePlane(doc, target);
  return replacePlane(doc, target, patch(previous, result.pixels), result.bindings.length
    ? patch(bindings ?? plane(previous.width, previous.height), result.bindings) : bindings);
}
