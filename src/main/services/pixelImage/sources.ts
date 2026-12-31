import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { validate as isUuid } from 'uuid';
import { IMAGE_ASSET_FOLDERS, imageAssetFilename, imageAssetStem, imageAssetSymbol, type ImageAssetIdentity } from '../../../shared/imageAssetIdentity';
import { imageProblem } from '../../../shared/pixelImage/requirements';
import { normalizeImagePaletteTreatment } from '../../../shared/imagePaletteTreatment';
import { type ImageChange, type ImageRevision, type Storage } from '../../../shared/pixelImage/contracts';
import { compose, flatten, rasterInMode } from '../../../shared/pixelImage/compose';
import { documentFromRaster, type PixelDocument, type Raster } from '../../../shared/pixelImage/model';
import { toBytes } from '../../../shared/pixelImage/surface';
import { decodeDocument, encodeDocument, MAX_DOCUMENT_FILE, validateDocument } from './document';
import { assertNewImageName, imageRasterPath, imageSourcePath } from './paths';
import { decodeRaster, encodeBmp, encodePng, MAX_RASTER_FILE, type RasterEncoding } from './raster';

export const fingerprint = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export const imageKey = (asset: ImageAssetIdentity) => asset.folder + '/' + imageAssetFilename(asset);
export const storageOf = (asset: ImageAssetIdentity): Storage =>
  asset.sourceKind === 'gbaimage' ? 'gbaimage' : /\.bmp$/i.test(imageAssetFilename(asset)) ? 'bmp' : 'png';

export function readLimited(file: string, limit = MAX_RASTER_FILE): Buffer {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > limit) throw new Error('pixelImage.memoryLimit');
  return fs.readFileSync(file);
}

export function readSource(root: string, asset: ImageAssetIdentity) {
  return readLimited(imageSourcePath(root, asset), asset.sourceKind === 'gbaimage' ? MAX_DOCUMENT_FILE : MAX_RASTER_FILE);
}

export function sourceDocument(asset: ImageAssetIdentity, bytes: Buffer): PixelDocument {
  if (asset.sourceKind === 'gbaimage') return decodeDocument(bytes, asset.id);
  return documentFromRaster(decodeRaster(bytes).raster, asset.id, asset.folder, imageAssetStem(imageAssetFilename(asset)));
}

export function outputRaster(image: ImageRevision, rawPreview = false): Raster {
  if (rawPreview) return rasterInMode(image.document, compose(image.document));
  return flatten(image.document, { treatment: image.treatment });
}

export function previewBytes(image: ImageRevision, raw = false): Buffer {
  const raster = outputRaster(image, raw);
  return image.folder === 'cartridge' ? encodePng(raster) : encodeBmp(raster);
}

export interface PreparedImage {
  image: ImageRevision;
  asset: ImageAssetIdentity;
  before?: ImageAssetIdentity;
  /** Hash actually read while preparing this write, including authorized overwrites. */
  previousFingerprint?: string;
  /** The exact source that should be written to the project on Save. */
  bytes: Buffer;
}

/** Trust only user changes, never accept a destination path or alias list from IPC. */
export function normalizeImage(root: string, input: ImageRevision, id: string, before?: ImageAssetIdentity): ImageRevision {
  if (!isUuid(id) || !input || !isUuid(input.revision) || !IMAGE_ASSET_FOLDERS.includes(input.folder)
    || before && before.folder !== input.folder || !['gbaimage','bmp','png'].includes(input.storage))
    throw new Error('pixelImage.invalidId');
  const { folder, revision, storage } = input;
  const document = validateDocument(input.document, id);
  const filename = input.filename;
  imageRasterPath(root, folder, filename);
  const suffix = path.extname(filename).toLowerCase();
  if (storage === 'png' ? suffix !== '.png' : storage === 'bmp' ? suffix !== '.bmp' : !['.png','.bmp'].includes(suffix))
    throw new Error('pixelImage.invalidName');
  if (!before || imageAssetFilename(before) !== filename) {
    assertNewImageName(filename);
    // A layered source is addressed by UUID. Its logical name can change
    // without moving the document or replacing an unrelated raster.
    if (before && storage !== 'gbaimage' && before.sourceKind !== 'gbaimage' &&
        imageAssetStem(imageAssetFilename(before)) !== imageAssetStem(filename)) throw new Error('pixelImage.conflict');
  }
  const { layout } = input;
  if (layout && (![layout.x, layout.y].every(n => Number.isSafeInteger(n) && Math.abs(n) <= 0x7fffffff) ||
      (layout.scaled !== undefined && !isUuid(layout.scaled)))) throw new Error('pixelImage.invalidDimensions');
  return { revision, document, filename, folder, storage,
    ...(layout ? { layout: { x: layout.x, y: layout.y, scaled: layout.scaled } } : {}),
    ...(input.convert === true ? { convert: true } : {}),
    ...(input.treatment ? { treatment: normalizeImagePaletteTreatment(input.treatment) } : {}) };
}

