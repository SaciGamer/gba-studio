import { normalizeSceneResource } from '../../shared/sceneResource';
import { IMAGE_ASSET_FOLDERS, applyImageAssetRename, imageAssetFilename, mapImageAssetReferences, validImageAssetName } from '../../shared/imageAssetIdentity';
import { ensureImageAssetCatalog } from './imageAssetCatalog';
import { imageProject } from './pixelImage/project';
import { DEFAULT_PALETTES } from '../../shared/defaultPalettes';
import { pruneDeletedProjectEntries } from '../../shared/projectCollectionEntries';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { EventEmitter } from 'events';
import { SettingsController } from '@/controllers/SettingsController';
import { getPreferences } from '@/handlers/preferenceHandlers';
import { updatePreferences } from '@/handlers/preferenceHandlers';
import { windows, directoryPathProject, originalProjectDirectory } from '@/main';
import { setCurrentActiveSandboxDirectory } from '@/states/tempProjectState';
import { formatMainWindowTitle } from '@/mainI18n';
import { ensureProjectIdentity } from './projectIdentity';
import { archiveProjectResource, atomicProjectWrite } from './atomicProjectFile';
import { removableProjectSandboxes } from './tempProjectCleanup';
import { readProjectMetadata, saveApprovedProjectMigration } from './projectMigration';
import type { ProtectProjectFile } from './pixelImage/transaction';

//Controllers
const settingsController = SettingsController.getInstance();
let processingToSaved = false;
let pendingSaveOptions: SaveOptions | null = null;
let saveInProgress = false;
let reviewingImages = false;

/** A loss-of-layers confirmation is user input, not a nonresponsive renderer. */
export function reviewingImageSave(value: boolean) {
    reviewingImages = processingToSaved && value === true;
    if (saveRequestTimeout) saveRequestTimeout.refresh();
}
let saveRequestSequence = 0;
let activeSaveRequestId: number | null = null;
let saveRequestTimeout: ReturnType<typeof setTimeout> | null = null;
let lastWindowBaseTitle = '';
let lastProjectTitle = '';
// Event emitter to signal save completion so other modules (eg. build) can wait
export const saveEvents = new EventEmitter();

export interface SaveOptions {
    persistToOriginal?: boolean;
    markAsSaved?: boolean;
    source?: 'save' | 'save-as' | 'build' | 'run-live' | 'close';
    saveAsPath?: string;
}

export function updateWindowTitle(baseTitle: string, projectName: string, isSaved: boolean): void {
    lastWindowBaseTitle = baseTitle;
    lastProjectTitle = projectName;
    if (windows.main) {
        windows.main.setTitle(formatMainWindowTitle(baseTitle, projectName, isSaved, saveInProgress, getPreferences().language));
        settingsController.setIsSaved(isSaved);
    }
}

export function refreshWindowTitle(): void {
    if (lastWindowBaseTitle || lastProjectTitle) updateWindowTitle(lastWindowBaseTitle, lastProjectTitle, settingsController.isSaved());
}

function updateSaveProgress(isInProgress: boolean): void {
    saveInProgress = isInProgress;
    updateWindowTitle(lastWindowBaseTitle, lastProjectTitle, settingsController.isSaved());
}

// Default project path
export function setProjectDirectory(projectPath: string): string | null {
    return settingsController.setProjectDirectory(projectPath);
};

export function setProjectFile(file: string): string | null {
    return settingsController.setProjectFile(file);
}

export function changesPending<T>(type: 'main' | 'project' | 'settings' | 'scene' | 'variables', newData: Partial<T>) {
    settingsController.setIsSaved(false);
    settingsController.updateSettings(newData);
}

export function deletePending(type: 'scene', id: string): boolean {
    settingsController.setIsSaved(false);
    const response = settingsController.deleteSettings(type, id);
    return response;
}

export function prepareProjectSandbox(projectFilePath: string): { sandboxDirectory: string; originalDirectory: string } {
    if (!fs.statSync(projectFilePath).isFile()) throw new Error('Project entrypoint is not a file');
    ensureProjectIdentity(projectFilePath);
    const originalDirectory = path.resolve(path.dirname(projectFilePath));
    const sandboxDirectory = createProjectSandboxDirectory(originalDirectory, path.basename(projectFilePath));
    setCurrentActiveSandboxDirectory(sandboxDirectory, originalDirectory);
    return { sandboxDirectory, originalDirectory };
}

