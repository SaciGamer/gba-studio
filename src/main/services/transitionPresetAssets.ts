import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRANSITION_PRESETS, transitionPresetFilename } from '../../shared/transitionPresets';
import { decodeLocalAssetPath } from '../utils/projectImagePath';

const sourceDirectory = fileURLToPath(new URL('../../../src/main/assets/transitions/', import.meta.url));

export function transitionPresetDirectory(): string {
  const packaged = process.resourcesPath && path.join(process.resourcesPath, 'bin', 'transitions');
  return packaged && fs.existsSync(packaged) ? packaged : sourceDirectory;
}

export function transitionPresetPath(filename: string): string | undefined {
  const name = transitionPresetFilename(filename);
  const preset = TRANSITION_PRESETS.find(candidate => candidate === name);
  if (preset) {
    const file = path.join(transitionPresetDirectory(), preset);
    if (fs.existsSync(file)) return file;
  }
}

export function listTransitionPresets() {
  const directory = transitionPresetDirectory().replace(/\\/g, '/');
  return {
    status: 'success',
    localPath: encodeURI(`local://${directory.replace(/\/$/, '')}`).replace(/#/g, '%23').replace(/\?/g, '%3F'),
    fileImages: TRANSITION_PRESETS.filter(name => Boolean(transitionPresetPath(name))),
  };
}

export function resolveTransitionPresetPreview(source: string): string | undefined {
  if (typeof source !== 'string' || !source.startsWith('local://')) return undefined;
  const requested = path.resolve(decodeLocalAssetPath(source));
  const preset = transitionPresetPath(path.basename(requested));
  return preset && path.relative(preset, requested) === '' ? preset : undefined;
}