export function validateDestination(root: string, assets: ImageAssetIdentity[], image: ImageRevision) {
  const { filename, folder, document } = image;
  const key = filename.toLowerCase(), symbol = imageAssetSymbol(filename);
  const before = assets.find(a => a.id === document.assetId);
  if (before && imageAssetFilename(before) === filename && before.sourceKind !== 'gbaimage') return;
  for (const asset of assets) {
    if (asset.id === document.assetId || asset.folder !== folder) continue;
    const name = imageAssetFilename(asset);
    if (name.toLowerCase() === key || imageAssetSymbol(name) === symbol ||
        asset.aliases?.some(alias => alias.toLowerCase() === key || alias.toLowerCase() === symbol))
      throw new Error('pixelImage.nameConflict');
  }
  const path = imageRasterPath(root, folder, filename);
  if (image.storage === 'png' && before?.originalFilename === filename && before.originalFingerprint) {
    if (!fs.existsSync(path) || fingerprint(readLimited(path)) !== before.originalFingerprint)
      throw new Error('pixelImage.conflict');
    return;
  }
  if (fs.existsSync(path)) throw new Error('pixelImage.nameConflict');
}

/** Flat files remain editable without a lossy pass through the GBA color approximation. */
function flatSource(image: ImageRevision, encoding?: RasterEncoding) {
  const applyProfile = image.convert === true || !encoding;
  const raster = flatten(image.document, {
    ...(applyProfile ? { treatment: image.treatment } : { preserveColor: true }),
  });
  const bytes = image.storage === 'png' ? encodePng(raster, encoding) : encodeBmp(raster, encoding);
  const decoded = decodeRaster(bytes).raster;
  if (decoded.width !== raster.width || decoded.height !== raster.height ||
      !Buffer.from(toBytes(decoded.pixels)).equals(toBytes(raster.pixels)) ||
      raster.palette.some((color, i) => raster.mode !== 'rgba' && color !== decoded.palette[i]))
    throw new Error('pixelImage.verifyFailed');
  return { raster: decoded, bytes };
}

export function verifyBase(root: string, before: ImageAssetIdentity | undefined, change: ImageChange) {
  if (!before) {
    if (change.expected !== null) throw new Error('pixelImage.conflict');
    return;
  }
  if (change.expected === null || typeof change.expected !== 'string') throw new Error('pixelImage.conflict');
  const file = imageSourcePath(root, before);
  if (!fs.existsSync(file)) throw new Error('pixelImage.conflict');
  const bytes = readSource(root, before);
  if (before.sourceKind === 'gbaimage') {
    try { decodeDocument(bytes, before.id); }
    catch (error) {
      if (!change.overwrite || error instanceof Error && error.message === 'pixelImage.unsupportedVersion') throw error;
    }
  }
  if (!change.overwrite && fingerprint(bytes) !== change.expected) throw new Error('pixelImage.conflict');
  return bytes;
}

export function prepareImage(root: string, assets: ImageAssetIdentity[], change: ImageChange): PreparedImage {
  const before = assets.find(a => a.id === change.id);
  const previous = verifyBase(root, before, change);
  if (!change.image) throw new Error('pixelImage.noImage');
  const input = normalizeImage(root, change.image, change.id, before);
  validateDestination(root, assets, input);
  const issue = imageProblem(input.folder, input.document);
  if (issue && (issue === 'invalidProfile' || !before)) throw new Error('pixelImage.' + issue);
  const oldName = before && imageAssetFilename(before);
  const { storage, filename, folder } = input;
  const aliases = new Set(before?.aliases);
  for (const name of [oldName, filename]) if (name) {
    aliases.add(name); aliases.add(imageAssetStem(name)); aliases.add(imageAssetSymbol(name));
  }
  let bytes: Buffer, image = input;
  if (storage === 'gbaimage') {
    if (previous && before?.sourceKind !== 'gbaimage' && oldName === filename && !/\.bmp$/i.test(filename))
      throw new Error('pixelImage.preserveOriginal');
    bytes = encodeDocument(input.document);
    decodeDocument(bytes, change.id);
  } else {
    const retained = storage === 'png' && before?.originalFilename === filename && before.originalFingerprint
      ? readLimited(imageRasterPath(root, folder, filename)) : undefined;
    const recovered = retained && decodeRaster(retained);
    const encoding = recovered?.encoding ?? (previous && before && storageOf(before) === storage && !input.convert
      ? decodeRaster(previous).encoding : undefined);
    const result = flatSource(input, encoding);
    const sameArtwork = recovered && recovered.raster.width === result.raster.width &&
      recovered.raster.height === result.raster.height && recovered.raster.mode === result.raster.mode &&
      recovered.raster.palette.length === result.raster.palette.length &&
      recovered.raster.palette.every((c, i) => c === result.raster.palette[i]) &&
      Buffer.from(toBytes(recovered.raster.pixels)).equals(toBytes(result.raster.pixels));
    bytes = sameArtwork ? retained! : result.bytes;
    image = { ...input, convert: false, treatment: encoding ? input.treatment : undefined,
      document: documentFromRaster(result.raster, change.id, folder, imageAssetStem(filename)) };
  }
  const inactive = before?.originalFilename ?? (oldName && !/\.bmp$/i.test(oldName) && oldName !== filename ? oldName : undefined);
  const asset: ImageAssetIdentity = {
    _resourceType: 'image-asset', id: change.id, folder, filename, sourceFilename: filename,
    aliases: [...aliases], fingerprint: fingerprint(bytes), sourceSize: bytes.length,
    ...(storage === 'gbaimage' ? { sourceKind: 'gbaimage' as const } : {}),
    ...(inactive && inactive !== filename ? { originalFilename: inactive,
      originalFingerprint: before?.originalFingerprint ?? (previous && fingerprint(previous)) } : {}),
    ...(image.treatment ? { paletteTreatment: image.treatment } : {}),
  };
  return { before, image, bytes, asset, previousFingerprint: previous && fingerprint(previous) };
}
