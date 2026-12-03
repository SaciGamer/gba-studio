import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

export function archiveProjectResource(filename: string): void {
  if (!fs.existsSync(filename)) return;
  atomicProjectWrite(`${filename}.bak`, fs.readFileSync(filename));
  fs.unlinkSync(filename);
}

/** Keep the last complete destination in place until its replacement is durable. */
export function atomicProjectWrite(destination: string, contents: string | Buffer, backup = false): void {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.${randomUUID()}.saving`;
  let descriptor: number | undefined;
  try {
    descriptor = fs.openSync(temporary, 'wx');
    fs.writeFileSync(descriptor, contents);
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor);
    descriptor = undefined;
    if (backup && fs.existsSync(destination)) {
      atomicProjectWrite(`${destination}.bak`, fs.readFileSync(destination));
    }
    fs.renameSync(temporary, destination);
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
