import { compose, flatten, previewPixels } from '../../../../../../shared/pixelImage/compose';
import type { ImageRevision } from '../../../../../../shared/pixelImage/contracts';
import { toBytes } from '../../../../../../shared/pixelImage/surface';

export interface RenderRequest {
  image: ImageRevision;
  gba?: boolean;
  slot?: number[];
}

export function renderImage({ image, gba, slot }: RenderRequest) {
  const { document, treatment } = image;
  const edit = compose(document);
  const raster = flatten(document, { treatment }, edit);
  const flat = previewPixels(raster, false);
  const indices = raster.mode === 'rgba' ? undefined : toBytes(raster.pixels);
  let modified = 0, transparent = 0;
  for (let i = 0; i < flat.length; i += 4) {
    if (flat[i + 3] < 255) transparent++;
    if (edit.rgba[i + 3] !== flat[i + 3] || flat[i + 3] &&
        (edit.rgba[i] !== flat[i] || edit.rgba[i + 1] !== flat[i + 1] || edit.rgba[i + 2] !== flat[i + 2])) modified++;
  }
  return {
    edit: edit.rgba, flat, gba: gba ? previewPixels(raster, true, slot) : undefined,
    indices, mode: raster.mode, palette: raster.palette, width: edit.width, height: edit.height, modified, transparent,
    colors: indices ? new Set(indices).size : undefined,
  };
}

export type PixelFrame = ReturnType<typeof renderImage>;
