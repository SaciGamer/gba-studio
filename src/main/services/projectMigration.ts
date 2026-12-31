import fs from 'fs';
import path from 'path';
import { atomicProjectWrite } from './atomicProjectFile';
import { migrateMusicReferences } from './migrateMusicReferences';
import { migrateConditionInputs } from './migrateConditionInputs';
import { migrateAudioResources } from './migrateAudioResources';

// Project compatibility is independent of the engine and event schema versions.
export const PROJECT_FORMAT_VERSION = 2;
// Earlier catalogs archive resources without matching raster files. Only opt
// into this guard on a deliberate save of an editable image, never on open.
export const LAYERED_IMAGE_PROJECT_FORMAT = 3;

// Register irreversible resource transformations in ascending release order.
const migrations: Array<{ version: string; format?: number; apply: (directory: string) => void }> = [
  { version: '0.5.1', apply: migrateMusicReferences },
  { version: '0.6.0', apply: migrateConditionInputs },
  { version: '0.6.0', format: 2, apply: migrateAudioResources },
];

function compareVersions(left: unknown, right: string): number {
  const numbers = (version: unknown) => typeof version === 'string'
    ? (version.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/i)?.slice(1).map(Number) ?? [0, 0, 0])
    : [0, 0, 0];
  const before = numbers(left);
  const after = numbers(right);
  return before[0] - after[0] || before[1] - after[1] || before[2] - after[2];
}

function pendingMigrations(project: Record<string, unknown>, appVersion: string) {
  if (compareVersions(project._version, appVersion) > 0) return [];
  const format = typeof project.projectFormatVersion === 'number' ? project.projectFormatVersion : 0;
  return migrations.filter(step => compareVersions(step.version, appVersion) <= 0
    && (compareVersions(project._version, step.version) < 0 || step.format !== undefined && format < step.format));
}

export function requiresProjectMigration(project: Record<string, unknown>, appVersion: string): boolean {
  return projectMigrationStatus(project) === 'legacy' || pendingMigrations(project, appVersion).length > 0;
}

export function migrateProjectResources(projectDirectory: string, project: Record<string, unknown>, appVersion: string): void {
  for (const migration of pendingMigrations(project, appVersion)) {
    migration.apply(projectDirectory);
  }
}

export function readProjectMetadata(filePath: string): Record<string, unknown> {
  const project = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!project || project._resourceType !== 'project') throw new Error('Invalid project entrypoint');
  return project;
}

export function projectMigrationStatus(project: Record<string, unknown>): 'legacy' | 'current' | 'newer' {
  const version = project.projectFormatVersion;
  if (version === PROJECT_FORMAT_VERSION || version === LAYERED_IMAGE_PROJECT_FORMAT) return 'current';
  if (typeof version === 'number' && version > PROJECT_FORMAT_VERSION) return 'newer';
  return 'legacy';
}

export function recordProjectMigration(filePath: string, appVersion?: string, protect?: (filename: string) => void): void {
  const project = readProjectMetadata(filePath);
  const status = projectMigrationStatus(project);
  if (status === 'newer') throw new Error('Project format requires a newer GBA Studio');
  const version = appVersion && compareVersions(project._version, appVersion) < 0 ? appVersion : project._version;
  if (status === 'legacy' || version !== project._version) {
    protect?.(filePath);
    protect?.(filePath + '.bak');
    atomicProjectWrite(filePath, JSON.stringify({ ...project, _version: version, projectFormatVersion: project.projectFormatVersion === LAYERED_IMAGE_PROJECT_FORMAT ? LAYERED_IMAGE_PROJECT_FORMAT : PROJECT_FORMAT_VERSION }, null, 2), true);
  }
}

let projectToStamp: { file: string; appVersion: string } | undefined;

export function setApprovedProjectMigration(filePath?: string, appVersion?: string): void {
  projectToStamp = filePath && appVersion ? { file: path.resolve(filePath), appVersion } : undefined;
}

export function saveApprovedProjectMigration(originalDirectory: string, sandboxDirectory: string, protect?: (filename: string) => void): void {
  if (!projectToStamp || path.dirname(projectToStamp.file) !== path.resolve(originalDirectory)) return;
  const { file, appVersion } = projectToStamp;
  const sandboxFile = path.join(sandboxDirectory, path.basename(file));
  recordProjectMigration(sandboxFile, appVersion, protect);
  if (path.resolve(sandboxFile) !== file) recordProjectMigration(file, appVersion, protect);
}
