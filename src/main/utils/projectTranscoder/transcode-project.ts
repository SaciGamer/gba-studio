import type { BuildCancellation } from '../../services/BuildCancellation';
import { readProjectIdentity } from '../../services/projectIdentity';
import { restoreAutomaticBackgrounds, prepareAutomaticBackgrounds, emitAutomaticBackgrounds, configureBackgroundTileUploads } from '../builders/automaticBackgrounds';
import { ImageBuild } from '../../services/pixelImage/build';
import { imageProject } from '../../services/pixelImage/project';
import { readImageAssetCatalog } from '../../services/imageAssetCatalog';
import { mapImageAssetReferences } from '../../../shared/imageAssetIdentity';
import { prepareBackgroundAnimationSheets } from '../builders/BackgroundAnimationAssets';
import fs from 'fs';
import { prepareSharedBackgroundPalettes } from '../builders/sharedBackgroundPalette';
import { restoreSharedBackgroundTiles, prepareSharedBackgroundTiles } from '../builders/sharedBackgroundTiles';
import { prepareAffineBackgrounds, materializeAffineBackgrounds } from '../builders/AffineBackgroundAssets';
import { emitComposedScaleAssets } from '../builders/emitComposedScaleAssets';
import path from 'path';
import os from 'os';
import { spawn, type ChildProcess } from 'child_process';
import { fileURLToPath } from 'url';
import { GameConfig, ResourceFile, TranscodeOptions, TranscodeResult } from '../types/BuildTypes';
import TemplateBuilder from '../builders/TemplateBuilder';
import ResourceBuilder from '../builders/ResourceBuilder';
import AssetBuilder from '../builders/AssetBuilder';
import { prepareTransitionMasks } from '../builders/TransitionMasks';
import { transitionPresetDirectory } from '../../services/transitionPresetAssets';
import { toRuntimeResource, validateRuntimeReferences, type RuntimeResource } from '../types/RuntimeResources';
import { preparePrefabSpawns } from '../builders/PrefabSpawns';
import { collectRomAssetUsage } from '../builders/RomAssetUsage';
import { createRuntimeFeatureManifest, selectNativeRuntime } from '../builders/RuntimeFeatureManifest';
import { preparationFingerprint, restoreBuildPreparation, invalidateBuildPreparation, storeBuildPreparation } from '../builders/BuildPreparationCache';
import { BuildFileSnapshot } from '../builders/BuildFileSnapshot';
import { BuildTimings } from '../builders/BuildTimings';
import { dialogueFrameGraphicsPrefix } from '../../../shared/dialogueSkinAssets';

let activeAssetProcess: ChildProcess | null = null;
let activeAssetDone: Promise<void> | null = null;
let resolveActiveAssetDone: (() => void) | null = null;
let activeAssetCancelled = false;

/** Stops the asynchronous Butano asset-generation process, if one is running. */
export async function cancelActiveAssetGeneration(): Promise<boolean> {
  const proc = activeAssetProcess;
  const done = activeAssetDone;
  if (!proc || !proc.pid) return false;
  activeAssetCancelled = true;

  if (process.platform === 'win32') {
    await new Promise<void>((resolve) => {
      const taskkill = spawn('taskkill', ['/pid', String(proc.pid), '/t', '/f'], { windowsHide: true });
      taskkill.once('close', () => resolve());
      taskkill.once('error', () => resolve());
    });
  } else {
    proc.kill('SIGTERM');
  }

  await done;
  return true;
}
import { CppBuilder } from '../builders/CppBuilder';

// Obter o caminho do diretório atual
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isDev = process.env.ELECTRON_IS_DEV !== undefined
  ? Number.parseInt(process.env.ELECTRON_IS_DEV, 10) === 1
  : process.defaultApp === true;
const packageJsonPath = path.resolve(__dirname, '..', '..', '..', '..', 'package.json');
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));

