import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { atomicProjectWrite } from './atomicProjectFile';

/** Persist identity in the source before making a temporary workspace. */
export function ensureProjectIdentity(filePath: string): string {
  const project = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!project || project._resourceType !== 'project') throw new Error('Invalid project entrypoint');
  if (typeof project.id === 'string' && project.id.trim()) return project.id;
  project.id = randomUUID();
  atomicProjectWrite(filePath, JSON.stringify(project, null, 2), true);
  return project.id;
}

/** Read-only for build callers; legacy projects retain the path fallback. */
export function readProjectIdentity(directory: string): string | undefined {
  for (const name of fs.readdirSync(directory).filter(name => name.toLowerCase().endsWith('.gbaproj')).sort()) {
    const project = JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
    if (project?._resourceType === 'project' && typeof project.id === 'string' && project.id.trim()) return project.id;
  }
  return undefined;
}
