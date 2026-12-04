import fs from 'node:fs';
import { writeBuildFileIfChanged } from './WriteBuildFile';
import path from 'node:path';
import type { ResourceFile } from '../types/BuildTypes';
import { collectBackgroundManipulations } from '../../../shared/events/backgroundCompatibility';

/** 8bpp backgrounds share one physical palette, including across layer IDs. */
export function prepareSharedBackgroundPalettes(resources: ResourceFile[], graphics: string): void {
  const backgrounds = new Map(resources.filter(file => file.jsonContent?._resourceType === 'background')
    .map(file => [file.jsonContent!.id, file.jsonContent as any]));
  const scripts = new Map<string, any>();
  for (const file of resources) {
    if (file.jsonContent?._resourceType === 'scripts') {
      for (const script of (file.jsonContent as any).scripts ?? []) scripts.set(script.id, script);
    }
  }
  const independentlyRecolored = new Set<string>();
  const groups: Set<string>[] = [];
  for (const file of resources) {
    const scene = file.jsonContent as any;
    if (scene?._resourceType !== 'scene') continue;
    // Logo and Point Click scenes are rendered as direct-color bitmaps. Their
    // palette events are ignored by the runtime and must not trigger indexed
    // background palette preparation during the build.
    if (scene.renderMode === 'direct_bitmap' || scene.sceneType === 'Logo' || scene.sceneType === 'Point Click') continue;
    const names = new Set<string>();
    const events = collectBackgroundManipulations(scene, scripts);
    const paletteLayers = new Set(events
      .filter(event => event.command === 'EVENT_CHANGE_PALETTE_BACKGROUND')
      .map(event => Number(event.args?.layerId ?? 0)));
    const replacements = events.filter(event => event.command === 'EVENT_CHANGE_LAYER')
      .map(event => ({ layerId: event.args?.layerId, backgroundId: event.args?.backgroundId }));
    for (const layer of [...(scene.backgrounds ?? []), ...replacements]) {
      const background = backgrounds.get(layer.backgroundId);
      if (!background?.filename || layer.paletteId) continue;
      const filename = path.join(graphics, path.parse(background.filename).name + '.bmp');
      const descriptor = filename.replace(/\.bmp$/i, '.json');
      if (fs.existsSync(descriptor) && JSON.parse(fs.readFileSync(descriptor, 'utf8')).__automaticBackgroundPlaceholder) continue;
      if (fs.existsSync(filename)) {
        names.add(filename);
        if (paletteLayers.has(Number(layer.layerId))) independentlyRecolored.add(filename);
      }
    }
    if (names.size < 2) continue;
    // Assets reused in two scenes must have the same index meanings in both.
    for (let i = groups.length - 1; i >= 0; i--) if ([...groups[i]].some(name => names.has(name))) {
      for (const name of groups[i]) names.add(name);
      groups.splice(i, 1);
    }
    groups.push(names);
  }
  for (const group of groups) {
    const images = [...group].map(filename => ({ filename, data: fs.readFileSync(filename) }));
    // Painted layers use 8-bit BMPs, but an adjacent source layer may still
    // use packed 1-bit or 4-bit indices. All must share the final palette.
    if (images.some(({ data }) => data.toString('ascii', 0, 2) !== 'BM' || ![1, 4, 8].includes(data.readUInt16LE(28)) || data.readUInt32LE(30))) continue;
    const paletteSize = (data: Buffer) => data.readUInt32LE(46) || (1 << data.readUInt16LE(28));
    // Keep the source indices intact when every candidate fits in one bank.
    // Butano's regular BG converter then emits BPP4 for these images.
    const fitsOneBank = ({ filename, data }: typeof images[number]) => {
      const info = JSON.parse(fs.readFileSync(filename.replace(/\.bmp$/i, '.json'), 'utf8'));
      if (info.bpp_mode === 'bpp_8' || info.colors_count > 16) return false;
      const bits = data.readUInt16LE(28);
      if (bits <= 4) return true;
      const width = data.readInt32LE(18), height = Math.abs(data.readInt32LE(22));
      const stride = Math.ceil(width / 4) * 4, offset = data.readUInt32LE(10);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) if (data[offset + y * stride + x] >= 16) return false;
      }
      return true;
    };
    if (images.every(fitsOneBank)) continue;
    // Layer preparation is parallel/cached. Canonicalize each logical slot's
    // markers here, before layers share physical 8bpp color indices.
    const occupied = new Set<number>();
    const native = (r: number, g: number, b: number) => Math.round(r * 31 / 255) | Math.round(g * 31 / 255) << 5 | Math.round(b * 31 / 255) << 10;
    for (const { data } of images) {
      const paletteStart = 14 + data.readUInt32LE(14);
      for (let index = 0; index < paletteSize(data); ++index) {
        const at = paletteStart + index * 4; occupied.add(native(data[at + 2], data[at + 1], data[at]));
      }
    }
    const canonical = new Map<string, number>(); let nextMarker = 1;
    for (const { filename, data } of images) {
      const background = [...backgrounds.values()].find(value => value.filename && path.join(graphics, path.parse(value.filename).name + '.bmp') === filename);
      const replacements = new Map<number, number>();
      for (const binding of background?.__slotPaletteBindings ?? []) {
        // Only layers with a runtime override need private entries. All other
        // layers can share a logical slot/color pair and ordinary RGB colors.
        const scope = independentlyRecolored.has(filename) ? filename : '';
        const key = `${scope}:${binding.slot}:${binding.color}`;
        if (!canonical.has(key)) {
          while (occupied.has(nextMarker)) ++nextMarker;
          if (nextMarker > 32767) throw new Error('No shared palette identity colors available');
          canonical.set(key, nextMarker); occupied.add(nextMarker++);
        }
        const marker = canonical.get(key)!;
        replacements.set(binding.marker, marker); binding.marker = marker;
      }
      const paletteStart = 14 + data.readUInt32LE(14);
      for (let index = 1; index < paletteSize(data); ++index) {
        const at = paletteStart + index * 4;
        const marker = replacements.get(native(data[at + 2], data[at + 1], data[at]));
        if (marker === undefined) continue;
        data[at + 2] = Math.round((marker & 31) * 255 / 31);
        data[at + 1] = Math.round((marker >> 5 & 31) * 255 / 31);
        data[at] = Math.round((marker >> 10 & 31) * 255 / 31);
      }
    }
    const rgb = (color: number) => [color >> 10 & 31, color >> 5 & 31, color & 31];
    const frequencies = new Map<number, number>();
    const protectedColors = new Set<number>();
    for (const background of backgrounds.values()) {
      const filename = background.filename ? path.join(graphics, path.parse(background.filename).name + '.bmp') : '';
      if (!group.has(filename)) continue;
      for (const binding of background.__slotPaletteBindings ?? []) {
        const marker = binding.marker;
        protectedColors.add((marker & 31) << 10 | (marker >> 5 & 31) << 5 | (marker >> 10 & 31));
      }
    }
    const decoded = images.map(image => {
      const { data } = image;
      const width = data.readInt32LE(18), height = Math.abs(data.readInt32LE(22));
      const stride = Math.ceil(width / 4) * 4, start = data.readUInt32LE(10);
      const bits = data.readUInt16LE(28), sourceStride = Math.ceil(width * bits / 32) * 4;
      const pixelIndex = (x: number, y: number) => {
        const bit = x * bits;
        return (data[start + y * sourceStride + (bit >> 3)] >> (8 - bits - (bit & 7))) & ((1 << bits) - 1);
      };
      const paletteStart = 14 + data.readUInt32LE(14);
      const colors = Array.from({ length: paletteSize(data) }, (_, i) => {
        const at = paletteStart + i * 4;
        return Math.round(data[at + 2] * 31 / 255) << 10 | Math.round(data[at + 1] * 31 / 255) << 5 | Math.round(data[at] * 31 / 255);
      });
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const index = pixelIndex(x, y);
        if (index) frequencies.set(colors[index], (frequencies.get(colors[index]) ?? 0) + 1);
      }
      return { ...image, width, height, stride, pixelIndex, colors };
    });
    // Weighted median-cut in native GBA color space; preserve exact colors when possible.
    const reserved = [...protectedColors].filter(color => frequencies.has(color));
    const ordinary = [...frequencies.keys()].filter(color => !protectedColors.has(color));
    if (reserved.length > 255 || (reserved.length === 255 && ordinary.length)) throw new Error('Background palette exceeds 255 visible colors after preserving configured palette slots');
    let boxes = ordinary.length ? [ordinary] : [];
    while (boxes.length < 255 - reserved.length) {
      let choice = -1, axis = 0, best = -1;
      boxes.forEach((box, index) => {
        if (box.length < 2) return;
        for (let channel = 0; channel < 3; channel++) {
          const values = box.map(color => rgb(color)[channel]);
          const score = (Math.max(...values) - Math.min(...values)) * box.reduce((sum, color) => sum + frequencies.get(color)!, 0);
          if (score > best) { best = score; choice = index; axis = channel; }
        }
      });
      if (choice < 0) break;
      const box = boxes[choice].sort((a, b) => rgb(a)[axis] - rgb(b)[axis]);
      const total = box.reduce((sum, color) => sum + frequencies.get(color)!, 0);
      let weight = 0, split = 1;
      for (; split < box.length - 1; split++) { weight += frequencies.get(box[split - 1])!; if (weight >= total / 2) break; }
      split = Math.min(split, box.length - 1);
      boxes.splice(choice, 1, box.slice(0, split), box.slice(split));
    }
    const ordinaryPalette = boxes.filter(box => box.length).map(box => {
      const weight = box.reduce((sum, color) => sum + frequencies.get(color)!, 0);
      const mean = [0, 1, 2].map(channel => Math.round(box.reduce((sum, color) => sum + rgb(color)[channel] * frequencies.get(color)!, 0) / weight));
      let color = (mean[0] << 10) | (mean[1] << 5) | mean[2];
      while (protectedColors.has(color)) color = (color + 1) & 32767;
      return rgb(color);
    });
    const palette = [...reserved.map(rgb), ...ordinaryPalette];
    const mapping = new Map(reserved.map((color, index) => [color, index + 1]));
    for (const color of ordinary) {
      const channels = rgb(color);
      let nearest = 0, distance = Infinity;
      ordinaryPalette.forEach((entry, index) => {
        const current = entry.reduce((sum, value, channel) => sum + (value - channels[channel]) ** 2, 0);
        if (current < distance) { distance = current; nearest = reserved.length + index + 1; }
      });
      mapping.set(color, nearest);
    }
    let transparent = 0;
    const used = new Set(palette.map(c => c[0] << 10 | c[1] << 5 | c[2]));
    while (used.has(transparent)) transparent++;
    const entries = [rgb(transparent), ...palette];
    for (const image of decoded) {
      const offset = 54 + 1024, output = Buffer.alloc(offset + image.stride * image.height);
      image.data.copy(output, 0, 0, 54);
      output.writeUInt32LE(output.length, 2); output.writeUInt32LE(offset, 10); output.writeUInt32LE(256, 46);
      output.writeUInt32LE(40, 14); output.writeUInt16LE(8, 28);
      output.writeUInt32LE(image.stride * image.height, 34);
      entries.forEach((color, index) => {
        const at = 54 + index * 4;
        output[at] = Math.round(color[2] * 255 / 31); output[at + 1] = Math.round(color[1] * 255 / 31); output[at + 2] = Math.round(color[0] * 255 / 31);
      });
      for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
        const old = image.pixelIndex(x, y);
        output[offset + y * image.stride + x] = old ? mapping.get(image.colors[old])! : 0;
      }
      writeBuildFileIfChanged(image.filename, output);
      const descriptor = image.filename.replace(/\.bmp$/i, '.json');
      const info = JSON.parse(fs.readFileSync(descriptor, 'utf8'));
      writeBuildFileIfChanged(descriptor, JSON.stringify({ ...info, bpp_mode: 'bpp_8', colors_count: 256, palette_reduction: false }, null, 2));
    }
    if (frequencies.size > 255) console.warn(`Background layers share ${frequencies.size} GBA colors; reduced together to ${palette.length} visible colors.`);
  }
}
