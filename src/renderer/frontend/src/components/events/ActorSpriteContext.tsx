import { normalizeCursorAnimation } from '../../../../../shared/cursorAnimation';
import { initialPlayerSpriteId } from '../../../../../shared/playerSprite';
import { createContext, useContext } from 'react';
import useAppContexts from '@/providers/contexts/AppContexts';
import useActorSelf from './useActorSelf';
import type { IScriptsElement } from '@/providers/contexts/interfaces/ISceneElement';
import { actorSpritesAtSceneEvent } from '../../../../../shared/events/actorSpriteContext';
import useEventScene from './useEventScene';

export const EventScriptContext = createContext<IScriptsElement[] | undefined>(undefined);

export function useActorSprites(event: IScriptsElement) {
  const context = useAppContexts();
  const roots = useContext(EventScriptContext);
  const self = useActorSelf();
  const { scene, actors } = useEventScene();
  const resolve = (actorId?: string) => {
    const actor = actors.find(item => item.id === self.resolveId(actorId)) ?? (actorId === '__SELF__' ? self.actor : undefined);
    const initial = actorId === '__PLAYER__' ? initialPlayerSpriteId(scene, context.settings) : actor?.spriteId ?? actor?.actorId;
    const ids = actorSpritesAtSceneEvent({ ...scene, actors }, roots ?? scene?.script ?? [], event.id, actorId ?? '', initial, self.actor?.id, context.scripts?.scripts ?? []);
    return context.spriteResources.filter(sprite => ids.includes(sprite.id) && !sprite._deleted);
  };
  const sprites = resolve(event.args?.actorId);
  const states = sprites.flatMap(sprite => (sprite.playerAnimationStates ?? []).map(state => ({ ...state,
    animations: (state.animations ?? []).map(animation => normalizeCursorAnimation(state.type, animation)),
    name: sprites.length > 1 ? `${sprite.name || sprite.id}: ${state.name || state.id}` : state.name,
  }))).filter((state, index, all) => all.findIndex(item => item.id === state.id) === index);
  return { sprites, states, resolve };
}
