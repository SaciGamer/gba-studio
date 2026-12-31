import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ImageProject } from '../dist/main/services/pixelImage/project.js';
import { encodeBmp, encodePng, decodeRaster } from '../dist/main/services/pixelImage/raster.js';
import { imageDocumentPath } from '../dist/main/services/pixelImage/paths.js';
import { recoverImageTransaction, rootKey } from '../dist/main/services/pixelImage/transaction.js';
import { fingerprint } from '../dist/main/services/pixelImage/sources.js';
import { ensureImageAssetCatalog, readImageAssetCatalog } from '../dist/main/services/imageAssetCatalog.js';
import { copyDocument, paintLayer, defaultColors } from '../dist/shared/pixelImage/model.js';
import { plane, readPixel, toBytes } from '../dist/shared/pixelImage/surface.js';

const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-image-project-'));
const root = path.join(parent, 'original');
const sandbox = path.join(parent, 'sandbox');
const state = path.join(parent, 'local');
const filename = 'A.gbaproj';
const imageFile = path.join('assets', 'sprites', 'sub', 'hero.bmp');
const project = new ImageProject({ root, sandbox, state });
const palette = defaultColors.slice();
palette[3] = palette[7] = palette[0];
const raster = index => ({ width: 8, height: 8, mode: 'indexed16', pixels: plane(8, 8, 1, index), palette });
const bitmap = index => encodeBmp(raster(index));
const batch = changes => ({ session: project.session, changes, _resourceType: 'image-edits' });
const prepare = (changes, mode = 'save') => project.prepare(batch(changes), project.physical(), mode);
const save = changes => project.persist(prepare(changes).plan, filename, () => {});
const firstIndex = bytes => readPixel(decodeRaster(bytes).raster.pixels, 0, 0);

