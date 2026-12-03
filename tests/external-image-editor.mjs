import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
const { openExternalImageEditor: open, validateImageEditorPath } = await import(pathToFileURL(path.resolve('dist/main/services/externalImageEditor.js')));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-image-editor-'));
try {
  const assets = path.join(root, 'assets', 'sprites'); fs.mkdirSync(assets, { recursive: true });
  const image = path.join(assets, 'image #1 & with spaces.png'), marker = path.join(root, 'received.json');
  // Node stands in for an editor and records its real OS argument vector.
  fs.writeFileSync(image, `require('node:fs').writeFileSync(${JSON.stringify(marker)}, JSON.stringify(process.argv));`);
  const source = `local://${encodeURIComponent(image)}?sprite=preview&revision=123`;
  assert.equal(validateImageEditorPath(''), '');
  assert.equal(validateImageEditorPath(process.execPath), process.execPath);
  assert.throws(() => validateImageEditorPath('relative.exe'));
  assert.deepEqual(await open('', source, [root]), { success: false, error: 'notConfigured' });
  assert.deepEqual(await open(path.join(root, 'missing.exe'), source, [root]), { success: false, error: 'invalidExecutable' });
  for (const invalid of [null, path.join(root, 'secret.png'), path.join(assets, 'missing.png'), path.join(assets, 'other.txt')]) {
    assert.deepEqual(await open(process.execPath, invalid, [root]), { success: false, error: 'invalidImage' });
  }
  assert.deepEqual(await open(process.execPath, source, [root], (editor, args, options) => {
    assert.equal(options.windowsHide, false, 'Interactive image editor windows must be visible');
    assert.equal(options.shell, false);
    assert.equal(options.cwd, path.dirname(process.execPath));
    // Keep the test-only Node helper silent; it has no interactive GUI.
    return spawn(editor, args, { ...options, windowsHide: true });
  }), { success: true });
  for (let attempt = 0; attempt < 100 && !fs.existsSync(marker); attempt++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(fs.existsSync(marker), 'The external executable must receive and open the original image path');
  assert.deepEqual(JSON.parse(fs.readFileSync(marker, 'utf8')), [process.execPath, image]);
  console.log('External image editor: real process launch, separate path argument, spaces/symbols, preview URL decoding, project boundary and invalid settings passed.');
} finally {
  assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(root).startsWith('gba-image-editor-'));
  fs.rmSync(root, { recursive: true, force: true });
}