export async function prepareProjectSandboxForOpen(projectFilePath: string): Promise<string> {
    if (!(await fs.promises.stat(projectFilePath)).isFile()) throw new Error('Project entrypoint is not a file');
    ensureProjectIdentity(projectFilePath);
    const originalDirectory = path.resolve(path.dirname(projectFilePath));
    const { sandboxRoot, sandboxDirectory } = projectSandboxPaths(originalDirectory);
    await fs.promises.cp(originalDirectory, sandboxDirectory, {
        recursive: true,
        dereference: true,
        filter: source => source === originalDirectory || !source.endsWith('.saving'),
    });
    finishProjectSandbox(sandboxRoot, sandboxDirectory, originalDirectory, path.basename(projectFilePath));
    setCurrentActiveSandboxDirectory(sandboxDirectory, originalDirectory);
    return sandboxDirectory;
}

// Requisitar FE para mandar arquivos para o Save
export function requestSaveChanges(options: SaveOptions = {}) {
    const mergedOptions: SaveOptions = { source: 'save', ...options };
    const showSaveProgress = mergedOptions.source !== 'build' && mergedOptions.source !== 'run-live';
    console.log('..: requestSaveChanges processingToSaved:', processingToSaved, 'source:', mergedOptions.source);
    if (windows.main && processingToSaved) {
        // A close request can arrive while another save is being prepared.
        // Upgrade that pending save so it also persists to the original
        // project instead of letting the close race with a sandbox-only save.
        const mustPersist = pendingSaveOptions?.persistToOriginal === true || mergedOptions.persistToOriginal === true;
        pendingSaveOptions = { ...(pendingSaveOptions || {}), ...mergedOptions };
        if (mustPersist) {
            pendingSaveOptions.persistToOriginal = true;
            pendingSaveOptions.markAsSaved = true;
        }
        if (showSaveProgress && !saveInProgress) updateSaveProgress(true);
        return;
    }

    if (windows.main && !processingToSaved) {
        processingToSaved = true;
        pendingSaveOptions = mergedOptions;
        if (showSaveProgress) updateSaveProgress(true);
        activeSaveRequestId = ++saveRequestSequence;
        const requestId = activeSaveRequestId;
        saveRequestTimeout = setTimeout(() => {
            if (activeSaveRequestId !== requestId) return;
            if (reviewingImages && windows.main && !windows.main.isDestroyed()) {
                saveRequestTimeout?.refresh();
                return;
            }
            const failedOptions = pendingSaveOptions || {};
            resetSaveRequest();
            settingsController.setIsSaved(false);
            emitSaveComplete(failedOptions, false);
        }, 10000);
        saveRequestTimeout.unref();
        try {
            windows.main.webContents.send('get-data', { type: 'SAVE_DATA', ...mergedOptions, requestId });
        } catch (error) {
            resetSaveRequest();
            settingsController.setIsSaved(false);
            emitSaveComplete(mergedOptions, false);
        }
    }
}

export function isProjectSavePending(): boolean {
    return processingToSaved;
}

export function waitForSaveComplete(timeoutMs = 10000): Promise<void> {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            if (reviewingImages && windows.main && !windows.main.isDestroyed()) {
                timeout.refresh();
                return;
            }
            saveEvents.removeListener('saved', onSaved);
            reject(new Error('Save timeout'));
        }, timeoutMs);

        const onSaved = (result?: { success?: boolean }) => {
            clearTimeout(timeout);
            if (result?.success === false) {
                reject(new Error('Save failed'));
                return;
            }
            resolve();
        };

        saveEvents.once('saved', onSaved);
    });
}

// Response FE para salvar nos arquivos
export function responseSaveChanges(dataToSave: any, requestId?: number): boolean {
    if (requestId !== undefined && requestId !== activeSaveRequestId) return false;
    const saveSucceeded = saveChanges(dataToSave, pendingSaveOptions || {});
    resetSaveRequest();
    return saveSucceeded;
}

function resetSaveRequest(): void {
    if (saveRequestTimeout) clearTimeout(saveRequestTimeout);
    saveRequestTimeout = null;
    activeSaveRequestId = null;
    processingToSaved = false;
    reviewingImages = false;
    pendingSaveOptions = null;
    updateSaveProgress(false);
}