try {
  fs.mkdirSync(path.join(root, 'assets', 'sprites', 'sub'), { recursive: true });
  fs.writeFileSync(path.join(root, filename), JSON.stringify({ projectFormatVersion: 2 }));
  fs.writeFileSync(path.join(root, imageFile), bitmap(3));
  const [hero] = ensureImageAssetCatalog([root]);
  const id = hero.id;
  const source = path.join(root, imageFile);
  assert.equal(hero.filename, 'sub/hero.bmp');
  fs.cpSync(root, sandbox, { recursive: true });
  const opened = project.open({ source });
  const layer = paintLayer('Second', raster(7).pixels);
  const native = imageDocumentPath(root, id);
  const image = { ...opened.image, storage: 'gbaimage', revision: randomUUID(),
    document: { ...opened.image.document, layers: [...opened.image.document.layers, layer] } };
  const conversion = { id, image, expected: opened.fingerprint };
  project.draft(conversion);
  const secondInstance = new ImageProject({ root, sandbox, state });
  assert.equal(secondInstance.info().recoveries[0].conflict, false);
  assert.match(secondInstance.info().recoveries[0].preview, /^data:image\/png;base64,/);
  assert.deepEqual(toBytes(secondInstance.library.recover(id).image.document.layers[1].pixels), toBytes(layer.pixels));
  secondInstance.close();
  project.apply(conversion);
  project.apply({ ...conversion, image: { ...image, revision: randomUUID() } });
  project.apply(conversion);
  assert.equal(firstIndex(project.previewPath(source)), 7);
  const currentAsset = project.catalog().find(asset => asset.id === id);
  const scoped = 'local://' + encodeURIComponent(source) + '?session=' + project.session +
    '&image=' + id + '&revision=' + currentAsset.fingerprint;
  assert.equal(firstIndex(project.previewPath(scoped)), 7);
  for (const invalid of [
    scoped.replace('session=' + project.session, 'session=' + randomUUID()),
    scoped.replace('image=' + id, 'image=' + randomUUID()),
    scoped.replace('revision=' + currentAsset.fingerprint, 'revision=old'),
    scoped.replace('hero.bmp', 'other.bmp'),
    scoped.replace('hero.bmp', 'hero.png'),
  ]) assert.throws(() => project.previewPath(invalid), /pixelImage.stale/);
  assert.equal(firstIndex(fs.readFileSync(source)), 3);
  assert.equal(project.catalog().filter(a => a.id === id).length, 1);
  assert.equal(project.physical()[0].sourceKind, undefined);
  const play = prepare([conversion], 'build');
  assert.equal(play.plan.writes.length, 0);
  assert.equal(project.takeBuild().inputs.get(id).revision, image.revision);
  assert.equal(fs.existsSync(native), false);

  // Failure after the conversions must roll back both roots, including format and catalog.
  const plan = prepare([conversion]).plan;
  fs.writeFileSync(source, bitmap(6));
  assert.throws(() => project.persist(plan, filename, () => {}), /conflict/);
  assert.equal(firstIndex(fs.readFileSync(source)), 6, 'external edits between prepare and commit survive');
  fs.writeFileSync(source, bitmap(3));
  const injectFailure = (plan, method, matches) => {
    const original = fs[method];
    let failed = false;
    fs[method] = (...args) => {
      if (!failed && matches(...args)) { failed = true; throw new Error('injected failure'); }
      return original(...args);
    };
    try {
      assert.throws(() => project.persist(plan, filename, () => {}), /injected failure/);
      assert.equal(failed, true);
    } finally { fs[method] = original; }
  };
  const checkOriginal = () => {
    for (const dir of [root, sandbox]) {
      assert.deepEqual(fs.readFileSync(path.join(dir, imageFile)), bitmap(3));
      assert.equal(fs.existsSync(imageDocumentPath(dir, id)), false);
      assert.equal(readImageAssetCatalog(dir)[0].sourceKind, undefined);
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, filename))).projectFormatVersion, 2);
      assert.equal(fs.existsSync(path.join(state, 'transactions', rootKey(dir), 'pending.json')), false);
    }
    assert.equal(project.library.recover(id).image.revision, conversion.image.revision);
  };
  injectFailure(plan, 'renameSync', (_, destination) => destination === native);
  checkOriginal();
  injectFailure(plan, 'renameSync', (_, destination) => destination.startsWith(root) && destination.endsWith('image-asset.gbasres'));
  checkOriginal();
  injectFailure(plan, 'rmSync', destination => destination === source);
  checkOriginal();
  const consumer = path.join(root, 'project', 'scenes', 'updated', 'scene.gbasres');
  const newConsumer = path.join(root, 'project', 'scenes', 'new', 'scene.gbasres');
  fs.mkdirSync(path.dirname(consumer), { recursive: true });
  fs.mkdirSync(path.dirname(newConsumer), { recursive: true });
  fs.writeFileSync(consumer, '{"imageWidth":8}');
  fs.writeFileSync(consumer + '.bak', '{"imageWidth":4}');
  assert.throws(() => project.persist(plan, filename, protect => {
    protect(consumer);
    protect(consumer + '.bak');
    fs.copyFileSync(consumer, consumer + '.bak');
    fs.writeFileSync(consumer, '{"imageWidth":16}');
    protect(consumer);
    protect(newConsumer);
    fs.writeFileSync(newConsumer, '{"imageWidth":16}');
    throw new Error('disk full');
  }), /disk full/);
  assert.equal(fs.readFileSync(consumer, 'utf8'), '{"imageWidth":8}');
  assert.equal(fs.readFileSync(consumer + '.bak', 'utf8'), '{"imageWidth":4}');
  assert.equal(fs.existsSync(newConsumer), false);
  for (const dir of [root, sandbox]) {
    assert.deepEqual(fs.readFileSync(path.join(dir, imageFile)), bitmap(3));
    assert.equal(fs.existsSync(imageDocumentPath(dir, id)), false);
    assert.equal(readImageAssetCatalog(dir)[0].sourceKind, undefined);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, filename))).projectFormatVersion, 2);
  }
  assert.equal(project.info().recoveries.length, 1);
  save([conversion]);
  project.draft(conversion);
  assert.equal(project.info().recoveries.length, 0, 'late drafts of a committed revision must not reappear');
  assert.equal(project.saved([id])[id].fingerprint, fingerprint(fs.readFileSync(native)));
  for (const dir of [root, sandbox]) {
    assert.equal(fs.existsSync(path.join(dir, imageFile)), false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, filename))).projectFormatVersion, 3);
    assert.equal(ensureImageAssetCatalog([dir])[0].id, id);
    assert.equal(readImageAssetCatalog(dir)[0].sourceKind, 'gbaimage');
  }
  const reopened = project.open({ id });
  assert.equal(reopened.image.document.layers.length, 2);
  const bmp = { ...reopened.image, revision: randomUUID(), storage: 'bmp', convert: true };
  const flatten = { id, expected: reopened.fingerprint, image: bmp };
  project.draft(flatten);
  prepare([flatten], 'save-as');
  const destination = path.join(parent, 'copy');
  fs.cpSync(sandbox, destination, { recursive: true });
  project.writeCopy(destination, filename);
  assert.equal(firstIndex(fs.readFileSync(path.join(destination, imageFile))), 7);
  assert.equal(fs.existsSync(imageDocumentPath(destination, id)), false);
  assert.equal(fs.existsSync(source), false);
  assert.equal(fs.existsSync(native), true);
  assert.equal(project.info().recoveries.length, 1);

  const flattenPlan = prepare([flatten]).plan;
  for (const [method, matches] of [
    ['renameSync', (_, destination) => destination === source],
    ['renameSync', (_, destination) => destination.startsWith(root) && destination.endsWith('image-asset.gbasres')],
    ['rmSync', destination => destination === native],
  ]) {
    injectFailure(flattenPlan, method, matches);
    for (const dir of [root, sandbox]) {
      assert.equal(fs.existsSync(path.join(dir, imageFile)), false);
      assert.equal(readImageAssetCatalog(dir)[0].sourceKind, 'gbaimage');
      assert.equal(fingerprint(fs.readFileSync(imageDocumentPath(dir, id))), reopened.fingerprint);
    }
    assert.equal(project.library.recover(id).image.revision, bmp.revision);
  }

  // A newer local revision must survive a delayed acknowledgement.
  const newer = { ...flatten, image: { ...bmp, revision: randomUUID() } };
  project.draft(newer);
  save([flatten]);
  assert.equal(project.info().recoveries[0].revision, newer.image.revision);
  assert.equal(project.info().recoveries[0].conflict, true);
  project.discard(id);
  assert.equal(firstIndex(fs.readFileSync(source)), 7);
  assert.equal(fs.existsSync(native), false);
  assert.equal(project.open({ id }).image.document.layers.length, 1);
  assert.equal(project.open({ id }, true).image.document.layers.length, 2);

  const restore = { ...conversion, expected: fingerprint(fs.readFileSync(source)) };
  fs.writeFileSync(source, bitmap(6));
  assert.throws(() => save([restore]), /conflict/);
  assert.equal(firstIndex(fs.readFileSync(source)), 6);
  save([{ ...restore, overwrite: true }]);
  const old = fs.readFileSync(native);
  fs.writeFileSync(native, '{"format":"gbaimage","version":999}');
  assert.throws(() => save([{ ...flatten, overwrite: true }]), /unsupportedVersion/);
  fs.writeFileSync(native, old);
  assert.throws(() => project.assertSession(randomUUID()), /stale/);

  // Unapplied creations can be saved and undone after a successful save.
  const created = { ...image, filename: 'new.bmp', document: copyDocument(image.document), revision: randomUUID() };
  const createdId = created.document.assetId;
  const change = { id: createdId, expected: null, image: created };
  const duplicate = { ...image, filename: 'NEW.bmp', document: copyDocument(image.document) };
  assert.throws(() => prepare([change, { id: duplicate.document.assetId, expected: null, image: duplicate }]), /nameConflict/);
  save([change]);
  assert.equal(fs.existsSync(imageDocumentPath(root, createdId)), true);
  save([{ id: createdId, expected: project.saved([createdId])[createdId].fingerprint, image: null }]);
  assert.equal(fs.existsSync(imageDocumentPath(root, createdId)), false);
  assert.equal(project.physical().length, 1);
  assert.throws(() => prepare([{ id, expected: fingerprint(old), image: null }]), /invalidId/);

  const outside = path.join(parent, 'linked.png');
  fs.writeFileSync(outside, encodePng(raster(9)));
  const linked = { ...layer, link: { name: 'linked.png', path: outside, mapping: 'indices', fingerprint: 'outdated' } };
  const linkedImage = { ...image, document: { ...image.document, layers: [linked] } };
  assert.equal(project.refresh(linkedImage).missing.length, 1);
  project.permissions.allow(outside);
  const valid = project.refresh(linkedImage);
  assert.equal(valid.updated, true);
  assert.equal(readPixel(valid.image.document.layers[0].pixels, 0, 0), 9);
  fs.unlinkSync(outside);
  assert.equal(project.refresh(valid.image).missing.length, 1);
  assert.equal(readPixel(project.refresh(valid.image).image.document.layers[0].pixels, 0, 0), 9);
  const backLink = input => ({ ...layer, link: { name: 'linked', assetId: input, fingerprint: '123' } });
  const cyclic = new Map([
    [id, { ...image, document: { ...image.document, layers: [backLink(createdId)] } }],
    [createdId, { ...created, document: { ...created.document, layers: [backLink(id)] } }],
  ]);
  assert.throws(() => project.resolver([], cyclic).read(id), /linkCycle/);

  const templateId = randomUUID();
  project.library.saveTemplate({ id: templateId, folder: 'sprites', name: 'My Template', storage: 'gbaimage', document: valid.image.document });
  const model = project.library.loadTemplate(templateId);
  assert.equal(model.document.layers[0].link, undefined);
  assert.notEqual(model.document.assetId, valid.image.document.assetId);
  assert.notEqual(model.document.layers[0].id, valid.image.document.layers[0].id);
  assert.equal(project.info().templates[0].name, 'My Template');
  assert.equal(fs.readFileSync(path.join(project.library.templates, templateId + '.json'), 'utf8').includes(outside), false);
  project.library.deleteTemplate(templateId);
  assert.deepEqual(project.info().templates, []);

  // A retained PNG is a backup, never a second library entry. A format
  // change must rewrite references even when none of these sprites are dirty.
  const pngName = 'sub/Shared #%.png';
  const artwork = encodePng(raster(7));
  const pngFile = path.join('assets', 'sprites', pngName);
  const sprites = ['north','east','south'].map(name => ({
    name, id: randomUUID(), filename: pngName, _resourceType: 'sprite', playerAnimations: [{ frames: [0] }],
  }));
  const spriteFile = (dir, sprite) => path.join(dir, 'project/sprites', sprite.name, 'sprite.gbasres');
  const checkSprites = (dir, filename) => {
    for (const sprite of sprites) assert.deepEqual(JSON.parse(fs.readFileSync(spriteFile(dir, sprite))), { ...sprite, filename });
  };
  for (const dir of [root, sandbox]) {
    fs.writeFileSync(path.join(dir, pngFile), artwork);
    for (const sprite of sprites) {
      fs.mkdirSync(path.dirname(spriteFile(dir, sprite)), { recursive: true });
      fs.writeFileSync(spriteFile(dir, sprite), JSON.stringify(sprite));
    }
  }
  const originalPng = ensureImageAssetCatalog([root, sandbox]).find(asset => asset.filename === pngName);
  const png = project.open({ id: originalPng.id });
  const layered = { ...png.image, filename: pngName.replace('.png', '.bmp'), storage: 'gbaimage', revision: randomUUID() };
  const toLayered = { image: layered, id: originalPng.id, expected: png.fingerprint };
  const toLayeredPlan = prepare([toLayered]).plan;
  injectFailure(toLayeredPlan, 'renameSync', (_, filename) => filename === spriteFile(root, sprites[2]));
  for (const dir of [root,sandbox]) {
    checkSprites(dir, pngName);
    assert.equal(fs.existsSync(imageDocumentPath(dir, originalPng.id)), false);
  }
  save([toLayered]);
  for (const dir of [root, sandbox]) {
    checkSprites(dir, layered.filename);
    const catalog = ensureImageAssetCatalog([dir]);
    assert.equal(catalog.length, 2);
    assert.equal(catalog.find(a => a.id === originalPng.id).originalFilename, pngName);
    assert.deepEqual(fs.readFileSync(path.join(dir, pngFile)), artwork);
  }
  const undoConversion = { id: originalPng.id, image: png.image, expected: project.open({ id: originalPng.id }).fingerprint };
  const pngRestore = prepare([undoConversion]).plan;
  fs.writeFileSync(path.join(root, pngFile), encodePng(raster(8)));
  assert.throws(() => project.persist(pngRestore, filename, () => {}), /conflict/);
  assert.throws(() => save([undoConversion]), /conflict/);
  assert.equal(firstIndex(fs.readFileSync(path.join(root, pngFile))), 8);
  fs.writeFileSync(path.join(root, pngFile), artwork);
  save([undoConversion]);
  for (const dir of [root, sandbox]) {
    checkSprites(dir, pngName);
    assert.deepEqual(fs.readFileSync(path.join(dir, pngFile)), artwork);
    assert.equal(fs.existsSync(imageDocumentPath(dir, originalPng.id)), false);
    assert.equal(ensureImageAssetCatalog([dir]).find(a => a.id === originalPng.id).filename, pngName);
  }

  // Simulate an interruption after the former source has been removed.
  const journal = path.join(state, 'transactions', rootKey(root));
  fs.mkdirSync(journal, { recursive: true });
  fs.writeFileSync(path.join(journal, '0'), old);
  fs.writeFileSync(path.join(journal, 'pending.json'), JSON.stringify([
    { name: path.relative(root, native), exists: true }, { name: imageFile, exists: false },
  ]));
  fs.unlinkSync(native);
  fs.writeFileSync(source, bitmap(3));
  recoverImageTransaction(root, state);
  assert.deepEqual(fs.readFileSync(native), old);
  assert.equal(fs.existsSync(source), false);
  assert.equal(fs.existsSync(path.join(journal, 'pending.json')), false);
  console.log('Image workspace passed: overlay, recovery, save/save-as, rollback, undo, version, conflicts, links, templates and crash journal.');
} finally {
  project.close();
  fs.rmSync(parent, { recursive: true, force: true });
}
