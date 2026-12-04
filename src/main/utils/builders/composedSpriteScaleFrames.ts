export const COMPOSED_SCALE_BLOCK_SIZE = 32;

export interface ComposedSpriteFrame {
  pixels: Uint8Array;
  width: number;
  height: number;
  originX: number;
  originY: number;
}

export interface ComposedScaleFrame {
  percent: number;
  percentY: number;
  parts: { x: number; y: number; graphicsIndex: number }[];
}

export type ComposedScale = number | { scaleX: number; scaleY: number };

/** The position is the top-left pixel in screen coordinates relative to Canvas Origin. */
export function bakeComposedScaleFrames(frame: ComposedSpriteFrame, percentages: Iterable<ComposedScale>) {
  const { pixels, width, height, originX, originY } = frame;
  const size = COMPOSED_SCALE_BLOCK_SIZE;
  const graphics: Buffer[] = [];
  const graphicsIndexByPixels = new Map<string, number>();
  const frames: ComposedScaleFrame[] = [];
  const scales = new Map<string, { scaleX: number; scaleY: number }>();
  for (const value of percentages) {
    const scale = typeof value === 'number' ? { scaleX: value, scaleY: value } : value;
    if (![scale.scaleX, scale.scaleY].every(percent => Number.isInteger(percent) && percent >= 10 && percent <= 400))
      throw new Error(`Invalid composed sprite scale ${scale.scaleX}x${scale.scaleY}`);
    scales.set(`${scale.scaleX},${scale.scaleY}`, scale);
  }
  for (const { scaleX, scaleY } of scales.values()) {
    const edge = (coordinate: number, origin: number, percent: number) => Math.ceil(((coordinate - origin) * percent * 2 - 100) / 200);
    const sample = (coordinate: number, origin: number, percent: number) => origin + Math.floor((coordinate * 100 + 50) / percent);
    const left = edge(0, originX, scaleX);
    const top = edge(0, originY, scaleY);
    const right = edge(width, originX, scaleX);
    const bottom = edge(height, originY, scaleY);
    const parts: ComposedScaleFrame['parts'] = [];
    for (let y = top; y < bottom; y += size) {
      for (let x = left; x < right; x += size) {
        const block = Buffer.alloc(size * size);
        let visible = false;
        for (let row = 0; row < size && y + row < bottom; row++) {
          const sourceRow = sample(y + row, originY, scaleY) * width;
          for (let column = 0; column < size && x + column < right; column++) {
            const index = pixels[sourceRow + sample(x + column, originX, scaleX)];
            block[row * size + column] = index;
            visible ||= index !== 0;
          }
        }
        if (!visible) continue;
        const key = block.toString('latin1');
        let graphicsIndex = graphicsIndexByPixels.get(key);
        if (graphicsIndex === undefined) {
          graphicsIndex = graphics.length;
          graphicsIndexByPixels.set(key, graphicsIndex);
          graphics.push(block);
        }
        parts.push({ x, y, graphicsIndex });
      }
    }
    frames.push({ percent: scaleX, percentY: scaleY, parts });
  }
  return { frames, graphics };
}

/** Store each block in the GBA OBJ tile order, with the original color indices. */
export function packComposedScaleBlocks(graphics: readonly Buffer[], bpp: 4 | 8): Buffer {
  const size = COMPOSED_SCALE_BLOCK_SIZE;
  const bytesPerBlock = size * size * bpp / 8;
  const packed = Buffer.allocUnsafe(graphics.length * bytesPerBlock);
  let offset = 0;
  for (const block of graphics) {
    for (let tileY = 0; tileY < size; tileY += 8) {
      for (let tileX = 0; tileX < size; tileX += 8) {
        for (let y = 0; y < 8; y++) {
          const start = (tileY + y) * size + tileX;
          if (bpp === 8) {
            block.copy(packed, offset, start, start + 8);
            offset += 8;
          } else {
            for (let x = 0; x < 8; x += 2) {
              const low = block[start + x], high = block[start + x + 1];
              if ((low | high) > 15) throw new Error('Composed sprite block exceeds its 4 bpp palette');
              packed[offset++] = low | (high << 4);
            }
          }
        }
      }
    }
  }
  return packed;
}
