import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-build-directory-cache-'));
try {
  const project = path.join(temporary, 'project'), output = path.join(temporary, 'output');
  fs.mkdirSync(path.join(project, 'assets'), { recursive: true });
  fs.mkdirSync(output);
  const source = fs.readFileSync('src/main/utils/projectTranscoder/transcode-project.ts', 'utf8');
  const start = source.indexOf('function prepareBuildDir('), end = source.indexOf('\nfunction checkDevkitPro(', start);
  assert.ok(start >= 0 && end > start);
  const context = vm.createContext({ fs, path });
  vm.runInContext(ts.transpile(source.slice(start, end), { target: ts.ScriptTarget.ES2020 }), context);
  const prepare = () => context.prepareBuildDir(project, output);
  const sentinel = path.join(output, 'old-generated-file');
  fs.writeFileSync(sentinel, 'legacy');
  fs.writeFileSync(path.join(output, '.project.json'), JSON.stringify({ projectDir: project }));
  prepare();
  assert.equal(fs.existsSync(sentinel), false, 'Legacy build caches are migrated with one cold rebuild');
  assert.equal(JSON.parse(fs.readFileSync(path.join(output, '.project.json'))).cacheVersion, 1);
  for (const name of ['.asset-copy-cache.json', '.generated-graphics-cache.json']) fs.writeFileSync(path.join(output, name), JSON.stringify({ version: 1, entries: {} }));
  fs.writeFileSync(sentinel, 'valid cached file');
  prepare();
  assert.ok(fs.existsSync(sentinel), 'Valid ownership preserves the current project build');
  fs.writeFileSync(path.join(output, '.asset-copy-cache.json'), '{interrupted');
  prepare();
  assert.equal(fs.existsSync(sentinel), false, 'Broken ownership manifests cannot leave untracked generated assets');
  const id = 'b3805cf0-22db-4bda-89d2-08313c72f79f';
  context.prepareBuildDir(project, output, id);
  for (const name of ['.asset-copy-cache.json', '.generated-graphics-cache.json']) fs.writeFileSync(path.join(output, name), JSON.stringify({ version: 1, entries: {} }));
  fs.writeFileSync(sentinel, 'same UUID');
  const reopened = path.join(temporary, 'another-day');
  fs.mkdirSync(path.join(reopened, 'assets'), { recursive: true });
  context.prepareBuildDir(reopened, output, id);
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'same UUID', 'UUID preserves the build across temporary project paths');
  assert.equal(JSON.parse(fs.readFileSync(path.join(output, '.project.json'))).projectId, id);
  context.prepareBuildDir(reopened, output, 'a6f19da1-60f6-4ad8-ac58-ad9e833b7597');
  assert.equal(fs.existsSync(sentinel), false, 'Another UUID invalidates the build even at the same path');
  console.log('Build directory cache passed: version migration, same-project reuse and interrupted-manifest recovery.');
} finally {
  assert.equal(path.dirname(temporary), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temporary).startsWith('gba-build-directory-cache-'));
  fs.rmSync(temporary, { recursive: true, force: true });
}
