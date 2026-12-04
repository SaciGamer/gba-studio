import type { ISceneSettings } from '@/providers/contexts/interfaces/ISceneElement';

/** Keep tile data and indexed cell attributes at the same row/column on resize. */
export function resizeSceneTileMaps(scene: ISceneSettings, width: number, height: number): ISceneSettings {
  if (scene.width === width && scene.height === height) return scene;
  const grid = scene.gridSize ?? 8;
  const previousColumns = Math.max(1, Math.ceil(scene.width / grid));
  const columns = Math.ceil(width / grid), rows = Math.ceil(height / grid);
  const resize = <T,>(map: T[][], empty: T, mapColumns = columns, mapRows = rows): T[][] =>
    Array.from({ length: mapRows }, (_, row) => Array.from({ length: mapColumns }, (_, col) => map[row]?.[col] ?? empty));
  return {
    ...scene, width, height, _saved: false,
    ...(scene.tileMap ? { tileMap: resize(scene.tileMap, -1) } : {}),
    backgrounds: scene.backgrounds?.map(layer => ({
      ...layer,
      ...(layer.tileMap ? { tileMap: resize(layer.tileMap, -1) } : {}),
      ...(layer.tileMapTilesetIds ? { tileMapTilesetIds: resize(layer.tileMapTilesetIds, null) } : {}),
      ...(layer.tilePaletteIds ? { tilePaletteIds: resize(layer.tilePaletteIds, null) } : {}),
      ...(layer.autoTileMap ? { autoTileMap: resize(layer.autoTileMap, -1, Math.ceil(width / 8), Math.ceil(height / 8)) } : {}),
      ...(layer.tileMapCellOverrides ? { tileMapCellOverrides: layer.tileMapCellOverrides.flatMap(cell => {
        if (!Number.isInteger(cell.index) || cell.index < 0) return [];
        const row = Math.floor(cell.index / previousColumns), col = cell.index % previousColumns;
        return row < rows && col < columns ? [{ ...cell, index: row * columns + col }] : [];
      }) } : {}),
    })),
  };
}
