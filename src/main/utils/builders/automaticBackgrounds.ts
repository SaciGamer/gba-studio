import { collectBackgroundManipulations } from '../../../shared/events/backgroundCompatibility';
import fs from 'node:fs';
import path from 'node:path';
import { planBackgroundVram, BG_TRANSPARENT, BG_SLOT_ID_BASE, normalizeBackgroundSlotColors, type BackgroundTileInput, type BackgroundVramPlan } from '../../../shared/backgroundVramPlan';
import type { ResourceFile } from '../types/BuildTypes';
import type { TileAnimationAssetPlan } from './TileAnimationAssets';
import { tileAnimationMapOffset } from './TileAnimationAssets';
import { assetDigest } from './DiskAssetCache';
import { writeBuildFileIfChanged } from './WriteBuildFile';
import { stabilizeBackgroundTiles } from './stableBackgroundTiles';

const cacheName = '.automatic-background-inputs.json';
const stampName = '.automatic-placeholder-stamps.json';
/** Restore only our generated build inputs, never the project's source assets. */
export function restoreAutomaticBackgrounds(root: string): void {
  const cache = path.join(root, cacheName);
  if (!fs.existsSync(cache)) return;
  const stamps: Record<string, { hash: string; mtime: number; atime: number }> = {};
  for (const entry of JSON.parse(fs.readFileSync(cache, 'utf8'))) {
    if (!/^[a-zA-Z0-9_]+$/.test(entry.name)) throw new Error('Invalid automatic background cache');
    for (const extension of ['.bmp', '.json']) {
      const filename = path.join(root, 'graphics', entry.name + extension);
      if (fs.existsSync(filename)) {
        const stat = fs.statSync(filename);
        stamps[entry.name + extension] = { hash: assetDigest(fs.readFileSync(filename)), mtime: stat.mtimeMs, atime: stat.atimeMs };
      }
    }
    writeBuildFileIfChanged(path.join(root, 'graphics', entry.name + '.bmp'), Buffer.from(entry.bmp, 'base64'));
    writeBuildFileIfChanged(path.join(root, 'graphics', entry.name + '.json'), entry.json);
  }
  writeBuildFileIfChanged(path.join(root, stampName), JSON.stringify(stamps));
  fs.rmSync(cache);
}

export function readBackgroundCells(data: Buffer): { width: number; height: number; cells: string[] } {
  const bits = data.readUInt16LE(28), width = data.readInt32LE(18), signedHeight = data.readInt32LE(22), height = Math.abs(signedHeight);
  if (![4, 8].includes(bits) || data.readUInt32LE(30) || width % 8 || height % 8) throw new Error('Automatic BG preparation requires an uncompressed indexed BMP on an 8px grid');
  const start = data.readUInt32LE(10), paletteStart = 14 + data.readUInt32LE(14), stride = Math.ceil(width * bits / 32) * 4;
  const colors = Array.from({ length: 1 << bits }, (_, index) => {
    const at = paletteStart + index * 4;
    return index === 0 ? BG_TRANSPARENT : Math.round(data[at + 2] * 31 / 255) | Math.round(data[at + 1] * 31 / 255) << 5 | Math.round(data[at] * 31 / 255) << 10;
  });
  const cells: string[] = [];
  for (let top = 0; top < height; top += 8) for (let left = 0; left < width; left += 8) {
    const values: number[] = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const row = signedHeight < 0 ? top + y : height - 1 - top - y;
      const byte = data[start + row * stride + Math.floor((left + x) * bits / 8)];
      const index = bits === 8 ? byte : byte >> ((left + x) % 2 ? 0 : 4) & 15;
      values.push(colors[index]);
    }
    cells.push(String.fromCharCode(...values));
  }
  return { width: width / 8, height: height / 8, cells };
}

