import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, realpath, rm, utimes } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { measureProjectResourceUsage } from '../dist/main/services/ProjectResourceUsage.js';

const root = await mkdtemp(path.join(os.tmpdir(), 'gba-studio-resource-usage-'));
const build = path.join(root, 'completed');
const baseline = 256 * 1024;
async function create(relative, size) {
  const file = path.join(root, relative);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, Buffer.alloc(size));
  return file;
}

try {
  await Promise.all([
    create('assets/backgrounds/nested/bg.png', 17),
    create('assets/musics/song.mod', 23),
    create('data/scripts/script.txt', 8),
    create('build/ignored.txt', 31),
  ]);
  const first = measureProjectResourceUsage(root, build);
  assert.equal(measureProjectResourceUsage(root, build), first, 'Refreshes should join an active scan');
  const source = await first;
  assert.deepEqual([source.source, source.graphics, source.audio, source.scripts, source.binary, source.total],
    ['assets', 17, 23, 8, 0, baseline + 48]);

  const oldRom = await create('build/old.gba', baseline + 100);
  const newRom = await create('build/release/new.GBA', baseline + 200);
  await Promise.all([
    utimes(oldRom, 10, 10), utimes(newRom, 20, 20),
    create('completed/build/nested/room_BN_GFX.O', 52),
    create('completed/build/bn_audio_soundbank.bin', 61),
    create('completed/build/unrelated.o', 97),
  ]);
  const generated = await measureProjectResourceUsage(root, build);
  assert.deepEqual([generated.source, generated.graphics, generated.audio, generated.scripts, generated.binary, generated.total],
    ['build', 52, 61, 8, baseline + 200, baseline + 200]);
  console.log('Asynchronous ROM usage scans passed: shared refreshes, source totals, build totals and latest ROM.');
} finally {
  const resolved = await realpath(root);
  assert.equal(path.dirname(resolved), await realpath(os.tmpdir()));
  assert.ok(path.basename(resolved).startsWith('gba-studio-resource-usage-'));
  await rm(resolved, { force: true, recursive: true });
}
