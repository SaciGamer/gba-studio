import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { AppLanguage } from '../../shared/i18n/languages';
import { readProjectIdentity } from './projectIdentity';
import { exportWebPackage } from './WebExportService';
import type { EmulatorAppearance } from '../../shared/emulatorPresentation';
import { readImageAssetCatalog } from './imageAssetCatalog';
import { findImageAsset, imageAssetFilename } from '../../shared/imageAssetIdentity';

export interface WebExportContext {
  busy: boolean;
  projectRoot: string;
  originalRoot: string;
  buildDirectory: string;
  projectFile: string;
  defaultDirectory: string;
  dataDirectory: string;
  introDirectory?: string;
  language: AppLanguage;
  emulatorSettings?: Record<string, unknown>;
  appearance?: EmulatorAppearance;
  webCartridgeIntro?: boolean;
}

export async function runWebExport(dependencies: {
  context: () => WebExportContext;
  translate: (key: string, params?: Record<string, string | number>) => string;
  chooseDirectory: (defaultPath: string) => Promise<{ canceled: boolean; filePaths: string[] }>;
}) {
  const { context, translate: t, chooseDirectory } = dependencies;
  try {
    const initial = context();
    if (initial.busy) return { success: false, message: t('dialogs.waitForBuild') };
    if (!initial.projectRoot) return { success: false, message: t('dialogs.buildRequired') };
    const identity = readProjectIdentity(initial.projectRoot);
    const validate = () => {
      const current = context();
      if (current.busy || current.projectRoot !== initial.projectRoot || current.originalRoot !== initial.originalRoot || identity !== readProjectIdentity(current.projectRoot)) throw new Error(t('dialogs.buildOtherProject'));
      const markerPath = path.join(initial.buildDirectory, '.project.json');
      if (!fs.existsSync(markerPath)) throw new Error(t('dialogs.buildRequired'));
      let marker;
      try { marker = JSON.parse(fs.readFileSync(markerPath, 'utf8')); if (!marker || typeof marker !== 'object') throw new Error(); }
      catch { throw new Error(t('dialogs.invalidBuild')); }
      if (marker.projectId ? marker.projectId !== identity : marker.projectDir !== initial.originalRoot) throw new Error(t('dialogs.buildOtherProject'));
    };
    validate();
    const title = path.basename(initial.projectFile, path.extname(initial.projectFile));
    const selection = await chooseDirectory(initial.defaultDirectory);
    if (selection.canceled || !selection.filePaths[0]) return { success: false, cancelled: true };
    validate();
    const roms: string[] = [];
    const visit = (directory: string) => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const candidate = path.join(directory, entry.name);
        if (entry.isDirectory()) visit(candidate);
        else if (entry.isFile() && /\.gba$/i.test(entry.name)) roms.push(candidate);
      }
    };
    visit(initial.buildDirectory);
    if (roms.length !== 1) return { success: false, message: t(roms.length ? 'dialogs.invalidBuild' : 'dialogs.noExecutable') };
    const outputDirectory = path.join(selection.filePaths[0], 'build');
    fs.mkdirSync(outputDirectory, { recursive: true });
    const destination = path.join(outputDirectory, `${title}-web.zip`);
    // Capture synchronously before yielding to project cleanup or a new build.
    const snapshot = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-studio-web-rom-'));
    try {
      const rom = path.join(snapshot, 'game.gba');
      fs.copyFileSync(roms[0], rom);
      let cartridgeCover: string | undefined;
      const roots = [...new Set([initial.projectRoot, initial.originalRoot].filter(Boolean))];
      const metadataByRoot = roots.flatMap(root => {
        const metadataPath = path.join(root, path.basename(initial.projectFile));
        return fs.existsSync(metadataPath) ? [JSON.parse(fs.readFileSync(metadataPath, 'utf8'))] : [];
      });
      const cartridgeIntro = initial.webCartridgeIntro
        ?? metadataByRoot.find(metadata => typeof metadata.webCartridgeIntro === 'boolean')?.webCartridgeIntro
        ?? true;
      for (const metadata of cartridgeIntro ? metadataByRoot : []) {
        const reference = metadata.cartridgeImage;
        if (typeof reference !== 'string' || !reference || path.basename(reference) !== reference) continue;
        const asset = findImageAsset(roots.flatMap(readImageAssetCatalog), 'cartridge', reference);
        const filename = asset ? imageAssetFilename(asset) : reference;
        if (path.basename(filename) !== filename || !/\.(png|jpe?g|webp)$/i.test(filename)) continue;
        const source = roots.map(directory => path.join(directory, 'assets/cartridge', filename)).find(candidate => fs.existsSync(candidate));
        if (source) {
          cartridgeCover = path.join(snapshot, 'cover' + path.extname(filename));
          fs.copyFileSync(source, cartridgeCover);
          break;
        }
      }
      await exportWebPackage({ rom, title, projectId: identity || initial.originalRoot || initial.projectRoot, destination, language: initial.language, dataDirectory: initial.dataDirectory, introDirectory: initial.introDirectory, cartridgeCover, cartridgeIntro, emulatorSettings: initial.emulatorSettings, appearance: initial.appearance });
      return { success: true, filePath: destination };
    } finally { fs.rmSync(snapshot, { recursive: true, force: true }); }
  } catch (error) {
    return { success: false, message: t('dialogs.exportFailed', { error: error instanceof Error ? error.message : String(error) }) };
  }
}
