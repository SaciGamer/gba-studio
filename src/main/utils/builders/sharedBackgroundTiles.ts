import fs from 'node:fs';
import { writeBuildFileIfChanged } from './WriteBuildFile';
import path from 'node:path';
import type { ResourceFile } from '../types/BuildTypes';

const marker = '@ GBA_STUDIO_SHARED_BG_TILES\n';
const cacheName = '.shared-background-tiles.json';

interface FinalFileStamp { bytes: Buffer; atime: Date; mtime: Date }
interface FinalTileStamps {
  files: Map<string, FinalFileStamp>;
  objects: Map<string, fs.BigIntStats>;
}
// Only bridge a restore/prepare cycle. The disk cache still contains raw inputs
// so interrupted builds and retired sharing plans retain their existing behavior.
const finalStamps = new Map<string, FinalTileStamps>();

/** Restore the generated inputs before Butano and animation preparation run again. */
export function restoreSharedBackgroundTiles(directory: string): void {
  directory = path.resolve(directory);
  const key = path.resolve(directory);
  finalStamps.delete(key);
  const cache = path.join(directory, cacheName);
  if (!fs.existsSync(cache)) return;
  const entries: Array<{ name: string; source: string; header: string }> = JSON.parse(fs.readFileSync(cache, 'utf8'));
  const stamps: FinalTileStamps = { files: new Map(), objects: new Map() };
  finalStamps.set(key, stamps);
  for (const entry of entries) {
    if (!/^[a-zA-Z0-9_]+$/.test(entry.name)) throw new Error('Invalid shared background cache');
    const source = path.join(directory, `${entry.name}_bn_gfx.s`);
    if (fs.existsSync(source) && fs.readFileSync(source, 'utf8').startsWith(marker)) {
      const header = path.join(directory, `bn_regular_bg_items_${entry.name}.h`);
      for (const file of [source, header]) if (fs.existsSync(file)) {
        const stat = fs.statSync(file);
        stamps.files.set(file, { bytes: fs.readFileSync(file), atime: stat.atime, mtime: stat.mtime });
      }
      const object = path.join(directory, `${entry.name}_bn_gfx.o`);
      if (fs.existsSync(object)) stamps.objects.set(object, fs.statSync(object, { bigint: true }));
      writeBuildFileIfChanged(source, entry.source);
      writeBuildFileIfChanged(header, entry.header);
    }
  }
  fs.rmSync(cache);
}

function readArray(source: string, symbol: string) {
  const match = new RegExp(`(${symbol}:\\r?\\n)((?:(?:[\\t ]*\\.(?:word|hword)[^\\r\\n]*|[\\t ]*)\\r?\\n)+)`).exec(source);
  if (!match) throw new Error(`Missing generated background array: ${symbol}`);
  return { match, values: [...match[2].matchAll(/0x[0-9a-f]+|\b\d+\b/gi)].map(value => Number(value[0])) };
}

/** Share exact indexed tiles; animated destinations always retain private slots. */
export function mergeBackgroundTileWords(inputs: Array<{ words: number[]; targets: Set<number> }>) {
  const words: number[] = [], known = new Map<string, number>();
  const remaps = inputs.map(input => {
    if (input.words.length % 16) throw new Error('Invalid 8bpp tile data');
    const remap: number[] = [];
    for (let index = 0; index < input.words.length / 16; index++) {
      const tile = input.words.slice(index * 16, (index + 1) * 16);
      const key = tile.join(',');
      const shared = input.targets.has(index) ? undefined : known.get(key);
      const next = shared ?? words.length / 16;
      if (shared === undefined) {
        words.push(...tile);
        if (!input.targets.has(index)) known.set(key, next);
      }
      remap.push(next);
    }
    return remap;
  });
  return { words, remaps };
}

