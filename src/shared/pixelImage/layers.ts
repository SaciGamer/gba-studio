import {
  type PixelDocument, type Layer, type Raster, type PaintLayer,
  checkDocumentSize, initialLayer, newId, walkLayers, editLayer, layerPosition, findLayer,
  layerPath, mapLayers, paintLayer,
} from './model';
import { compose, rasterInMode } from './compose';
import { assertDimensions, plane, PlaneWriter, readPixel, type Plane } from './surface';

export interface LayerTarget { id: string; mask?: boolean }
export function editablePlane(doc: PixelDocument, target: LayerTarget, check = true) {
  const layer = findLayer(doc, target.id);
  const { x, y, locked, visible } = layerPosition(doc.layers, target.id);
  if (!layer) throw new Error('pixelImage.missingLayer');
  if (check && locked) throw new Error('pixelImage.lockedLayer');
  if (check && !visible) throw new Error('pixelImage.hiddenLayer');
  if (target.mask && layer.mask) {
    return { layer, x, y, plane: layer.mask, bindings: undefined, alphaLocked: false };
  }
  if (layer.kind !== 'pixels' || target.mask) throw new Error('pixelImage.choosePaintLayer');
  if (check && layer.link) throw new Error('pixelImage.linkedLayer');
  if (check && layer.text) throw new Error('pixelImage.textLayer');
  return { layer, x, y, plane: layer.pixels, bindings: layer.bindings, alphaLocked: !!layer.alphaLocked };
}

export function replacePlane(doc: PixelDocument, target: LayerTarget, pixels: Plane, bindings?: Plane): PixelDocument {
  return editLayer(doc, target.id, layer => {
    if (target.mask) return layer.mask === pixels ? layer : { ...layer, mask: pixels };
    if (layer.kind !== 'pixels' || layer.pixels === pixels && layer.bindings === bindings) return layer;
    return { ...layer, pixels, bindings };
  });
}

function changeList(doc: PixelDocument, parent: string | undefined, change: (layers: Layer[]) => Layer[]): PixelDocument {
  if (!parent) {
    const layers = change(doc.layers);
    return layers === doc.layers ? doc : { ...doc, layers };
  }
  return editLayer(doc, parent, layer => {
    if (layer.kind !== 'group') return layer;
    const children = change(layer.children);
    return children === layer.children ? layer : { ...layer, children };
  });
}

function neighbours(doc: PixelDocument, id: string) {
  const path = layerPath(doc.layers, id), parent = path[path.length - 2];
  const list = parent?.kind === 'group' ? parent.children : doc.layers;
  const index = list.findIndex(child => child.id === id);
  if (index < 0) throw new Error('pixelImage.missingLayer');
  return { parent, index, list, layer: list[index] };
}

function validate(doc: PixelDocument) {
  checkDocumentSize(doc);
  return doc;
}

function canModify(doc: PixelDocument, id: string, deep = false) {
  const layer = findLayer(doc, id);
  if (!layer) throw new Error('pixelImage.missingLayer');
  if (layerPosition(doc.layers, id).locked || deep && [...walkLayers([layer])].some(l => l.locked))
    throw new Error('pixelImage.lockedLayer');
  return layer;
}

/** New layers live above the selection or at the top of a selected group. */
export function insertLayer(doc: PixelDocument, layer: Layer, above?: string): PixelDocument {
  const add = (list: Layer[], pos: number) => [...list.slice(0, pos), layer, ...list.slice(pos)];
  if (!above) return validate({ ...doc, layers: [...doc.layers, layer] });
  const info = neighbours(doc, above);
  const parent = info.layer.kind === 'group' ? info.layer : info.parent;
  if (parent) canModify(doc, parent.id);
  return validate(changeList(doc, parent?.id, list => add(list, info.layer.kind === 'group' ? list.length : info.index + 1)));
}

export function blankLayer(doc: PixelDocument, name: string): PaintLayer {
  return paintLayer(name, plane(doc.width, doc.height, doc.mode === 'rgba' ? 4 : 1));
}

