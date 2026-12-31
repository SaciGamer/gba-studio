import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const { AssetBuilder } = await import(pathToFileURL(path.join(root, 'dist', 'main', 'utils', 'builders', 'AssetBuilder.js')).href);
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-studio-regular-bg-'));
try {
  const magick = path.join(root, 'bin', 'image-magick', 'magick.exe');
  const assets = path.join(tempDir, 'assets');
  fs.mkdirSync(path.join(assets, 'backgrounds'), { recursive: true });
  const source = path.join(assets, 'backgrounds', 'source.bmp');
  const destination = path.join(tempDir, 'graphics', 'source.bmp');
  execFileSync(magick, ['-size', '300x260', 'xc:#223344', `BMP3:${source}`], { windowsHide: true });
  const original = fs.readFileSync(source);
  const builder = new AssetBuilder(path.join(root, 'dist'), tempDir, magick);
  // The public preparation path pads both already-indexed images and ImageMagick output.
  const background = { _resourceType: 'background', filename: 'source.bmp', imageWidth: 300, imageHeight: 260 };
  await builder.copyAssets(assets, [{ jsonContent: background }], { preserveStructure: false });
  assert.deepEqual([background.imageWidth, background.imageHeight], [512, 512]);
  const dimensions = execFileSync(magick, [destination, '-format', '%wx%h', 'info:'], { encoding: 'utf8', windowsHide: true });
  assert.equal(dimensions, '512x512', 'regular backgrounds must be padded to 256-pixel blocks');
  assert.deepEqual(fs.readFileSync(source), original, 'source asset must remain untouched');
  console.log('Regular background dimension contract passed.');
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
