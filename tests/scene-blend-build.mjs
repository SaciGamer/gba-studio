import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResourceBuilder } from '../dist/main/utils/builders/ResourceBuilder.js';
import { toRuntimeScripts } from '../dist/main/utils/types/RuntimeScript.js';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-blend-build-'));
const ids = ['31ae1d3e-cc29-4ede-80f0-5706dd378977', '08962f81-271c-4346-b81b-679c59b1704d', '617ecae8-04cc-49dd-95b8-7eeb78c11cdf'];
try {
  fs.mkdirSync(path.join(temp, 'include')); fs.mkdirSync(path.join(temp, 'src'));
  const builder = new ResourceBuilder(temp, path.resolve('tools/butano/template'));
  const event = (command, args = {}) => ({ id: ids[1], command, args });
  const emit = (command, args) => builder.processResourceObject({ _resourceType: 'scene', id: ids[0], backgrounds: [], script: [event(command, args)] }).headerContent.toString();
  assert.match(emit('EVENT_ACTOR_SET_BLEND'), /ActorBlendEventData[^\n]*= \{ "__PLAYER__", true \}/);
  assert.match(emit('EVENT_ACTOR_SET_BLEND', { actorId: ids[2], enabled: false }), new RegExp(`"${ids[2]}", false`));
  assert.match(emit('EVENT_BACKGROUND_SET_BLEND'), /BackgroundBlendEventData[^\n]*= \{ 0, false, true \}/);
  assert.match(emit('EVENT_BACKGROUND_SET_BLEND', { layerId: 3, top: true, bottom: false }), /\{ 3, true, false \}/);
  assert.match(emit('EVENT_BLEND_ALPHA', { alpha: 40 }), /BlendAlphaEventData[^\n]*= \{ 40, -1 \}/);
  assert.match(emit('EVENT_BLEND_ALPHA', { alpha: 40, bottomAlpha: 80 }), /\{ 40, 80 \}/);
  assert.match(emit('EVENT_BLEND_ALPHA', { alpha: 40, bottomAlpha: { kind: 'variable', variableId: ids[2] } }), /offsetof\(BlendAlphaEventData, bottom_alpha\)/);
  for (const [code, args] of [
    ['EVENT_ACTOR_SET_BLEND', { enabled: 'yes' }],
    ['EVENT_ACTOR_SET_BLEND', { actorId: '' }],
    ['EVENT_BACKGROUND_SET_BLEND', { layerId: 4 }],
    ['EVENT_BACKGROUND_SET_BLEND', { top: 1 }],
    ['EVENT_BLEND_ALPHA', { alpha: 40, bottomAlpha: 101 }],
  ]) assert.throws(() => emit(code, args), /Invalid EVENT_/);
  const [bound] = toRuntimeScripts([event('EVENT_ACTOR_SET_BLEND', { actorId: '__SELF__', enabled: true })], ids[2]);
  assert.equal(bound.args.actorId, ids[2]);
  const menu = fs.readFileSync('src/renderer/frontend/src/components/events/SelectNewEvent.tsx', 'utf8');
  const form = fs.readFileSync('src/renderer/frontend/src/components/events/RuntimeEventPanel.tsx', 'utf8');
  for (const code of ['ACTOR_SET_BLEND', 'BACKGROUND_SET_BLEND']) {
    assert.match(menu, new RegExp(`EEvents\.${code}`));
    assert.match(form, new RegExp(`case EEvents\.${code}:`));
  }
  const runtime = fs.readFileSync('tools/butano/template/src/graphics_manager.cpp', 'utf8');
  const load = runtime.slice(runtime.indexOf('const Scenes* GraphicsManager::load_next_scene_by_id('), runtime.indexOf('bn::optional<bn::sprite_ptr> GraphicsManager::create_sprite('));
  for (const reset of ['blend_top_weight = 100', 'blend_bottom_weight = 0', 'player_blend = false', 'background_blend_top[layer] = false', 'background_blend_bottom[layer] = false']) assert.ok(load.includes(reset));
  console.log('Blend build passed: defaults, typed payloads, independent/numeric weights, malformed inputs, Self binding, menu/forms and scene reset.');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
