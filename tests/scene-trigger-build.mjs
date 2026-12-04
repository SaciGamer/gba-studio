import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const { ResourceBuilder } = await import(pathToFileURL(path.join(root, 'dist', 'main', 'utils', 'builders', 'ResourceBuilder.js')).href);
const { toRuntimeResource } = await import(pathToFileURL(path.join(root, 'dist', 'main', 'utils', 'types', 'RuntimeResources.js')).href);
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-studio-trigger-'));
try {
  fs.mkdirSync(path.join(tempDir, 'include'), { recursive: true });
  fs.mkdirSync(path.join(tempDir, 'src'), { recursive: true });
  const builder = new ResourceBuilder(tempDir, path.join(root, 'tools', 'butano', 'template'));
  const pause = { id: '43c2e9e7-d329-4d95-b856-d54f79b12441', version: 1, command: 'EVENT_PAUSE_EXECUTION' };
  const resume = { id: '833255f5-583e-435b-b95d-57694f83815c', version: 1, command: 'EVENT_RESUME_EXECUTION' };
  const pauseScene = { _resourceType: 'scene', id: '5a7f4f82-e942-4a37-933c-e5b97e18783e', script: [pause, resume] };
  const pauseHeader = builder.processResourceObject(pauseScene).headerContent.toString('utf8');
  assert.match(pauseHeader, /ExecutionPauseEventData \w+ = \{ true, true, false \}/);
  assert.match(pauseHeader, /"EVENT_PAUSE_EXECUTION", &\w+, 1,/);
  assert.match(pauseHeader, /"EVENT_RESUME_EXECUTION", \w+, 2,/);
  assert.throws(() => builder.processResourceObject({ ...pauseScene, script: [{ ...pause, args: { world: 'yes' } }] }), /world.*boolean/);
  const result = builder.processResourceObject({
    _resourceType: 'scene', id: 'trigger-scene', backgrounds: [],
    triggers: [{ id: 'door', x: 8, y: 16, width: 24, height: 8, activation: 'interact', enabled: true, once: true, cooldownFrames: 12,
      onEnterScript: [{ id: 'wait', command: 'EVENT_WAIT', args: { units: 'frames', frames: 1 } }],
      onLeaveScript: [{ id: 'fade', command: 'EVENT_FADE_OUT', args: { speed: 2 } }] }],
  });
  const output = result.headerContent.toString('utf8');
  const selfEvent = { id: '3a8fbca6-9513-403b-975b-8eb47d44bf86', version: 1, command: 'EVENT_TRIGGER_SET_ENABLED', args: { triggerId: '__SELF__', enabled: false } };
  const selfBranch = { id: '31788a32-5661-4f94-8eed-b155d72ce977', command: 'EVENT_IF', args: {
    left: { kind: 'literal', type: 'boolean', value: true }, operator: '==', right: { kind: 'literal', type: 'boolean', value: true },
  }, children: { then: [selfEvent], else: [] } };
  const selfScene = { _resourceType: 'scene', id: '33ad5229-8ed2-4ee2-b29d-0c6039005abb', backgrounds: [], triggers: [
    { id: 'fa7fe2a7-d881-461f-8fd5-9509c3acc941', onEnterScript: [selfBranch] },
    { id: 'e41c6f40-e6c5-439c-91fc-c9fb5fdca2c2', onLeaveScript: [selfEvent] },
  ] };
  const exported = toRuntimeResource(selfScene);
  assert.equal(exported.triggers[0].onEnterScript[0].children.then[0].args.triggerId, selfScene.triggers[0].id);
  assert.equal(exported.triggers[1].onLeaveScript[0].args.triggerId, selfScene.triggers[1].id);
  assert.equal(selfEvent.args.triggerId, '__SELF__');
  const selfResult = builder.processResourceObject(selfScene);
  const selfHeader = selfResult.headerContent.toString('utf8');
  for (const trigger of selfScene.triggers) assert.ok(selfHeader.includes('{ "' + trigger.id + '", false }'));
  assert.doesNotMatch(selfHeader, /"__SELF__"/);
  await builder.generateResourceRegistryClass([selfResult], { projectName: 'trigger-self', authorName: '', version: '1.0.0' });
  assert.throws(() => builder.processResourceObject({ ...selfScene, triggers: [], script: [selfEvent] }), /Self requires a trigger script/);
  assert.match(output, /static const ScriptTrigger SCENE_TRIGGER_SCENE_TRIGGERS\[\]/);
  assert.match(output, /\{ 8, 16, 24, 8, TriggerActivation::interact, true, true, 12/);
  assert.match(output, /SCENE_TRIGGER_SCENE_TRIGGER_0_LEAVE_SCRIPTS_COUNT, "door"/);
  assert.match(output, /SCENE_TRIGGER_SCENE_TRIGGER_0_ENTER_SCRIPTS/);
  assert.match(output, /SCENE_TRIGGER_SCENE_TRIGGER_0_LEAVE_SCRIPTS/);
  assert.match(output, /SCENE_TRIGGER_SCENE_TRIGGER_0_LEAVE_SCRIPTS, SCENE_TRIGGER_SCENE_TRIGGER_0_LEAVE_SCRIPTS_COUNT/);
  assert.match(output, /SCENE_TRIGGER_SCENE_TRIGGER_0_LEAVE_SCRIPTS_COUNT = 1/);
  const groupNames = ['Passages', ' Passages ', 'Lighting', undefined];
  const groupedScene = { ...selfScene, triggers: groupNames.map((exclusivityGroup, index) => ({
    id: ['1c939c9e-18d3-4ddb-95b5-766e8ce4ca58', 'd95975a6-6b1d-47a0-a4a9-f362f2d53f73',
      '5671e706-c5f0-47f6-b16b-af9c705296cf', '67c86601-910e-4c51-93a8-286dc3525432'][index],
    exclusivityGroup,
  })) };
  const groupHeader = builder.processResourceObject(toRuntimeResource(groupedScene)).headerContent.toString('utf8');
  groupedScene.triggers.forEach((trigger, index) => {
    const group = [0, 0, 1, undefined][index];
    assert.ok(groupHeader.includes(`"${trigger.id}"${group === undefined ? '' : `, ${group}`} },`));
  });
  const activator = '9bfbf25b-d01b-4a4a-b928-1e3932bb5dfa';
  const activatorScene = { ...groupedScene, triggers: [
    { ...groupedScene.triggers[0], activatedBy: 'any' },
    { ...groupedScene.triggers[1], activatedBy: 'selected', activatorIds: [activator, '__PLAYER__', activator] },
    { ...groupedScene.triggers[2], activatedBy: 'selected', activatorIds: [] },
  ] };
  const activatorHeader = builder.processResourceObject(toRuntimeResource(activatorScene)).headerContent.toString('utf8');
  assert.match(activatorHeader, /TriggerActivators::any, nullptr, 0/);
  assert.match(activatorHeader, /_TRIGGER_1_ACTIVATORS\[\] = \{ "9bfbf25b-d01b-4a4a-b928-1e3932bb5dfa", "__PLAYER__" \}/);
  assert.match(activatorHeader, /TriggerActivators::selected, \w+_TRIGGER_1_ACTIVATORS, 2/);
  assert.match(activatorHeader, /TriggerActivators::selected, nullptr, 0/);
  await builder.generateResourceRegistryClass([result], { projectName: 'trigger-test', authorName: '', version: '1.0.0' });
  const registry = fs.readFileSync(path.join(tempDir, 'src', 'resource_registry.cpp'), 'utf8');
  assert.match(registry, /SCENE_TRIGGER_SCENE_TRIGGERS, SCENE_TRIGGER_SCENE_TRIGGERS_COUNT/);
  // Exercise validation through the public build entry point, including a
  // reference nested inside a conditional rather than only direct events.
  const placements = [
    events => ({ triggers: [{ id: 'door', onEnterScript: events }] }),
    events => ({ triggers: [{ id: 'door', onLeaveScript: events }] }),
    events => ({ actors: [{ id: 'npc', onInteractScript: events }] }),
  ];
  for (const place of placements) {
    for (const [command, args, expected] of [
      ['EVENT_CHANGE_SCENE', { sceneId: 'missing' }, /scene 'missing' does not exist/],
      ['EVENT_CHANGE_LAYER', { layerId: 0, backgroundId: 'missing' }, /background 'missing' does not exist/],
    ]) {
      const events = [{ id: 'branch', command: 'EVENT_IF', children: {
        then: [], else: [{ id: 'invalid-reference', command, args }],
      } }];
      const invalid = { ...result, jsonContent: {
        _resourceType: 'scene', id: 'trigger-scene', ...place(events),
      } };
      await assert.rejects(() => builder.generateResourceRegistryClass([invalid], {
        projectName: 'invalid-trigger', authorName: '', version: '1.0.0',
      }), expected);
    }
    const valid = { ...result, jsonContent: {
      ...result.jsonContent, ...place([{ id: 'return', command: 'EVENT_CHANGE_SCENE', args: { sceneId: 'trigger-scene' } }]),
    } };
    await builder.generateResourceRegistryClass([valid], { projectName: 'valid-trigger', authorName: '', version: '1.0.0' });
  }
  console.log('Scene trigger build smoke test passed.');
} finally {
  assert.ok(path.resolve(tempDir).startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(tempDir).startsWith('gba-studio-trigger-'));
  fs.rmSync(tempDir, { recursive: true, force: true });
}
