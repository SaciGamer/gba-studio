import { useMemo } from 'react';
import { v4 as uuidv4 } from 'uuid';
import useAppContexts from '@/providers/contexts/AppContexts';
import useActorSelf from './useActorSelf';
import useTriggerSelf from './useTriggerSelf';
import { useScriptParameterVariables } from './ScriptParameterContext';
import { useEventClipboard } from './eventClipboard';
import { cloneEventTree } from './eventTree';
import { clearMissingEventReferences, repairCallScriptArguments } from '../../../../../shared/events/sceneReferenceCleanup';

export default function usePreparedEventClipboard() {
  const { elementSelected: selectedResource, scenes, scripts: scriptResources, variables } = useAppContexts();
  const elementSelected = selectedResource?._resourceType === 'scene' ? selectedResource : null;
  const parametersInScope = useScriptParameterVariables();
  const clipboard = useEventClipboard();
  const self = useActorSelf();
  const triggerSelf = useTriggerSelf();
  // Resolve a copy against the receiving scene/actor/trigger and script inputs.
  // The existing reference repair keeps unavailable fields visible as pending.
  return useMemo(() => {
    if (!clipboard) return null;
    const actorIds = (elementSelected?.actors ?? []).flatMap(actor => actor.id ? [actor.id] : []);
    if (self.actor) actorIds.push('__SELF__');
    actorIds.push('__PLAYER__');
    const triggerIds = (elementSelected?.triggers ?? []).map((trigger: { id: string }) => trigger.id);
    const scopeVariables = [...(variables.variables ?? []), ...parametersInScope];
    const copy = cloneEventTree(clipboard, uuidv4);
    const repaired = clearMissingEventReferences(copy, {
      scenes: new Set(scenes.map(scene => scene.id)), actors: new Set(actorIds), triggers: new Set(triggerIds),
      scripts: new Set(scriptResources.scripts.map(script => script.id)),
      variables: new Set(scopeVariables.map(variable => variable.id)),
      parameterIds: new Set(parametersInScope.map(parameter => parameter.id)), selfAllowed: Boolean(self.actor), triggerSelfAllowed: Boolean(triggerSelf),
    }).value;
    return repairCallScriptArguments(repaired,
      new Map(scriptResources.scripts.map(script => [script.id, script.parameters ?? []])), {
        actors: actorIds, triggers: triggerIds, scene: selectedResource?._resourceType !== 'script',
        variables: new Map(scopeVariables.map(variable => [variable.id, variable.type])),
      }).value;
  }, [clipboard, selectedResource, elementSelected, scenes, scriptResources, variables, JSON.stringify(parametersInScope), self.actor?.id, triggerSelf?.id]);

}
