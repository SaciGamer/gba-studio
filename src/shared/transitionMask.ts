export const TRANSITION_WIDTH = 240;
export const TRANSITION_HEIGHT = 160;
export const TRANSITION_STEPS = 256;
export const TRANSITION_SPRITE_WIDTH = 64;
export const TRANSITION_SPRITE_HEIGHT = 32;
export const TRANSITION_SPRITE_COUNT = Math.ceil(TRANSITION_WIDTH / TRANSITION_SPRITE_WIDTH) * Math.ceil(TRANSITION_HEIGHT / TRANSITION_SPRITE_HEIGHT);

export interface TransitionMaskRef { filename: string; invert: boolean }

export function transitionMaskKey(filename: string, invert: boolean): string {
  return JSON.stringify([filename, invert]);
}

export type TransitionMask = { kind: 'window'; rows: Uint16Array; indices: Uint8Array; outside: boolean }
  | { kind: 'sprites'; pixels: Uint8Array };

/** Store only distinct steps. Each row packs its exclusive right edge and left edge. */
export function compileTransitionMask(pixels: Uint8Array | Uint8ClampedArray, invert = false): TransitionMask {
  if (pixels.length !== TRANSITION_WIDTH * TRANSITION_HEIGHT * 4) throw new Error('Expected a 240 × 160 transition mask');
  const regions = new Uint8Array(TRANSITION_WIDTH * TRANSITION_HEIGHT);
  for (let index = 0; index < regions.length; ++index) {
    const offset = index * 4;
    if (pixels[offset + 3] !== 255 || pixels[offset] !== pixels[offset + 1] || pixels[offset] !== pixels[offset + 2]) {
      throw new Error('Transition masks must use opaque grayscale pixels');
    }
    regions[index] = invert ? 255 - pixels[offset] : pixels[offset];
  }

  return compileWindow(regions, false) ?? compileWindow(regions, true) ?? { kind: 'sprites', pixels: regions };
}

function compileWindow(regions: Uint8Array, outside: boolean): Extract<TransitionMask, { kind: 'window' }> | undefined {
  const steps: number[] = [];
  const indices = new Uint8Array(TRANSITION_STEPS);
  const rows = new Uint16Array(TRANSITION_HEIGHT);
  for (let step = 0; step < TRANSITION_STEPS; ++step) {
    for (let y = 0; y < TRANSITION_HEIGHT; ++y) {
      let left = TRANSITION_WIDTH;
      let right = 0;
      const start = y * TRANSITION_WIDTH;
      for (let x = 0; x < TRANSITION_WIDTH; ++x) {
        if ((regions[start + x] > step) !== outside) continue;
        if (right && x !== right) return undefined;
        left = Math.min(left, x);
        right = x + 1;
      }
      rows[y] = right ? (left << 8) | right : 0;
    }
    const previous = steps.length - TRANSITION_HEIGHT;
    if (previous < 0 || rows.some((row, y) => row !== steps[previous + y])) steps.push(...rows);
    indices[step] = steps.length / TRANSITION_HEIGHT - 1;
  }
  return { kind: 'window', rows: Uint16Array.from(steps), indices, outside };
}
