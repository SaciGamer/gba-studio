import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';

const bundle = async (file, name) => (await build({
  entryPoints: ['src/renderer/frontend/src/' + file + '.ts'],
  bundle: true, write: false, platform: 'browser', format: 'iife', globalName: name, define: { 'import.meta.url': '"https://example.invalid/"' },
})).outputFiles[0].text;

const draws = [], frames = [], bitmaps = [];
const makeBitmap = source => {
  const bitmap = { source, closed: false, close() { this.closed = true; } };
  bitmaps.push(bitmap);
  return bitmap;
};
const channel = { postMessage(frame, transfer) {
  assert.equal(transfer[0], frame.bitmap);
  frames.push(frame);
} };
class Canvas {
  getContext() {
    const noop = () => {};
    return { save: noop, restore: noop, beginPath: noop, clip: noop, rect: noop, drawImage: (...args) => draws.push(args) };
  }
  transferToImageBitmap() { return makeBitmap('frame'); }
}
vm.runInNewContext(await bundle('components/events/glyphPreview.worker', 'workerEntry'), { self: channel, OffscreenCanvas: Canvas });
const requests = [];
let worker;
class TestWorker {
  constructor() { worker = this; }
  postMessage(data, transfer) {
    if (data.type === 'font') assert.equal(transfer[0], data.bitmap);
    else requests.push(data);
    channel.onmessage({ data });
  }
}
const context = { Worker: TestWorker, URL, Image: class { set src(url) { this.source = url; this.onload(); } },
  createImageBitmap: async image => makeBitmap(image.source) };
vm.runInNewContext(await bundle('components/events/glyphPreviewRenderer', 'preview'), context);
vm.runInNewContext(await bundle('utils/fontMetrics', 'metrics'), context);
const { PREVIEW_FONTS, fontGlyphIndex, fontCharacterWidth } = context.metrics;
const painted = [];
const canvas = { width: 200, height: 16, isConnected: true,
  getContext: () => ({ clearRect() {}, drawImage(bitmap) { painted.push(bitmap); } }) };
const text = 'ilMW Áç';
const render = (font, source) => context.preview.renderGlyphPreview(canvas, 'test', font, source, 200, 16, [{ text, x: 0, y: 0, width: 200, align: 'left' }]);
assert.equal(Object.keys(PREVIEW_FONTS).length, 5);
for (const [font, metrics] of Object.entries(PREVIEW_FONTS)) {
  draws.length = 0;
  await render(font, 'common-' + font);
  let x = 0;
  for (const character of text) {
    const advance = fontCharacterWidth(font, character);
    if (character !== ' ') {
      const draw = draws.shift();
      assert.equal(draw[2], fontGlyphIndex(character) * metrics.glyphHeight);
      assert.equal(draw[5], x);
      assert.equal(draw[7], advance);
    }
    x += advance;
  }
  assert.equal(draws.length, 0);
}
const lastFont = requests.at(-1).key;
await render(lastFont, 'custom');
assert.ok(bitmaps.find(bitmap => bitmap.source === 'common-' + lastFont).closed);
for (const data of frames.reverse()) worker.onmessage({ data });
assert.equal(painted.length, 1);
assert.ok(frames.every(frame => frame.bitmap.closed));
await Promise.all([render(lastFont, 'stale'), render(lastFont, 'new')]);
assert.ok(bitmaps.find(bitmap => bitmap.source === 'stale').closed);
