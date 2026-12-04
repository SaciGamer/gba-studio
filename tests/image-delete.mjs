import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deleteImageAsset, ensureImageAssetCatalog } from '../dist/main/services/imageAssetCatalog.js';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-image-delete-'));
try {
  const roots = ['project', 'sandbox'].map(name => path.join(directory, name));
  for (const root of roots) {
    for (const folder of ['backgrounds', 'backgrounds-hd', 'tilesets']) {
      fs.mkdirSync(path.join(root, 'assets', folder), { recursive: true });
      fs.writeFileSync(path.join(root, 'assets', folder, 'Selected.png'), folder);
    }
    fs.writeFileSync(path.join(root, 'assets/backgrounds/Keep.png'), 'keep');
  }
  ensureImageAssetCatalog(roots);
  const deletedId = '70c6bb37-c648-4bd7-8d70-a14b036582a4';
  const keepId = '1249a7d0-e499-4cb8-ae1e-6de1241f9ee1';
  for (const root of roots) {
    const directory = path.join(root, 'project/backgrounds/renamed-configuration');
    fs.mkdirSync(directory, { recursive: true });
    const config = { id: deletedId, _resourceType: 'background', filename: 'Selected.png', hd: false };
    fs.writeFileSync(path.join(directory, 'background.gbasres'), JSON.stringify(config));
    fs.writeFileSync(path.join(directory, 'background.gbasres.bak'), JSON.stringify(config));
    fs.writeFileSync(path.join(directory, 'old-background.gbasres.bak'), JSON.stringify({ ...config, filename: 'BeforeRename.png' }));
    fs.writeFileSync(path.join(directory, 'unrelated.gbasres'), JSON.stringify({ ...config, id: keepId, filename: 'Keep.png' }));
    fs.mkdirSync(path.join(root, 'project/backgrounds/hd'), { recursive: true });
    fs.writeFileSync(path.join(root, 'project/backgrounds/hd/background.gbasres'), JSON.stringify({ ...config, id: keepId, hd: true }));
    // Keep metadata backups left in folders from earlier renames.
    fs.mkdirSync(path.join(root, 'project/backgrounds/old-name'), { recursive: true });
    fs.writeFileSync(path.join(root, 'project/backgrounds/old-name/image-asset.gbasres.bak'), JSON.stringify({ _resourceType: 'image-asset', folder: 'backgrounds', filename: 'Selected.png' }));
  }
  for (const filename of ['../Keep.png', '..\\Keep.png', 'bad:stream.png', 'bad\0.png', '', null, 'file.txt']) {
    assert.equal((await deleteImageAsset(roots, 'backgrounds', filename)).status, 'error');
  }
  assert.equal((await deleteImageAsset(roots, '../backgrounds', 'Selected.png')).status, 'error');
  assert.equal((await deleteImageAsset([], 'backgrounds', 'Selected.png')).status, 'error');
  const result = await deleteImageAsset(roots, 'backgrounds', 'Selected.png');
  assert.equal(result.status, 'success');
  assert.deepEqual(result.deletedResourceIds, [deletedId]);
  assert.equal((await deleteImageAsset(roots, 'backgrounds', 'Selected.png')).status, 'success');
  for (const root of roots) {
    assert.equal(fs.existsSync(path.join(root, 'assets/backgrounds/Selected.png')), false);
    assert.equal(fs.readFileSync(path.join(root, 'assets/backgrounds/Keep.png'), 'utf8'), 'keep');
    assert.equal(fs.readFileSync(path.join(root, 'assets/tilesets/Selected.png'), 'utf8'), 'tilesets');
    assert.equal(fs.readFileSync(path.join(root, 'assets/backgrounds-hd/Selected.png'), 'utf8'), 'backgrounds-hd');
    for (const relative of ['renamed-configuration/background.gbasres', 'selected/image-asset.gbasres']) {
      assert.equal(fs.existsSync(path.join(root, 'project/backgrounds', relative)), false);
    }
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'project/backgrounds/renamed-configuration/background.gbasres.bak'), 'utf8')).id, deletedId);
    assert.ok(fs.existsSync(path.join(root, 'project/backgrounds/renamed-configuration/old-background.gbasres.bak')));
    assert.ok(fs.existsSync(path.join(root, 'project/backgrounds/old-name/image-asset.gbasres.bak')));
    const backup = JSON.parse(fs.readFileSync(path.join(root, 'project/backgrounds/selected/image-asset.gbasres.bak'), 'utf8'));
    assert.equal(backup.filename, 'Selected.png');
    assert.ok(fs.existsSync(path.join(root, 'project/backgrounds/renamed-configuration/unrelated.gbasres')));
    assert.ok(fs.existsSync(path.join(root, 'project/backgrounds/hd/background.gbasres')));
  }
  assert.equal(ensureImageAssetCatalog(roots).some(asset => asset.folder === 'backgrounds' && asset.filename === 'Selected.png'), false);
  assert.equal((await deleteImageAsset(roots, 'tilesets', 'Selected.png')).status, 'success');
  for (const root of roots) {
    const tileset = path.join(root, 'project/tilesets/selected/image-asset.gbasres');
    assert.equal(fs.existsSync(tileset), false);
    assert.equal(JSON.parse(fs.readFileSync(tileset + '.bak', 'utf8')).folder, 'tilesets');
  }
  console.log('Image deletion passed: both copies, identity removal, folder isolation and invalid paths.');
} finally {
  assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));
  assert.ok(path.basename(directory).startsWith('gba-image-delete-'));
  fs.rmSync(directory, { recursive: true, force: true });
}
