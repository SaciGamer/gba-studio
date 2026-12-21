import { useEffect, useState } from 'react';

export default function useSceneObjectSnapSize() {
  const [size, setSize] = useState<8 | 16>(8);
  useEffect(() => {
    let active = true;
    const apply = (preferences: unknown) => setSize(
      preferences && typeof preferences === 'object' && 'sceneObjectSnapSize' in preferences && preferences.sceneObjectSnapSize === 16 ? 16 : 8,
    );
    void window.electronAPI?.loadPreferences?.().then((value: unknown) => { if (active) apply(value); }).catch(() => undefined);
    const changed = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      active = false; // A newer preference supersedes the pending initial load.
      apply(event.detail);
    };
    window.addEventListener('gba-studio:game-world-preferences', changed);
    return () => { active = false; window.removeEventListener('gba-studio:game-world-preferences', changed); };
  }, []);
  return size;
}
