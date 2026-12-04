import fs from 'node:fs';
import path from 'node:path';

export function bundledImageMagick(...roots: string[]): string | undefined {
  const executable = process.platform === 'win32' ? 'magick.exe' : 'magick';
  const layout = process.platform === 'darwin' ? ['ImageMagick-7.0.10', 'bin'] : [];
  return roots
    .filter(Boolean)
    .map(root => path.resolve(root, 'bin', 'image-magick', ...layout, executable))
    .find(candidate => fs.existsSync(candidate));
}
