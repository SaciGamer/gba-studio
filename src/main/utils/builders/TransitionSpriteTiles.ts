import { TRANSITION_HEIGHT, TRANSITION_STEPS, TRANSITION_WIDTH, TRANSITION_SPRITE_WIDTH as BLOCK_WIDTH, TRANSITION_SPRITE_HEIGHT as BLOCK_HEIGHT } from '../../../shared/transitionMask';

const TILE_SIZE = 8;
const TILES_PER_BLOCK = BLOCK_WIDTH * BLOCK_HEIGHT / (TILE_SIZE * TILE_SIZE);
const BLOCK_COLUMNS = Math.ceil(TRANSITION_WIDTH / BLOCK_WIDTH);
const BLOCK_ROWS = TRANSITION_HEIGHT / BLOCK_HEIGHT;
const TILE_COUNT = BLOCK_COLUMNS * BLOCK_ROWS * TILES_PER_BLOCK;

/** Store ordinary 4bpp tiles so V-Blank only copies changed tiles into VRAM. */
export function compileTransitionSpriteTiles(pixels: Uint8Array) {
  const tiles: number[] = Array.from({ length: TILE_SIZE }, () => 0);
  const dictionary = new Map<string, number>([['0:0', 0]]);
  const maps: number[] = [];
  const indices = new Uint8Array(TRANSITION_STEPS);
  const map = new Uint16Array(TILE_COUNT);
  const pattern = new Uint32Array(TILE_SIZE);

  for (let level = 0; level < TRANSITION_STEPS; ++level) {
    let tile = 0;
    for (let blockY = 0; blockY < BLOCK_ROWS; ++blockY) {
      for (let blockX = 0; blockX < BLOCK_COLUMNS; ++blockX) {
        for (let ty = 0; ty < BLOCK_HEIGHT; ty += TILE_SIZE) {
          for (let tx = 0; tx < BLOCK_WIDTH; tx += TILE_SIZE) {
            const left = blockX * BLOCK_WIDTH + tx;
            const top = blockY * BLOCK_HEIGHT + ty;
            let low = 0, high = 0;
            for (let y = 0; y < TILE_SIZE; ++y) {
              let row = 0, bits = 0;
              for (let x = 0; x < TILE_SIZE && left + x < TRANSITION_WIDTH; ++x) {
                if (pixels[(top + y) * TRANSITION_WIDTH + left + x] > level) continue;
                row |= 1 << (4 * x);
                bits |= 1 << x;
              }
              pattern[y] = row;
              if (y < 4) low |= bits << (8 * y);
              else high |= bits << (8 * (y - 4));
            }
            const key = `${low}:${high}`;
            let id = dictionary.get(key);
            if (id === undefined) {
              id = dictionary.size;
              dictionary.set(key, id);
              tiles.push(...pattern);
            }
            map[tile++] = id;
          }
        }
      }
    }
    const previous = maps.length - TILE_COUNT;
    if (previous < 0 || map.some((id, index) => maps[previous + index] !== id)) maps.push(...map);
    indices[level] = maps.length / TILE_COUNT - 1;
  }
  return { tiles, maps, indices };
}
