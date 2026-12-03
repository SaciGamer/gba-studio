import fs from 'node:fs';
import path from 'node:path';
import { assetDigest } from './DiskAssetCache';

/** Restore final timestamps across build-only restore/transform cycles. */
export class BuildFileSnapshot {
  private files = new Map<string, { digest: string; modified: number }>();
  private folders = ['src', 'include', 'graphics', 'audio', 'dmg_audio', 'common', 'build'];
  constructor(private root: string) {
    this.walk(this.folders, file => this.files.set(file, { digest: assetDigest(fs.readFileSync(file)), modified: fs.statSync(file).mtimeMs }));
  }
  private walk(folders: string[], visit: (file: string) => void) {
    const walk = (directory: string) => {
      if (!fs.existsSync(directory)) return;
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (entry.isFile() && !entry.name.startsWith('.') && !/\.(o|d|gba|elf|map|txt|bak|saving)$/i.test(entry.name)) visit(file);
      }
    };
    for (const folder of folders) walk(path.join(this.root, folder));
  }
  restore(folders = this.folders) {
    this.walk(folders, file => {
      const stat = fs.statSync(file), previous = this.files.get(file);
      const unchanged = previous && previous.digest === assetDigest(fs.readFileSync(file));
      // Millisecond normalization can be round-tripped by Node on Windows;
      // retaining 100ns precision here would spuriously invalidate Grit.
      const modified = Math.round(unchanged ? previous.modified : stat.mtimeMs);
      if (stat.mtimeMs !== modified) fs.utimesSync(file, stat.atime, new Date(modified));
    });
  }
}
