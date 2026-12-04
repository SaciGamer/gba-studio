import { actorSpriteId } from '../../../shared/actorSprite';
import { imageAssetSymbol } from '../../../shared/imageAssetIdentity';
import { authoredSpriteCanvasSize } from '../../../shared/spriteIdentity';
import type { ResourceFile } from '../types/BuildTypes';
import { toRuntimeScripts, type RuntimeScript } from '../types/RuntimeScript';

export interface RomAssetUsage {
  resources: ResourceFile[];
  images: ReadonlyMap<string, ReadonlySet<string>>;
  music: ReadonlySet<string>;
  sounds: ReadonlySet<string>;
  dialogueFrames: ReadonlySet<string>;
  menuCursors: ReadonlySet<string>;
  dialoguePauseImage?: string;
  dialoguePauseOnly: boolean;
  paginateDialogue: boolean;
}

export function animatedImageSource(resource: ResourceFile['jsonContent']) {
  const folder = resource?.sourceFolder;
  if (resource?._resourceType !== 'sprite' || (folder !== 'emotes' && folder !== 'avatars' && folder !== 'ui') || !resource.filename) return;
  if (authoredSpriteCanvasSize(resource)) {
    return { folder, symbol: imageAssetSymbol(pathBasename(resource.filename)) };
  }
}

function pathBasename(filename: string) {
  return filename.split(/[\\/]/).at(-1) ?? filename;
}

