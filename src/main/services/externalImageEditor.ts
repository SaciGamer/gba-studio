import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { resolveProjectImagePath } from '../utils/projectImagePath';

export function validateImageEditorPath(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Invalid image editor path');
  const executable = value.trim();
  if (!executable) return '';
  if (!path.isAbsolute(executable) || !fs.statSync(executable).isFile()
    || process.platform === 'win32' && path.extname(executable).toLowerCase() !== '.exe') throw new Error('Invalid image editor executable');
  return executable;
}

export async function openExternalImageEditor(executable: unknown, source: unknown, projectRoots: Array<string | null | undefined>, launch: typeof spawn = spawn) {
  if (!executable) return { success: false, error: 'notConfigured' };
  let editor: string;
  try { editor = validateImageEditorPath(executable); }
  catch { return { success: false, error: 'invalidExecutable' }; }
  let image: string;
  try {
    if (typeof source !== 'string') throw new Error('Invalid image');
    image = resolveProjectImagePath(source, projectRoots);
    if (!/\.(png|bmp|jpe?g|gif|webp)$/i.test(image) || !fs.statSync(image).isFile()) throw new Error('Invalid image');
  } catch { return { success: false, error: 'invalidImage' }; }
  return launchImageEditor(editor, image, launch);
}

export function launchImageEditor(editor: string, image: string, launch: typeof spawn = spawn) {
  return new Promise<{ success: boolean; error?: string }>(resolve => {
    // Paths are arguments, never shell command text.
    try {
      // This is the interactive editor requested by the user, so its window must
      // be visible. Only background build helpers should use windowsHide.
      const child = launch(editor, [image], { shell: false, detached: true, windowsHide: false, cwd: path.dirname(editor), stdio: 'ignore' });
      child.once('error', () => resolve({ success: false, error: 'launchFailed' }));
      child.once('spawn', () => { child.unref(); resolve({ success: true }); });
    } catch { resolve({ success: false, error: 'launchFailed' }); }
  });
}
