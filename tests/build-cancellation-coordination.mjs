import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { BuildCancellation, BuildCancelledError } from '../dist/main/services/BuildCancellation.js';
import { BuildWorkspace } from '../dist/main/services/BuildWorkspace.js';
import { runBuildJobs } from '../dist/main/utils/builders/runBuildJobs.js';

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-cancel-coordination-'));
try {
  // Parallel failures/cancellation must drain active jobs and skip queued jobs.
  const control = new BuildCancellation(), started = deferred(), release = deferred();
  let running = 0, queued = false, settled = false;
  const pending = runBuildJobs([
    async () => { if (++running === 2) started.resolve(); await release.promise; control.check(); },
    async () => { if (++running === 2) started.resolve(); await release.promise; control.check(); },
    async () => { queued = true; },
  ], 2, control);
  const failure = assert.rejects(pending, BuildCancelledError).then(() => { settled = true; });
  await started.promise; await control.cancel();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false, 'Active jobs are awaited even after Stop');
  release.resolve(); await failure; assert.equal(queued, false);

  const project = path.join(temporary, 'project'); fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, 'Game.gbaproj'), JSON.stringify({ _resourceType: 'project', id: 'df6f92c9-a2c1-43f8-9c1e-328a964b217f' }));
  const root = path.join(temporary, 'cache'), original = new BuildWorkspace(root, project);
  fs.mkdirSync(path.join(original.work, 'build'), { recursive: true });
  fs.writeFileSync(path.join(original.work, 'build/stable.o'), 'valid object');
  fs.writeFileSync(path.join(original.work, 'build/changed.o'), 'old object');
  fs.writeFileSync(path.join(original.work, 'Game.gba'), 'valid ROM');
  await original.publish(new BuildCancellation());
  const session = new BuildWorkspace(root, project), stop = new BuildCancellation();
  await session.begin(stop);
  fs.writeFileSync(path.join(session.work, 'build/changed.o'), 'partial object');
  fs.writeFileSync(path.join(session.work, 'build/new.o'), 'incomplete new object');
  fs.writeFileSync(path.join(session.work, 'build/partial.bin'), 'partial Butano output');
  fs.writeFileSync(path.join(session.work, 'build/partial.h'), 'partial generated header');
  fs.writeFileSync(path.join(session.work, 'Game.gba'), 'incomplete ROM');
  await stop.cancel(); await session.discardIncomplete();
  assert.equal(fs.readFileSync(path.join(session.work, 'build/stable.o'), 'utf8'), 'valid object');
  assert.equal(fs.existsSync(path.join(session.work, 'build/changed.o')), false);
  assert.equal(fs.existsSync(path.join(session.work, 'build/new.o')), false);
  assert.equal(fs.existsSync(path.join(session.work, 'build/partial.bin')), false);
  assert.equal(fs.existsSync(path.join(session.work, 'build/partial.h')), false);
  assert.equal(fs.readFileSync(path.join(session.completed, 'Game.gba'), 'utf8'), 'valid ROM');
  await assert.rejects(session.publish(stop), BuildCancelledError);
  assert.equal(fs.readFileSync(path.join(session.completed, 'Game.gba'), 'utf8'), 'valid ROM');

  // Execute the actual main-process session functions and Run Live IPC listener.
  const main = fs.readFileSync('src/main/main.ts', 'utf8');
  const sessionSource = main.slice(main.indexOf('let buildInProgress ='), main.indexOf('const runExclusiveExport ='));
  const playSource = main.slice(main.indexOf("ipcMain.on('run-live'"), main.indexOf('// ## RUN-LIVE END'));
  const compileSource = main.slice(main.indexOf('async function transcodeAndCompile()'), main.indexOf('// ## COMPILE PROJECT  END'));
  const transcodeReady = deferred(), transcodeRelease = deferred(), compileReady = deferred(), compileRelease = deferred();
  const events = [], handlers = new Map(); let emulate = 0, compiles = 0, cleans = 0, publishes = 0;
  class FixtureWorkspace {
    work = path.join(temporary, 'fixture-work'); completed = path.join(temporary, 'fixture-completed');
    async begin() {}
    async discardIncomplete() { cleans++; }
    async publish() { publishes++; }
    output() { return path.join(this.completed, 'Game.gba'); }
  }
  const context = vm.createContext({
    BuildCancellation, BuildCancelledError, BuildWorkspace: FixtureWorkspace, path, os, fs,
    windows: { main: {} }, directoryPathProject: project, originalProjectDirectory: project,
    projectSwitchInProgress: false, setBeforeTemporaryCleanup() {},
    sendMainWindowMessage: (channel, payload) => events.push({ channel, ...payload }),
    ipcMain: { on: (name, callback) => handlers.set(name, callback) },
    requestSaveChanges() {}, waitForSaveComplete: async () => {}, getBuildConfig: () => ({}),
    transcodeProject: async ({ outputDir }) => { transcodeReady.resolve(); await transcodeRelease.promise; return { success: true, outputDir }; },
    compileGBA: async () => { compiles++; compileReady.resolve(); await compileRelease.promise; return { success: true, gbaPath: 'Game.gba' }; },
    launchEmulatorWindow: () => { emulate++; }, app: { getPath: () => temporary }, console,
  });
  // projectSwitchInProgress is declared in the extracted source, so avoid duplicate bindings.
  vm.runInContext(ts.transpileModule(sessionSource + '\n' + compileSource + '\n' + playSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText, context);
  const play = handlers.get('run-live')({}, {});
  await transcodeReady.promise;
  const stopping = vm.runInContext('requestBuildCancellation()', context); await stopping;
  assert.equal(vm.runInContext('beginBuild()', context), false, 'New builds are blocked while preparation drains');
  assert.equal(events.filter(event => event.status === 'cancelled').length, 0);
  transcodeRelease.resolve(); await play;
  assert.equal(compiles, 0); assert.equal(emulate, 0); assert.equal(publishes, 0); assert.equal(cleans, 1);
  assert.equal(events.filter(event => event.status === 'cancelled').length, 1);
  assert.equal(events.filter(event => event.channel === 'compile-error' || event.status === 'finished').length, 0);

  // Stop delivered after make starts but before its result is consumed cannot launch Play.
  const latePlay = handlers.get('run-live')({}, {});
  await compileReady.promise;
  await vm.runInContext('requestBuildCancellation()', context);
  compileRelease.resolve(); await latePlay;
  assert.equal(emulate, 0); assert.equal(publishes, 0);
  assert.equal(events.filter(event => event.status === 'cancelled').length, 2);
  assert.equal(vm.runInContext('buildInProgress', context), false);
  console.log('Cancellation coordination passed: job draining, selective cleanup, preserved ROM, blocked builds, one terminal state and late Play cancellation.');
} finally { fs.rmSync(temporary, { recursive: true, force: true }); }
