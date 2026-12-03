import { initialPlayerSpriteId } from '../../../../shared/playerSprite';
import { planBackgroundVram, normalizeBackgroundSlotColors } from '../../../../shared/backgroundVramPlan';
import { ETypeScene, type ISceneSettings, type IScriptsElement } from '@/providers/contexts/interfaces/ISceneElement';
import { spriteHardwareShape } from '../../../../shared/sceneSpriteBudget';
import { AFFINE_TRANSFORM_EVENTS, collectBackgroundManipulations } from '../../../../shared/events/backgroundCompatibility';
import { transparentGbaTile, type LayerVramTiles } from './sceneVramTiles';

export interface SceneVramBudget { backgroundBytes: number; spriteBytes: number; backgroundLimit: number; spriteLimit: number; bpp?: 4 | 8; streamed?: boolean; residentBytes?: number }
export const emptySceneVramBudget = (): SceneVramBudget => ({ backgroundBytes: 0, spriteBytes: 0, backgroundLimit: 64 * 1024, spriteLimit: 32 * 1024 });
const blockBytes = 2048;
const blocks = (bytes: number) => Math.ceil(bytes / blockBytes) * blockBytes;

/** Share the build-time 4/8bpp and fixed-cache plan; retain conservative estimates until pixels are available. */
export function calculateSceneVram(scene: ISceneSettings, backgrounds: any[], sprites: any[], playerSpriteId?: string | null,
  distinctBackgroundTiles = new Map<string, number>(), renderedLayerTiles = new Map<number, number>(),
  renderedLayerGraphics = new Map<number, LayerVramTiles>(), reusableScripts: readonly any[] = []): SceneVramBudget {
  const spriteIds = (scene.actors ?? []).map(actor => actor.spriteId ?? actor.actorId).filter((id): id is string => Boolean(id));
  const player = initialPlayerSpriteId(scene, { playerSpriteId });
  if (player) spriteIds.push(player);
  const spriteBytes = spriteIds.reduce((total, id) => {
    const sprite = sprites.find(item => !item._deleted && item.id === id);
    if (!sprite) return total;
    const baseWidth = Number(sprite.playerFrameWidth) || 16, baseHeight = Number(sprite.playerFrameHeight) || 16;
    const frames = (sprite.playerAnimationStates ?? []).flatMap((state: any) => state.animations ?? []).flatMap((animation: any) => animation.canvasFrames ?? []);
    const width = Math.max(baseWidth, ...frames.map((frame: any) => Number(frame.width) || baseWidth));
    const height = Math.max(baseHeight, ...frames.map((frame: any) => Number(frame.height) || baseHeight));
    const [tileWidth, tileHeight] = spriteHardwareShape(width, height);
    return total + Math.ceil(width / tileWidth) * Math.ceil(height / tileHeight) * tileWidth * tileHeight / 2;
  }, 0);
  const isBitmapScene = scene.renderMode === 'direct_bitmap' || scene.sceneType === ETypeScene.LOGO || scene.sceneType === ETypeScene.POINTNCLICK;
  if (isBitmapScene) {
    const bitmapBytes = (backgroundId?: string | null) => {
      const background = backgrounds.find(item => !item._deleted && item.id === backgroundId);
      if (!background?.imageWidth || !background?.imageHeight) return 0;
      // The runtime paints into one fixed Mode 3 framebuffer, not a source-sized allocation.
      return 240 * 160 * 2;
    };
    const candidates = [scene.backgrounds?.find(layer => layer.layerId === 2)?.backgroundId];
    const visited = new Set<string>();
    const walk = (events: IScriptsElement[] | undefined) => events?.forEach(event => {
      if (visited.has(event.id)) return;
      visited.add(event.id);
      if (event.command === 'EVENT_CHANGE_LAYER' && (event.args as { layerId?: number })?.layerId === 2) candidates.push((event.args as { backgroundId?: string | null }).backgroundId);
      walk(event.children?.then);
      walk(event.children?.else);
    });
    walk(scene.script);
    scene.triggers?.forEach(trigger => { const item = trigger as typeof trigger & { script?: IScriptsElement[]; onEnterScript?: IScriptsElement[]; onLeaveScript?: IScriptsElement[] }; walk(item.script); walk(item.onEnterScript); walk(item.onLeaveScript); });
    walk(scene.playerHit1Script);
    walk(scene.playerHit2Script);
    walk(scene.playerHit3Script);
    Object.values(scene.eventGraphs ?? {}).forEach(graph => walk(graph.nodes));
    return { backgroundBytes: Math.max(0, ...candidates.map(bitmapBytes)), spriteBytes, backgroundLimit: 80 * 1024, spriteLimit: 16 * 1024 };
  }
  const activeLayers = (scene.backgrounds ?? []).filter(layer => layer.backgroundId || layer.tileMap?.some(row => row.some(tile => tile >= 0)));
  const transformed = collectBackgroundManipulations(scene, new Map(reusableScripts.map(script => [script.id, script]))).length > 0;
  if (activeLayers.length && !transformed && activeLayers.every(layer => !layer.paletteId && !(layer.tileMapCellOverrides?.length && !layer.tileMap) && renderedLayerGraphics.get(layer.layerId)?.cells)) {
    try {
      const normalized = normalizeBackgroundSlotColors(activeLayers.map(layer => {
        const graphic = renderedLayerGraphics.get(layer.layerId)!;
        return { width: graphic.width!, height: graphic.height!, cells: graphic.cells!, animations: graphic.animationGroups };
      }));
      const plan = planBackgroundVram(normalized.inputs, 0, normalized.bindings.map(binding => binding.marker));
      return { backgroundBytes: plan.backgroundBytes, spriteBytes, backgroundLimit: 64 * 1024, spriteLimit: 32 * 1024, bpp: plan.bpp, streamed: plan.streamed, residentBytes: plan.residentBytes };
    } catch { /* Palette reduction is still pending; retain the conservative indexed estimate. */ }
  }
  const graphics = new Set<string>();
  const sharedLayers: Array<{ keys: Set<string>; targets: number; bytes: number }> = [];
  const affineLayers = new Set(collectBackgroundManipulations(scene, new Map(reusableScripts.map(script => [script.id, script])))
    .filter(event => AFFINE_TRANSFORM_EVENTS.has(event.command)).map(event => Number(event.args?.layerId ?? 0)));
  let backgroundBytes = 0;
  const layers: NonNullable<ISceneSettings['backgrounds']> = scene.backgrounds?.length ? scene.backgrounds : scene.tileMap?.length ? [{ layerId: 0, tileMap: scene.tileMap, selectedTilesetId: scene.selectedTilesetId }] : [];
  for (const layer of layers) {
    const background = backgrounds.find(item => !item._deleted && item.id === layer.backgroundId);
    const painted = layer.tileMap?.some(row => row.some(tile => Number.isInteger(tile) && tile >= 0));
    const colored = layer.tilePaletteIds?.some(row => row.some(id => id && id !== '__original__'));
    const rendered = renderedLayerGraphics.get(layer.layerId);
    const animated = rendered ? rendered.animationTargets > 0 : scene.tileAnimations?.some(animation => animation.layerId === layer.layerId);
    const derived = painted || colored || animated;
    if (!background && !painted && !colored) continue;
    const width = derived ? scene.width : Number(background.imageWidth) || scene.width;
    const height = derived ? scene.height : Number(background.imageHeight) || scene.height;
    const columns = Math.ceil(width / 256) * 32, rows = Math.ceil(height / 256) * 32;
    // Big maps stream a 32x32 window; ordinary 64x64 maps occupy four blocks.
    const mapBytes = columns > 64 || rows > 64 ? blockBytes : columns * rows * 2;
    backgroundBytes += mapBytes;
    const graphicsKey = derived ? `layer:${layer.layerId}` : `background:${background.id}`;
    if (graphics.has(graphicsKey)) continue;
    graphics.add(graphicsKey);
    if (derived && rendered) {
      const keys = new Set(rendered.tileKeys);
      if (width % 256 || height % 256 || animated) keys.add(transparentGbaTile);
      const bytes = blocks(Math.max(1, keys.size + rendered.animationTargets) * 64);
      backgroundBytes += bytes;
      // Match the build's scene-owned regular layers. Independent palettes
      // and affine conversions cannot assume a common indexed tile table.
      if (!layer.paletteId && !affineLayers.has(layer.layerId)) sharedLayers.push({ keys, targets: rendered.animationTargets, bytes });
      continue;
    }
    let tileCount = derived ? renderedLayerTiles.get(layer.layerId) : distinctBackgroundTiles.get(background.id);
    if (tileCount === undefined) {
      const keys = new Set<string>();
      layer.tileMap?.forEach((row, y) => row.forEach((tile, x) => {
        if (tile >= 0) keys.add(`${layer.tileMapTilesetIds?.[y]?.[x] ?? layer.selectedTilesetId ?? scene.selectedTilesetId}:${tile}:${layer.tilePaletteIds?.[y]?.[x] ?? ''}`);
      }));
      tileCount = (background ? distinctBackgroundTiles.get(background.id) ?? Math.ceil(width / 8) * Math.ceil(height / 8) : 0) + keys.size + 1;
    }
    // Build padding can introduce the transparent tile; each tileset allocation is block-rounded.
    if (width % 256 || height % 256) tileCount++;
    backgroundBytes += blocks(Math.max(1, tileCount) * 64);
  }
  if (sharedLayers.length > 1 && !layers.some(layer => layer.paletteId)) {
    const keys = new Set(sharedLayers.flatMap(layer => [...layer.keys]));
    const count = keys.size + sharedLayers.reduce((total, layer) => total + layer.targets, 0);
    const separateBytes = sharedLayers.reduce((total, layer) => total + layer.bytes, 0);
    const sharedBytes = blocks(Math.max(1, count) * 64);
    if (count <= 1024 && sharedBytes < separateBytes) backgroundBytes -= separateBytes - sharedBytes;
  }
  return { backgroundBytes, spriteBytes, backgroundLimit: 64 * 1024, spriteLimit: 32 * 1024 };
}
