import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({ entryPoints: ['src/shared/events/sceneReferenceCleanup.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { clearDeletedSceneReferences, repairCallScriptArguments } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const source = [
  { id: 'direct', command: 'EVENT_CHANGE_SCENE', args: { sceneId: 'deleted', x: 1 } },
  { id: 'keep', command: 'EVENT_CHANGE_SCENE', args: { sceneId: 'existing' } },
  { id: 'branch', command: 'EVENT_IF', children: { then: [{ command: 'EVENT_CHANGE_SCENE', args: { sceneId: 'deleted' } }] } },
];
const result = clearDeletedSceneReferences(source, new Set(['deleted']));
assert.equal(result.changed, true);
assert.equal(Object.hasOwn(result.value[0].args, 'sceneId'), false);
assert.match(result.value[0].args.__referenceWarnings.sceneId, /removed/);
assert.equal(result.value[1].args.sceneId, 'existing');
assert.equal(Object.hasOwn(result.value[2].children.then[0].args, 'sceneId'), false);
assert.match(result.value[2].children.then[0].args.__referenceWarnings.sceneId, /removed/);
assert.equal(source[0].args.sceneId, 'deleted', 'Input remains immutable');
const unchanged = clearDeletedSceneReferences(source, new Set(['other']));
assert.equal(unchanged.changed, false);
assert.equal(unchanged.value, source, 'Unchanged data retains identity');
console.log('Deleted scene reference cleanup: direct and nested Change Scene events are cleared immutably.');

const parameters = ['A', 'B'].map(letter => ({ id: '__PARAM__:' + letter, name: letter, type: 'string', mode: 'local' }));
const definitions = new Map([['script', parameters]]);
const valid = { parameterId: parameters[0].id, value: { kind: 'literal', type: 'string', value: '' } };
const malformed = { command: 'EVENT_CALL_SCRIPT', args: { scriptId: 'script',
  arguments: [null, {}, 1, valid, { parameterId: parameters[1].id, value: 0 }, { parameterId: 'obsolete', value: 2 }] } };
const repaired = repairCallScriptArguments(malformed, definitions);
assert.equal(repaired.changed, true);
assert.equal(repaired.value.args.arguments.length, 2);
assert.deepEqual(repaired.value.args.arguments[0], valid);
assert.ok(repaired.value.args.__referenceWarnings['arguments.__PARAM__:B']);
const again = repairCallScriptArguments(repaired.value, definitions);
assert.equal(again.changed, false);
assert.equal(again.value, repaired.value);
