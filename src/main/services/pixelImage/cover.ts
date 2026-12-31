import fs from 'node:fs';
import path from 'node:path';
import { findImageAsset, imageAssetFilename, validImageAssetName } from '../../../shared/imageAssetIdentity';
import { readImageAssetCatalog } from '../imageAssetCatalog';
import { imageRasterPath } from './paths';
import { imageProject } from './project';
import { ImageResolver } from './links';
import { decodeRaster, encodePng } from './raster';
import { outputRaster, readLimited } from './sources';

/** Used by launcher, project settings and both exporters. No cover enters the ROM. */
export function readCover(roots: string[], reference: string) {
  if (!reference || path.basename(reference) !== reference) return;
  for (const root of roots) {
    const project = imageProject(root);
    const assets = project?.catalog() ?? readImageAssetCatalog(root);
    const asset = findImageAsset(assets, 'cartridge', reference);
    const filename = asset ? imageAssetFilename(asset) : reference;
    if (!validImageAssetName('cartridge', filename)) continue;
    if (asset && (project?.virtual(asset) || asset.sourceKind === 'gbaimage')) {
      const bytes = project?.preview(asset, 'png')
        ?? encodePng(outputRaster(new ImageResolver(root, assets).read(asset.id).image));
      return { bytes, extension: '.png' };
    }
    const file = imageRasterPath(root, 'cartridge', filename);
    if (!fs.existsSync(file)) continue;
    const bytes = readLimited(file);
    const extension = path.extname(filename).toLowerCase();
    return extension === '.bmp'
      ? { bytes: encodePng(decodeRaster(bytes).raster), extension: '.png' }
      : { bytes, extension };
  }
}
