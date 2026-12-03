import useAppContexts from '@/providers/contexts/AppContexts';
import useEventScene from './useEventScene';
import type { ISceneTrigger } from '@/providers/contexts/interfaces/ISceneElement';

export default function useTriggerSelf() {
  const { elementSelected, settingUtils } = useAppContexts();
  const { scene } = useEventScene();
  if (elementSelected?._resourceType === 'prefab' && elementSelected.type === 'trigger') {
    return { id: elementSelected.id, name: elementSelected.name };
  }
  const owner = settingUtils.activeSceneObject;
  if (owner?.type !== 'trigger' || owner.sceneId !== scene?.id) return undefined;
  return scene?.triggers?.find((trigger: ISceneTrigger & { _deleted?: boolean }) => trigger.id === owner.id && !trigger._deleted);
}
