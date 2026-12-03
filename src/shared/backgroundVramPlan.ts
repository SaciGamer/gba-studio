/** Native RGB555 pixels; 0x8000 denotes transparent palette index zero. */
export const BG_TRANSPARENT = 0x8000;
export const BG_SLOT_ID_BASE = 0x9000;
export interface BackgroundTileInput {
  width: number; height: number; cells: string[];
  animations?: Array<{ targets: number[]; frames: string[] }>;
}
export interface BackgroundTilePlan {
  width: number; height: number; cells: number[];
  animations: Array<{ target: number; frames: number[] }>;
  cacheTiles: number;
}
export interface BackgroundVramPlan {
  bpp: 4 | 8; palette: number[]; tiles: number[][]; layers: BackgroundTilePlan[];
  streamed: boolean; backgroundBytes: number; residentBytes: number;
}
const block = (bytes: number) => Math.ceil(bytes / 2048) * 2048;
const pixels = (key: string) => Array.from(key, value => value.charCodeAt(0));

/** Give dynamic slot colors stable, collision-free native identities before bank packing. */
export function normalizeBackgroundSlotColors(inputs: BackgroundTileInput[]) {
  const occupied = new Set<number>(), identities = new Set<number>();
  for (const input of inputs) for (const key of [...input.cells, ...(input.animations ?? []).flatMap(animation => animation.frames)])
    for (const pixel of key) {
      const value = pixel.charCodeAt(0);
      if (value >= BG_SLOT_ID_BASE && value < BG_SLOT_ID_BASE + 256) identities.add(value);
      else occupied.add(value);
    }
  let candidate = 1;
  const remap = new Map<number, number>(), bindings: Array<{ marker: number; slot: number; color: number }> = [];
  for (const identity of [...identities].sort((a, b) => a - b)) {
    while (occupied.has(candidate)) candidate++;
    if (candidate >= 32768) throw new Error('No native colors available for slot identities');
    remap.set(identity, candidate); occupied.add(candidate);
    bindings.push({ marker: candidate++, slot: (identity - BG_SLOT_ID_BASE) >> 4, color: (identity - BG_SLOT_ID_BASE) & 15 });
  }
  const convert = (key: string) => Array.from(key, value => String.fromCharCode(remap.get(value.charCodeAt(0)) ?? value.charCodeAt(0))).join('');
  return { bindings, inputs: inputs.map(input => ({ ...input, cells: input.cells.map(convert), animations: input.animations?.map(animation => ({ ...animation, frames: animation.frames.map(convert) })) })) };
}

