import { getMenuLayout } from './menuLayout';
import { resolveTextTemplate } from './textTemplate';

type TextVariables = Parameters<typeof resolveTextTemplate>[1];

const advance = (character: string) => character === '\t' ? 4 : 1;
const visibleGlyph = (character: string) => character !== ' ' && character !== '\t';

function packedSprites(line: string): number {
  let sprites = 0;
  let occupied = 4;
  for (const character of line) {
    if (character === '\t') occupied = 4;
    else if (visibleGlyph(character)) {
      if (occupied === 4) { ++sprites; occupied = 0; }
      ++occupied;
    } else if (occupied < 4) ++occupied;
  }
  return sprites;
}

function budgetText(value: string, maxBytes = 255): string {
  const encoder = new TextEncoder();
  let bytes = 0;
  let text = '';
  for (const character of value) {
    bytes += encoder.encode(character).length;
    if (bytes > maxBytes) break;
    if (character >= ' ' || character === '\n' || character === '\t') text += character;
  }
  return text;
}

/** Estimated OAM demand at full reveal, using initial values for text variables. */
export function dialogueSpriteCount(args: Record<string, any>, variables: TextVariables = []): number {
  const source = String(args.text ?? args.dialogue ?? '');
  if (!source) return 0;
  const paged = args.confirmEveryThreeLines === true;
  const text = budgetText(resolveTextTemplate(source, variables), paged ? LONG_DIALOGUE_MAX_BYTES : 255);
  const size = Number(args.avatarSize) === 32 ? 32 : 16;
  const portrait = args.portraitEnabled === true && Boolean(args.avatarImage);
  const placement = args.avatarPlacement ?? 'inside';
  const centered = placement === 'frame-top' && args.avatarAnchor === 'center';
  const bottom = args.avatarAnchor === 'bottom-left' || args.avatarAnchor === 'bottom-right';
  const portraitTop = placement === 'inside' ? (bottom ? 56 - size : 8) : 4 - size / 2;
  const portraitVisible = portrait && (placement !== 'above' || args.verticalAlign !== 'top');
  const rowWidth = (row: number) => {
    if (paged) row %= 3;
    const top = 8 + row * 16;
    const overlaps = portrait && row < 3 && (placement === 'inside' || placement === 'frame-top') && portraitTop < top + 16 && portraitTop + size > top;
    const width = 224 - (paged ? 16 : 0);
    return overlaps ? (width - size - (centered ? 8 : 4)) / 8 : width / 8;
  };
  const lineCosts: number[] = [];
  let line = '';
  let width = 0;
  const finishLine = (value: string) => {
    const glyphs = args.rtl === true ? Array.from(value).reverse().join('') : value;
    const split = centered && rowWidth(lineCosts.length) < 28 ? Math.floor(rowWidth(lineCosts.length) / 2) : 0;
    lineCosts.push(split ? packedSprites(glyphs.slice(0, split)) + packedSprites(glyphs.slice(split)) : packedSprites(glyphs));
  };
  for (const character of text) {
    if (character === '\n') { finishLine(line); line = ''; width = 0; continue; }
    const glyphWidth = advance(character);
    if (width + glyphWidth > rowWidth(lineCosts.length)) {
      const space = line.lastIndexOf(' ');
      finishLine(space < 0 ? line : line.slice(0, space));
      line = space < 0 ? '' : line.slice(space + 1);
      width = Array.from(line).reduce((sum, glyph) => sum + advance(glyph), 0);
    }
    line += character;
    width += glyphWidth;
  }
  finishLine(line);
  let peak = 0;
  for (let i = 0; i < lineCosts.length; ++i) peak = Math.max(peak, lineCosts[i] + (lineCosts[i - 1] ?? 0) + (lineCosts[i - 2] ?? 0));
  return peak + Number(portraitVisible) + (args.showFrame === false ? 0 : 4) + Number(paged && lineCosts.length > 3);
}

export function menuSpriteCount(args: Record<string, any>, variables: TextVariables = [], supportsColumns = true): number {
  const prompt = budgetText(resolveTextTemplate(String(args.prompt ?? ''), variables));
  const layout = getMenuLayout({ ...args, prompt }, supportsColumns);
  if (!layout.options.length) return 0;
  const countGlyphs = (text: string) => Array.from(text).filter(visibleGlyph).length;
  const promptSprites = layout.promptLines.slice(0, layout.promptRows).reduce((sum, line) => sum + countGlyphs(line), 0);
  const optionCosts = layout.options.map(option => countGlyphs(Array.from(option).slice(0, layout.optionCharacters).join('')));
  let peak = 0;
  for (let start = 0; start < optionCosts.length; start += layout.capacity) {
    peak = Math.max(peak, optionCosts.slice(start, start + layout.capacity).reduce((sum, cost) => sum + cost, 0));
  }
  const frame = args.showFrame === false || layout.position === 'full-screen' ? 0
    : layout.position === 'dialogue' ? 4 : Math.ceil(layout.areaWidth / 64) * 3;
  return peak + promptSprites + frame + Number(layout.position === 'dialogue' && Boolean(args.avatarImage)) + 1;
}
export const LONG_DIALOGUE_MAX_BYTES = 2047;
