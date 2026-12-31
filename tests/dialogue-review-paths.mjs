import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';

const source = fs.readFileSync('src/renderer/frontend/src/components/resourceEditors/DialogueReviewEditor.tsx', 'utf8');
const helpers = source.slice(source.indexOf('function updateNestedValue'), source.indexOf('export default function DialogueReviewEditor'));
const handler = source.slice(source.indexOf('  const updateDialogueText'), source.indexOf('  const getRowKey'));
const bundle = await build({ stdin: { loader: 'ts', contents: `
${helpers}
export function edit(scenes, target) {
  const setScenes = update => scenes = update(scenes);
  ${handler}
  updateDialogueText({ sceneId: 'owner', target, path: [0, 'else', 0], textPath: ['options', 1] }, 'edited');
  return scenes;
}` }, write: false, format: 'esm', platform: 'node' });
const { edit } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const events = [{ children: { then: [{ args: { text: 'unchanged' } }], else: [{ args: { options: ['one', 'two'] } }] } }];
const scene = { id: 'owner', script: events, actors: [{ id: 'a', onInitScript: events }, { id: 'b', onInitScript: events }], triggers: [{ id: 't', onEnterScript: events }] };
for (const [type, objectId, scriptKey, owner] of [
  ['scene', undefined, 'script', s => s],
  ['actor', 'a', 'onInitScript', s => s.actors[0]],
  ['trigger', 't', 'onEnterScript', s => s.triggers[0]],
]) {
  const result = edit([scene], { type, objectId, scriptKey });
  const expected = structuredClone(JSON.parse(JSON.stringify(scene)));
  expected._saved = false;
  owner(expected)[scriptKey][0].children.else[0].args.options[1] = 'edited';
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [expected]);
  assert.equal(events[0].children.else[0].args.options[1], 'two');
}
assert.equal(edit([scene], { type: 'actor', objectId: 'removed', scriptKey: 'onInitScript' })[0], scene);
