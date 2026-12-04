import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { AssetBuilder } from '../dist/main/utils/builders/AssetBuilder.js';
const root = path.resolve('.');
const base = path.join(os.tmpdir(), 'gba-studio-temp');
fs.mkdirSync(base, { recursive: true });
const temporary = fs.mkdtempSync(path.join(base, 'asset-alpha-'));
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]); let crc = 0xffffffff;
  for (const byte of body) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
  const header = Buffer.alloc(4), tail = Buffer.alloc(4);
  header.writeUInt32BE(data.length); tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([header, body, tail]);
}
function png(indexed) {
  const header = Buffer.alloc(13); header.writeUInt32BE(3); header.writeUInt32BE(1, 4); header[8] = 8; header[9] = indexed ? 3 : 6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header),
    ...(indexed ? [chunk('PLTE', Buffer.from([255,0,255, 255,0,0, 0,255,0])), chunk('tRNS', Buffer.from([255,128,0]))] : []),
    chunk('IDAT', deflateSync(Buffer.from(indexed ? [0,0,1,2] : [0,255,0,0,128, 0,255,0,255, 0,0,255,0]))), chunk('IEND', Buffer.alloc(0))]);
}
const bundle = await build({ entryPoints: [path.join(root, 'src/renderer/frontend/src/utils/paletteTransparency.ts')], bundle: true, write: false, format: 'iife', globalName: 'preview', platform: 'browser' });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage(); await page.setContent('<canvas></canvas>'); await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const builder = new AssetBuilder(path.join(root, 'dist'), temporary, path.join(root, 'bin/image-magick/magick.exe'));
  for (const indexed of [false, true]) {
    const bytes = png(indexed), filename = path.join(temporary, indexed ? 'indexed.png' : 'rgba.png'); fs.writeFileSync(filename, bytes);
    const expected = indexed ? [0,255,0] : [255,255,0];
    const alpha = await page.evaluate(async source => {
      const canvas = await window.preview.loadPaletteTransparentImage(source);
      const pixels = canvas.getContext('2d').getImageData(0,0,3,1).data;
      return [pixels[3], pixels[7], pixels[11]];
    }, `data:image/png;base64,${bytes.toString('base64')}`);
    assert.deepEqual(alpha, expected, 'preview preserves full transparency and removes partial alpha');
    const image = await builder.readGraphicRgba(filename, true);
    assert.deepEqual([image.rgba[3],image.rgba[7],image.rgba[11]], expected, 'build uses the same binary transparency');
    assert.deepEqual(fs.readFileSync(filename), bytes, 'original asset stays unchanged');
  }
  console.log('RGBA/indexed PNG partial alpha is opaque in preview and build; index zero and transparent pixels stay transparent.');
} finally { await browser.close(); assert.equal(path.dirname(temporary), base); fs.rmSync(temporary, {recursive:true,force:true}); }
