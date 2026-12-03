import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const { ResourceBuilder } = await import(pathToFileURL(path.join(root, 'dist', 'main', 'utils', 'builders', 'ResourceBuilder.js')).href);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-studio-music-events-'));
try {
  fs.mkdirSync(path.join(temp, 'include'), { recursive: true });
  fs.mkdirSync(path.join(temp, 'src'), { recursive: true });
  const builder = new ResourceBuilder(temp, path.join(root, 'tools/butano/template'));
  const trackerProjectId = 'c42d6a9c-87a5-4c13-976a-6b3fd11fb39b';
  const hbeSource = fs.readFileSync(path.join(root, 'tools/butano/template/src/hbe_manager.cpp'), 'utf8');
  const result = builder.processResourceObject({ _resourceType: 'scene', id: 'music', name: 'music', backgrounds: [], script: [
    { id: 'tracker-project-music', command: 'EVENT_PLAY_MUSIC', args: { musicId: trackerProjectId, volume: 100 } },
    { id: 'sound', command: 'EVENT_PLAY_SOUND', args: { soundId: 'laser', volume: 75, speed: 125, panning: -40, priority: 12, group: 'ui' } },
    { id: 'rumble', command: 'EVENT_RUMBLE', args: { durationFrames: 12, intensity: 70 } },
    { id: 'legacy-sound', command: 'EVENT_PLAY_SOUND', args: { soundId: 'legacy' } },
    { id: 'jingle', command: 'EVENT_MUSIC_PLAY_JINGLE', args: { musicId: 'coin', volume: 80 } },
    { id: 'resume', command: 'EVENT_MUSIC_RESUME', args: {} },
    { id: 'pause', command: 'EVENT_MUSIC_PAUSE', args: {} },
    { id: 'fade', command: 'EVENT_MUSIC_FADE', args: { targetVolume: 25, durationFrames: 40 } },
    { id: 'hbe-enable', command: 'EVENT_HBE_EFFECT_ENABLE', args: { preset: 'palette_wave', intensity: 8, layerId: 1 } },
    { id: 'hbe-disable', command: 'EVENT_HBE_EFFECT_DISABLE', args: {} },
    { id: 'ec9a8103-154b-475c-9afc-c02f0811fd35', version: 1, command: 'EVENT_HBE_EFFECT_ENABLE', args: { preset: 'spotlight', intensity: 12, centerX: 80, centerY: 60, radiusX: 44, radiusY: 30 } },
    { id: 'cc24cf9c-b0ff-4f9d-8192-ec66ad00513f', version: 1, command: 'EVENT_HBE_EFFECT_ENABLE', args: { preset: 'backdrop_gradient', intensity: 16, colorStart: '#000010', colorEnd: '#ff8000' } },
    { id: '0d621c18-8c80-479f-bac6-6e913cc29fcf', version: 1, command: 'EVENT_HBE_EFFECT_ENABLE', args: {
      preset: 'position_wave', intensity: 8, target: 'actor', actorId: '__SELF__', axis: 'y', waveform: 'triangle',
      startLine: 24, endLine: 130, wavelength: 40, phase: 64, phaseSpeed: -5, durationFrames: 90,
      amplitude: { kind: 'variable', variableId: 'wave-strength' },
    } },
    { id: '4613384a-55c7-45c7-9e45-d51ffc3319e8', version: 1, command: 'EVENT_WINDOW_EFFECT_ENABLE', args: { intensity: 9, centerX: 78, deadZoneWidth: { kind: 'formula', source: '32 + 8' }, deadZoneHeight: 24 } },
    { id: '378bd346-2ae9-426d-9471-bfda5783f219', version: 1, command: 'EVENT_WINDOW_EFFECT_ENABLE', args: { intensity: 9, centerX: 78, edgeSoftness: 12 } },
    { id: '91d520eb-e23e-41b5-9a5e-319f6de1dca0', version: 1, command: 'EVENT_WINDOW_EFFECT_ENABLE', args: { intensity: 9, followActor: true, actorId: '__SELF__', deadZoneWidth: 48, deadZoneHeight: 24 } },
    { id: '24e7a2f6-71e4-478a-99a7-57d4cb19c192', version: 1, command: 'EVENT_WINDOW_EFFECT_ENABLE', args: { intensity: 9, followActor: true } },
    { id: '8243887d-f2d2-4f38-bd12-677ce973dadc', version: 1, command: 'EVENT_WINDOW_EFFECT_DISABLE', args: {} },
    { id: 'blend-alpha', command: 'EVENT_BLEND_ALPHA', args: { alpha: 50 } },
    { id: 'stop-sound', command: 'EVENT_SOUND_STOP', args: {} },
    { id: 'stop-sound-group', command: 'EVENT_SOUND_STOP', args: { group: 'ui' } },
    { id: 'stop-music-alias', command: 'EVENT_MUSIC_STOP', args: {} },
    { id: 'dialogue-show-alias', command: 'EVENT_DIALOGUE_SHOW', args: { text: 'Ready' } },
    { id: '3e997ec7-abb9-45d9-abe5-4ad8b7f7c490', command: 'EVENT_DISPLAY_DIALOGUE', args: { text: 'Automatic', waitAction: false } },
    { id: 'b1bd1bcb-871f-4ade-af09-5956237807b2', command: 'EVENT_DISPLAY_DIALOGUE', args: { text: 'Confirm' } },
    { id: 'menu-open', command: 'EVENT_MENU_OPEN', args: { prompt: 'Title', optionA: 'Play', optionB: 'Exit', resultVariable: 'menu_result' } },
    { id: 'save-write', command: 'EVENT_SAVE_WRITE', args: { slot: 1, variableIds: ['score', 'rumble'], schema: 7 } },
    { id: 'save-load', command: 'EVENT_SAVE_LOAD', args: { slot: 1, variableIds: ['score', 'rumble'], schema: 7 } },
    { id: 'dialogue-close-alias', command: 'EVENT_DIALOGUE_CLOSE', args: {} },
  ] });
  const header = result.headerContent.toString('utf8');
  assert.match(header, /PlaySoundEventData/);
  assert.match(header, /RumbleEventData/);
  assert.match(header, /12, 70/);
  assert.match(header, /\"laser\", 75, 125, -40, 12, \"ui\"/);
  assert.match(header, /\"legacy\", 100, 100, 0, 0/);
  assert.match(header, /PlayJingleEventData/);
  assert.ok(header.includes(`"${trackerProjectId}", 100`), 'Music events preserve the .gbatracker UUID used to materialize the Butano module');
  assert.match(header, /\"coin\", 80/);
  assert.match(header, /MusicFadeEventData/);
  assert.match(header, /25, 40/);
assert.match(header, /HbeEffectEventData/);
assert.match(header, /palette_wave/);
assert.match(header, /BlendAlphaEventData/);
assert.match(header, /"palette_wave", 8, 1, true/);
assert.match(header, /"spotlight", 12, 0, true, 255, 16711680, 80, 60, 44, 30/);
  assert.match(header, /"spotlight", 9, 0, true, 255, 16711680, 78, 80, 56, 48, 0, nullptr \}/);
  assert.doesNotMatch(header, /offsetof\(HbeEffectEventData, dead_zone_/);
  assert.match(header, /"spotlight", 9, 0, true, 255, 16711680, 78, 80, 56, 48, 12, nullptr \}/);
  assert.match(header, /"spotlight", 9, 0, true, 255, 16711680, 120, 80, 56, 48, 0, "__SELF__", 0, 159, 8, 32, 0, 4, 0, 0, false, 48, 24 \}/);
  assert.match(header, /"spotlight", 9, 0, true, 255, 16711680, 120, 80, 56, 48, 0, "__PLAYER__" \}/);
  assert.match(header, /"spotlight", 8, 0, false/);
  assert.match(header, /"backdrop_gradient", 16, 0, true, 16, 16744448/);
  assert.match(header, /"position_wave", 8, 0, true, 255, 16711680, 120, 80, 56, 48, 0, "__SELF__", 24, 130, 0, 40, 64, -5, 90, 1, true/);
  assert.match(header, /offsetof\(HbeEffectEventData, amplitude\)[^\n]+, 0, 48 \}/);
