import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deleteSpriteAsset } from '../dist/main/services/deleteSpriteAsset.js';
import { ensureImageAssetCatalog } from '../dist/main/services/imageAssetCatalog.js';
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-sprite-delete-'));
try {
  const roots = ['project', 'sandbox'].map(name => path.join(directory, name));
  for (const root of roots) {
    fs.mkdirSync(path.join(root, 'assets/sprites'), { recursive: true });
    fs.writeFileSync(path.join(root, 'assets/sprites/New Sprite.png'), 'selected');
    fs.writeFileSync(path.join(root, 'assets/sprites/Keep.png'), 'other');
    fs.writeFileSync(path.join(root, 'outside.png'), 'outside');
  }
  ensureImageAssetCatalog(roots);
  for (const root of roots) {
    const resourceDirectory = path.join(root, 'project/sprites/custom-name');
    fs.mkdirSync(resourceDirectory, { recursive: true });
    const resource = { id: '401dc0a9-f344-41cf-a758-0c32851753d6', _resourceType: 'sprite', filename: 'New Sprite.png' };
    for (const suffix of ['', '.bak']) fs.writeFileSync(path.join(resourceDirectory, `sprite.gbasres${suffix}`), JSON.stringify(resource));
  }
  for (const filename of ['../outside.png', '..\\outside.png', 'file.txt', '', null, 'bad\0.png', '/outside.png']) {
    assert.equal((await deleteSpriteAsset(roots, filename)).status, 'error');
  }
  assert.equal((await deleteSpriteAsset([], 'New Sprite.png')).status, 'error');
  assert.equal((await deleteSpriteAsset([...roots, roots[0]], 'New Sprite.png')).status, 'success');
  assert.equal((await deleteSpriteAsset(roots, 'New Sprite.png')).status, 'success', 'Repeated deletion must be harmless');
  for (const root of roots) {
    assert.equal(fs.existsSync(path.join(root, 'assets/sprites/New Sprite.png')), false);
    assert.equal(fs.readFileSync(path.join(root, 'assets/sprites/Keep.png'), 'utf8'), 'other');
    assert.equal(fs.readFileSync(path.join(root, 'outside.png'), 'utf8'), 'outside');
    assert.equal(fs.existsSync(path.join(root, 'project/sprites/custom-name/sprite.gbasres')), false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'project/sprites/custom-name/sprite.gbasres.bak'), 'utf8')).filename, 'New Sprite.png');
  }
  assert.equal(ensureImageAssetCatalog(roots).some(asset => asset.filename === 'New Sprite.png'), false);
  console.log('Sprite asset deletion passed: project and sandbox, exact file only, repeated requests and invalid paths.');
} finally {
  assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('gba-sprite-delete-'));
  fs.rmSync(directory, { recursive: true, force: true });
}
