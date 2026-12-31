import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-save-safety-'));
try {
  const result = await build({ stdin: { resolveDir: process.cwd(), contents: `
    export * from './src/main/services/atomicProjectFile';
    export * from './src/main/services/tempProjectCleanup';
    export * from './src/main/states/tempProjectState';
  ` }, bundle: true, write: false, platform: 'node', format: 'esm' });
  const modulePath = path.join(root, 'safety.mjs');
  fs.writeFileSync(modulePath, result.outputFiles[0].text);
  const { atomicProjectWrite, removableProjectSandboxes, setCurrentActiveSandboxDirectory, containsOpenProject } = await import(pathToFileURL(modulePath).href);
  const projects = path.join(root, 'projects');
  const active = path.join(projects, 'active');
  const inactive = path.join(projects, 'inactive');
  fs.mkdirSync(active, { recursive: true });
  fs.mkdirSync(inactive, { recursive: true });
  setCurrentActiveSandboxDirectory(null);
  assert.deepEqual(removableProjectSandboxes(projects), [], 'Missing workspace state preserves all recovery folders');
  setCurrentActiveSandboxDirectory(active);
  assert.deepEqual(removableProjectSandboxes(projects), [inactive]);
  assert.deepEqual(removableProjectSandboxes(projects, [inactive]), []);
  setCurrentActiveSandboxDirectory(active, inactive);
  assert.deepEqual(removableProjectSandboxes(projects), [], 'The original source is protected when opened from a temporary copy');
  assert.equal(containsOpenProject(inactive), true);
  assert.equal(containsOpenProject(path.join(active, 'build')), true);
  setCurrentActiveSandboxDirectory(path.join(active, 'nested'));
  assert.deepEqual(removableProjectSandboxes(projects), [inactive], 'An ancestor of the active workspace is protected');

  const destination = path.join(active, 'Game.gbaproj');
  atomicProjectWrite(destination, '{"generation":1}');
  atomicProjectWrite(destination, '{"generation":2}', true);
  assert.equal(JSON.parse(fs.readFileSync(destination)).generation, 2);
  assert.equal(JSON.parse(fs.readFileSync(destination + '.bak')).generation, 1);
  const originalRename = fs.renameSync;
  fs.renameSync = (source, target) => {
    if (target === destination) throw new Error('Simulated replacement failure');
    return originalRename(source, target);
  };
  try {
    assert.throws(() => atomicProjectWrite(destination, '{"generation":3}', true), /Simulated/);
    assert.equal(JSON.parse(fs.readFileSync(destination)).generation, 2, 'Replacement failure preserves the complete destination');
  } finally { fs.renameSync = originalRename; }
  assert.equal(fs.readdirSync(active).some(file => file.endsWith('.saving')), false);

  // Exit the writer at the exact point before publishing a fully written replacement.
  const interrupted = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import fs from 'node:fs';
    import { atomicProjectWrite } from ${JSON.stringify(pathToFileURL(modulePath).href)};
    const destination = ${JSON.stringify(destination)};
    const rename = fs.renameSync;
    fs.renameSync = (source, target) => { if (target === destination) process.exit(73); return rename(source, target); };
    atomicProjectWrite(destination, '{"generation":4}', true);
  `], { encoding: 'utf8', windowsHide: true });
  assert.equal(interrupted.status, 73, interrupted.stderr);
  assert.equal(JSON.parse(fs.readFileSync(destination)).generation, 2, 'Abrupt process exit preserves the published project');
  assert.equal(JSON.parse(fs.readFileSync(destination + '.bak')).generation, 2);
  const fixtureMocks = {
    '@/main': 'export const windows={};export const directoryPathProject=null;export const originalProjectDirectory=null;',
    '@/controllers/SettingsController': 'export const SettingsController={getInstance:()=>({})};',
    '@/handlers/preferenceHandlers': 'export const getPreferences=()=>({tempProjectBackupLimit:0});export const updatePreferences=()=>{};',
    '@/mainI18n': 'export const formatMainWindowTitle=()=>"";',
  };
  const service = await build({ stdin: {resolveDir:process.cwd(), contents:`export * from './src/main/services/saveSettingsService';export * from './src/main/states/tempProjectState';`}, bundle:true,write:false,platform:'node',format:'esm',alias:{'@':path.resolve('src/main')},plugins:[{name:'fixtures',setup(builder){
    builder.onResolve({filter:/^@\//},args=>args.path in fixtureMocks?{path:args.path,namespace:'fixture'}:undefined);
    builder.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:fixtureMocks[args.path],loader:'js'}));
  }}]});
  const servicePath=path.join(root,'service.mjs');fs.writeFileSync(servicePath,service.outputFiles[0].text);
  const isolated=await import(pathToFileURL(servicePath).href);
  const sandboxRoot=path.join(root,'gba-studio-temp','projects');
  const open=path.join(sandboxRoot,'open');const obsolete=path.join(sandboxRoot,'obsolete');
  fs.mkdirSync(open,{recursive:true});fs.mkdirSync(obsolete,{recursive:true});
  const projectFile=path.join(open,'Game.gbaproj');fs.writeFileSync(projectFile,'{"_resourceType":"project","generation":1}');
  isolated.setCurrentActiveSandboxDirectory(open,open);
  const tmpdir=os.tmpdir;os.tmpdir=()=>root;
  try {
    const prepared=isolated.prepareProjectSandbox(projectFile);
    assert.equal(fs.existsSync(projectFile),true,'Zero retention cannot delete the open project while switching');
    assert.equal(fs.existsSync(obsolete),false,'Unprotected old copies are still pruned');
    assert.equal(JSON.parse(fs.readFileSync(path.join(prepared.sandboxDirectory,'Game.gbaproj'))).generation,1,'The new sandbox is complete before pruning');
    assert.throws(()=>isolated.prepareProjectSandbox(path.join(root,'missing','Game.gbaproj')));
    assert.equal(fs.existsSync(path.join(prepared.sandboxDirectory,'Game.gbaproj')),true,'Failed project opening preserves the active sandbox');
    fs.writeFileSync(path.join(open, 'Game.gbaproj.saving'), 'incomplete');
    const openedSandbox = await isolated.prepareProjectSandboxForOpen(projectFile);
    assert.equal(JSON.parse(fs.readFileSync(path.join(openedSandbox, 'Game.gbaproj'))).generation, 1);
    assert.equal(fs.existsSync(path.join(openedSandbox, 'Game.gbaproj.saving')), false);
    assert.equal(fs.existsSync(path.join(prepared.sandboxDirectory, 'Game.gbaproj')), true);
  } finally {os.tmpdir=tmpdir;}
  console.log('Project save safety: active/unknown workspace protection, backups, failed replacement and abrupt writer exit passed.');
} finally {
  assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(root).startsWith('gba-save-safety-'));
  fs.rmSync(root, { recursive: true, force: true });
}