/** Weighted median cut in RGB555; palette slot identity colors are never quantized. */
export function reduceBackgroundColors(inputs: BackgroundTileInput[], lockedColors: readonly number[] = [], limit = 255): BackgroundTileInput[] {
  const locked = new Set(lockedColors), frequencies = new Map<number, number>();
  for (const input of inputs) for (const key of [...input.cells, ...(input.animations ?? []).flatMap(animation => animation.frames)])
    for (const pixel of key) {
      const color = pixel.charCodeAt(0);
      if (color !== BG_TRANSPARENT && !locked.has(color)) frequencies.set(color, (frequencies.get(color) ?? 0) + 1);
    }
  if (frequencies.size + locked.size <= limit) return inputs;
  const maximum = limit - locked.size;
  if (maximum < 1) throw new Error('Palette slot identities leave no colors for backgrounds');
  const channel = (color: number, axis: number) => color >> (axis * 5) & 31;
  const boxes = [[...frequencies.keys()]];
  while (boxes.length < maximum) {
    let choice = -1, axis = 0, best = -1;
    boxes.forEach((box, index) => {
      if (box.length < 2) return;
      for (let component = 0; component < 3; component++) {
        let low = 31, high = 0, weight = 0;
        for (const color of box) { const value = channel(color, component); low = Math.min(low, value); high = Math.max(high, value); weight += frequencies.get(color)!; }
        const score = (high - low) * weight;
        if (score > best) { best = score; choice = index; axis = component; }
      }
    });
    if (choice < 0) break;
    const box = boxes[choice].sort((a, b) => channel(a, axis) - channel(b, axis) || a - b);
    const total = box.reduce((sum, color) => sum + frequencies.get(color)!, 0);
    let weight = 0, split = 1;
    for (; split < box.length - 1; split++) { weight += frequencies.get(box[split - 1])!; if (weight >= total / 2) break; }
    boxes.splice(choice, 1, box.slice(0, split), box.slice(split));
  }
  const palette = boxes.map(box => {
    const weight = box.reduce((sum, color) => sum + frequencies.get(color)!, 0);
    let color = 0;
    for (let axis = 0; axis < 3; axis++) color |= Math.round(box.reduce((sum, value) => sum + channel(value, axis) * frequencies.get(value)!, 0) / weight) << axis * 5;
    // A quantized normal color must not acquire a dynamic slot identity.
    while (locked.has(color)) color = (color + 1) & 32767;
    return color;
  });
  const mapping = new Map<number, number>();
  for (const color of frequencies.keys()) {
    let closest = palette[0], distance = Infinity;
    for (const candidate of palette) {
      let current = 0;
      for (let axis = 0; axis < 3; axis++) current += (channel(color, axis) - channel(candidate, axis)) ** 2;
      if (current < distance) { distance = current; closest = candidate; }
    }
    mapping.set(color, closest);
  }
  const convert = (key: string) => Array.from(key, value => String.fromCharCode(mapping.get(value.charCodeAt(0)) ?? value.charCodeAt(0))).join('');
  return inputs.map(input => ({ ...input, cells: input.cells.map(convert), animations: input.animations?.map(animation => ({ ...animation, frames: animation.frames.map(convert) })) }));
}

/** Greedy, deterministic bank packing. Failure falls back to lossless 8bpp. */
function paletteBanks(groups: number[][]): number[][] | null {
  const banks: number[][] = [];
  const unique = [...new Map(groups.map(group => {
    const colors = [...new Set(group.filter(color => color !== BG_TRANSPARENT))].sort((a, b) => a - b);
    return [colors.join(','), colors] as const;
  })).values()].sort((a, b) => b.length - a.length || a.join(',').localeCompare(b.join(','), 'en'));
  for (const colors of unique) {
    if (colors.length > 15) return null;
    let chosen = -1, added = 16;
    banks.forEach((bank, index) => {
      const count = colors.filter(color => !bank.includes(color)).length;
      if (bank.length + count <= 15 && count < added) { chosen = index; added = count; }
    });
    if (chosen < 0) {
      if (banks.length === 16) return null;
      banks.push([...colors]);
    } else for (const color of colors) if (!banks[chosen].includes(color)) banks[chosen].push(color);
  }
  return banks.length ? banks : [[]];
}

/** Maximum unique tiles in any wrapping 32x24 camera window, including sub-tile scrolling. */
export function backgroundWindowTiles(cells: readonly number[], width: number, height: number): number {
  const counts = new Map<number, number>();
  const add = (x: number, y: number, delta: number) => {
    const tile = cells[(y % height) * width + (x % width)] & 0xffff;
    const count = (counts.get(tile) ?? 0) + delta;
    if (count) counts.set(tile, count); else counts.delete(tile);
  };
  let maximum = 0;
  for (let y = 0; y < height; y++) {
    counts.clear();
    for (let row = 0; row < 24; row++) for (let x = 0; x < 32; x++) add(x, y + row, 1);
    for (let x = 0; x < width; x++) {
      maximum = Math.max(maximum, counts.size + (counts.has(0) ? 0 : 1));
      for (let row = 0; row < 24; row++) { add(x, y + row, -1); add(x + 32, y + row, 1); }
    }
  }
  return maximum;
}

