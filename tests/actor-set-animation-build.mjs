import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const { ResourceBuilder } = await import(pathToFileURL(path.join(root, 'dist', 'main', 'utils', 'builders', 'ResourceBuilder.js')).href);
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-studio-actor-animation-'));
try {
  fs.mkdirSync(path.join(tempDir, 'include'), { recursive: true });
  const builder = new ResourceBuilder(tempDir, path.join(root, 'tools/butano/template'));
  const result = builder.processResourceObject({
    _resourceType: 'scene', id: 'actor_animation', script: [{ id: 'animation', command: 'EVENT_ACTOR_SET_ANIMATION', args: { actorId: 'npc', speed: 12 } }],
  });
  const header = result.headerContent.toString('utf8');
  assert.match(header, /ActorAnimationControlEventData SCENE_ACTOR_ANIMATION_ARGS_0 = \{ "npc", "speed", "", "", 12, 0, false \}/);
  assert.match(header, /\{ "EVENT_ACTOR_SET_ANIMATION", &SCENE_ACTOR_ANIMATION_ARGS_0/);
  const cursorState = 'a56fce54-b2c4-4c63-abde-6bf94495123c';
  const hoverClip = '56c45d6c-5c18-4079-a7fc-2123cc6061a6';
  const hover = builder.processResourceObject({ _resourceType: 'scene', id: 'actor_animation', script: [{
    id: '32d7efc6-2e51-4475-9c6c-50229ac4975c', version: 1, command: 'EVENT_ACTOR_SET_ANIMATION',
    args: { actorId: '__PLAYER__', action: 'loop', stateId: cursorState, animationId: hoverClip, speed: 6 },
  }] }).headerContent.toString('utf8');
  assert.ok(hover.includes(`"__PLAYER__", "loop", "${cursorState}", "${hoverClip}", 6, 0, false`));
  const speedVariable = '3133a21d-f8a2-45b3-8db8-bc0fb9192a06';
  const speedHeader = builder.processResourceObject({
    _resourceType: 'scene',
    id: 'db56c206-05ec-4598-ad13-68462b7ee565',
    script: [{
      id: 'b38f9241-283f-44a5-8450-a764ec43f6b1',
      version: 1,
      command: 'EVENT_ACTOR_SET_ANIMATION',
      args: { actorId: '__PLAYER__', action: 'speed', speed: { kind: 'variable', variableId: speedVariable } },
    }],
  }).headerContent.toString('utf8');
  assert.match(speedHeader, /offsetof\(ActorAnimationControlEventData, speed\), &\w+, 0, 60/);
  assert.match(speedHeader, /\{ \w+_FIELDS, 1, sizeof\(ActorAnimationControlEventData\) \}/);
  assert.ok(speedHeader.includes(speedVariable), 'the speed program must read the selected variable');
  assert.match(speedHeader, /"EVENT_ACTOR_SET_ANIMATION"[^\n]+_NUMERIC_VALUES/);
  const legacyHeader = builder.processResourceObject({
    _resourceType: 'scene',
    id: 'f3f5767b-e317-4143-bdf4-023a0eccee63',
    script: [{
      id: 'b165ebfc-86fe-45d9-8486-c12242d7a213',
      command: 'EVENT_SET_ANIMATION_SPEED',
      args: { actorId: '__PLAYER__', speed: 12 },
    }],
  }).headerContent.toString('utf8');
  assert.match(legacyHeader, /ActorAnimationSpeedEventData \w+ = \{ "__PLAYER__", 12 \}/);
  assert.throws(() => builder.processResourceObject({
    _resourceType: 'scene', id: 'invalid', script: [{ id: 'bad', command: 'EVENT_ACTOR_SET_ANIMATION', args: { actorId: '', speed: 61 } }],
  }), /actorId|required|above/);
  console.log('Actor set animation build contract passed.');
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