/** Collect references after prefab expansion, before copying files for Butano. */
export function collectRomAssetUsage(files: ResourceFile[]): RomAssetUsage {
  const backgrounds = new Set<string>();
  const sprites = new Set<string>();
  const palettes = new Set<string>();
  const music = new Set<string>();
  const sounds = new Set<string>();
  const dialogueFrames = new Set<string>();
  const menuCursors = new Set<string>();
  let dialoguePauseImage: string | undefined;
  let paginateDialogue = false;
  const images = new Map<string, Set<string>>();
  const add = (target: Set<string>, value: unknown) => { if (typeof value === 'string' && value) target.add(value); };
  const image = (folder: string, value: unknown) => {
    if (typeof value !== 'string' || !value || /^__.*__$/.test(value)) return;
    const names = images.get(folder) ?? new Set<string>();
    names.add(imageAssetSymbol(value));
    images.set(folder, names);
  };
  const cursor = (value: unknown) => {
    if (typeof value !== 'string' || !value || /^__.*__$/.test(value)) return;
    menuCursors.add(imageAssetSymbol(value));
    image('ui', value);
  };
  const active = files.filter(file => !file.jsonContent?._deleted);
  const definitions = new Map<string, any>();
  const called = new Set<string>();
  for (const { jsonContent } of active) if (jsonContent?._resourceType === 'scripts') {
    for (const definition of (jsonContent as any).scripts ?? []) if (!definition._deleted) {
      if (definitions.has(definition.id)) throw new Error(`Duplicate script id '${definition.id}'`);
      definitions.set(definition.id, definition);
    }
  }

  const visit = (commands: RuntimeScript[]) => {
    for (const { command, args, children } of commands) {
      add(backgrounds, args.backgroundId);
      add(sprites, args.spriteId);
      add(palettes, args.paletteId);
      if (Array.isArray(args.paletteIds)) for (const id of args.paletteIds) add(palettes, id);
      add(music, args.musicId);
      if (command === 'EVENT_PLAY_SOUND' && args.soundSource !== 'project' && args.soundSource !== 'generated') add(sounds, args.soundId);
      if (command === 'EVENT_SHOW_EMOTE' || command === 'EVENT_EMOTE_ANIMATION') image('emotes', args.emoteId);
      if (command === 'EVENT_AVATAR_ANIMATION') image('avatars', args.avatarImage);
      if (command === 'EVENT_DISPLAY_DIALOGUE' && args.confirmEveryThreeLines === true) paginateDialogue = true;
      if ((command === 'EVENT_DISPLAY_DIALOGUE' && args.portraitEnabled === true) || command === 'EVENT_DIALOGUE_CHOICE'
          || (command === 'EVENT_MENU_OPEN' && (!args.position || args.position === 'dialogue'))) image('avatars', args.avatarImage);
      if (command === 'EVENT_DIALOGUE_SET_UI_IMAGES') {
        if (args.changeCursor === true) cursor(args.cursorImage);
        if (args.changeFrame === true && typeof args.frameImage === 'string' && args.frameImage && !/^__.*__$/.test(args.frameImage)) {
          image('ui', args.frameImage);
          dialogueFrames.add(args.frameImage);
        }
      }
      if (command === 'EVENT_CALL_SCRIPT') add(called, args.scriptId);
      if (children) { visit(children.then); visit(children.else); }
    }
  };
  const program = (events: unknown) => { if (Array.isArray(events)) visit(toRuntimeScripts(events)); };
  for (const file of active) {
    const resource = file.jsonContent as any;
    if (resource?._resourceType === 'settings') {
      add(sprites, resource.playerSpriteId);
      add(sprites, resource.shooterConfig?.projectileSpriteId);
      for (const id of resource.colorPaletteIds ?? []) add(palettes, id);
      cursor(resource.uiCursorImage);
      image('ui', resource.uiFrameImage);
      if (typeof resource.uiDialoguePauseImage === 'string' && resource.uiDialoguePauseImage) dialoguePauseImage = resource.uiDialoguePauseImage;
    }
    if (resource?._resourceType !== 'scene') continue;
    add(sprites, resource.playerSpriteId);
    for (const layer of resource.backgrounds ?? []) {
      add(backgrounds, layer.backgroundId);
      add(palettes, layer.paletteId);
      for (const row of layer.tilePaletteIds ?? []) for (const id of row ?? []) add(palettes, id);
    }
    for (const animation of resource.tileAnimations ?? []) {
      add(backgrounds, animation.targetTilesetId);
      for (const id of animation.frameTilesetIds ?? []) add(backgrounds, id);
    }
    program(resource.script);
    for (const actor of resource.actors ?? []) {
      add(sprites, actorSpriteId(actor));
      program(actor.onInitScript);
      program(actor.onUpdateScript);
      program(actor.onInteractScript);
    }
    // A trigger initially disabled can be activated by a script.
    for (const trigger of resource.triggers ?? []) {
      program(trigger.onEnterScript);
      program(trigger.onLeaveScript);
    }
  }
  // Visiting a Set also visits IDs added by nested calls. Each script is read once.
  for (const id of called) {
    const definition = definitions.get(id);
    program(definition?.events ?? definition?.script);
  }
  const dialoguePauseOnly = Boolean(paginateDialogue && dialoguePauseImage &&
    !images.get('ui')?.has(imageAssetSymbol(dialoguePauseImage)));
  if (paginateDialogue) image('ui', dialoguePauseImage);
  const resources = active.flatMap(file => {
    const resource = file.jsonContent;
    if (resource?._resourceType === 'prefabs') return [];
    if (resource?._resourceType === 'sprite' && !sprites.has(resource.id ?? '')) {
      const animated = animatedImageSource(resource);
      if (!animated || !images.get(animated.folder)?.has(animated.symbol)
        || animated.folder === 'ui' && !menuCursors.has(animated.symbol)
          && (!paginateDialogue || !dialoguePauseImage || imageAssetSymbol(dialoguePauseImage) !== animated.symbol)) return [];
    }
    if (resource?._resourceType === 'background' && !backgrounds.has(resource.id ?? '')) return [];
    if (resource?._resourceType === 'palette' && !palettes.has(resource.id ?? '')) return [];
    if (resource?._resourceType === 'scripts') {
      const scripts = ((resource as any).scripts ?? []).filter((definition: any) => !definition._deleted && called.has(definition.id));
      return scripts.length ? [{ ...file, jsonContent: { ...resource, scripts } }] : [];
    }
    return [file];
  });
  for (const { jsonContent } of resources) if (jsonContent?._resourceType === 'background') {
    image('hd' in jsonContent && jsonContent.hd ? 'backgrounds-hd' : 'backgrounds', jsonContent.filename);
  }
  return { resources, images, music, sounds, dialogueFrames, menuCursors, paginateDialogue, dialoguePauseImage, dialoguePauseOnly };
}