// Function to save changes
export function saveChanges(dataToSave: any, options: SaveOptions = {}) {
    console.log('..: Salvando alterações');
    try {
        if (!Array.isArray(dataToSave)) {
            console.warn('..: Dados de save inválidos, ignorando');
            emitSaveComplete(options, false);
            return false;
        }

        const settingsUtils = dataToSave.filter((data: any) => data._resourceType === 'setting-utils')
            .reduce((obj: any, item: any) => ({ ...obj, ...item }), {});
        const imageBatch = dataToSave.find((data: any) => data._resourceType === 'image-edits');
        let filesToSave = dataToSave.filter((data: any) => data._resourceType !== 'setting-utils' && data._resourceType !== 'image-edits');

        console.log('..: saveChanges settings Datas:', settingsUtils);
        console.log('..: saveChanges all Datas:', filesToSave);

        const activeProjectDirectory = options.persistToOriginal === false
            ? (directoryPathProject || '')
            : (directoryPathProject || settingsUtils.projectDirectory || path.dirname(settingsUtils.projectPathFile || ''));

        if (!activeProjectDirectory || !path.isAbsolute(activeProjectDirectory) || !fs.existsSync(activeProjectDirectory)) {
            console.warn('..: Skip project write for implicit build/run-live save because no sandbox directory is active');
            emitSaveComplete(options, false);
            return false;
        }

        const workspace = imageProject(activeProjectDirectory);
        if (imageBatch && !workspace) throw new Error('pixelImage.stale');
        const roots = options.persistToOriginal === false ? [activeProjectDirectory] : [originalProjectDirectory, activeProjectDirectory];
        const imageAssets = ensureImageAssetCatalog(roots, undefined, undefined, id => !!workspace?.protected(id));
        const palettes = filesToSave.find((item: any) => item._resourceType === 'palettes')?.palettes;
        const prepared = workspace?.prepare(imageBatch, imageAssets, options.source ?? 'save',
            palettes ? [...palettes, ...DEFAULT_PALETTES] : undefined);
        filesToSave = mapImageAssetReferences(filesToSave, prepared?.catalog ?? imageAssets);
        for (const asset of prepared?.catalog ?? []) {
            const previous = imageAssets.find(a => a.id === asset.id);
            if (previous && imageAssetFilename(previous) !== imageAssetFilename(asset)) {
                filesToSave = applyImageAssetRename(filesToSave, asset, imageAssetFilename(previous));
            }
        }
        filesToSave.forEach((fileData: any) => {
            if (fileData && Array.isArray(fileData)) {
                fileData.forEach((subFile: any) => {
                    const projectPath = path.join(activeProjectDirectory, 'project', subFile._resourceType + 's');
                    const filenameFormatted = resourceFolderName(subFile.name);

                    if (subFile._deleted === true) {
                        return deleteSettings(projectPath, filenameFormatted!, subFile);
                    }

                    saveWithFolders(projectPath, filenameFormatted, subFile);
                    console.log(`..: Configurações scene ${subFile._index} saved:`, subFile);
                });
                return;
            }

            if (fileData && fileData._resourceType === 'project') {
                const projectFilename = path.basename(settingsUtils.projectPathFile || 'project.gbaproj');
                const projectPath = path.join(activeProjectDirectory, projectFilename);
                // The main process records migration completion after the
                // transformed resources have been saved to the original.
                const stored = fs.existsSync(projectPath) ? readProjectMetadata(projectPath) : undefined;
                const projectData = stored
                    ? { ...fileData, _version: stored._version, projectFormatVersion: stored.projectFormatVersion }
                    : fileData;
                saveSettingsToStore(activeProjectDirectory, '', projectFilename, projectData);
                updatePreferences('recentProjects', {
                    title: projectFilename,
                    path: originalProjectDirectory || activeProjectDirectory,
                    hasCartridgeImage: typeof fileData.cartridgeImage === 'string' && Boolean(fileData.cartridgeImage),
                    cartridgeImage: typeof fileData.cartridgeImage === 'string' ? fileData.cartridgeImage : null,
                });
            } else if (fileData && fileData._resourceType === 'palettes') {
                const palettePath = path.join(activeProjectDirectory, 'project', 'palettes');
                for (const palette of paletteResources(fileData).filter(resource => resource._deleted)) {
                    deleteSettings(palettePath, '', palette);
                }
                fileData.palettes.forEach((palette: any) => saveWithFolders(palettePath, palette.name, { ...palette, _resourceType: 'palette' }));
            } else {
                saveSettingsToStore(activeProjectDirectory, 'project', fileData._resourceType, fileData);
            }
        });

        if (options.persistToOriginal === true) {
            const persistProject = (protect?: ProtectProjectFile) => {
                copySandboxToOriginalProject(activeProjectDirectory, protect);
                syncExplicitResourceChanges(activeProjectDirectory, filesToSave, protect);
                if (originalProjectDirectory) saveApprovedProjectMigration(originalProjectDirectory, activeProjectDirectory, protect);
            };
            if (workspace && prepared) workspace.persist(prepared.plan,
                path.basename(settingsUtils.projectPathFile || settingsController.getProjectFile() || 'project.gbaproj'), persistProject);
            else persistProject();
        }

        console.log('..: Finalizando save :..');
        if (options.markAsSaved !== false) {
            settingsController.setIsSaved(true);
        }
        emitSaveComplete(options);
        return true;
    } catch (error) {
        settingsController.setIsSaved(false);
        console.error('..: Erro ao salvar configurações:', error);
        if (error instanceof Error && (error.message.startsWith('pixelImage.') || 'image' in error)) {
            windows.main?.webContents.send('pixel-image-error', { message: error.message,
                image: 'image' in error ? error.image : undefined, id: 'assetId' in error ? error.assetId : undefined });
        }
        emitSaveComplete(options, false);
        return false;
    }
}

