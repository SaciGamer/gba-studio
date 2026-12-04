import fs from 'node:fs';
import path from 'node:path';
import type { RuntimeResource, RuntimeSprite } from '../types/RuntimeResources';
import type { RuntimeScript, RuntimeScriptValue } from '../types/RuntimeScript';
import { bakeComposedScaleFrames, packComposedScaleBlocks, type ComposedScaleFrame } from './composedSpriteScaleFrames';
import { indexedPalette, indexedPixelIndices } from './spriteCanvasPixels';
import { writeBuildFileIfChanged } from './WriteBuildFile';

function literalScale(value: RuntimeScriptValue | undefined): number | undefined {
  if (typeof value === 'number') return value;
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('value' in value) || typeof value.value !== 'number') return undefined;
  const kind = 'kind' in value ? value.kind : undefined;
  if (kind === 'number' || kind === 'literal' || (kind === undefined && 'type' in value && value.type === 'number')) return value.value;
  return undefined;
}

function collectScaleRanges(resources: readonly RuntimeResource[]) {
  const ranges = new Map<string, { min: number; max: number }>();
  const anisotropicPaths = new Map<string, Map<string, { scaleX: number; scaleY: number }>>();
  const targets = new Map<string, Map<string, { scaleX: number; scaleY: number; duration: number }>>();
  const actors = new Map<string, string>();
  const playerSprites = new Set<string>();
  for (const resource of resources) {
    if (resource._resourceType === 'scene') for (const actor of resource.actors) actors.set(actor.id, actor.spriteId);
    if ((resource._resourceType === 'settings' || resource._resourceType === 'scene') && resource.playerSpriteId)
      playerSprites.add(resource.playerSpriteId);
  }
  const walk = (events: RuntimeScript[]) => {
    for (const event of events) {
      const scaleX = event.command === 'EVENT_ACTOR_SET_SCALE' ? literalScale(event.args.scaleX ?? event.args.scale) : undefined;
      const scaleY = event.command === 'EVENT_ACTOR_SET_SCALE' ? literalScale(event.args.scaleY ?? event.args.scale) : undefined;
      if (scaleX !== undefined && scaleY !== undefined && [scaleX, scaleY].every(value => Number.isInteger(value) && value >= 10 && value <= 400)) {
        const actor = event.args.actorId;
        const sprite = typeof actor === 'string' ? actors.get(actor) : undefined;
        const ids = actor === '__PLAYER__' ? playerSprites : sprite ? [sprite]
          : actor === '__SELF__' ? new Set([...actors.values(), ...playerSprites]) : [];
        for (const id of ids) {
          const duration = literalScale(event.args.durationFrames) ?? 1;
          if (Number.isInteger(duration) && duration >= 1 && duration <= 600) {
            const entries = targets.get(id) ?? new Map();
            entries.set(`${scaleX},${scaleY},${duration}`, { scaleX, scaleY, duration });
            targets.set(id, entries);
          }
          if (scaleX === scaleY) {
            const range = ranges.get(id) ?? { min: 100, max: 100 };
            range.min = Math.min(range.min, scaleX);
            range.max = Math.max(range.max, scaleX);
            ranges.set(id, range);
          }
        }
      }
      if (event.children) {
        walk(event.children.then);
        walk(event.children.else);
      }
    }
  };
  for (const resource of resources) {
    if (resource._resourceType === 'scene') {
      walk(resource.script);
      for (const actor of resource.actors) {
        walk(actor.onInitScript);
        walk(actor.onInteractScript);
        walk(actor.onUpdateScript);
      }
      for (const trigger of resource.triggers) {
        walk(trigger.onEnterScript);
        walk(trigger.onLeaveScript);
      }
    } else if (resource._resourceType === 'scripts') {
      for (const script of resource.scripts) walk(script.events);
    }
  }
  for (const [id, entries] of targets) {
    const destinations = [...entries.values()];
    if (!destinations.some(({ scaleX, scaleY }) => scaleX !== scaleY)) continue;
    const starts = new Map(destinations.map(({ scaleX, scaleY }) => [`${scaleX},${scaleY}`, { scaleX, scaleY }]));
    starts.set('100,100', { scaleX: 100, scaleY: 100 });
    const pairs = new Map<string, { scaleX: number; scaleY: number }>();
    for (const start of starts.values()) {
      for (const target of destinations) {
        if (start.scaleX === start.scaleY && target.scaleX === target.scaleY) continue;
        for (let frame = 1; frame <= target.duration; frame++) {
          const scaleX = start.scaleX + Math.trunc((target.scaleX - start.scaleX) * frame / target.duration);
          const scaleY = start.scaleY + Math.trunc((target.scaleY - start.scaleY) * frame / target.duration);
          if (scaleX !== scaleY) pairs.set(`${scaleX},${scaleY}`, { scaleX, scaleY });
          else if (scaleX !== 100) {
            const range = ranges.get(id) ?? { min: 100, max: 100 };
            range.min = Math.min(range.min, scaleX);
            range.max = Math.max(range.max, scaleX);
            ranges.set(id, range);
          }
        }
      }
    }
    anisotropicPaths.set(id, pairs);
  }
  return { ranges, anisotropicPaths };
}

