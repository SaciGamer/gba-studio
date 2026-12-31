import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { IMAGE_ASSET_FOLDERS, imageAssetFilename, imageAssetStem } from '../../../shared/imageAssetIdentity';
import { copyDocument } from '../../../shared/pixelImage/model';
import { compose, flatten } from '../../../shared/pixelImage/compose';
import { fromBytes } from '../../../shared/pixelImage/surface';
import type { ImageEditorCommands, ImageExportRequest, ImageReply, ImportedPicture } from '../../../shared/pixelImage/contracts';
import { atomicProjectWrite } from '../atomicProjectFile';
import { launchImageEditor, validateImageEditorPath } from '../externalImageEditor';
import { decodeDocument, MAX_DOCUMENT_FILE } from './document';
import { installedFamilies } from './fonts';
import { imageSourcePath } from './paths';
import { imageProject, type ImageProject } from './project';
import { readPaletteFile, writePaletteFile } from './paletteFile';
import { encodeBmp, encodePng, decodeRaster, MAX_RASTER_FILE } from './raster';
import { fingerprint, normalizeImage, outputRaster, readLimited } from './sources';

interface BridgeOptions {
  parent: () => BrowserWindow | null;
  editor: () => unknown;
  importFiles: (folder: string, files: string[]) => { status: string };
}

function inside(base: string, filename: string) {
  const rel = path.relative(base, filename);
  return rel && !rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel);
}

function exportImage(project: ImageProject, { image: input, format }: ImageExportRequest) {
  const checked = normalizeImage(project.root, input, input.document.assetId);
  const image = project.resolver().resolve(checked).image;
  const { document } = image;
  if (format === 'bmp') return encodeBmp(outputRaster(image));
  if (format === 'rgbaPng') {
    const { width, height, rgba } = compose(document);
    return encodePng({ width, height, pixels: fromBytes(width, height, 4, rgba), palette: [], mode: 'rgba' });
  }
  if (format !== 'indexedPng') throw new Error('pixelImage.invalidName');
  const outputProfile = document.outputProfile === 'indexed16' ? 'indexed16' : 'indexed256';
  return encodePng(flatten({ ...document, outputProfile }, { treatment: image.treatment }));
}

