import assert from 'node:assert/strict';
import { viewport, pixelAt, zoomAt } from '../dist/shared/pixelImage/viewport.js';

const size = { width: 713, height: 487 };
for (const tiled of [false, true]) for (const zoom of [0, .25, .75, 1, 2, 8, 24]) {
  for (const image of [{ width: 240, height: 160 }, { width: 2048, height: 2048 }, { width: 24960, height: 160 }]) {
    const view = viewport(size, image, { zoom, x: 23.75, y: -41.5 }, tiled);
    const { x, y } = view;
    assert.deepEqual(pixelAt(view, { x, y }), { x: 0, y: 0 });
    assert.deepEqual(pixelAt(view, { x: x - .0001, y: y - .0001 }), { x: -1, y: -1 });
    for (const at of [{ x: 3, y: 7 }, { x: image.width - 1, y: image.height - 1 }, { x: -1, y: 1024 }]) {
      const focus = { x: x + view.zoom * (at.x + .3), y: y + view.zoom * (at.y + .7) };
      assert.deepEqual(pixelAt(view, focus), at);
      for (const by of [1,-1]) {
        const next = viewport(size, image, zoomAt(view, size, focus, by), tiled);
        assert.deepEqual(pixelAt(next, focus), at);
      }
    }
  }
}
console.log('Image viewport passed: pointer focus, fit, fractional zoom, pan, tiled mode, edges and wide backgrounds.');
