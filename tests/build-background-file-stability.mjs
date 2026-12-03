import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { buildSync } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-bg-file-stability-'));
const require = createRequire(import.meta.url);
try {
  const load = name => {
    const outfile = path.join(temporary, `${name}.cjs`);
    buildSync({ entryPoints: [path.join(root, `src/main/utils/builders/${name}.ts`)], outfile, bundle: true, platform: 'node', format: 'cjs' });
    return require(outfile);
  };
  const { prepareSharedBackgroundTiles: prepare, restoreSharedBackgroundTiles: restore } = load('sharedBackgroundTiles');
  const directory = path.join(temporary, 'tiles');
  fs.mkdirSync(directory);
  const id = 'd54709f4-2490-4f66-817d-494df4b963ab';
  const names = [0, 1].map(layer => `derived_${id.replaceAll('-', '_')}_layer_${layer}`);
  const sources = names.map(name => path.join(directory, `${name}_bn_gfx.s`));
  const headers = names.map(name => path.join(directory, `bn_regular_bg_items_${name}.h`));
  const objects = names.map(name => path.join(directory, `${name}_bn_gfx.o`));
  const raw = names.map(name => `${name}_bn_gfxTiles:\n\t.word ${Array.from({ length: 64 }, (_, index) => Array(16).fill(index)).flat().join(',')}\n\n${name}_bn_gfxMap:\n\t.hword 0,1,2,3\n\n${name}_bn_gfxPal:\n\t.hword 0,1,2,3\n\n`);
  names.forEach((name, index) => {
    fs.writeFileSync(sources[index], raw[index]);
    fs.writeFileSync(headers[index], `namespace bn::regular_bg_items { regular_bg_tiles_item(span<const tile>(${name}_bn_gfxTiles, 128), bpp_mode::BPP_8, compression_type::NONE); }`);
    fs.writeFileSync(objects[index], 'obsolete raw object');
  });
  const resources = () => [{ jsonContent: { _resourceType: 'scene', id, backgrounds: names.map((backgroundId, layerId) => ({ backgroundId, layerId })), tileAnimations: [] } }];
  prepare(resources(), directory);
  for (const file of objects) assert.equal(fs.existsSync(file), false, 'Initial patch removes obsolete objects');
  const outputs = [...sources, ...headers];
  const finalBytes = outputs.map(file => fs.readFileSync(file));
  const finalTimes = outputs.map(file => fs.statSync(file).mtimeMs);
  finalTimes.forEach(time => assert.equal(time, Math.trunc(time), 'First patched timestamps use integer milliseconds'));
  objects.forEach(file => fs.writeFileSync(file, 'compiled final object'));
  restore(directory);
  sources.forEach((file, index) => assert.equal(fs.readFileSync(file, 'utf8'), raw[index]));
  prepare(resources(), directory);
  outputs.forEach((file, index) => {
    assert.deepEqual(fs.readFileSync(file), finalBytes[index]);
    assert.equal(fs.statSync(file).mtimeMs, finalTimes[index], 'Restore/repatch must preserve exact final timestamps');
  });
  objects.forEach(file => assert.equal(fs.readFileSync(file, 'utf8'), 'compiled final object'));
  restore(directory);
  fs.writeFileSync(objects[0], 'new raw object');
  prepare(resources(), directory);
  assert.equal(fs.existsSync(objects[0]), false, 'An intermediate raw compilation must be invalidated');
  assert.ok(fs.existsSync(objects[1]), 'Untouched final objects stay cached');
  restore(directory);
  fs.writeFileSync(sources[0], raw[0].replace(/\.word 0,/, '.word 999,'));
  prepare(resources(), directory);
  assert.equal(fs.existsSync(objects[1]), false, 'Changed merged tile bytes invalidate affected objects');
  const unmanaged = path.join(directory, 'custom.o');
  fs.writeFileSync(unmanaged, 'unmanaged');
  restore(directory);
  prepare([], directory);
  assert.equal(fs.readFileSync(unmanaged, 'utf8'), 'unmanaged');

  // Run existing semantic regressions against temporary source bundles. No
  // dist/main files are read or replaced while another agent owns that build.
  for (const test of ['shared-background-tiles', 'shared-background-palette', 'background-transform-build', 'background-animation-build']) {
    const original = fs.readFileSync(path.join(root, `tests/${test}.mjs`), 'utf8');
    const contents = original.replace(/(['"])\.\.\/dist\/([^'"]+)\.js\1/g, (_, quote, relative) => JSON.stringify(path.join(root, 'src', relative + '.ts')));
    const outfile = path.join(temporary, `${test}.mjs`);
    buildSync({ stdin: { contents, resolveDir: path.join(root, 'tests'), sourcefile: `${test}.mjs` }, outfile, bundle: true, platform: 'node', format: 'esm' });
    const run = spawnSync(process.execPath, [outfile], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 60000 });
    assert.equal(run.status, 0, `${test}:\n${run.error ?? ''}${run.stdout}${run.stderr}`);
    process.stdout.write(run.stdout);
  }
  console.log('Background output stability passed: normalized timestamps, unchanged final bytes, cached objects, raw recompilation and changed tile invalidation.');
} finally {
  assert.equal(path.dirname(temporary), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temporary).startsWith('gba-bg-file-stability-'));
  fs.rmSync(temporary, { recursive: true, force: true });
}
