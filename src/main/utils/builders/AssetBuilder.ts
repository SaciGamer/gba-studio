import { BuildCancellation, managedExecFile } from '../../services/BuildCancellation';
import { readProjectIdentity } from '../../services/projectIdentity';
import { DEFAULT_PALETTES } from '../../../shared/defaultPalettes';
import { EXTENDED_FONT_GLYPH_COUNT, LEGACY_FONT_GLYPH_COUNT, mappedFontFallbackRows, PORTUGUESE_FONT_GLYPH_COUNT } from '../../../shared/mappedFontGlyphs';
/**
 * Asset Builder - manages project assets (graphics, audio, etc.)
 * Copies and organizes assets into the build directory structure
 */

import fs from 'fs';
import { retireBuildGraphic } from './RetireBuildGraphic';
import path from 'path';
import crypto from 'node:crypto';
import { execFile } from "child_process";
import { promisify } from "util";
import { materializeSpriteCanvas } from './SpriteCanvasBuilder';
import { fitRegularBgBmp, regularBgDimensions } from './regularBgDimensions';
import { indexedTransparency, indexedPixelIndices, indexedPalette, encodeSpriteBmp } from './spriteCanvasPixels';
import { JsonResourceDefault, ResourceFile } from '../types/BuildTypes';
import { runBuildJobs } from './runBuildJobs';
import { flattenItInstrumentModeForBuild } from '../../../shared/trackerItBuildCompatibility';
import { readTrackerProjectDescriptor, readTrackerProjectForBuild, musicAssetSymbol } from './TrackerProjectPackage';
import { animatedImageSource, type RomAssetUsage } from './RomAssetUsage';
import { exportMusicComposition } from '../../../renderer/frontend/src/utils/trackerCompositionExport';
import { isMusicCompositionDocument } from '../../../renderer/frontend/src/utils/trackerComposition';
import { materializeBackgroundAnimations } from './BackgroundAnimationAssets';
import { finalizeTileAnimationAssets, type TileAnimationAssetPlan } from './TileAnimationAssets';
import { encodeSlotPalettePixels } from './SlotPalettePixels';
import { IMAGE_PALETTE_FOLDERS, normalizeImagePaletteTreatment, type ImagePaletteTreatment } from '../../../shared/imagePaletteTreatment';
import { imageAssetSymbol, type ImageAssetIdentity } from '../../../shared/imageAssetIdentity';
import { prepareTreatedImage } from './treatedImagePalette';
import { writeBuildFileIfChanged } from './WriteBuildFile';
import { DiskAssetCache, assetConverterSignature } from './DiskAssetCache';
import { isTrackerMusic, readAudioAssets } from '../../services/audioAssetCatalog';



// AssetBuilder is also used by build verification outside Electron.  Its tool
// lookup needs the same answer as electron-is-dev without requiring Electron
// merely to load this file.
const isDev = process.env.ELECTRON_IS_DEV !== undefined
  ? Number.parseInt(process.env.ELECTRON_IS_DEV, 10) === 1
  : process.defaultApp === true;

export interface AssetCopyOptions {
  onProgress?: (message: string, key: string, name: string) => void;
  overwrite?: boolean;
  preserveStructure?: boolean;
  verbose?: boolean;
  usage?: RomAssetUsage;
}

export class AssetBuilder {
  private readonly execFileAsync: ReturnType<typeof managedExecFile>;
  private sourceAssetDir: string | undefined;
  private buildDir: string;
  private __dirname: string;
  private readonly magickPath?: string;
  private readonly paletteSourceIndices = new Map<string, { width: number; indices: Uint8Array }>();
  private readonly tilesetSourcePaths = new Map<string, string>();
  private readonly backgroundSourcePaths = new Map<string, string>();
  private readonly preparedGraphics = new Set<string>();
  public readonly musicSymbols = new Map<string, string>();
  public readonly soundSymbols = new Map<string, string>();
  private tileAnimationPlans: TileAnimationAssetPlan[] = [];
  public getTileAnimationPlans(): TileAnimationAssetPlan[] { return this.tileAnimationPlans; }
  public finalizeTileAnimations(resources: ResourceFile[], buildDir: string, handled = new Set<string>()): void {
    finalizeTileAnimationAssets(this.tileAnimationPlans.filter(plan => !handled.has(plan.graphic)), resources, buildDir);
  }
  public hasPreparedGraphic(name: string): boolean { return this.preparedGraphics.has(name); }
  public async materializeBackgroundAnimations(resources: ResourceFile[], assetsDir: string): Promise<JsonResourceDefault[]> {
    const frames = await materializeBackgroundAnimations(resources, assetsDir, this.getGraphicsDir(), this.getMagickPath(), this.cancellation);
    for (const frame of frames) this.preparedGraphics.add(path.parse(String(frame.filename)).name);
    return frames;
  }

  constructor(dirname: string, buildDir: string, magickPath?: string, private cancellation?: BuildCancellation) {
    this.execFileAsync = managedExecFile(cancellation);
    this.__dirname = dirname;
    this.buildDir = buildDir;
    this.magickPath = magickPath;
  }

