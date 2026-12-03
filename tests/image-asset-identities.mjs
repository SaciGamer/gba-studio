import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `export * from './src/main/services/imageAssetCatalog';export * from './src/shared/imageAssetIdentity';` }, bundle: true, write: false, platform: 'node', format: 'esm' });
const { ensureImageAssetCatalog, readImageAssetCatalog, renameImageAssetIdentity, updateRenamedImageReferences, mapImageAssetReferences, findImageAsset, imageAssetFiles, imageAssetFilenameFromResponse, imageAssetSymbol } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-image-identities-'));
const roots = ['original', 'sandbox'].map(name => path.join(temporary, name));
const folders = ['tilesets', 'auto-tiles', 'ui', 'fonts', 'avatars', 'emotes', 'cartridge', 'backgrounds', 'backgrounds-hd', 'sprites'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
try {
  for (const root of roots) for (const folder of folders) {
    fs.mkdirSync(path.join(root, 'assets', folder), { recursive: true });
    fs.writeFileSync(path.join(root, 'assets', folder, 'Original Sheet.png'), Buffer.from(`distinct image contents for ${folder}`));
  }
  let catalog = ensureImageAssetCatalog(roots);
  assert.equal(catalog.length, folders.length);
  assert.equal(new Set(catalog.map(asset => asset.id)).size, folders.length);
  assert.ok(catalog.every(asset => uuid.test(asset.id)));
  const asset = folder => catalog.find(asset => asset.folder === folder);
  for (const root of roots) {
    for (const folder of folders) assert.ok(fs.existsSync(path.join(root, 'project', folder, 'originalsheet', 'image-asset.gbasres')));
    const legacy = path.join(root, 'project/image-assets', `${asset('tilesets').id}.gbasres`);
    fs.mkdirSync(path.dirname(legacy), { recursive: true });
    fs.renameSync(path.join(root, 'project/tilesets/originalsheet/image-asset.gbasres'), legacy);
  }
  catalog = ensureImageAssetCatalog(roots);
  for (const root of roots) {
    const legacy = path.join(root, 'project/image-assets', `${asset('tilesets').id}.gbasres`);
    assert.ok(!fs.existsSync(legacy));
    assert.equal(JSON.parse(fs.readFileSync(`${legacy}.bak`, 'utf8')).id, asset('tilesets').id);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'project/tilesets/originalsheet/image-asset.gbasres'), 'utf8')).id, asset('tilesets').id);
  }
  const scene = { _resourceType: 'scene', id: '02d113da-3cfb-40dd-81bb-c609855efdcf', selectedTilesetId: 'Original Sheet',
    backgrounds: [{ layerId: 0, selectedTilesetId: 'Original Sheet', tileMap: [[3, 4]], tileMapTilesetIds: [['Original Sheet', 'auto-tile:Original Sheet']] }],
    tileAnimations: [{ id: 'b5725017-e95b-4c0d-9c07-0d5b3a8baaf0', layerId: 0, targetTilesetId: 'Original Sheet', frameTilesetIds: ['Original Sheet', 'auto-tile:Original Sheet'] }],
    script: [{ id: 'a07882a9-25d1-4d43-874b-adb092f25e61', command: 'EVENT_DISPLAY_DIALOGUE', version: 1, args: { text: 'Original Sheet.png', avatarImage: 'Original Sheet.png' } },
      { id: '83d19ebc-520b-412d-8c0a-ea683de4765d', command: 'EVENT_SHOW_EMOTE', version: 1, args: { emoteId: 'original_sheet' } }],
  };
  const settings = { _resourceType: 'settings', uiCursorImage: 'Original Sheet.png', uiFrameImage: 'Original Sheet.png', font8x8Image: 'Original Sheet.png', font8x16Image: 'Original Sheet.png', font8x8VariablesImage: 'Original Sheet.png', font8x16VariablesImage: 'Original Sheet.png', font16x16VariablesImage: 'Original Sheet.png', autoTileSlots: [{ autoTileId: 'Original Sheet' }] };
  const resources = mapImageAssetReferences([scene, settings, { _resourceType: 'project', cartridgeImage: 'Original Sheet.png' }], catalog);
  assert.equal(resources[0].selectedTilesetId, asset('tilesets').id);
  assert.deepEqual(resources[0].backgrounds[0].tileMapTilesetIds, [[asset('tilesets').id, `auto-tile:${asset('auto-tiles').id}`]]);
  assert.deepEqual(resources[0].backgrounds[0].tileMap, [[3, 4]]);
  assert.equal(resources[0].script[0].args.text, 'Original Sheet.png', 'Authored text is not an asset reference');
  assert.equal(resources[0].script[0].args.avatarImage, asset('avatars').id);
  assert.equal(resources[0].script[1].args.emoteId, asset('emotes').id);
  assert.equal(resources[1].uiFrameImage, asset('ui').id);
  assert.equal(resources[1].font8x8Image, asset('fonts').id);
  assert.equal(resources[1].autoTileSlots[0].autoTileId, asset('auto-tiles').id);
  assert.equal(resources[2].cartridgeImage, asset('cartridge').id);
  assert.equal(mapImageAssetReferences(resources, catalog), resources, 'A UUID-only project does not become dirty on every refresh');
  const missingId = '73fc07fb-16e1-416e-a32e-ce921b045530';
  const relinkScene = { selectedTilesetId: missingId, backgrounds: [{ selectedTilesetId: missingId, tileMap: [[3, 7]], tileMapTilesetIds: [[missingId, 'other-source']], tilePaletteIds: [['palette-a', null]], tileMapCellOverrides: [{ index: 0, flipX: true }], animations: [{ targetTilesetId: missingId, frameTilesetIds: [missingId, 'other-source'] }] }] };
  const relinked = mapImageAssetReferences(relinkScene, [{ ...asset('tilesets'), aliases: [missingId] }]);
  assert.equal(relinked.selectedTilesetId, asset('tilesets').id);
  assert.deepEqual(relinked.backgrounds[0].tileMapTilesetIds, [[asset('tilesets').id, 'other-source']]);
  assert.equal(relinked.backgrounds[0].animations[0].targetTilesetId, asset('tilesets').id);
  assert.deepEqual(relinked.backgrounds[0].animations[0].frameTilesetIds, [asset('tilesets').id, 'other-source']);
  for (const field of ['tileMap', 'tilePaletteIds', 'tileMapCellOverrides']) assert.deepEqual(relinked.backgrounds[0][field], relinkScene.backgrounds[0][field]);
  assert.equal(relinkScene.selectedTilesetId, missingId, 'Relink does not mutate the previous scene');
  const savedRefs = JSON.stringify(resources);
  for (const folder of folders) {
    const before = asset(folder);
    for (const root of roots) fs.renameSync(path.join(root, 'assets', folder, 'Original Sheet.png'), path.join(root, 'assets', folder, 'Renamed Image.png'));
    const renamed = renameImageAssetIdentity(roots, folder, 'Original Sheet.png', 'Renamed Image.png');
    for (const root of roots) {
      assert.ok(!fs.existsSync(path.join(root, 'project', folder, 'originalsheet/image-asset.gbasres')));
      assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'project', folder, 'originalsheet/image-asset.gbasres.bak'), 'utf8')).id, before.id);
      assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'project', folder, 'renamedimage/image-asset.gbasres'), 'utf8')).id, before.id);
    }
    assert.equal(renamed.id, before.id);
    catalog = ensureImageAssetCatalog(roots);
    assert.equal(asset(folder).id, before.id);
    assert.equal(asset(folder).sourceFilename, 'Renamed Image.png');
    assert.equal(findImageAsset(catalog, folder, 'Original Sheet')?.id, before.id, 'Legacy aliases survive rename');
    for (const root of roots) assert.equal(readImageAssetCatalog(root).find(asset => asset.id === before.id).sourceFilename, 'Renamed Image.png');
    const response = { status: 'success', localPath: 'local://assets', fileImages: ['Renamed Image.png'], assets: [asset(folder)] };
    assert.equal(imageAssetFiles(response)[0].id, before.id);
    assert.equal(imageAssetFilenameFromResponse(response, before.id), 'Renamed Image.png');
  }
  assert.equal(JSON.stringify(mapImageAssetReferences(resources, catalog)), savedRefs, 'Rename never rewrites existing UUID references');
  const buildResources = mapImageAssetReferences(resources, catalog, 'filename');
  assert.equal(buildResources[0].selectedTilesetId, 'Renamed Image');
  assert.equal(buildResources[0].script[0].args.avatarImage, 'Renamed Image.png');
  assert.equal(buildResources[0].script[1].args.emoteId, imageAssetSymbol('Renamed Image.png'));
  assert.equal(buildResources[1].uiFrameImage, 'Renamed Image.png');
  assert.equal(buildResources[1].font8x8Image, 'Renamed Image.png');
  assert.equal(JSON.stringify(resources), savedRefs, 'Filename projection is restricted to build data');
  // Native background/sprite UUIDs and independent labels remain untouched.
  for (const folder of ['backgrounds', 'sprites']) {
    const record = { id: 'db628cd7-08a4-4594-9b41-4b72705792c8', _resourceType: folder === 'sprites' ? 'sprite' : 'background', filename: 'Original Sheet.png', name: 'Authored name' };
    for (const root of roots) fs.writeFileSync(path.join(root, 'project', `${folder}.gbasres`), JSON.stringify(record));
    updateRenamedImageReferences(roots, asset(folder), 'Original Sheet.png');
    for (const root of roots) {
      const renamed = JSON.parse(fs.readFileSync(path.join(root, 'project', `${folder}.gbasres`)));
      assert.equal(renamed.id, record.id);assert.equal(renamed.name, record.name);assert.equal(renamed.filename, 'Renamed Image.png');
    }
  }
  // A uniquely identified external filesystem rename also retains the UUID.
  const font = asset('fonts');
  fs.renameSync(path.join(roots[0], 'assets', 'fonts', 'Renamed Image.png'), path.join(roots[0], 'assets', 'fonts', 'External.png'));
  catalog = ensureImageAssetCatalog(roots, 'fonts');
  assert.equal(asset('fonts').id, font.id);assert.equal(asset('fonts').sourceFilename, 'External.png');
  assert.equal(JSON.stringify(mapImageAssetReferences(resources, catalog)), savedRefs);
  console.log('Image identity passed: UUID catalogs for every image folder, migration, internal/external rename, sandbox/reopen persistence, scene tiles/animations, UI/fonts, avatars/emotes, cartridge and native background/sprite identities.');
} finally {
  assert.ok(path.resolve(temporary).startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(temporary).startsWith('gba-image-identities-'));
  fs.rmSync(temporary, { recursive: true, force: true });
}
