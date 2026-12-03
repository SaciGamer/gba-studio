import assert from 'node:assert/strict';
import { planBackgroundVram, backgroundWindowTiles, reduceBackgroundColors, normalizeBackgroundSlotColors, BG_SLOT_ID_BASE } from '../dist/shared/backgroundVramPlan.js';
const tile = values => String.fromCharCode(...Array.from({ length: 64 }, (_, index) => values[index % values.length]));
const solid = tile([31]), input = cells => ({ width: 32, height: 32, cells: Array.from({ length: 1024 }, (_, index) => cells[index % cells.length]) });
const four = planBackgroundVram([input([solid, tile([1,2,3])])]);
assert.equal(four.bpp, 4); assert.equal(four.streamed, false); assert.equal(four.backgroundBytes, 4096);
const eight = planBackgroundVram([input([tile(Array.from({ length: 16 }, (_, index) => index + 1))])]);
assert.equal(eight.bpp, 8, 'A tile with 16 opaque colors cannot use a 4bpp bank');
function decode(plan, cell, source = cell & 65535) {
  const bytes = plan.tiles[source], bank = cell >>> 28;
  return String.fromCharCode(...Array.from({length:64},(_,pixel)=>{
    const index = plan.bpp === 8 ? bytes[pixel] : bytes[pixel >> 1] >> ((pixel & 1) * 4) & 15;
    return index ? plan.palette[index + (plan.bpp === 4 ? bank * 16 : 0)] : 0x8000;
  }));
}
for(const source of [input([solid,tile([0,1,2,3,0x8000])]),input([tile(Array.from({length:16},(_,i)=>i+1))]),input(Array.from({length:32},(_,i)=>tile([i])))]) {
  const plan=planBackgroundVram([source]);
  source.cells.forEach((key,at)=>assert.equal(decode(plan,plan.layers[0].cells[at]),key,'GBA pixel nibbles, transparency and palette-bank attributes preserve the original RGB555 pixels'));
}
const distinct = Array.from({ length: 4096 }, (_, index) => tile(Array.from({ length: 64 }, (_, pixel) => pixel < 12 && index & 1 << pixel ? 2 : 1)));
const large = { width: 128, height: 32, cells: distinct };
const streamed = planBackgroundVram([large]);
assert.equal(streamed.bpp, 4); assert.equal(streamed.streamed, true);
assert.equal(streamed.layers[0].cacheTiles, 832); // 768 unique visible + transparent; block rounding.
assert.equal(streamed.backgroundBytes, 28672);
assert.deepEqual(planBackgroundVram([large]), streamed, 'Rebuilds produce the same palette, virtual map and capacity');
const animation = planBackgroundVram([{ ...input([solid]), animations: [{ targets: [0,1], frames: [tile([1,2]), solid] }] }]);
assert.equal(animation.layers[0].cells[0], animation.layers[0].cells[1]);
assert.notEqual(animation.layers[0].cells[0], animation.layers[0].cells[2], 'Animated targets cannot overwrite a static shared tile');
assert.equal(decode(animation,animation.layers[0].cells[0],animation.layers[0].animations[0].frames[0]),tile([1,2]),'Animation frames retain the target palette bank');
assert.equal(backgroundWindowTiles([0,1,2,3], 2, 2), 4, 'Wrapping and windows larger than the map count each tile once');
const overfull = planBackgroundVram([large,large,large]);
assert.ok(overfull.backgroundBytes > 65536, 'Impossible simultaneous caches stay visibly over budget');
assert.ok(planBackgroundVram([input([tile(Array.from({length:64},(_,i)=>i+1)),tile(Array.from({length:64},(_,i)=>i+65)),tile(Array.from({length:64},(_,i)=>i+129)),tile(Array.from({length:64},(_,i)=>i+193))])]).palette.length <= 256);
const weighted = [...Array.from({length:255},(_,index)=>tile([index])), ...Array(1000).fill(tile([32767]))];
const reduced = reduceBackgroundColors([{ width: weighted.length, height: 1, cells: weighted }]);
assert.ok(new Set(reduced[0].cells).size >= 250, 'A dominant final color must not create empty median-cut boxes and discard the remaining colors');
const identities = normalizeBackgroundSlotColors([input([tile([1]), tile([BG_SLOT_ID_BASE+1]), tile([BG_SLOT_ID_BASE+17])])]);
assert.equal(identities.bindings.length, 2);
assert.notEqual(identities.bindings[0].marker, 1, 'Slot identity cannot collide with original art');
assert.notEqual(identities.inputs[0].cells[1], identities.inputs[0].cells[2], 'Identical slot colors retain separate identities');
console.log('Automatic BG planner passed: lossless 4/8bpp, fixed camera cache, animation isolation, wrapping, deterministic output and hard VRAM limits.');
