import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { createDocument, initialLayer, paintLayer, copyDocument, walkLayers } from '../dist/shared/pixelImage/model.js';
import { compose, flatten, over, previewPixels } from '../dist/shared/pixelImage/compose.js';
import { fromBytes, plane, toBytes, withAlpha } from '../dist/shared/pixelImage/surface.js';
import { applyPalette, moveColor, removeUnused, setPaletteBlock, switchMode, resolvePaletteLinks, gradient, hexColor } from '../dist/shared/pixelImage/palette.js';
import { decodeDocument, encodeDocument } from '../dist/main/services/pixelImage/document.js';
import { decodeRaster, encodeBmp } from '../dist/main/services/pixelImage/raster.js';
import { treatImagePixels } from '../dist/main/utils/builders/treatedImagePalette.js';

const palette = Array.from({ length: 16 }, (_, i) => i === 0 || i === 3 || i === 7 ? 0x335577 : i * 0x111111);
const base = createDocument({ width: 5, height: 1, mode: 'indexed16', palette, outputProfile: 'indexed16', grid: { width: 1, height: 1, x: 0, y: 0 } }, 'Base');
const strip = values => fromBytes(values.length, 1, 1, Uint8Array.from(values));
const bottom = paintLayer('lower', strip([3, 0, 0, 2, 4]));
const top = { ...paintLayer('top', strip([0, 7, 0, 9, 6])), mask: strip([255, 255, 255, 0, 255]) };
const hidden = { ...paintLayer('hidden', strip([15, 15, 15, 15, 15])), visible: false, locked: true };
const doc = { ...base, layers: [bottom, { ...initialLayer('group'), kind: 'group', children: [top, hidden] }] };
const roundTrip = (doc) => {
  const encoded = encodeDocument(doc);
  const reopened = decodeDocument(encoded, doc.assetId);
  assert.deepEqual(encodeDocument(reopened), encoded);
  assert.deepEqual(compose(reopened), compose(doc));
  return reopened;
};
const pixels = image => [...toBytes(flatten(image).pixels)];
assert.deepEqual(pixels(roundTrip(doc)), [3, 7, 0, 2, 6]);
const output = flatten(doc);
const after = decodeRaster(encodeBmp(output)).raster;
assert.deepEqual(after.palette, palette);
assert.deepEqual(toBytes(after.pixels), toBytes(output.pixels));
const slot = [...palette];
slot[3] = 0xff0000;
slot[7] = 0x0000ff;
const gba = previewPixels(output, true, slot);
assert.deepEqual([...gba.slice(0, 8)], [255, 0, 0, 255, 0, 0, 255, 255]);
assert.equal(gba[11], 0);
assert.deepEqual(pixels(roundTrip(switchMode(switchMode(doc, 'rgba'), 'indexed16'))), pixels(doc));
const reordered = moveColor(doc, 7, 2, true);
assert.notDeepEqual(pixels(reordered), pixels(doc));
assert.deepEqual(compose(reordered).rgba, compose(doc).rgba);
assert.deepEqual(compose(removeUnused(doc)).rgba, compose(doc).rgba);
assert.ok(removeUnused(doc).palette.includes(0xffffff)); // a masked or hidden entry still counts
assert.equal(gradient(doc, 1, 5).palette[3], 0x333333);
assert.throws(() => moveColor(doc, 0, 1, true));
const id = randomUUID();
const linked = setPaletteBlock(doc, 0, palette, id);
const project = [{ id, name: 'Copy', colors: slot.map(hexColor) }];
const copy = setPaletteBlock(doc, 0, palette);
assert.equal(resolvePaletteLinks(copy, project), copy);
const changed = resolvePaletteLinks(linked, project);
assert.equal(changed.palette[3], slot[3]);
assert.deepEqual(pixels(changed), pixels(linked));
assert.throws(() => moveColor(linked, 1, 2, true));
assert.deepEqual(compose(resolvePaletteLinks(roundTrip(switchMode(linked, 'rgba')), project)).rgba, compose(changed).rgba);
assert.deepEqual(compose(applyPalette(doc, slot)).rgba, compose(changed).rgba);
assert.deepEqual(compose(doc, { x: 1, y: 0, width: 3, height: 1 }).rgba, compose(doc).rgba.slice(4, 16));