/** Scene-owned, uncompressed 8bpp layers with identical palettes can share VRAM. */
export function prepareSharedBackgroundTiles(resources: ResourceFile[], directory: string, excluded = new Set<string>()): void {
  directory = path.resolve(directory);
  const key = path.resolve(directory);
  const stamps = finalStamps.get(key);
  finalStamps.delete(key);
  const writeFinal = (file: string, content: string): boolean => {
    const previous = stamps?.files.get(file);
    const sameFinalBytes = previous?.bytes.equals(Buffer.from(content, 'utf8')) === true;
    const changed = writeBuildFileIfChanged(file, content);
    if (sameFinalBytes && previous) fs.utimesSync(file, previous.atime, previous.mtime);
    else if (changed) {
      // Windows writes have 100ns precision; Node's Date/utimes round trip
      // preserves integer milliseconds. Normalize the first final output too.
      const stat = fs.statSync(file);
      fs.utimesSync(file, stat.atime, stat.mtime);
    }
    return previous ? !sameFinalBytes : changed;
  };
  const cache: Array<{ name: string; source: string; header: string }> = [];
  for (const resource of resources) {
    const scene = resource.jsonContent as any;
    if (scene?._resourceType !== 'scene' || ['direct_bitmap'].includes(scene.renderMode)) continue;
    const sceneKey = String(scene.id).replace(/[^a-zA-Z0-9_]/g, '_');
    const layers = (scene.backgrounds ?? []).flatMap((layer: any) => {
      const name = layer.backgroundId;
      if (excluded.has(name)) return [];
      if (layer.__affine || layer.__affineGraphicsName || !new RegExp(`^(derived|animated)_${sceneKey}_layer_[0-3]$`).test(name)) return [];
      const file = path.join(directory, `bn_regular_bg_items_${name}.h`);
      if (!fs.existsSync(file)) return [];
      const header = fs.readFileSync(file, 'utf8');
      if (!/bpp_mode::BPP_8/.test(header) || /compression_type::(?!NONE)\w+/.test(header)) return [];
      const source = fs.readFileSync(path.join(directory, `${name}_bn_gfx.s`), 'utf8');
      const animations = (scene.tileAnimations ?? []).filter((animation: any) => animation.layerId === layer.layerId);
      return [{ name, header, source, layer, animations, words: readArray(source, `${name}_bn_gfxTiles`).values,
        targets: new Set<number>(animations.map((a: any) => a.targetTileIndex)), palette: readArray(source, `${name}_bn_gfxPal`).values.join(',') }];
    });
    // A single physical palette is required; do not merge independent slot palettes.
    if (layers.length < 2 || layers.some((layer: any) => layer.palette !== layers[0].palette)) continue;
    const merged = mergeBackgroundTileWords(layers);
    const count = merged.words.length / 16;
    const before = layers.reduce((total: number, layer: any) => total + Math.ceil(layer.words.length * 4 / 2048), 0);
    if (count > 1024 || Math.ceil(count * 64 / 2048) >= before) continue;
    const symbol = `shared_${sceneKey}_bg_tiles`;
    for (const [index, layer] of layers.entries()) {
      cache.push({ name: layer.name, source: layer.source, header: layer.header });
      const remap = merged.remaps[index];
      const map = readArray(layer.source, `${layer.name}_bn_gfxMap`);
      const cells = map.values.map(cell => {
        const tile = remap[cell & 1023];
        if (tile === undefined) throw new Error(`Invalid background map index: ${layer.name}`);
        return (cell & 0xfc00) | tile;
      });
      const rows: string[] = [];
      for (let offset = 0; offset < cells.length; offset += 8)
        rows.push('\t.hword ' + cells.slice(offset, offset + 8).map(value => `0x${value.toString(16).padStart(4, '0')}`).join(','));
      let source = marker + layer.source.replace(map.match[0], map.match[1] + rows.join('\n') + '\n\n');
      if (index === 0) {
        source += `\n.section .rodata\n.align 2\n.global ${symbol}\n.hidden ${symbol}\n${symbol}:\n`;
        for (let offset = 0; offset < merged.words.length; offset += 8)
          source += '\t.word ' + merged.words.slice(offset, offset + 8).map(value => `0x${value.toString(16).padStart(8, '0')}`).join(',') + '\n';
      }
      const header = layer.header.replace('namespace bn::regular_bg_items', `extern const bn::tile ${symbol}[${count * 2}];\n\nnamespace bn::regular_bg_items`)
        .replace(new RegExp(`span<const tile>\\(${layer.name}_bn_gfxTiles,\\s*\\d+\\)`), `span<const tile>(${symbol}, ${count * 2})`);
      const sourceChanged = writeFinal(path.join(directory, `${layer.name}_bn_gfx.s`), source);
      writeFinal(path.join(directory, `bn_regular_bg_items_${layer.name}.h`), header);
      // Asset preparation may have compiled these before this final remap.
      const object = path.join(directory, `${layer.name}_bn_gfx.o`);
      const previousObject = stamps?.objects.get(object);
      const currentObject = fs.existsSync(object) ? fs.statSync(object, { bigint: true }) : undefined;
      const objectRebuilt = currentObject && (!previousObject || currentObject.mtimeNs !== previousObject.mtimeNs
        || currentObject.ctimeNs !== previousObject.ctimeNs || currentObject.ino !== previousObject.ino || currentObject.size !== previousObject.size);
      if (sourceChanged || objectRebuilt) fs.rmSync(object, { force: true });
      for (const animation of layer.animations) {
        animation.targetTileIndex = remap[animation.targetTileIndex];
        animation.frameTileIndices = animation.frameTileIndices.map((tile: number) => remap[tile]);
      }
    }
    console.log(`Scene ${scene.name || scene.id}: shared BG tiles ${before * 2} -> ${Math.ceil(count * 64 / 2048) * 2} KiB (maps separate)`);
  }
  writeBuildFileIfChanged(path.join(directory, cacheName), JSON.stringify(cache));
}
