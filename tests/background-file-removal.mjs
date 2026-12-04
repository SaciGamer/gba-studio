import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({ entryPoints: ['src/renderer/frontend/src/utils/reconcileBackgroundFiles.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { reconcileBackgroundFiles } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const normal = { name: 'Display name', filename: 'forest.v2.png', hd: false, _saved: true };
const hd = { name: 'HD', filename: 'hd.png', hd: true, _saved: true };
assert.equal(reconcileBackgroundFiles([normal], ['forest.v2.png'], [])[0], normal, 'Match the source file, not the display name');
assert.equal(reconcileBackgroundFiles([normal], null, [])[0], normal, 'Do not delete before the folder loads');
const deleted = reconcileBackgroundFiles([normal, hd], [], null);
assert.deepEqual(deleted[0], { ...normal, _deleted: true, _saved: false }, 'Removing the final file must queue its project resource for deletion on save');
assert.equal(deleted[1], hd, 'An unloaded HD folder must be preserved');
assert.equal(reconcileBackgroundFiles(deleted, ['forest.v2.png'], null)[0]._deleted, false, 'Returning the file reactivates its background');
assert.deepEqual(reconcileBackgroundFiles([normal, hd], [], []).map(item => item._deleted), [true, true]);
assert.equal(reconcileBackgroundFiles([normal], ['other.png'], [])[0]._deleted, true);
console.log('Background removal: empty folders, independent loading, source filenames and project deletion flags passed.');