export function duplicateLayer(doc: PixelDocument, id: string, name: string): PixelDocument {
  const { layer, index, parent } = neighbours(doc, id);
  if (parent) canModify(doc, parent.id);
  const clone = { ...mapLayers([layer], l => ({ ...l, id: newId() }))[0], name };
  return validate(changeList(doc, parent?.id, list => [...list.slice(0, index + 1), clone, ...list.slice(index + 1)]));
}

export function removeLayer(doc: PixelDocument, id: string) {
  canModify(doc, id, true);
  const { parent } = neighbours(doc, id);
  return validate(changeList(doc, parent?.id, list => list.filter(l => l.id !== id)));
}

export function reorderLayer(doc: PixelDocument, id: string, direction: 1 | -1): PixelDocument {
  canModify(doc, id);
  const { parent, index } = neighbours(doc, id);
  return changeList(doc, parent?.id, layers => {
    if (!layers[index + direction]) return layers;
    const result = layers.slice();
    result.splice(index + direction, 0, ...result.splice(index, 1));
    return result;
  });
}

/** Move after a sibling, or inside a group. Preserve world-space placement even across groups. */
export function moveLayer(doc: PixelDocument, id: string, destId: string, intoGroup = false): PixelDocument {
  if (id === destId) return doc;
  const source = canModify(doc, id);
  if (layerPath(doc.layers, destId).some(l => l.id === id)) throw new Error('pixelImage.linkCycle');
  const dest = neighbours(doc, destId);
  const to = intoGroup && dest.layer.kind === 'group' ? dest.layer : dest.parent;
  if (to) canModify(doc, to.id);
  const { parent } = neighbours(doc, id);
  const fromPos = layerPosition(doc.layers, id), toPos = to ? layerPosition(doc.layers, to.id) : { x: 0, y: 0 };
  const moved = { ...source, x: fromPos.x - toPos.x, y: fromPos.y - toPos.y };
  const removed = changeList(doc, parent?.id, layers => layers.filter(l => l.id !== id));
  return validate(changeList(removed, to?.id, list => {
    const pos = to === dest.layer ? list.length : list.findIndex(l => l.id === destId) + 1;
    return [...list.slice(0, pos), moved, ...list.slice(pos)];
  }));
}

export function groupLayer(doc: PixelDocument, id: string, name: string) {
  const child = canModify(doc, id);
  return validate(editLayer(doc, id, () => ({ ...initialLayer(name), kind: 'group', children: [child] })));
}

export function ungroupLayer(doc: PixelDocument, id: string) {
  const layer = canModify(doc, id);
  if (layer.kind !== 'group') return doc;
  const { parent, index } = neighbours(doc, id);
  return validate(changeList(doc, parent?.id, list => [
    ...list.slice(0, index),
    ...layer.children.map(child => ({
      ...child, x: child.x + layer.x, y: child.y + layer.y, visible: child.visible && layer.visible,
    })), ...list.slice(index + 1),
  ]));
}

export function positionLayer(doc: PixelDocument, id: string, x: number, y: number) {
  canModify(doc, id);
  return editLayer(doc, id, l => l.x === x && l.y === y ? l : { ...l, x, y });
}

function composedLayer(doc: PixelDocument, layers: Layer[], name: string) {
  const raster = rasterInMode(doc, compose({ ...doc, layers }));
  return paintLayer(name, raster.pixels, raster.bindings);
}

export function mergeDown(doc: PixelDocument, id: string) {
  const { index, parent, list } = neighbours(doc, id);
  if (!index) return doc;
  const top = canModify(doc, id, true), bottom = canModify(doc, list[index - 1].id, true);
  if (!top.visible || !bottom.visible) throw new Error('pixelImage.hiddenLayer');
  const merged = composedLayer(doc, [bottom, top], bottom.name);
  return validate(changeList(doc, parent?.id, items => [...items.slice(0, index - 1), merged, ...items.slice(index + 1)]));
}

