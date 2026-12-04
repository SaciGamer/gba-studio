import { normalizeNumericValue } from './numericValues';

export const spotlightGeometry = [
  { field: 'centerX', min: 0, max: 239, initial: 120 },
  { field: 'centerY', min: 0, max: 159, initial: 80 },
  { field: 'radiusX', min: 1, max: 240, initial: 56 },
  { field: 'radiusY', min: 1, max: 160, initial: 48 },
] as const;

const blockSize = 32;
const screenWidth = 240;
const screenHeight = 160;
const dither = [
  [0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5],
];

export function spotlightEdgeExpansion(softness: number, x: number, y: number): number {
  return Math.floor((softness * (31 - 2 * dither[y % 4][x % 4]) + 16) / 32);
}

function inEllipse(x: number, y: number, radiusX: number, radiusY: number): boolean {
  return x * x * radiusY * radiusY <= radiusX * radiusX * (radiusY * radiusY - y * y);
}

function hasEdgePixels(left: number, top: number, radiusX: number, radiusY: number, softness: number): boolean {
  const right = left + blockSize - 1;
  const bottom = top + blockSize - 1;
  const closestX = Math.max(left, Math.min(0, right));
  const closestY = Math.max(top, Math.min(0, bottom));
  if (!inEllipse(closestX, closestY, radiusX + softness, radiusY + softness) ||
      inEllipse(Math.max(Math.abs(left), Math.abs(right)), Math.max(Math.abs(top), Math.abs(bottom)), radiusX, radiusY)) return false;

  for (let y = 0; y < blockSize; ++y) {
    for (let x = 0; x < blockSize; ++x) {
      const expansion = spotlightEdgeExpansion(softness, x, y);
      if (!inEllipse(left + x, top + y, radiusX, radiusY) &&
          inEllipse(left + x, top + y, radiusX + expansion, radiusY + expansion)) return true;
    }
  }
  return false;
}

type SpotlightBudgetOptions = Partial<Record<typeof spotlightGeometry[number]['field'], unknown>> & {
  intensity?: unknown;
  edgeSoftness?: unknown;
  followActor?: boolean;
};

function literalInteger(raw: unknown, initial: number, min: number, max: number): number | undefined {
  const value = normalizeNumericValue(raw ?? initial);
  return value.kind === 'number' ? Math.max(min, Math.min(max, Math.trunc(value.value))) : undefined;
}

export function spotlightSpriteBudget(options: SpotlightBudgetOptions): { count: number; upperBound: boolean } {
  const intensity = literalInteger(options.intensity, 8, 0, 16);
  const softness = literalInteger(options.edgeSoftness, 0, 0, 32);
  if (intensity === 0 || softness === 0) return { count: 0, upperBound: false };

  const [centerX, centerY, radiusX, radiusY] = spotlightGeometry.map(({ field, initial, min, max }) =>
    literalInteger(options[field], initial, min, max));
  const moving = options.followActor === true;
  const x = moving ? 0 : centerX;
  const y = moving ? 0 : centerY;
  const maxColumns = Math.ceil((screenWidth + (moving ? blockSize - 1 : 0)) / blockSize);
  const maxRows = Math.ceil((screenHeight + (moving ? blockSize - 1 : 0)) / blockSize);
  if (x === undefined || y === undefined || radiusX === undefined || radiusY === undefined) {
    return { count: maxColumns * maxRows, upperBound: true };
  }

  const edge = softness ?? 32;
  const firstColumn = Math.floor((moving ? -radiusX - edge : Math.max(0, x - radiusX - edge)) / blockSize);
  const lastColumn = Math.floor((moving ? radiusX + edge : Math.min(screenWidth - 1, x + radiusX + edge)) / blockSize);
  const firstRow = Math.floor((moving ? -radiusY - edge : Math.max(0, y - radiusY - edge)) / blockSize);
  const lastRow = Math.floor((moving ? radiusY + edge : Math.min(screenHeight - 1, y + radiusY + edge)) / blockSize);
  const columns = lastColumn - firstColumn + 1;
  const rows = lastRow - firstRow + 1;
  const blocks = Array.from({ length: rows }, (_, row) => Array.from({ length: columns }, (_, column) =>
    Number(hasEdgePixels((firstColumn + column) * blockSize - x, (firstRow + row) * blockSize - y, radiusX, radiusY, edge))));

  // Actor-relative blocks move with the actor. Count the largest pool the screen can intersect.
  const visibleColumns = Math.min(columns, maxColumns);
  const visibleRows = Math.min(rows, maxRows);
  let count = 0;
  for (let row = 0; row <= rows - visibleRows; ++row) {
    for (let column = 0; column <= columns - visibleColumns; ++column) {
      let sprites = 0;
      for (let offset = 0; offset < visibleRows; ++offset) {
        sprites += blocks[row + offset].slice(column, column + visibleColumns).reduce((sum, block) => sum + block, 0);
      }
      count = Math.max(count, sprites);
    }
  }
  return { count, upperBound: count > 0 && (moving || intensity === undefined || softness === undefined) };
}
