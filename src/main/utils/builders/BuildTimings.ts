import fs from 'node:fs';
import path from 'node:path';

/** Small on-disk diagnostics; never part of build inputs or cache ownership. */
export class BuildTimings {
  private started = performance.now();
  private cursor = this.started;
  private stage = 'setup';
  private stages: Record<string, number> = {};
  next(stage: string): void {
    const now = performance.now();
    this.stages[this.stage] = (this.stages[this.stage] ?? 0) + now - this.cursor;
    this.stage = stage;
    this.cursor = now;
  }
  finish(root: string, reused: boolean, success = true): void {
    this.next('done');
    const directory = path.join(root, 'build-logs');
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, 'preparation-profile.json'), JSON.stringify({
      success, reused, milliseconds: performance.now() - this.started, stages: this.stages,
    }, null, 2));
  }
}
