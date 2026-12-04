import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { BuildCancellation, BuildCancelledError, managedExecFile } from '../dist/main/services/BuildCancellation.js';
import { BuildWorkspace } from '../dist/main/services/BuildWorkspace.js';
import { transcodeProject } from '../dist/main/utils/projectTranscoder/transcode-project.js';
import { encodeSpriteBmp } from '../dist/main/utils/builders/spriteCanvasPixels.js';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-incremental-session-'));
const compilerModule = path.resolve(`dist/main/utils/gbaCompiler/session-verification-${process.pid}.mjs`);
const projectId = 'd7758ea6-0fca-4381-b07a-84f6f8ced6da';
const sceneId = 'cbdb2af2-8ce5-481d-9054-8c5a77563322';
const backgroundId = 'd79d4696-e85b-4470-b0c7-bd5d9b8f1929';
const root = path.join(temporary, 'builds');
const project = path.join(temporary, 'first-opening');
const events = [];
globalThis.recordBuildEvent = (channel, payload) => events.push({ channel, ...payload });
try {
  fs.mkdirSync(path.join(project, 'project'), { recursive: true });
  fs.mkdirSync(path.join(project, 'assets/backgrounds'), { recursive: true });
  const save = (name, value) => fs.writeFileSync(path.join(project, name), JSON.stringify(value, null, 2));
  save('Game.gbaproj', { _resourceType: 'project', id: projectId, name: 'Incremental Test' });
  save('project/settings.gbasres', { _resourceType: 'settings', startSceneId: sceneId, startX: 0, startY: 0 });
  save('project/scene.gbasres', { _resourceType: 'scene', id: sceneId, name: 'Room', sceneType: 'Logo', width: 240, height: 160, backgrounds: [{ layerId: 0, backgroundId }], script: [] });
  save('project/background.gbasres', { _resourceType: 'background', id: backgroundId, name: 'Room', filename: 'room.bmp', imageWidth: 240, imageHeight: 160 });
  const pixels = new Uint8Array(240 * 160 * 4);
  for (let index = 0; index < pixels.length; index += 4) pixels.set([64, 128, 192, 255], index);
  fs.writeFileSync(path.join(project, 'assets/backgrounds/room.bmp'), encodeSpriteBmp(pixels, 240, 160));
  await build({ entryPoints: ['src/main/utils/gbaCompiler/compile-gba.ts'], outfile: compilerModule, bundle: true, platform: 'node', format: 'esm', plugins: [{
    name: 'main-window-fixture', setup(builder) {
      builder.onResolve({ filter: /^(@\/main|electron-is-dev)$/ }, args => ({ path: args.path, namespace: 'fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: args.path === '@/main'
        ? 'export const sendMainWindowMessage=(channel,payload)=>globalThis.recordBuildEvent(channel,payload);'
        : 'export default true;' }));
    },
  }] });
  const { default: compile } = await import(pathToFileURL(compilerModule).href);
  const workspace = new BuildWorkspace(root, project);
  const objects = () => {
    const result = new Map();
    const walk = folder => {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const file = path.join(folder, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (file.endsWith('.o')) result.set(path.relative(workspace.work, file), fs.statSync(file).mtimeMs);
      }
    };
    walk(workspace.work); return result;
  };
  const prepare = async (session, control, source = project) => {
    await session.begin(control);
    const result = await transcodeProject({ projectDir: source, outputDir: session.work, cancellation: control, shouldCancel: () => control.cancelled, parallel: 2 });
    control.check(); assert.equal(result.success, true, result.message);
    return JSON.parse(fs.readFileSync(path.join(session.work, 'build-logs/preparation-profile.json')));
  };
  const first = new BuildCancellation();
  assert.equal((await prepare(workspace, first)).reused, false);
  const native = await compile({ buildDir: workspace.work, parallel: 2, optimizationLevel: 'O2', managed: true, cancellation: first });
  assert.ok(native.success && native.gbaPath);
  await workspace.publish(first);
  const lastRom = fs.readFileSync(workspace.output(native.gbaPath));
  const nativeObjects = objects();
  assert.ok(nativeObjects.size > 5);
  const signatureTime = fs.statSync(path.join(workspace.completed, '.completed-signature')).mtimeMs;

  const second = new BuildWorkspace(root, project), unchanged = new BuildCancellation();
  assert.equal((await prepare(second, unchanged)).reused, true, 'No changes must bypass preparation');
  await compile({ buildDir: second.work, parallel: 2, optimizationLevel: 'O2', managed: true, cancellation: unchanged });
  assert.deepEqual(objects(), nativeObjects, 'Make must preserve every native object without input changes');
  await second.publish(unchanged);
  assert.equal(fs.statSync(path.join(second.completed, '.completed-signature')).mtimeMs, signatureTime, 'Unchanged Play must not copy the completed build again');

  const reopened = path.join(temporary, 'another-day');
  fs.cpSync(project, reopened, { recursive: true });
  const reopenedWorkspace = new BuildWorkspace(root, reopened), reopenControl = new BuildCancellation();
  assert.equal(reopenedWorkspace.work, workspace.work, 'UUID must retain compiler cwd across temporary paths');
  assert.equal((await prepare(reopenedWorkspace, reopenControl, reopened)).reused, true, 'A new sandbox path must retain preparation reuse');
  await compile({ buildDir: reopenedWorkspace.work, parallel: 2, optimizationLevel: 'O2', managed: true, cancellation: reopenControl });
  assert.deepEqual(objects(), nativeObjects);

  save('project/settings.gbasres', { _resourceType: 'settings', startSceneId: sceneId, startX: 8, startY: 0 });
  const changed = new BuildWorkspace(root, project), changeControl = new BuildCancellation();
  assert.equal((await prepare(changed, changeControl)).reused, false);
  await compile({ buildDir: changed.work, parallel: 2, optimizationLevel: 'O2', managed: true, cancellation: changeControl });
  const changedObjects = objects();
  const modified = [...changedObjects].filter(([file, modified]) => nativeObjects.get(file) !== modified);
  assert.ok(modified.length > 0 && modified.length < nativeObjects.size, 'A settings edit must rebuild a subset of native objects');
  assert.deepEqual(fs.readFileSync(workspace.output(native.gbaPath)), lastRom, 'A build in progress cannot overwrite the completed ROM');

  // Cancel a native process and await actual closure before deleting partial objects.
  const cancelling = new BuildWorkspace(root, project), stop = new BuildCancellation();
  save('project/settings.gbasres', { _resourceType: 'settings', startSceneId: sceneId, startX: 16, startY: 0 });
  await prepare(cancelling, stop);
  const pending = compile({ buildDir: cancelling.work, parallel: 2, optimizationLevel: 'O2', managed: true, cancellation: stop });
  const timer = setTimeout(() => void stop.cancel(), 40);
  await assert.rejects(pending, error => error.name === 'BuildCancelledError');
  clearTimeout(timer); await stop.drain(); await cancelling.discardIncomplete();
  assert.deepEqual(fs.readFileSync(workspace.output(native.gbaPath)), lastRom, 'Native cancellation must preserve the completed ROM');
  assert.equal(fs.existsSync(path.join(workspace.work, '.build-preparation-cache.json')), false);
  assert.equal(events.some(event => event.status === 'finished' || event.channel === 'compile-error'), false, 'Managed compiler cannot release UI or emit duplicate errors');
  assert.ok(objects().size > 0, 'Cancellation preserves unchanged native objects');
  const resumed = new BuildWorkspace(root, project), resumeControl = new BuildCancellation();
  await prepare(resumed, resumeControl);
  const resumedNative = await compile({ buildDir: resumed.work, parallel: 2, optimizationLevel: 'O2', managed: true, cancellation: resumeControl });
  assert.equal(resumedNative.success, true, 'A cancelled incremental build can resume safely');
  const resumedObjects = objects();
  assert.ok([...changedObjects].some(([file, time]) => resumedObjects.get(file) === time), 'Resuming cancellation reuses valid objects');

  // Cancel inside preparation and ensure it never reaches a subsequent stage.
  save('project/settings.gbasres', { _resourceType: 'settings', startSceneId: sceneId, startX: 24, startY: 0 });
  const preparationStop = new BuildCancellation();
  let reachedAssets = false;
  const cancelledPreparation = await transcodeProject({ projectDir: project, outputDir: workspace.work, cancellation: preparationStop,
    shouldCancel: () => preparationStop.cancelled,
    onProgress: (_message, key) => { if (key === 'compiler.resources') void preparationStop.cancel(); if (key === 'compiler.assets') reachedAssets = true; },
  });
  assert.equal(cancelledPreparation.success, false); assert.equal(reachedAssets, false);

  const assetStop = new BuildCancellation();
  let stoppedButano = false;
  const stoppedAssets = await transcodeProject({ projectDir: project, outputDir: path.join(temporary, 'cancel-butano'), cancellation: assetStop,
    shouldCancel: () => assetStop.cancelled, parallel: 2,
    onProgress: (message, key) => { if (!key && !stoppedButano) { stoppedButano = true; void assetStop.cancel(); } },
  });
  await assetStop.drain();
  assert.equal(stoppedButano, true, 'The Butano process actually started before cancellation');
  assert.equal(stoppedAssets.success, false);

  // Conversion processes and queued parallel jobs honor the same cancellation owner.
  const processStop = new BuildCancellation();
  const started = path.join(temporary, 'process-started');
  const lateWrite = path.join(temporary, 'must-not-exist');
  const conversion = managedExecFile(processStop)(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(started)},'ready');setTimeout(()=>require('fs').writeFileSync(${JSON.stringify(lateWrite)},'late'),10000)`]);
  const rejectedConversion = assert.rejects(conversion, BuildCancelledError);
  while (!fs.existsSync(started)) await new Promise(resolve => setTimeout(resolve, 10));
  await processStop.cancel(); await rejectedConversion; await processStop.drain();
  assert.equal(fs.existsSync(lateWrite), false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(project, 'Game.gbaproj'))).id, projectId);
  console.log(`Incremental build sessions passed: ${nativeObjects.size} native objects reused, ${modified.length} rebuilt for one edit; UUID reopen, completed-ROM preservation, native/preparation/conversion cancellation and single-owner events.`);
} finally {
  delete globalThis.recordBuildEvent;
  fs.rmSync(compilerModule, { force: true });
  fs.rmSync(temporary, { recursive: true, force: true });
}
