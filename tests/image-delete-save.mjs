import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { build } from 'esbuild';
import { deleteImageAsset } from '../dist/main/services/imageAssetCatalog.js';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-image-delete-save-'));
globalThis.saveFixture = { sandbox: path.join(temporary, 'working'), original: path.join(temporary, 'original') };
const mocks = {
  '@/main': 'export const directoryPathProject=globalThis.saveFixture.sandbox;export const originalProjectDirectory=globalThis.saveFixture.original;export const windows={};',
  '@/controllers/SettingsController': 'export const SettingsController={getInstance:()=>({setIsSaved:()=>{},isSaved:()=>false})};',
  '@/handlers/preferenceHandlers': 'export const getPreferences=()=>({});export const updatePreferences=()=>{};',
  '@/states/tempProjectState': 'export const setCurrentActiveSandboxDirectory=()=>{};',
  '@/mainI18n': 'export const formatMainWindowTitle=()=>"";',
};
try {
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: "export {saveChanges} from './src/main/services/saveSettingsService';" }, bundle: true, write: false, platform: 'node', format: 'esm', alias: { '@': path.resolve('src/main') }, plugins: [{ name: 'fixture', setup(builder) {
    builder.onResolve({ filter: /^@\// }, args => args.path in mocks ? { path: args.path, namespace: 'fixture' } : undefined);
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path], loader: 'js' }));
  } }] });
  const { saveChanges } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
  const roots = Object.values(globalThis.saveFixture);
  for (const root of roots) {
    fs.mkdirSync(path.join(root, 'project'), { recursive: true });
    fs.mkdirSync(path.join(root, 'assets/backgrounds'), { recursive: true });
    fs.writeFileSync(path.join(root, 'assets/backgrounds/Selected.png'), 'selected');
  }
  let backgrounds = [
    { id: 'b1881819-e366-47ac-8319-aa1fa7921168', _resourceType: 'background', name: 'Selected', filename: 'Selected.png', hd: false, _saved: false },
    { id: '3b8e54a5-c5f0-4218-b731-0fa93a5e0f74', _resourceType: 'background', name: 'Unsaved copy', filename: 'Selected.png', hd: false, _saved: false },
    { id: '8390224e-5efa-4736-8aa2-c868028ddca1', _resourceType: 'background', name: 'HD', filename: 'Selected.png', hd: true, _saved: false },
  ];
  assert.equal(saveChanges([[backgrounds[0]], { _resourceType: 'setting-utils' }], { persistToOriginal: true }), true);
  const source = fs.readFileSync('src/renderer/frontend/src/components/resourceEditors/AssetLibraryEditor.tsx', 'utf8');
  const effect = source.slice(source.indexOf('  const deletingImage ='), source.indexOf('  const selectedItemPath ='));
  assert.ok(effect.includes('gba-studio:image-delete-request'));
  let confirm;
  const window = new EventTarget();
  window.electronAPI = { deleteProjectImageAsset: (folder, filename) => deleteImageAsset(roots, folder, filename) };
  vm.runInNewContext(ts.transpile(effect, { target: ts.ScriptTarget.ES2020 }), {
    kind: 'images', selectedItem: { name: 'Selected.png', group: 'Backgrounds' }, window, CustomEvent: Event,
    useRef: value => ({ current: value }), useEffect: callback => callback(), isModalOpen: () => false,
    setBackgrounds: update => { backgrounds = update(backgrounds); }, setSelected: () => {},
    assetSelectionExplicit: { current: false }, clearProjectAssetFileCache: () => {},
    modal: { confirm: options => { confirm = options; } }, message: { success() {}, error() {} }, t: key => key,
  });
  window.dispatchEvent(new Event('gba-studio:image-delete-request'));
  await confirm.onOk();
  assert.equal(backgrounds[0]._deleted, true);
  assert.equal(backgrounds[1]._deleted, true, 'Unsaved configurations sharing the deleted source must also be removed');
  assert.equal(backgrounds[2]._deleted, undefined, 'The same filename in HD is independent');
  assert.equal(saveChanges([backgrounds.slice(0, 2), { _resourceType: 'setting-utils' }], { persistToOriginal: true }), true);
  for (const root of roots) {
    const files = fs.readdirSync(path.join(root, 'project'), { recursive: true });
    assert.equal(files.some(file => /(?:background|image-asset)\.gbasres$/.test(file)), false, 'Save must not recreate the deleted resource or identity');
  }
  console.log('Images Editor deletion and subsequent Save passed: persisted and unsaved configurations removed, HD preserved, no resource recreated.');
} finally {
  assert.equal(path.dirname(temporary), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temporary).startsWith('gba-image-delete-save-'));
  fs.rmSync(temporary, { recursive: true, force: true });
  delete globalThis.saveFixture;
}
