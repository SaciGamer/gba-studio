import { addGbaColors } from './gbaColorCount';
import { addPixelTiles } from './tileCount';
import { collectGbaTileCells, collectGbaCellKeys, identifySlotVramTile } from './sceneVramTiles';
import type { SceneColorBudget } from './sceneColorBudgets';

type Raster = { width: number; height: number; data: Uint8ClampedArray };
export type LayerTileAnimation<Image> = { frames: Image[]; targets: number; groups?: Array<{ targets: number[]; frames: Image[] }> };
export type SceneLayerBudgetPalettes = {
  grid: number;
  idsByLayer: Map<number, ReadonlyArray<ReadonlyArray<string | null | undefined>> | undefined>;
  slots: Map<string, { slot: number; colors: readonly string[] }>;
};
export type SceneLayerBudgetRequest = {
  layers: Array<{ layerId: number; image: Raster; animation?: LayerTileAnimation<Raster> }>;
  palettes: SceneLayerBudgetPalettes;
};
export type SceneLayerBudgetResponse = { budget: SceneColorBudget } | { error: string };

self.onmessage = ({ data }: MessageEvent<SceneLayerBudgetRequest>) => {
  try { self.postMessage({ budget: calculateBudget(data) } satisfies SceneLayerBudgetResponse); }
  catch (error) { self.postMessage({ error: error instanceof Error ? error.message : String(error) } satisfies SceneLayerBudgetResponse); }
};

function calculateBudget({ layers, palettes }: SceneLayerBudgetRequest): SceneColorBudget {
  const colors = new Set<number>();
  const slotTileKeys = new Map<string, Map<string, string>>();
  const identifyTile = (layerId: number, x: number, y: number, key: string) => {
    const id = palettes.idsByLayer.get(layerId)?.[Math.floor(y / palettes.grid)]?.[Math.floor(x / palettes.grid)];
    const palette = id ? palettes.slots.get(id) : undefined;
    if (!id || !palette) return key;
    let keys = slotTileKeys.get(id);
    if (!keys) { keys = new Map(); slotTileKeys.set(id, keys); }
    let identified = keys.get(key);
    if (identified === undefined) {
      identified = identifySlotVramTile(key, palette.slot, palette.colors);
      keys.set(key, identified);
    }
    return identified;
  };

  const contributions = layers.map(({ layerId, image: { width, height, data }, animation }) => {
    const local = new Set<number>();
    addGbaColors(data, local);
    const tiles = new Set<string>();
    addPixelTiles(data, width, height, tiles);
    const rawCells = collectGbaTileCells(data, width, height);
    const columns = Math.ceil(width / 256) * 32;
    const authoredColumns = Math.ceil(width / 8);
    const authoredRows = Math.ceil(height / 8);
    // Screen-block padding is omitted from the authored tile count.
    const vramKeys = collectGbaCellKeys(rawCells.filter((_key, at) => at % columns < authoredColumns && Math.floor(at / columns) < authoredRows));
    const frameKeys = new Map<Raster, string>();
    for (const frame of animation?.frames ?? []) {
      const keys = collectGbaTileCells(frame.data, frame.width, frame.height, false);
      collectGbaCellKeys(keys, vramKeys);
      addGbaColors(frame.data, local);
      frameKeys.set(frame, keys[0]);
    }
    const before = colors.size;
    local.forEach(color => colors.add(color));
    const cells = rawCells.map((key, at) => identifyTile(layerId, at % columns * 8, Math.floor(at / columns) * 8, key));
    const animationGroups = animation?.groups?.map(group => ({
      targets: group.targets.map(cell => Math.floor(cell / authoredColumns) * columns + cell % authoredColumns),
      frames: group.frames.map(frame => identifyTile(layerId, group.targets[0] % authoredColumns * 8,
        Math.floor(group.targets[0] / authoredColumns) * 8, frameKeys.get(frame)!)),
    }));
    return { layerId, colors: local.size, added: colors.size - before, cumulative: colors.size, tileCount: tiles.size,
      vramTiles: { tileKeys: [...vramKeys.values()], animationTargets: animation?.targets ?? 0,
        cells, width: columns, height: Math.ceil(height / 256) * 32, animationGroups } };
  });
  return { total: colors.size, colors: [...colors].sort((a, b) => a - b), layers: contributions };
}
