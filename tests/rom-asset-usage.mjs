import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { transcodeProject } from '../dist/main/utils/projectTranscoder/transcode-project.js';
import { encodeSpriteBmp } from '../dist/main/utils/builders/spriteCanvasPixels.js';
import { authoredSpriteCanvasSize } from '../dist/shared/spriteIdentity.js';

const canvasClip = { canvasFrames: [{ width: 8, height: 8, pieces: [{}] }, { width: 16, height: 16, pieces: [] }] };
assert.deepEqual(authoredSpriteCanvasSize({ playerFrameWidth: 8, playerFrameHeight: 8, playerAnimations: [canvasClip] }), { width: 16, height: 16 });
assert.deepEqual(authoredSpriteCanvasSize({
  playerFrameWidth: 32, playerFrameHeight: 32,
  playerAnimationStates: [{ animations: [{ frames: [0] }, canvasClip] }],
}), { width: 32, height: 32 });
assert.equal(authoredSpriteCanvasSize({ playerAnimations: [{ canvasFrames: [{ width: 16, height: 16, pieces: [] }] }] }), undefined);

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-rom-asset-usage-'));
const projectDir = path.join(temp, 'source-project');
const outputDir = path.join(temp, 'output');
const sampleAssets = 'templateEngineGame/sample_project_example/assets';
const [sceneId, prefabId, actorId, initialSprite, changedSprite, spareSprite, liveScript, unusedScript,
  background, spareBackground, musicId, soundId, ...eventIds] = JSON.parse(fs.readFileSync('tools/verification/fixtures/actor-capacity-ids.json', 'utf8'));
let nextId = 0;
const event = (command, args, extra) => ({ id: eventIds[nextId++], version: 1, command, args, ...extra });
const spawn = event('EVENT_SPAWN_ACTOR', { source: 'prefab', prefabId, x: 16, y: 16 });
const scene = { _resourceType: 'scene', id: sceneId, name: 'Asset demand', width: 240, height: 160,
  sceneType: 'Top Down', backgrounds: [{ layerId: 0, backgroundId: background }], script: [spawn] };

