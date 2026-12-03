import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { encodeSpriteBmp } from '../dist/main/utils/builders/spriteCanvasPixels.js';
import { prepareSharedBackgroundPalettes } from '../dist/main/utils/builders/sharedBackgroundPalette.js';
const base = path.join(os.tmpdir(), 'gba-studio-temp');
fs.mkdirSync(base, { recursive: true });
const temp = fs.mkdtempSync(path.join(base, 'shared-palette-'));
try {
  const files = [];
  const resource = jsonContent => ({ jsonContent });
  for (let layer = 0; layer < 2; layer++) {
    const rgba = new Uint8Array(256 * 4);
    for (let i = 1; i < 256; i++) rgba.set([Math.round((i % 32) * 255 / 31), Math.round((i >> 5) * 255 / 31), layer * 255, 255], i * 4);
    fs.writeFileSync(path.join(temp, `layer${layer}.bmp`), encodeSpriteBmp(rgba, 256, 1));
    fs.writeFileSync(path.join(temp, `layer${layer}.json`), '{"type":"regular_bg"}');
    files.push(resource({ _resourceType: 'background', id: `f2c8bc53-8ac4-4a48-9c55-bf843c968b7${layer}`, filename: `layer${layer}.bmp`,
      __slotPaletteBindings: [{ marker: 1 | (layer * 31 << 10), slot: 0, color: 1 }] }));
  }
  const packed = Buffer.alloc(118 + 128);
  encodeSpriteBmp(new Uint8Array(256 * 4), 256, 1).copy(packed, 0, 0, 118);
  packed.writeUInt32LE(packed.length, 2);
  packed.writeUInt16LE(4, 28);
  packed.writeUInt32LE(128, 34);
  packed[54 + 4 + 1] = 255;
  packed[118] = 1; // Transparent x=0, visible x=1 in the low nibble.
  fs.writeFileSync(path.join(temp, 'packed.bmp'), packed);
  fs.writeFileSync(path.join(temp, 'packed.json'), '{"type":"regular_bg"}');
  files.push(resource({ _resourceType: 'background', id: '9ea177e5-dfd4-4752-bf95-3b9bbcd910e6', filename: 'packed.bmp' }));
  files.push(resource({ _resourceType: 'scene', backgrounds: files.slice(0, 2).map((file, layerId) => ({ backgroundId: file.jsonContent.id, layerId })),
    script: [
      { id: '4ca44043-487a-4a77-ac6c-344b48bb852a', command: 'EVENT_CHANGE_PALETTE_BACKGROUND', args: { layerId: 0 } },
      { id: '7dcb7cae-8084-481d-82cf-743b6533dc18', command: 'EVENT_CHANGE_LAYER', args: { layerId: 1, backgroundId: files[2].jsonContent.id } },
    ] }));
  prepareSharedBackgroundPalettes(files, temp);
  const images = [0, 1].map(layer => fs.readFileSync(path.join(temp, `layer${layer}.bmp`)));
  const convertedPacked = fs.readFileSync(path.join(temp, 'packed.bmp'));
  assert.equal(convertedPacked.readUInt16LE(28), 8);
  assert.deepEqual(convertedPacked.subarray(54, 1078), images[0].subarray(54, 1078));
  assert.equal(convertedPacked[1078], 0);
  assert.ok(convertedPacked[1079] > 0 && convertedPacked[1080] === 0);
  assert.deepEqual(images[0].subarray(54, 1078), images[1].subarray(54, 1078), 'all backgrounds share exactly the same table');
  for (const image of images) {
    assert.equal(image[image.readUInt32LE(10)], 0, 'transparency remains at index zero');
    assert.ok([...image.subarray(image.readUInt32LE(10) + 1)].every(index => index > 0));
  }
  const dynamic = images.map(image => image[image.readUInt32LE(10) + 1]);
  assert.notEqual(dynamic[0], dynamic[1], 'A layer palette event needs its own physical entry');
  for (const image of images) {
    assert.ok([...image.subarray(image.readUInt32LE(10) + 2)].every(index => !dynamic.includes(index)),
      'Quantization cannot assign ordinary pixels to a dynamic palette entry');
  }
  for (let layer = 0; layer < 2; layer++) assert.equal(JSON.parse(fs.readFileSync(path.join(temp, `layer${layer}.json`))).palette_reduction, false);

  const directScenes = [
    { sceneType: 'Logo' },
    { renderMode: 'direct_bitmap' },
  ];
  const directOriginals = [];
  for (let sceneIndex = 0; sceneIndex < directScenes.length; sceneIndex++) {
    const layers = [];
    for (let layerIndex = 0; layerIndex < 2; layerIndex++) {
      const name = `direct-${sceneIndex}-${layerIndex}`;
      const rgba = new Uint8Array(2 * 4);
      rgba.set([sceneIndex * 80 + layerIndex * 100 + 20, 80, 140, 255], 4);
      const bmp = encodeSpriteBmp(rgba, 2, 1);
      fs.writeFileSync(path.join(temp, `${name}.bmp`), bmp);
      fs.writeFileSync(path.join(temp, `${name}.json`), '{"type":"regular_bg"}');
      directOriginals.push(bmp);
      const id = `91f9fc72-9f0f-45f8-a3d9-aebf63a99f6${sceneIndex}${layerIndex}`;
      files.push(resource({ _resourceType: 'background', id, filename: `${name}.bmp` }));
      layers.push({ backgroundId: id, layerId: layerIndex });
    }
    files.push(resource({ _resourceType: 'scene', ...directScenes[sceneIndex], backgrounds: layers,
      script: [{ id: `61f9fc72-9f0f-45f8-a3d9-aebf63a99f6${sceneIndex}0`, command: 'EVENT_CHANGE_PALETTE_BACKGROUND', args: { layerId: 0 } }] }));
  }
  prepareSharedBackgroundPalettes(files.slice(-6), temp);
  for (let index = 0; index < directOriginals.length; index++) {
    assert.deepEqual(fs.readFileSync(path.join(temp, `direct-${Math.floor(index / 2)}-${index % 2}.bmp`)), directOriginals[index],
      'direct bitmap scene palette events must not rewrite indexed background assets');
  }
  console.log('Shared background palette, indexed reduction, transparency and direct-bitmap isolation passed.');
} finally { assert.equal(path.dirname(temp), base); fs.rmSync(temp, { recursive: true, force: true }); }
