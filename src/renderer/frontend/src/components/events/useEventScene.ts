import useAppContexts from '@/providers/contexts/AppContexts';
import { resolvePrefabInstance } from '../../../../../shared/prefabInstances';

/** Object inspectors belong to their owning scene, even when the selected snapshot is stale. */
export default function useEventScene() {
  const { elementSelected: selectedResource, scenes, settingUtils, prefabs } = useAppContexts();
  const elementSelected = selectedResource?._resourceType === 'scene' ? selectedResource : undefined;
  const standalone = !elementSelected;
  const sceneId = standalone ? undefined : settingUtils.activeSceneObject?.sceneId ?? elementSelected?.id;
  const current = sceneId ? scenes?.find(item => item.id === sceneId && !item._deleted) : undefined;
  const scene = current ? { ...(elementSelected?.id === current.id ? elementSelected : {}), ...current } : elementSelected;
  const actors: any[] = (scene?.actors ?? []).map((actor: any) => {
    const prefab = prefabs?.prefabs?.find(item => item.id === actor.prefabId && item.type === 'actor');
    return prefab ? resolvePrefabInstance(actor, prefab) : actor;
  });
  return { scene, actors };
}