assert.match(hbeSource, /palette_effect\.reset\(\);/);
assert.match(hbeSource, /bn::green_swap::set_enabled\(false\);/);
  assert.match(header, /EVENT_MUSIC_STOP/);
  assert.doesNotMatch(header, /EVENT_DIALOGUE_SHOW/);
  assert.match(header, /DialogueEventData [^\n]*"Ready"[^\n]*, false \};/);
  assert.match(header, /DialogueEventData [^\n]*"Automatic"[^\n]*, false \};/);
  assert.match(header, /DialogueEventData [^\n]*"Confirm"[^\n]*, true \};/);
  assert.match(header, /EVENT_MENU_OPEN/);
  assert.match(header, /GameDataEventData/);
  assert.match(header, /GameSavePoint/);
  assert.match(header, /EVENT_DIALOGUE_CLOSE/);
  assert.throws(() => builder.processResourceObject({ _resourceType: 'scene', id: 'bad', backgrounds: [], script: [{ id: 'bad', command: 'EVENT_MUSIC_FADE', args: { targetVolume: 101, durationFrames: 4 } }] }), /above 100/);
  assert.throws(() => builder.processResourceObject({ _resourceType: 'scene', id: 'bad', backgrounds: [], script: [
    { id: '48919312-2401-4d38-9c73-7f1711acb790', version: 1, command: 'EVENT_WINDOW_EFFECT_ENABLE', args: { intensity: 9, edgeSoftness: 33 } },
  ] }), /above 32/);
  assert.throws(() => builder.processResourceObject({ _resourceType: 'scene', id: 'bad', backgrounds: [], script: [
    { id: '381ff126-a13a-42ed-8cf5-9ac1f9f08e9f', version: 1, command: 'EVENT_HBE_EFFECT_ENABLE', args: { preset: 'position_wave', intensity: 8, wavelength: 1 } },
  ] }), /below 2/);
  for (const command of ['EVENT_WINDOW_EFFECT_ENABLE', 'EVENT_HBE_EFFECT_ENABLE']) {
    const dynamic = builder.processResourceObject({ _resourceType: 'scene', id: 'dynamic', name: 'dynamic', backgrounds: [], script: [{
      id: 'e5cab75f-d1e4-4dc4-bc1c-760d903754ec', version: 1, command,
      args: { preset: 'spotlight', intensity: 8, centerX: { kind: 'engine', field: 'cameraX' },
        centerY: { kind: 'engine', field: 'cameraY' }, radiusX: { kind: 'formula', source: '20 + 5' },
        radiusY: { kind: 'variable', variableId: 'radius' },
        ...(command === 'EVENT_WINDOW_EFFECT_ENABLE' ? { edgeSoftness: { kind: 'variable', variableId: 'softness' },
          followActor: true, deadZoneWidth: { kind: 'formula', source: '32 + 8' },
          deadZoneHeight: { kind: 'variable', variableId: trackerProjectId } } : {}) },
    }] }).headerContent.toString('utf8');
    const fields = [['center_x', 0, 239], ['center_y', 0, 159], ['radius_x', 1, 240], ['radius_y', 1, 160]];
    if (command === 'EVENT_WINDOW_EFFECT_ENABLE') fields.push(['edge_softness', 0, 32], ['dead_zone_width', 0, 240], ['dead_zone_height', 0, 160]);
    for (const [member, min, max] of fields) {
      const binding = dynamic.split('\n').find(line => line.includes('offsetof(HbeEffectEventData, ' + member + ')'));
      assert.ok(binding?.includes(`, ${min}, ${max} }`), member + ' must preserve its runtime bounds');
    }
  }
  for (const [deadZoneWidth, deadZoneHeight, error] of [[241, 0, /deadZoneWidth.*above 240/], [0, -1, /deadZoneHeight.*below 0/]]) {
    assert.throws(() => builder.processResourceObject({ _resourceType: 'scene', id: 'bad', backgrounds: [], script: [{
      id: '48919312-2401-4d38-9c73-7f1711acb790', version: 1, command: 'EVENT_WINDOW_EFFECT_ENABLE',
      args: { intensity: 9, followActor: true, deadZoneWidth, deadZoneHeight },
    }] }), error);
  }
  console.log('Music events build contract passed.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
