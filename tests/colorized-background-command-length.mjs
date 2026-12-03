import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AssetBuilder } from '../dist/main/utils/builders/AssetBuilder.js';
import { encodeSpriteBmp } from '../dist/main/utils/builders/spriteCanvasPixels.js';
const root = path.resolve('.'), base = path.join(os.tmpdir(), 'gba-studio-temp');
fs.mkdirSync(base, { recursive: true });
const temporary = fs.mkdtempSync(path.join(base, 'colorize-command-length-'));
try {
  const builder = new AssetBuilder(path.join(root, 'dist'), temporary, path.join(root, 'bin/image-magick/magick.exe'));
  const source = path.join(temporary, 'source.bmp'), destination = path.join(temporary, 'colored.bmp');
  const rgba = new Uint8Array(256 * 256 * 4);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) if (x % 8 < 4) rgba.set([255,0,0,255], (y * 256 + x) * 4);
  const original = encodeSpriteBmp(rgba, 256, 256); fs.writeFileSync(source, original);
  const blue = path.join(temporary, 'blue.png'), green = path.join(temporary, 'green.png');
  await builder.createPaletteImage(blue, Array(16).fill('#0000ff'));
  await builder.createPaletteImage(green, Array(16).fill('#00ff00'));
  const palettes = Array.from({length:32}, (_,y) => Array.from({length:32}, (_,x) => (x+y)%2 ? 'green' : 'blue'));
  palettes[31][31] = '__original__';
  await builder.composeColorizedBackground(source, destination, palettes, 8, new Map([['blue',blue],['green',green]]));
  const image = await builder.readGraphicRgba(destination, true);
  const pixel = (x,y) => [...image.rgba.slice((y*256+x)*4, (y*256+x)*4+4)];
  for (let row=0; row<32; row++) for(let col=0; col<32; col++) {
    assert.deepEqual(pixel(col*8,row*8),row===31&&col===31 ? [255,0,0,255] : (col+row)%2 ? [0,255,0,255] : [0,0,255,255]);
    assert.equal(pixel(col*8+4,row*8)[3],0,'transparency survives every batch');
  }
  assert.deepEqual(fs.readFileSync(source),original);
  assert.ok(!fs.readdirSync(temporary).some(name=>name.includes('.colorize-')),'batch intermediates are cleaned');
  console.log('Colorize: 1023 cells compile in bounded batches with correct palettes, transparency and original pixels.');
} finally { assert.equal(path.dirname(temporary),base); fs.rmSync(temporary,{recursive:true,force:true}); }
