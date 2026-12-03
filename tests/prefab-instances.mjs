import assert from 'node:assert/strict';
import { build } from 'esbuild';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
const bundle = await build({ entryPoints: ['src/shared/prefabInstances.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { updatePrefabEventOverrides, applyPrefabEventOverrides, resolvePrefabInstance, unlinkPrefabInstance, resolveScenePrefabInstances } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const ids = {
  prefab: '54ec0762-240a-483d-9516-1fa0c081d52a', first: 'd5ec4a13-3e89-449c-9060-aec2c6e4eb11', second: 'ef4b8121-13d1-40f8-bec4-dafda3b1fc5c',
  scene: 'a16ea2d3-55ed-4e89-97fa-012a978d73a2', event: '870291bd-e65d-4072-a683-13feac1785af', child: '1664d2cb-311e-499e-9ee6-d020df5c6089', added: '131d6aab-0bd4-4ce6-9bab-9a7186cf6b4a',
};
const events = [{ id: ids.event, command: 'EVENT_IF', version: 1, args: { operator: '==', __name: 'Condition' }, children: { then: [
  { id: ids.child, command: 'EVENT_WAIT', version: 1, args: { units: 'frames', frames: 30 } },
] } }];
const incoming = structuredClone(events);incoming[0].children.then[0].args.frames = 60;incoming[0].args.__comment = true;incoming[0].args.__name = 'Not allowed';
let overrides = updatePrefabEventOverrides(events, events, incoming);
assert.deepEqual(overrides, { [ids.child]: { command: 'EVENT_WAIT', args: { frames: 60 } } });
for (const type of ['actor', 'trigger']) {
  const field = type === 'actor' ? 'onInteractScript' : 'onEnterScript';
  const prefab = { id: ids.prefab, type, [type]: { [field]: events } };
  const first = { id: ids.first, prefabId: ids.prefab, prefabParametersEnabled: true, prefabEventOverrides: overrides, x: 16, y: 24, [field]: events };
  const second = { ...first, id: ids.second, prefabEventOverrides: {} };
  const local = resolvePrefabInstance(first, prefab), sibling = resolvePrefabInstance(second, prefab);
  assert.equal(local[field][0].children.then[0].args.frames, 60);
  assert.equal(sibling[field][0].children.then[0].args.frames, 30);
  const changedEvents = structuredClone(events);changedEvents[0].args.operator = '!=';changedEvents[0].children.then[0].args.frames = 45;
  changedEvents.push({ id: ids.added, command: 'EVENT_WAIT', version: 1, args: { frames: 10, units: 'frames' } });
  const nextPrefab = { ...prefab, [type]: { [field]: changedEvents } };
  const scene = { id: ids.scene, [type === 'actor' ? 'actors' : 'triggers']: [local, sibling] };
  const reloaded = resolveScenePrefabInstances(JSON.parse(JSON.stringify(scene)), [nextPrefab]);
  const instances = reloaded[type === 'actor' ? 'actors' : 'triggers'];
  assert.equal(instances[0][field][0].children.then[0].args.frames, 60, 'Preserve local override after save/load and prefab edits');
  assert.equal(instances[1][field][0].children.then[0].args.frames, 45, 'Unmodified values inherit new defaults');
  assert.equal(instances[0][field][0].args.operator, '!=');
  assert.equal(instances[0][field].length, 2);
  const detached = unlinkPrefabInstance(instances[0], nextPrefab);
  for (const key of ['prefabId', 'prefabEditable', 'prefabEventsDetached', 'prefabParametersEnabled', 'prefabEventOverrides']) assert.equal(Object.hasOwn(detached, key), false);
  assert.equal(detached[field][0].children.then[0].args.frames, 60);
  detached[field][0].children.then[0].args.frames = 99;
  assert.equal(instances[0][field][0].children.then[0].args.frames, 60, 'Unlink deeply isolates event values');
  const legacy = { ...local, prefabEventsDetached: true };
  const migrated = resolveScenePrefabInstances({ ...scene, [type === 'actor' ? 'actors' : 'triggers']: [legacy] }, [prefab]);
  assert.equal(migrated[type === 'actor' ? 'actors' : 'triggers'][0].prefabId, undefined, 'Migrate old partial Unlink to independence');
}
for (const attack of [[], [...incoming].reverse(), [{ ...incoming[0], command: 'EVENT_END' }], [...incoming, { id: ids.added, command: 'EVENT_END' }]]) {
  const result = applyPrefabEventOverrides(events, updatePrefabEventOverrides(events, events, attack));
  assert.deepEqual(result.map(event => [event.id, event.command]), events.map(event => [event.id, event.command]));
  assert.equal(result[0].children.then[0].id, ids.child);
  assert.equal(result[0].args.__comment, undefined);
}
const reset = structuredClone(applyPrefabEventOverrides(events, overrides));reset[0].children.then[0].args.frames = 30;
assert.deepEqual(updatePrefabEventOverrides(events, applyPrefabEventOverrides(events, overrides), reset, overrides), {});
const replaced = [{ ...events[0], children: { then: [{ ...events[0].children.then[0], command: 'EVENT_END', args: {} }] } }];
assert.deepEqual(applyPrefabEventOverrides(replaced, overrides)[0].children.then[0].args, {}, 'Old overrides cannot cross command changes');
// Verify the production runtime projection and C++ payload generator consume each instance's effective arguments.
const { toRuntimeScene } = await import(pathToFileURL(path.resolve('dist/main/utils/types/RuntimeResources.js')));
const { ResourceBuilder } = await import(pathToFileURL(path.resolve('dist/main/utils/builders/ResourceBuilder.js')));
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-prefab-values-'));
try {
fs.mkdirSync(path.join(temporary, 'include'));
for (const type of ['actor', 'trigger']) {
  const field = type === 'actor' ? 'onInteractScript' : 'onEnterScript', collection = type === 'actor' ? 'actors' : 'triggers';
  const prefab = { id: ids.prefab, type, [type]: { [field]: [{ id: ids.event, command: 'EVENT_WAIT', version: 1, args: { units: 'frames', frames: 30, time: 1 } }] } };
  const instance = { prefabId: ids.prefab, prefabParametersEnabled: true, x: 0, y: 0, width: 16, height: 16, activation: 'enter', enabled: true };
  const scene = resolveScenePrefabInstances({ id: ids.scene, _resourceType: 'scene', backgrounds: [], actors: [], triggers: [], [collection]: [
    { ...instance, id: ids.first, prefabEventOverrides: { [ids.event]: { command: 'EVENT_WAIT', args: { frames: 60 } } } },
    { ...instance, id: ids.second },
  ] }, [prefab]);
  const runtime = toRuntimeScene(JSON.parse(JSON.stringify(scene)));
  assert.deepEqual(runtime[collection].map(object => object[field][0].args.frames), [60, 30]);
  assert.equal(JSON.stringify(runtime).includes('prefabEventOverrides'), false);
  const header = new ResourceBuilder(temporary, path.resolve('tools/butano/template')).processResourceObject(runtime).headerContent.toString();
  assert.match(header, /WaitEventData[^\n]*60, "frames"/);
  assert.match(header, /WaitEventData[^\n]*30, "frames"/);
}
} finally {
  assert.ok(path.resolve(temporary).startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(temporary).startsWith('gba-prefab-values-'));
  fs.rmSync(temporary, { recursive: true, force: true });
}
console.log('Prefab instances passed: independent arguments, immutable event structure/metadata, nested propagation, save/load, legacy migration, full Unlink and override reset.');
