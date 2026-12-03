import type { BackgroundVramPlan } from '../../../shared/backgroundVramPlan';

/** Keep existing tile addresses when the native palette contract is unchanged.
 * Unused slots are reused before growing the pool. Fall back to compact packing
 * whenever retaining slots would exceed the resident VRAM budget.
 */
export function stabilizeBackgroundTiles(plan: BackgroundVramPlan, previous?: BackgroundVramPlan): BackgroundVramPlan {
  if (!previous || previous.bpp !== plan.bpp || previous.streamed !== plan.streamed
    || JSON.stringify(previous.palette) !== JSON.stringify(plan.palette)
    || !Array.isArray(previous.tiles) || !previous.tiles.length
    || previous.tiles.some(tile => !Array.isArray(tile) || tile.length !== plan.bpp * 8)) return plan;
  const count = Math.max(previous.tiles.length, plan.tiles.length);
  const block = (tiles: number) => Math.ceil(tiles * plan.bpp * 8 / 2048) * 2048;
  const residentBytes = plan.residentBytes - block(plan.tiles.length) + block(count);
  if (count > 65536 || !plan.streamed && (count > 1024 || residentBytes > 65536)) return plan;
  const slots = new Map<string, number[]>();
  previous.tiles.forEach((tile, index) => {
    const key = tile.join(',');
    const candidates = slots.get(key) ?? [];
    candidates.push(index);
    slots.set(key, candidates);
  });
  const remap = new Map<number, number>([[0, 0]]), used = new Set([0]);
  plan.tiles.forEach((tile, index) => {
    if (!index) return;
    const slot = slots.get(tile.join(','))?.find(candidate => !used.has(candidate));
    if (slot !== undefined) { remap.set(index, slot); used.add(slot); }
  });
  let free = 1;
  plan.tiles.forEach((_tile, index) => {
    if (remap.has(index)) return;
    while (used.has(free)) free++;
    remap.set(index, free); used.add(free++);
  });
  const tiles = Array.from({ length: count }, (_, index) => previous.tiles[index] ?? Array(plan.bpp * 8).fill(0));
  plan.tiles.forEach((tile, index) => { tiles[remap.get(index)!] = tile; });
  return { ...plan, tiles, residentBytes, backgroundBytes: plan.streamed ? plan.backgroundBytes : residentBytes,
    layers: plan.layers.map(layer => ({ ...layer,
      cells: layer.cells.map(cell => ((cell & 0xffff0000) | remap.get(cell & 0xffff)!) >>> 0),
      animations: layer.animations.map(animation => ({ target: remap.get(animation.target)!, frames: animation.frames.map(frame => remap.get(frame)!) })),
    })),
  };
}
