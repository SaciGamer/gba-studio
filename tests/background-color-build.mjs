import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ResourceBuilder } from '../dist/main/utils/builders/ResourceBuilder.js';
import { toRuntimeResource } from '../dist/main/utils/types/RuntimeResources.js';
import { toRuntimeScripts } from '../dist/main/utils/types/RuntimeScript.js';
import { createRuntimeFeatureManifest } from '../dist/main/utils/builders/RuntimeFeatureManifest.js';
import { backgroundColorRgb555, previewBackgroundColor, settingsBackgroundColorRgb555 } from '../dist/shared/backgroundColor.js';
import { EVENT_DEFAULTS } from '../dist/shared/events/eventCatalog.js';

const ids = { scene: '3ed80903-8cd7-4fcc-822f-699a72e7c79c', event: 'ea91c809-b001-4f59-afab-078086eaa4a2', settings: '5426e5ce-3b71-4590-8555-34ac8e205efa', branch: 'd0525958-d366-4fc2-b26b-b2f3c900ed4b' };
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-background-color-'));
try {
  fs.mkdirSync(path.join(directory, 'include'));fs.mkdirSync(path.join(directory, 'src'));
  const builder = new ResourceBuilder(directory, path.resolve('tools/butano/template'));
  const command = args => ({ id: ids.event, command: 'EVENT_SET_BACKGROUND_COLOR', version: 1, args });
  const scene = script => ({ _resourceType: 'scene', id: ids.scene, name: 'Backdrop', width: 240, height: 160, backgrounds: [], script });
  const emit = args => builder.processResourceObject(scene([command(args)])).headerContent.toString();
  assert.equal(backgroundColorRgb555('black'), 0);assert.equal(backgroundColorRgb555('white'), 32767);
  assert.equal(backgroundColorRgb555('custom', '#336699'), 19846);
  assert.equal(previewBackgroundColor({ backgroundColorMode: 'custom', backgroundColor: '#336699' }), '#31639c');
  assert.equal(previewBackgroundColor({ fadeDirection: 1 }), '#ffffff');
  assert.deepEqual(EVENT_DEFAULTS.EVENT_SET_BACKGROUND_COLOR, { mode: 'black', color: '#000000' });
  assert.match(emit({}), /BackgroundColorEventData[^\n]*= \{ 0 \}/);
  assert.match(emit({ mode: 'white' }), /BackgroundColorEventData[^\n]*= \{ 32767 \}/);
  const header = emit({ mode: 'custom', color: '#336699' });
  assert.match(header, /BackgroundColorEventData[^\n]*= \{ 19846 \}/);
  assert.match(header, /"EVENT_SET_BACKGROUND_COLOR", &/);
  for (const args of [{ mode: 'red' }, { mode: 'custom' }, { mode: 'custom', color: 'red' }, { mode: 'custom', color: '#fff' }, { mode: 'custom', color: null }, { mode: 'custom', color: 123 }]) {
    assert.throws(() => emit(args));assert.throws(() => toRuntimeScripts([command(args)]));
  }
  assert.throws(() => toRuntimeScripts([{ ...command({}), version: 2 }]), /version|schema/i);
  for (const packed of [-1, 32768, 1.5, 'red']) assert.throws(() => settingsBackgroundColorRgb555({ backgroundColorRgb555: packed }));
  const original = { _resourceType: 'settings', id: ids.settings, startSceneId: ids.scene, fadeDirection: 1, backgroundColorMode: 'custom', backgroundColor: '#336699' };
  const snapshot = structuredClone(original);
  const settings = toRuntimeResource(original);
  assert.equal(settings.backgroundColorRgb555, 19846);assert.equal(settings.backgroundColorMode, undefined);
  assert.equal(toRuntimeResource(settings).backgroundColorRgb555, 19846);
  assert.equal(toRuntimeResource({ ...original, backgroundColorMode: undefined, backgroundColor: undefined }).backgroundColorRgb555, 32767);
  assert.deepEqual(original, snapshot);
  const files = [builder.processRuntimeResource(settings), builder.processRuntimeResource(toRuntimeResource(scene([command({ mode: 'black' })])))];
  await builder.writeResourceHeader(files);await builder.generateResourceRegistryClass(files, { projectName: 'backdrop_test' });
  assert.match(fs.readFileSync(path.join(directory, 'src/resource_registry.cpp'), 'utf8'), /, 19846 \}/);
  const manifest = createRuntimeFeatureManifest(files.map(file => file.runtimeResource));
  assert.ok(manifest.eventCodes.includes('EVENT_SET_BACKGROUND_COLOR'));assert.ok(manifest.modules.includes('graphics'));
  const cpp = path.join(directory, 'main.cpp');fs.writeFileSync(cpp, header + '\nint main(){return 0;}');
  const compiled = spawnSync(process.env.CXX || 'g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-I', 'tests/native/support', '-I', 'tests/native/scheduler', '-I', 'tools/butano/template/include', cpp, '-o', path.join(directory, 'payload.exe')], { encoding: 'utf8', windowsHide: true });
  assert.equal(compiled.status, 0, compiled.stdout + compiled.stderr);
  console.log('Background colors passed: defaults, RGB555 preview, malformed payloads, schema 1, typed ABI, settings projection and runtime module selection.');
} finally { fs.rmSync(directory, { recursive: true, force: true }); }
