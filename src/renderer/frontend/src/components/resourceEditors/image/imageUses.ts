import type { ISceneSettings, IBackgroundElement } from '@/providers/contexts/interfaces/ISceneElement';
import type { IBackgroundSettings } from '@/providers/contexts/interfaces/IBackgroundElement';
import type { ISpriteSettings } from '@/providers/contexts/interfaces/ISpriteElement';
import type { IMainSettings, ISpriteAnimation } from '@/providers/contexts/interfaces/ISettingElement';
import { imageAssetStem, imageAssetSymbol, type ImageAssetIdentity } from '../../../../../../shared/imageAssetIdentity';
import { layoutChanged, type ImageConsumerRemap, type ImageRevision } from '../../../../../../shared/pixelImage/contracts';
import { profileFields, validDimensions } from '../../../../../../shared/pixelImage/requirements';
import { newId, walkLayers } from '../../../../../../shared/pixelImage/model';
import type { ImageSession } from './ImageSession';

interface Consumers {
  scenes: ISceneSettings[];
  spriteResources: ISpriteSettings[];
  backgrounds: IBackgroundSettings[];
  settings: IMainSettings;
  project?: { cartridgeImage?: string | null } | null;
}

export interface Resize {
  width: number;
  height: number;
  scale: boolean;
  anchorX: number;
  anchorY: number;
}

function references(image: ImageRevision, original?: ImageAssetIdentity) {
  const names = [image.filename, original?.filename, original?.sourceFilename, original?.originalFilename,
    ...(original?.aliases ?? [])].filter((n): n is string => !!n);
  const keys = new Set([image.document.assetId, ...names, ...names.map(imageAssetStem), ...names.map(imageAssetSymbol)]
    .map(name => name.toLowerCase()));
  return (id?: string | null) => !!id && keys.has(id.toLowerCase().replace(/^auto-tile:/, ''));
}

function needsCopy(): never { throw new Error('pixelImage.resizeConflict'); }

/** Maps source coordinates, including the 8px subdivisions of mixed autotile sets. */
export function mapCell(index: number, oldWidth: number, resize: Resize, dx: number, dy: number,
  cellWidth: number, cellHeight = cellWidth, max = Number.MAX_SAFE_INTEGER) {
  if (index < 0) return index;
  const before = Math.floor(oldWidth / cellWidth);
  if (!before || resize.scale || dx % cellWidth || dy % cellHeight) return needsCopy();
  const x = (index % before) * cellWidth + dx;
  const y = Math.floor(index / before) * cellHeight + dy;
  if (x < 0 || y < 0 || x + cellWidth > resize.width || y + cellHeight > resize.height) return needsCopy();
  const result = y / cellHeight * Math.floor(resize.width / cellWidth) + x / cellWidth;
  if (result > max) return needsCopy();
  return result;
}

export function imageUses(image: ImageRevision, original: ImageAssetIdentity | undefined, data: Consumers) {
  const { folder } = image;
  const matches = references(image, original);
  const sprites = data.spriteResources.filter(sprite => !sprite._deleted && (sprite.sourceFolder ?? 'sprites') === folder &&
    matches(sprite.filename));
  const backgrounds = data.backgrounds.filter(bg => !bg._deleted && (bg.hd ? 'backgrounds-hd' : 'backgrounds') === folder &&
    matches(bg.filename ?? bg.name));
  const isTileset = folder === 'tilesets' || folder === 'auto-tiles';
  const tile = (id?: string | null) => isTileset && matches(id) && (folder === 'auto-tiles' || !id?.startsWith('auto-tile:'));
  const fields = folder === 'fonts' ? Object.values(profileFields) :
    folder === 'ui' ? ['uiFrameImage', 'uiCursorImage', 'uiDialoguePauseImage'] :
    folder === 'cartridge' ? ['cartridgeImage'] : [];
  const settings = fields.filter(field => matches(field === 'cartridgeImage'
    ? data.project?.cartridgeImage : data.settings[field as keyof IMainSettings] as string));
  const slots = folder === 'auto-tiles' ? data.settings.autoTileSlots?.filter(slot => matches(slot.autoTileId)) ?? [] : [];
  const affected = data.scenes.filter(scene => !scene._deleted && (
    tile(scene.selectedTilesetId) || tile(scene.tileseId) ||
    folder === 'auto-tiles' && scene.autoTileSlots?.some(slot => matches(slot.autoTileId)) ||
    scene.backgrounds?.some(layer =>
      backgrounds.some(bg => layer.backgroundId === bg.id) ||
      tile(layer.selectedTilesetId) || layer.tileMapTilesetIds?.some(row => row.some(tile))) ||
    scene.tileAnimations?.some(animation => tile(animation.targetTilesetId) || animation.frameTilesetIds?.some(tile)) ||
    sprites.some(sprite => scene.playerSpriteId === sprite.id || scene.actors?.some(actor => actor.spriteId === sprite.id))
  ));
  const names = [...sprites, ...backgrounds, ...affected].map(item => item.name);
  for (const slot of slots) names.push(slot.name || slot.autoTileId!);
  return { sprites, backgrounds, settings, slots, affected, names, tile, matches, isTileset,
    count: names.length + settings.length };
}

