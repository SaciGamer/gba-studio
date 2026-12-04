import path from 'path';

let currentActiveSandboxDirectory: string | null = null;
let currentOriginalProjectDirectory: string | null = null;

export function setCurrentActiveSandboxDirectory(directory: string | null, originalDirectory: string | null = null): void {
  currentActiveSandboxDirectory = directory ? path.resolve(directory) : null;
  currentOriginalProjectDirectory = originalDirectory ? path.resolve(originalDirectory) : null;
}

export function getProtectedProjectDirectories(): string[] {
  return [currentActiveSandboxDirectory, currentOriginalProjectDirectory].filter((directory): directory is string => Boolean(directory));
}

export function getCurrentActiveSandboxDirectory(): string | null {
  return currentActiveSandboxDirectory;
}

let beforeTemporaryCleanup: (() => Promise<void>) | undefined;
export function setBeforeTemporaryCleanup(action: () => Promise<void>): void { beforeTemporaryCleanup = action; }
export async function waitBeforeTemporaryCleanup(): Promise<void> { await beforeTemporaryCleanup?.(); }
