import fs from 'fs';

/** Preserve build timestamps when the exact output bytes are already present. */
export function writeBuildFileIfChanged(destination: string, content: string | Uint8Array, encoding: BufferEncoding = 'utf8'): boolean {
  const bytes = typeof content === 'string' ? Buffer.from(content, encoding) : Buffer.from(content);
  try {
    if (fs.readFileSync(destination).equals(bytes)) return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  fs.writeFileSync(destination, bytes);
  return true;
}

/** Read the source before comparing so missing or unreadable inputs still fail. */
export function copyBuildFileIfChanged(source: string, destination: string): boolean {
  return writeBuildFileIfChanged(destination, fs.readFileSync(source));
}
