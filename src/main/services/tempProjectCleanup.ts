import fs from 'fs';
import path from 'path';
import { getCurrentActiveSandboxDirectory, getProtectedProjectDirectories } from '../states/tempProjectState';

function canonical(directory: string): string {
  const resolved = fs.existsSync(directory) ? fs.realpathSync(directory) : path.resolve(directory);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** Only direct, real directories in the sandbox root may be removed. */
export function removableProjectSandboxes(projectRoot: string, protectedDirectories: string[] = []): string[] {
  const active = getCurrentActiveSandboxDirectory();
  // An unknown workspace must never authorize deletion of recovery copies.
  if (!active || !fs.existsSync(projectRoot)) return [];
  const protectedPaths = [...getProtectedProjectDirectories(), ...protectedDirectories].map(canonical);
  const root = canonical(projectRoot);
  return fs.readdirSync(projectRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.isSymbolicLink())
    .map(entry => path.join(projectRoot, entry.name))
    .filter(candidate => {
      const target = canonical(candidate);
      if (canonical(path.dirname(target)) !== root) return false;
      return !protectedPaths.some(protectedPath => {
        const relative = path.relative(target, protectedPath);
        return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
      });
    });
}

export function containsOpenProject(directory: string): boolean {
  const candidate = canonical(directory);
  return getProtectedProjectDirectories().some(protectedDirectory => {
    const protectedPath = canonical(protectedDirectory);
    return [path.relative(candidate, protectedPath), path.relative(protectedPath, candidate)]
      .some(relative => relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative)));
  });
}