const gray = withAlpha(0x808080);
assert.equal(over(gray, gray, 'multiply'), withAlpha(0x404040));
assert.equal(over(gray, gray, 'screen'), withAlpha(0xc0c0c0));
assert.equal(over(gray, gray, 'overlay'), withAlpha(0x808080));
assert.equal(over(withAlpha(0x0000ff), withAlpha(0xff0000, 128)), withAlpha(0x80007f));
const fg = { ...paintLayer('paint', plane(3, 2, 4, withAlpha(0xff0000))), mask: strip([0, 128, 255]) };
const free = { ...doc, width: 3, height: 2, mode: 'rgba', outputProfile: 'cover', layers: [fg] };
assert.deepEqual([...compose(free).rgba.filter((_, i) => i % 4 === 3)], [0, 128, 255, 0, 0, 0]);
assert.equal(flatten({ ...free, outputProfile: 'direct', backdrop: 0x008844 }).pixels.channels, 4);
const group = { ...initialLayer('both'), kind: 'group', opacity: 128, children: [fg, { ...fg, id: randomUUID() }] };
assert.equal(compose(roundTrip({ ...free, layers: [group] })).rgba[11], 128); // group opacity applied once
const source = { ...fg, link: { path: 'C:/other/files/external.png', name: 'external.png', fingerprint: 'rev1' } };
const text = { ...fg, id: randomUUID(), text: { value: 'ilMW áêç', size: 16, align: 'left', smooth: false, color: 0xffff0000,
  font: { kind: 'system', family: 'Example family', style: 'normal' } } };
roundTrip({ ...free, layers: [source, text] });
const duplicate = copyDocument(doc);
const ids = [doc.assetId, ...Array.from(walkLayers(doc.layers), l => l.id), duplicate.assetId, ...Array.from(walkLayers(duplicate.layers), l => l.id)];
assert.equal(ids.length, new Set(ids).size);
assert.ok(ids.every(id => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)));

for (const limit of [0, 16, 32, 64, 128, 256]) {
  const treatment = { limit, equalize: true };
  const direct = decodeRaster(treatImagePixels(compose(doc).rgba, doc.width, doc.height, treatment)).raster;
  const fromEditor = flatten(doc, { treatment });
  assert.deepEqual(toBytes(fromEditor.pixels), toBytes(direct.pixels));
  assert.deepEqual(fromEditor.palette, direct.palette);
}

const saved = encodeDocument(doc);
assert.throws(() => decodeDocument(saved.subarray(0, -1)));
assert.throws(() => decodeDocument(saved, randomUUID()));
for (const corrupt of [
  d => { d.version++; }, d => { d.width = 9999999999; }, d => { d.layers[0].id = d.assetId; },
  d => { d.layers[0].pixels.data = deflateSync(Buffer.alloc(8192)).toString('base64'); },
  d => { d.layers[0].pixels.data = deflateSync(Buffer.alloc(5, 255)).toString('base64'); },
  d => { d.layers[0].pixels.data = '!!!!'; }, d => { d.layers[0].id = 'invalid'; },
  d => { d.layers[0].link = { assetId: d.assetId, name: 'self', fingerprint: '1' }; },
  d => { d.layers[0].blend = 'invalid'; }, d => { d.palette = []; }, d => { d.layers = []; },
]) {
  const altered = JSON.parse(saved);
  corrupt(altered);
  assert.throws(() => decodeDocument(Buffer.from(JSON.stringify(altered))));
}
console.log('Image documents passed: lossless indices, masks, blend, text, links, modes, preview/build parity, immutable copies, invalid data.');
