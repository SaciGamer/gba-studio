import { migrateSpriteIdentities } from '../dist/shared/spriteIdentity.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-deleted-entries-'));
globalThis.saveFixture = { sandbox: path.join(temporary, 'working'), original: path.join(temporary, 'original') };
const mocks = {
  '@/main': 'export let directoryPathProject=globalThis.saveFixture.sandbox; export const useSandbox=path=>{directoryPathProject=path;}; export const originalProjectDirectory=globalThis.saveFixture.original; export const windows={};',
  '@/controllers/SettingsController': 'export const SettingsController={getInstance:()=>({setIsSaved:()=>{},isSaved:()=>false})};',
  '@/handlers/preferenceHandlers': 'export const getPreferences=()=>({}); export const updatePreferences=()=>{};',
  '@/states/tempProjectState': 'export const setCurrentActiveSandboxDirectory=()=>{};',
  '@/mainI18n': 'export const formatMainWindowTitle=()=>"";',
};
try {
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `export {saveChanges} from './src/main/services/saveSettingsService'; export {loadSettings} from './src/main/services/loadSettingsService'; export {useSandbox} from '@/main'; export * from './src/shared/projectCollectionEntries';` }, bundle: true, write: false, platform: 'node', format: 'esm', alias: { '@': path.resolve('src/main') }, plugins: [{ name: 'fixtures', setup(builder) {
    builder.onResolve({ filter: /^@\// }, args => args.path in mocks ? { path: args.path, namespace: 'fixture' } : undefined);
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path], loader: 'js' }));
  } }] });
  const { saveChanges, loadSettings, useSandbox, pruneDeletedProjectEntries, hasDeletedProjectEntries } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
  const sprite = {
    _resourceType: 'sprite', id: '01f233b7-f04e-4b1d-973f-d5f118cd4b21', name: 'Original', filename: 'Original.png',
    playerAnimationStates: [], playerAnimations: [],
  };
  for (const root of Object.values(globalThis.saveFixture)) fs.mkdirSync(path.join(root, 'project'), { recursive: true });
  for (const name of ['Original', 'Renamed Hero', 'Hero Final', 'Hero Final']) {
    sprite.name = name; sprite.filename = name + '.png';
    assert.equal(saveChanges([[sprite], { _resourceType: 'setting-utils' }], { persistToOriginal: true }), true);
    for (const root of Object.values(globalThis.saveFixture)) {
      const folder = path.join(root, 'project', 'sprites');
      const saved = fs.readdirSync(folder).flatMap(entry => {
        const resource = path.join(folder, entry, 'sprite.gbasres');
        return fs.existsSync(resource) ? [JSON.parse(fs.readFileSync(resource, 'utf8'))] : [];
      });
      assert.equal(saved.length, 1, 'Renaming must not leave the previous sprite resource for transcode');
      assert.equal(saved[0].id, sprite.id);
      assert.equal(saved[0].filename, sprite.filename);
    }
  }
  // Intentionally invalid ID: simulate a resource saved before UUID migration.
  const oldSprite = { ...sprite, id: 'old-sheet', name: 'Legacy', filename: 'Legacy.png' };
  assert.equal(saveChanges([[oldSprite], { _resourceType: 'setting-utils' }], { persistToOriginal: true }), true);
  const [upgraded] = migrateSpriteIdentities([oldSprite]);
  assert.equal(saveChanges([[upgraded], { _resourceType: 'setting-utils' }], { persistToOriginal: true }), true);
  for (const root of Object.values(globalThis.saveFixture)) {
    const folder = path.join(root, 'project', 'sprites');
    const saved = fs.readdirSync(folder).flatMap(entry => {
      const resource = path.join(folder, entry, 'sprite.gbasres');
      return fs.existsSync(resource) ? [JSON.parse(fs.readFileSync(resource, 'utf8'))] : [];
    });
    assert.equal(saved.length, 2);
    assert.ok(!saved.some(resource => resource.id === oldSprite.id));
    assert.ok(saved.some(resource => resource.id === upgraded.id));
    assert.ok(saved.every(resource => !('_previousId' in resource)));
  }
  const deleted = { ...sprite, id: 'e806f367-b16f-4f90-804d-e40c72fcc3d3', name: 'Reused', filename: 'Reused.png', _deleted: true };
  const replacement = { ...sprite, id: 'a8424dce-1648-45bd-bf4b-a6b1cc3f40e5', name: 'Reused', filename: 'Reused.png' };
  for (let repeat = 0; repeat < 2; repeat++) {
    assert.equal(saveChanges([[replacement, deleted], { _resourceType: 'setting-utils' }], { persistToOriginal: true }), true);
    for (const root of Object.values(globalThis.saveFixture)) {
      const folder = path.join(root, 'project/sprites');
      const saved = fs.readdirSync(folder).flatMap(entry => {
        const file = path.join(folder, entry, 'sprite.gbasres');
        return fs.existsSync(file) ? [JSON.parse(fs.readFileSync(file, 'utf8'))] : [];
      });
      assert.equal(saved.filter(resource => resource.id === replacement.id).length, 1, 'A deleted UUID must not remove the new sprite reusing its name');
      assert.ok(!saved.some(resource => resource.id === deleted.id));
    }
  }
  const animatedImages = [
    ['avatars', '1eee759d-db76-4ec7-99a4-644beb64fe93', '95b75252-5ce9-49e3-b439-4eb5f85b81bc'],
    ['ui', 'bbb43e03-9c66-4a02-84ed-b862c39aebb3', 'a131fef3-dfb8-44bf-8a7e-fd119ebf12f6'],
    ['emotes', 'aee0d1d3-8fd5-4262-b786-05ff630006e2', '5441b694-aac5-4b76-9dfe-2ff9065bc247'],
  ].map(([sourceFolder, id, stateId]) => {
    const animation = {
      id: '1721d897-a890-455d-92c2-741166a30786', name: 'Idle', key: 'idle', type: 'idle', frames: [],
      canvasFrames: [{
        id: 'f5641417-d49c-470b-851b-ae94e222db55', width: 16, height: 16,
        pieces: [{ id: 'beb41513-3065-434a-af96-f41a82bc776c', sourceX: 16, sourceY: 0, x: 0, y: 0, width: 16, height: 16 }],
      }],
    };
    return { ...sprite, sourceFolder, id, name: 'Shared', filename: 'Shared.png',
      playerAnimationStates: [{ id: stateId, name: 'Default', type: 'fixed-direction', animations: [animation] }],
      playerAnimations: [animation] };
  });
  for (const { sourceFolder, filename } of animatedImages) {
    const folder = path.join(globalThis.saveFixture.sandbox, 'assets', sourceFolder);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, filename), sourceFolder);
  }
  assert.equal(saveChanges([animatedImages, { _resourceType: 'setting-utils' }], { persistToOriginal: true }), true);
  const projectFile = path.join(globalThis.saveFixture.original, 'test.gbaproj');
  // Simulate reopening from a fresh working copy of the original.
  const reopenedSandbox = path.join(temporary, 'reopened');
  fs.cpSync(globalThis.saveFixture.original, reopenedSandbox, { recursive: true });
  useSandbox(reopenedSandbox);
  const reloaded = (await loadSettings(projectFile)).map(file => JSON.parse(file));
  for (const expected of animatedImages) {
    assert.deepEqual(reloaded.find(resource => resource.id === expected.id), expected);
  }
  console.log('Sprite rename save passed: stable UUID and exactly one current resource, including names reused after deletion.');
} finally {
  delete globalThis.saveFixture;
  fs.rmSync(temporary, { recursive: true, force: true });
}
