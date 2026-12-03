import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { default: ResourceBuilder } = await import(pathToFileURL(path.resolve('dist/main/utils/builders/ResourceBuilder.js')));
const { toRuntimeResource } = await import(pathToFileURL(path.resolve('dist/main/utils/types/RuntimeResources.js')));
const { prepareTransitionMasks } = await import(pathToFileURL(path.resolve('dist/main/utils/builders/TransitionMasks.js')));
const { createRuntimeFeatureManifest } = await import(pathToFileURL(path.resolve('dist/main/utils/builders/RuntimeFeatureManifest.js')));
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-scene-units-'));
try {
  fs.mkdirSync(path.join(output, 'include'));
  const builder = new ResourceBuilder(output, path.resolve('tools/butano/template'));
  for (const [xUnit, yUnit, expectedX, expectedY] of [
    ['pixels', 'tiles', 16, 160],
    ['tiles', 'pixels', 256, 10],
    ['pixels', 'pixels', 16, 10],
    ['tiles', 'tiles', 256, 160],
    [undefined, undefined, 256, 160],
  ]) {
    for (const wrapped of [false, true]) {
      const args = { sceneId: '1d48336d-9f12-4fd0-995e-3fd4033f7bd5',
        x: wrapped ? { type: 'number', value: 16 } : 16,
        y: wrapped ? { type: 'number', value: 10 } : 10,
        xUnit, yUnit, direction: 'right', fadeSpeed: 2 };
      const event = { id: 'f693581a-3cfe-4ef5-a062-8cd7182b8cd8', version: 1, command: 'EVENT_CHANGE_SCENE', args };
      for (const resource of [
        { _resourceType: 'scene', id: '1d48336d-9f12-4fd0-995e-3fd4033f7bd5', backgrounds: [], script: [event] },
        { _resourceType: 'scripts', id: 'ce738717-d102-4bf5-9254-63af2eeefb45', scripts: [{ id: '87de1e70-376a-4b96-bd5f-a0ebd61d47e2', events: [event] }] },
      ]) {
        const source = builder.processResourceObject(structuredClone(resource));
        const runtime = builder.processRuntimeResource(toRuntimeResource(source.jsonContent));
        for (const result of [source, runtime]) {
          assert.match(result.headerContent.toString('utf8'), new RegExp(`SceneChangeEventData .* = \\{ "${args.sceneId}", ${expectedX}, ${expectedY}, "right", 2 \\};`));
        }
      }
    }
  }
  const projectMasks = path.join(output, 'transitions');
  const definitions = path.join(output, 'transition_masks.cpp');
  const maskName = 'xadrez-em-blocos.png';
  const sceneId = '1d48336d-9f12-4fd0-995e-3fd4033f7bd5';
  const runtime = toRuntimeResource({ _resourceType: 'scene', id: sceneId, backgrounds: [], script: [{
    id: 'f693581a-3cfe-4ef5-a062-8cd7182b8cd8', command: 'EVENT_CHANGE_SCENE', version: 1,
    args: { sceneId, transitionMask: maskName, invertTransition: true, fadeSpeed: { kind: 'engine', field: 'frameCount' } },
  }] });
  const sources = [];
  const reader = { readTransitionPixels: async filename => {
    sources.push(filename);
    return { width: 240, height: 160, rgba: new Uint8Array(240 * 160 * 4).fill(255) };
  } };
  const inactive = toRuntimeResource({ _resourceType: 'scene', id: '4cb56039-34ba-4227-a18d-6c7b55d035e7', backgrounds: [], script: [
    { id: 'd486c70c-cd13-46bc-803e-af6980aa389d', command: 'EVENT_FADE_OUT', version: 1, args: { speed: 2, transitionMask: 'iris-radial.png', __comment: true } },
    { id: 'ac3f73d3-3807-40af-9c89-d5fcb1533aaf', command: 'EVENT_FADE_IN', version: 1, disabled: true, args: { speed: 2, transitionMask: 'grade-diagonal.png' } },
    { id: 'd89a27ef-66a5-44c0-82b0-78896a3edfde', command: 'EVENT_FADE_OUT', version: 1, args: { speed: 0, transitionMask: 'trama-diagonal.png' } },
    { id: '61d872bf-5e7b-4229-aeb6-13dcb855e41f', command: 'EVENT_CHANGE_SCENE', version: 1, args: { sceneId, fadeSpeed: { kind: 'number', value: 0 }, transitionMask: maskName, invertTransition: true } },
  ] });
  builder.transitionMasks = await prepareTransitionMasks([runtime, inactive], projectMasks, definitions, reader);
  const preset = path.resolve('src/main/assets/transitions', maskName);
  assert.deepEqual(sources, [preset]);
  assert.equal(builder.transitionMasks.size, 1);
  const result = builder.processRuntimeResource(runtime).headerContent.toString('utf8');
  assert.match(result, /SceneChangeEventData .* = \{ .* 0, &gba_transition_[0-9a-f]+ \};/);
  assert.match(result, /offsetof\(SceneChangeEventData, fade_speed\)/);
  fs.mkdirSync(projectMasks);
  const override = path.join(projectMasks, maskName);
  fs.copyFileSync(preset, override);
  await prepareTransitionMasks([runtime], projectMasks, definitions, reader);
  assert.deepEqual(sources, [preset, override]);
  builder.transitionMasks = await prepareTransitionMasks([inactive], projectMasks, definitions, reader);
  assert.deepEqual(sources, [preset, override]);
  assert.equal(builder.transitionMasks.size, 0);
  assert.equal(fs.existsSync(definitions), false);
  assert.ok(!createRuntimeFeatureManifest([inactive, { ...runtime, script: [] }]).modules.includes('transition-mask'));
  const instantHeader = builder.processRuntimeResource(inactive).headerContent.toString('utf8');
  assert.match(instantHeader, /FadeEventData .* = \{ 0 \};/);
  assert.doesNotMatch(instantHeader, /TransitionMaskData|gba_transition_/);
  console.log('Change Scene: coordinate units, runtime projection and on-demand transition masks passed.');
} finally {
  fs.rmSync(output, { recursive: true, force: true });
}