export function mergeVisible(doc: PixelDocument, name: string) {
  for (const layer of doc.layers) if (layer.visible) canModify(doc, layer.id, true);
  return validate({ ...doc, layers: [...doc.layers.filter(layer => !layer.visible), composedLayer(doc, doc.layers, name)] });
}

export function rasterizeLayer(doc: PixelDocument, id: string): PixelDocument {
  const layer = canModify(doc, id);
  if (layer.kind !== 'pixels' || !layer.link && !layer.text) return doc;
  return editLayer(doc, id, () => ({ ...layer, text: undefined, link: undefined }));
}

export function maskAction(doc: PixelDocument, id: string, action: 'add' | 'invert' | 'toggle' | 'remove') {
  canModify(doc, id);
  return validate(editLayer(doc, id, l => {
    const size = l.kind === 'pixels' ? l.pixels : doc;
    if (action === 'add') return l.mask ? l : { ...l, mask: plane(size.width, size.height, 1, 255), maskDisabled: false };
    if (!l.mask) return l;
    if (action === 'remove') return { ...l, mask: undefined, maskDisabled: undefined };
    if (action === 'toggle') return { ...l, maskDisabled: !l.maskDisabled };
    const mask = { ...l.mask, blocks: l.mask.blocks.map(block => block.map(v => 255 - v)) };
    return { ...l, mask };
  }));
}

export function resizePlane(src: Plane, width: number, height: number, scale: boolean, x = 0, y = 0, fill = 0): Plane {
  if (src.width === width && src.height === height && x === 0 && y === 0) return src;
  const writer = new PlaneWriter(plane(width, height, src.channels, fill));
  for (let dy = 0; dy < height; dy++) {
    const sy = scale ? Math.floor(dy * src.height / height) : dy - y;
    if (sy < 0 || sy >= src.height) continue;
    for (let dx = 0; dx < width; dx++) {
      const sx = scale ? Math.floor(dx * src.width / width) : dx - x;
      if (sx >= 0 && sx < src.width) writer.set(dx, dy, readPixel(src, sx, sy));
    }
  }
  return writer.finish();
}

/** Canvas changes place old content using an explicit anchor; scaling is integer-sampled. */
export function resizeDocument(doc: PixelDocument, width: number, height: number, scale: boolean, anchorX = 0, anchorY = 0): PixelDocument {
  assertDimensions(width, height);
  if (width === doc.width && height === doc.height) return doc;
  const dx = Math.round((width - doc.width) * anchorX), dy = Math.round((height - doc.height) * anchorY);
  const rx = width / doc.width, ry = height / doc.height;
  const resized = (p: Plane, fill = 0) => {
    if (scale) return resizePlane(p, Math.max(1, Math.round(p.width * rx)), Math.max(1, Math.round(p.height * ry)), true);
    return resizePlane(p, width, height, false, dx, dy, fill);
  };
  const layers = mapLayers(doc.layers, layer => {
    const mask = layer.mask ? resized(layer.mask, 255) : undefined;
    const x = scale ? Math.round(layer.x * rx) : layer.x;
    const y = scale ? Math.round(layer.y * ry) : layer.y;
    if (layer.kind === 'group') return { ...layer, x, y, mask };
    if (layer.text || layer.link) {
      // Retain the original source size and editability for a canvas change.
      if (scale) throw new Error('pixelImage.rasterizeFirst');
      return { ...layer, x: x + dx, y: y + dy };
    }
    return { ...layer, x, y, mask, pixels: resized(layer.pixels), bindings: layer.bindings && resized(layer.bindings) };
  });
  return validate({ ...doc, width, height, layers });
}

export function layerRaster(doc: PixelDocument, layer: PaintLayer): Raster {
  return { width: layer.pixels.width, height: layer.pixels.height, mode: doc.mode, palette: doc.palette,
    pixels: layer.pixels, bindings: layer.bindings };
}
