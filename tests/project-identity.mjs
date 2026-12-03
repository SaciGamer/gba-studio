import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-project-identity-'));
try {
  const result = await build({ stdin: { resolveDir: process.cwd(), contents: `export * from './src/main/services/projectIdentity'; export * from './src/main/utils/builders/BuildPreparationCache';` }, bundle: true, write: false, platform: 'node', format: 'esm' });
  const modulePath = path.join(root, 'identity.mjs');
  fs.writeFileSync(modulePath, result.outputFiles[0].text);
  const { ensureProjectIdentity, preparationFingerprint } = await import(pathToFileURL(modulePath).href);
  const file = path.join(root, 'Game.gbaproj');
  const legacy = { _resourceType: 'project', name: 'Game', _release: '1', notes: 'Preserve me' };
  fs.writeFileSync(file, JSON.stringify(legacy));
  const id = ensureProjectIdentity(file);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), { ...legacy, id });
  assert.deepEqual(JSON.parse(fs.readFileSync(file + '.bak')), legacy);
  const firstWrite = fs.readFileSync(file, 'utf8');
  assert.equal(ensureProjectIdentity(file), id);
  assert.equal(fs.readFileSync(file, 'utf8'), firstWrite);
  const moved = path.join(root, 'AnotherDay.gbaproj');
  fs.copyFileSync(file, moved);
  assert.equal(ensureProjectIdentity(moved), id, 'Moving/copying a project retains identity');
  const first = path.join(root, 'session-one'), second = path.join(root, 'session-two');
  for (const directory of [first, second]) {
    fs.mkdirSync(path.join(directory, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(directory, 'assets', 'data.bin'), 'unchanged contents');
  }
  const signature = directory => preparationFingerprint([path.join(directory, 'assets')], { projectId: id }, undefined, directory);
  assert.equal(signature(first), signature(second), 'Preparation fingerprint ignores temporary root paths');
  fs.writeFileSync(path.join(second, 'assets', 'data.bin'), 'changed contents');
  assert.notEqual(signature(first), signature(second), 'Changed content still invalidates preparation');
  const other = path.join(root, 'Other.gbaproj');
  fs.writeFileSync(other, JSON.stringify(legacy));
  assert.notEqual(ensureProjectIdentity(other), id, 'Independent projects have distinct UUIDs');
  fs.writeFileSync(other, '{invalid');
  assert.throws(() => ensureProjectIdentity(other));
  assert.equal(fs.readFileSync(other, 'utf8'), '{invalid');
  console.log('Project identity tests passed');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