/**
 * Transcode project resources into build directory using Butano template structure
 * Converts .gbasres files to C source, copies assets, and sets up the build environment
 *
 * @param options - Transcode configuration options
 * @returns Result indicating success/failure and paths to generated files
 */
export async function transcodeProject(options: TranscodeOptions): Promise<TranscodeResult> {
  const timings = new BuildTimings();
  let imageBuild: ImageBuild | undefined;
  let describeFailure = (error: unknown) => String(error);
  const checkCancelled = () => { if (options.shouldCancel?.()) throw Object.assign(new Error('Build cancelled'), { name: 'BuildCancelledError' }); };
  const progress = async (message: string, key: string, params?: Record<string, string | number>) => {
    await options.cancellation?.checkpoint();
    checkCancelled();
    timings.next(key);
    options.onProgress?.(`>> ${message}\n`, `compiler.${key}`, params);
  };
  try {
    await progress('Validando projeto e preparando transcodificação...', 'validate');
    console.log('..: transcodeProject starting with options:', {
      projectDir: options.projectDir,
      outputDir: options.outputDir,
      projectName: options.projectName,
      includeAssets: options.includeAssets,
    });

    // Validate project directory exists
    if (!fs.existsSync(options.projectDir)) {
      throw new Error(`Project directory not found: ${options.projectDir}`);
    }

    // Setup paths
    const projectDir = options.projectDir;
    const currentImages = imageProject(projectDir)?.takeBuild();
    const imageAssets = currentImages?.catalog ?? readImageAssetCatalog(projectDir);
    imageBuild = new ImageBuild(projectDir, imageAssets, currentImages);
    const outputDir = options.outputDir || path.join(os.tmpdir(), 'gba-studio-temp', 'gba-studio-build');
    const includeAssets = options.includeAssets !== false;

    // Get project name - try from options first, then from project file
    let projectName = options.projectName || path.basename(projectDir);
    projectName = await extractProjectName(projectDir, projectName);

    // Locate template and tools
    const localToolsRoot = path.resolve(__dirname, '..', '..', '..', '..', 'tools');
    const toolsRoot = isDev || fs.existsSync(localToolsRoot)
      ? localToolsRoot
      : path.join(process.resourcesPath, "bin", 'tools');
    const templateDir = path.join(toolsRoot , 'butano', 'template');

    // Validate template exists
    if (!fs.existsSync(templateDir)) {
      throw new Error(`Template directory not found: ${templateDir}`);
    }

    console.log('..: Using template from:', templateDir);
    
    // Valid path and clean if same project
    await progress('Preparando diretório de build e template...', 'template');
    const projectId = readProjectIdentity(projectDir);
    prepareBuildDir(options.markerProjectDir || projectDir, outputDir, projectId);
    const distribution = path.resolve(__dirname, '..', '..', '..');
    const projectTransitionDir = path.join(projectDir, 'assets', 'transitions');
    const transitionAssetDir = path.resolve(options.transitionAssetDir ?? projectTransitionDir);
    const resourceBuilder = new ResourceBuilder(outputDir, templateDir, options.cancellation);
    describeFailure = error => resourceBuilder.describeEventFailure(error);
    const readResources = async () => {
      const projectResourceDir = path.join(projectDir, 'project');
      await progress('Lendo recursos e preparando headers de cenas, scripts e configurações...', 'resources');
      const records = fs.existsSync(projectResourceDir) ? await resourceBuilder.processResourceFiles(projectResourceDir) : [];
      const files = records.map(file => file.jsonContent
        ? { ...file, jsonContent: mapImageAssetReferences(imageBuild!.remap(file.jsonContent), imageAssets, 'filename') } : file);
      preparePrefabSpawns(files);
      return collectRomAssetUsage(files);
    };
    // Linked files and in-memory edits may have changed without touching the project.
    // Capture them before accepting a cached build. Keep the flat-project fast path.
    const earlyUsage = includeAssets && imageBuild.needed ? await readResources() : undefined;
    if (earlyUsage) imageBuild.capture(earlyUsage, (image, source) => {
      options.onProgress?.('>> ' + image + ': ' + source + ' (embedded pixels)\n',
        'compiler.imageFallback', { image, source });
    }, checkCancelled);
    const signature = preparationFingerprint([
      path.join(projectDir, 'project'), path.join(projectDir, 'assets'),
      ...(transitionAssetDir === path.resolve(projectTransitionDir) ? [] : [transitionAssetDir]),
      ...fs.readdirSync(projectDir).filter(name => name.endsWith('.gbaproj')).map(name => path.join(projectDir, name)),
      templateDir, transitionPresetDirectory(), path.join(toolsRoot, 'butano', 'butano', 'tools'),
      path.join(distribution, 'main'), path.join(distribution, 'shared'),
      path.join(distribution, 'renderer', 'frontend', 'src', 'utils'),
      path.join(toolsRoot, '..', 'image-magick'), path.resolve(__dirname, '..', '..', '..', '..', 'bin', 'image-magick'), packageJsonPath,
      path.resolve(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'frontend', 'src', 'img'),
    ], { version: 5, images: imageBuild.signature, projectDir: projectId || path.resolve(projectDir), outputDir: path.resolve(outputDir), projectName, includeAssets, runtimeMode: options.runtimeMode, showStartupAnimation: options.showStartupAnimation !== false, python: process.env.PYTHON },
      path.join(outputDir, '.build-input-fingerprints.json'), projectId ? projectDir : undefined,
      earlyUsage ? location => imageBuild!.preparationInput(location) : undefined);
    const cachedPreparation = restoreBuildPreparation(outputDir, signature);
    if (cachedPreparation) {
      console.log('..: Reusing verified build preparation from disk; project inputs unchanged');
      timings.finish(outputDir, true);
      return cachedPreparation;
    }
    const stableFiles = new BuildFileSnapshot(outputDir);
    invalidateBuildPreparation(outputDir);

    // Initialize template builder
    const templateBuilder = new TemplateBuilder({
      templateDir: templateDir,
      buildDir: outputDir,
      romTitle: projectName.toUpperCase().slice(0, 12),
      romCode: 'GBAS',
    });

    // Initialize build directory from template
    await templateBuilder.initializeBuildDirectory({
      projectDir: projectDir,
      projectName: projectName,
      targetDir: outputDir,
      romTitle: projectName.toUpperCase().slice(0, 12),
      romCode: 'GBAS',
    }, { deferNativeFiles: true });

    restoreAutomaticBackgrounds(outputDir);
    console.log('..: Template build directory initialized');

    const gameConfig: GameConfig = {
      projectName: projectName,
      authorName: 'GBA Studio',
      version: packageJson.version || '1.0.0',
      useThreads: false,  // Can be made configurable from FE later
      useAudio: true,     // Include audio support by default
      useGraphics: true,  // Include graphics support by default
    };

    const assetUsage = earlyUsage ?? await readResources();
    let resourceFiles = assetUsage.resources;
    prepareBackgroundAnimationSheets(resourceFiles);

    // Copy assets if enabled
    let assetStats = { copiedCount: 0, skippedCount: 0 };
    const assetBuilder = new AssetBuilder(path.resolve(__dirname, '..', '..', '..'), outputDir, undefined, options.cancellation);
    if (includeAssets) {
      await progress('Convertendo imagens e preparando assets de áudio...', 'assets');
      const projectAssetsDir = path.join(projectDir, 'assets');

      // Missing defaults belong to preparation, never to the saved project.
      const defaultUiDir = toolsRoot === localToolsRoot
        ? path.resolve(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'frontend', 'src', 'img')
        : path.join(process.resourcesPath, 'bin', 'ui');

      assetStats = await assetBuilder.copyAssets(projectAssetsDir, resourceFiles, {
        usage: assetUsage,
        images: imageBuild.materialize(checkCancelled),
        overwrite: true,
        preserveStructure: false,
        onProgress: (message, key, name) => { checkCancelled(); options.onProgress?.(message, `compiler.${key}`, { name }); },
      });
      console.log('..: Copied', assetStats.copiedCount, 'assets');
      resourceBuilder.musicSymbols = assetBuilder.musicSymbols;
      resourceBuilder.soundSymbols = assetBuilder.soundSymbols;
      const trackerProjects = assetBuilder.materializeTrackerProjects(path.join(projectDir, 'project', 'musics'), assetUsage.music);
      assetBuilder.retireUnusedRomAudio(assetUsage);
      assetStats.copiedCount += trackerProjects;
      if (trackerProjects) await progress(`Preparando ${trackerProjects} música(s) .gbatracker para Butano...`, 'assets');
      // Editor and runtime defaults share src/img; packaged builds include those same files in bin/ui.
      const projectSettings = resourceFiles.find(file => file.jsonContent?._resourceType === 'settings')?.jsonContent;
      await assetBuilder.prepareUiDefaults([defaultUiDir], projectSettings);
      const graphicsDir = path.join(templateBuilder.getProjectBuildDir(), 'graphics');
      const defaultFrame = path.join(defaultUiDir, 'frame.png');
      if (!fs.existsSync(defaultFrame)) throw new Error('Default UI asset not found: frame.png');
      fs.copyFileSync(defaultFrame, path.join(graphicsDir, 'common_frame_original.png'));
      await assetBuilder.materializeOriginalUiCursor([defaultUiDir]);
      assetBuilder.materializeDialoguePauseIndicator(assetUsage.paginateDialogue);
      await progress('Gerando fontes e imagens de diálogo...', 'fonts');
      await assetBuilder.applyFontOverrides(projectAssetsDir, projectSettings);
      await assetBuilder.materializeDialogueFrame('common_frame_original.png', 'dialogue_frame_original');
      await assetBuilder.materializeDialogueFrame(projectSettings?.uiFrameImage || 'common_frame.png');
      const framePrefixes = new Set<string>();
      for (const filename of assetUsage.dialogueFrames) {
        const prefix = dialogueFrameGraphicsPrefix(filename);
        framePrefixes.add(prefix);
        await assetBuilder.materializeDialogueFrame(filename, prefix);
      }
      assetBuilder.retireUnusedDialogueFrames(framePrefixes);
      await progress('Gerando imagens das camadas e aplicando edições de tiles...', 'layers');
      const derivedResources = await assetBuilder.materializeTileLayerEdits(resourceFiles, options.parallel);
      resourceFiles.push(...derivedResources.map(jsonContent => ({ resourceName: '', resourceType: 'gbasres', headerContent: Buffer.alloc(0), jsonContent })));
      if (derivedResources.length) console.log('..: Materialized', derivedResources.length, 'edited background layer(s)');
    }

    // Event generated effects are static, build-time PCM assets: Maxmod loads
    // them from the soundbank just like authored WAV files.
    const generatedSoundCount = resourceBuilder.prepareGeneratedEventSounds(
      resourceFiles,
      path.join(templateBuilder.getProjectBuildDir(), 'audio'),
    );
    if (generatedSoundCount) await progress(`Gerando ${generatedSoundCount} efeito(s) sonoro(s) dos eventos...`, 'audio');
    const projectSfxCount = resourceBuilder.prepareProjectSfxSounds(
      resourceFiles,
      path.join(projectDir, 'project', 'sounds'),
      path.join(templateBuilder.getProjectBuildDir(), 'audio'),
    );
    if (projectSfxCount) await progress(`Preparando ${projectSfxCount} projeto(s) .gbasfx para Butano...`, 'audio');

    const animationSheets = await assetBuilder.materializeBackgroundAnimations(resourceFiles, path.join(projectDir, 'assets'));
    resourceFiles.push(...animationSheets.map(jsonContent => ({ resourceName: '', resourceType: 'gbasres', headerContent: Buffer.alloc(0), jsonContent })));

    const affineBackgroundPlans = prepareAffineBackgrounds(resourceFiles, path.join(outputDir, 'graphics'));
    const preparedResources = resourceFiles.map(file => toRuntimeResource(file.jsonContent)).filter((resource): resource is RuntimeResource => resource !== null);
    validateRuntimeReferences(preparedResources);
    for (const resource of preparedResources) {
      if (resource._resourceType !== 'background' && resource._resourceType !== 'sprite') continue;
      const graphic = path.join(outputDir, 'graphics', resource.graphicsName);
      if (!assetBuilder.hasPreparedGraphic(resource.graphicsName) || !fs.existsSync(graphic + '.bmp') || !fs.existsSync(graphic + '.json')) {
        throw new Error(`${resource._resourceType} ${resource.id}: materialized graphic not found (${resource.graphicsName}.bmp)`);
      }
    }

    // Only verified current inputs may seed packing; old output files are not
    // evidence that a resource was prepared in this build.
    const automaticBackgrounds = prepareAutomaticBackgrounds(resourceFiles, outputDir, assetBuilder.getTileAnimationPlans());
    prepareSharedBackgroundPalettes(resourceFiles, path.join(outputDir, 'graphics'));

    // Resolve composed image cells against Butano's optimized tile table before
    // projecting editor recipes to runtime resources and emitting their headers.
    const buildDir = templateBuilder.getProjectBuildDir();
    const outputBuildDir = templateBuilder.getOutputBuildDir();
    restoreSharedBackgroundTiles(outputBuildDir);
    stableFiles.restore(['graphics', 'audio', 'dmg_audio', 'common']);
    if (fs.existsSync(buildDir)) {
      await progress('Gerando gráficos, áudio e headers do Butano...', 'butano');
      await generateButanoAssetHeaders(buildDir, outputBuildDir, toolsRoot, options.onProgress, options.cancellation);
      assetBuilder.finalizeTileAnimations(resourceFiles, outputBuildDir, automaticBackgrounds.handledAnimations);
      materializeAffineBackgrounds(affineBackgroundPlans, outputBuildDir);
      prepareSharedBackgroundTiles(resourceFiles, outputBuildDir, new Set(automaticBackgrounds.scenes.flatMap(item => item.names)));
      emitAutomaticBackgrounds(automaticBackgrounds, outputBuildDir);
    }

    // Preparation (including all parallel layer jobs) is complete. Emit once.
    await progress('Atualizando headers com os frames e imagens gerados...', 'updateHeaders');
    for (const file of resourceFiles) {
      const scene = file.jsonContent as any;
      if (scene?._resourceType !== 'scene' || !Array.isArray(scene.tileAnimations)) continue;
      for (const [index, animation] of scene.tileAnimations.entries()) {
        const layerId = Number.isInteger(Number(animation?.layerId)) ? Math.max(0, Math.min(3, Math.trunc(Number(animation.layerId)))) : 0;
        const layer = (Array.isArray(scene.backgrounds) ? scene.backgrounds : []).find((candidate: any) => Number(candidate?.layerId) === layerId);
        if (!layer?.backgroundId) console.warn(`..: Ignoring tile animation ${animation?.name || animation?.id || index} in scene ${scene.name || scene.id}: layer ${layerId} has no background`);
      }
    }
    const runtimeResources = resourceFiles.map(file => toRuntimeResource(file.jsonContent)).filter((resource): resource is RuntimeResource => resource !== null);
    validateRuntimeReferences(runtimeResources);
    const selection = selectNativeRuntime(createRuntimeFeatureManifest(runtimeResources, options.runtimeMode));
    const startupFlag = `#define GBA_STUDIO_SHOW_STARTUP_ANIMATION ${options.showStartupAnimation === false ? 0 : 1}`;
    const featureHeader = selection.featureHeader.replace('#endif\n', `${startupFlag}\n#endif\n`);
    templateBuilder.copyNativeRuntime(selection.manifest, featureHeader);
    resourceBuilder.transitionMasks = await prepareTransitionMasks(runtimeResources, transitionAssetDir, path.join(outputDir, 'src', 'transition_masks.cpp'), assetBuilder);
    if (resourceBuilder.transitionMasks.size === 0) {
      for (const extension of ['.o', '.d']) fs.rmSync(path.join(outputBuildDir, 'transition_masks' + extension), { force: true });
    }
    emitComposedScaleAssets(runtimeResources, buildDir);
    fs.writeFileSync(path.join(outputDir, 'runtime-feature-manifest.json'), JSON.stringify(selection.manifest, null, 2) + '\n');
    const runtimeFiles = runtimeResources.map(resource => resourceBuilder.processRuntimeResource(resource));
    resourceFiles = runtimeFiles;
    await resourceBuilder.writeScriptSourceMap();
    // The registry must be emitted after derived layer resources have been added.
    await progress('Preparando headers de recursos e registro do projeto...', 'registry');
    await resourceBuilder.writeResourceHeader(runtimeFiles);
    await resourceBuilder.generateResourceRegistryClass(runtimeFiles, gameConfig);

    await progress('Validando referências de animações e músicas...', 'references');
    resourceBuilder.validateTileAnimationReferences(resourceFiles, outputBuildDir);
    resourceBuilder.validateMusicReferences(resourceFiles, outputBuildDir);

    let graphicHeaderGeneratedByButano: string[] = [];
    if (fs.existsSync(outputBuildDir)) {
      await progress('Preparando header de itens gráficos...', 'graphicsHeader');
      graphicHeaderGeneratedByButano = await resourceBuilder.writeGraphicsHeader(outputBuildDir);
    }

    // Generate C++ base project structure using CppBuilder
    const cppBuilder = new CppBuilder(outputDir, templateDir, graphicHeaderGeneratedByButano);
    await progress('Gerando código C++ e preparando compilação da ROM...', 'cpp');
    await cppBuilder.generateProjectStructure(gameConfig, selection.manifest.sourceFiles);
    configureBackgroundTileUploads(outputDir, automaticBackgrounds.maxUploads);
    stableFiles.restore();
    console.log('..: Generated C++ project structure with base Game class and managers');

    console.log('..: Transcode completed successfully');
    console.log('  - Output directory:', outputDir);
    console.log('  - Native source files:', selection.manifest.sourceFiles.length);
    console.log('  - Resource headers:', resourceFiles.length);
    console.log('  - Assets copied:', assetStats.copiedCount);

    const result: TranscodeResult = {
      success: true,
      message: '>> Transcode complete',
      outputDir: outputDir,
      buildDir: outputDir,
      sourceFiles: selection.manifest.sourceFiles.map(file => path.join(outputDir, file)),
    };
    await options.cancellation?.checkpoint();
    checkCancelled();
    storeBuildPreparation(outputDir, signature, result);
    timings.finish(outputDir, false);
    return result;
  } catch (err) {
    if (options.shouldCancel?.()) return { success: false, message: 'Build cancelled', outputDir: options.outputDir };
    console.error('..: transcodeProject error:', err);
    return {
      success: false,
      message: describeFailure(err),
      outputDir: options.outputDir,
    };
  } finally {
    imageBuild?.cleanup();
  }
}

