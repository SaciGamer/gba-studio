import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readProjectIdentity } from './projectIdentity';
import { BuildCancellation } from './BuildCancellation';

export function projectBuildKey(projectDir: string): string {
  return createHash('sha256').update(readProjectIdentity(projectDir) || path.resolve(projectDir)).digest('hex');
}

/** Stable compiler cwd: UUID keeps Make dependencies and conversion caches reusable. */
export class BuildWorkspace {
  readonly work: string;
  readonly completed: string;
  private readonly staging: string;
  private readonly backup: string;
  private artifacts = new Map<string, string>();
  private started = false;
  constructor(root: string, projectDir: string) {
    const directory = path.join(path.resolve(root), 'workspaces', projectBuildKey(projectDir));
    this.work = path.join(directory, 'work');
    this.completed = path.join(directory, 'completed');
    this.staging = path.join(directory, 'publishing');
    this.backup = path.join(directory, 'previous');
  }
  private async files(root: string, visit: (absolute: string, relative: string) => Promise<void>): Promise<void> {
    if (!fs.existsSync(root)) return;
    const walk = async (directory: string) => {
      for (const entry of (await fs.promises.readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) await walk(absolute);
        else if (entry.isFile()) await visit(absolute, path.relative(root, absolute));
      }
    };
    await walk(root);
  }
  private stamp(file: string): string {
    const stat = fs.statSync(file);
    return `${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
  }
  private intermediate(relative: string): boolean {
    // Butano also writes .bin/.s/generated headers in build/. A killed converter
    // can leave those newer than their inputs; timestamps alone cannot validate them.
    return relative.split(path.sep)[0] === 'build' || /\.(o|d|gba|elf|map)$/i.test(relative);
  }
  async begin(control: BuildCancellation): Promise<void> {
    // Recover publication interrupted between the two directory renames.
    if (!fs.existsSync(this.completed) && fs.existsSync(this.backup)) fs.renameSync(this.backup, this.completed);
    await fs.promises.mkdir(this.work, { recursive: true });
    await this.files(this.work, async (file, relative) => {
      await control.checkpoint();
      if (this.intermediate(relative)) this.artifacts.set(relative, this.stamp(file));
    });
    this.started = true;
  }
  async discardIncomplete(): Promise<void> {
    if (!this.started) return; // Cancellation during the inventory never modified the compiler workspace.
    // Keep valid conversions and unchanged objects; partial compiler outputs cannot seed Make.
    await this.files(this.work, async (file, relative) => {
      if (this.intermediate(relative) && this.artifacts.get(relative) !== this.stamp(file)) await fs.promises.rm(file, { force: true });
      if (file.endsWith('.saving')) await fs.promises.rm(file, { force: true });
    });
    await fs.promises.rm(path.join(this.work, '.build-preparation-cache.json'), { force: true });
    await fs.promises.rm(this.staging, { recursive: true, force: true });
  }
  async publish(control: BuildCancellation): Promise<void> {
    const files: Array<{ file: string; relative: string }> = [];
    const hash = createHash('sha256');
    await this.files(this.work, async (file, relative) => {
      await control.checkpoint();
      if (/build-logs(?:\/|\\)|\.saving$|\.bak$/i.test(relative)) return;
      files.push({ file, relative });
      // Timestamp preservation in preparation/Make makes unchanged builds a cheap publication hit.
      hash.update(relative).update(this.stamp(file));
    });
    const signature = hash.digest('hex');
    const signatureFile = path.join(this.completed, '.completed-signature');
    if (fs.existsSync(signatureFile) && fs.readFileSync(signatureFile, 'utf8') === signature) return;
    await fs.promises.rm(this.staging, { recursive: true, force: true });
    for (const { file, relative } of files) {
      await control.checkpoint();
      const target = path.join(this.staging, relative);
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.copyFile(file, target);
    }
    await fs.promises.writeFile(path.join(this.staging, '.completed-signature'), signature);
    await control.checkpoint();
    // No await between check and commit: Stop cannot split this publication transaction.
    fs.rmSync(this.backup, { recursive: true, force: true });
    if (fs.existsSync(this.completed)) fs.renameSync(this.completed, this.backup);
    try { fs.renameSync(this.staging, this.completed); }
    catch (error) { if (fs.existsSync(this.backup)) fs.renameSync(this.backup, this.completed); throw error; }
    // Failure to prune a backup does not turn a successful build into a failure.
    try { fs.rmSync(this.backup, { recursive: true, force: true }); } catch { /* Next publication retries pruning. */ }
  }
  output(file?: string | null): string | undefined {
    if (!file) return undefined;
    const relative = path.relative(this.work, file);
    if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Compiler output is outside its workspace');
    return path.join(this.completed, relative);
  }
}
