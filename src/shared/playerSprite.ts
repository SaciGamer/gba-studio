/** An empty scene selection inherits the project default. Events never write either setting. */
export function initialPlayerSpriteId(scene?: { playerSpriteId?: string | null }, settings?: { playerSpriteId?: string | null }): string | undefined {
  return scene?.playerSpriteId || settings?.playerSpriteId || undefined;
}
