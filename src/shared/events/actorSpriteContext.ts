type ScriptEvent = { id?: string; command?: string; args?: Record<string, any>; children?: { then?: ScriptEvent[]; else?: ScriptEvent[] }; disabled?: boolean; enabled?: boolean };

/** Possible sprite assets on the paths reaching an event. Never apply a sibling branch as a certainty. */
export function actorSpritesBeforeEvent(events: readonly ScriptEvent[], eventId: string | undefined, actorId: string, initialSpriteId: string | string[] | undefined,
  selfId?: string, scripts: readonly any[] = []): string[] {
  const target = actorId === '__SELF__' ? selfId : actorId;
  const sameActor = (id: string) => (id === '__SELF__' ? selfId : id) === target;
  const merge = (...sets: string[][]) => [...new Set(sets.flat())];
  let found: string[] | undefined;
  const visit = (list: readonly ScriptEvent[], input: string[], calls = new Set<string>()): string[] => {
    let current = input;
    for (const event of list) {
      if (eventId !== undefined && event.id === eventId) { found = current; return current; }
      if (event.args?.__comment === true || event.disabled || event.enabled === false) continue;
      if (event.command === 'EVENT_ACTOR_CHANGE_SPRITE' && sameActor(event.args?.actorId) && event.args?.spriteId) current = [event.args.spriteId];
      if (event.command === 'EVENT_CALL_SCRIPT' && !calls.has(event.args?.scriptId)) {
        const definition = scripts.find(script => script.id === event.args?.scriptId && !script._deleted);
        if (definition) current = visit(definition.events ?? definition.script ?? [], current, new Set([...calls, definition.id]));
      }
      if (found) return current;
      if (event.children) {
        const before = current;
        const then = visit(event.children.then ?? [], before, calls);
        if (found) return then;
        const otherwise = visit(event.children.else ?? [], before, calls);
        if (found) return otherwise;
        // Loops may run zero times. Conditional paths can select different assets.
        current = merge(then, otherwise);
      }
    }
    return current;
  };
  const initial = Array.isArray(initialSpriteId) ? initialSpriteId : initialSpriteId ? [initialSpriteId] : [];
  const final = visit(events, initial);
  return found ?? (eventId === undefined ? final : initial);
}

const containsEvent = (events: readonly ScriptEvent[], id: string): boolean => events.some(event => event.id === id
  || containsEvent(event.children?.then ?? [], id) || containsEvent(event.children?.else ?? [], id));

/** Other lifecycle programs can observe initialization changes; preserve alternatives across independent programs. */
export function actorSpritesAtSceneEvent(scene: any, events: readonly ScriptEvent[], eventId: string, actorId: string,
  initial: string | undefined, selfId?: string, scripts: readonly any[] = []): string[] {
  const target = actorId === '__SELF__' ? selfId ?? actorId : actorId;
  let candidates = initial ? [initial] : [];
  const includeInitialization = (list: readonly ScriptEvent[], owner?: string) => {
    if (!list.length || containsEvent(list, eventId)) return;
    candidates = [...new Set([...candidates, ...actorSpritesBeforeEvent(list, undefined, target, candidates, owner, scripts)])];
  };
  // Keep ordinary in-scene sequence analysis exact. Object scripts additionally
  // see sprite choices made by scene/actor initialization, without flattening them.
  if (!containsEvent(scene?.script ?? [], eventId)) {
    includeInitialization(scene?.script ?? []);
    for (const actor of scene?.actors ?? []) includeInitialization(actor.onInitScript ?? [], actor.id);
  }
  return actorSpritesBeforeEvent(events, eventId, target, candidates, selfId, scripts);
}
