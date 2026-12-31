import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { validate as isUuid } from 'uuid';
import { imageAssetFilename, imageAssetStem, type ImageAssetIdentity } from '../../../shared/imageAssetIdentity';
import { atomicProjectWrite } from '../atomicProjectFile';
import { catalogFiles, readImageAssetCatalog, renamedImageReferenceChanges } from '../imageAssetCatalog';
import { LAYERED_IMAGE_PROJECT_FORMAT } from '../projectMigration';
import { imageSourcePath, projectPath } from './paths';
import { fingerprint, readSource, type PreparedImage } from './sources';

export interface ImagePlan {
  writes: PreparedImage[];
  /** Only images created by this session can be removed by undo. */
  removals: ImageAssetIdentity[];
}

export function plannedCatalog(catalog: ImageAssetIdentity[], plan: ImagePlan): ImageAssetIdentity[] {
  const changes = new Map(plan.writes.map(item => [item.asset.id, item.asset]));
  const removed = new Set(plan.removals.map(item => item.id));
  return [...catalog.filter(item => !changes.has(item.id) && !removed.has(item.id)), ...changes.values()];
}

interface BackupFile { name: string; exists: boolean }

export function rootKey(root: string) {
  return createHash('sha256').update(path.resolve(root)).digest('hex');
}

function transactionDir(stateRoot: string, root: string) {
  return path.join(stateRoot, 'transactions', rootKey(root));
}

function safeFile(root: string, name: string) {
  const rel = name.replace(/\\/g, '/');
  if (!/^(?:assets\/[^/]+\/.+\.(?:png|bmp)|project\/image-sources\/[a-f0-9-]+\.gbaimage|project\/.+\.gbasres(?:\.bak)?|[^/]+\.gbaproj(?:\.bak)?)$/i.test(rel)
      || rel.split('/').some(part => part === '.' || part === '..' || !part || part.includes(':')))
    throw new Error('pixelImage.invalidPath');
  return projectPath(root, name);
}

/**
 * The journal lives in local application data. Never interpret a transaction
 * supplied by the project itself. The manifest is durable before the first write.
 */
export function recoverImageTransaction(root: string, stateRoot: string): void {
  const directory = transactionDir(stateRoot, root), manifest = path.join(directory, 'pending.json');
  if (!fs.existsSync(manifest)) return;
  const entries: BackupFile[] = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  if (!Array.isArray(entries)) throw new Error('pixelImage.recoveryFailed');
  // Recreate the original sources before removing any newly created files.
  entries.forEach(({ name, exists }, i) => {
    if (exists) atomicProjectWrite(safeFile(root, name), fs.readFileSync(path.join(directory, String(i))));
  });
  for (const entry of entries) if (!entry.exists) fs.rmSync(safeFile(root, entry.name), { force: true });
  finishJournal(directory, entries.length);
}

function finishJournal(directory: string, count: number) {
  fs.rmSync(path.join(directory, 'pending.json'), { force: true });
  for (let i = 0; i < count; i++) fs.rmSync(path.join(directory, String(i)), { force: true });
}

function backup(root: string, stateRoot: string) {
  const directory = transactionDir(stateRoot, root);
  const entries: BackupFile[] = [];
  const recorded = new Set<string>();
  const append = (files: Iterable<string>) => {
    const count = entries.length;
    for (const file of files) {
      const name = path.relative(root, file);
      if (recorded.has(name)) continue;
      const filename = safeFile(root, name);
      const exists = fs.existsSync(filename);
      if (exists) atomicProjectWrite(path.join(directory, String(entries.length)), fs.readFileSync(filename));
      entries.push({ name, exists });
      recorded.add(name);
    }
    if (entries.length !== count) atomicProjectWrite(path.join(directory, 'pending.json'), JSON.stringify(entries));
  };
  return { append, finish: () => finishJournal(directory, entries.length) };
}

export type ProtectProjectFile = (filename: string) => void;

function indexCatalog(root: string) {
  const byId = new Map<string, string>();
  const reserved = new Set<string>();
  for (const file of catalogFiles(root)) {
    const record = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!isUuid(record.id)) throw new Error('pixelImage.invalidId');
    byId.set(record.id, file);
    reserved.add(file.toLowerCase());
  }
  return (asset: ImageAssetIdentity) => {
    const existing = byId.get(asset.id);
    if (existing) return existing;
    const name = imageAssetStem(imageAssetFilename(asset)).toLowerCase().replace(/\s+/g, '')
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '') || 'unnamed';
    let suffix = 0;
    for (;;) {
      const file = projectPath(root, 'project', asset.folder, name + (suffix ? '_' + suffix : ''), 'image-asset.gbasres');
      if (!reserved.has(file.toLowerCase()) && !fs.existsSync(file)) {
        reserved.add(file.toLowerCase());
        byId.set(asset.id, file);
        return file;
      }
      suffix++;
    }
  };
}

