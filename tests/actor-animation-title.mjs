import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ entryPoints: [path.join(frontend, 'components/events/motionEventTitle.ts')], bundle: true, write: false, platform: 'node', format: 'esm', alias: { '@': frontend } });
const { motionEventTitle } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const event = { id: 'a54abe6a-516d-45e8-9f1d-a4070c858d11', command: 'EVENT_ACTOR_SET_ANIMATION', args: {} };
for (const label of ['Actor Animation', 'Controlar animação do ator', 'Controlar animación del actor', 'Contrôler l’animation de l’acteur']) {
  // Malformed/empty selections must not leak a question-mark placeholder.
  for (const actorId of [undefined, null, '', '   ', 7]) {
    assert.equal(motionEventTitle({ ...event, args: { actorId } }, () => label, () => '?', () => { throw new Error('No actor was selected'); }), label);
  }
}
const actorId = '6a1c00f6-06ab-405a-afdf-e8139ef06aca';
assert.equal(motionEventTitle({ ...event, args: { actorId } }, () => 'Actor Animation', () => 'Miau'), 'Actor Miau Animation');
assert.equal(motionEventTitle({ ...event, args: { actorId: '__SELF__' } }, () => 'Actor Animation', () => 'Self', () => 'Actor Miau Animation'), 'Actor Miau Animation');
console.log('Actor Animation title passed: generic translated title until an actor is selected, named actor/self titles afterwards.');
