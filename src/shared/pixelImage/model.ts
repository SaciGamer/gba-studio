import type { ImageAssetFolder } from '../imageAssetIdentity';
import type { ImagePaletteTreatment } from '../imagePaletteTreatment';
import { assertDimensions, MAX_DOCUMENT_BYTES, plane, storageBytes, type Plane } from './surface';

export const IMAGE_FORMAT = 'gbaimage';
export const IMAGE_VERSION = 1;
export const MAX_LAYERS = 128;
export const MAX_DEPTH = 12;
export const MODES = ['indexed16', 'indexed256', 'rgba'] as const;
export type PixelMode = typeof MODES[number];
export const PROFILES = ['indexed16', 'indexed256', 'direct', 'cover'] as const;
export type OutputProfile = typeof PROFILES[number];
export const BLENDS = ['normal', 'multiply', 'screen', 'overlay'] as const;
export type Blend = typeof BLENDS[number];
export const FONT_PROFILES = ['fixed8x8', 'fixed8x16', 'variable8x8', 'variable8x16', 'variable16x16'] as const;
export type FontProfile = typeof FONT_PROFILES[number];

export interface Raster {
  width: number;
  height: number;
  mode: PixelMode;
  palette: number[];
  pixels: Plane;
  /** 0 means unbound. Otherwise this is a direct-color pixel bound to a palette entry. */
  bindings?: Plane;
}

export type GlyphSource = { kind: 'project'; profile: FontProfile; assetId?: string }
  | { kind: 'system'; family: string; style: 'normal' | 'bold' | 'italic' | 'bold italic' };

export interface LayerText {
  value: string;
  font: GlyphSource;
  size: number;
  align: 'left' | 'center' | 'right';
  smooth: boolean;
  color: number;
  /** Saved source signature, for detecting substituted fonts without rerasterizing during build. */
  signature?: string;
}

export interface LayerLink {
  /** Relative project identity, or a path selected by the user. A path alone never grants access. */
  assetId?: string;
  path?: string;
  mapping?: 'indices' | 'match' | 'insert';
  name: string;
  fingerprint: string;
}

interface LayerBase {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  x: number;
  y: number;
  opacity: number;
  blend: Blend;
  mask?: Plane;
  maskDisabled?: boolean;
}

export interface PaintLayer extends LayerBase {
  kind: 'pixels';
  /** Embedded pixels are also the portable last known good version of a linked or text layer. */
  pixels: Plane;
  bindings?: Plane;
  alphaLocked?: boolean;
  link?: LayerLink;
  text?: LayerText;
}

export interface LayerGroup extends LayerBase {
  kind: 'group';
  children: Layer[];
}

export type Layer = PaintLayer | LayerGroup;
export interface PaletteLink { paletteId: string; start: number }
export interface Grid { width: number; height: number; x: number; y: number }

export interface PixelDocument {
  format: typeof IMAGE_FORMAT;
  version: typeof IMAGE_VERSION;
  assetId: string;
  width: number;
  height: number;
  mode: PixelMode;
  outputProfile: OutputProfile;
  backdrop: number;
  palette: number[];
  transparentIndex: 0;
  paletteLinks: PaletteLink[];
  layers: Layer[];
  grid?: Grid;
  fontProfile?: FontProfile;
}

export interface ImageRecipe {
  name: string;
  folder: ImageAssetFolder;
  width: number;
  height: number;
  mode: PixelMode;
  outputProfile: OutputProfile;
  grid: Grid;
  fontProfile?: FontProfile;
  palette?: number[];
  paletteLinks?: PaletteLink[];
  backdrop?: number;
  fill?: number;
}

export interface OutputOptions {
  treatment?: ImagePaletteTreatment;
  /** The RGB fallback for direct bitmaps lives on the document. */
  preserveColor?: boolean;
}

export const defaultColors = [
  0xff00ff, 0x1c1b32, 0x473257, 0x835578, 0xcd7180, 0xffad71, 0xffe89a, 0xfff9e4,
  0x83e0bc, 0x3da483, 0x256277, 0x233958, 0x5263a6, 0x799cdb, 0xaddded, 0xdfe7f8,
];

export const newId = () => globalThis.crypto.randomUUID();

export function defaultProfile(folder: ImageAssetFolder): OutputProfile {
  switch (folder) {
    case 'backgrounds-hd': return 'direct';
    case 'cartridge': return 'cover';
    case 'backgrounds': case 'tilesets': case 'auto-tiles': return 'indexed256';
    default: return 'indexed16';
  }
}

export function profileForRaster(folder: ImageAssetFolder, mode: PixelMode): OutputProfile {
  return folder === 'backgrounds-hd' || folder === 'cartridge' || mode === 'rgba' ? defaultProfile(folder) : mode;
}

