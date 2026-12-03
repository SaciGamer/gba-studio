import fs from 'node:fs';
import path from 'node:path';

/** Retire one explicitly owned graphic, including Butano's derived files. */
export function retireBuildGraphic(root: string, stem: string): void {
  if (!/^[a-zA-Z0-9_]+$/.test(stem)) throw new Error('Invalid owned graphic name');
  const build = path.join(root, 'build');
  const names = ['regular_bg', 'affine_bg', 'direct_bitmap', 'palette_bitmap', 'sprite', 'sprite_tiles', 'sprite_palette', 'bg_palette']
    .map(type => `bn_${type}_items_${stem}.h`);
  names.push(`_bn_${stem}_graphics_file_info.txt`);
  for (const extension of ['s', 'h', 'o', 'd']) names.push(`${stem}_bn_gfx.${extension}`);
  for (const name of names) fs.rmSync(path.join(build, name), { force: true });
}