export type Usage = ReturnType<typeof imageUses>;

export function resizeLayout(image: ImageRevision, resize: Resize): NonNullable<ImageRevision['layout']> {
  const { width, height, scale, anchorX, anchorY } = resize;
  const { document: doc, layout } = image;
  const problem = validDimensions(image.folder, width, height, doc.fontProfile);
  if (problem) throw new Error('pixelImage.' + problem);
  if (scale && [...walkLayers(doc.layers)].some(l => l.kind === 'pixels' && (l.text || l.link)))
    throw new Error('pixelImage.rasterizeFirst');
  return {
    x: (layout?.x ?? 0) + (scale ? 0 : Math.round((width - doc.width) * anchorX)),
    y: (layout?.y ?? 0) + (scale ? 0 : Math.round((height - doc.height) * anchorY)),
    scaled: scale ? newId() : layout?.scaled,
  };
}

/** Always remap from the published sheet, never from an intermediate draft.
 * The consumer lists may have changed while the image panel was closed. */
export function remapConsumers(before: ImageRevision, after: ImageRevision, usage: Usage, data: Consumers): Consumers {
  const doc = before.document;
  const { matches, tile, affected } = usage;
  const { width, height } = after.document;
  const scale = before.layout?.scaled !== after.layout?.scaled;
  const dx = (after.layout?.x ?? 0) - (before.layout?.x ?? 0);
  const dy = (after.layout?.y ?? 0) - (before.layout?.y ?? 0);
  const resized = width !== doc.width || height !== doc.height || !!dx || !!dy || scale;
  const resize = { width, height, scale, anchorX: 0, anchorY: 0 };
  const map = (index: number, size = 8, max?: number) => mapCell(index, doc.width, resize, dx, dy, size, size, max);
  const sprites = data.spriteResources.map(sprite => {
    if (!usage.sprites.includes(sprite)) return sprite;
    if (!resized) return { ...sprite, filename: after.filename, _saved: false };
    const update = (animation: ISpriteAnimation) => {
      const frames = animation.frames?.map(value => mapCell(value, doc.width, resize, dx, dy,
        sprite.playerFrameWidth || 16, sprite.playerFrameHeight || 16));
      const canvasFrames = animation.canvasFrames?.map(frame => ({
        ...frame,
        pieces: frame.pieces.map(piece => {
          const sourceX = piece.sourceX + dx, sourceY = piece.sourceY + dy;
          if (scale || sourceX < 0 || sourceY < 0 || sourceX + piece.width > width || sourceY + piece.height > height)
            return needsCopy();
          return { ...piece, sourceX, sourceY };
        }),
      }));
      return { ...animation, frames, canvasFrames };
    };
    return { ...sprite, filename: after.filename, imageWidth: width, imageHeight: height, _saved: false,
      playerAnimations: sprite.playerAnimations?.map(update),
      playerAnimationStates: sprite.playerAnimationStates?.map(state => ({ ...state, animations: state.animations.map(update) })) };
  });
  const backgrounds = data.backgrounds.map(bg => {
    if (!usage.backgrounds.includes(bg)) return bg;
    if (affected.length && (scale || dx || dy || width < doc.width || height < doc.height)) return needsCopy();
    return { ...bg, filename: after.filename, imageWidth: width, imageHeight: height, _saved: false };
  });

  const remapSlots = (slots: IMainSettings['autoTileSlots']) => slots?.map(slot =>
    after.folder === 'auto-tiles' && matches(slot.autoTileId) ?
      { ...slot, parts: slot.parts.map(index => index === null ? null : map(index, slot.tileSize ?? 16)) } : slot);
  const scenes = data.scenes.map(scene => {
    if (!resized || !usage.isTileset || !affected.includes(scene)) return scene;
    const changeLayer = (layer: IBackgroundElement) => {
      const fallback = layer.selectedTilesetId ?? scene.selectedTilesetId;
      return { ...layer,
        tileMap: layer.tileMap?.map((row, y) => row.map((index, x) =>
          tile(layer.tileMapTilesetIds?.[y]?.[x] ?? fallback) ? map(index) : index)),
        selectedTiles: tile(fallback) ? layer.selectedTiles?.map(i => map(i)) : layer.selectedTiles,
      };
    };
    return { ...scene, _saved: false, autoTileSlots: remapSlots(scene.autoTileSlots), backgrounds: scene.backgrounds?.map(changeLayer),
      tileMap: tile(scene.tileseId ?? scene.selectedTilesetId) ?
        scene.tileMap?.map(row => row.map(index => map(index, 16))) : scene.tileMap,
      selectedTiles: tile(scene.selectedTilesetId) ? scene.selectedTiles?.map(i => map(i)) : scene.selectedTiles,
      tileAnimations: scene.tileAnimations?.map(animation => {
        const fallback = scene.backgrounds?.find(layer => layer.layerId === animation.layerId)?.selectedTilesetId ?? scene.selectedTilesetId;
        return { ...animation,
          targetTileIndex: tile(animation.targetTilesetId ?? fallback) ? map(animation.targetTileIndex, 8, 1023) : animation.targetTileIndex,
          frameTileIndices: animation.frameTileIndices.map((index, i) =>
            tile(animation.frameTilesetIds?.[i] ?? fallback) ? map(index, 8, 1023) : index),
        };
      }),
    };
  });
  const settings = resized && usage.slots.length ? { ...data.settings, _saved: false,
    autoTileSlots: remapSlots(data.settings.autoTileSlots),
  } : data.settings;
  if (usage.settings.some(field => /cursor|pause|frame/i.test(field)) &&
    (width !== doc.width || height !== doc.height)) needsCopy();
  return { ...data, spriteResources: usage.sprites.length ? sprites : data.spriteResources,
    backgrounds: usage.backgrounds.length ? backgrounds : data.backgrounds,
    scenes: usage.isTileset && affected.length && resized ? scenes : data.scenes, settings };
}

