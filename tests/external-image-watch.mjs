import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-image-watch-'));
let watcher;
try {
  const original = path.join(temp, 'original'), working = path.join(temp, 'working');
  const directory = path.join(original, 'assets', 'backgrounds');fs.mkdirSync(directory, { recursive: true });
  const image = path.join(directory, 'image #1.png');fs.writeFileSync(image, Buffer.from([1, 2, 3]));
  const bundle = await build({ stdin: { contents: "export * from './src/main/services/imagemService'; export * from './src/main/services/imageAssetCatalog';", resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'esm', plugins: [{ name: 'isolated-project', setup(b) {
    b.onResolve({ filter: /^@\/main$/ }, () => ({ path: 'main', namespace: 'fixture' }));
    b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'fixture' }));
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: args.path === 'main' ? `export const directoryPathProject=${JSON.stringify(working)};` : 'export const app={};export class BrowserWindow{}', loader: 'js' }));
  } }] });
  watcher = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
  const events = [];
  const window = { isDestroyed: () => false, webContents: { isDestroyed: () => false, send: (...args) => events.push(args) } };
  const refresh = () => watcher.ensureImageAssetCatalog([original, working], 'backgrounds');
  assert.equal(watcher.startWatch(window, original, 'backgrounds', refresh).status, 'success');
  const [originalAsset] = refresh();
  const backgroundId = 'fd8d03a2-25e8-465b-894b-3e4194d3798c';
  for (const root of [original, working]) {
    fs.writeFileSync(path.join(root, 'project/backgrounds/image#1/background.gbasres'),
      JSON.stringify({ _resourceType: 'background', id: backgroundId, filename: 'image #1.png' }));
  }
  const destination = path.join(working, 'assets', 'backgrounds', 'image #1.png');
  assert.deepEqual(fs.readFileSync(destination), Buffer.from([1, 2, 3]));
  // External editors commonly save by replacing the original file atomically.
  const replacement = path.join(directory, 'replacement.tmp');fs.writeFileSync(replacement, Buffer.from([4, 5, 6]));fs.renameSync(replacement, image);
  for (let attempt = 0; attempt < 100 && !events.length; attempt++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(events.some(event => event[0] === 'update-images' && event[2].includes('image #1.png')));
  assert.deepEqual(fs.readFileSync(destination), Buffer.from([4, 5, 6]), 'Same-size external edits must update the working copy');
  events.length = 0;
  fs.unlinkSync(image);
  for (let attempt = 0; attempt < 100 && !events.some(event => event[2].length === 0); attempt++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(events.some(event => event[0] === 'update-images' && event[2].length === 0), 'Removing the last asset must notify the renderer');
  assert.equal(fs.existsSync(destination), false, 'Removed assets must also disappear from the working copy');
  for (const root of [original, working]) {
    assert.equal(watcher.readImageAssetCatalog(root).length, 0);
    const backup = path.join(root, 'project/backgrounds/image#1/image-asset.gbasres.bak');
    assert.equal(JSON.parse(fs.readFileSync(backup, 'utf8')).id, originalAsset.id);
    const config = path.join(root, 'project/backgrounds/image#1/background.gbasres');
    assert.equal(fs.existsSync(config), false);
    assert.equal(JSON.parse(fs.readFileSync(config + '.bak', 'utf8')).id, backgroundId);
  }
  events.length = 0;
  fs.writeFileSync(path.join(directory, 'New.png'), Buffer.from([7, 8, 9]));
  for (let attempt = 0; attempt < 100 && !events.some(event => event[2].includes('New.png')); attempt++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(events.some(event => event[0] === 'update-images' && event[2].includes('New.png')));
  for (const root of [original, working]) {
    assert.equal(watcher.readImageAssetCatalog(root)[0].filename, 'New.png');
  }
  console.log('External image saves: real filesystem watcher, atomic file replacement, content synchronization and renderer notification passed.');
} finally {
  await watcher?.stopAllWatchers();
  assert.equal(path.dirname(path.resolve(temp)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temp).startsWith('gba-image-watch-'));
  fs.rmSync(temp, { recursive: true, force: true });
}
