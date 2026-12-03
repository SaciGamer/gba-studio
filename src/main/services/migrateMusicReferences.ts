import fs from 'node:fs';
import path from 'node:path';
import { rewriteProjectEvents } from './rewriteProjectEvents';
import { listAudioAssets } from './audioAssetCatalog';
import { musicAssetSymbol } from '../utils/builders/TrackerProjectPackage';

const musicEvents = new Set(['EVENT_PLAY_MUSIC', 'EVENT_MUSIC_PLAY_JINGLE', 'EVENT_SHOOTER_LOAD_STAGE']);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function migrateMusicReferences(projectDirectory: string): void {
  const directory = path.join(projectDirectory, 'assets', 'musics');
  const legacyIds = new Map<string, string>();
  if (fs.existsSync(directory)) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.startsWith('.') && entry.name.endsWith('.music-id')) {
        legacyIds.set(entry.name.slice(1, -'.music-id'.length), fs.readFileSync(path.join(directory, entry.name), 'utf8').trim().toLowerCase());
      }
    }
  }
  const originalAssets = listAudioAssets(projectDirectory, 'musics', legacyIds);
  const compatible = originalAssets.filter(asset => asset.compatible);
  const resolve = (id: string): string => {
    if (uuid.test(id)) return id;
    const exact = compatible.find(asset => asset.filename === id);
    if (exact?.id) return exact.id;
    const matches = compatible.filter(asset => path.parse(asset.filename).name === id);
    if (!matches.length) {
      const symbol = musicAssetSymbol(id);
      const aliases = compatible.filter(asset => musicAssetSymbol(path.parse(asset.filename).name) === symbol);
      return aliases.length === 1 ? aliases[0].id ?? '' : '';
    }
    return matches.length === 1 ? matches[0].id ?? '' : '';
  };

  rewriteProjectEvents(projectDirectory, (command, args) => {
    if (!musicEvents.has(command)) return false;
    const oldId = args.musicId ?? args.music_id;
    if (typeof oldId !== 'string' || args.music_id === undefined && (uuid.test(oldId) || oldId === '')) return false;
    args.musicId = resolve(oldId);
    delete args.music_id;
    return true;
  });
}
