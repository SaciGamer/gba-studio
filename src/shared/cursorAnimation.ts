/** Preserve the clip ID so existing Set Actor Animation events stay valid. */
export function normalizeCursorAnimation<T extends { key?: string; type?: string; name?: string }>(stateType: string, animation: T): T {
  if (stateType !== 'cursor' || (animation.key ?? animation.type) !== 'idle') return animation;
  return { ...animation, key: 'static', type: 'static', name: 'Static' };
}
