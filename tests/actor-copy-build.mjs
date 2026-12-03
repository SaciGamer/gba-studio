import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResourceBuilder } from '../dist/main/utils/builders/ResourceBuilder.js';
import { toRuntimeScripts } from '../dist/main/utils/types/RuntimeScript.js';
import { ACTOR_COPY_PROPERTIES, LEGACY_ACTOR_COPY_PROPERTIES, actorCopyMask, actorCopySelection, actorCopyInversions } from '../dist/shared/events/actorCopy.js';
import { build } from 'esbuild';

const bundle = await build({ stdin: { contents: "export * from './sceneReferenceCleanup'; export * from './eventPendingFields';", resolveDir: path.resolve('src/shared/events') }, bundle: true, write: false, format: 'esm', platform: 'node' });
const { disableDeletedActorReferences, getEventPendingFields } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const ids = ['9f545920-4ea4-45a6-86b2-4d9c1a36cb9e', 'c54b7863-e9ad-48d1-a015-e74ee95c6d26', 'a0f3bc1f-a80e-4400-af3a-38bc8e090e76'];
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-actor-copy-'));
try {
  fs.mkdirSync(path.join(temp, 'include')); fs.mkdirSync(path.join(temp, 'src'));
  const builder = new ResourceBuilder(temp, path.resolve('tools/butano/template'));
  const event = args => ({ id: ids[1], command: 'EVENT_ACTOR_COPY_PROPERTIES', version: 1, args });
  const emit = args => builder.processResourceObject({ _resourceType: 'scene', id: ids[0], backgrounds: [], script: [event(args)] }).headerContent.toString();
  assert.match(emit({ actorId: ids[2] }), new RegExp(`ActorCopyPropertiesEventData[^\n]*= \\{ "__PLAYER__", "${ids[2]}", 4194303, false, 0, 0, 0 \\}`));
  const none = { properties: [] };
  const legacyNone = Object.fromEntries(LEGACY_ACTOR_COPY_PROPERTIES.map(property => [property, false]));
  ACTOR_COPY_PROPERTIES.forEach((property, index) => {
    const args = { sourceActorId: ids[2], actorId: '__PLAYER__', properties: [property] };
    assert.equal(actorCopyMask(args), 1 << index);
    assert.match(emit(args), new RegExp(`"__PLAYER__", ${1 << index}, false, 0, 0, 0 \\}`));
  });
  for (const args of [{}, { actorId: '' }, { actorId: ids[2], sourceActorId: '' }, { actorId: ids[2], sourceActorId: null }, { actorId: ids[2], transform: 1 }, { actorId: ids[2], palette: null }, { actorId: ids[2], ...none }, { actorId: ids[2], ...legacyNone }, { actorId: ids[2], properties: ['unknown'] }, { actorId: ids[2], properties: null }, { actorId: ids[2], properties: 'positionX' }]) {
    assert.throws(() => emit(args), /Invalid EVENT_ACTOR_COPY_PROPERTIES/);
  }
  assert.deepEqual(actorCopySelection({ ...legacyNone, animation: true }), ['animationState', 'animationClip', 'animationFrame', 'animationSpeed', 'animationPlayback']);
  assert.deepEqual(actorCopySelection({ ...legacyNone, direction: true }), ['direction', 'horizontalFlip']);
  assert.deepEqual(actorCopySelection({ properties: ['animationSpeed', 'animationFrame', 'animationFrame'] }), ['animationFrame', 'animationSpeed']);
  const [legacy] = toRuntimeScripts([event({ actorId: ids[2], ...legacyNone, animation: true })]);
  assert.deepEqual(legacy.args.properties, actorCopySelection({ ...legacyNone, animation: true }));
  assert.equal(legacy.args.animation, undefined);
  assert.match(emit({ actorId: ids[2], properties: ['direction', 'animationClip'], invertVertical: true }), /ActorCopyPropertiesEventData[^\n]*, 20, false, 2, 2, 0 \}/);
  assert.throws(() => emit({ actorId: ids[2], invertVertical: 1 }), /invertVertical must be boolean/);
  assert.throws(() => emit({ actorId: ids[2], invertVertical: null }), /invertVertical must be boolean/);
  assert.deepEqual(actorCopyInversions({ directionInvert: 'x', animationInvert: 'both', invertedProperties: ['rotation', 'visibility'] }), { direction: 1, animation: 3, properties: ['rotation', 'visibility'], mask: (1<<8)|(1<<20) });
  assert.match(emit({ actorId: ids[2], directionInvert: 'x', animationInvert: 'both', invertedProperties: ['rotation'] }), /4194303, false, 1, 3, 256 \}/);
  for (const invalid of [{ directionInvert: 'z' }, { animationInvert: true }, { invertedProperties: ['paletteColors'] }, { invertedProperties: null }]) assert.throws(() => emit({ actorId: ids[2], ...invalid }), /Invalid EVENT_ACTOR_COPY_PROPERTIES/);
  const [sourceSelf] = toRuntimeScripts([event({ sourceActorId: '__SELF__', actorId: '__PLAYER__' })], ids[2]);
  assert.equal(sourceSelf.args.sourceActorId, ids[2]);
  const [targetSelf] = toRuntimeScripts([event({ sourceActorId: '__PLAYER__', actorId: '__SELF__' })], ids[2]);
  assert.equal(targetSelf.args.actorId, ids[2]);
  assert.deepEqual(getEventPendingFields('EVENT_ACTOR_COPY_PROPERTIES', {}), ['actorId']);
  for (const selection of [none, legacyNone, { properties: ['unknown'] }]) assert.ok(getEventPendingFields('EVENT_ACTOR_COPY_PROPERTIES', { actorId: ids[2], ...selection }).includes('properties'));
  const deleted = disableDeletedActorReferences([event({ sourceActorId: ids[2], actorId: '__PLAYER__' })], ids[2], 'Source');
  assert.equal(deleted.changed, true);
  assert.equal(deleted.eventCount, 1);
  const menu = fs.readFileSync('src/renderer/frontend/src/components/events/SelectNewEvent.tsx', 'utf8');
  assert.match(menu, /EEvents\.ACTOR_COPY_PROPERTIES/);
  console.log('Actor copy build passed: defaults, 22 typed property bits, category selection and legacy normalization, malformed inputs, Self in both roles, pending fields and deleted source references.');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
