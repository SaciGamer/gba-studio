import { hexColor, parseColor } from '../../../shared/pixelImage/palette';

function invalid(): never { throw new Error('pixelImage.invalidPalette'); }

export function readPaletteFile(data: string): number[] {
  const lines = data.replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const gpl = lines[0] === 'GIMP Palette';
  const jasc = lines[0] === 'JASC-PAL';
  let count = 0;
  if (gpl) lines.shift();
  if (jasc) {
    if (lines[1] !== '0100' || !/^\d+$/.test(lines[2])) invalid();
    count = Number(lines[2]);
    lines.splice(0, 3);
  }
  const colors: number[] = [];
  for (const row of lines) {
    if (gpl && /^(?:Name:|Columns:|#)/.test(row)) continue;
    if (!gpl && !jasc && /^#?[0-9a-fA-F]{6}$/.test(row)) {
      colors.push(parseColor('#' + row.replace(/^#/, '')));
    } else {
      const rgb = /^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+.*)?$/.exec(row);
      if (!rgb) return invalid();
      const [r, g, b] = rgb.slice(1).map(Number);
      if (Math.max(r, g, b) > 255) invalid();
      colors.push(r << 16 | g << 8 | b);
    }
    if (colors.length > 256) invalid();
  }
  if (!colors.length || jasc && count !== colors.length) invalid();
  return colors;
}

export function writePaletteFile(colors: number[], name: string, extension: string): string {
  if (!Array.isArray(colors) || !colors.length || colors.length > 256
      || colors.some(c => !Number.isInteger(c) || c < 0 || c > 0xffffff)) invalid();
  if (extension === '.hex') return colors.map(color => hexColor(color).slice(1)).join('\n') + '\n';
  const rows = colors.map(c => [c >> 16, c >> 8 & 255, c & 255].join(' '));
  if (extension === '.pal') return ['JASC-PAL', '0100', String(colors.length), ...rows, ''].join('\r\n');
  if (extension !== '.gpl') invalid();
  return ['GIMP Palette', 'Name: ' + name.replace(/[\r\n]/g, ' '), 'Columns: 16', '#', ...rows, ''].join('\n');
}
