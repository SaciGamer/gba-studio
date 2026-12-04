import { v4 as uuidv4, validate as isUuid } from 'uuid';

type SpriteCanvasFrame = { width: number; height: number; pieces?: readonly unknown[] };
type SpriteCanvasClip = { frames?: readonly number[]; canvasFrames?: readonly SpriteCanvasFrame[] };

export function authoredSpriteCanvasSize(sprite?: {
  playerFrameWidth?: number;
  playerFrameHeight?: number;
  playerAnimations?: readonly SpriteCanvasClip[];
  playerAnimationStates?: readonly { animations: readonly SpriteCanvasClip[] }[];
}): { width: number; height: number } | undefined {
  if (!sprite) return;
  const clips = sprite.playerAnimationStates?.length
    ? sprite.playerAnimationStates.flatMap(state => state.animations) : sprite.playerAnimations ?? [];
  if (!clips.some(clip => clip.frames?.length || clip.canvasFrames?.some(frame => frame.pieces?.length))) return;

  const cellWidth = sprite.playerFrameWidth ?? 16;
  const cellHeight = sprite.playerFrameHeight ?? 16;
  let width = 0;
  let height = 0;
  for (const clip of clips) {
    if (clip.frames?.length) {
      width = Math.max(width, cellWidth);
      height = Math.max(height, cellHeight);
    }
    for (const frame of clip.canvasFrames ?? []) {
      width = Math.max(width, frame.width ?? cellWidth);
      height = Math.max(height, frame.height ?? cellHeight);
    }
  }
  return { width, height };
}

export function createSpriteResource(filename: string) {
  return {
    id: uuidv4(), name: filename.replace(/\.[^/.]+$/, ''), filename,
    _resourceType: 'sprite' as const, _saved: false, _deleted: false,
    imageWidth: 0, imageHeight: 0, playerFrameWidth: 16, playerFrameHeight: 16,
    playerFramesPerDirection: 4, playerAnimSpeed: 6, playerIdleFrame: 0,
    playerCanvasOriginX: 0, playerCanvasOriginY: 8,
    playerCollisionX: 0, playerCollisionY: 0, playerCollisionWidth: 16, playerCollisionHeight: 8,
    playerAnimations: [], playerAnimationStates: [],
  };
}

/** Upgrade sprite identities together with their project references, before editing. */
export function migrateSpriteIdentities(input: any[]): any[] {
  const resources = structuredClone(input);
  const spriteIds = new Map<string, string>();
  const states = new Map<string, Map<string, string>>();
  const animations = new Map<string, Map<string, string>>();
  const identity = (value: unknown) => typeof value === 'string' && isUuid(value) ? value : uuidv4();
  for (const sprite of resources.filter(resource => resource?._resourceType === 'sprite')) {
    const oldId = sprite.id;
    sprite.id = identity(oldId);
    spriteIds.set(oldId, sprite.id);
    if ((sprite.sourceFolder ?? 'sprites') === 'sprites' && sprite.filename) spriteIds.set(String(sprite.filename).replace(/\.[^/.]+$/, ''), sprite.id);
    if (oldId !== sprite.id) sprite._previousId = oldId;
    const stateIds = new Map<string, string>();
    states.set(sprite.id, stateIds);
    // The flat list aliases the selected state's animations in older projects.
    const flat = new Map<string, any>();
    for (const state of sprite.playerAnimationStates ?? []) {
      const previousStateId = state.id;
      state.id = identity(state.id);
      stateIds.set(previousStateId, state.id);
      const animationIds = new Map<string, string>();
      animations.set(state.id, animationIds);
      for (const animation of state.animations ?? []) {
        const previousId = animation.id;
        animation.key ??= !isUuid(String(previousId)) ? previousId : '';
        animation.id = identity(previousId);
        animationIds.set(previousId, animation.id);
        flat.set(previousId, animation);
        for (const frame of animation.canvasFrames ?? []) {
          frame.id = identity(frame.id);
          for (const piece of frame.pieces ?? []) piece.id = identity(piece.id);
        }
      }
    }
    sprite.playerAnimations = (sprite.playerAnimations ?? []).map((animation: any) => {
      if (flat.has(animation.id)) return structuredClone(flat.get(animation.id));
      animation.key ??= !isUuid(String(animation.id)) ? animation.id : '';
      animation.id = identity(animation.id);
      for (const frame of animation.canvasFrames ?? []) {
        frame.id = identity(frame.id);
        for (const piece of frame.pieces ?? []) piece.id = identity(piece.id);
      }
      return animation;
    });
    if (JSON.stringify(sprite) !== JSON.stringify(input.find(resource => resource?._resourceType === 'sprite' && resource.id === oldId))) sprite._saved = false;
  }
  const player = resources.find(resource => resource?._resourceType === 'settings')?.playerSpriteId;
  const actors = new Map<string, string>();
  const collect = (value: any) => {
    if (!value || typeof value !== 'object') return;
    if (typeof value.spriteId === 'string') {
      if (value.id) actors.set(value.id, value.spriteId);
      if (value.actorId && !value.command) actors.set(value.actorId, value.spriteId);
    }
    for (const child of Object.values(value)) collect(child);
  };
  resources.forEach(collect);
  const visit = (value: any, selfSprite?: string, scenePlayer: string | undefined = player) => {
    if (!value || typeof value !== 'object') return;
    if (value._resourceType === 'scene') scenePlayer = value.playerSpriteId || player;
    const owner = typeof value.spriteId === 'string' ? value.spriteId : selfSprite;
    if (value.animationStateId && owner) value.animationStateId = states.get(spriteIds.get(owner) ?? owner)?.get(value.animationStateId) ?? value.animationStateId;
    if (value.args && ['EVENT_ACTOR_SET_ANIMATION', 'EVENT_ACTOR_SET_STATE'].includes(value.command)) {
      const args = value.args;
      const spriteId = args.actorId === '__PLAYER__' ? scenePlayer : args.actorId === '__SELF__' ? owner : actors.get(args.actorId);
      const stateId = states.get(spriteIds.get(spriteId) ?? spriteId)?.get(args.stateId) ?? args.stateId;
      args.animationId = animations.get(stateId)?.get(args.animationId) ?? args.animationId;
      args.stateId = stateId;
    }
    for (const [key, child] of Object.entries(value)) {
      if (['spriteId', 'playerSpriteId', 'projectileSpriteId'].includes(key) && typeof child === 'string') value[key] = spriteIds.get(child) ?? child;
      else visit(child, owner, scenePlayer);
    }
  };
  resources.forEach(resource => visit(resource));
  return resources.map((resource, index) => JSON.stringify(resource) === JSON.stringify(input[index]) ? resource : { ...resource, _saved: false });
}
