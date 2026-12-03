export const DIALOGUE_UI_ORIGINAL = '__ORIGINAL__';
export const DIALOGUE_UI_CONFIGURED = '__CONFIGURED__';

/** Build-stable prefix for the three frame sheets derived from one UI image. */
export function dialogueFrameGraphicsPrefix(filename: string): string {
  let hash = 2166136261;
  for (const character of filename) {
    const code = character.codePointAt(0) ?? 0;
    hash = Math.imul(hash ^ code, 16777619) >>> 0;
  }
  return `dialogue_frame_${hash.toString(16).padStart(8, '0')}`;
}

export function dialogueGraphicsName(filename: string): string {
  const base = filename.replace(/\.[^/.]+$/, '')
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .replace(/[^A-Za-z0-9_]/g, '_').toLowerCase().replace(/_+/g, '_');
  return /^[a-z]/.test(base) ? base : `a_${base}`;
}

export interface DialogueSkinEventArgs {
  changeCursor?: boolean;
  cursorSource?: string;
  cursorImage?: string;
  changeFrame?: boolean;
  frameSource?: string;
  frameImage?: string;
}

export function collectDialogueSkinEventArgs(resources: readonly unknown[]): DialogueSkinEventArgs[] {
  const events: DialogueSkinEventArgs[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    if (record.command === 'EVENT_DIALOGUE_SET_UI_IMAGES' && record.args && typeof record.args === 'object')
      events.push(record.args as DialogueSkinEventArgs);
    Object.values(record).forEach(visit);
  };
  resources.forEach(visit);
  return events;
}
