import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';

export class BuildCancelledError extends Error {
  constructor() { super('Build cancelled'); this.name = 'BuildCancelledError'; }
}

/** One owner per build. Child processes must close before files can be retired. */
export class BuildCancellation {
  cancelled = false;
  private children = new Map<ChildProcess, Promise<void>>();
  private stopping: Promise<void> | null = null;
  check(): void { if (this.cancelled) throw new BuildCancelledError(); }
  async checkpoint(): Promise<void> {
    await new Promise<void>(resolve => setImmediate(resolve));
    this.check();
  }
  track(child: ChildProcess): void {
    const closed = new Promise<void>(resolve => child.once('close', () => { this.children.delete(child); resolve(); }));
    this.children.set(child, closed);
    if (this.cancelled) void this.stop(child);
  }
  private async stop(child: ChildProcess): Promise<void> {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
    if (process.platform === 'win32') {
      await new Promise<void>(resolve => {
        const killer = spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
        killer.once('error', () => { child.kill(); resolve(); });
        killer.once('close', () => resolve());
      });
    } else child.kill('SIGTERM');
  }
  cancel(): Promise<void> {
    this.cancelled = true;
    return this.stopping ??= (async () => {
      await Promise.all([...this.children.keys()].map(child => this.stop(child)));
      await this.drain();
    })();
  }
  async drain(): Promise<void> {
    while (this.children.size) await Promise.all([...this.children.values()]);
  }
}

const execute = promisify(execFile);
/** Keep Node's string/Buffer overloads for image conversion callers. */
export function managedExecFile(control?: BuildCancellation): typeof execute {
  return (async (file: string, args: string[], options: object = {}) => {
    await control?.checkpoint();
    const pending = execute(file, args, { ...options, windowsHide: true });
    control?.track(pending.child);
    try { const result = await pending; control?.check(); return result; }
    catch (error) { control?.check(); throw error; }
  }) as typeof execute;
}
