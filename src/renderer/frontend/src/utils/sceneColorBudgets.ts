import { useSyncExternalStore } from 'react';
import type { LayerVramTiles } from './sceneVramTiles';
export interface SceneColorBudget { total: number; colors: number[]; layers: Array<{ layerId: number; colors: number; added: number; cumulative: number; tileCount?: number; vramTiles?: LayerVramTiles }> }
const budgets = new Map<string, SceneColorBudget>();
const listeners = new Set<() => void>();
export function publishSceneColorBudget(id: string, budget: SceneColorBudget) {
  if (JSON.stringify(budgets.get(id)) === JSON.stringify(budget)) return;
  budgets.set(id, budget);
  listeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useSceneColorBudget(id: string) {
  return useSyncExternalStore(subscribe, () => budgets.get(id));
}