function placeholder(): Buffer {
  const bmp = Buffer.alloc(1078 + 256 * 256);
  bmp.write('BM'); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(1078, 10); bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(256, 18); bmp.writeInt32LE(256, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(8, 28); bmp.writeUInt32LE(256, 46);
  return bmp;
}
const words = (bytes: number[]) => Array.from({ length: bytes.length / 4 }, (_, index) =>
  (bytes[index * 4] | bytes[index * 4 + 1] << 8 | bytes[index * 4 + 2] << 16 | bytes[index * 4 + 3] << 24) >>> 0);
const array = (values: number[]) => values.map(value => '0x' + value.toString(16)).join(',');

interface PreparedScene { scene: any; plan: BackgroundVramPlan; names: string[] }
export interface AutomaticBackgroundPreparation { scenes: PreparedScene[]; handledAnimations: Set<string>; maxUploads: number }

/** Make does not track changed -D flags: invalidate the one Butano object that owns this queue. */
export function configureBackgroundTileUploads(root: string, maximum: number): void {
  if (!Number.isInteger(maximum) || maximum < 32) throw new Error('Invalid background tile upload capacity');
  const directory = path.join(root, 'build'), capacityFile = path.join(directory, '.background-tile-upload-capacity');
  fs.mkdirSync(directory, { recursive: true });
  if (!fs.existsSync(capacityFile) || fs.readFileSync(capacityFile, 'utf8') !== String(maximum)) {
    fs.rmSync(path.join(directory, 'bn_bg_blocks_manager.o'), { force: true });
    writeBuildFileIfChanged(capacityFile, String(maximum));
  }
  const filename = path.join(root, 'Makefile');
  const makefile = fs.readFileSync(filename, 'utf8').replace(/-DBN_CFG_BG_BLOCKS_MAX_OVERWRITE_TILES=\d+/g, '');
  writeBuildFileIfChanged(filename, makefile.replace(/^(USERFLAGS[ \t]*:=)([^\r\n]*)/m,
    (_line, prefix, flags) => `${prefix}${flags.trimEnd()} -DBN_CFG_BG_BLOCKS_MAX_OVERWRITE_TILES=${maximum}`));
}

/** Prepare exact indexed assets before Grit's 1024-tile/map-index limit can discard information. */
export function prepareAutomaticBackgrounds(resources: ResourceFile[], root: string, animationPlans: TileAnimationAssetPlan[]): AutomaticBackgroundPreparation {
  let stamps: Record<string, { hash: string; mtime: number; atime: number }> = {};
  try { stamps = JSON.parse(fs.readFileSync(path.join(root, stampName), 'utf8')); } catch { /* First build. */ }
  const writePlaceholder = (name: string) => {
    const descriptor = JSON.stringify({ type: 'regular_bg', bpp_mode: 'bpp_8', colors_count: 256, palette_reduction: false, __automaticBackgroundPlaceholder: true });
    for (const [extension, data] of [['.bmp', placeholder()], ['.json', descriptor]] as const) {
      const filename = path.join(root, 'graphics', name + extension);
      const changed = writeBuildFileIfChanged(filename, data);
      const previous = stamps[name + extension];
      if (previous?.hash === assetDigest(data)) fs.utimesSync(filename, new Date(previous.atime), new Date(previous.mtime));
      else if (changed) {
        const stat = fs.statSync(filename);
        // Normalize once: Node's utimes cannot round-trip Windows 100ns
        // timestamps, and tiny rounding differences would invalidate Grit.
        fs.utimesSync(filename, new Date(stat.atimeMs), new Date(stat.mtimeMs));
      }
    }
  };
  const result: AutomaticBackgroundPreparation = { scenes: [], handledAnimations: new Set(), maxUploads: 32 };
  const definitions = new Map<string, any>();
  for (const file of resources) if (file.jsonContent?._resourceType === 'scripts')
    for (const script of (file.jsonContent as any).scripts ?? []) definitions.set(script.id, script);
  const references = new Map<string, number>();
  const countReferences = (value: any): void => {
    if (!value || typeof value !== 'object' || ArrayBuffer.isView(value)) return;
    if (Array.isArray(value)) { value.forEach(countReferences); return; }
    for (const [key, child] of Object.entries(value)) {
      if ((key === 'backgroundId' || key === 'regularBackgroundId') && typeof child === 'string')
        references.set(child, (references.get(child) ?? 0) + 1);
      else countReferences(child);
    }
  };
  for (const file of resources) countReferences(file.jsonContent);
  const originals: any[] = [], backgrounds = new Map(resources.filter(file => file.jsonContent?._resourceType === 'background').map(file => [file.jsonContent!.id, file.jsonContent as any]));
  for (const file of [...resources]) {
    const scene = file.jsonContent as any;
    if (scene?._resourceType !== 'scene' || scene.renderMode === 'direct_bitmap' || ['Logo', 'Point Click'].includes(scene.sceneType)) continue;
    // Whole-image replacements and affine scenes retain their existing palette contracts.
    if (collectBackgroundManipulations(scene, definitions).length) continue;
    const layers = (scene.backgrounds ?? []).filter((layer: any) => layer.backgroundId);
    // Affine and explicit runtime palette bindings retain their existing representation.
    if (!layers.length || layers.some((layer: any) => layer.__affine || layer.paletteId || layer.tileMapCellOverrides?.length)) continue;
    const inputs: BackgroundTileInput[] = [], names: string[] = [], sources: any[] = [];
    for (const layer of layers) {
      const background = backgrounds.get(layer.backgroundId);
      if (!background?.filename) throw new Error(`Missing scene background: ${layer.backgroundId}`);
      const sourceName = path.parse(background.filename).name;
      const bmpPath = path.join(root, 'graphics', sourceName + '.bmp'), jsonPath = path.join(root, 'graphics', sourceName + '.json');
      if (!fs.existsSync(bmpPath) || !fs.existsSync(jsonPath))
        throw new Error(`background ${background.id}: materialized graphic not found (${sourceName}.bmp)`);
      const bmp = fs.readFileSync(bmpPath);
      const descriptor = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      if (descriptor.type !== 'regular_bg' || descriptor.height && descriptor.height !== background.imageHeight) { inputs.length = 0; break; }
      const width = Number(background.imageWidth) / 8, height = Number(background.imageHeight) / 8;
      if (!Number.isInteger(width) || !Number.isInteger(height)) throw new Error('Invalid prepared BG dimensions');
      const animation = animationPlans.find(plan => plan.sceneId === scene.id && plan.layerId === layer.layerId);
      const owned = references.get(layer.backgroundId) === 1 || new RegExp(`^(derived|animated)_${String(scene.id).replace(/[^a-zA-Z0-9_]/g, '_')}_layer_`).test(sourceName);
      const name = owned ? sourceName : `autobg_${String(scene.id).replace(/[^a-zA-Z0-9_]/g, '_')}_layer_${layer.layerId}`;
      names.push(name); sources.push({ background, bmp, json: JSON.stringify(descriptor), animation, owned, width, height });
    }
    if (sources.length !== layers.length) continue;
    const signature = assetDigest('scene-bg-pack-v3:' + sources.map(source => assetDigest(source.bmp) + JSON.stringify({ width: source.width, height: source.height, bindings: source.background.__slotPaletteBindings, animation: source.animation })).join(':'));
    const planFile = path.join(root, '.automatic-bg-plans', `auto_bg_${String(scene.id).replace(/[^a-zA-Z0-9_]/g, '_')}.json`);
    let plan: BackgroundVramPlan | undefined;
    let previousPlan: BackgroundVramPlan | undefined;
    let sharedBindings: ReturnType<typeof normalizeBackgroundSlotColors>['bindings'] = [];
    try {
      const cached = JSON.parse(fs.readFileSync(planFile, 'utf8'));
      if (Array.isArray(cached.plan?.tiles) && Array.isArray(cached.plan?.palette)) previousPlan = cached.plan;
      if (cached.signature === signature && cached.plan?.layers?.length === layers.length && Array.isArray(cached.sharedBindings)) {
        plan = cached.plan; sharedBindings = cached.sharedBindings;
      }
    } catch { /* Missing/incomplete scene packing cache. */ }
    if (!plan) {
      sources.forEach(source => {
        const decoded = readBackgroundCells(source.bmp);
        inputs.push({ width: source.width, height: source.height, cells: decoded.cells.slice(0, source.width * source.height), animations: source.animation?.entries.map((entry: any) => ({ targets: entry.targets, frames: entry.frames.map((cell: number) => decoded.cells[cell]) })) });
      });
      inputs.forEach((input, index) => {
        const remap = new Map<number, number>((sources[index].background.__slotPaletteBindings ?? []).map((binding: any) => [binding.marker, BG_SLOT_ID_BASE + binding.slot * 16 + binding.color]));
        const convert = (key: string) => Array.from(key, pixel => String.fromCharCode(remap.get(pixel.charCodeAt(0)) ?? pixel.charCodeAt(0))).join('');
        input.cells = input.cells.map(convert);
        for (const animation of input.animations ?? []) animation.frames = animation.frames.map(convert);
      });
      const normalized = normalizeBackgroundSlotColors(inputs); sharedBindings = normalized.bindings;
      plan = planBackgroundVram(normalized.inputs, 0, sharedBindings.map(binding => binding.marker));
      plan = stabilizeBackgroundTiles(plan, previousPlan);
      fs.mkdirSync(path.dirname(planFile), { recursive: true });
      writeBuildFileIfChanged(planFile, JSON.stringify({ signature, plan, sharedBindings }));
    }
    if (plan.backgroundBytes > 65536) throw new Error(`Scene ${scene.name || scene.id}: visible tiles need ${(plan.backgroundBytes / 1024).toFixed(1)} KiB BG VRAM even with ${plan.bpp}bpp tile streaming (limit 64 KiB). Reduce simultaneously visible detail/layers.`);
    for (let index = 0; index < layers.length; index++) {
      const { background, bmp, json, animation, owned } = sources[index], name = names[index], layer = layers[index];
      if (owned) {
        originals.push({ name, bmp: bmp.toString('base64'), json });
        // Persist recovery data before replacing any build input, including failed builds.
        writeBuildFileIfChanged(path.join(root, cacheName), JSON.stringify(originals));
        background.__slotPaletteBindings = sharedBindings;
      }
      else {
        const clone = { ...background, id: name, name, filename: name + '.bmp', __slotPaletteBindings: sharedBindings };
        resources.push({ resourceName: '', resourceType: 'gbasres', headerContent: Buffer.alloc(0), jsonContent: clone });
        layer.backgroundId = name;
      }
      // Overrides refer to the old indexed tiles. Their pixel flips were already materialized.
      if (layer.tileMapCellOverrides?.some((cell: any) => cell.tileIndex !== undefined)) throw new Error(`Scene ${scene.name || scene.id}: unresolved raw tile map override cannot be repacked automatically`);
      layer.__streamedGraphicsName = plan.streamed ? name : undefined;
      writePlaceholder(name);
      if (animation) {
        result.handledAnimations.add(animation.graphic);
        scene.tileAnimations = [...(scene.tileAnimations ?? []).filter((entry: any) => entry.layerId !== layer.layerId), ...animation.entries.map((entry: any, at: number) => ({ ...entry.animation, targetTileIndex: plan.layers[index].animations[at].target, frameTileIndices: plan.layers[index].animations[at].frames }))];
      }
    }
    if (plan.streamed) result.maxUploads = Math.max(result.maxUploads, 32 + plan.layers.reduce((sum, layer) => sum + layer.cacheTiles, 0));
    result.scenes.push({ scene, plan, names });
    console.log(`Scene ${scene.name || scene.id}: auto ${plan.bpp}bpp, ${plan.streamed ? 'streamed tiles' : 'resident tiles'}, BG VRAM ${(plan.backgroundBytes / 1024).toFixed(1)}/64 KiB`);
  }
  // Animation materialization leaves a scene-owned base image behind. It is
  // an input cache, not another resident background; don't send its full tile
  // table through Grit's 10-bit map-index conversion either.
  const active = new Set(resources.filter(file => file.jsonContent?._resourceType === 'scene')
    .flatMap(file => ((file.jsonContent as any).backgrounds ?? []).map((layer: any) => layer.backgroundId)));
  for (const background of backgrounds.values()) {
    const name = path.parse(String(background.filename ?? '')).name;
    if (!/^(derived|animated)_[a-zA-Z0-9_]+_layer_[0-3]$/.test(name) || active.has(background.id) || originals.some(entry => entry.name === name)) continue;
    const bmp = path.join(root, 'graphics', name + '.bmp'), json = path.join(root, 'graphics', name + '.json');
    if (!fs.existsSync(bmp) || !fs.existsSync(json)) continue;
    originals.push({ name, bmp: fs.readFileSync(bmp).toString('base64'), json: fs.readFileSync(json, 'utf8') });
    writeBuildFileIfChanged(path.join(root, cacheName), JSON.stringify(originals));
    writePlaceholder(name);
  }
  writeBuildFileIfChanged(path.join(root, cacheName), JSON.stringify(originals));
  writeBuildFileIfChanged(path.join(root, 'background-vram-plan.json'), JSON.stringify(result.scenes.map(({ scene, plan }) => ({ sceneId: scene.id, bpp: plan.bpp, streamed: plan.streamed, backgroundBytes: plan.backgroundBytes, residentBytes: plan.residentBytes, cacheTiles: plan.layers.map(layer => layer.cacheTiles), logicalTiles: plan.tiles.length })), null, 2));
  return result;
}

/** Emit bytes in independent assembly units; headers expose stable ROM symbols only. */
export function emitAutomaticBackgrounds(preparation: AutomaticBackgroundPreparation, directory: string): void {
  const root = path.dirname(directory), sources = path.join(root, 'src');
  fs.mkdirSync(sources, { recursive: true });
  const owned: string[] = [];
  const write = (relative: string, content: string) => {
    owned.push(relative);
    writeBuildFileIfChanged(path.join(root, relative), content);
  };
  const assembly = (symbol: string, values: number[], unit: 'word' | 'hword') =>
    `@ GBA_STUDIO_AUTOMATIC_BG\n.section .rodata\n.balign 4\n.global ${symbol}\n.hidden ${symbol}\n.type ${symbol}, %object\n${symbol}:\n` +
    Array.from({ length: Math.ceil(values.length / 16) }, (_, index) => `.${unit} ${array(values.slice(index * 16, index * 16 + 16))}\n`).join('') +
    `.size ${symbol}, .-${symbol}\n`;
  for (const { scene, plan, names } of preparation.scenes) {
    const common = `auto_bg_${String(scene.id).replace(/[^a-zA-Z0-9_]/g, '_')}`, bpp = `bn::bpp_mode::BPP_${plan.bpp}`;
    const tileWords = words(plan.tiles.flat());
    let items = `#include "${common}.h"\n`;
    write(`build/${common}.h`, `#pragma once\n#include "bn_regular_bg_item.h"\n#include "background_tile_stream.h"\nextern "C" { extern const bn::tile ${common}_tiles[]; extern const bn::color ${common}_palette[]; }\n`);
    write(`src/${common}_data.s`, assembly(`${common}_tiles`, tileWords, 'word') + assembly(`${common}_palette`, plan.palette, 'hword'));
    plan.layers.forEach((layer, index) => {
      const name = names[index];
      const nativeCells = Array(layer.cells.length).fill(0);
      layer.cells.forEach((cell, at) => { nativeCells[tileAnimationMapOffset(at, layer.width * 8, layer.height * 8)] = (cell & 0xffff) | (cell >>> 16); });
      const cells = plan.streamed ? Array(1024).fill(0) : nativeCells;
      const tileCount = plan.streamed ? plan.bpp === 8 ? 2 : 1 : tileWords.length / 8;
      write(`build/bn_regular_bg_items_${name}.h`, `// GBA_STUDIO_AUTOMATIC_BG\n// GBA_STUDIO_AUTOMATIC_BG_SOURCE ${common}_items.cpp\n#pragma once\n#include "bn_regular_bg_item.h"\n#include "background_tile_stream.h"\nnamespace bn::regular_bg_items { extern const regular_bg_item ${name}; }\n` +
        (plan.streamed ? `extern const BackgroundTileStream ${name}_stream;\n` : ''));
      write(`build/${name}_bn_gfx.s`, assembly(`${name}_cells`, cells, 'hword') +
        (plan.streamed ? assembly(`${name}_virtual_cells`, layer.cells, 'word') : ''));
      items += `#include "bn_regular_bg_items_${name}.h"\nextern "C" { extern const bn::regular_bg_map_cell ${name}_cells[]; }\n` +
        (plan.streamed ? `extern "C" { extern const uint32_t ${name}_virtual_cells[]; }\nconst BackgroundTileStream ${name}_stream = {${common}_tiles, ${name}_virtual_cells, ${plan.tiles.length}, ${layer.width}, ${layer.height}, ${layer.cacheTiles}, ${plan.bpp}};\n` : '') +
        `namespace bn::regular_bg_items { constexpr regular_bg_item ${name}(regular_bg_tiles_item(span<const tile>(${common}_tiles, ${tileCount}), ${bpp}, compression_type::NONE), bg_palette_item(span<const color>(${common}_palette, ${plan.palette.length}), ${bpp}, compression_type::NONE), regular_bg_map_item(${name}_cells[0], size(${plan.streamed ? 32 : layer.width}, ${plan.streamed ? 32 : layer.height}), compression_type::NONE, 1, ${!plan.streamed && (layer.width > 64 || layer.height > 64)})); }\n`;
    });
    write(`src/${common}_items.cpp`, items);
  }
  const marker = path.join(root, '.automatic-bg-outputs.json');
  let previous: string[] = [];
  try { previous = JSON.parse(fs.readFileSync(marker, 'utf8')); } catch { /* First emission. */ }
  for (const relative of previous) {
    if (owned.includes(relative)) continue;
    if (!/^(src\/(?:auto_bg_[a-zA-Z0-9_]+_data\.s|[a-zA-Z0-9_]+_items?\.cpp)|build\/(?:auto_bg_[a-zA-Z0-9_]+\.h|bn_regular_bg_items_[a-zA-Z0-9_]+\.h|[a-zA-Z0-9_]+_bn_gfx\.s))$/.test(relative)) throw new Error('Invalid automatic background ownership');
    // Raw Grit outputs may already have replaced a retired automatic item.
    if (relative.startsWith('build/') && !relative.includes('/auto_bg_')) {
      const filename = path.join(root, relative);
      if (!fs.existsSync(filename) || !fs.readFileSync(filename, 'utf8').includes('GBA_STUDIO_AUTOMATIC_BG')) continue;
      if (relative.endsWith('_bn_gfx.s')) {
        const stem = path.parse(relative).name;
        for (const extension of ['.o', '.d']) fs.rmSync(path.join(directory, stem + extension), { force: true });
        fs.rmSync(path.join(directory, `_bn_${stem.replace(/_bn_gfx$/, '')}_graphics_file_info.txt`), { force: true });
      }
    }
    fs.rmSync(path.join(root, relative), { force: true });
    if (relative.startsWith('src/')) for (const extension of ['.o', '.d'])
      fs.rmSync(path.join(directory, path.parse(relative).name + extension), { force: true });
  }
  writeBuildFileIfChanged(marker, JSON.stringify(owned));
}
