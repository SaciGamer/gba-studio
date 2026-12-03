import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mergeBackgroundTileWords, prepareSharedBackgroundTiles, restoreSharedBackgroundTiles } from '../dist/main/utils/builders/sharedBackgroundTiles.js';

const tile = value => Array(16).fill(value);
const inputs = [
  { words: [...tile(0), ...tile(1), ...tile(2)], targets: new Set([2]) },
  { words: [...tile(0), ...tile(1), ...tile(2), ...tile(1)], targets: new Set([3]) },
];
const { words, remaps } = mergeBackgroundTileWords(inputs);
assert.equal(words.length / 16, 5);
assert.equal(remaps[0][0], remaps[1][0]);
assert.equal(remaps[0][1], remaps[1][1]);
assert.notEqual(remaps[0][2], remaps[1][2], 'Animation writes must never alter another layer');
assert.notEqual(remaps[1][3], remaps[0][1], 'An animated destination cannot reuse a static tile');
for (const [layer, input] of inputs.entries()) for (let index = 0; index < input.words.length / 16; index++) {
  assert.deepEqual(words.slice(remaps[layer][index] * 16, (remaps[layer][index] + 1) * 16), input.words.slice(index * 16, (index + 1) * 16));
}
assert.throws(() => mergeBackgroundTileWords([{ words: [1], targets: new Set() }]), /Invalid/);
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-shared-background-tiles-'));
try {
  const id = '1ee89eac-c702-43d7-a33b-830ee2368647';
  const names = [0, 1].map(layer => `derived_${id.replaceAll('-', '_')}_layer_${layer}`);
  const originals = new Map();
  for (const [layer, name] of names.entries()) {
    const symbol = name + '_bn_gfx';
    const source = `${symbol}Tiles:\n\t.word ${Array.from({ length: 64 }, (_, index) => tile(index)).flat().join(',')}\n\n${symbol}Map:\n\t.hword 0,1025,2050,3075\n\n${symbol}Pal:\n\t.hword 0,1,2,3\n\n`;
    const header = `namespace bn::regular_bg_items { regular_bg_tiles_item(span<const tile>(${symbol}Tiles, 128), bpp_mode::BPP_8, compression_type::NONE); }`;
    fs.writeFileSync(path.join(directory, symbol + '.s'), source);
    fs.writeFileSync(path.join(directory, `bn_regular_bg_items_${name}.h`), header);
    originals.set(name, { source, header });
  }
  const scene = { _resourceType: 'scene', id, backgrounds: names.map((name, layerId) => ({ layerId, backgroundId: name })), tileAnimations: [{ layerId: 1, targetTileIndex: 3, frameTileIndices: [1, 2] }] };
  prepareSharedBackgroundTiles([{ jsonContent: scene }], directory);
  const result = names.map(name => fs.readFileSync(path.join(directory, name + '_bn_gfx.s'), 'utf8'));
  assert.match(result[0], /\.global shared_/);
  assert.equal(scene.tileAnimations[0].targetTileIndex, 64);
  const cells = result[1].match(/Map:\n\t.hword ([^\n]+)/)[1].split(',').map(Number);
  assert.deepEqual(cells, [0, 1025, 2050, 3072 | 64], 'Map remapping preserves flip bits');
  for (const name of names) assert.match(fs.readFileSync(path.join(directory, `bn_regular_bg_items_${name}.h`), 'utf8'), /span<const tile>\(shared_[^,]+, 130\)/);
  restoreSharedBackgroundTiles(directory);
  for (const [name, original] of originals) {
    assert.equal(fs.readFileSync(path.join(directory, name + '_bn_gfx.s'), 'utf8'), original.source);
    assert.equal(fs.readFileSync(path.join(directory, `bn_regular_bg_items_${name}.h`), 'utf8'), original.header);
  }
} finally { fs.rmSync(directory, { recursive: true, force: true }); }
console.log('Shared tiles preserve pixels and isolate animated destinations.');
