import fs from 'node:fs';
import path from 'node:path';
import { validate as isUuid } from 'uuid';
import { IMAGE_ASSET_FOLDERS, type ImageAssetIdentity } from '../../../shared/imageAssetIdentity';
import { compose } from '../../../shared/pixelImage/compose';
import type { ImageChange, ImageSessionInfo, PersonalTemplate, RecoveryEntry } from '../../../shared/pixelImage/contracts';
import { copyDocument, mapLayers, type PixelDocument } from '../../../shared/pixelImage/model';
import { fromBytes } from '../../../shared/pixelImage/surface';
import { atomicProjectWrite } from '../atomicProjectFile';
import { decodeDocument, encodeDocument, MAX_DOCUMENT_FILE, validateDocument } from './document';
import { encodePng } from './raster';
import { fingerprint, normalizeImage, readLimited, readSource } from './sources';
import { rootKey } from './transaction';

function thumbnail(document: PixelDocument) {
  const scale = Math.min(1, 112 / Math.max(document.width, document.height));
  const width = Math.max(1, Math.round(document.width * scale));
  const height = Math.max(1, Math.round(document.height * scale));
  const bytes = new Uint8Array(width * height * 4);
  // Sample only the required rows, including for very wide HD backgrounds.
  for (let y = 0; y < height; y++) {
    const row = compose(document, { x: 0, y: Math.floor(y / scale), width: document.width, height: 1 });
    for (let x = 0; x < width; x++) {
      const i = Math.floor(x / scale) * 4;
      bytes.set(row.rgba.subarray(i, i + 4), (y * width + x) * 4);
    }
  }
  const bytesPng = encodePng({ width, height, pixels: fromBytes(width, height, 4, bytes), palette: [], mode: 'rgba' });
  return 'data:image/png;base64,' + bytesPng.toString('base64');
}

function list<T>(dir: string, parse: (id: string) => T): T[] {
  const results: T[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const id = entry.name.slice(0, -5);
    if (!isUuid(id)) continue;
    try { results.push(parse(id)); }
    catch (error) { console.warn('Image editor: local data could not be read', id, error); }
  }
  return results;
}

function recordPath(dir: string, id: string) {
  if (!isUuid(id)) throw new Error('pixelImage.invalidId');
  return path.join(dir, id + '.json');
}

// Serialize pixels only once. Small metadata can be inspected independently of the image.
function pack(metadata: unknown, doc: PixelDocument) {
  return '{"metadata":' + JSON.stringify(metadata) + ',"document":' + encodeDocument(doc).toString('utf8') + '}';
}

function unpack(file: string, id?: string) {
  const record = JSON.parse(readLimited(file, MAX_DOCUMENT_FILE + 65536).toString('utf8'));
  return { metadata: record.metadata, document: decodeDocument(Buffer.from(JSON.stringify(record.document)), id) };
}

/** This storage is intentionally outside the project, the sandbox and the build cache. */
export class ImageLibrary {
  readonly recovery: string;
  readonly templates: string;
  readonly backups: string;

  constructor(readonly state: string, readonly root: string) {
    this.recovery = path.join(state, 'drafts', rootKey(root));
    this.templates = path.join(state, 'templates');
    this.backups = path.join(state, 'backups', rootKey(root));
  }

  saveDraft({ id, image, expected }: ImageChange) {
    if (!image) return;
    const { document, ...metadata } = normalizeImage(this.root, image, id);
    atomicProjectWrite(recordPath(this.recovery, id), pack({ ...metadata, expected, timestamp: Date.now() }, document));
  }

  recover(id: string): ImageChange & { timestamp: number } {
    const { document, metadata } = unpack(recordPath(this.recovery, id), id);
    const { timestamp, expected, ...info } = metadata;
    const image = normalizeImage(this.root, { ...info, document }, id);
    return { id, expected, image, timestamp };
  }

  discard(id: string, revision?: string) {
    const file = recordPath(this.recovery, id);
    if (revision && fs.existsSync(file) && this.recover(id).image?.revision !== revision) return;
    fs.rmSync(file, { force: true });
  }

  recoveries(assets: ImageAssetIdentity[]): RecoveryEntry[] {
    return list(this.recovery, id => {
      const { timestamp, expected, image } = this.recover(id);
      const asset = assets.find(a => a.id === id);
      let conflict = expected !== null;
      try { if (asset) conflict = fingerprint(readSource(this.root, asset)) !== expected; }
      catch { conflict = true; }
      return { id, timestamp, conflict, name: image!.filename, revision: image!.revision,
        folder: image!.folder, preview: thumbnail(image!.document) };
    });
  }

  savePrevious(id: string, bytes: Buffer) {
    // Invalid or future documents must never replace a valid recovery copy.
    decodeDocument(bytes, id);
    atomicProjectWrite(recordPath(this.backups, id), bytes);
  }

  previous(id: string) {
    return decodeDocument(readLimited(recordPath(this.backups, id), MAX_DOCUMENT_FILE), id);
  }

  saveTemplate(input: PersonalTemplate) {
    const { name, folder, id, storage } = input;
    if (typeof name !== 'string' || !name.trim() || name.length > 120 || !IMAGE_ASSET_FOLDERS.includes(folder)
      || !['gbaimage','bmp'].includes(storage)) throw new Error('pixelImage.invalidName');
    const doc = copyDocument(validateDocument(input.document));
    // A personal template must be portable between projects. Keep the last
    // rendering of a project font, without the ID of the original font asset.
    const layers = mapLayers(doc.layers, layer => {
      if (layer.kind === 'group') return layer;
      const { link, text, ...base } = layer;
      return text?.font.kind === 'system' ? { ...base, text } : base;
    });
    const source = pack({ name: name.trim(), folder, storage }, { ...doc, paletteLinks: [], layers });
    atomicProjectWrite(recordPath(this.templates, id), source);
  }

  loadTemplate(id: string): PersonalTemplate {
    const { metadata, document } = unpack(recordPath(this.templates, id));
    return { id, folder: metadata.folder, storage: metadata.storage, name: metadata.name, document: copyDocument(document) };
  }

  listTemplates(): ImageSessionInfo['templates'] {
    return list(this.templates, id => {
      const { document, ...info } = this.loadTemplate(id);
      return { ...info, width: document.width, height: document.height, mode: document.mode, preview: thumbnail(document) };
    });
  }

  deleteTemplate(id: string) {
    fs.rmSync(recordPath(this.templates, id), { force: true });
  }
}
