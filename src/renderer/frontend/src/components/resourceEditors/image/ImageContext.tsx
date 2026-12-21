import { createContext, useContext, useSyncExternalStore } from 'react';
import type { ImageOpenOptions, ImageSession } from './ImageSession';

export const ImageContext = createContext<ImageSession | null>(null);

export function useImageController() {
  const session = useContext(ImageContext);
  if (!session) throw new Error('pixelImage.stale');
  return session;
}

export function useImageSession() {
  const session = useImageController();
  useSyncExternalStore(session.subscribe, session.read);
  return session;
}

export function requestImage(options: ImageOpenOptions) {
  window.dispatchEvent(new CustomEvent('gba-studio:open-image', { detail: options }));
}

export function imageWorkspaceOpen() {
  return !!document.querySelector('[data-pixel-workspace]');
}

export function imageCommand(command: string) {
  window.dispatchEvent(new CustomEvent('gba-studio:pixel-command', { detail: command }));
}
