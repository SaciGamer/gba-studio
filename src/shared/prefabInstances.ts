import { v4 as uuidv4 } from 'uuid';

/** Prefab event structure belongs to the definition; only argument overrides belong to an instance. */
export type PrefabEventOverrides = Record<string, { command: string; args: Record<string, any> }>;
export const prefabEventFields = (type: 'actor' | 'trigger') => type === 'actor'
  ? ['onInteractScript', 'onInitScript', 'onUpdateScript']
  : ['onEnterScript', 'onLeaveScript', 'onInteractScript', 'onInitScript', 'onUpdateScript'];
const same = (left: any, right: any): boolean => {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && same(left[key], right[key]));
};
const editableArg = (key: string) => !key.startsWith('__');

export function applyPrefabEventOverrides<T extends { id: string; command: string; args?: any; children?: any }>(events: T[], overrides: PrefabEventOverrides = {}): T[] {
  return events.map(event => {
    const override = overrides[event.id];
    const args = override?.command === event.command
      ? { ...event.args, ...Object.fromEntries(Object.entries(override.args).filter(([key]) => editableArg(key))) }
      : event.args;
    return { ...event, ...(args ? { args } : {}), ...(event.children ? { children: { ...event.children,
      then: applyPrefabEventOverrides(event.children.then ?? [], overrides),
      ...(event.children.else ? { else: applyPrefabEventOverrides(event.children.else, overrides) } : {}),
    } } : {}) };
  });
}

/** Ignore insertion, removal, reordering, command changes and editor metadata, including late callbacks. */
export function updatePrefabEventOverrides(base: any[], current: any[], incoming: any[], previous: PrefabEventOverrides = {}): PrefabEventOverrides {
  const index = (events: any[], result = new Map<string, any>()) => {
    for (const event of events) {
      result.set(event.id, event);
      for (const branch of ['then', 'else']) index(event.children?.[branch] ?? [], result);
    }
    return result;
  };
  const nextIndex = index(incoming), currentIndex = index(current);
  const result = { ...previous };
  for (const [id, event] of index(base)) {
    const next = nextIndex.get(id), before = currentIndex.get(id);
    if (!next || !before || next.command !== event.command || before.command !== event.command) continue;
    const args = result[id]?.command === event.command ? { ...result[id].args } : {};
    for (const [key, value] of Object.entries(next.args ?? {})) {
      if (!editableArg(key) || same(value, before.args?.[key])) continue;
      if (same(value, event.args?.[key])) delete args[key];
      else args[key] = value;
    }
    if (Object.keys(args).length) result[id] = { command: event.command, args };
    else delete result[id];
  }
  return result;
}

export function resolvePrefabInstance<T extends Record<string, any>>(instance: T, prefab: { type: 'actor' | 'trigger'; actor?: any; trigger?: any }): T {
  const data = prefab[prefab.type] ?? {};
  const shared = prefab.type === 'actor' && !instance.prefabEventsDetached ? { spriteId: data.spriteId, keepRunningWhileOffscreen: data.keepRunningWhileOffscreen === true } : {};
  const events = instance.prefabEventsDetached ? {} : Object.fromEntries(prefabEventFields(prefab.type).map(field => [field,
    applyPrefabEventOverrides(data[field] ?? [], instance.prefabEventOverrides),
  ]));
  return { ...instance, ...shared, ...events };
}

/** Snapshot effective values and remove every link/mode. Existing independent objects are untouched. */
export function unlinkPrefabInstance<T extends Record<string, any>>(instance: T, prefab: { type: 'actor' | 'trigger'; actor?: any; trigger?: any }): T {
  const detached = structuredClone(resolvePrefabInstance(instance, prefab));
  const assignEventIds = (events: unknown) => {
    if (!Array.isArray(events)) return;
    for (const event of events) {
      if (!event || typeof event !== 'object') continue;
      event.id = uuidv4();
      assignEventIds(event.children?.then);
      assignEventIds(event.children?.else);
    }
  };
  for (const field of prefabEventFields(prefab.type)) assignEventIds(detached[field]);
  for (const field of ['prefabId', 'prefabEditable', 'prefabEventsDetached', 'prefabParametersEnabled', 'prefabEventOverrides']) delete detached[field];
  return detached;
}

/** Refresh persisted event copies before previews/builds and migrate the old partial Unlink. */
export function resolveScenePrefabInstances<T extends Record<string, any>>(scene: T, prefabs: Array<{ id: string; type: 'actor' | 'trigger'; actor?: any; trigger?: any }>): T {
  let changed = false;
  const next = { ...scene };
  for (const type of ['actor', 'trigger'] as const) {
    const collection = type === 'actor' ? 'actors' : 'triggers';
    if (!Array.isArray(scene[collection])) continue;
    (next as any)[collection] = scene[collection].map((instance: any) => {
      const prefab = prefabs.find(item => item.id === instance.prefabId && item.type === type);
      if (!prefab) return instance;
      const resolved = instance.prefabEventsDetached ? unlinkPrefabInstance(instance, prefab) : resolvePrefabInstance(instance, prefab);
      if (same(instance, resolved)) return instance;
      changed = true;
      return resolved;
    });
  }
  return changed ? { ...next, _saved: false } : scene;
}