  /** Prepare reserved common defaults without shadowing project UI assets. */
  public async prepareUiDefaults(defaultDirs: string[], settings?: Pick<JsonResourceDefault, 'uiCursorImage' | 'uiFrameImage'>): Promise<void> {
    for (const filename of ['cursor.png', 'frame.png']) {
      const bmp = this.toBmpFilename(`common_${filename}`);
      const selected = (filename === 'frame.png' ? settings?.uiFrameImage : settings?.uiCursorImage) || `common_${filename}`;
      if (this.toBmpFilename(selected) !== bmp) {
        // Retire generated defaults left by an earlier build in the same directory.
        for (const name of [bmp, bmp.replace(/\.bmp$/, '.json')]) {
          const target = path.join(this.getGraphicsDir(), name);
          if (fs.existsSync(target)) fs.unlinkSync(target);
        }
        this.preparedGraphics.delete(path.parse(bmp).name);
        retireBuildGraphic(this.buildDir, path.parse(bmp).name);
        continue;
      }
      const source = defaultDirs.map(directory => path.join(directory, filename)).find(candidate => fs.existsSync(candidate));
      if (!source) throw new Error(`Default UI asset not found: ${filename}`);
      const image = await this.readGraphicRgba(source, true);
      const frame = filename === 'frame.png';
      const width = frame ? 32 : image.width;
      const height = frame ? 32 : image.height;
      // The common frame is a 24x24 nine-slice. Repeat the middle cells to
      // make a legal 32x32 GBA sprite without stretching its 8px borders.
      const rgba = new Uint8Array(width * height * 4);
      const coordinate = (value: number, size: number) => value < 8 ? value : value >= 24 ? size - 8 + value - 24 : 8 + (value - 8) % (size - 16);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const sourceX = frame ? coordinate(x, image.width) : x;
        const sourceY = frame ? coordinate(y, image.height) : y;
        const offset = (sourceY * image.width + sourceX) * 4;
        rgba.set(image.rgba.subarray(offset, offset + 4), (y * width + x) * 4);
      }
      fs.mkdirSync(this.getGraphicsDir(), { recursive: true });
      fs.writeFileSync(path.join(this.getGraphicsDir(), bmp), encodeSpriteBmp(rgba, width, height, indexedPalette(fs.readFileSync(source))));
      fs.writeFileSync(path.join(this.getGraphicsDir(), bmp.replace(/\.bmp$/, '.json')), JSON.stringify({ type: 'sprite', width, height }, null, 2));
      this.preparedGraphics.add(path.parse(bmp).name);
    }
  }

  public async materializeOriginalUiCursor(defaultDirs: string[]): Promise<void> {
    const source = defaultDirs.map(directory => path.join(directory, 'cursor.png')).find(candidate => fs.existsSync(candidate));
    if (!source) throw new Error('Default UI asset not found: cursor.png');
    const image = await this.readGraphicRgba(source, true);
    const graphicsDir = this.getGraphicsDir();
    fs.mkdirSync(graphicsDir, { recursive: true });
    fs.writeFileSync(path.join(graphicsDir, 'common_cursor_original.bmp'), encodeSpriteBmp(image.rgba, image.width, image.height, indexedPalette(fs.readFileSync(source))));
    fs.writeFileSync(path.join(graphicsDir, 'common_cursor_original.json'), JSON.stringify({ type: 'sprite', width: image.width, height: image.height }, null, 2));
    this.preparedGraphics.add('common_cursor_original');
  }

  public materializeDialoguePauseIndicator(enabled = true): void {
    const name = 'common_dialogue_pause';
    const graphics = this.getGraphicsDir();
    if (!enabled) {
      for (const extension of ['.bmp', '.json']) fs.rmSync(path.join(graphics, name + extension), { force: true });
      retireBuildGraphic(this.buildDir, name);
      this.preparedGraphics.delete(name);
      return;
    }
    const rgba = new Uint8Array(16 * 16 * 4);
    const arrow = ['   ####   ', '   #oo#   ', '####oo####', '#oooooooo#', ' #oooooo# ', '  #oooo#  ', '   #oo#   ', '    ##    '];
    arrow.forEach((row, y) => Array.from(row).forEach((pixel, x) => {
      if (pixel === ' ') return;
      const color = pixel === '#' ? 24 : 255;
      rgba.set([color, color, color, 255], ((y + 4) * 16 + x + 3) * 4);
    }));
    fs.mkdirSync(graphics, { recursive: true });
    writeBuildFileIfChanged(path.join(graphics, name + '.bmp'), encodeSpriteBmp(rgba, 16, 16));
    writeBuildFileIfChanged(path.join(graphics, name + '.json'), '{"type":"sprite","width":16,"height":16}');
    this.preparedGraphics.add(name);
  }

  /**
   * Copy all assets from project to build directory
   */
  public async copyAssets(
    sourceAssetDir: string,
    resourceFiles: ResourceFile[],
    options: AssetCopyOptions = {}
  ): Promise<{ copiedCount: number; skippedCount: number }> {
    const { overwrite = true, preserveStructure = true, verbose = false, usage } = options;
    this.preparedGraphics.clear();
    this.musicSymbols.clear();
    this.soundSymbols.clear();
    this.sourceAssetDir = sourceAssetDir;
    this.tilesetSourcePaths.clear();
    this.backgroundSourcePaths.clear();
    const hasSourceAssets = fs.existsSync(sourceAssetDir);
    if (!hasSourceAssets && !usage) {
      console.warn('..: Asset directory not found:', sourceAssetDir);
      return { copiedCount: 0, skippedCount: 0 };
    }

    // Builds for the same project reuse their output directory. Remove legacy
    // tileset graphics left by older builds so Butano cannot compile them.
    this.removeLegacyTilesetGraphics();

    // Remove old spellings before copying. On Windows, writing "theme.wav"
    // over "Theme.WAV" keeps the old directory entry that Butano rejects.
    const audioDir = this.getAudioDir();
    const retireLegacyAudio = (directory: string) => {
      if (!fs.existsSync(directory)) return;
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const filename = path.join(directory, entry.name);
        if (entry.isDirectory()) retireLegacyAudio(filename);
        else if (entry.isFile() && /\.(wav|mp3|ogg|mod|xm|s3m|it|json)$/i.test(entry.name)) {
          const { name, ext } = path.parse(entry.name);
          if (entry.name !== musicAssetSymbol(name) + ext.toLowerCase()) fs.unlinkSync(filename);
        }
      }
    };
    retireLegacyAudio(audioDir);
    const audioSources = new Map<string, string>();
    const audioIds = new Map((['musics', 'sounds'] as const).flatMap(folder =>
      readAudioAssets(path.dirname(sourceAssetDir), folder).map(asset => [asset.path, asset.id] as const)));
    const musicNames = new Set([...usage?.music ?? []].map(musicAssetSymbol));
    const soundNames = new Set([...usage?.sounds ?? []].map(musicAssetSymbol));

    let copiedCount = 0;
    let skippedCount = 0;
    const toolSignature = assetConverterSignature('asset-conversion-v2', this.getMagickPath());
    const projectScope = readProjectIdentity(path.dirname(sourceAssetDir)) || path.resolve(sourceAssetDir);
    const assetCache = new DiskAssetCache(this.buildDir, '.asset-copy-cache.json', projectScope, toolSignature);
    const spriteCache = new DiskAssetCache(this.buildDir, '.generated-graphics-cache.json', projectScope, toolSignature + ':sprite-canvas-v3');
    const spriteSources: Array<{ folder: string; filename: string; path: string }> = [];
    const animatedImages = new Set(resourceFiles.map(file => animatedImageSource(file.jsonContent))
      .filter(asset => asset !== undefined).map(asset => `${asset.folder}/${asset.symbol}`));
    const staticDialogueFrames = new Set([...usage?.dialogueFrames ?? []].map(imageAssetSymbol));
    for (const { jsonContent } of resourceFiles) {
      if (jsonContent?._resourceType === 'settings' && jsonContent.uiFrameImage) {
        staticDialogueFrames.add(imageAssetSymbol(jsonContent.uiFrameImage));
      }
    }
    // Source sheets are editor inputs, like tilesets. Clear legacy copied
    // sheets before rebuilding other categories that may share a basename.
    const spriteDir = path.join(sourceAssetDir, 'sprites');
    const staleNames = new Set<string>();
    const scanSprites = (directory: string) => {
      if (!fs.existsSync(directory)) return;
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const filename = path.join(directory, entry.name);
        if (entry.isDirectory()) scanSprites(filename);
        else if (entry.isFile() && /\.(png|bmp|gif|jpe?g)$/i.test(entry.name)) staleNames.add(path.parse(this.sanitizeFilename(entry.name)).name);
      }
    };
    scanSprites(spriteDir);
    const graphicsDir = path.join(this.buildDir, 'graphics');
    if (fs.existsSync(graphicsDir)) for (const entry of fs.readdirSync(graphicsDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const stem = path.parse(entry.name).name;
      if (staleNames.has(stem) && /\.(png|bmp|gif|jpe?g|json)$/i.test(entry.name)) fs.unlinkSync(path.join(graphicsDir, entry.name));
    }
    const generatedDir = path.join(this.buildDir, 'build');
    if (fs.existsSync(generatedDir)) for (const entry of fs.readdirSync(generatedDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      if ([...staleNames].some(stem => entry.name === `bn_sprite_items_${stem}.h` || entry.name.startsWith(`${stem}_bn_gfx.`))) fs.unlinkSync(path.join(generatedDir, entry.name));
    }

    const imageTreatments = new Map<string, ImagePaletteTreatment>(resourceFiles.flatMap(file => {
      if (file.jsonContent?._resourceType !== 'image-asset') return [];
      const asset = file.jsonContent as unknown as ImageAssetIdentity;
      if (!asset.paletteTreatment) return [];
      return [[`${asset.folder}/${asset.sourceFilename ?? asset.filename}`, normalizeImagePaletteTreatment(asset.paletteTreatment)] as const];
    }));
    const walk = async (dir: string, relativeBase: string, resourceFiles: ResourceFile[]) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });

      for (const entry of entries) {
        await this.cancellation?.checkpoint();
        const sourcePath = path.join(dir, entry.name);
        const relativePath = path.join(relativeBase, entry.name);

        if (entry.isDirectory()) {
          // The launcher uses cartridge covers. The transition compiler reads
          // only masks referenced by emitted events.
          if (!relativeBase && ['cartridge', 'transitions'].includes(entry.name.toLowerCase())) {
            continue;
          }
          // Recursively process subdirectories
          await walk(sourcePath, relativePath, resourceFiles);
        } else if (entry.isFile()) {
          if (entry.name.startsWith('.') && entry.name.endsWith('.music-id')) continue;
          const assetCategory = relativeBase.toLowerCase().replace(/\\/g, '/').split('/')[0];
          const ext = path.extname(sourcePath).toLowerCase();
          // WAV music sources belong to the XM converter, not the Maxmod sound bank.
          if ((ext === '.wav' && assetCategory !== 'sounds') || (ext === '.mp3' && assetCategory === 'musics')) {
            skippedCount++;
            continue;
          }

          // Sanitize filename for graphics to satisfy Butano tools (must start with lowercase and allowed chars)
          let filename = entry.name;
          if (['.png', '.bmp', '.gif', '.jpg', '.jpeg'].includes(ext)) {
            filename = this.sanitizeFilename(entry.name);
          }

          const isTrackerModule = isTrackerMusic(entry.name);
          if (isTrackerModule || ['.wav', '.mp3', '.ogg'].includes(ext)) {
            const symbol = musicAssetSymbol(path.parse(entry.name).name);
            const id = audioIds.get(`assets/${relativePath.replace(/\\/g, '/')}`);
            if (usage) {
              const references = isTrackerModule ? usage.music : usage.sounds;
              const names = isTrackerModule ? musicNames : soundNames;
              if ((!isTrackerModule && ext !== '.wav') || (!references.has(id ?? '') && !names.has(symbol))) continue;
            }
            if (id) {
              if (isTrackerModule) this.musicSymbols.set(id, symbol);
              else if (ext === '.wav') this.soundSymbols.set(id, symbol);
            }
            const directory = preserveStructure ? path.join(audioDir, relativeBase) : audioDir;
            const destination = path.join(directory, symbol + ext);
            const collisionKey = path.join(directory, isTrackerModule ? 'music' : ext, symbol);
            const firstSource = audioSources.get(collisionKey);
            if (firstSource) {
              throw new Error(`Audio assets "${firstSource}" and "${relativePath}" generate the same Butano name: ${symbol}`);
            }
            audioSources.set(collisionKey, relativePath);
            if (isTrackerModule) this.validateTrackerModule(sourcePath, ext);
            const sourceBytes = fs.readFileSync(sourcePath);
            const cacheKey = path.relative(sourceAssetDir, sourcePath).replace(/\\/g, '/');
            const fingerprint = crypto.createHash('sha256').update(sourceBytes)
              .update(JSON.stringify(['butano-audio-v1', path.relative(this.buildDir, destination)]))
              .digest('hex');
            if (assetCache.restore(cacheKey, fingerprint) || (!overwrite && fs.existsSync(destination))) {
              skippedCount++;
              continue;
            }

            let buildBytes: Uint8Array = sourceBytes;
            if (ext === '.it') {
              const sourceBuffer = sourceBytes.buffer.slice(sourceBytes.byteOffset, sourceBytes.byteOffset + sourceBytes.byteLength) as ArrayBuffer;
              const compatible = flattenItInstrumentModeForBuild(sourceBuffer);
              if (!compatible) throw new Error(`IT module ${entry.name} has an instrument map that cannot be prepared for the GBA audio build.`);
              buildBytes = new Uint8Array(compatible);
            }
            fs.mkdirSync(directory, { recursive: true });
            writeBuildFileIfChanged(destination, buildBytes);
            assetCache.store(cacheKey, fingerprint, [destination], {});
            options.onProgress?.(`Preparando asset: ${relativePath}`, 'asset', relativePath);
            if (verbose) console.log('..: Copied:', relativePath);
            copiedCount++;
            continue;
          }
          const treatment = imageTreatments.get(`${assetCategory}/${entry.name}`);
          const treat = (treatment?.equalize || treatment?.limit) && IMAGE_PALETTE_FOLDERS.some(folder => folder === assetCategory);
          const isImage = ['.png', '.bmp', '.gif', '.jpg', '.jpeg'].includes(ext) || (Boolean(treat) && ext === '.webp');
          if (isImage && (assetCategory === 'emotes' || assetCategory === 'avatars' || assetCategory === 'ui')) {
            spriteSources.push({ folder: assetCategory, filename: entry.name, path: sourcePath });
            const symbol = imageAssetSymbol(entry.name);
            if (animatedImages.has(`${assetCategory}/${symbol}`)
                && (assetCategory !== 'ui'
                    || usage?.menuCursors.has(symbol) && !staticDialogueFrames.has(symbol)
                    || usage?.dialoguePauseOnly && imageAssetSymbol(usage.dialoguePauseImage ?? '') === symbol)) continue;
          }
          if (usage && (!isImage || !['sprites', 'tilesets', 'auto-tiles'].includes(assetCategory)
            && !usage.images.get(assetCategory)?.has(imageAssetSymbol(entry.name)))) continue;
          let preparedSource = sourcePath;
          if (isImage && treat && treatment) {
            const key = crypto.createHash('sha256').update(relativePath).digest('hex').slice(0, 24);
            preparedSource = path.join(this.buildDir, '.treated-images', `${key}.bmp`);
            fs.mkdirSync(path.dirname(preparedSource), { recursive: true });
            writeBuildFileIfChanged(preparedSource, await prepareTreatedImage(sourcePath, this.getMagickPath(), treatment, this.cancellation));
          }
          if (isImage && assetCategory === 'avatars') await this.validateAvatarDimensions(sourcePath);
          if (isImage && assetCategory === 'ui' && usage?.paginateDialogue && usage.dialoguePauseImage
              && imageAssetSymbol(usage.dialoguePauseImage) === imageAssetSymbol(entry.name)
              && !animatedImages.has(`ui/${imageAssetSymbol(entry.name)}`)) {
            const { stdout } = await this.execFileAsync(this.getMagickPath(), [sourcePath + '[0]', '-format', '%w %h', 'info:']);
            if (stdout.trim() !== '16 16') throw new Error(`Dialogue pause indicator "${entry.name}" must be 16×16 pixels.`);
          }
          if (isImage && assetCategory === 'sprites') {
            spriteSources.push({ folder: assetCategory, filename: path.relative(spriteDir, sourcePath).replace(/\\/g, '/'), path: sourcePath });
            continue;
          }
          if (isImage && (assetCategory === 'tilesets' || assetCategory === 'auto-tiles')) {
            const tilesetKey = this.sanitizeFilename(filename).replace(/\.[^/.]+$/, '');
            this.tilesetSourcePaths.set(assetCategory === 'auto-tiles' ? `auto-tile:${tilesetKey}` : tilesetKey, preparedSource);
            continue;
          }
          // Palette graphics are editor sources. Build-time palette remapping
          // uses the colors stored in palette resources and generated swatches.
          if (isImage && assetCategory === 'palettes') continue;
          const outputFilename = preparedSource !== sourcePath ? this.sanitizeFilename(path.parse(filename).name + '.bmp') : filename;
          const relForDest = assetCategory === 'avatars'
            ? `avatar_${outputFilename}`
            : preserveStructure ? path.join(path.dirname(relativePath), outputFilename) : outputFilename;
          const destPath = this.getAssetDestination(preparedSource, relForDest, relativeBase);

          if (!fs.existsSync(path.dirname(destPath))) {
            fs.mkdirSync(path.dirname(destPath), { recursive: true });
          }

          const matchingResources = resourceFiles.filter(r => r.jsonContent?._resourceType !== 'sprite' && (r.jsonContent?._resourceType !== 'image-asset' || (r.jsonContent as any).folder === assetCategory) && (r.jsonContent?._resourceType !== 'background' || Boolean((r.jsonContent as any).hd) === (assetCategory === 'backgrounds-hd')) && r.jsonContent?.filename && this.sanitizeFilename(r.jsonContent.filename) === filename);
          const resourceFile = matchingResources.find(r => r.jsonContent?._resourceType === 'background') ?? matchingResources[0];
          if (resourceFile?.jsonContent?._resourceType === 'background' && resourceFile.jsonContent.id) {
            this.backgroundSourcePaths.set(resourceFile.jsonContent.id, preparedSource);
          }
          if ((resourceFile?.jsonContent as any)?.__backgroundAnimationSheetOnly) {
            const stem = path.parse(destPath).name;
            for (const suffix of ['.bmp', '.json']) {
              const stale = path.join(this.getGraphicsDir(), stem + suffix);
              if (fs.existsSync(stale)) fs.unlinkSync(stale);
            }
            for (const name of fs.existsSync(generatedDir) ? fs.readdirSync(generatedDir) : [])
              if (name === `bn_regular_bg_items_${stem}.h` || name === `bn_direct_bitmap_items_${stem}.h` || name.startsWith(`${stem}_bn_gfx.`)) fs.unlinkSync(path.join(generatedDir, name));
            skippedCount++;
            continue;
          }
          const cacheKey = path.relative(sourceAssetDir, sourcePath).replace(/\\/g, '/');
          const resource: any = resourceFile?.jsonContent;
          const resourceFingerprint = { playerFrameHeight: resource?.playerFrameHeight, autoColor: resource?.autoColor, tileColors: resource?.tileColors };
          const fingerprint = crypto.createHash('sha256')
            .update(fs.readFileSync(sourcePath))
            .update(assetCategory === 'backgrounds' ? 'background-indexed-conversion-v2' : '')
            .update(assetCategory === 'emotes' ? 'emote-square-sprite-v1' : '')
            .update(treat ? JSON.stringify(treatment) + ':image-palette-v1' : '')
            .update(JSON.stringify(resourceFingerprint))
            .update(relativeBase)
            .digest('hex');
          const metadata = assetCache.restore(cacheKey, fingerprint, result => typeof result.graphicsName === 'string'
            && (!isImage || (Number.isSafeInteger(result.imageWidth) && result.imageWidth > 0 && Number.isSafeInteger(result.imageHeight) && result.imageHeight > 0)));
          if (metadata) {
            if (resourceFile?.jsonContent?._resourceType === 'background') {
              resourceFile.jsonContent.imageWidth = metadata.imageWidth;
              resourceFile.jsonContent.imageHeight = metadata.imageHeight;
            }
            this.preparedGraphics.add(metadata.graphicsName);
            skippedCount++;
            continue;
          }
          if (!fs.existsSync(destPath) || overwrite || isImage) {
            fs.copyFileSync(preparedSource, destPath);

            options.onProgress?.(`Preparando asset: ${relativePath}`, 'asset', relativePath);
            const prepared = await this.processAssets(sourcePath, destPath, relativeBase, resourceFile);
            const descriptor = path.join(path.dirname(prepared), path.parse(prepared).name + '.json');
            const bytes = isImage ? fs.readFileSync(prepared) : null;
            assetCache.store(cacheKey, fingerprint, [prepared, descriptor], {
              graphicsName: path.parse(prepared).name,
              ...(bytes && bytes.length >= 26 && bytes.toString('ascii', 0, 2) === 'BM'
                ? { imageWidth: bytes.readInt32LE(18), imageHeight: Math.abs(bytes.readInt32LE(22)) } : {}),
            });
            
            if (verbose) {
              console.log('..: Copied asset:', relativePath);
            }
            copiedCount++;
          } else {
            if (verbose) {
              console.log('..: Skipped existing asset:', relativePath);
            }
            skippedCount++;
          }
        }
      }
    };

    if (hasSourceAssets) await walk(sourceAssetDir, '', resourceFiles);
    const activeSpriteGraphics = new Set<string>();
    const paletteDefinitions = new Map<string, string[]>(DEFAULT_PALETTES.map(palette => [palette.id, palette.colors]));
    for (const { jsonContent } of resourceFiles) {
      if (jsonContent?._resourceType === 'palette' && !jsonContent._deleted && Array.isArray(jsonContent.colors)) {
        paletteDefinitions.set(String(jsonContent.id), jsonContent.colors);
      }
    }
    const spritePaletteIds = resourceFiles.find(file => file.jsonContent?._resourceType === 'settings')?.jsonContent?.colorPaletteIds ?? [];
    const spritePaletteSlots = Array.from({ length: 16 }, (_, slot) => paletteDefinitions.get(spritePaletteIds[slot] ?? ''));
    for (const file of resourceFiles) {
      const resource = file.jsonContent;
      if (resource?._resourceType !== 'sprite' || resource._deleted) continue;
      const filename = String(resource.filename ?? '').replace(/\\/g, '/');
      const normalizeSpriteFilename = (value: string) => value.replace(/\\/g, '/').toLowerCase().replace(/ /g, '_').replace(/-/g, '_');
      const normalizedFilename = normalizeSpriteFilename(filename);
      const folderSources = spriteSources.filter(source => source.folder === (resource.sourceFolder ?? 'sprites'));
      const exactCandidates = folderSources.filter(source => normalizeSpriteFilename(source.filename) === normalizedFilename);
      const candidates = exactCandidates.length > 0
        ? exactCandidates
        : folderSources.filter(source => path.posix.basename(normalizeSpriteFilename(source.filename)) === path.posix.basename(normalizedFilename));
      if (candidates.length !== 1) throw new Error(`Sprite ${resource.name ?? resource.id}: source image not found or ambiguous (${filename})`);
      const usedPaletteSlots = new Set<number>();
      for (const state of resource.playerAnimationStates ?? []) {
        for (const animation of state.animations ?? []) {
          for (const frame of animation.canvasFrames ?? []) {
            for (const piece of frame.pieces ?? []) {
              if (piece.paletteSlot !== undefined) usedPaletteSlots.add(piece.paletteSlot);
            }
          }
        }
      }
      const spriteFingerprint = crypto.createHash('sha256')
        .update(fs.readFileSync(candidates[0].path))
        .update(JSON.stringify({ id: resource.id, sourceFolder: resource.sourceFolder, playerAnimations: resource.playerAnimations, playerAnimationStates: resource.playerAnimationStates,
          playerAnimationStripOrientation: resource.playerAnimationStripOrientation, playerFrameHeight: resource.playerFrameHeight,
          playerFrameWidth: resource.playerFrameWidth, playerIdleFrame: resource.playerIdleFrame }))
        .update(JSON.stringify([...usedPaletteSlots].map(slot => [slot, spritePaletteSlots[slot]])))
        .digest('hex');
      const converted = await materializeSpriteCanvas(resource, candidates[0].path, graphicsDir, this.getMagickPath(), spriteFingerprint, spriteCache, this.cancellation, spritePaletteSlots);
      if (converted) options.onProgress?.(`Gerando imagem do sprite: ${resource.name ?? filename}`, 'sprite', String(resource.name ?? filename));
      if (resource.__spriteCanvas) {
        const prepared = resource.__spriteCanvas;
        if (resource.sourceFolder === 'ui' && usage?.paginateDialogue && usage.dialoguePauseImage
            && imageAssetSymbol(usage.dialoguePauseImage) === imageAssetSymbol(filename)
            && (prepared.canvasWidth !== 16 || prepared.canvasHeight !== 16 || prepared.partsColumns !== 1 || prepared.partsRows !== 1)) {
          throw new Error(`Dialogue pause indicator "${filename}" needs a 16×16 canvas.`);
        }
        if (resource.sourceFolder === 'ui' && usage?.menuCursors.has(imageAssetSymbol(filename))
            && (prepared.partsColumns !== 1 || prepared.partsRows !== 1)) {
          throw new Error(`Animated menu cursor "${filename}" needs a canvas that fits one GBA sprite.`);
        }
        this.preparedGraphics.add(resource.__spriteCanvas.graphicsName);
        activeSpriteGraphics.add(resource.__spriteCanvas.graphicsName);
      }
      skippedCount++;
    }
    for (const entry of fs.readdirSync(graphicsDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.startsWith('gbas_canvas_')) continue;
      const extension = path.extname(entry.name).toLowerCase();
      const stem = path.parse(entry.name).name;
      if (['.bmp', '.json'].includes(extension) && !activeSpriteGraphics.has(stem)) fs.rmSync(path.join(graphicsDir, entry.name), { force: true });
    }
    if (fs.existsSync(generatedDir)) for (const entry of fs.readdirSync(generatedDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const spriteHeader = entry.name.match(/^bn_sprite_items_(gbas_canvas_[a-z0-9_]+)\.h$/i)?.[1];
      const generatedSprite = entry.name.match(/^(gbas_canvas_[a-z0-9_]+)_bn_gfx\./i)?.[1];
      const graphicsName = spriteHeader ?? generatedSprite;
      if (graphicsName && !activeSpriteGraphics.has(graphicsName)) fs.rmSync(path.join(generatedDir, entry.name), { force: true });
    }
    assetCache.finish();
    spriteCache.finish();
    return { copiedCount, skippedCount };
  }

  /** Materialize referenced .gbatracker targets as Butano audio modules. */
  public materializeTrackerProjects(projectMusicDir: string, musicIds?: ReadonlySet<string>): number {
    if (musicIds?.size === 0 || !fs.existsSync(projectMusicDir)) return 0;
    const files: string[] = [];
    const visit = (directory: string) => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const source = path.join(directory, entry.name);
        if (entry.isDirectory()) visit(source);
        else if (entry.isFile() && entry.name.toLowerCase().endsWith('.gbatracker')) files.push(source);
      }
    };
    visit(projectMusicDir);
    // Remove UUID filenames emitted by older builds; Butano rejects them even
    // when the corrected module is also present in the cached audio directory.
    const audioDir = this.getAudioDir();
    if (fs.existsSync(audioDir)) for (const entry of fs.readdirSync(audioDir, { withFileTypes: true })) {
      if (entry.isFile() && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mod|xm|s3m|it)$/i.test(entry.name)) {
        fs.rmSync(path.join(audioDir, entry.name));
      }
    }
    const seen = new Set<string>();
    const musicNames = new Set([...musicIds ?? []].map(musicAssetSymbol));
    for (const source of files.sort()) {
      const filename = path.relative(projectMusicDir, source);
      const bytes = fs.readFileSync(source);
      if (musicIds) {
        let descriptor;
        try { descriptor = readTrackerProjectDescriptor(bytes, filename); } catch { continue; }
        if (!musicIds.has(descriptor.id) && !musicNames.has(musicAssetSymbol(descriptor.id))) continue;
      }
      const project = readTrackerProjectForBuild(bytes, filename);
      const composition = project.composition;
      if (!isMusicCompositionDocument(composition)) {
        throw new Error(`GBA Tracker project ${path.basename(source)} contains an invalid canonical composition.`);
      }
      const format = composition.targetFormat;
      if (format !== project.format) {
        throw new Error(`GBA Tracker project ${path.basename(source)} has inconsistent target format metadata.`);
      }
      const extension = format.toLowerCase();
      if (seen.has(project.id)) throw new Error(`Duplicate GBA Tracker project ID ${project.id} in project/musics.`);
      seen.add(project.id);
      const exported = exportMusicComposition(composition, format);
      for (const warning of exported.warnings) console.warn(`..: ${path.basename(source)} (${format}): ${warning}`);
      let moduleBytes = Buffer.from(exported.moduleData);
      if (extension === 'it') {
        const sourceBuffer = moduleBytes.buffer.slice(moduleBytes.byteOffset, moduleBytes.byteOffset + moduleBytes.byteLength) as ArrayBuffer;
        const compatible = flattenItInstrumentModeForBuild(sourceBuffer);
        if (!compatible) throw new Error(`GBA Tracker project ${path.basename(source)} uses an IT instrument map that cannot be prepared for the GBA audio build.`);
        moduleBytes = Buffer.from(compatible);
      }
      const destination = path.join(this.getAudioDir(), `${musicAssetSymbol(project.id)}.${extension}`);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      writeBuildFileIfChanged(destination, moduleBytes);
      try { this.validateTrackerModule(destination, `.${extension}`); }
      catch (error) { fs.rmSync(destination, { force: true }); throw error; }
    }
    return seen.size;
  }

  public retireUnusedRomAudio(usage: RomAssetUsage): void {
    const directory = this.getAudioDir();
    if (!fs.existsSync(directory)) return;
    const music = new Set([...usage.music].map(id => this.musicSymbols.get(id) ?? musicAssetSymbol(id)));
    const sounds = new Set([...usage.sounds].map(id => this.soundSymbols.get(id) ?? musicAssetSymbol(id)));
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const { name, ext } = path.parse(entry.name);
      if (name === 'gba_startup' || /^gba_(?:event_sfx|sfx)_[a-f0-9]{16}$/.test(name)) continue;
      const retained = isTrackerMusic(entry.name) ? music.has(name) : ext === '.wav' && sounds.has(name);
      if (!retained) fs.rmSync(path.join(directory, entry.name), { force: true });
    }
  }

  public retireUnusedDialogueFrames(prefixes: ReadonlySet<string>): void {
    for (const file of fs.readdirSync(this.getGraphicsDir())) {
      const match = /^(dialogue_frame_[0-9a-f]{8})(?:_side_[12])?_sprite\.(bmp|json)$/.exec(file);
      if (!match || prefixes.has(match[1])) continue;
      fs.rmSync(path.join(this.getGraphicsDir(), file), { force: true });
      retireBuildGraphic(this.buildDir, path.parse(file).name);
    }
  }

  /**
   * Replaces the build-only common font bitmap with a project-selected mapped
   * font. The project asset itself is never modified; an empty setting keeps
   * the bundled Butano common font as the fallback.
   */
  public async applyFontOverrides(projectAssetsDir: string, settings: any): Promise<void> {
    const overrides = [
      ['font8x8Image', 'common_fixed_8x8_font.bmp', 8, 8],
      ['font8x16Image', 'common_fixed_8x16_font.bmp', 8, 16],
      ['font8x8VariablesImage', 'common_variable_8x8_font.bmp', 8, 8],
      ['font8x16VariablesImage', 'common_variable_8x16_font.bmp', 8, 16],
      ['font16x16VariablesImage', 'common_variable_16x16_font.bmp', 16, 16],
    ] as const;
    const fontsDir = path.join(projectAssetsDir, 'fonts');
    const commonGraphicsDir = path.join(this.buildDir, 'common', 'graphics');
    if (!fs.existsSync(fontsDir)) return;
    fs.mkdirSync(commonGraphicsDir, { recursive: true });

    for (const [settingKey, targetFilename, width, height] of overrides) {
      const selected = typeof settings?.[settingKey] === 'string' ? settings[settingKey] : '';
      if (!selected || path.basename(selected) !== selected || !/\.(png|bmp|gif|jpe?g|webp)$/i.test(selected)) continue;
      const sourcePath = path.join(fontsDir, selected);
      if (!fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isFile()) continue;
      const targetPath = path.join(commonGraphicsDir, targetFilename);
      await this.convertFontWithMagick(sourcePath, targetPath);
      this.expandMappedFont(targetPath, sourcePath, width, height);
      // Butano discovers graphics through the descriptor beside the bitmap.
      // Keep the same metadata used by the bundled common fonts, regardless
      // of whether the selected source was PNG, BMP, or another supported image.
      fs.writeFileSync(
        path.join(commonGraphicsDir, targetFilename.replace(/\.bmp$/i, '.json')),
        JSON.stringify({ type: 'sprite', height }, null, 2),
      );
    }
  }

  private expandMappedFont(filename: string, source: string, glyphWidth: number, glyphHeight: number): void {
    const bitmap = fs.readFileSync(filename);
    const width = bitmap.readInt32LE(18);
    const signedHeight = bitmap.readInt32LE(22);
    const glyphCount = Math.abs(signedHeight) / glyphHeight;
    const fallbackRows = mappedFontFallbackRows(glyphCount);
    if (width !== glyphWidth || !Number.isInteger(glyphCount) ||
        (!fallbackRows.length && glyphCount < EXTENDED_FONT_GLYPH_COUNT)) {
      throw new Error(`Invalid mapped font ${source}: expected a ${glyphWidth}-pixel-wide strip of ${glyphHeight}-pixel glyphs with ${LEGACY_FONT_GLYPH_COUNT}, ${PORTUGUESE_FONT_GLYPH_COUNT}, or at least ${EXTENDED_FONT_GLYPH_COUNT} glyphs`);
    }
    if (!fallbackRows.length) return;

    // Copy complete indexed BMP rows so both the palette and transparency survive.
    const offset = bitmap.readUInt32LE(10);
    const rowBytes = Math.ceil(width * bitmap.readUInt16LE(28) / 32) * 4;
    const glyphBytes = rowBytes * glyphHeight;
    const pixels = bitmap.subarray(offset, offset + glyphCount * glyphBytes);
    const topDown = signedHeight < 0;
    const extraGlyphs = (topDown ? fallbackRows : [...fallbackRows].reverse()).map(index => {
      const start = (topDown ? index : glyphCount - 1 - index) * glyphBytes;
      return pixels.subarray(start, start + glyphBytes);
    });
    const expanded = Buffer.concat([bitmap.subarray(0, offset), ...(topDown ? [pixels, ...extraGlyphs] : [...extraGlyphs, pixels])]);
    expanded.writeUInt32LE(expanded.length, 2);
    expanded.writeInt32LE(EXTENDED_FONT_GLYPH_COUNT * glyphHeight * (topDown ? -1 : 1), 22);
    expanded.writeUInt32LE(expanded.length - offset, 34);
    fs.writeFileSync(filename, expanded);
  }

  private async convertFontWithMagick(sourcePath: string, destinationPath: string): Promise<void> {
    const indexedTransparency = path.extname(sourcePath).toLowerCase() === '.bmp'
      ? this.readIndexedBmpTransparentPixels(sourcePath)
      : null;
    await this.execFileAsync(this.getMagickPath(), [
      sourcePath,
      '-background', 'none',
      '-alpha', 'on',
      '-colors', '256',
      '-depth', '8',
      '-compress', 'None',
      '-type', 'Palette',
      `BMP3:${destinationPath}`,
    ]);
    if (indexedTransparency) this.applyBmpTransparentPixels(destinationPath, indexedTransparency);
  }

  /**
   * Reads the indexed-color transparency convention used by Butano fonts:
   * source palette index 0 is transparent. Rows are returned top-to-bottom so
   * they can be applied after ImageMagick normalizes the bitmap for the build.
   */
  private readIndexedBmpTransparentPixels(filename: string): { width: number; height: number; transparent: boolean[] } | null {
    const data = fs.readFileSync(filename);
    if (data.length < 54 || data.toString('ascii', 0, 2) !== 'BM') return null;
    const dibSize = data.readUInt32LE(14);
    const width = data.readInt32LE(18);
    const signedHeight = data.readInt32LE(22);
    const bitDepth = data.readUInt16LE(28);
    const compression = data.readUInt32LE(30);
    if (bitDepth > 8) return null;
    if (width <= 0 || signedHeight === 0 || ![1, 4, 8].includes(bitDepth) || compression !== 0) {
      throw new Error(`Unsupported indexed BMP font format: ${filename}`);
    }

    const height = Math.abs(signedHeight);
    const topDown = signedHeight < 0;
    const pixelsOffset = data.readUInt32LE(10);
    const paletteOffset = 14 + dibSize;
    const colorsUsed = dibSize >= 40 ? data.readUInt32LE(46) : 0;
    const paletteCount = colorsUsed || (1 << bitDepth);
    const rowStride = Math.floor((width * bitDepth + 31) / 32) * 4;
    if (paletteCount < 1 || paletteOffset + paletteCount * 4 > pixelsOffset || pixelsOffset + rowStride * height > data.length) {
      throw new Error(`Invalid indexed BMP font data: ${filename}`);
    }

    const transparent = new Array<boolean>(width * height);
    for (let y = 0; y < height; y += 1) {
      const sourceY = topDown ? y : height - 1 - y;
      const rowOffset = pixelsOffset + sourceY * rowStride;
      for (let x = 0; x < width; x += 1) {
        let index: number;
        if (bitDepth === 8) index = data[rowOffset + x];
        else if (bitDepth === 4) index = (data[rowOffset + (x >> 1)] >> ((x & 1) === 0 ? 4 : 0)) & 0x0f;
        else index = (data[rowOffset + (x >> 3)] >> (7 - (x & 7))) & 1;
        if (index >= paletteCount) throw new Error(`Invalid palette index in BMP font: ${filename}`);
        transparent[y * width + x] = index === 0;
      }
    }
    return { width, height, transparent };
  }

  /**
   * Marks the source transparent pixels as palette index 0 in the build-only
   * BMP. If ImageMagick assigned index 0 to a visible color, that color is
   * moved to an unused palette slot first so visible glyph pixels stay opaque.
   */
  private applyBmpTransparentPixels(filename: string, source: { width: number; height: number; transparent: boolean[] }): void {
    const data = fs.readFileSync(filename);
    if (data.length < 54 || data.toString('ascii', 0, 2) !== 'BM') {
      throw new Error(`ImageMagick did not produce a BMP font: ${filename}`);
    }
    const dibSize = data.readUInt32LE(14);
    const width = data.readInt32LE(18);
    const signedHeight = data.readInt32LE(22);
    const bitDepth = data.readUInt16LE(28);
    const compression = data.readUInt32LE(30);
    const height = Math.abs(signedHeight);
    if (width !== source.width || height !== source.height || ![1, 4, 8].includes(bitDepth) || compression !== 0) {
      throw new Error(`ImageMagick produced an unsupported BMP font layout: ${filename}`);
    }

    const topDown = signedHeight < 0;
    const pixelsOffset = data.readUInt32LE(10);
    const paletteOffset = 14 + dibSize;
    const colorsUsed = dibSize >= 40 ? data.readUInt32LE(46) : 0;
    const paletteCount = colorsUsed || Math.floor((pixelsOffset - paletteOffset) / 4);
    const rowStride = Math.floor((width * bitDepth + 31) / 32) * 4;
    if (paletteCount < 2 || paletteOffset + paletteCount * 4 > pixelsOffset || pixelsOffset + rowStride * height > data.length) {
      throw new Error(`Invalid converted BMP font data: ${filename}`);
    }

    const readPixelIndex = (rowOffset: number, x: number): number => {
      if (bitDepth === 8) return data[rowOffset + x];
      if (bitDepth === 4) return (data[rowOffset + (x >> 1)] >> ((x & 1) === 0 ? 4 : 0)) & 0x0f;
      return (data[rowOffset + (x >> 3)] >> (7 - (x & 7))) & 1;
    };
    const writePixelIndex = (rowOffset: number, x: number, index: number): void => {
      if (bitDepth === 8) {
        data[rowOffset + x] = index;
      } else if (bitDepth === 4) {
        const byteOffset = rowOffset + (x >> 1);
        const shift = (x & 1) === 0 ? 4 : 0;
        data[byteOffset] = (data[byteOffset] & ~(0x0f << shift)) | ((index & 0x0f) << shift);
      } else {
        const byteOffset = rowOffset + (x >> 3);
        const shift = 7 - (x & 7);
        data[byteOffset] = (data[byteOffset] & ~(1 << shift)) | ((index & 1) << shift);
      }
    };

    const usedByVisiblePixels = new Set<number>();
    for (let y = 0; y < height; y += 1) {
      const targetY = topDown ? y : height - 1 - y;
      const rowOffset = pixelsOffset + targetY * rowStride;
      for (let x = 0; x < width; x += 1) {
        if (!source.transparent[y * width + x]) usedByVisiblePixels.add(readPixelIndex(rowOffset, x));
      }
    }

    const replacementIndex = usedByVisiblePixels.has(0)
      ? Array.from({ length: paletteCount - 1 }, (_, index) => index + 1).find(index => !usedByVisiblePixels.has(index))
      : undefined;
    if (usedByVisiblePixels.has(0) && replacementIndex === undefined) {
      throw new Error(`Custom font uses all palette entries and has no transparent slot: ${filename}`);
    }
    if (replacementIndex !== undefined) {
      data.copy(data, paletteOffset + replacementIndex * 4, paletteOffset, paletteOffset + 4);
    }

    for (let y = 0; y < height; y += 1) {
      const targetY = topDown ? y : height - 1 - y;
      const rowOffset = pixelsOffset + targetY * rowStride;
      for (let x = 0; x < width; x += 1) {
        const index = readPixelIndex(rowOffset, x);
        if (source.transparent[y * width + x]) writePixelIndex(rowOffset, x, 0);
        else if (replacementIndex !== undefined && index === 0) writePixelIndex(rowOffset, x, replacementIndex);
      }
    }
    fs.writeFileSync(filename, data);
  }

  /**
   * Replays each edited layer recipe into a BMP used only by the current build.
   * The source asset remains untouched and the generated background is exposed
   * as a new in-memory resource by the caller.
   */
  public async materializeTileLayerEdits(resourceFiles: ResourceFile[], parallel = 1): Promise<JsonResourceDefault[]> {
    const graphics = this.getGraphicsDir();
    const cache = new DiskAssetCache(this.buildDir, '.tile-layer-cache.json', path.resolve(this.buildDir),
      assetConverterSignature('tile-layer-indexed-palettes-v3', this.getMagickPath()));
    const resources: JsonResourceDefault[] = [];
    const plans: TileAnimationAssetPlan[] = [];
    const nonScenes = resourceFiles.filter(file => file.jsonContent?._resourceType !== 'scene');
    const backgrounds = nonScenes.map(file => file.jsonContent).filter(value => value?._resourceType === 'background');
    const settings = nonScenes.find(file => file.jsonContent?._resourceType === 'settings')?.jsonContent as any;
    const palettes = [
      ...DEFAULT_PALETTES,
      ...nonScenes.filter(file => file.jsonContent?._resourceType === 'palette').map(file => file.jsonContent),
      ...((nonScenes.find(file => file.jsonContent?._resourceType === 'palettes')?.jsonContent as any)?.palettes ?? []),
    ];
    this.tileAnimationPlans = [];
    const jobs: Array<() => Promise<{ scene: any; layer: any; key: string; fingerprint: string;
      metadata: { resources: JsonResourceDefault[]; plans: TileAnimationAssetPlan[]; layer: any; animations: any[] }; miss: boolean }>> = [];
    // Retire legacy temporary bases once, before any worker creates its inputs.
    if (fs.existsSync(graphics)) for (const entry of fs.readdirSync(graphics, { withFileTypes: true })) {
      if (entry.isFile() && /^derived_[a-z0-9_]+_layer_[a-z0-9_]+_base\.(?:bmp|json)$/i.test(entry.name)) {
        fs.rmSync(path.join(graphics, entry.name), { force: true });
      }
    }
    for (const sceneFile of resourceFiles.filter(file => file.jsonContent?._resourceType === 'scene')) {
      await this.cancellation?.checkpoint();
      const scene = sceneFile.jsonContent as any;
      for (const layer of scene.backgrounds ?? []) {
        const animations = (scene.tileAnimations ?? []).filter((animation: any) => Number(animation.layerId) === Number(layer.layerId));
        const ids = new Set<string>();
        if (layer.backgroundId) ids.add(layer.backgroundId);
        for (const [y, row] of (layer.tileMap ?? []).entries()) for (const [x, tile] of row.entries()) {
          if (Number(tile) >= 0) ids.add(layer.tileMapTilesetIds?.[y]?.[x] ?? layer.selectedTilesetId);
        }
        for (const animation of animations) {
          const target = animation.targetTilesetId || layer.selectedTilesetId || layer.backgroundId || scene.selectedTilesetId;
          ids.add(target);
          for (const [index] of animation.frameTileIndices.entries()) ids.add(animation.frameTilesetIds?.[index] || target);
        }
        const hash = crypto.createHash('sha256');
        const slots = Array.from({ length: 16 }, (_, index) => settings?.colorPaletteIds?.[index] ?? null);
        const paletteIds = new Set<string>(slots.filter((id): id is string => typeof id === 'string'));
        for (const row of layer.tilePaletteIds ?? []) for (const id of row ?? []) {
          if (typeof id === 'string' && id !== '__original__') paletteIds.add(id);
        }
        hash.update(JSON.stringify({ width: scene.width, height: scene.height, grid: scene.gridSize,
          selectedTilesetId: scene.selectedTilesetId,
          layer: { layerId: layer.layerId, backgroundId: layer.backgroundId, selectedTilesetId: layer.selectedTilesetId,
            tileMap: layer.tileMap, tileMapTilesetIds: layer.tileMapTilesetIds, tilePaletteIds: layer.tilePaletteIds,
            tileMapCellOverrides: layer.tileMapCellOverrides }, animations, slots,
          palettes: palettes.filter((palette: any) => paletteIds.has(palette.id)) }));
        for (const id of [...ids].sort()) {
          const key = typeof id === 'string' ? (id.startsWith('auto-tile:')
            ? `auto-tile:${this.sanitizeFilename(id.slice(10)).replace(/\.[^/.]+$/, '')}`
            : this.sanitizeFilename(id).replace(/\.[^/.]+$/, '')) : '';
          const background = backgrounds.find(value => value?.id === id);
          hash.update(JSON.stringify([id, background]));
          // Include both the original dynamic animation input and the converted
          // composition input. A path alone never proves source equivalence.
          const filenames = new Set([
            this.backgroundSourcePaths.get(id), this.tilesetSourcePaths.get(key),
            background?.filename ? path.join(graphics, this.toBmpFilename(background.filename)) : undefined,
          ]);
          for (const filename of filenames) {
            if (filename) { hash.update(filename.startsWith(this.buildDir + path.sep) ? 'build:/' + path.relative(this.buildDir, filename).replace(/\\/g, '/') : this.sourceAssetDir && filename.startsWith(this.sourceAssetDir + path.sep) ? 'assets:/' + path.relative(this.sourceAssetDir, filename).replace(/\\/g, '/') : filename); hash.update(fs.existsSync(filename) ? fs.readFileSync(filename) : '<missing>'); }
          }
        }
        const fingerprint = hash.digest('hex');
        const key = `${scene.id}:${layer.layerId}`;
        const cached = cache.restore(key, fingerprint, metadata => Array.isArray(metadata.resources)
          && metadata.resources.length > 0 && metadata.resources.every((resource: any) => resource?._resourceType === 'background'
            && typeof resource.id === 'string' && resource.filename === `${resource.id}.bmp`
            && Number(resource.imageWidth) > 0 && Number(resource.imageHeight) > 0)
          && Array.isArray(metadata.plans) && metadata.plans.every((plan: any) => plan?.sceneId === scene.id
            && plan.layerId === Number(layer.layerId) && Array.isArray(plan.entries))
          && metadata.layer && typeof metadata.layer.backgroundId === 'string' && Array.isArray(metadata.animations));
        if (cached) {
          jobs.push(async () => ({ scene, layer, key, fingerprint, metadata: structuredClone(cached) as any, miss: false }));
          continue;
        }
        jobs.push(async () => {
          // Each worker owns its mutable plan state, layer recipe and palette
          // scratch directory. Source maps are read-only copies of preparation.
          const worker = new AssetBuilder(this.__dirname, this.buildDir, this.magickPath, this.cancellation);
          worker.sourceAssetDir = this.sourceAssetDir;
          for (const [id, filename] of this.tilesetSourcePaths) worker.tilesetSourcePaths.set(id, filename);
          for (const [id, filename] of this.backgroundSourcePaths) worker.backgroundSourcePaths.set(id, filename);
          const isolatedLayer = structuredClone(layer);
          const isolatedScene = { ...scene, backgrounds: [isolatedLayer], tileAnimations: structuredClone(animations) };
          const scratchKey = crypto.createHash('sha256').update(key).digest('hex');
          const generated = await worker.materializeTileLayerEditsUncached([
            ...nonScenes, { ...sceneFile, jsonContent: isolatedScene },
          ], 1, scratchKey);
          return { scene, layer, key, fingerprint, miss: true, metadata: {
            resources: generated, plans: worker.tileAnimationPlans,
            layer: { ...(isolatedLayer.backgroundId !== undefined ? { backgroundId: isolatedLayer.backgroundId } : {}),
              ...(isolatedLayer.tileMapCellOverrides !== undefined ? { tileMapCellOverrides: isolatedLayer.tileMapCellOverrides } : {}) },
            animations: isolatedScene.tileAnimations,
          } };
        });
      }
    }
    // runBuildJobs retains recipe order even when workers complete out of order.
    // Only the parent merges plans, layer mutations and final manifest ownership.
    for (const { scene, layer, key, fingerprint, metadata, miss } of await runBuildJobs(jobs, parallel, this.cancellation)) {
      Object.assign(layer, metadata.layer);
      resources.push(...metadata.resources);
      plans.push(...metadata.plans);
      if (Array.isArray(scene.tileAnimations) && !metadata.animations.length) scene.tileAnimations = scene.tileAnimations.filter((animation: any) =>
        Number(animation.layerId) !== Number(layer.layerId));
      for (const resource of metadata.resources) this.preparedGraphics.add(path.parse(String(resource.filename)).name);
      if (miss && metadata.resources.length) cache.store(key, fingerprint, metadata.resources.flatMap(resource => [
        path.join(graphics, String(resource.filename)),
        path.join(graphics, `${path.parse(String(resource.filename)).name}.json`),
      ]), metadata);
    }
    this.tileAnimationPlans = plans;
    cache.finish();
    for (const name of this.preparedGraphics) {
      if (/^(derived|animated)_/.test(name) && !fs.existsSync(path.join(graphics, `${name}.bmp`))) this.preparedGraphics.delete(name);
    }
    return resources;
  }

  private async materializeTileLayerEditsUncached(resourceFiles: ResourceFile[], parallel = 1, scratchKey = 'single'): Promise<JsonResourceDefault[]> {
    const graphicsDir = this.getGraphicsDir();
    const jobs: Array<() => Promise<JsonResourceDefault | undefined>> = [];
    const scenes = resourceFiles.filter(file => file.jsonContent?._resourceType === 'scene');
    this.tileAnimationPlans = [];
    const originalBackgrounds = new Map<string, string>();
    for (const file of scenes) for (const layer of (file.jsonContent as any).backgrounds ?? []) {
      originalBackgrounds.set(`${file.jsonContent?.id}:${layer.layerId}`, layer.backgroundId ?? '');
    }
    const backgrounds = resourceFiles.filter(file => file.jsonContent?._resourceType === 'background');
    const paletteResources = resourceFiles.filter(file => file.jsonContent?._resourceType === 'palette');
    const paletteSettings = resourceFiles.find(file => file.jsonContent?._resourceType === 'palettes')?.jsonContent as any;
    const settings = resourceFiles.find(file => file.jsonContent?._resourceType === 'settings')?.jsonContent as any;
    const paletteDirectory = path.join(this.buildDir, `.tile-palettes-${scratchKey}`);
    const palettePaths = new Map<string, string>();
    if (fs.existsSync(paletteDirectory)) fs.rmSync(paletteDirectory, { recursive: true, force: true });
    const defaultSlots: Array<string | null> = Array.from({ length: 16 }, (_, index) => settings?.colorPaletteIds?.[index] ?? null);
    const paletteDefinitions = [
      ...DEFAULT_PALETTES,
      ...paletteResources.map(file => file.jsonContent),
      ...(Array.isArray(paletteSettings?.palettes) ? paletteSettings.palettes : []),
    ];
    const requiredPaletteIds = new Set<string>();
    defaultSlots.forEach((id, slot) => {
      const palette = paletteDefinitions.find((palette: any) => palette.id === id);
      if (palette) paletteDefinitions.push({ ...palette, id: `__slot__:${slot}` });
    });
    for (const sceneFile of scenes) {
      const scene = sceneFile.jsonContent as any;
      for (const layer of Array.isArray(scene.backgrounds) ? scene.backgrounds : []) {
        const hasTileMap = Array.isArray(layer.tileMap) && layer.tileMap.some((row: unknown) => Array.isArray(row) && row.some(tile => Number(tile) >= 0));
        const hasColorize = Array.isArray(layer.tilePaletteIds) && layer.tilePaletteIds.some((row: unknown) => Array.isArray(row) && row.some(paletteId => typeof paletteId === 'string' && paletteId !== '__original__'));
        if (!hasTileMap && !hasColorize) continue;
        for (const row of Array.isArray(layer.tilePaletteIds) ? layer.tilePaletteIds : []) {
          for (const paletteId of Array.isArray(row) ? row : []) {
            if (typeof paletteId === 'string' && paletteId !== '__original__') requiredPaletteIds.add(paletteId);
          }
        }

      }
    }
    if (requiredPaletteIds.size) fs.mkdirSync(paletteDirectory, { recursive: true });
    for (const palette of paletteDefinitions) {
      if (typeof palette?.id !== 'string' || !requiredPaletteIds.has(palette.id) || !Array.isArray(palette.colors)) continue;
      const palettePath = path.join(paletteDirectory, `${this.sanitizeFilename(palette.id)}.png`);
      await this.createPaletteImage(palettePath, palette.colors);
      palettePaths.set(palette.id, palettePath);
    }

    for (const sceneFile of scenes) {
      const scene = sceneFile.jsonContent as any;
      if (!Array.isArray(scene.backgrounds)) continue;

      for (const layer of scene.backgrounds) {
        jobs.push(async () => {
        if (Array.isArray(layer.tileMap)) {
          const columns = Math.ceil((Number(scene.width) || 240) / (Number(scene.gridSize) === 16 ? 16 : 8));
          // The editor ignores empty cells. Old erase operations could leave
          // flip metadata there; never reinterpret it as a runtime map edit.
          layer.tileMapCellOverrides = (layer.tileMapCellOverrides ?? []).filter((cell: any) =>
            Number(layer.tileMap[Math.floor(cell.index / columns)]?.[cell.index % columns] ?? -1) >= 0);
        }
        const hasTileMap = Array.isArray(layer.tileMap) && layer.tileMap.some((row: unknown) => Array.isArray(row) && row.some(tile => Number(tile) >= 0));
        const hasColorize = Array.isArray(layer.tilePaletteIds) && layer.tilePaletteIds.some((row: unknown) => Array.isArray(row) && row.some(paletteId => typeof paletteId === 'string' && paletteId !== '__original__'));
        if (!hasTileMap && !hasColorize) return;
        const referencedPaletteIds = new Set<string>();
        for (const row of Array.isArray(layer.tilePaletteIds) ? layer.tilePaletteIds : []) {
          for (const paletteId of Array.isArray(row) ? row : []) {
            if (typeof paletteId === 'string' && paletteId !== '__original__') referencedPaletteIds.add(paletteId);
          }
        }
        const missingPalette = [...referencedPaletteIds].find(id => !palettePaths.has(id));
        if (missingPalette) {
          throw new Error(`Unknown tile palette '${missingPalette}' referenced by scene ${scene.id ?? '<scene>'} layer ${layer.layerId ?? 0}`);
        }
        const source = backgrounds.find(file => file.jsonContent?.id === layer.backgroundId)?.jsonContent;
        const tilesetId = layer.selectedTilesetId;
        const tilesetIds = new Set<string>();
        if (hasTileMap) {
          layer.tileMap.forEach((row: number[], rowIndex: number) => row.forEach((tile: number, colIndex: number) => {
            if (Number(tile) < 0) return;
            const id = layer.tileMapTilesetIds?.[rowIndex]?.[colIndex] ?? tilesetId;
            if (typeof id === 'string' && id) tilesetIds.add(id);
          }));
        }
        if (hasTileMap && !tilesetIds.size) {
          throw new Error(`Cannot materialize scene ${scene.id ?? '<scene>'} layer ${layer.layerId ?? 0}: painted tiles have no source tileset`);
        }

        const logicalWidth = Math.round(Number(scene.width) || Number(source?.imageWidth) || 240);
        const logicalHeight = Math.round(Number(scene.height) || Number(source?.imageHeight) || 160);
        regularBgDimensions(logicalWidth, logicalHeight);
        const derivedId = `derived_${String(scene.id).replace(/[^a-zA-Z0-9_]/g, '_')}_layer_${layer.layerId}`;
        const derivedFilename = `${derivedId}.bmp`;
        const destination = path.join(graphicsDir, derivedFilename);
        // A painted layer is valid even when it started empty. In that case
        // create an indexed transparent base at the scene dimensions, then
        // replay the same tile recipe used by non-empty backgrounds.
        const sourceBmp = source && typeof source.filename === 'string'
          ? path.join(graphicsDir, this.toBmpFilename(source.filename))
          : path.join(graphicsDir, `${derivedId}_base.bmp`);
        if (!source) {
          const width = logicalWidth;
          const height = logicalHeight;
          await this.execFileAsync(this.getMagickPath(), ['-size', `${width}x${height}`, 'xc:none', '-compress', 'None', '-type', 'Palette', `BMP3:${sourceBmp}`]);
        }
        const availableTilesetBmps = new Map<string, string>();
        if (hasTileMap) {
          for (const id of tilesetIds) {
            const sourceKey = id.startsWith('auto-tile:')
              ? `auto-tile:${this.sanitizeFilename(id.slice('auto-tile:'.length)).replace(/\.[^/.]+$/, '')}`
              : this.sanitizeFilename(id).replace(/\.[^/.]+$/, '');
            const sourcePath = this.tilesetSourcePaths.get(sourceKey);
            if (sourcePath) availableTilesetBmps.set(id, sourcePath);
          }
        }
        const missingTileSources = hasTileMap ? [...tilesetIds].filter(id => !availableTilesetBmps.has(id)) : [];
        if (!fs.existsSync(sourceBmp) || missingTileSources.length) {
          // A transparent base is temporary input only. Never leave it in
          // Graphics: Butano treats every BMP there as a real asset and then
          // asks for a matching JSON descriptor.
          if (!source && fs.existsSync(sourceBmp)) fs.rmSync(sourceBmp, { force: true });
          if (missingTileSources.length) {
            throw new Error(`Missing tile source image(s) for scene ${scene.id ?? '<scene>'} layer ${layer.layerId ?? 0}: ${missingTileSources.join(', ')}. Add each image to its matching assets/tilesets or assets/auto-tiles folder.`);
          }
          throw new Error(`Cannot materialize scene ${scene.id ?? '<scene>'} layer ${layer.layerId ?? 0}: background graphic is unavailable (${source?.filename ?? '<empty layer>'})`);
        }

        const grid = Number(scene.gridSize) === 16 ? 16 : 8;
        const mapColumns = Math.ceil(logicalWidth / grid);
        const paintedOverrides = (layer.tileMapCellOverrides ?? []).filter((cell: any) => Number(layer.tileMap?.[Math.floor(cell.index / mapColumns)]?.[cell.index % mapColumns] ?? -1) >= 0);
        const retainRuntimeOverrides = () => {
          // Painted cells are baked before Butano deduplicates and reorders tiles.
          // Their editor source indices cannot be used as runtime tile indices.
          layer.tileMapCellOverrides = (layer.tileMapCellOverrides ?? []).filter((cell: any) => !paintedOverrides.includes(cell));
        };
        const sizedBase = path.join(graphicsDir, `${derivedId}_sized_base.bmp`);
        fs.writeFileSync(sizedBase, fitRegularBgBmp(fs.readFileSync(sourceBmp), logicalWidth, logicalHeight).data);
        const colorizedBase = path.join(graphicsDir, `${derivedId}_colorized_base.bmp`);
        const compositionBase = hasColorize ? colorizedBase : sizedBase;
        if (hasColorize) await this.composeColorizedBackground(sizedBase, colorizedBase, layer.tilePaletteIds, grid, palettePaths);
        if (hasTileMap) {
          await this.composeTileLayer(compositionBase, availableTilesetBmps, destination, layer.tileMap, grid, layer.tileMapTilesetIds, tilesetId, layer.tilePaletteIds, palettePaths, paintedOverrides, mapColumns);
        } else {
          fs.copyFileSync(compositionBase, destination);
          const indices = this.paletteSourceIndices.get(compositionBase);
          if (indices) this.paletteSourceIndices.set(destination, indices);
        }
        if (fs.existsSync(sizedBase)) fs.rmSync(sizedBase);
        if (hasColorize && fs.existsSync(colorizedBase)) fs.rmSync(colorizedBase);
        if (!source && fs.existsSync(sourceBmp)) fs.rmSync(sourceBmp);
        const padded = fitRegularBgBmp(fs.readFileSync(destination), logicalWidth, logicalHeight);
        fs.writeFileSync(destination, padded.data);
        fs.writeFileSync(path.join(graphicsDir, `${derivedId}.json`), JSON.stringify({ type: 'regular_bg' }, null, 2));

        layer.backgroundId = derivedId;
        retainRuntimeOverrides();
        return {
          ...(source ?? { _resourceType: 'background', autoColor: true, tileColors: '', imageWidth: Number(scene.width) || 240, imageHeight: Number(scene.height) || 160 }),
          imageWidth: padded.width,
          imageHeight: padded.height,
          id: derivedId,
          name: derivedId,
          filename: derivedFilename,
        };
        });
      }
    }

    // Keep every original background available to runtime events such as
    // Change Background. A resource does not need to be assigned to a scene
    // layer in order to be selected later by an event.
    try {
      const results = await runBuildJobs(jobs, parallel, this.cancellation);
      const derived = results.filter((resource): resource is JsonResourceDefault => resource !== undefined);
      derived.push(...await this.materializeTileAnimationLayers(resourceFiles, derived, originalBackgrounds, palettePaths));
      if (defaultSlots.some(Boolean)) {
        const definitions = new Map<string, string[]>(paletteDefinitions.map((palette: any) => [palette.id, palette.colors]));
        for (const resource of derived) {
          const owner = scenes.flatMap(file => {
            const scene = file.jsonContent as any;
            return (scene.backgrounds ?? []).map((layer: any) => ({ scene, layer }));
          }).find(({ scene, layer }: any) => [
            `derived_${String(scene.id).replace(/[^a-zA-Z0-9_]/g, '_')}_layer_${layer.layerId}`,
            `animated_${String(scene.id).replace(/[^a-zA-Z0-9_]/g, '_')}_layer_${layer.layerId}`,
          ].includes(String(resource.id)));
          if (!owner) continue;
          const { scene, layer } = owner;
          const filename = path.join(graphicsDir, String(resource.filename));
          const image = await this.readGraphicRgba(filename, true);
          const grid = Number(scene.gridSize) === 16 ? 16 : 8;
          const frames = (resource as any).__paletteFrames;
          const encoded = encodeSlotPalettePixels(image.rgba, image.width, defaultSlots, definitions, (x, y) => {
            if (frames && y >= Number(resource.imageHeight)) return frames[Math.floor(y / 8)]?.[Math.floor(x / 8)];
            const row = Math.floor(y / grid), col = Math.floor(x / grid);
            return layer.tilePaletteIds?.[row]?.[col];
          }, (x, y) => {
            const source = this.paletteSourceIndices.get(filename);
            return source && x < source.width ? source.indices[y * source.width + x] : undefined;
          });
          if (encoded.bindings.length) {
            fs.writeFileSync(filename, encodeSpriteBmp(encoded.rgba, image.width, image.height));
            (resource as any).__slotPaletteBindings = encoded.bindings;
          }
          delete (resource as any).__paletteFrames;
        }
      }
      for (const resource of derived) if (resource?.filename) this.preparedGraphics.add(path.parse(resource.filename).name);
      return derived;
    } finally {
      this.paletteSourceIndices.clear();
      if (fs.existsSync(paletteDirectory)) fs.rmSync(paletteDirectory, { recursive: true, force: true });
    }
  }

  private async materializeTileAnimationLayers(resources: ResourceFile[], derived: JsonResourceDefault[], originalBackgrounds: Map<string, string>, palettePaths: Map<string, string>): Promise<JsonResourceDefault[]> {
    const graphics = this.getGraphicsDir();
    const backgrounds: any[] = [...resources.map(resource => resource.jsonContent), ...derived].filter(resource => resource?._resourceType === 'background');
    const output: JsonResourceDefault[] = [];
    for (const resource of resources) {
      const scene = resource.jsonContent as any;
      if (scene?._resourceType !== 'scene' || !scene.tileAnimations?.length) continue;
      for (const layer of scene.backgrounds ?? []) {
        const animations = scene.tileAnimations.filter((animation: any) => Number(animation.layerId) === Number(layer.layerId));
        if (!animations.length || !layer.backgroundId) continue;
        const source = backgrounds.find(background => background.id === layer.backgroundId);
        if (!source?.filename) throw new Error(`Tile animation background missing in scene ${scene.name || scene.id}, layer ${layer.layerId}`);
        const graphic = `animated_${String(scene.id).replace(/[^a-zA-Z0-9_]/g, '_')}_layer_${layer.layerId}`;
        const basePath = path.join(graphics, this.toBmpFilename(source.filename));
        const base = await this.readPaletteIndexedGraphic(basePath);
        const columns = base.width / 8, area = columns * (base.height / 8);
        const originalBackground = originalBackgrounds.get(`${scene.id}:${layer.layerId}`);
        const sources = new Map<string, string>();
        const dimensions = new Map<string, { width: number; height: number }>();
        const resolveSource = async (id: string) => {
          if (dimensions.has(id)) return dimensions.get(id)!;
          const key = id.startsWith('auto-tile:') ? `auto-tile:${this.sanitizeFilename(id.slice(10)).replace(/\.[^/.]+$/, '')}` : this.sanitizeFilename(id).replace(/\.[^/.]+$/, '');
          const background = backgrounds.find(item => item.id === id);
          const filename = this.backgroundSourcePaths.get(id) ?? this.tilesetSourcePaths.get(key) ?? (background?.filename ? path.join(graphics, this.toBmpFilename(background.filename)) : undefined);
          if (!filename || !fs.existsSync(filename)) throw new Error(`Tile animation source '${id}' missing in scene ${scene.name || scene.id}, layer ${layer.layerId}`);
          const { stdout } = await this.execFileAsync(this.getMagickPath(), ['identify', '-format', '%w %h', filename], { windowsHide: true });
          const [width, height] = stdout.trim().split(/\s+/).map(Number);
          sources.set(id, filename); dimensions.set(id, { width, height });
          return { width, height };
        };
        const plan: TileAnimationAssetPlan = { sceneId: scene.id, layerId: Number(layer.layerId), graphic, width: base.width, height: base.height, entries: [] };
        const frameTiles: number[][] = Array.from({ length: base.height / 8 }, () => []);
        const frameSources: string[][] = Array.from({ length: base.height / 8 }, () => []);
        const framePalettes: Array<Array<string | null>> = Array.from({ length: base.height / 8 }, () => []);
        let ordinal = 0;
        const grid = Number(scene.gridSize) === 16 ? 16 : 8;
        for (const animation of animations) {
          const targetId = animation.targetTilesetId || layer.selectedTilesetId || originalBackground || scene.selectedTilesetId;
          const size = await resolveSource(targetId);
          const target = Number(animation.targetTileIndex);
          if (!Number.isInteger(target) || target < 0 || target >= Math.floor(size.width / 8) * Math.floor(size.height / 8)) throw new Error(`Tile animation destination ${target} outside '${targetId}'`);
          const sourceX = (target % Math.floor(size.width / 8)) * 8, sourceY = Math.floor(target / Math.floor(size.width / 8)) * 8;
          const groups = new Map<string, number[]>();
          const addTarget = (x: number, y: number, painted: boolean) => {
            if (x < 0 || y < 0 || x >= base.width || y >= base.height) return;
            const palette = layer.tilePaletteIds?.[Math.floor(y / grid)]?.[Math.floor(x / grid)];
            const paletteId = palette && palette !== '__original__' ? palette : '';
            const targets = groups.get(paletteId) ?? [];
            targets.push((y / 8) * columns + x / 8); groups.set(paletteId, targets);
          };
          if (targetId === originalBackground) {
            if (!(Number(layer.tileMap?.[Math.floor(sourceY / grid)]?.[Math.floor(sourceX / grid)] ?? -1) >= 0)) addTarget(sourceX, sourceY, false);
          } else {
            for (const [rowIndex, row] of (layer.tileMap ?? []).entries()) for (const [columnIndex, tile] of row.entries()) {
              if (!Number.isInteger(tile) || tile < 0) continue;
              const id = layer.tileMapTilesetIds?.[rowIndex]?.[columnIndex] ?? layer.selectedTilesetId ?? scene.selectedTilesetId;
              if (id !== targetId) continue;
              const perRow = Math.floor(size.width / grid);
              const x = (tile % perRow) * grid, y = Math.floor(tile / perRow) * grid;
              if (sourceX >= x && sourceX < x + grid && sourceY >= y && sourceY < y + grid) addTarget(columnIndex * grid + sourceX - x, rowIndex * grid + sourceY - y, true);
            }
          }
          if (!groups.size) {
            console.warn(`..: Ignoring tile animation '${animation.name || animation.id || target}' in scene ${scene.name || scene.id}, layer ${layer.layerId}: destination from '${targetId}' is no longer painted in this layer`);
            continue;
          }
          for (const [palette, targets] of groups) {
            const frames: number[] = [];
            for (const [index, frame] of animation.frameTileIndices.entries()) {
              const id = animation.frameTilesetIds?.[index] || targetId;
              const frameSize = await resolveSource(id);
              if (!Number.isInteger(frame) || frame < 0 || frame >= Math.floor(frameSize.width / 8) * Math.floor(frameSize.height / 8)) throw new Error(`Tile animation frame ${frame} outside '${id}'`);
              const cell = area + ordinal++, row = Math.floor(cell / columns), column = cell % columns;
              frameTiles[row] ??= []; frameSources[row] ??= []; framePalettes[row] ??= [];
              frameTiles[row][column] = frame; frameSources[row][column] = id; framePalettes[row][column] = palette || '__original__';
              frames.push(cell);
            }
            plan.entries.push({ animation: { ...animation }, targets, frames });
          }
        }
        if (!plan.entries.length) {
          scene.tileAnimations = scene.tileAnimations.filter((animation: any) => Number(animation.layerId) !== Number(layer.layerId));
          continue;
        }
        if (plan.entries.length > 32) throw new Error(`Scene ${scene.name || scene.id}, layer ${layer.layerId}: tile animation palette variants exceed 32`);
        const maps = 1 + Math.ceil(ordinal / area), height = base.height * maps;
        const rgba = new Uint8Array(base.width * height * 4);
        rgba.set(base.rgba);
        const temporary = path.join(graphics, `.${graphic}.base.bmp`), destination = path.join(graphics, `${graphic}.bmp`);
        fs.writeFileSync(temporary, encodeSpriteBmp(rgba, base.width, height));
        const baseIndices = new Uint8Array(base.width * height);
        baseIndices.set(base.indices);
        this.paletteSourceIndices.set(temporary, { width: base.width, indices: baseIndices });
        try {
          await this.composeTileLayer(temporary, sources, destination, frameTiles, 8, frameSources, undefined, framePalettes, palettePaths);
        } finally {
          this.paletteSourceIndices.delete(temporary);
          fs.rmSync(temporary, { force: true });
        }
        // Extra maps are replacement sheets in ROM; runtime uses only map 0.
        const descriptor = { type: 'regular_bg', height: base.height, bpp_mode: 'bpp_8', flipped_tiles_reduction: false, tiles_compression: 'none', map_compression: 'none', palette_compression: 'none' };
        fs.writeFileSync(path.join(graphics, `${graphic}.json`), JSON.stringify(descriptor, null, 2));
        layer.backgroundId = graphic;
        this.preparedGraphics.add(graphic);
        this.tileAnimationPlans.push(plan);
        output.push({ ...source, id: graphic, name: graphic, filename: `${graphic}.bmp`, imageWidth: base.width, imageHeight: base.height, __paletteFrames: framePalettes } as any);
      }
    }
    return output;
  }

  /**
   * Builds the dialogue frame as a regular background instead of scaling a
   * 32x32 sprite.  Scaling the sprite also scales its 8px border, which is
   * why the frame looked distorted in the game.
   */
  public async materializeDialogueFrame(sourceFilename = 'common_frame.png', outputPrefix = 'dialogue_frame'): Promise<void> {
    const graphicsDir = this.getGraphicsDir();
    // Full-screen menus are frameless. Remove artifacts from older builds too.
    for (const extension of ['bmp', 'json']) {
      fs.rmSync(path.join(graphicsDir, `menu_frame_fullscreen_sprite.${extension}`), { force: true });
    }
    retireBuildGraphic(this.buildDir, 'menu_frame_fullscreen_sprite');
    const sourceBase = this.sanitizeFilename(path.basename(sourceFilename)).replace(/\.[^/.]+$/, '');
    const sourcePath = [
      path.join(graphicsDir, `${sourceBase}.bmp`),
      path.join(graphicsDir, `${sourceBase}.png`),
    ].find(candidate => fs.existsSync(candidate));
    if (!sourcePath) {
      throw new Error(`Dialogue frame source not found: ${sourceFilename}`);
    }

    const image = await this.readGraphicRgba(sourcePath, true);
    const palette = indexedPalette(fs.readFileSync(sourcePath));
    // Compose pixels directly: an RGB conversion must never choose which
    // palette entry becomes transparent or reorder the frame's source colors.
    const frames = [
      { name: `${outputPrefix}_sprite`, width: 240, height: 64, left: 8, sheetWidth: 256, sheetHeight: 64 },
      { name: `${outputPrefix}_side_1_sprite`, width: 60, height: 160, left: 0, sheetWidth: 64, sheetHeight: 192 },
      { name: `${outputPrefix}_side_2_sprite`, width: 120, height: 160, left: 0, sheetWidth: 128, sheetHeight: 192 },
    ];
    const coordinate = (value: number, size: number, sourceSize: number) =>
      value < 8 ? value : value >= size - 8 ? sourceSize - 8 + value - (size - 8) : 8 + (value - 8) % 8;
    for (const frame of frames) {
      const rgba = new Uint8Array(frame.sheetWidth * frame.sheetHeight * 4);
      for (let y = 0; y < frame.height; y++) for (let x = 0; x < frame.width; x++) {
        const sourceX = coordinate(x, frame.width, image.width);
        const sourceY = coordinate(y, frame.height, image.height);
        const sourceOffset = (sourceY * image.width + sourceX) * 4;
        rgba.set(image.rgba.subarray(sourceOffset, sourceOffset + 4), (y * frame.sheetWidth + frame.left + x) * 4);
      }
      fs.writeFileSync(path.join(graphicsDir, frame.name + '.bmp'), encodeSpriteBmp(rgba, frame.sheetWidth, frame.sheetHeight, palette));
      fs.writeFileSync(path.join(graphicsDir, frame.name + '.json'), JSON.stringify({ type: 'sprite', width: 64, height: 64 }, null, 2));
      this.preparedGraphics.add(frame.name);
    }
  }

  private toBmpFilename(filename: string): string {
    return this.sanitizeFilename(filename).replace(/\.[^/.]+$/, '.bmp');
  }

  private getMagickPath(): string {
    if (this.magickPath) return this.magickPath;
    const executable = process.platform === 'win32' ? 'magick.exe' : 'magick';
    const localCandidates = [
      path.resolve(this.__dirname, 'bin', 'image-magick', executable),
      path.resolve(this.__dirname, '..', 'bin', 'image-magick', executable),
      path.resolve(this.__dirname, '..', '..', '..', '..', 'bin', 'image-magick', executable),
    ];
    const localPath = localCandidates.find(candidate => fs.existsSync(candidate));
    if (localPath) return localPath;
    return isDev
      ? path.join(this.__dirname, '..', 'bin', 'image-magick', executable)
      : path.join(process.resourcesPath ?? '', 'bin', 'image-magick', executable);
  }

  private async createPaletteImage(destination: string, colors: unknown[]): Promise<void> {
    const normalized = colors.filter((color): color is string => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)).slice(0, 16);
    while (normalized.length < 16) normalized.push('#000000');
    const args = normalized.flatMap(color => ['-size', '1x1', `xc:${color}`]);
    args.push('+append', `PNG32:${destination}`);
    await this.execFileAsync(this.getMagickPath(), args);
  }

  public async readTransitionPixels(filename: string) {
    return this.readGraphicRgba(filename, false, false);
  }

  private async readGraphicRgba(filename: string, indexed = false, opaqueNonzero = true) {
    const { stdout: dimensions } = await this.execFileAsync(this.getMagickPath(), ['identify', '-format', '%w %h', filename]);
    const [width, height] = dimensions.trim().split(/\s+/).map(Number);
    const { stdout } = await this.execFileAsync(this.getMagickPath(), [filename, '-alpha', 'on', '-depth', '8', 'RGBA:-'], { encoding: 'buffer', maxBuffer: width * height * 4 + 1024, windowsHide: true });
    const rgba = new Uint8Array(stdout);
    const mask = indexed ? indexedTransparency(fs.readFileSync(filename)) : null;
    if (mask) for (let pixel = 0; pixel < mask.length; ++pixel) if (mask[pixel]) rgba[pixel * 4 + 3] = 0;
    if (opaqueNonzero) for (let offset = 3; offset < rgba.length; offset += 4) if (rgba[offset]) rgba[offset] = 255;
    return { width, height, rgba };
  }

  private async readPaletteIndexedGraphic(filename: string) {
    const image = await this.readGraphicRgba(filename, true);
    const cached = this.paletteSourceIndices.get(filename);
    if (cached) return { ...image, indices: cached.indices };
    let indices = indexedPixelIndices(fs.readFileSync(filename));
    if (!indices) {
      indices = new Uint8Array(image.width * image.height);
      const colors = new Map<string, number>();
      for (let pixel = 0; pixel < indices.length; ++pixel) {
        const at = pixel * 4;
        if (!image.rgba[at + 3]) continue;
        const key = `${image.rgba[at]},${image.rgba[at + 1]},${image.rgba[at + 2]}`;
        if (!colors.has(key)) colors.set(key, colors.size);
        indices[pixel] = Math.min(255, colors.get(key)!);
      }
    }
    return { ...image, indices };
  }

  private async composeTileLayer(sourceBmp: string, tilesetBmps: Map<string, string>, destination: string, tileMap: number[][], grid: number, tileMapTilesetIds?: Array<Array<string | null>>, fallbackTilesetId?: string, tilePaletteIds?: Array<Array<string | null>>, palettePaths: Map<string, string> = new Map(), overrides: Array<{ index: number; horizontalFlip?: boolean; verticalFlip?: boolean }> = [], mapColumns = tileMap[0]?.length ?? 0): Promise<void> {
    const base = await this.readPaletteIndexedGraphic(sourceBmp);
    const output = new Uint8Array(base.rgba), indices = new Uint8Array(base.indices);
    const sources = new Map<string, Awaited<ReturnType<AssetBuilder['readPaletteIndexedGraphic']>>>();
    const palettes = new Map<string, Uint8Array>();
    for (const [id, filename] of tilesetBmps) sources.set(id, await this.readPaletteIndexedGraphic(filename));
    for (const [id, filename] of palettePaths) palettes.set(id, (await this.readGraphicRgba(filename)).rgba);
    for (let row = 0; row < tileMap.length; ++row) for (let col = 0; col < tileMap[row].length; ++col) {
      const tile = Number(tileMap[row][col]);
      if (!Number.isInteger(tile) || tile < 0) continue;
      const id = tileMapTilesetIds?.[row]?.[col] ?? fallbackTilesetId;
      const source = id ? sources.get(id) : undefined;
      if (!source) continue;
      const columns = Math.max(1, Math.floor(source.width / grid));
      const override = overrides.find(cell => cell.index === row * mapColumns + col);
      const palette = palettes.get(tilePaletteIds?.[row]?.[col] ?? '');
      for (let y = 0; y < grid; ++y) for (let x = 0; x < grid; ++x) {
        const dx = col * grid + x, dy = row * grid + y;
        if (dx >= base.width || dy >= base.height) continue;
        const sx = tile % columns * grid + (override?.horizontalFlip ? grid - 1 - x : x);
        const sy = Math.floor(tile / columns) * grid + (override?.verticalFlip ? grid - 1 - y : y);
        if (sx >= source.width || sy >= source.height) continue;
        const from = sy * source.width + sx, to = dy * base.width + dx;
        if (!source.rgba[from * 4 + 3]) continue;
        const index = source.indices[from];
        indices[to] = index;
        const replacement = palette && index < 16 ? palette.subarray(index * 4, index * 4 + 3) : source.rgba.subarray(from * 4, from * 4 + 3);
        output.set(replacement, to * 4); output[to * 4 + 3] = 255;
      }
    }
    fs.writeFileSync(destination, encodeSpriteBmp(output, base.width, base.height));
    this.paletteSourceIndices.set(destination, { width: base.width, indices });
  }

  private async composeColorizedBackground(sourceBmp: string, destination: string, tilePaletteIds: Array<Array<string | null>> | undefined, grid: number, palettePaths: Map<string, string>): Promise<void> {
    const image = await this.readPaletteIndexedGraphic(sourceBmp);
    const output = new Uint8Array(image.rgba);
    const palettes = new Map<string, Uint8Array>();
    for (const [id, filename] of palettePaths) palettes.set(id, (await this.readGraphicRgba(filename)).rgba);
    for (let y = 0; y < image.height; ++y) for (let x = 0; x < image.width; ++x) {
      const pixel = y * image.width + x, index = image.indices[pixel];
      if (!output[pixel * 4 + 3] || index >= 16) continue;
      const palette = palettes.get(tilePaletteIds?.[Math.floor(y / grid)]?.[Math.floor(x / grid)] ?? '');
      if (palette) output.set(palette.subarray(index * 4, index * 4 + 3), pixel * 4);
    }
    fs.writeFileSync(destination, encodeSpriteBmp(output, image.width, image.height));
    this.paletteSourceIndices.set(destination, { width: image.width, indices: image.indices });
  }

  private async processAssets(sourcePath: string, actualPath: string, relativeBase: string, resourceFile?: ResourceFile) {
    const bmpPath = await this.convertToBmp(actualPath, relativeBase, resourceFile);
    if (path.extname(bmpPath).toLowerCase() === '.bmp' && relativeBase.toLowerCase().replace(/\\/g, '/').split('/')[0] === 'backgrounds') {
      let bytes = fs.readFileSync(bmpPath);
      if (bytes.length < 54 || ![1, 4, 8].includes(bytes.readUInt16LE(28)) || bytes.readUInt32LE(30) !== 0) {
        await this.convertWithMagick(bmpPath, bmpPath, 'backgrounds', resourceFile);
        bytes = fs.readFileSync(bmpPath);
      }
      const padded = fitRegularBgBmp(bytes);
      fs.writeFileSync(bmpPath, padded.data);
      if (resourceFile?.jsonContent) {
        resourceFile.jsonContent.imageWidth = padded.width;
        resourceFile.jsonContent.imageHeight = padded.height;
      }
    }
    await this.createGraphicsJson(path.dirname(sourcePath), bmpPath, relativeBase, resourceFile);
    this.preparedGraphics.add(path.parse(bmpPath).name);
    return bmpPath;
  }

  /**
   * Determine destination path for asset based on type
   */
  private getAssetDestination(
    sourcePath: string,
    relativePath: string,
    relativeBase = ''
  ): string {
    const ext = path.extname(sourcePath).toLowerCase();
    const baseDir = this.buildDir;

    // Categorize by extension
    if (['.png', '.bmp', '.gif', '.jpg', '.jpeg'].includes(ext)) {
      // Graphics/images
      return path.join(baseDir, 'graphics', relativePath);
    } else if (['.dat', '.bin'].includes(ext)) {
      // Binary data
      return path.join(baseDir, 'data', relativePath);
    } else {
      // Default to base assets directory
      return path.join(baseDir, 'assets', relativePath);
    }
  }

  /**
   * Reject obviously truncated tracker files before they reach the Butano
   * converter. The converter remains the final authority for semantic
   * compatibility; this check gives the editor/build an actionable source
   * diagnostic and never rewrites the original module.
   */
  private validateTrackerModule(sourcePath: string, extension: string): void {
    const bytes = fs.readFileSync(sourcePath);
    const text = (offset: number, length: number) => bytes.subarray(offset, offset + length).toString('ascii');
    const u16 = (offset: number) => offset + 2 <= bytes.length ? bytes.readUInt16LE(offset) : -1;
    const u32 = (offset: number) => offset + 4 <= bytes.length ? bytes.readUInt32LE(offset) : -1;
    const filename = path.basename(sourcePath);
    const invalid = (reason: string): never => {
      throw new Error(`Invalid tracker module ${filename}: ${reason}`);
    };

    if (extension === '.mod') {
      // 15-sample MODs have a 600-byte minimum header; 31-sample variants
      // add the signature at 1080, but both must contain at least the header.
      if (bytes.length < 600) invalid('file is shorter than the minimum MOD header (600 bytes)');
      return;
    }
    if (extension === '.xm') {
      if (bytes.length < 80 || text(0, 17) !== 'Extended Module: ') invalid('missing the XM signature/header');
      const headerSize = u32(60);
      const patterns = u16(70);
      const instruments = u16(72);
      if (headerSize < 20 || 60 + headerSize > bytes.length) invalid('song header exceeds file size');
      if (patterns > 256 || instruments > 128) invalid('header counts exceed editor limits');
      let cursor = 60 + headerSize;
      for (let pattern = 0; pattern < patterns; pattern += 1) {
        if (cursor + 9 > bytes.length) invalid(`pattern ${pattern} header exceeds file size`);
        const patternHeaderSize = u32(cursor);
        const packedSize = u16(cursor + 7);
        if (patternHeaderSize < 9 || cursor + patternHeaderSize + packedSize > bytes.length) {
          invalid(`pattern ${pattern} data exceeds file size`);
        }
        cursor += patternHeaderSize + packedSize;
      }
      for (let instrument = 0; instrument < instruments; instrument += 1) {
        if (cursor + 33 > bytes.length) invalid(`instrument ${instrument + 1} header exceeds file size`);
        const instrumentHeaderSize = u32(cursor);
        const sampleCount = u16(cursor + 27);
        const sampleHeaderSize = u32(cursor + 29);
        if (instrumentHeaderSize < 33 || cursor + instrumentHeaderSize > bytes.length) invalid(`instrument ${instrument + 1} header exceeds file size`);
        if (sampleCount > 0 && (sampleHeaderSize < 40 || cursor + instrumentHeaderSize + sampleCount * sampleHeaderSize > bytes.length)) {
          invalid(`instrument ${instrument + 1} sample headers exceed file size`);
        }
        const sampleHeaders = cursor + instrumentHeaderSize;
        let sampleDataSize = 0;
        for (let sample = 0; sample < sampleCount; sample += 1) sampleDataSize += u32(sampleHeaders + sample * sampleHeaderSize);
        if (sampleHeaders + sampleCount * sampleHeaderSize + sampleDataSize > bytes.length) invalid(`instrument ${instrument + 1} sample data exceeds file size`);
        cursor = sampleHeaders + sampleCount * sampleHeaderSize + sampleDataSize;
      }
      return;
    }
    if (extension === '.s3m') {
      if (bytes.length < 96 || text(44, 4) !== 'SCRM') invalid('missing the S3M signature/header');
      const orders = u16(32);
      const instruments = u16(34);
      const patterns = u16(36);
      const tableEnd = 96 + orders + (instruments + patterns) * 2;
      if (orders < 0 || instruments < 0 || patterns < 0 || tableEnd > bytes.length) invalid('parapointer tables exceed file size');
      for (let index = 0; index < patterns; index++) {
        const pointer = u16(96 + orders + (instruments + index) * 2);
        if (pointer <= 0 || pointer * 16 >= bytes.length) invalid(`pattern ${index} parapointer is outside the file`);
        const patternOffset = pointer * 16;
        const packedLength = u16(patternOffset);
        if (packedLength < 0 || patternOffset + 2 + packedLength > bytes.length) invalid(`pattern ${index} data exceeds file size`);
      }
      return;
    }
    if (bytes.length < 192 || text(0, 4) !== 'IMPM') invalid('missing the IT signature/header');
    const orders = u16(0x20);
    const instruments = u16(0x22);
    const samples = u16(0x24);
    const patterns = u16(0x26);
    const tableEnd = 0xC0 + orders + (instruments + samples + patterns) * 4;
    if (orders < 0 || instruments < 0 || samples < 0 || patterns < 0 || tableEnd > bytes.length) invalid('pointer tables exceed file size');
    for (let index = 0; index < patterns; index++) {
      const pointer = u32(0xC0 + orders + (instruments + samples) * 4 + index * 4);
      if (pointer <= 0 || pointer >= bytes.length) invalid(`pattern ${index} pointer is outside the file`);
      const packedLength = u16(pointer);
      const rows = u16(pointer + 2);
      if (packedLength < 0 || rows < 1 || pointer + 8 + packedLength > bytes.length) invalid(`pattern ${index} data exceeds file size`);
    }
  }

  /**
   * Copy specific asset types
   */
  public async copyGraphics(
    sourceDir: string,
    options: AssetCopyOptions = {}
  ): Promise<{ copiedCount: number; skippedCount: number }> {
    const destDir = path.join(this.buildDir, 'graphics');
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }

    return this.copyFromTo(sourceDir, destDir, options);
  }

  /**
   * Copy audio assets
   */
  public async copyAudio(
    sourceDir: string,
    options: AssetCopyOptions = {}
  ): Promise<{ copiedCount: number; skippedCount: number }> {
    const destDir = path.join(this.buildDir, 'audio');
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }

    return this.copyFromTo(sourceDir, destDir, options);
  }

  /**
   * Generic copy from source to destination
   */
  private async copyFromTo(
    sourceDir: string,
    destDir: string,
    options: AssetCopyOptions
  ): Promise<{ copiedCount: number; skippedCount: number }> {
    const { overwrite = true, verbose = false } = options;

    if (!fs.existsSync(sourceDir)) {
      return { copiedCount: 0, skippedCount: 0 };
    }

    let copiedCount = 0;
    let skippedCount = 0;

    const copyRecursive = (src: string, dst: string) => {
      const entries = fs.readdirSync(src, { withFileTypes: true });

      for (const entry of entries) {
        this.cancellation?.check();
        const srcPath = path.join(src, entry.name);
        const dstPath = path.join(dst, entry.name);

        if (entry.isDirectory()) {
          if (!fs.existsSync(dstPath)) {
            fs.mkdirSync(dstPath, { recursive: true });
          }
          copyRecursive(srcPath, dstPath);
        } else if (entry.isFile()) {
          if (!fs.existsSync(dstPath) || overwrite) {
            fs.copyFileSync(srcPath, dstPath);
            if (verbose) {
              console.log('..: Copied:', entry.name);
            }
            copiedCount++;
          } else {
            skippedCount++;
          }
        }
      }
    };

    copyRecursive(sourceDir, destDir);
    return { copiedCount, skippedCount };
  }

  /**
   * Get graphics directory path
   */
  public getGraphicsDir(): string {
    return path.join(this.buildDir, 'graphics');
  }

  private removeLegacyTilesetGraphics(): void {
    const legacyTileSourceDir = path.join(this.buildDir, '.tile-source');
    if (fs.existsSync(legacyTileSourceDir)) fs.rmSync(legacyTileSourceDir, { recursive: true, force: true });

    const graphicsDir = this.getGraphicsDir();
    if (!fs.existsSync(graphicsDir)) return;

    for (const entry of fs.readdirSync(graphicsDir, { withFileTypes: true })) {
      if (!entry.isFile() || path.extname(entry.name).toLowerCase() !== '.json') continue;
      const descriptorPath = path.join(graphicsDir, entry.name);
      try {
        const descriptor = JSON.parse(fs.readFileSync(descriptorPath, 'utf8'));
        if (descriptor.type !== 'palette_bitmap') continue;
        const bitmapPath = path.join(graphicsDir, `${path.basename(entry.name, path.extname(entry.name))}.bmp`);
        if (fs.existsSync(bitmapPath)) fs.rmSync(bitmapPath, { force: true });
        fs.rmSync(descriptorPath, { force: true });
      } catch {
        // Leave unrelated or malformed graphics descriptors untouched.
      }
    }
  }

  /**
   * Get audio directory path
   */
  public getAudioDir(): string {
    return path.join(this.buildDir, 'audio');
  }

  /**
   * Get assets directory path
   */
  public getAssetsDir(): string {
    return path.join(this.buildDir, 'assets');
  }

  /**
   * Create a .json descriptor for a graphic asset
   */
  private async createGraphicsJson(assetPath: string, destDir: string, relativeBase: string, resourceFile?: ResourceFile) {
    const rel = relativeBase.toLowerCase().replace(/\\/g, '/').split('/')[0];
    let type = "sprite";

    if (rel === "backgrounds") {
      type = "regular_bg";
    } else if (rel === "tilesets") {
      type = "palette_bitmap";
    } else if (rel === "backgrounds-hd") {
      type = "direct_bitmap";
    } else if (rel === "sprites") {
      type = "sprite";
    }

    let spriteHeight = resourceFile?.jsonContent?.playerFrameHeight ?? 16;
    if (rel === 'avatars' || rel === 'emotes') {
      const bmp = fs.readFileSync(destDir);
      if (bmp.length >= 26 && bmp.toString('ascii', 0, 2) === 'BM') {
        spriteHeight = Math.abs(bmp.readInt32LE(22));
        const width = bmp.readInt32LE(18);
        if (rel === 'emotes' && (width !== spriteHeight || ![8, 16, 32].includes(width))) {
          throw new Error(`Emote ${path.basename(destDir)} must be exactly 8x8, 16x16 or 32x32 pixels (received ${width}x${spriteHeight})`);
        }
      }
    }
    const jsonContent = {
      type,
      ...(type === 'sprite' ? { height: spriteHeight } : {}),
    };

    const jsonPath = path.join(
      path.dirname(destDir), 
      path.basename(destDir, path.extname(destDir)) + ".json"
    );
    fs.writeFileSync(jsonPath, JSON.stringify(jsonContent, null, 2));
  }

  private async validateAvatarDimensions(sourcePath: string): Promise<void> {
    const { stdout } = await this.execFileAsync(this.getMagickPath(), [sourcePath + '[0]', '-format', '%w %h', 'info:']);
    const [width, height] = stdout.trim().split(/\s+/).map(Number);
    if (width !== height || (width !== 16 && width !== 32))
      throw new Error(`Avatar ${path.basename(sourcePath)} must be exactly 16x16 or 32x32 pixels (received ${width}x${height})`);
  }

  /** 
   * Convert image to BMP format using sharp
   */
  private async convertToBmp(sourcePath: string, relativeBase: string, resourceFile?: ResourceFile) {
    const ext = path.extname(sourcePath).toLowerCase();

    // Only convert if source is not already BMP
    if (['.png', '.gif', '.jpg', '.jpeg'].includes(ext)) {
      const destPath = path.join(
        path.dirname(sourcePath), 
        path.basename(sourcePath, path.extname(sourcePath)) + ".bmp"
      );

      // Chama o LibreSprite em modo batch
      // await this.execFileAsync("libresprite", [
      //   "-b",
      //   sourcePath,
      //   "--save-as",
      //   destPath
      // ]);

      if (relativeBase.toLowerCase().replace(/\\/g, '/').split('/')[0] === 'ui') {
        const image = await this.readGraphicRgba(sourcePath, true);
        fs.writeFileSync(destPath, encodeSpriteBmp(image.rgba, image.width, image.height, indexedPalette(fs.readFileSync(sourcePath))));
      } else {
        await this.convertWithMagick(sourcePath, destPath, relativeBase, resourceFile);
      }

      // Se o nome mudou, apaga o original
      if (sourcePath !== destPath && fs.existsSync(sourcePath)) {
        fs.rmSync(sourcePath);
      }

      return destPath;
    }

    return sourcePath;
  }


  private async convertWithMagick(sourcePath: string, destPath: string, mode: string/*"title" | "backgrounds" | "sprites"*/, resourceFile?: ResourceFile, customizedPalettePath?: string) {
    // magick indexed.png -remap sua_paleta.png -depth 4 BMP3:output_remapped_4bpp.bmp

    // Title (256 colors, 8bpp)
    // magick indexed.png -colors 256 -depth 8 BMP3:output_8bpp.bmp
    // magick indexed.png -remap sua_paleta.png -depth 8 BMP3:output_remapped_8bpp.bmp

    let args: string[];

    const magickPath = this.getMagickPath();

    switch (mode) {
      case "title":
        args = [
          sourcePath,
          "-background", "none",
          customizedPalettePath ? "-remap" : "-colors",
          customizedPalettePath ? customizedPalettePath : "256",
          "-depth", "8",
          "-compress", "None",
          "-type", "Palette",
          `BMP3:${destPath}`
        ];
        break;
      case "backgrounds":
        // Keep the source colors available for the scene's 4/8 bpp planner.
        args = [
          sourcePath,
          "-background", "none",
          "-colors", "256",
          "-depth", "8",
          "-compress", "None",
          "-type", "Palette",
          `BMP3:${destPath}`
        ];

        break;
      case "sprites":
        args = [
          sourcePath,
          "-background", "none",
          "-colors", "256",
          "-depth", "8",
          "-compress", "None",
          "-type", "Palette",
          `BMP3:${destPath}`
        ];
        break;
      default:
        args = [
          sourcePath,
          "-background", "none",
          customizedPalettePath ? "-remap" : "-colors",
          customizedPalettePath ? customizedPalettePath : "256", // customizedPalettePath inserir customPalette.png
          "-depth", "8",
          "-compress", "None",
          "-type", "Palette",
          `BMP3:${destPath}`
        ];
        break;
    }

    /*const { stdout, stderr } = */await this.execFileAsync(magickPath, args);
    // console.log("..: execFileAsync stdout:", stdout);
    // console.log("..: execFileAsync stderr:", stderr);

    // const proc = spawn(magickPath, args);
    // proc.stdout.on("data", data => console.log(data.toString()));
    // proc.stderr.on("data", data => console.error(data.toString()));
    // proc.on("close", code => console.log("Processo finalizado com código", code));

    return destPath;

  }

  /**
   * Sanitize file name to meet Butano FileInfo.validate rules:
   * - lowercase letters only for first char
   * - allowed characters: lowercase letters, digits and underscore
   * - only one dot before the extension
   */
  private sanitizeFilename(original: string): string {
    // Separate base and extension (use last dot)
    const idx = original.lastIndexOf('.');
    const base = idx >= 0 ? original.slice(0, idx) : original;
    const ext = idx >= 0 ? original.slice(idx + 1) : '';

    // Normalize and remove diacritics
    let s = base.normalize('NFD').replace(/\p{Diacritic}/gu, '');

    // Replace invalid chars with underscore, keep lowercase letters and digits
    s = s.replace(/[^A-Za-z0-9_]/g, '_').toLowerCase();

    // Ensure starts with a lowercase letter
    if (!/^[a-z]/.test(s)) {
      s = 'a_' + s;
    }

    // Collapse multiple underscores
    s = s.replace(/_+/g, '_');

    // Ensure extension is lowercase
    const newExt = ext.toLowerCase();

    return newExt ? `${s}.${newExt}` : s;
  }
}

export default AssetBuilder;