/** Prepare explicit source, identity and deletion operations. Never infer deletion from a missing sandbox file. */
function planFiles(root: string, plan: ImagePlan, projectFilename: string) {
  const findRecord = indexCatalog(root);
  const newFiles = new Map<string, Buffer>();
  const renames = plan.writes.flatMap(({ before, asset }) =>
    before && imageAssetFilename(before) !== imageAssetFilename(asset)
      ? [{ asset, oldFilename: imageAssetFilename(before) }] : []);
  const records = renamedImageReferenceChanges(root, renames);
  const deletes = new Set<string>();
  for (const { bytes, asset, before } of plan.writes) {
    const destination = imageSourcePath(root, asset);
    const previous = before && imageSourcePath(root, before);
    if (destination !== previous && fs.existsSync(destination)) {
      if (asset.sourceKind !== 'gbaimage' && before?.originalFilename === imageAssetFilename(asset)) {
        if (!before.originalFingerprint || fingerprint(readSource(root, asset)) !== before.originalFingerprint)
          throw new Error('pixelImage.conflict');
      } else throw new Error('pixelImage.nameConflict');
    }
    newFiles.set(destination, bytes);
    records.set(findRecord(asset), JSON.stringify(asset, null, 2));
    if (previous && previous !== destination &&
        (before?.sourceKind === 'gbaimage' || path.extname(previous).toLowerCase() === '.bmp')) deletes.add(previous);
  }
  for (const asset of plan.removals) {
    deletes.add(findRecord(asset));
    deletes.add(imageSourcePath(root, asset));
  }
  if (plan.writes.some(item => item.asset.sourceKind === 'gbaimage')) {
    if (!projectFilename || path.basename(projectFilename) !== projectFilename || !/\.gbaproj$/i.test(projectFilename))
      throw new Error('pixelImage.invalidPath');
    const entry = projectPath(root, projectFilename);
    const metadata = JSON.parse(records.get(entry) ?? fs.readFileSync(entry, 'utf8'));
    if (!(metadata.projectFormatVersion >= LAYERED_IMAGE_PROJECT_FORMAT)) {
      records.set(entry, JSON.stringify({ ...metadata, projectFormatVersion: LAYERED_IMAGE_PROJECT_FORMAT }, null, 2));
    }
  }
  for (const file of deletes) if (records.has(file) || newFiles.has(file)) throw new Error('pixelImage.nameConflict');
  return {
    root, newFiles, records, deletes,
    files: new Set([...newFiles.keys(), ...records.keys(), ...deletes]),
  };
}

/**
 * Save a group of images together, keeping the previous files recoverable
 * until the rest of the project's save operation succeeds as well.
 */
export function writeImagePlan(roots: string[], plan: ImagePlan, stateRoot: string, projectFilename: string, saveProject: (protect: ProtectProjectFile) => void = () => {}, original?: string): void {
  if (!plan.writes.length && !plan.removals.length) { saveProject(() => {}); return; }
  const targets = [...new Set(roots.map(root => path.resolve(root)))].map(root => planFiles(root, plan, projectFilename));
  // Other project data may take time to serialize after prepare(). Refuse
  // to replace a source changed during that interval. A Save As target is a
  // copy of the sandbox and does not share the original's physical identity.
  if (original) {
    for (const item of plan.writes) {
      if (!item.before || !item.previousFingerprint) continue;
      if (fingerprint(readSource(original, item.before)) !== item.previousFingerprint)
        throw Object.assign(new Error('pixelImage.conflict'), { assetId: item.asset.id, image: item.asset.filename });
    }
    for (const before of plan.removals) {
      if (before.fingerprint && fingerprint(readSource(original, before)) !== before.fingerprint)
        throw Object.assign(new Error('pixelImage.conflict'), { assetId: before.id, image: before.filename });
    }
  }
  const journals = new Map(targets.map(({ root }) => [root, backup(root, stateRoot)]));
  const journalRoots = [...journals.keys()].sort((a, b) => b.length - a.length);
  try {
    for (const target of targets) journals.get(target.root)!.append(target.files);
    for (const { root, newFiles, records } of targets) {
      for (const [file, bytes] of newFiles) {
        atomicProjectWrite(file, bytes);
        if (!fs.readFileSync(file).equals(bytes)) throw new Error('pixelImage.verifyFailed');
      }
      for (const [file, data] of records) {
        atomicProjectWrite(file, data);
        if (fs.readFileSync(file, 'utf8') !== data) throw new Error('pixelImage.verifyFailed');
      }
      const catalog = readImageAssetCatalog(root);
      for (const item of plan.writes) {
        const asset = catalog.find(a => a.id === item.asset.id);
        if (!asset || fingerprint(readSource(root, asset)) !== item.asset.fingerprint)
          throw new Error('pixelImage.verifyFailed');
      }
    }
    for (const { deletes } of targets) for (const filename of deletes) fs.rmSync(filename, { force: true });
    saveProject(filename => {
      const root = journalRoots.find(root => {
        const relative = path.relative(root, filename);
        return relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
      });
      if (!root) throw new Error('pixelImage.invalidPath');
      journals.get(root)!.append([filename]);
    });
  } catch (error) {
    for (const { root } of targets.reverse()) recoverImageTransaction(root, stateRoot);
    throw error;
  }
  for (const journal of journals.values()) journal.finish();
}