const save = (relative, data) => {
  const file = path.join(projectDir, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
};
const resource = (name, data) => save(`project/${name}.gbasres`, JSON.stringify(data));
const has = (relative) => fs.existsSync(path.join(outputDir, relative));
const contents = (relative) => fs.readFileSync(path.join(outputDir, relative), 'utf8');
const spriteCanvases = () => fs.readdirSync(path.join(outputDir, 'graphics')).filter(name => /^gbas_canvas_.*\.bmp$/.test(name));
const runtimeScripts = () => JSON.parse(contents('runtime-feature-manifest.json')).scriptIds;

try {
  const bitmap = encodeSpriteBmp(new Uint8Array(16 * 16 * 4).fill(255), 16, 16);
  for (const [id, name] of [[initialSprite, 'spawn_sprite'], [changedSprite, 'changed_sprite'], [spareSprite, 'spare_sprite']]) {
    resource(name, { _resourceType: 'sprite', id, name, filename: `${name}.bmp`, playerFrameWidth: 16, playerFrameHeight: 16 });
    save(`assets/sprites/${name}.bmp`, bitmap);
  }
  for (const [id, name] of [[background, 'room'], [spareBackground, 'spare_room']]) {
    resource(name, { _resourceType: 'background', id, name, filename: `${name}.bmp`, imageWidth: 16, imageHeight: 16 });
    save(`assets/backgrounds/${name}.bmp`, bitmap);
  }
  for (const name of ['portrait', 'spare_portrait']) save(`assets/avatars/${name}.bmp`, bitmap);
  for (const name of ['cursor', 'spare_cursor']) save(`assets/ui/${name}.bmp`, bitmap);
  save('assets/fonts/spare_font.bmp', bitmap);
  save('assets/data/spare.bin', Buffer.alloc(4));
  for (const name of ['music', 'spare_music']) save(`assets/musics/${name}.mod`, fs.readFileSync(`${sampleAssets}/musics/cyberrid.mod`));
  for (const name of ['sound', 'spare_sound']) save(`assets/sounds/${name}.wav`, fs.readFileSync(`${sampleAssets}/sounds/death.wav`));
  resource('musics/music/music', { _resourceType: 'music', id: musicId, filename: 'music.mod', path: 'assets/musics/music.mod' });
  resource('sounds/sound/sound', { _resourceType: 'sound', id: soundId, filename: 'sound.wav', path: 'assets/sounds/sound.wav' });
  resource('settings', { _resourceType: 'settings', startSceneId: sceneId, uiCursorImage: 'cursor.bmp' });
  resource('prefabs', { _resourceType: 'prefabs', prefabs: [{ id: prefabId, type: 'actor', name: 'Spawned', actor: {
    id: actorId, spriteId: initialSprite, onInitScript: [event('EVENT_CALL_SCRIPT', { scriptId: liveScript })],
  } }] });
  resource('scripts', { _resourceType: 'scripts', scripts: [
    { id: liveScript, events: [event('EVENT_ACTOR_CHANGE_SPRITE', { actorId: '__SELF__', spriteId: changedSprite }),
      event('EVENT_DISPLAY_DIALOGUE', { text: 'Hello', portraitEnabled: true, avatarImage: 'portrait.bmp' }),
      event('EVENT_PLAY_MUSIC', { musicId }), event('EVENT_PLAY_SOUND', { soundId })] },
    { id: unusedScript, events: [event('EVENT_ACTOR_CHANGE_SPRITE', { actorId: '__SELF__', spriteId: spareSprite }),
      event('EVENT_CHANGE_LAYER', { layerId: 0, backgroundId: spareBackground }), event('EVENT_PLAY_MUSIC', { musicId: 'spare_music' })] },
  ] });
  const prepare = async () => {
    resource('scene', scene);
    const result = await transcodeProject({ projectDir, outputDir, parallel: 2 });
    assert.equal(result.success, true, result.message);
  };
  await prepare();
  assert.equal(spriteCanvases().length, 2, 'Both the prefab sprite and its replacement are reachable');
  for (const file of ['graphics/room.bmp', 'graphics/avatar_portrait.bmp', 'graphics/cursor.bmp', 'audio/music.mod', 'audio/sound.wav']) assert.ok(has(file), file);
  for (const file of ['graphics/spare_room.bmp', 'graphics/avatar_spare_portrait.bmp', 'graphics/spare_cursor.bmp',
    'graphics/spare_font.bmp', 'audio/spare_music.mod', 'audio/spare_sound.wav', 'data/spare.bin']) assert.ok(!has(file), file);
  assert.deepEqual(runtimeScripts(), [liveScript]);

  const stateId = 'c308dd92-a128-4448-b165-c5dd899f0471';
  const animationId = 'e2fc9c5b-3530-4c01-b452-ad90bee9fdbb';
  const animation = { id: animationId, name: 'Idle', key: 'idle', type: 'idle', frames: [0, 1] };
  for (const [id, folder, name, size] of [
    ['1720a8c1-d64a-4939-99ca-a0a029069ab6', 'avatars', 'animated_portrait', 16],
    ['53dd6274-0765-4d01-b48b-bb3b5969c3eb', 'emotes', 'animated_emote', 8],
    ['39eef7ae-562a-4572-b459-02976222ee87', 'ui', 'animated_pause', 16],
    ['cd70481d-416f-4e99-87a7-5d602a489394', 'ui', 'animated_cursor', 16],
    ['d66fee28-ad54-4d32-8d65-a5ddb33cec0f', 'ui', 'override_cursor', 16],
  ]) {
    const sheet = new Uint8Array(size * size * 8);
    for (let i = 0; i < sheet.length; i += 4) sheet.set(i % (size * 8) < size * 4 ? [255, 0, 0, 255] : [0, 255, 0, 255], i);
    save(`assets/${folder}/${name}.bmp`, encodeSpriteBmp(sheet, size * 2, size));
    resource(`sprites/${name}`, { _resourceType: 'sprite', id, name, filename: name + '.bmp', sourceFolder: folder,
      playerFrameWidth: size, playerFrameHeight: size, playerAnimationStates: [{ id: stateId, name: 'Default', type: 'fixed-direction', animations: [animation] }] });
  }
  const clipControl = { action: 'frame', stateId, animationId, frame: 1 };
  resource('settings', { _resourceType: 'settings', startSceneId: sceneId, uiCursorImage: 'animated_cursor.bmp', uiDialoguePauseImage: 'animated_pause.bmp' });
  scene.script.push(
    { id: 'ef0f5981-d0d1-451c-afc1-a49a11226f37', command: 'EVENT_AVATAR_ANIMATION', version: 1, args: { ...clipControl, avatarImage: 'animated_portrait.bmp' } },
    { id: '4be57230-f765-4cc4-88f2-9c47a8593164', command: 'EVENT_DISPLAY_DIALOGUE', version: 1, args: { text: 'Animated text with continuing dialogue. '.repeat(9), confirmEveryThreeLines: true, avatarSize: '16', portraitEnabled: true, avatarImage: 'animated_portrait.bmp', animateOnShow: true, initialStateId: stateId, initialAnimationId: animationId, initialAnimationMode: 'once' } },
    { id: 'df9123f4-f0bf-49d6-94f4-7dcfb90f1490', command: 'EVENT_SHOW_EMOTE', version: 1, args: { actorId: '__PLAYER__', emoteId: 'animated_emote', size: '8' } },
    { id: '595c48f4-beaf-43a0-ab35-47edd0afd88d', command: 'EVENT_EMOTE_ANIMATION', version: 1, args: { ...clipControl, actorId: '__PLAYER__', emoteId: 'animated_emote' } },
    { id: '77a160bf-35e6-4333-a225-c48c4dd32164', command: 'EVENT_DIALOGUE_SET_UI_IMAGES', version: 1, args: { changeCursor: true, cursorSource: 'asset', cursorImage: 'override_cursor.bmp' } },
  );
  await prepare();
  assert.equal(spriteCanvases().length, 7, 'Animated emote, portrait, pause indicator and menu cursor sheets are included by their image references');
  assert.ok(has('graphics/common_dialogue_pause.bmp'));
  assert.ok(!has('graphics/animated_pause.bmp'), 'Animated pause indicators are compiled into sprite frames');
  assert.ok(!has('graphics/avatar_animated_portrait.bmp') && !has('graphics/animated_emote.bmp'), 'Sheets are compiled into sprite frames');
  const registry = contents('src/resource_registry.cpp');
  assert.match(registry, /"avatar_animated_portrait", true/);
  assert.match(registry, /"animated_emote", false/);
  assert.match(registry, /"animated_pause", false, true/);
  for (const cursor of ['animated_cursor', 'override_cursor']) {
    assert.match(registry, new RegExp(`"${cursor}", false, true`));
    assert.ok(!has(`graphics/${cursor}.bmp`), 'The raw cursor sheet is replaced by the generated sprite frames');
  }

  scene.script = [{ ...spawn, args: { ...spawn.args, __comment: true } }];
  resource('settings', { _resourceType: 'settings', startSceneId: sceneId, uiCursorImage: 'cursor.bmp' });
  await prepare();
  assert.equal(spriteCanvases().length, 0, 'Retire canvases after disabling the only spawn');
  for (const file of ['graphics/avatar_portrait.bmp', 'graphics/common_dialogue_pause.bmp', 'audio/music.mod', 'audio/sound.wav']) assert.ok(!has(file), file);
  assert.deepEqual(runtimeScripts(), []);
  assert.doesNotMatch(contents('include/audio_registry.h'), new RegExp(`${musicId}|${soundId}`));
  assert.ok(fs.existsSync(path.join(projectDir, 'assets/sprites/spawn_sprite.bmp')));
  console.log('ROM assets follow scene, spawn and nested script references, with incremental retirement.');
} finally {
  assert.equal(path.dirname(temp), path.resolve(os.tmpdir()));
  fs.rmSync(temp, { recursive: true, force: true });
}
