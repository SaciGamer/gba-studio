import { useSyncExternalStore } from 'react';

export type LivePreviewField = 'dialogue' | 'uiText' | 'prompt' | 'optionA' | 'optionB';
const drafts = new Map<string, Partial<Record<LivePreviewField, string>>>();
const listeners = new Map<string, Set<() => void>>();
const notificationFrames = new Map<string, number>();

export function publishLivePreviewDraft(eventId: string, field: LivePreviewField, value: string | undefined) {
  const current = drafts.get(eventId) ?? {};
  const next = { ...current };
  if (value === undefined) delete next[field];
  else next[field] = value;
  if (Object.keys(next).length) drafts.set(eventId, next);
  else drafts.delete(eventId);
  if (notificationFrames.has(eventId)) return;
  notificationFrames.set(eventId, requestAnimationFrame(() => {
    notificationFrames.delete(eventId);
    listeners.get(eventId)?.forEach(listener => listener());
  }));
}

function subscribe(eventId: string, listener: () => void) {
  const subscribers = listeners.get(eventId) ?? new Set<() => void>();
  subscribers.add(listener);
  listeners.set(eventId, subscribers);
  return () => {
    subscribers.delete(listener);
    if (!subscribers.size) listeners.delete(eventId);
  };
}

export function useLivePreviewDraft(eventId: string, field: LivePreviewField): string | undefined {
  return useSyncExternalStore(
    listener => subscribe(eventId, listener),
    () => drafts.get(eventId)?.[field],
    () => undefined,
  );
}
