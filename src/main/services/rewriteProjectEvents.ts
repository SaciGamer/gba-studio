import fs from 'node:fs';
import path from 'node:path';
import { atomicProjectWrite } from './atomicProjectFile';

export function rewriteProjectEvents(projectDirectory: string, rewrite: (command: string, args: Record<string, unknown>) => boolean): void {
  const migrate = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') return false;
    const { command, args } = node as Record<string, unknown>;
    let changed = typeof command === 'string' && !!args && typeof args === 'object' && !Array.isArray(args)
      && rewrite(command, args as Record<string, unknown>);
    for (const child of Object.values(node)) {
      if (migrate(child)) changed = true;
    }
    return changed;
  };

  const visit = (directory: string): void => {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile() && entry.name.endsWith('.gbasres')) {
        const resource = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (migrate(resource)) atomicProjectWrite(file, JSON.stringify(resource, null, 2) + '\n');
      }
    }
  };
  visit(path.join(projectDirectory, 'project'));
}
