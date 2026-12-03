export type BackgroundColorMode = 'black' | 'white' | 'custom';

export function resolveBackgroundColor(mode: unknown = 'white', customColor?: unknown): string {
  if (mode === 'black') return '#000000';
  if (mode === 'white') return '#ffffff';
  if (mode !== 'custom') throw new Error('Background color mode must be black, white or custom');
  if (typeof customColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(customColor)) throw new Error('Custom background color requires #RRGGBB');
  return customColor.toLowerCase();
}

export function backgroundColorRgb555(mode: unknown = 'white', customColor?: unknown): number {
  const rgb = parseInt(resolveBackgroundColor(mode, customColor).slice(1), 16);
  return Math.round((rgb >> 16 & 255) * 31 / 255) | Math.round((rgb >> 8 & 255) * 31 / 255) << 5 | Math.round((rgb & 255) * 31 / 255) << 10;
}

export function settingsBackgroundColorRgb555(settings: { backgroundColorMode?: unknown; backgroundColor?: unknown; backgroundColorRgb555?: unknown }): number {
  const packed = settings.backgroundColorRgb555;
  if (packed === undefined) return backgroundColorRgb555(settings.backgroundColorMode ?? 'white', settings.backgroundColor);
  if (!Number.isInteger(packed) || Number(packed) < 0 || Number(packed) > 32767) throw new Error('Background RGB555 color must be an integer from 0 to 32767');
  return Number(packed);
}

/** Show the native RGB555 color, independent of fade transitions. */
export function previewBackgroundColor(settings?: { backgroundColorMode?: unknown; backgroundColor?: unknown } | null): string {
  let color = 32767;
  try { color = backgroundColorRgb555(settings?.backgroundColorMode ?? 'white', settings?.backgroundColor); } catch { /* Keep invalid saved values editable. */ }
  return '#' + [color & 31, color >> 5 & 31, color >> 10 & 31].map(channel => Math.round(channel * 255 / 31).toString(16).padStart(2, '0')).join('');
}
