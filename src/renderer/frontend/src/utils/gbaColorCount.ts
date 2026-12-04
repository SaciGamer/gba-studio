/** Count RGB555 colors, ignoring transparent pixels. */
export function addGbaColors(pixels: Uint8ClampedArray, colors: Set<number>): void {
  for (let offset = 0; offset < pixels.length; offset += 4) {
    if (!pixels[offset + 3]) continue;
    const r = Math.round(pixels[offset] * 31 / 255);
    const g = Math.round(pixels[offset + 1] * 31 / 255);
    const b = Math.round(pixels[offset + 2] * 31 / 255);
    colors.add(r | g << 5 | b << 10);
  }
}
