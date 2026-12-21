import { BG_TRANSPARENT, reduceBackgroundColors } from '../backgroundVramPlan';
import type { ImagePaletteTreatment } from '../imagePaletteTreatment';

/** Shared by the editor preview and build. Index zero is reserved for transparency. */
export function treatedRgba(rgba: Uint8Array, width: number, height: number, treatment: ImagePaletteTreatment): Uint8Array {
  const pixels = new Uint16Array(width * height);
  const channel = (color: number, axis: number) => (color >> (axis * 5)) & 31;
  const group = (color: number) => (channel(color, 0) >> 1) | ((channel(color, 1) >> 1) << 4) | ((channel(color, 2) >> 1) << 8);
  const groups = new Map<number, { count: number; channels: number[] }>();
  for (let pixel = 0; pixel < pixels.length; pixel++) {
    const offset = pixel * 4;
    if (!rgba[offset + 3]) { pixels[pixel] = BG_TRANSPARENT; continue; }
    const color = Math.round(rgba[offset] * 31 / 255) | Math.round(rgba[offset + 1] * 31 / 255) << 5 | Math.round(rgba[offset + 2] * 31 / 255) << 10;
    pixels[pixel] = color;
    if (treatment.equalize) {
      const bucket = group(color);
      const sum = groups.get(bucket) ?? { count: 0, channels: [0, 0, 0] };
      sum.count++;
      for (let axis = 0; axis < 3; axis++) sum.channels[axis] += channel(color, axis);
      groups.set(bucket, sum);
    }
  }
  const representatives = new Map([...groups].map(([bucket, sum]) => [bucket,
    sum.channels.reduce((packed, total, axis) => packed | Math.round(total / sum.count) << (5 * axis), 0)]));
  const rows: string[] = [];
  for (let start = 0; start < pixels.length; start += 4096) {
    const chunk = pixels.subarray(start, start + 4096);
    if (treatment.equalize) for (let index = 0; index < chunk.length; index++) {
      if (chunk[index] !== BG_TRANSPARENT) chunk[index] = representatives.get(group(chunk[index]))!;
    }
    rows.push(String.fromCharCode(...chunk));
  }
  const reduced = reduceBackgroundColors([{ width, height, cells: rows }], [], (treatment.limit || 256) - 1)[0].cells;
  const output = new Uint8Array(rgba.length);
  let pixel = 0;
  for (const row of reduced) for (const value of row) {
    const color = value.charCodeAt(0);
    const offset = pixel++ * 4;
    if (color === BG_TRANSPARENT) continue;
    for (let axis = 0; axis < 3; axis++) output[offset + axis] = Math.round(channel(color, axis) * 255 / 31);
    output[offset + 3] = 255;
  }
  return output;
}