export function initialLayer(name: string): LayerBase {
  return { id: newId(), name, visible: true, locked: false, x: 0, y: 0, opacity: 255, blend: 'normal' };
}

export function paintLayer(name: string, pixels: Plane, bindings?: Plane): PaintLayer {
  return { ...initialLayer(name), kind: 'pixels', pixels, ...(bindings ? { bindings } : {}) };
}

export function createDocument(recipe: ImageRecipe, layerName: string, assetId: string = newId()): PixelDocument {
  const { width, height, mode, grid, fontProfile, outputProfile, backdrop = 0, palette = defaultColors, fill = 0 } = recipe;
  assertDimensions(width, height);
  return {
    format: IMAGE_FORMAT, version: IMAGE_VERSION, assetId, width, height, mode, outputProfile, backdrop,
    palette: palette.slice(), transparentIndex: 0, paletteLinks: recipe.paletteLinks ?? [],
    layers: [paintLayer(layerName, plane(width, height, mode === 'rgba' ? 4 : 1, fill))],
    grid, ...(fontProfile ? { fontProfile } : {}),
  };
}

export function documentFromRaster(raster: Raster, assetId: string, folder: ImageAssetFolder, name: string): PixelDocument {
  const { width, height, mode, palette, pixels, bindings } = raster;
  return {
    format: IMAGE_FORMAT, version: IMAGE_VERSION, assetId, width, height, mode,
    outputProfile: profileForRaster(folder, mode), backdrop: 0,
    palette: palette.length ? palette : defaultColors.slice(), transparentIndex: 0, paletteLinks: [],
    layers: [paintLayer(name, pixels, bindings)],
  };
}

export function* walkLayers(layers: readonly Layer[]): Generator<Layer> {
  for (const layer of layers) {
    yield layer;
    if (layer.kind === 'group') yield* walkLayers(layer.children);
  }
}

export function findLayer(document: PixelDocument, id: string): Layer | undefined {
  for (const layer of walkLayers(document.layers)) if (layer.id === id) return layer;
}

export function layerPath(layers: Layer[], id: string): Layer[] {
  for (const layer of layers) {
    if (layer.id === id) return [layer];
    if (layer.kind === 'group') {
      const path = layerPath(layer.children, id);
      if (path.length) return [layer, ...path];
    }
  }
  return [];
}

export function layerPosition(layers: Layer[], id: string) {
  return layerPath(layers, id).reduce((pos, l) =>
    ({ x: pos.x + l.x, y: pos.y + l.y, locked: pos.locked || l.locked, visible: pos.visible && l.visible }),
    { x: 0, y: 0, locked: false, visible: true });
}

/** Preserve object identity for untouched subtrees. */
export function mapLayers(layers: Layer[], visit: (layer: Layer) => Layer): Layer[] {
  let next: Layer[] | undefined;
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    let current = layer;
    if (layer.kind === 'group') {
      const children = mapLayers(layer.children, visit);
      if (children !== layer.children) current = { ...layer, children };
    }
    const edited = visit(current);
    if (edited !== layer) {
      next ??= layers.slice();
      next[i] = edited;
    }
  }
  return next ?? layers;
}

export function editLayer(doc: PixelDocument, id: string, change: (layer: Layer) => Layer): PixelDocument {
  const layers = mapLayers(doc.layers, layer => layer.id === id ? change(layer) : layer);
  return layers === doc.layers ? doc : { ...doc, layers };
}

export function copyDocument(doc: PixelDocument, assetId: string = newId()): PixelDocument {
  return { ...doc, assetId, layers: mapLayers(doc.layers, layer => ({ ...layer, id: newId() })) };
}

export function planeBytes(p: Plane | undefined): number {
  return p ? storageBytes(p.width, p.height, p.channels) : 0;
}

export function documentBytes(layers: Layer[]): number {
  let bytes = 0;
  for (const layer of walkLayers(layers)) {
    bytes += planeBytes(layer.mask);
    if (layer.kind === 'pixels') bytes += planeBytes(layer.pixels) + planeBytes(layer.bindings);
  }
  return bytes;
}

export function checkDocumentSize(doc: PixelDocument): void {
  assertDimensions(doc.width, doc.height);
  let count = 0, paints = 0;
  function visit(layers: Layer[], depth: number) {
    if (depth > MAX_DEPTH) throw new RangeError('pixelImage.depth');
    for (const layer of layers) {
      if (++count > MAX_LAYERS) throw new RangeError('pixelImage.layersLimit');
      if (layer.kind === 'group') visit(layer.children, depth + 1);
      else paints++;
    }
  }
  visit(doc.layers, 1);
  if (!paints) throw new Error('pixelImage.lastLayer');
  if (documentBytes(doc.layers) > MAX_DOCUMENT_BYTES) throw new RangeError('pixelImage.memoryLimit');
}