function readCanvasFrames(sprite: RuntimeSprite, filename: string) {
  const bitmap = fs.readFileSync(filename);
  const sheet = indexedPixelIndices(bitmap);
  const palette = indexedPalette(bitmap);
  if (!sheet || !palette) throw new Error(`Composed sprite ${sprite.name} has no indexed build graphic`);
  const sheetWidth = bitmap.readInt32LE(18);
  const partWidth = sprite.playerFrameWidth, partHeight = sprite.playerFrameHeight;
  const horizontal = sheetWidth > partWidth;
  const graphicsCount = horizontal ? sheetWidth / partWidth : Math.abs(bitmap.readInt32LE(22)) / partHeight;
  const partsCount = sprite.compositeColumns * sprite.compositeRows;
  const width = partWidth * sprite.compositeColumns, height = partHeight * sprite.compositeRows;
  const starts = new Set([sprite.playerIdleFrame, ...sprite.animations.flatMap(animation => animation.frames)]);
  const frames = [...starts].filter(start => start >= 0 && start + partsCount <= graphicsCount).sort((a, b) => a - b)
    .map(start => {
      const pixels = new Uint8Array(width * height);
      for (let part = 0; part < partsCount; part++) {
        const dstX = part % sprite.compositeColumns * partWidth;
        const dstY = Math.floor(part / sprite.compositeColumns) * partHeight;
        const srcX = horizontal ? (start + part) * partWidth : 0;
        const srcY = horizontal ? 0 : (start + part) * partHeight;
        for (let row = 0; row < partHeight; row++) {
          const offset = (srcY + row) * sheetWidth + srcX;
          pixels.set(sheet.subarray(offset, offset + partWidth), (dstY + row) * width + dstX);
        }
      }
      return { start, pixels, width, height, originX: sprite.playerCanvasOriginX, originY: sprite.playerCanvasOriginY };
    });
  const bpp = palette.length > 16 ? 8 : 4;
  return { frames, bpp } as const;
}

function tileAssembly(symbol: string, bytes: Buffer) {
  const lines = [`.section .rodata\n.balign 4\n.global ${symbol}\n.hidden ${symbol}\n${symbol}:`];
  for (let offset = 0; offset < bytes.length; offset += 64) {
    const words: number[] = [];
    for (let word = offset; word < Math.min(offset + 64, bytes.length); word += 4) words.push(bytes.readUInt32LE(word));
    lines.push(`.word ${words.join(',')}`);
  }
  return lines.join('\n') + '\n';
}

export function emitComposedScaleAssets(resources: readonly RuntimeResource[], directory: string) {
  const { ranges, anisotropicPaths } = collectScaleRanges(resources);
  const assembly: string[] = [];
  const definitions: string[] = [];
  const assets: string[] = [];
  for (const resource of resources) {
    if (resource._resourceType !== 'sprite' || resource.compositeRows * resource.compositeColumns < 2) continue;
    const range = ranges.get(resource.id);
    const pathScales = [...(anisotropicPaths.get(resource.id)?.values() ?? [])];
    if ((!range || range.min === range.max) && !pathScales.length) continue;
    const percentages = [
      ...(range ? Array.from({ length: range.max - range.min + 1 }, (_, i) => range.min + i).filter(percent => percent !== 100) : []),
      ...pathScales,
    ];
    const { frames, bpp } = readCanvasFrames(resource, path.join(directory, 'graphics', resource.graphicsName + '.bmp'));
    const symbol = `composed_scale_${assets.length}`;
    const parts: ComposedScaleFrame['parts'] = [];
    const frameRows: string[] = [];
    const graphics: Buffer[] = [];
    const indices = new Map<string, number>();
    for (const frame of frames) {
      const baked = bakeComposedScaleFrames(frame, percentages);
      const remap = baked.graphics.map(block => {
        const key = block.toString('latin1');
        const existing = indices.get(key);
        if (existing !== undefined) return existing;
        indices.set(key, graphics.length);
        graphics.push(block);
        return graphics.length - 1;
      });
      for (const result of baked.frames) {
        frameRows.push(`    { ${frame.start}, ${result.percent}, ${result.percentY}, ${parts.length}, ${result.parts.length} }`);
        parts.push(...result.parts.map(part => ({ ...part, graphicsIndex: remap[part.graphicsIndex] })));
      }
    }
    if (!graphics.length) continue;
    assembly.push(tileAssembly(symbol, packComposedScaleBlocks(graphics, bpp)));
    definitions.push(`extern "C" const bn::tile ${symbol}[];\n` +
      `static const ComposedScalePart ${symbol}_parts[] = {\n${parts.map(part => `    { ${part.x}, ${part.y}, ${part.graphicsIndex} }`).join(',\n')}\n};\n` +
      `static const ComposedScaleFrame ${symbol}_frames[] = {\n${frameRows.join(',\n')}\n};`);
    assets.push(`    { ${JSON.stringify(resource.id)}, ${symbol}, ${symbol}_parts, ${symbol}_frames, ${frameRows.length}, ${bpp} }`);
  }
  const source = path.join(directory, 'src', 'generated_composed_scale_data.s');
  const header = path.join(directory, 'include', 'generated_composed_scale_assets.h');
  if (fs.existsSync(header) !== Boolean(assets.length)) {
    // A previous compile without the optional header has no dependency on it.
    for (const extension of ['.o', '.d']) fs.rmSync(path.join(directory, 'build', 'graphics_manager' + extension), { force: true });
  }
  if (!assets.length) {
    fs.rmSync(source, { force: true });
    fs.rmSync(header, { force: true });
    for (const extension of ['.o', '.d']) fs.rmSync(path.join(directory, 'build', 'generated_composed_scale_data' + extension), { force: true });
    return;
  }
  writeBuildFileIfChanged(source, assembly.join('\n'));
  writeBuildFileIfChanged(header, `#pragma once\n#include "composed_scale_frames.h"\n${definitions.join('\n')}\n` +
    `static const ComposedScaleAsset generated_composed_scale_assets[] = {\n${assets.join(',\n')}\n};\n`);
}
