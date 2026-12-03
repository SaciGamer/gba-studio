import type { ISceneSettings } from '@/providers/contexts/interfaces/ISceneElement';
import { BG_SLOT_ID_BASE } from '../../../../shared/backgroundVramPlan';

/** Keep default-palette identity separate from identical colors in original art. */
export function identifySlotVramTile(key: string, slot: number, colors: readonly string[]): string {
  const palette = colors.map(hex => {
    const value = Number.parseInt(hex.replace('#', ''), 16);
    return Math.round((value >> 16 & 255) * 31 / 255) | Math.round((value >> 8 & 255) * 31 / 255) << 5 | Math.round((value & 255) * 31 / 255) << 10;
  });
  return Array.from(key, pixel => {
    const value = pixel.charCodeAt(0);
    if (value === 0x8000) return pixel;
    let selected = 1, distance = Infinity;
    for (let index = 1; index < Math.min(16, palette.length); index++) {
      let current = 0;
      for (let axis = 0; axis < 3; axis++) current += ((value >> axis * 5 & 31) - (palette[index] >> axis * 5 & 31)) ** 2;
      if (current < distance) { distance = current; selected = index; }
    }
    return String.fromCharCode(BG_SLOT_ID_BASE + slot * 16 + selected);
  }).join('');
}

/** Indexed backgrounds store RGB555 colors; index zero is transparent. */
export const transparentGbaTile = String.fromCharCode(0x8000).repeat(64);
export interface LayerVramTiles { tileKeys: string[]; animationTargets: number; cells?: string[]; width?: number; height?: number; animationGroups?: Array<{ targets: number[]; frames: string[] }> }

/** Count the same painted destinations and palette variants as animation preparation. */
export async function collectAnimationVramTiles(scene: ISceneSettings,
  sourceFor: (id: string, palette: string) => Promise<HTMLCanvasElement | HTMLImageElement | null>) {
  const result = new Map<number, { frames: HTMLCanvasElement[]; targets: number; groups: Array<{ targets: number[]; frames: HTMLCanvasElement[] }> }>();
  const grid = scene.gridSize === 16 ? 16 : 8;
  for (const animation of scene.tileAnimations ?? []) {
    const layer = scene.backgrounds?.find(layer => layer.layerId === animation.layerId);
    if (!layer) continue;
    const targetId = animation.targetTilesetId || layer.selectedTilesetId || layer.backgroundId || scene.selectedTilesetId;
    if (!targetId) continue;
    const target = await sourceFor(targetId, '');
    if (!target || target.width < 8 || target.height < 8 || !Number.isInteger(animation.targetTileIndex) || animation.targetTileIndex < 0) continue;
    const sourceX = animation.targetTileIndex % Math.floor(target.width / 8) * 8;
    const sourceY = Math.floor(animation.targetTileIndex / Math.floor(target.width / 8)) * 8;
    const palettes = new Set<string>();
    const positions = new Map<string, number[]>();
    const add = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= scene.width || y >= scene.height) return;
      const palette = layer.tilePaletteIds?.[Math.floor(y / grid)]?.[Math.floor(x / grid)];
      const key = palette && palette !== '__original__' ? palette : '';
      palettes.add(key);
      const cells = positions.get(key) ?? []; cells.push(Math.floor(y / 8) * Math.ceil(scene.width / 8) + Math.floor(x / 8)); positions.set(key, cells);
    };
    if (targetId === layer.backgroundId && sourceX < scene.width && sourceY < scene.height &&
      !(Number(layer.tileMap?.[Math.floor(sourceY / grid)]?.[Math.floor(sourceX / grid)] ?? -1) >= 0)) add(sourceX, sourceY);
    if (targetId !== layer.backgroundId) layer.tileMap?.forEach((row, y) => row.forEach((tile, x) => {
      if (!Number.isInteger(tile) || tile < 0 || (layer.tileMapTilesetIds?.[y]?.[x] ?? layer.selectedTilesetId ?? scene.selectedTilesetId) !== targetId) return;
      const columns = Math.floor(target.width / grid);
      const left = tile % columns * grid, top = Math.floor(tile / columns) * grid;
      if (sourceX >= left && sourceX < left + grid && sourceY >= top && sourceY < top + grid)
        add(x * grid + sourceX - left, y * grid + sourceY - top);
    }));
    if (!palettes.size) continue;
    const data = result.get(layer.layerId) ?? { frames: [], targets: 0, groups: [] };
    const groups = new Map([...palettes].map(palette => [palette, { targets: positions.get(palette) ?? [], frames: [] as HTMLCanvasElement[] }]));
    data.targets += palettes.size;
    for (const palette of palettes) for (const [index, tile] of animation.frameTileIndices.entries()) {
      const source = await sourceFor(animation.frameTilesetIds?.[index] || targetId, palette);
      if (!source || source.width < 8 || source.height < 8 || tile < 0) continue;
      const columns = Math.floor(source.width / 8);
      const frame = document.createElement('canvas');
      frame.width = frame.height = 8;
      frame.getContext('2d')?.drawImage(source, tile % columns * 8, Math.floor(tile / columns) * 8, 8, 8, 0, 0, 8, 8);
      data.frames.push(frame);
      groups.get(palette)!.frames.push(frame);
    }
    data.groups.push(...groups.values());
    result.set(layer.layerId, data);
  }
  return result;
}