/** Same plan for the compiler and editor: format and fixed VRAM allocation never change in game. */
export function planBackgroundVram(inputs: BackgroundTileInput[], reservedBytes = 0, lockedColors: readonly number[] = []): BackgroundVramPlan {
  inputs = reduceBackgroundColors(inputs, lockedColors);
  const groups: number[][] = [];
  for (const input of inputs) {
    input.cells.forEach(key => groups.push(pixels(key)));
    for (const animation of input.animations ?? [])
      groups.push([...pixels(input.cells[animation.targets[0]]), ...animation.frames.flatMap(pixels)]);
  }
  const banks = paletteBanks(groups);
  const bpp = banks ? 4 : 8;
  const allColors = [...new Set(groups.flat().filter(color => color !== BG_TRANSPARENT))].sort((a, b) => a - b);
  if (!banks && allColors.length > 255) throw new Error('Background palette exceeds 255 visible RGB555 colors');
  const palette = banks ? banks.flatMap(bank => [0, ...bank, ...Array(15 - bank.length).fill(0)]) : [0, ...allColors];
  while (palette.length % 16) palette.push(0);
  const tiles: number[][] = [Array(bpp === 4 ? 32 : 64).fill(0)];
  const known = new Map<string, number>([[tiles[0].join(','), 0]]);
  const encode = (key: string, fixedBank?: number, privateTile = false): number => {
    const values = pixels(key);
    const bank = banks ? fixedBank ?? banks.findIndex(bank => values.every(color => color === BG_TRANSPARENT || bank.includes(color))) : 0;
    if (bank < 0) throw new Error('No compatible background palette bank');
    const indices = values.map(color => color === BG_TRANSPARENT ? 0 : banks ? banks[bank].indexOf(color) + 1 : allColors.indexOf(color) + 1);
    const bytes = bpp === 8 ? indices : Array.from({ length: 32 }, (_, index) => indices[index * 2] | indices[index * 2 + 1] << 4);
    const signature = bytes.join(',');
    let index = privateTile ? undefined : known.get(signature);
    if (index === undefined) {
      index = tiles.length; tiles.push(bytes);
      if (!privateTile) known.set(signature, index);
    }
    if (index > 65535) throw new Error('Background exceeds 65536 virtual tiles');
    return (index | bank << 28) >>> 0;
  };
  const layers = inputs.map(input => {
    const cells = input.cells.map(key => encode(key));
    const animations = (input.animations ?? []).map(animation => {
      const keys = [input.cells[animation.targets[0]], ...animation.frames];
      const bank = banks ? banks.findIndex(bank => keys.every(key => pixels(key).every(color => color === BG_TRANSPARENT || bank.includes(color)))) : 0;
      const target = encode(keys[0], bank, true);
      animation.targets.forEach(cell => { cells[cell] = target; });
      return { target: target & 0xffff, frames: animation.frames.map(key => encode(key, bank) & 0xffff) };
    });
    return { width: input.width, height: input.height, cells, animations, cacheTiles: 0 };
  });
  const mapBytes = layers.reduce((total, layer) => total + (layer.width > 64 || layer.height > 64 ? 2048 : layer.width * layer.height * 2), 0);
  const residentBytes = reservedBytes + mapBytes + block(tiles.length * bpp * 8);
  const streamed = residentBytes > 65536 || tiles.length > 1024;
  let backgroundBytes = residentBytes;
  if (streamed) {
    for (const layer of layers) layer.cacheTiles = block(backgroundWindowTiles(layer.cells, layer.width, layer.height) * bpp * 8) / (bpp * 8);
    backgroundBytes = reservedBytes + layers.reduce((total, layer) => total + 2048 + layer.cacheTiles * bpp * 8, 0);
  }
  return { bpp, palette, tiles, layers, streamed, backgroundBytes, residentBytes };
}
