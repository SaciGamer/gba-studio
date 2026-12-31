import { BuildCancellation, managedExecFile } from '../../services/BuildCancellation';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createSpriteCanvasPlan, GBA_OBJ_GRAPHICS_BYTES } from './spriteCanvasPlan';
import { composeSpriteCanvas, encodeSpriteBmp, indexedPixelIndices } from './spriteCanvasPixels';
import { DiskAssetCache, assetConverterSignature } from './DiskAssetCache';
import { compactSpriteStrip } from '../../../shared/compactSpriteStrip';

export async function materializeSpriteCanvas(resource: any, sourcePath: string, graphicsDir: string, magickPath: string, sourceFingerprint?: string, sharedCache?: DiskAssetCache, cancellation?: BuildCancellation, paletteSlots: Array<string[] | undefined> = []): Promise<boolean> {
    const execute = managedExecFile(cancellation);
    await cancellation?.checkpoint();
    const cache = sharedCache ?? new DiskAssetCache(path.dirname(graphicsDir), '.generated-graphics-cache.json', path.dirname(sourcePath), assetConverterSignature('sprite-canvas-v4', magickPath));
    const key = String(resource.id ?? resource.filename);
    const fingerprint = sourceFingerprint ?? '';
    const cached = sourceFingerprint ? cache.restore(key, fingerprint, result => typeof result.graphicsName === 'string'
        && Array.isArray(result.animations) && result.width > 0 && result.height > 0 && result.frameWidth > 0 && result.frameHeight > 0) : null;
    if (cached) { resource.__spriteCanvas = cached; return false; }
    const dimensions = await execute(magickPath, [sourcePath + '[0]', '-format', '%w %h', 'info:'], { windowsHide: true });
    const [width, height] = dimensions.stdout.trim().split(/\s+/).map(Number);
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0)
        throw new Error(`Cannot read sprite dimensions: ${sourcePath}`);
    const plan = createSpriteCanvasPlan(resource, width, height);
    if (resource.sourceFolder === 'emotes' || resource.sourceFolder === 'avatars') {
        const allowedSizes = resource.sourceFolder === 'emotes' ? [8, 16, 32] : [16, 32];
        if (plan.canvasWidth !== plan.canvasHeight || !allowedSizes.includes(plan.canvasWidth)
            || plan.partsColumns !== 1 || plan.partsRows !== 1) {
            throw new Error(`Animated ${resource.sourceFolder === 'emotes' ? 'emote' : 'avatar'} "${resource.name ?? resource.filename}" needs a square canvas of ${allowedSizes.map(size => `${size}×${size}`).join(', ')} pixels.`);
        }
    }
    let hash = 2166136261;
    for (const character of String(resource.id ?? resource.filename))
        hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
    const label = String(resource.id ?? resource.filename).normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^A-Za-z0-9_]/g, '_').toLowerCase().slice(0, 40);
    const graphicsName = `gbas_canvas_${label}_${hash.toString(16)}`;
    fs.mkdirSync(graphicsDir, { recursive: true });
    const bitmapPath = path.join(graphicsDir, graphicsName + '.bmp');
    const descriptorPath = path.join(graphicsDir, graphicsName + '.json');
    {
        const decoded = await execute(magickPath, [sourcePath + '[0]', '-alpha', 'on', '-depth', '8', 'RGBA:-'], { encoding: 'buffer', maxBuffer: Math.max(1024 * 1024, width * height * 4 + 1024), windowsHide: true });
        const rgba = new Uint8Array(decoded.stdout);
        const indices = indexedPixelIndices(fs.readFileSync(sourcePath));
        if (indices) {
            if (indices.length !== width * height) throw new Error(`Sprite transparency dimensions do not match: ${sourcePath}`);
            for (let pixel = 0; pixel < indices.length; pixel++) if (!indices[pixel]) rgba[pixel * 4 + 3] = 0;
        }
        const canvas = composeSpriteCanvas(rgba, width, height, plan, paletteSlots, indices);
        // Legacy sheets without clips can still address their original cells directly.
        const parts = plan.partsColumns * plan.partsRows;
        const packed = plan.animations.length
            ? compactSpriteStrip(canvas, plan.frameWidth, plan.frameHeight, plan.frames.length, plan.orientation, parts)
            : null;
        if (packed) {
            plan.width = packed.width;
            plan.height = packed.height;
            plan.idleFrame = packed.indices[plan.idleFrame / parts];
            for (const animation of plan.animations)
                animation.frames = animation.frames.map(index => packed.indices[index / parts]);
        }
        let bitmap: Buffer;
        try {
            bitmap = encodeSpriteBmp(packed?.pixels ?? canvas, plan.width, plan.height);
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            throw new Error(`Sprite "${resource.name || resource.filename || resource.id}" (source: ${sourcePath}, id: ${resource.id}): ${detail}`);
        }
        // Butano uses 4 bpp for a BMP with at most 16 palette entries.
        const bytesPerPixel = bitmap.readUInt32LE(46) <= 16 ? 0.5 : 1;
        const frameBytes = plan.partsColumns * plan.partsRows * plan.frameWidth * plan.frameHeight * bytesPerPixel;
        if (frameBytes > GBA_OBJ_GRAPHICS_BYTES)
            throw new Error(`Sprite ${resource.name || resource.filename || resource.id}: canvas ${plan.canvasWidth}x${plan.canvasHeight} exceeds the 32 KiB GBA OBJ graphics memory budget`);
        fs.writeFileSync(bitmapPath, bitmap);
        fs.writeFileSync(descriptorPath, JSON.stringify({ type: 'sprite', width: plan.frameWidth, height: plan.frameHeight }, null, 2));
    }
    // Build-only metadata. Original source rectangles and project files stay intact.
    resource.__spriteCanvas = { graphicsName, width: plan.width, height: plan.height, frameWidth: plan.frameWidth, frameHeight: plan.frameHeight, canvasWidth: plan.canvasWidth, canvasHeight: plan.canvasHeight, partsColumns: plan.partsColumns, partsRows: plan.partsRows, idleFrame: plan.idleFrame, animations: plan.animations };
    cache.store(key, fingerprint, [bitmapPath, descriptorPath], resource.__spriteCanvas);
    if (!sharedCache) cache.finish(false);
    return true;
}
