import { loadPaletteTransparentImage } from './paletteTransparency';
const imageCache = new Map<string, Promise<HTMLImageElement | null>>();
const gbaImageCache = new Map<string, Promise<HTMLImageElement | null>>();

/** Keep GBA transparency consistent when a consumer needs an HTMLImageElement. */
export function loadCachedGbaImage(src: string): Promise<HTMLImageElement | null> {
  const cached = gbaImageCache.get(src);
  if (cached) return cached;
  const pending = loadPaletteTransparentImage(src).then(canvas => new Promise<HTMLImageElement | null>(resolve => {
    if (!canvas) return resolve(null);
    const image = new Image();
    image.dataset.gbaSource = src;
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = canvas.toDataURL('image/png');
  }));
  gbaImageCache.set(src, pending);
  return pending;
}

export function loadCachedImage(src: string): Promise<HTMLImageElement | null> {
  const cached = imageCache.get(src);
  if (cached) return cached;
  const pending = new Promise<HTMLImageElement | null>(resolve => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
  imageCache.set(src, pending);
  return pending;
}

export function clearImageCache() {
  imageCache.clear();
  gbaImageCache.clear();
}
