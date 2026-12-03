/** Stable bit positions shared with ActorCopyProperty in resource_types.h. */
export const ACTOR_COPY_PROPERTIES = [
  'positionX', 'positionY', 'direction', 'animationState', 'animationClip',
  'animationFrame', 'animationSpeed', 'animationPlayback', 'rotation', 'scale',
  'shear', 'horizontalFlip', 'verticalFlip', 'paletteColors', 'paletteInverted',
  'paletteGrayscale', 'paletteHue', 'paletteFade', 'paletteRotation', 'priority', 'visibility', 'blend',
] as const;
export type ActorCopyProperty = typeof ACTOR_COPY_PROPERTIES[number];
export const ACTOR_COPY_CATEGORIES = [
  { key: 'position', properties: ['positionX', 'positionY', 'direction'] },
  { key: 'animation', properties: ['animationState', 'animationClip', 'animationFrame', 'animationSpeed', 'animationPlayback'] },
  { key: 'transform', properties: ['rotation', 'scale', 'shear', 'horizontalFlip', 'verticalFlip'] },
  { key: 'palette', properties: ['paletteColors'] },
  { key: 'effects', properties: ['paletteInverted', 'paletteGrayscale', 'paletteHue', 'paletteFade', 'paletteRotation'] },
  { key: 'display', properties: ['priority', 'visibility', 'blend'] },
] as const;
export const LEGACY_ACTOR_COPY_PROPERTIES = ['position', 'direction', 'animation', 'transform', 'priority', 'visibility', 'palette', 'blend'] as const;
const legacyGroups: Record<typeof LEGACY_ACTOR_COPY_PROPERTIES[number], readonly ActorCopyProperty[]> = {
  position: ['positionX', 'positionY'], direction: ['direction', 'horizontalFlip'],
  animation: ACTOR_COPY_CATEGORIES[1].properties, transform: ACTOR_COPY_CATEGORIES[2].properties,
  palette: ['paletteColors', ...ACTOR_COPY_CATEGORIES[4].properties],
  priority: ['priority'], visibility: ['visibility'], blend: ['blend'],
};
export const ACTOR_COPY_DEFAULTS = { sourceActorId: '__PLAYER__', actorId: '', invertVertical: false, properties: [] as ActorCopyProperty[] };

/** Normalize saved schema-1 checkbox events without changing their behavior. */
export function actorCopySelection(args: Record<string, unknown>): ActorCopyProperty[] {
  const selection = new Set<ActorCopyProperty>();
  if (args.properties !== undefined) {
    if (!Array.isArray(args.properties) || args.properties.some(property => !ACTOR_COPY_PROPERTIES.includes(property)))
      throw new Error('Invalid EVENT_ACTOR_COPY_PROPERTIES: properties must contain known property names');
    for (const property of args.properties) selection.add(property);
  } else {
    for (const property of LEGACY_ACTOR_COPY_PROPERTIES) {
      const value = args[property] === undefined ? true : args[property];
      if (typeof value !== 'boolean') throw new Error(`Invalid EVENT_ACTOR_COPY_PROPERTIES: ${property} must be boolean`);
      if (value) for (const leaf of legacyGroups[property]) selection.add(leaf);
    }
  }
  return ACTOR_COPY_PROPERTIES.filter(property => selection.has(property));
}
export function actorCopyMask(args: Record<string, unknown>): number {
  if (args.invertVertical !== undefined && typeof args.invertVertical !== 'boolean') throw new Error('Invalid EVENT_ACTOR_COPY_PROPERTIES: invertVertical must be boolean');
  actorCopyInversions(args);
  const properties = actorCopySelection(args);
  if (!properties.length) throw new Error('Invalid EVENT_ACTOR_COPY_PROPERTIES: select at least one property');
  return properties.reduce((mask, property) => mask | (1 << ACTOR_COPY_PROPERTIES.indexOf(property)), 0);
}

export const ACTOR_COPY_INVERTIBLE = ['rotation', 'shear', 'horizontalFlip', 'verticalFlip', 'visibility', 'blend'] as const;
export const ACTOR_COPY_INVERT_AXES = ['none', 'x', 'y', 'both'] as const;
export function actorCopyInversions(args: Record<string, unknown>) {
  if (args.invertVertical !== undefined && typeof args.invertVertical !== 'boolean') throw new Error('Invalid EVENT_ACTOR_COPY_PROPERTIES: invertVertical must be boolean');
  const axis = (field: string) => {
    const value = args[field] === undefined ? (args.invertVertical ? 'y' : 'none') : args[field];
    const result = (ACTOR_COPY_INVERT_AXES as readonly unknown[]).indexOf(value);
    if (result < 0) throw new Error(`Invalid EVENT_ACTOR_COPY_PROPERTIES: ${field} must be none, x, y or both`);
    return result;
  };
  const properties = args.invertedProperties === undefined ? [] : args.invertedProperties;
  if (!Array.isArray(properties) || properties.some(property => !(ACTOR_COPY_INVERTIBLE as readonly unknown[]).includes(property)))
    throw new Error('Invalid EVENT_ACTOR_COPY_PROPERTIES: invertedProperties must contain invertible property names');
  return { direction: axis('directionInvert'), animation: axis('animationInvert'), properties: [...new Set(properties)] as string[],
    mask: properties.reduce((mask, property) => mask | (1 << ACTOR_COPY_PROPERTIES.indexOf(property)), 0) };
}