/** Keep the first orientation, as Grit does when reducing a layer's flipped tiles. */
export function collectGbaTileKeys(pixels: ArrayLike<number>, width: number, height: number, tiles = new Map<string, string>()): Map<string, string> {
  return collectGbaCellKeys(collectGbaTileCells(pixels, width, height, false), tiles);
}

/** Repeated cells share graphics: only calculate flip variants once per graphic. */
export function collectGbaCellKeys(cells: Iterable<string>, tiles = new Map<string, string>()): Map<string, string> {
  for (const original of new Set(cells)) {
    const values = Array.from(original, pixel => pixel.charCodeAt(0));
    const variants = [original];
    for (const [flipX, flipY] of [[true, false], [false, true], [true, true]]) {
      variants.push(String.fromCharCode(...values.map((_, index) => values[(flipY ? 7 - (index >> 3) : index >> 3) * 8 + (flipX ? 7 - (index & 7) : index & 7)])));
    }
    const key = variants.sort()[0];
    if (!tiles.has(key)) tiles.set(key, original);
  }
  return tiles;
}

/** Preserve cell positions for camera-window VRAM planning, including transparent padding. */
export function collectGbaTileCells(pixels: ArrayLike<number>, width: number, height: number, padToScreenBlocks = true): string[] {
  const columns = padToScreenBlocks ? Math.ceil(width / 256) * 32 : Math.ceil(width / 8), rows = padToScreenBlocks ? Math.ceil(height / 256) * 32 : Math.ceil(height / 8);
  const converted = new Uint16Array(width * height);
  for (let at = 0; at < converted.length; at++) {
    const source = at * 4;
    converted[at] = !pixels[source + 3] ? 0x8000 : gbaChannel[pixels[source]] | gbaChannel[pixels[source + 1]] << 5 | gbaChannel[pixels[source + 2]] << 10;
  }
  const cells: string[] = [];
  const values = new Uint16Array(64);
  for (let top = 0; top < rows * 8; top += 8) for (let left = 0; left < columns * 8; left += 8) {
    if (top >= height || left >= width) { cells.push(transparentGbaTile); continue; }
    values.fill(0x8000);
    for (let y = 0; y < Math.min(8, height - top); y++) {
      const at = (top + y) * width + left;
      values.set(converted.subarray(at, at + Math.min(8, width - left)), y * 8);
    }
    cells.push(String.fromCharCode(...values));
  }
  return cells;
}

const gbaChannel = Uint8Array.from({ length: 256 }, (_, value) => Math.round(value * 31 / 255));
