import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { catalog } from './helpers/event-catalog.mjs';
import { toRuntimeResource, toRuntimeScene, validateRuntimeReferences } from '../dist/main/utils/types/RuntimeResources.js';
const { ResourceBuilder } = await import(pathToFileURL(path.resolve('dist/main/utils/builders/ResourceBuilder.js')).href);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-studio-ui-build-'));
try {
  fs.mkdirSync(path.join(temp, 'include'));
  const builder = new ResourceBuilder(temp, path.resolve('tools/butano/template'));
  const spriteId = 'c1196a88-7e81-4305-9cc5-fe15182a5ba4';
  const imageId = '2d70251c-4eef-4e40-8bda-c1e27d82ef68';
  const emitImage = args => builder.processResourceObject({ _resourceType: 'scene', id: 'ui_image', backgrounds: [],
    script: [{ id: imageId, version: 1, command: 'EVENT_UI_SET_IMAGE', args }] }).headerContent.toString('utf8');
  assert.deepEqual(catalog.EVENT_DEFAULTS.EVENT_UI_SET_IMAGE, { spriteId: '', x: 0, y: 0 });
  assert.match(emitImage({ spriteId, x: 2, xUnit: 'tiles', y: 16 }),
    /UiSetImageEventData .* = \{ "2d70251c-4eef-4e40-8bda-c1e27d82ef68", "c1196a88-7e81-4305-9cc5-fe15182a5ba4", 32, 16 \}/);
  assert.equal(emitImage({ spriteId, __uiAlias: 'Door notice' }), emitImage({ spriteId }));
  const emitValue = args => builder.processResourceObject({ _resourceType: 'scene', id: 'ui_value', backgrounds: [],
    script: [{ id: imageId, version: 1, command: 'EVENT_UI_SET_VALUE', args }] }).headerContent.toString('utf8');
  assert.equal(emitValue({ label: 'Score', value: 10, __uiAlias: 'Score counter' }), emitValue({ label: 'Score', value: 10 }));
  assert.match(emitImage({ spriteId, x: { kind: 'engine', field: 'cameraX' } }), /offsetof\(UiSetImageEventData, x\)/);
  for (const args of [{}, { spriteId: ' ' }, { spriteId, x: -1 }, { spriteId, y: 161 }]) {
    assert.throws(() => emitImage(args), /sprite|Invalid/i);
  }
  const [animationSceneId, animationEventId, stateId, animationId] = ['c9cbb71c-c1ba-40aa-948c-3bfcecc233e0',
    '951a6de5-2569-4e3f-8b20-cd7352fe6411', 'dcde7a3f-4b78-498e-a26d-797d428ecde5', '458a30c5-618a-46c4-863a-4f1369788055'];
  const sprite = toRuntimeResource({ _resourceType: 'sprite', id: spriteId, name: 'HUD', __spriteCanvas: {
    graphicsName: 'hud', animations: [{ stateId, id: animationId, type: 'idle', frames: [0, 1] }],
  } });
  const imageAnimation = patch => ({ _resourceType: 'scene', id: animationSceneId, script: [
    { id: imageId, command: 'EVENT_UI_SET_IMAGE', args: { spriteId, x: 0, y: 0 } },
    { id: animationEventId, command: 'EVENT_UI_IMAGE_ANIMATION', version: 1, args: {
      uiId: imageId, action: 'once', stateId, animationId, speed: 8, frame: 0, reverse: true, ...patch,
    } },
  ] });
  const imageAnimationHeader = builder.processResourceObject(imageAnimation({})).headerContent.toString();
  assert.ok(imageAnimationHeader.includes(`"${imageId}", "once", "${stateId}", "${animationId}", 8, 0, true`));
  assert.match(imageAnimationHeader, /UiImageAnimationEventData/);
  assert.match(builder.processResourceObject(imageAnimation({ speed: { kind: 'engine', field: 'cameraX' } })).headerContent.toString(), /offsetof\(UiImageAnimationEventData, speed\)/);
  assert.equal(catalog.EVENT_DEFAULTS.EVENT_UI_IMAGE_ANIMATION.action, 'loop');
  for (const [patch, error] of [[{ action: 'unknown' }, /action/], [{ action: 'loop', stateId: '' }, /state/],
    [{ uiId: '' }, /uiId/], [{ speed: 61 }, /speed/], [{ action: 'frame', frame: -1 }, /frame/]]) {
    assert.throws(() => builder.processResourceObject(imageAnimation(patch)), error);
  }
  validateRuntimeReferences([sprite, toRuntimeScene(imageAnimation({}))]);
  assert.throws(() => validateRuntimeReferences([sprite, toRuntimeScene(imageAnimation({ uiId: spriteId }))]), /Missing Set UI Image/);
  assert.throws(() => validateRuntimeReferences([sprite, toRuntimeScene(imageAnimation({ animationId: stateId }))]), /not available/);
  assert.throws(() => validateRuntimeReferences([sprite, toRuntimeScene(imageAnimation({ action: 'frame', frame: 2 }))]), /outside/);
  const commands = ['EVENT_UI_HIDE', 'EVENT_UI_SHOW', 'EVENT_UI_DESTROY'];
  for (const command of commands) {
    assert.equal(catalog.EVENT_CATALOG_BY_CODE[command].execution, 'instant');
    assert.deepEqual(catalog.EVENT_DEFAULTS[command], { uiId: '' });
    for (const args of [{}, { uiId: '' }, { uiId: ' ' }, { uiId: 1 }]) {
      assert.throws(() => builder.processResourceObject({ _resourceType: 'scene', id: 'invalid', backgrounds: [], script: [{ id: 'bad', command, args }] }), /uiId/);
    }
    assert.throws(() => builder.processResourceObject({ _resourceType: 'scene', id: 'invalid', backgrounds: [], script: [{ id: 'bad', command, version: 3, args: { uiId: 'text' } }] }), /version/);
  }
  const result = builder.processResourceObject({ _resourceType: 'scene', id: 'ui_lifecycle', backgrounds: [], script: [
    { id: 'text', command: 'EVENT_UI_SET_TEXT', args: { text: 'Test', x: 0, y: 0, font: 'fixed8x16' } },
    { id: 'branch', command: 'EVENT_IF', args: { left: { kind: 'literal', type: 'boolean', value: true }, operator: '==', right: { kind: 'literal', type: 'boolean', value: true } }, children: {
      then: [{ id: 'hide', command: commands[0], args: { uiId: 'text' } }, { id: 'show', command: commands[1], args: { uiId: 'text' } }],
      else: [{ id: 'destroy', command: commands[2], args: { uiId: 'text' } }]
    } },
    { id: 'after', command: 'EVENT_WAIT', args: { units: 'frames', frames: 1 } }
  ] });
  const header = result.headerContent.toString('utf8');
  for (const command of commands) {
    assert.match(header, new RegExp(`"${command}", &SCENE_UI_LIFECYCLE_ARGS_\\d+`));
  }
  assert.equal([...header.matchAll(/static const UiTargetEventData .* = \{ "text" \};/g)].length, 3);
  const animationScene = animation => ({ _resourceType: 'scene', id: '4a71dc02-3187-4e4c-a3c5-cc912f383754', backgrounds: [], script: [{
    id: '1e2d685a-2b2c-45ac-a438-bd9379fcbb9a', version: 1, command: 'EVENT_UI_ANIMATE',
    args: { uiId: '5dcf1ec9-84db-4b0e-a769-6ad1a366f61e', animation, speed: 1.25, durationFrames: 90 }
  }] });
  for (const animation of ['wave', 'fade']) {
    const generated = builder.processResourceObject(animationScene(animation)).headerContent.toString();
    assert.ok(generated.includes(`"${animation}", 0, 0, 20, 90`));
    assert.ok(catalog.EVENT_CATALOG_BY_CODE.EVENT_UI_ANIMATE.payload.animation.options.includes(animation));
  }
  assert.throws(() => builder.processResourceObject(animationScene('invalid')), /animation/);
  for (const animation of ['blink', 'wave', 'fade']) {
    for (const duration of [0, undefined, 1, 600]) {
      const scene = animationScene(animation);
      scene.script[0].args.durationFrames = duration;
      const generated = builder.processResourceObject(scene).headerContent.toString();
      assert.ok(generated.includes(`"${animation}", 0, 0, 20, ${duration ?? 0}`));
    }
    for (const duration of [-1, 601]) {
      const scene = animationScene(animation);
      scene.script[0].args.durationFrames = duration;
      assert.throws(() => builder.processResourceObject(scene), /durationFrames/);
    }
  }
  console.log('UI lifecycle schemas, defaults, malformed payloads, typed ABI and branch generation passed.');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
