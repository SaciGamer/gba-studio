type SceneGraphicsMode = { sceneType?: string; renderMode?: string } | null | undefined;

/** The 255-color warning applies only to scenes rendered through indexed BG palettes. */
export function usesIndexedBackgroundColorBudget(scene: SceneGraphicsMode): boolean {
  return scene?.sceneType !== 'Logo' && scene?.sceneType !== 'Point Click' && scene?.renderMode !== 'direct_bitmap';
}