export function layoutRemap(session: ImageSession, before: ImageRevision, after: ImageRevision, data: Consumers) {
  if (!layoutChanged(before, after)) return data;
  const asset = session.catalog.find(a => a.id === before.document.assetId);
  return remapConsumers(before, after, imageUses(before, asset, data), data);
}

/** Only build-time coordinates are projected, never write a draft's tile
 * references to the sandbox where another save could pick them up. */
export function buildRemaps(session: ImageSession, initial: Consumers) {
  let next = initial;
  for (const item of session.pending) {
    if (!item.applied || !item.current) continue;
    next = layoutRemap(session, item.applied, item.current, next);
  }
  const patches: ImageConsumerRemap[] = [];
  for (const [i, row] of next.scenes.entries()) {
    if (initial.scenes[i] === row) continue;
    const { backgrounds, autoTileSlots, tileMap, selectedTiles, tileAnimations } = row;
    patches.push({ type: 'scene', id: row.id, fields: { backgrounds, autoTileSlots, tileMap, selectedTiles, tileAnimations } });
  }
  for (const [i, row] of next.spriteResources.entries()) {
    if (initial.spriteResources[i] === row) continue;
    const { imageWidth, imageHeight, playerAnimations, playerAnimationStates } = row;
    patches.push({ type: 'sprite', id: row.id, fields: { imageWidth, imageHeight, playerAnimations, playerAnimationStates } });
  }
  for (const [i, row] of next.backgrounds.entries()) {
    if (initial.backgrounds[i] === row) continue;
    const { imageWidth, imageHeight } = row;
    patches.push({ type: 'background', id: row.id, fields: { imageWidth, imageHeight } });
  }
  if (next.settings !== initial.settings)
    patches.push({ type: 'settings', fields: { autoTileSlots: next.settings.autoTileSlots } });
  return patches;
}
