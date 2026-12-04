import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AssetBuilder } from '../dist/main/utils/builders/AssetBuilder.js';
import { ResourceBuilder } from '../dist/main/utils/builders/ResourceBuilder.js';
import { toRuntimeResource, toRuntimeScene } from '../dist/main/utils/types/RuntimeResources.js';
import { audioResourcePath, listAudioAssets, updateAudioAssetPath } from '../dist/main/services/audioAssetCatalog.js';
import { convertMusicToXm } from '../dist/main/services/convertMusicToXm.js';
import { DiskAssetCache } from '../dist/main/utils/builders/DiskAssetCache.js';
import { parseTrackerModule, parseXmSamples } from '../dist/renderer/frontend/src/utils/trackerModule.js';

const root = path.resolve(import.meta.dirname, '..');
const imageMagick = path.join(root, 'bin/image-magick', process.platform === 'win32' ? 'magick.exe' : 'magick');
const template = path.join(root, 'tools/butano/template');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-audio-names-'));
try {
  const assets = path.join(temp, 'assets');
  const output = path.join(temp, 'output');
  for (const directory of ['assets/sounds', 'assets/musics', 'output/audio', 'output/build', 'output/graphics', 'output/include', 'output/src']) {
    fs.mkdirSync(path.join(temp, directory), { recursive: true });
  }
  const entries = [
    ['sounds/Ação-Final.V2.WAV', 'acao_final_v2.wav', 'tools/butano/template/audio/gba_startup.wav'],
    ['sounds/Theme.WAV', 'theme.wav', 'tools/butano/template/audio/gba_startup.wav'],
    ['sounds/Class.wav', 'a_class.wav', 'tools/butano/template/audio/gba_startup.wav'],
    ['musics/02 Boss-Stage.MOD', 'a_02_boss_stage.mod', 'templateEngineGame/sample_project_example/assets/musics/cyberrid.mod'],
  ];
  for (const [source, , fixture] of entries) fs.copyFileSync(path.join(root, fixture), path.join(assets, source));
  const wavBytes = fs.readFileSync(path.join(assets, 'sounds/Class.wav'));
  const previousAudioCache = new DiskAssetCache(output, '.asset-copy-cache.json', assets, 'previous-audio-build');
  for (const filename of ['preview.wav', 'preview.mp3']) {
    const source = path.join(assets, 'musics', filename);
    const cachedOutput = path.join(output, 'audio', filename);
    fs.writeFileSync(source, wavBytes);
    fs.copyFileSync(source, cachedOutput);
    previousAudioCache.store(`musics/${filename}`, 'old-fingerprint', [cachedOutput], {});
  }
  previousAudioCache.finish();
  fs.writeFileSync(path.join(assets, 'musics', 'Theme.wav'), 'preview-only WAV with a matching sound name');
  fs.copyFileSync(path.join(assets, 'sounds/Theme.WAV'), path.join(output, 'audio/Theme.WAV'));
  const copy = () => new AssetBuilder(root, output, imageMagick)
    .copyAssets(assets, [], { preserveStructure: false });
  assert.equal((await copy()).copiedCount, entries.length);
  assert.deepEqual(fs.readdirSync(path.join(output, 'audio')).sort(), entries.map(([, name]) => name).sort());
  assert.deepEqual(fs.readFileSync(path.join(assets, 'musics/preview.wav')), wavBytes);
  assert.deepEqual(fs.readFileSync(path.join(assets, 'musics/preview.mp3')), wavBytes);
  for (const [source, name, fixture] of entries) {
    const original = fs.readFileSync(path.join(root, fixture));
    assert.deepEqual(fs.readFileSync(path.join(assets, source)), original);
    assert.deepEqual(fs.readFileSync(path.join(output, 'audio', name)), original);
  }
  assert.equal((await copy()).copiedCount, 0);

  const pcm = Uint8Array.from({ length: 16726 * 17 }, (_, index) => Math.round(Math.sin(index / 10) * 70) & 255);
  const converted = convertMusicToXm('Converted', pcm);
  assert.equal(parseTrackerModule(converted.buffer, 'XM').orders, 2);
  const samples = parseXmSamples(converted.buffer);
  assert.equal(samples.size, 2);
  assert.equal([...samples.values()].reduce((frames, sample) => frames + sample.samples.length, 0), pcm.length);
  fs.writeFileSync(path.join(output, 'audio/converted.xm'), converted);

  const devkit = process.env.DEVKITPRO;
  assert.ok(devkit, 'DEVKITPRO must point to the installation containing mmutil');
  const mmutil = path.resolve(devkit, 'tools/bin', process.platform === 'win32' ? 'mmutil.exe' : 'mmutil');
  const butanoTools = path.join(root, 'tools/butano/butano/tools');
  const buildAudio = () => execFileSync(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['-B', '-c',
    'import sys; sys.path.insert(0, sys.argv[1]); from butano_audio_tool import process_audio; process_audio("maxmod", sys.argv[2], "audio", "build")',
    butanoTools, mmutil], { cwd: output, windowsHide: true });
  buildAudio();
  const musicHeader = fs.readFileSync(path.join(output, 'build/bn_music_items.h'), 'utf8');
  const soundHeader = fs.readFileSync(path.join(output, 'build/bn_sound_items.h'), 'utf8');
  assert.match(musicHeader, /\ba_02_boss_stage\(/);
  assert.match(musicHeader, /\bconverted\(/);
  for (const name of ['acao_final_v2', 'theme', 'a_class']) assert.ok(soundHeader.includes(`${name}(`));

  const resources = new ResourceBuilder(output, template);
  const scene = toRuntimeScene({ _resourceType: 'scene', id: 'audio-test', name: 'Audio test', backgrounds: [], script: [
    { id: 'music', command: 'EVENT_PLAY_MUSIC', args: { musicId: '02 Boss-Stage' } },
    { id: 'sound', command: 'EVENT_PLAY_SOUND', args: { soundId: 'Ação-Final.V2' } },
  ] });
  const resource = resources.processRuntimeResource(scene);
  resources.validateMusicReferences([resource], path.join(output, 'build'));
  await resources.generateResourceRegistryClass([resource], { projectName: 'audio-test' });
  const registry = fs.readFileSync(path.join(output, 'include/audio_registry.h'), 'utf8');
  assert.match(registry, /"02 Boss-Stage"\) return bn::music_items::a_02_boss_stage;/);
  assert.match(registry, /"Ação-Final.V2"\) return bn::sound_items::acao_final_v2;/);

  const mp3 = path.join(assets, 'musics/title.mp3');
  fs.writeFileSync(mp3, '');
  fs.writeFileSync(path.join(assets, 'musics/title.wav'), wavBytes);
  const musicAssets = listAudioAssets(temp, 'musics');
  assert.equal(musicAssets.find(file => file.filename === 'title.mp3').compatible, false);
  for (const [folder, filename] of [['title-mp3', 'title.mp3'], ['title-wav', 'title.wav']]) {
    assert.equal(JSON.parse(fs.readFileSync(audioResourcePath(temp, 'musics', folder))).filename, filename);
  }
  const id = musicAssets.find(file => file.compatible).id;
  const sound = listAudioAssets(temp, 'sounds').find(file => file.filename === 'Class.wav');
  assert.match(id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  const original = path.join(assets, entries[3][0]);
  const renamed = path.join(assets, 'musics/Renamed Stage.MOD');
  fs.renameSync(original, renamed);
  updateAudioAssetPath(temp, 'musics', path.basename(original), path.basename(renamed));
  assert.equal(listAudioAssets(temp, 'musics').find(file => file.compatible).id, id);
  assert.equal(JSON.parse(fs.readFileSync(audioResourcePath(temp, 'musics', 'Renamed Stage-mod'))).path, 'assets/musics/Renamed Stage.MOD');
  assert.equal(fs.existsSync(audioResourcePath(temp, 'musics', '02 Boss-Stage-mod')), false);
  fs.renameSync(path.join(assets, 'sounds/Class.wav'), path.join(assets, 'sounds/Effect.wav'));
  updateAudioAssetPath(temp, 'sounds', 'Class.wav', 'Effect.wav');
  assert.equal(listAudioAssets(temp, 'sounds').find(file => file.filename === 'Effect.wav').id, sound.id);
  const namedSoundResource = audioResourcePath(temp, 'sounds', 'Effect-wav');
  const soundResource = JSON.parse(fs.readFileSync(namedSoundResource));
  assert.equal(soundResource.id, sound.id);
  assert.equal(soundResource.path, 'assets/sounds/Effect.wav');
  assert.equal(toRuntimeResource(soundResource), null);
  const renamedAssets = new AssetBuilder(root, output, imageMagick);
  await renamedAssets.copyAssets(assets, [], { preserveStructure: false });
  assert.equal(renamedAssets.musicSymbols.get(id), 'renamed_stage');
  assert.equal(renamedAssets.soundSymbols.get(sound.id), 'effect');
  buildAudio();
  assert.match(fs.readFileSync(path.join(output, 'build/bn_sound_items.h'), 'utf8'), /\beffect\(/);
  assert.equal(fs.existsSync(path.join(output, 'audio/a_02_boss_stage.mod')), false);
  resources.musicSymbols = renamedAssets.musicSymbols;
  resources.soundSymbols = renamedAssets.soundSymbols;
  const uuidScene = toRuntimeScene({ _resourceType: 'scene', id: 'a16b6d3d-d516-4bea-a274-d9a31b2ff26e', name: 'Music UUID test', backgrounds: [], script: [
    { id: '744c029d-b88b-4304-9e76-7aabff39b23d', command: 'EVENT_PLAY_MUSIC', args: { musicId: id } },
    { id: '1b92f352-6427-4385-b89f-7d8fb8a972b7', command: 'EVENT_PLAY_SOUND', args: { soundId: sound.id, soundSource: 'asset' } },
  ] });
  const uuidResource = resources.processRuntimeResource(uuidScene);
  resources.validateMusicReferences([uuidResource], path.join(output, 'build'));
  await resources.generateResourceRegistryClass([uuidResource], { projectName: 'audio-test' });
  assert.ok(fs.readFileSync(path.join(output, 'include/audio_registry.h'), 'utf8')
    .includes(`"${id}") return bn::music_items::renamed_stage;`));
  assert.ok(fs.readFileSync(path.join(output, 'include/audio_registry.h'), 'utf8')
    .includes(`"${sound.id}") return bn::sound_items::effect;`));

  fs.copyFileSync(path.join(assets, 'sounds/Ação-Final.V2.WAV'), path.join(assets, 'sounds/acao final v2.wav'));
  await assert.rejects(copy, /same Butano name: acao_final_v2/);
  console.log('Butano audio build filenames passed.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