/**
 * Extract project name from project configuration files
 * @param projectDir - The original project directory
 * @param defaultName - Default name to use if no project name is found
 * @returns The extracted project name or the default name
 */
async function extractProjectName(projectDir: string, defaultName: string): Promise<string> {
  const candidateDirs = [projectDir, path.join(projectDir, 'project')].filter(Boolean);

  for (const candidateDir of candidateDirs) {
    if (!fs.existsSync(candidateDir)) {
      continue;
    }

    try {
      const files = fs.readdirSync(candidateDir);
      for (const f of files) {
        if (!f.endsWith('.gbaproj') && !f.endsWith('.gbasres')) {
          continue;
        }

        try {
          const filePath = path.join(candidateDir, f);
          const content = fs.readFileSync(filePath, 'utf8');
          const obj = JSON.parse(content);
          if (obj._resourceType === 'project' && obj.name) {
            return obj.name;
          }
        } catch (e) {
          // ignore parse errors, continue searching
        }
      }
    } catch (e) {
      console.warn('..: Could not inspect project configuration directory:', candidateDir, e);
    }
  }

  return defaultName;
}

/**
 * Overload for backward compatibility - accepts projectDir string instead of options
 * @param projectDir - The original project directory
 * @returns Result indicating success/failure and paths to generated files
 */
