import path from 'node:path';
import { listAudioAssets } from './audioAssetCatalog';
import { migrateMusicReferences } from './migrateMusicReferences';
import { rewriteProjectEvents } from './rewriteProjectEvents';
import { musicAssetSymbol } from '../utils/builders/TrackerProjectPackage';

export function migrateAudioResources(projectDirectory: string): void {
  migrateMusicReferences(projectDirectory);
  const sounds = listAudioAssets(projectDirectory, 'sounds').filter(asset => asset.compatible);
  rewriteProjectEvents(projectDirectory, (command, args) => {
    if (command !== 'EVENT_PLAY_SOUND' || args.soundSource && args.soundSource !== 'asset') return false;
    const id = args.soundId ?? args.sound_id;
    if (typeof id !== 'string') return false;
    if (sounds.some(asset => asset.id === id)) return false;
    const exact = sounds.filter(asset => asset.filename === id || path.parse(asset.filename).name === id);
    const matches = exact.length ? exact : sounds.filter(asset => musicAssetSymbol(path.parse(asset.filename).name) === musicAssetSymbol(id));
    args.soundId = matches.length === 1 ? matches[0].id : '';
    delete args.sound_id;
    return true;
  });
}
