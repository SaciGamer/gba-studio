import assert from 'node:assert/strict';
import { validate as isUuid } from 'uuid';
import { createSpriteResource, migrateSpriteIdentities } from '../dist/shared/spriteIdentity.js';
import { createSpriteCanvasPlan } from '../dist/main/utils/builders/spriteCanvasPlan.js';

const first = createSpriteResource('Same Name.png'), second = createSpriteResource('Same Name.png');
assert.ok(isUuid(first.id) && isUuid(second.id));
assert.notEqual(first.id, second.id);
assert.equal(first.name, 'Same Name');
// Intentionally invalid legacy identities exercise migration, including shared preset keys.
const legacy = ['sheet-a', 'sheet-b'].map(id => ({ ...createSpriteResource(`${id}.png`), id,
  playerAnimationStates: [{ id: 'normal', name: 'Default', type: 'four-directions', animations: [{
    id: 'idle-right', name: 'Custom Display Name', type: 'idle', frames: [], canvasFrames: [{
      id: 'old-frame', width: 24, height: 16, pieces: [{ id: 'old-piece', sourceX: 0, sourceY: 0, width: 8, height: 16, x: 0, y: 0 }],
    }],
  }] }],
}));
const event = actorId => ({ command: 'EVENT_ACTOR_SET_ANIMATION', args: { actorId, stateId: 'normal', animationId: 'idle-right', action: 'loop' } });
const actorA = '7326402d-2c53-4dfb-9e92-ae9feab13265', actorB = '6275b02e-8ffd-41ac-a491-2c115b4db311';
const source = [...legacy, { _resourceType: 'settings', playerSpriteId: 'sheet-a' }, {
  _resourceType: 'scene', actors: [
    { id: actorA, spriteId: 'sheet-a', animationStateId: 'normal', onInitScript: [event('__SELF__')] },
    { id: actorB, spriteId: 'sheet-b' },
  ], script: [event(actorA), event(actorB), event('__PLAYER__')],
}, { _resourceType: 'prefabs', actors: [{ id: '5a6a3a9f-176e-4079-9e50-fe94f6701855', spriteId: 'sheet-b', onInitScript: [event('__SELF__')] }] }];
const snapshot = structuredClone(source);
const migrated = migrateSpriteIdentities(source), [a, b, settings, scene, prefabs] = migrated;
assert.deepEqual(source, snapshot, 'Migration does not mutate the loaded snapshot');
const ids = [];
for (const sprite of [a, b]) {
  ids.push(sprite.id);
  for (const state of sprite.playerAnimationStates) {
    ids.push(state.id);
    for (const animation of state.animations) {
      ids.push(animation.id);
      assert.equal(animation.key, 'idle-right');
      assert.equal(animation.name, 'Custom Display Name');
      for (const frame of animation.canvasFrames) ids.push(frame.id, ...frame.pieces.map(piece => piece.id));
    }
  }
}
assert.equal(new Set(ids).size, ids.length);
assert.ok(ids.every(isUuid));
assert.equal(settings.playerSpriteId, a.id);
assert.equal(scene.actors[0].spriteId, a.id);
assert.equal(scene.actors[0].animationStateId, a.playerAnimationStates[0].id);
for (const [event, sprite] of [[scene.script[0], a], [scene.script[1], b], [scene.script[2], a],
  [scene.actors[0].onInitScript[0], a], [prefabs.actors[0].onInitScript[0], b]]) {
  assert.equal(event.args.stateId, sprite.playerAnimationStates[0].id);
  assert.equal(event.args.animationId, sprite.playerAnimationStates[0].animations[0].id);
}
assert.deepEqual(migrateSpriteIdentities(migrated), migrated, 'UUIDs remain stable on repeated loads');
const plan = createSpriteCanvasPlan(a, 16, 16);
assert.deepEqual(plan.animations.map(animation => animation.key), ['idle-right', 'idle-left']);
assert.ok(plan.animations.every(animation => isUuid(animation.id)));
assert.equal(plan.animations[0].id, a.playerAnimationStates[0].animations[0].id);
assert.equal(plan.frames[1].pieces[0].flipX, true);
console.log('Sprite UUIDs: creation, scoped migration, actor/player/prefab/event references, stable reload and automatic left animation passed.');