export async function transcodeProjectLegacy(projectDir: string): Promise<any> {
  const result = await transcodeProject({
    projectDir: projectDir,
    includeAssets: true,
  });

  // Return legacy format for compatibility
  return {
    success: result.success,
    message: result.message,
    tempBuild: result.outputDir,
  };
}

/**
 * Resolve the executable path for a given tool, checking environment variables and system PATH
 * @param toolName - The name of the tool to resolve (e.g., 'grit', 'mmutil')
 * @returns The resolved path to the executable, or the tool name if not found
 */
function resolveToolExecutable(toolName: string): string {
  const executableName = process.platform === 'win32' ? `${toolName}.exe` : toolName;
  checkDevkitPro();
  return path.join(process.env.DEVKITPRO!, 'tools', 'bin', executableName);
}

/**
 * This function generates the Butano asset headers by invoking the Butano asset tool.
 * It ensures that the necessary directories exist and handles the execution of the tool.
 * @param buildDir - The build directory where the Butano asset headers will be generated
 * @param outputBuildDir - The output build directory where the generated headers will be placed 
 * @param toolsRoot - The toolsRoot directory where have the butano tools
 * @returns 
 */
async function generateButanoAssetHeaders(buildDir: string, outputBuildDir: string, toolsRoot: string, onProgress?: (message: string) => void, cancellation?: BuildCancellation): Promise<void> {
  const assetToolPath = path.join(toolsRoot, 'butano', 'butano', 'tools', 'butano_assets_tool.py');
  const graphicsDir = path.join(buildDir, 'graphics');
  const audioDir = path.join(buildDir, 'audio');
  const dmgAudioDir = path.join(buildDir, 'dmg_audio');

  if (!fs.existsSync(assetToolPath)) {
    console.warn('..: Butano asset tool not found, skipping asset generation:', assetToolPath);
    return;
  }

  // Asset ownership caches retire removed inputs. Keep generated headers,
  // dependency files and objects here so Butano can rebuild only changed inputs.

  for (const dir of [outputBuildDir, buildDir, graphicsDir, audioDir, dmgAudioDir]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const gritExecutable = resolveToolExecutable('grit');
  const audioToolExecutable = resolveToolExecutable('mmutil');
  const pythonExecutable = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

  const args = [
    '-u', '-B', assetToolPath,
    '--grit', gritExecutable,
    // Match Make's relative paths: Butano stores path strings in its audio
    // manifest, so absolute paths would rebuild the soundbank again in Make.
    '--audio', 'audio',
    '--audio_backend', 'maxmod',
    '--audio_tool', audioToolExecutable,
    '--dmg_audio', 'dmg_audio',
    '--dmg_audio_backend', 'default',
    // Match the Makefile. Leaving common/graphics to Make would capture
    // last build's font headers in the preparation cache after a glyph edit.
    '--graphics', 'graphics common/graphics build/graphics',
    '--build', outputBuildDir,
  ];

  await cancellation?.checkpoint();
  const exitCode = await new Promise<number>((resolve, reject) => {
    const proc = spawn(pythonExecutable, args, {
      cwd: buildDir,
      env: process.env,
      windowsHide: true,
      stdio: 'pipe',
    });
    cancellation?.track(proc);
    activeAssetProcess = proc;
    activeAssetCancelled = false;
    activeAssetDone = new Promise<void>((done) => { resolveActiveAssetDone = done; });
    proc.stdout?.on('data', (data) => { const message = data.toString(); console.log(message); onProgress?.(message); });
    proc.stderr?.on('data', (data) => { const message = data.toString(); console.warn(message); onProgress?.(message); });
    // Always settle on close, after all stdio and child handles are released.
    proc.once('error', error => console.warn('Asset process failed:', error));
    proc.once('close', (code) => {
      activeAssetProcess = null;
      resolveActiveAssetDone?.();
      resolveActiveAssetDone = null;
      activeAssetDone = null;
      resolve(code ?? 1);
    });
  });

  if (activeAssetCancelled) throw Object.assign(new Error('Build cancelled'), { name: 'BuildCancelledError' });
  if (exitCode !== 0) {
    throw new Error(`Butano asset generation failed with exit code ${exitCode}.`);
  }

  console.log('..: Butano asset generation completed for:', buildDir);
}

/**
 * Function validate if is the same project
 * @param projectDir - The original project directory
 * @param outputDir - The output build directory
 * @returns void
 * 
 * This function checks if the output directory already exists and if it corresponds to the same project.
 * If it is a different project, it will clean the output directory before proceeding.
 */
function prepareBuildDir(projectDir: string, outputDir: string, projectId?: string) {
  const markerFile = path.join(outputDir, '.project.json');

  // Se já existe buildDir, validar se é do mesmo projeto
  if (fs.existsSync(outputDir)) {
    let sameProject = false;

    if (fs.existsSync(markerFile)) {
      try {
        const marker = JSON.parse(fs.readFileSync(markerFile, 'utf8'));
        if ((projectId ? marker.projectId === projectId : !marker.projectId && marker.projectDir === projectDir) && marker.cacheVersion === 1) {
          sameProject = true;
          if (fs.existsSync(path.join(projectDir, 'assets'))) {
            for (const name of ['.asset-copy-cache.json', '.generated-graphics-cache.json']) {
              const cache = JSON.parse(fs.readFileSync(path.join(outputDir, name), 'utf8'));
              if (cache.version !== 1 || !cache.entries || typeof cache.entries !== 'object') sameProject = false;
            }
          }
        }
      } catch {
        // Missing/corrupt ownership manifests require a safe cold build.
        sameProject = false;
      }
    }

    if (!sameProject) {
      // só limpa se for outro projeto
      // Clean and prepare output directory (retry on EBUSY)
      if (fs.existsSync(outputDir)) {
        const maxRetries = 5;
        let attempt = 0;
        while (fs.existsSync(outputDir) && attempt < maxRetries) {
          try {
            fs.rmSync(outputDir, { recursive: true, force: true });
            break;
          } catch (e: any) {
            attempt++;
            if (e && e.code === 'EBUSY') {
              console.warn(`..: EBUSY removing outputDir, retrying (${attempt}/${maxRetries})`);
              // wait a bit
              Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
              continue;
            }
            // Non-EBUSY error -> rethrow
            throw e;
          }
        }

        fs.mkdirSync(outputDir, { recursive: true });
      }
    }
  } else {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Atualiza marcador
  const marker = JSON.stringify({ cacheVersion: 1, projectId, projectDir }, null, 2);
  if (!fs.existsSync(markerFile) || fs.readFileSync(markerFile, 'utf8') !== marker) fs.writeFileSync(markerFile, marker);
}

function checkDevkitPro() {
  const devkitPro = process.env.DEVKITPRO;
  const devkitArm = process.env.DEVKITARM;

  if (!devkitPro || !devkitArm) {
    throw new Error("DevkitPro não encontrado. Instale e configure DEVKITPRO/DEVKITARM.");
  }

  const gccPath = path.join(devkitArm, 'bin', process.platform === 'win32' ? 'arm-none-eabi-gcc.exe' : 'arm-none-eabi-gcc');
  if (!fs.existsSync(gccPath)) {
    throw new Error("arm-none-eabi-gcc não encontrado. Verifique a instalação do DevkitPro.");
  }
}

export default transcodeProject;
