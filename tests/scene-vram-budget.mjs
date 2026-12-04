import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';

const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ entryPoints: [path.join(frontend, 'utils/sceneVramBudget.ts')], bundle: true, write: false,
  platform: 'node', format: 'esm', alias: { '@': frontend } });
const { calculateSceneVram } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const spriteId = '9cd98256-b08a-4821-b013-f6a052b72617';
const tilesetId = 'de6e86ed-8e5d-42bf-9334-b1a0b1dcab71';
const sprite = { id: spriteId, playerFrameWidth: 16, playerFrameHeight: 16 };
const counts = new Map([[0, 200], [1, 250], [2, 237]]);
const scene = { id: '09eb6402-2b16-40df-b310-195ca48922ac', width: 480, height: 320, gridSize: 8, sceneType: 'Top Down',
  backgrounds: [0, 1, 2].map(layerId => ({ layerId, selectedTilesetId: tilesetId, tileMap: [[0]] })),
  actors: Array.from({ length: 5 }, () => ({ spriteId })), triggers: Array.from({ length: 18 }, () => ({})) };
const snapshot = structuredClone(scene);
const budget = calculateSceneVram(scene, [], [sprite], null, new Map(), counts);
assert.equal([...counts.values()].reduce((sum, count) => sum + count, 0), 687);
assert.equal(budget.backgroundBytes, 70 * 1024, 'Three 64x64 maps plus separate 8bpp layer graphics exceed BG VRAM');
assert.equal(budget.backgroundLimit, 64 * 1024);
assert.ok(budget.backgroundBytes > budget.backgroundLimit);
assert.equal(budget.spriteBytes, 5 * 16 * 16 / 2);
assert.equal(budget.spriteLimit, 32 * 1024);
assert.deepEqual(calculateSceneVram({ ...scene, triggers: [] }, [], [sprite], null, new Map(), counts), budget, 'Triggers do not use VRAM');
assert.deepEqual(scene, snapshot);
const streamed = calculateSceneVram({ ...scene, width: 4096, height: 512 }, [], [sprite], null, new Map(), counts);
assert.equal(streamed.backgroundBytes, budget.backgroundBytes - 18 * 1024, 'Big maps use 2 KiB streaming windows instead of 8 KiB maps');
const duplicatedLayers = calculateSceneVram({ ...scene, width: 256, height: 256, backgrounds: scene.backgrounds.slice(0, 2) }, [], [], null, new Map(), new Map([[0, 100], [1, 100]]));
assert.equal(duplicatedLayers.backgroundBytes, 20 * 1024, 'Painted layers from the same tileset keep distinct graphics allocations');
const backgroundId = 'c2adaf6b-0d11-45b4-8147-186ae34d37b3';
const shared = calculateSceneVram({ ...scene, backgrounds: [{ layerId: 0, backgroundId }, { layerId: 1, backgroundId }] },
  [{ id: backgroundId, imageWidth: 256, imageHeight: 256 }], [], null, new Map([[backgroundId, 100]]));
assert.equal(shared.backgroundBytes, 12 * 1024, 'Unedited layers referencing the same asset share its tiles');
const bitmap = calculateSceneVram({ ...scene, sceneType: 'Logo', backgrounds: [{ layerId: 2, backgroundId }] },
  [{ id: backgroundId, imageWidth: 4096, imageHeight: 512 }], [], null);
assert.equal(bitmap.backgroundBytes, 240 * 160 * 2, 'Bitmap source size is ROM; the framebuffer is fixed');
assert.equal(bitmap.backgroundLimit, 80 * 1024); assert.equal(bitmap.spriteLimit, 16 * 1024);
console.log('VRAM budgets passed: 687-tile overflow, separate BG/OBJ limits, layer allocations, padded/streamed maps, triggers and bitmap framebuffer.');
const painted = { ...scene, width: 256, height: 256, backgrounds: scene.backgrounds.slice(0, 2) };
const keys = count => Array.from({ length: count }, (_, index) => `tile:${index}`);
const rendered = new Map([0, 1].map(layer => [layer, { tileKeys: keys(64), animationTargets: 0 }]));
const sharedPaint = calculateSceneVram(painted, [], [], null, new Map(), new Map(), rendered);
assert.equal(sharedPaint.backgroundBytes, 8 * 1024, 'Identical scene-owned graphics share one 4 KiB table; both maps remain allocated');
assert.equal(calculateSceneVram({ ...painted, width: 240 }, [], [], null, new Map(), new Map(), rendered).backgroundBytes, 10 * 1024, 'Padding adds one shared transparent tile, not one allocation per layer');
const animated = { ...painted, tileAnimations: [{ layerId: 1 }] };
const animatedGraphics = new Map([[0, { tileKeys: keys(31), animationTargets: 0 }], [1, { tileKeys: keys(31), animationTargets: 1 }]]);
assert.equal(calculateSceneVram(animated, [], [], null, new Map(), new Map(), animatedGraphics).backgroundBytes, 8 * 1024, 'A private animated destination remains allocated even when its pixels match a static tile');
const independentPalette = { ...painted, backgrounds: painted.backgrounds.map((layer, index) => ({ ...layer, paletteId: index ? 'independent' : undefined })) };
assert.equal(calculateSceneVram(independentPalette, [], [], null, new Map(), new Map(), rendered).backgroundBytes, 12 * 1024);
const affine = { ...painted, script: [{ id: '7b85acb8-f2fd-4e1b-91d2-434dc11e2e07', command: 'EVENT_BACKGROUND_SET_SCALE', args: { layerId: 0 } }] };
assert.equal(calculateSceneVram(affine, [], [], null, new Map(), new Map(), rendered).backgroundBytes, 12 * 1024, 'Affine layers are excluded from regular tile sharing');
const tooMany = new Map([[0, { tileKeys: keys(600), animationTargets: 0 }], [1, { tileKeys: keys(600).map(key => key + '-other'), animationTargets: 0 }]]);
assert.equal(calculateSceneVram(painted, [], [], null, new Map(), new Map(), tooMany).backgroundBytes, 80 * 1024, 'The 1024-tile table limit cannot be bypassed by sharing');
console.log('Shared VRAM estimates passed: layer deduplication, padding, private animation tiles, palettes, affine layers and hardware table limits.');

const solidCell=String.fromCharCode(31).repeat(64);
const automaticGraphics=new Map([[0,{tileKeys:[solidCell],animationTargets:0,cells:Array(1024).fill(solidCell),width:32,height:32}],[1,{tileKeys:[solidCell],animationTargets:0,cells:Array(1024).fill(solidCell),width:32,height:32}]]);
const automatic=calculateSceneVram({...painted,width:256,height:256},[],[],null,new Map(),new Map(),automaticGraphics);
assert.equal(automatic.bpp,4);assert.equal(automatic.streamed,false);assert.equal(automatic.backgroundBytes,6144);
const virtualCells=Array.from({length:4096},(_,tile)=>String.fromCharCode(...Array.from({length:64},(_,pixel)=>pixel<12&&(tile&1<<pixel)?2:1)));
const streamedGraphics=new Map([[0,{tileKeys:virtualCells,animationTargets:0,cells:virtualCells,width:128,height:32}]]);
const streamedBudget=calculateSceneVram({...painted,width:1024,height:256,backgrounds:[painted.backgrounds[0]]},[],[],null,new Map(),new Map(),streamedGraphics);
assert.equal(streamedBudget.bpp,4);assert.equal(streamedBudget.streamed,true);assert.equal(streamedBudget.backgroundBytes,28672);
console.log('Editor uses the compiler plan for automatic bpp, shared tile pools and deterministic streaming capacities.');