function commands(project: ImageProject, win: BrowserWindow, options: BridgeOptions) {
  const { library, session } = project;
  const choose = async (extensions: string[]) => {
    const result = await dialog.showOpenDialog(win, {
      properties: ['openFile'], filters: [{ name: extensions.join(', '), extensions }],
    });
    project.assertSession(session);
    return !result.canceled && result.filePaths.length ? fs.realpathSync(result.filePaths[0]) : undefined;
  };

  const choosePicture = async (link: boolean): Promise<ImportedPicture | null> => {
    const filename = await choose(['png', 'bmp', 'gif', 'jpg', 'jpeg', 'webp']);
    if (!filename) return null;
    const name = path.basename(filename);
    if (inside(path.join(project.root, 'assets'), filename) || inside(path.join(project.sandbox, 'assets'), filename)) {
      const asset = project.lookup({ source: filename });
      if (asset) {
        const result = project.resolver().read(asset.id);
        return { name, assetId: asset.id, path: '', fingerprint: result.fingerprint,
          raster: outputRaster(result.image, true), converted: result.converted };
      }
    }
    const bytes = readLimited(filename);
    const details = project.decode(bytes, filename);
    return { name, ...details, path: link ? project.permissions.allow(filename) : '', fingerprint: fingerprint(bytes) };
  };

  const destination = async (name: string, extensions: string[]) => {
    const selected = await dialog.showSaveDialog(win, { defaultPath: path.basename(name),
      filters: extensions.map(ext => ({ name: ext.toUpperCase(), extensions: [ext] })) });
    project.assertSession(session);
    if (selected.canceled || !selected.filePath) return;
    const file = selected.filePath;
    if (!extensions.includes(path.extname(file).slice(1).toLowerCase())) throw new Error('pixelImage.invalidName');
    if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('pixelImage.invalidPath');
    const real = path.join(fs.realpathSync(path.dirname(file)), path.basename(file));
    if (inside(project.sandbox, real) || inside(path.join(project.root, 'project'), real))
      throw new Error('pixelImage.invalidPath');
    return real;
  };

  type MapCommands = { [K in keyof ImageEditorCommands]: (input: ImageEditorCommands[K][0]) =>
    ImageEditorCommands[K][1] | Promise<ImageEditorCommands[K][1]> };
  return {
    info: () => project.info(),
    palettes: palettes => project.setPalettes(palettes),
    open: request => project.open(request),
    backup: request => project.open(request, true),
    refresh: input => project.refresh(input),
    check: input => project.check(input),
    apply: change => project.apply(change),
    unstage: ({ id }) => project.unstage(id),
    draft: change => project.draft(change),
    discard: ({ id, revision }) => project.discard(id, revision),
    recover: ({ id }) => library.recover(id),
    import: ({ link }) => choosePicture(link),
    locate: () => choosePicture(true),
    decode: ({ data }) => {
      if (!(data instanceof Uint8Array) || data.length > MAX_RASTER_FILE) throw new Error('pixelImage.invalidRaster');
      return decodeRaster(Buffer.from(data)).raster;
    },
    importDocument: async () => {
      const file = await choose(['gbaimage']);
      if (!file) return null;
      const doc = decodeDocument(readLimited(file, MAX_DOCUMENT_FILE));
      return { name: path.parse(file).name, document: copyDocument(doc) };
    },
    editLinked: async ({ path: filename }) => {
      const original = project.permissions.authorized(filename);
      if (!/\.(bmp|png|gif|webp|jpe?g)$/i.test(original)) throw new Error('pixelImage.invalidPath');
      const external = validateImageEditorPath(options.editor() ?? '');
      const failed = external ? !(await launchImageEditor(external, original)).success : !!await shell.openPath(original);
      if (failed) throw new Error('imageEditor.launchFailed');
    },
    export: async request => {
      const ext = request.format === 'bmp' ? 'bmp' : 'png';
      const file = await destination(imageAssetStem(request.image.filename) + '.' + ext, [ext]);
      if (!file) return false;
      const bytes = exportImage(project, request);
      const assets = path.join(project.root, 'assets');
      if (inside(assets, file)) {
        const [folder, name, nested] = path.relative(assets, file).split(path.sep);
        if (!name || nested || !IMAGE_ASSET_FOLDERS.some(f => f === folder)) throw new Error('pixelImage.invalidPath');
        if (fs.existsSync(file) || project.lookup({ source: file })) throw new Error('pixelImage.nameConflict');
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-image-export-'));
        const output = path.join(tmp, name);
        try {
          atomicProjectWrite(output, bytes);
          if (options.importFiles(folder, [output]).status !== 'success') throw new Error('pixelImage.writeFailed');
        } finally {
          fs.rmSync(output, { force: true });
          fs.rmdirSync(tmp);
        }
      } else atomicProjectWrite(file, bytes);
      return true;
    },
    readPalette: async () => {
      const file = await choose(['gpl','pal','hex','txt']);
      return file ? readPaletteFile(readLimited(file, 512 * 1024).toString('utf8')) : null;
    },
    writePalette: async ({ colors, name }) => {
      const file = await destination(imageAssetStem(name) + '.gpl', ['gpl','pal','hex']);
      if (!file) return false;
      atomicProjectWrite(file, writePaletteFile(colors, name, path.extname(file).toLowerCase()));
      return true;
    },
    saveTemplate: input => library.saveTemplate(input),
    loadTemplate: ({ id }) => library.loadTemplate(id),
    deleteTemplate: ({ id }) => library.deleteTemplate(id),
    fonts: installedFamilies,
    reveal: input => {
      const asset = project.lookup(input);
      if (!asset) throw new Error('pixelImage.noImage');
      const file = imageSourcePath(project.root, asset);
      if (!fs.existsSync(file)) throw new Error('pixelImage.noImage');
      shell.showItemInFolder(file);
    },
    saved: ids => project.saved(ids),
  } satisfies MapCommands;
}

export function registerImageEditor(options: BridgeOptions) {
  ipcMain.handle('pixel-image', async (event, session: string, command: keyof ImageEditorCommands, input: unknown): Promise<ImageReply<unknown>> => {
    try {
      const win = options.parent(), project = imageProject();
      if (!win || win.webContents !== event.sender || !project) throw new Error('pixelImage.stale');
      if (command !== 'info') project.assertSession(session);
      const handlers = commands(project, win, options);
      if (!Object.hasOwn(handlers, command)) throw new Error('pixelImage.invalidRequest');
      const result = await handlers[command](input as never);
      project.assertSession(project.session);
      return { ok: true, value: result };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const localized = /^(pixelImage|imageEditor)\.\w+$/.test(message);
      return { ok: false, error: localized ? message : 'pixelImage.operationFailed', ...(localized ? {} : { detail: message.slice(0, 512) }) };
    }
  });
}
