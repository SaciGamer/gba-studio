import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const options = { windowsHide: true, timeout: 15000, maxBuffer: 12 * 1024 * 1024 };

/** Only names are sent to the renderer. Builds use the saved glyph pixels. */
export async function installedFamilies(): Promise<string[]> {
  const families = new Set<string>();
  const add = (value: string) => {
    const name = value.trim();
    if (name && !name.startsWith('@') && name.length <= 256) families.add(name);
  };
  if (process.platform === 'win32') {
    for (const hive of ['HKLM', 'HKCU']) {
      try {
        const key = hive + '\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts';
        const { stdout } = await execute('reg.exe', ['query', key], options);
        for (const row of stdout.split(/\r?\n/)) {
          const name = row.match(/^\s+(.+?)\s+REG_(?:EXPAND_)?SZ\s+/)?.[1];
          if (name) name.replace(/\s+\((?:TrueType|OpenType|All res)\)$/i, '').split(' & ').forEach(n =>
            add(n.replace(/(?:\s+(?:Regular|Bold|Italic|Oblique))+$/i, '')));
        }
      } catch { /* A per-user font key may not be present. */ }
    }
  } else if (process.platform === 'darwin') {
    const { stdout } = await execute('/usr/sbin/system_profiler', ['SPFontsDataType', '-json'], options);
    for (const item of JSON.parse(stdout).SPFontsDataType ?? []) {
      for (const face of item.typefaces ?? []) if (typeof face.family === 'string') add(face.family);
    }
  } else {
    const { stdout } = await execute('fc-list', ['--format=%{family}\n'], options);
    stdout.split(/[\r\n,]/).forEach(add);
  }
  return [...families].sort((a, b) => a.localeCompare(b));
}
