import type { ImageAssetFolder, ImageAssetIdentity } from '../imageAssetIdentity';
import type { ImagePaletteTreatment } from '../imagePaletteTreatment';
import type { PixelDocument, Raster } from './model';

export type Storage = 'gbaimage' | 'bmp' | 'png';

/** Only the main process resolves paths. These names are relative to the category. */
export interface ImageRevision {
  revision: string;
  folder: ImageAssetFolder;
  filename: string;
  storage: Storage;
  document: PixelDocument;
  /** Session coordinates, relative to the sheet before the first resize.
   * Only the recovery record needs this metadata. It is never part of the artwork. */
  layout?: { x: number; y: number; scaled?: string };
  /** Apply the profile and bake the settings when flattening permanently. */
  convert?: boolean;
  treatment?: ImagePaletteTreatment;
}

export interface ImageChange {
  id: string;
  /** Fingerprint at the time we opened this resource. null means a new resource. */
  expected: string | null;
  /** null is used when undoing the creation of an image. */
  image: ImageRevision | null;
  overwrite?: boolean;
}

export interface ImageSaveBatch {
  _resourceType: 'image-edits';
  session: string;
  changes: ImageChange[];
  /** A build may consume resized drafts before their remapping is applied.
   * Only the listed fields of existing consumers can be overlaid. */
  remaps?: ImageConsumerRemap[];
}

export type ImageConsumerRemap = {
  type: 'background' | 'sprite' | 'scene' | 'settings';
  id?: string;
  fields: Record<string, unknown>;
};

export function layoutChanged(before?: ImageRevision, after?: ImageRevision) {
  return !!before && !!after && (before.filename !== after.filename ||
    before.document.width !== after.document.width || before.document.height !== after.document.height ||
    (before.layout?.x ?? 0) !== (after.layout?.x ?? 0) || (before.layout?.y ?? 0) !== (after.layout?.y ?? 0) ||
    before.layout?.scaled !== after.layout?.scaled);
}

export interface OpenImage {
  image: ImageRevision;
  fingerprint: string;
  missing: string[];
  linkedUpdate?: boolean;
  convertedInput?: boolean;
}

export interface ImageDescriptor {
  id: string;
  filename: string;
  storage: Storage;
  revision?: string;
  source: string;
}

export interface ImageCatalogResponse {
  status: string;
  assets?: ImageAssetIdentity[];
  fileImages?: string[];
  localPath?: string;
  descriptors?: ImageDescriptor[];
}

export interface PersonalTemplate {
  id: string;
  name: string;
  folder: ImageAssetFolder;
  document: PixelDocument;
  storage: Storage;
}

export interface ImportedPicture {
  name: string;
  path: string;
  fingerprint: string;
  raster: Raster;
  assetId?: string;
  converted?: boolean;
}

export interface RecoveryEntry {
  id: string;
  timestamp: number;
  name: string;
  folder: ImageAssetFolder;
  conflict: boolean;
  preview?: string;
  revision: string;
}

export interface ImageSessionInfo {
  session: string;
  project: string;
  recoveries: RecoveryEntry[];
  templates: Array<Omit<PersonalTemplate, 'document'> & { width: number; height: number; mode: PixelDocument['mode']; preview?: string }>;
}

export interface ImageSourceRequest {
  id?: string;
  source?: string;
}
export interface ImageExportRequest {
  image: ImageRevision;
  format: 'bmp' | 'indexedPng' | 'rgbaPng';
}

export interface ImageRevisionNotice {
  id: string;
  folder: ImageAssetFolder;
  filename: string;
  revision: string;
  session?: string;
  kind: 'applied' | 'external' | 'link' | 'reset';
}

export type ImageReply<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; detail?: string };

export interface ImageEditorCommands {
  info: [undefined, ImageSessionInfo];
  palettes: [import('./palette').ProjectPalette[], boolean];
  open: [ImageSourceRequest, OpenImage];
  refresh: [ImageRevision, { image: ImageRevision; missing: string[]; updated: boolean }];
  check: [ImageRevision, void];
  apply: [ImageChange, ImageAssetIdentity | undefined];
  unstage: [{ id: string }, void];
  draft: [ImageChange, void];
  discard: [{ id: string; revision?: string }, void];
  recover: [{ id: string }, ImageChange];
  import: [{ link: boolean }, ImportedPicture | null];
  importDocument: [undefined, { name: string; document: PixelDocument } | null];
  decode: [{ data: Uint8Array }, Raster];
  locate: [{ path: string }, ImportedPicture | null];
  editLinked: [{ path: string }, void];
  export: [ImageExportRequest, boolean];
  readPalette: [undefined, number[] | null];
  writePalette: [{ colors: number[]; name: string }, boolean];
  saveTemplate: [PersonalTemplate, void];
  loadTemplate: [{ id: string }, PersonalTemplate];
  deleteTemplate: [{ id: string }, void];
  fonts: [undefined, string[]];
  reveal: [ImageSourceRequest, void];
  /** Main-process acknowledgement after a project save, with the new fingerprints. */
  saved: [string[], Record<string, { fingerprint: string | null; revision?: string }>];
  backup: [ImageSourceRequest, OpenImage];
}

export interface ImageEditorAPI {
  request<K extends keyof ImageEditorCommands>(
    session: string, command: K, input: ImageEditorCommands[K][0]
  ): Promise<ImageReply<ImageEditorCommands[K][1]>>;
  onChange(callback: (notice: ImageRevisionNotice) => void): () => void;
  onError(callback: (error: { message: string; image?: string; id?: string }) => void): () => void;
}