function emitSaveComplete(options: SaveOptions, success = true) {
    try {
        saveEvents.emit('saved', { success, options });
    } catch (e) {
        console.warn('saveEvents emit failed', e);
    }
}

function createProjectSandboxDirectory(originalDirectory: string, projectFilename: string): string {
    const { sandboxRoot, sandboxDirectory } = projectSandboxPaths(originalDirectory);
    copyDirectoryContents(originalDirectory, sandboxDirectory);
    finishProjectSandbox(sandboxRoot, sandboxDirectory, originalDirectory, projectFilename);
    return sandboxDirectory;
}

function projectSandboxPaths(originalDirectory: string) {
    const sandboxRoot = path.join(os.tmpdir(), 'gba-studio-temp', 'projects');
    const sandboxName = `${path.basename(originalDirectory || 'project')}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return { sandboxRoot, sandboxDirectory: path.join(sandboxRoot, sandboxName) };
}

function finishProjectSandbox(sandboxRoot: string, sandboxDirectory: string, originalDirectory: string, projectFilename: string) {
    if (!fs.existsSync(path.join(sandboxDirectory, projectFilename))) {
        throw new Error('Project copy is incomplete; preserving existing temporary copies');
    }

    const preferences = getPreferences();
    const maxBackups = Number(preferences.tempProjectBackupLimit ?? 5);
    const safeMaxBackups = Number.isFinite(maxBackups) && maxBackups >= 0 ? Math.floor(maxBackups) : 5;

    if (safeMaxBackups >= 0) {
        const entries = removableProjectSandboxes(sandboxRoot, [sandboxDirectory, originalDirectory])
            .map(fullPath => ({ fullPath }))
            .sort((a, b) => fs.statSync(a.fullPath).mtimeMs - fs.statSync(b.fullPath).mtimeMs);

        while (entries.length > Math.max(0, safeMaxBackups - 1)) {
            const oldest = entries.shift();
            if (oldest) {
                fs.rmSync(oldest.fullPath, { recursive: true, force: true });
            }
        }
    }
}

function copySandboxToOriginalProject(activeProjectDirectory: string, protect?: ProtectProjectFile) {
    console.log('..: Synchronizing changed sandbox files with original project directory');
    if (!originalProjectDirectory || !activeProjectDirectory) {
        return;
    }

    const normalizedActiveDir = path.resolve(activeProjectDirectory);
    const normalizedOriginalDir = path.resolve(originalProjectDirectory);

    if (normalizedActiveDir === normalizedOriginalDir) {
        return;
    }

    syncDirectoryChanges(normalizedActiveDir, normalizedOriginalDir, imageProject(activeProjectDirectory)?.sandbox, protect);
}

/**
 * Synchronizes a sandbox without replacing the whole project directory.
 * Absence from a temporary copy never authorizes deletion in the original.
 * Explicit resource deletions/renames are handled separately by resource ID.
 */
function syncDirectoryChanges(sourceDir: string, targetDir: string, imageSandbox?: string, protect?: ProtectProjectFile): void {
    if (!fs.existsSync(sourceDir)) {
        return;
    }

    fs.mkdirSync(targetDir, { recursive: true });

    const sourceEntries = fs.readdirSync(sourceDir, { withFileTypes: true });

    for (const entry of sourceEntries) {
        if (entry.name.endsWith('.saving')) continue;
        const sourcePath = path.join(sourceDir, entry.name);
        if (imageSandbox) {
            // Image imports and transactions write both roots explicitly.
            // The sandbox may still contain a stale or externally deleted file.
            const [section, folder, ...parts] = path.relative(imageSandbox, sourcePath).split(path.sep);
            if (section === 'project' && folder === 'image-sources') continue;
            if (section === 'assets' && entry.isFile() && IMAGE_ASSET_FOLDERS.some(value => value === folder)
                && validImageAssetName(folder, parts.join('/'))) continue;
        }
        const targetPath = path.join(targetDir, entry.name);

        if (entry.isDirectory()) {
            if (fs.existsSync(targetPath) && !fs.statSync(targetPath).isDirectory()) {
                throw new Error(`Cannot replace original project file with directory: ${targetPath}`);
            }
            syncDirectoryChanges(sourcePath, targetPath, imageSandbox, protect);
            continue;
        }

        if (fs.existsSync(targetPath) && fs.statSync(targetPath).isDirectory()) {
            throw new Error(`Cannot replace original project directory with file: ${targetPath}`);
        }

        if (!filesHaveSameContents(sourcePath, targetPath)) {
            if (/\.(?:gbaproj|gbasres)(?:\.bak)?$/i.test(targetPath)) {
                protect?.(targetPath);
                if (!targetPath.endsWith('.bak')) protect?.(targetPath + '.bak');
            }
            fs.mkdirSync(path.dirname(targetPath), { recursive: true });
            atomicProjectWrite(targetPath, fs.readFileSync(sourcePath), /\.(gbaproj|gbasres)$/i.test(targetPath));
        }
    }

    if (!fs.existsSync(targetDir)) {
        return;
    }

}

function paletteResources(collection: any): any[] {
    const active = collection.palettes.map((palette: any) => ({ ...palette, _resourceType: 'palette' }));
    const activeIds = new Set(active.map((palette: any) => palette.id));
    const deleted = (collection.deletedPaletteIds ?? []).filter((id: unknown) => typeof id === 'string' && id && !activeIds.has(id))
        .map((id: string) => ({ id, _resourceType: 'palette', _deleted: true }));
    return [...active, ...deleted];
}

function syncExplicitResourceChanges(activeDirectory: string, files: any[], protect?: ProtectProjectFile) {
    if (!originalProjectDirectory || path.resolve(activeDirectory) === path.resolve(originalProjectDirectory)) return;
    for (const resource of files.flatMap(file => Array.isArray(file) ? file : file?._resourceType === 'palettes' ? paletteResources(file) : [])) {
        if (!resource || typeof resource.id !== 'string' || !/^[a-z][a-z-]*$/i.test(resource._resourceType ?? '')) continue;
        const type = resource._resourceType;
        const target = path.join(originalProjectDirectory, 'project', `${type}s`);
        if (!fs.existsSync(target)) continue;
        if (resource._deleted === true) {
            deleteSettings(target, resourceFolderName(resource.name), resource, protect);
            continue;
        }
        const source = path.join(activeDirectory, 'project', `${type}s`);
        if (!fs.existsSync(source)) continue;
        const filename = `${type}.gbasres`;
        for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
            if (!entry.isDirectory()) continue;
            const file = path.join(source, entry.name, filename);
            if (!fs.existsSync(file) || JSON.parse(fs.readFileSync(file, 'utf8')).id !== resource.id) continue;
            const keep = path.join(target, entry.name);
            cleanupDuplicateScenes(target, resource.id, keep, filename, protect);
            if (resource._previousId) cleanupDuplicateScenes(target, resource._previousId, keep, filename, protect);
            break;
        }
    }
}

function filesHaveSameContents(sourcePath: string, targetPath: string): boolean {
    if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
        return false;
    }

    const source = fs.readFileSync(sourcePath);
    const target = fs.readFileSync(targetPath);
    return source.equals(target);
}

export function copyDirectoryContents(sourceDir: string, targetDir: string) {
    if (!fs.existsSync(sourceDir)) {
        throw new Error(`Cannot copy missing project directory: ${sourceDir}`);
    }

    fs.mkdirSync(targetDir, { recursive: true });
    const entries = fs.readdirSync(sourceDir, { withFileTypes: true });

    entries.forEach((entry) => {
        if (entry.name.endsWith('.saving')) return;
        const sourcePath = path.join(sourceDir, entry.name);
        const targetPath = path.join(targetDir, entry.name);

        if (entry.isDirectory()) {
            copyDirectoryContents(sourcePath, targetPath);
        } else {
            try {
                atomicProjectWrite(targetPath, fs.readFileSync(sourcePath));
            } catch (error) {
                const details = error instanceof Error ? error.message : String(error);
                throw new Error(`Failed to copy project file "${sourcePath}": ${details}`, { cause: error });
            }
        }
    });
}

// Função para atualizar configurações
function saveSettingsToStore<T>(basePath: any, folder: string, filename: string, newSettings: Partial<T>): T {
    newSettings = normalizeSceneResource(pruneDeletedProjectEntries(newSettings));
    const pathFileToSave = path.join(basePath, folder ? path.join(`${folder}`, `${filename}.gbasres`) : filename);
    console.log('..: caminho para salvar a configuração: ', pathFileToSave);
    try {
        if (fs.existsSync(pathFileToSave)) {
            atomicProjectWrite(pathFileToSave, JSON.stringify(newSettings, null, 2), true);
        } else {
            const pathFileToCreate = path.join(basePath, folder ? folder : '');
            if (!fs.existsSync(pathFileToSave)) {
                fs.mkdirSync(pathFileToCreate, { recursive: true });
            }

            atomicProjectWrite(pathFileToSave, JSON.stringify(newSettings, null, 2));
        }

        return newSettings as unknown as T;
    } catch (error) {
        console.error('..: Erro ao atualizar configurações:', error);
        throw error;
    }
}

// function deleteSettings<T>(basePath: any, folder: string, filename: string, newSettings: Partial<T>): void {
//     const pathFileToDelete = path.join(basePath, folder ? path.join(`${folder}`, `${filename}.gbasres`) : filename);
//     console.log('..: caminho para deletar a configuração: ', pathFileToDelete);
    
//     try {
//         if (fs.existsSync(pathFileToDelete)) {
//             fs.unlinkSync(pathFileToDelete);
//             console.log(`..: Arquivo deletado: ${pathFileToDelete}`);
//             const pathFileToBak = `${pathFileToDelete}.bak`;
//             if (fs.existsSync(pathFileToBak)) {
//                 fs.unlinkSync(pathFileToBak);
//                 console.log(`..: Arquivo .bak deletado: ${pathFileToBak}`);
//             }
//         }
//     } catch (error) {
//         console.error('..: Erro ao deletar configurações:', error);
//     }
       
// }

function saveWithFolders(basePath: string, name: string, newSettings: any) {
  newSettings = normalizeSceneResource(newSettings);
  const previousId = newSettings._resourceType === 'sprite' ? newSettings._previousId : undefined;
  if (previousId) {
    const { _previousId, ...persisted } = newSettings;
    newSettings = persisted;
  }
  const folderBase = path.join(basePath, resourceFolderName(name));
  const fileName = newSettings._resourceType + ".gbasres";
  let targetFolder = folderBase;
  let counter = 1;

  // verifica se já existe pasta com esse nome
  while (fs.existsSync(targetFolder)) {
    const filePath = path.join(targetFolder, fileName);

    if (fs.existsSync(filePath)) {
      const oldData = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      if (oldData.id === newSettings.id || (previousId && oldData.id === previousId)) {
        // mesmo id → renomeia e sobrescreve
        atomicProjectWrite(filePath, JSON.stringify(newSettings, null, 2), true);
        cleanupDuplicateScenes(basePath, newSettings.id, targetFolder, fileName);
        if (previousId) cleanupDuplicateScenes(basePath, previousId, targetFolder, fileName);
        return;
      } else {
        // id diferente → tenta próxima pasta
        targetFolder = folderBase + "_" + counter++;
      }
    } else {
      // pasta existe mas está vazia → reaproveita
      break;
    }
  }

  // cria nova pasta
  fs.mkdirSync(targetFolder, { recursive: true });
  const filePath = path.join(targetFolder, fileName);
  atomicProjectWrite(filePath, JSON.stringify(newSettings, null, 2));

  // remove duplicados em outras pastas
  cleanupDuplicateScenes(basePath, newSettings.id, targetFolder, fileName);
  if (previousId) cleanupDuplicateScenes(basePath, previousId, targetFolder, fileName);
}

function cleanupDuplicateScenes(basePath: string, id: string, keepFolder: string, fileName: string, protect?: ProtectProjectFile) {
  const folders = fs.readdirSync(basePath);
  for (const folder of folders) {
    const filePath = path.join(basePath, folder, fileName);
    if (fs.existsSync(filePath)) {
      const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      if (data.id === id && path.join(basePath, folder) !== keepFolder) {
        protect?.(filePath);
        fs.unlinkSync(filePath);
        console.log("..: removido duplicado em", folder);
      }
    }
  }
}

function deleteSettings(basePath: string, folder: string, newSettings: any, protect?: ProtectProjectFile): void {
  // pasta alvo (ex: basePath/MyScene)
  const targetFolder = path.join(basePath, resourceFolderName(folder));
  const fileName = newSettings._resourceType + ".gbasres";
  const filePath = path.join(targetFolder, fileName);

  console.log("..: caminho para deletar a configuração:", filePath);

  try {
    // A deleted resource's name may already belong to a new UUID.
    if (newSettings._resourceType === 'sprite' || newSettings._resourceType === 'background' || newSettings._resourceType === 'palette') {
      if (!fs.existsSync(basePath)) return;
      const ids = new Set([newSettings.id, newSettings._previousId].filter(value => typeof value === 'string' && value));
      for (const entry of fs.readdirSync(basePath, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const resourceFolder = path.join(basePath, entry.name);
        const resourceFile = path.join(resourceFolder, fileName);
        if (!fs.existsSync(resourceFile) || !ids.has(JSON.parse(fs.readFileSync(resourceFile, 'utf8')).id)) continue;
        protect?.(resourceFile);
        protect?.(resourceFile + '.bak');
        if (newSettings._resourceType !== 'palette') {
          archiveProjectResource(resourceFile);
          continue;
        }
        fs.unlinkSync(resourceFile);
        const backup = resourceFile + '.bak';
        if (fs.existsSync(backup) && ids.has(JSON.parse(fs.readFileSync(backup, 'utf8')).id)) fs.unlinkSync(backup);
        if (!fs.readdirSync(resourceFolder).length) fs.rmdirSync(resourceFolder);
      }
      return;
    }
    if (fs.existsSync(filePath)) {
      // lê o arquivo para pegar o id
      const oldData = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      const oldId = oldData.id;
      if (oldId !== newSettings.id) return;

      protect?.(filePath);
      protect?.(filePath + '.bak');

      // remove o arquivo principal
      fs.unlinkSync(filePath);
      console.log(`..: Arquivo deletado: ${filePath}`);

      // remove backup se existir
      const bakFile = filePath + ".bak";
      if (fs.existsSync(bakFile)) {
        fs.unlinkSync(bakFile);
        console.log(`..: Arquivo .bak deletado: ${bakFile}`);
      }

      // opcional: remover duplicados em outras pastas com o mesmo id
      cleanupDuplicateScenes(basePath, oldId, targetFolder, fileName, protect);

      // se a pasta ficou vazia, pode remover também
      const remaining = fs.readdirSync(targetFolder);
      if (remaining.length === 0) {
        fs.rmdirSync(targetFolder);
        console.log(`..: Pasta removida: ${targetFolder}`);
      }
    }
  } catch (error) {
    console.error("..: Erro ao deletar configurações:", error);
    throw error;
  }
}

/** Create a filesystem-safe folder key without changing the resource's display name. */
function resourceFolderName(name: unknown): string {
  const normalized = String(name ?? '').toLowerCase().replace(/\s+/g, '');
  const safeName = normalized
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/[. ]+$/g, '');
  return safeName || 'unnamed';
}

