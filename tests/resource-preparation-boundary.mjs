import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const { ResourceBuilder } = await import(pathToFileURL(path.join(root, 'dist/main/utils/builders/ResourceBuilder.js')));
const { AssetBuilder } = await import(pathToFileURL(path.join(root, 'dist/main/utils/builders/AssetBuilder.js')));
const { toRuntimeResource } = await import(pathToFileURL(path.join(root, 'dist/main/utils/types/RuntimeResources.js')));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-studio-preparation-boundary-'));
try {
  const project = path.join(temp, 'project');
  const output = path.join(temp, 'output');
  fs.mkdirSync(project);
  fs.mkdirSync(path.join(output, 'include'), { recursive: true });
  fs.mkdirSync(path.join(output, 'src'));
  const settings = { _resourceType: 'settings', id: 'settings', name: 'Original Display Name', inputMap: {} };
  const original = JSON.stringify(settings, null, 2);
  fs.writeFileSync(path.join(project, 'z.gbasres'), original);
  fs.writeFileSync(path.join(project, 'a.gbasres'), JSON.stringify({ _resourceType: 'scene', id: 'scene', name: 'Scene', sceneType: 'LOGO', backgrounds: [] }));
  const builder = new ResourceBuilder(output, path.join(root, 'tools/butano/template'));
  const files = await builder.processResourceFiles(project);
  assert.deepEqual(files.map(file => file.jsonContent.id), ['scene', 'settings']);
  assert.deepEqual(fs.readdirSync(path.join(output, 'include')), [], 'Preparation must not write game headers');
  assert.ok(files.every(file => file.headerContent.length === 0));
  await assert.rejects(builder.writeResourceHeader(files), /preparation data requires processRuntimeResource/);
  await assert.rejects(builder.generateResourceRegistryClass(files, { projectName: 'invalid-preparation' }), /preparation data requires processRuntimeResource/);
  assert.ok(files[1].jsonContent.inputMap.move_up, 'Legacy defaults are resolved in the independent build copy');
  files[1].jsonContent.name = 'prepared_name';
  files[1].jsonContent.startSceneId = 'scene';
  const emitted = files.map(file => builder.processRuntimeResource(toRuntimeResource(file.jsonContent)));
  assert.match(emitted[1].headerContent.toString(), /STARTSCENEID\[\] = "scene"/);
  assert.doesNotMatch(emitted[1].headerContent.toString(), /prepared_name/);
  assert.equal(fs.readFileSync(path.join(project, 'z.gbasres'), 'utf8'), original);
  fs.writeFileSync(path.join(project, 'bad.gbasres'), '{ invalid');
  await assert.rejects(builder.processResourceFiles(project), /bad.gbasres.*Invalid resource JSON/);

  const defaults = path.join(temp, 'defaults');
  fs.mkdirSync(defaults);
  for (const name of ['cursor.png', 'frame.png']) fs.copyFileSync(path.join(root, 'src/renderer/frontend/src/img', name), path.join(defaults, name));
  const savedAssets = path.join(temp, 'saved-assets');
  const assets = new AssetBuilder(root, output);
  await assets.prepareUiDefaults([defaults]);
  assert.equal(fs.existsSync(savedAssets), false, 'Build must not create saved asset directories');
  const defaultCursor = fs.readFileSync(path.join(output, 'graphics/common_cursor.bmp'));
  const defaultFrame = fs.readFileSync(path.join(output, 'graphics/common_frame.bmp'));
  assert.equal(defaultCursor.readInt32LE(18), 8);
  assert.equal(defaultCursor.readInt32LE(22), 8);
  assert.equal(defaultFrame.readInt32LE(18), 32);
  assert.equal(defaultFrame.readInt32LE(22), 32);
  await assets.materializeDialogueFrame();
  const frameSource = await assets.readGraphicRgba(path.join(defaults, 'frame.png'), true);
  const sourcePalette = (await import(pathToFileURL(path.join(root, 'dist/main/utils/builders/spriteCanvasPixels.js')))).indexedPalette(fs.readFileSync(path.join(defaults, 'frame.png')));
  const assertFramePixels = async () => {
  for (const [name, left, width, height] of [['dialogue_frame_sprite', 8, 240, 64], ['menu_frame_side_1_sprite', 0, 60, 160], ['menu_frame_side_2_sprite', 0, 120, 160]]) {
    const file = path.join(output, 'graphics', `${name}.bmp`);
    const bmp = fs.readFileSync(file);
    assert.equal(bmp.readUInt32LE(54) & 0xffffff, sourcePalette[0], 'Palette index zero must retain the original color, without a magenta substitution');
    const generated = await assets.readGraphicRgba(file, true);
    const slice = (position, size) => position < 8 ? position : position >= size - 8 ? 16 + position - (size - 8) : 8 + (position - 8) % 8;
    for (let y = 0; y < generated.height; y++) for (let x = 0; x < generated.width; x++) {
      const actual = generated.rgba.subarray((y * generated.width + x) * 4, (y * generated.width + x) * 4 + 4);
      if (x < left || x >= left + width || y >= height) {
        assert.equal(actual[3], 0, 'Frame sheet padding must be transparent');
        continue;
      }
      const offset = (slice(y, height) * frameSource.width + slice(x - left, width)) * 4;
      const expected = frameSource.rgba.subarray(offset, offset + 4);
      assert.equal(actual[3], expected[3], `Only source index zero may become transparent: ${name} at ${x},${y}, rgba=${actual}, expected=${expected}`);
      if (expected[3]) for (let channel = 0; channel < 3; channel++) assert.equal(Math.round(actual[channel] * 31 / 255), Math.round(expected[channel] * 31 / 255), 'Frame composition must retain visible source colors');
    }
  }
  };
  await assertFramePixels();
  const customAssets = path.join(temp, 'custom-assets');
  fs.mkdirSync(path.join(customAssets, 'ui'), { recursive: true });
  fs.copyFileSync(path.join(defaults, 'frame.png'), path.join(customAssets, 'ui/custom_frame.png'));
  await assets.copyAssets(customAssets, [], { preserveStructure: false });
  await assets.materializeDialogueFrame('custom_frame.png');
  await assertFramePixels();
  assert.deepEqual(fs.readFileSync(path.join(customAssets, 'ui/custom_frame.png')), fs.readFileSync(path.join(defaults, 'frame.png')), 'Preparing a custom frame must not modify the project asset');
  for (const name of ['cursor', 'frame']) {
    assert.deepEqual(fs.readFileSync(path.join(defaults, `${name}.png`)), fs.readFileSync(path.join(root, 'src/renderer/frontend/src/img', `${name}.png`)), 'Common defaults preserve the original engine artwork');
    const source = await assets.readGraphicRgba(path.join(defaults, `${name}.png`), true);
    const generated = await assets.readGraphicRgba(path.join(output, 'graphics', `common_${name}.bmp`), true);
    for (let y = 0; y < generated.height; y++) for (let x = 0; x < generated.width; x++) {
      const sx = name === 'frame' ? (x < 8 ? x : x >= 24 ? x - 8 : 8 + x % 8) : x;
      const sy = name === 'frame' ? (y < 8 ? y : y >= 24 ? y - 8 : 8 + y % 8) : y;
      const expected = source.rgba.subarray((sy * source.width + sx) * 4, (sy * source.width + sx) * 4 + 4);
      const actual = generated.rgba.subarray((y * generated.width + x) * 4, (y * generated.width + x) * 4 + 4);
      assert.equal(actual[3], expected[3], 'Default transparency must match the engine');
      if (expected[3]) for (let channel = 0; channel < 3; channel++) assert.equal(Math.round(actual[channel] * 31 / 255), Math.round(expected[channel] * 31 / 255), 'Default artwork must preserve its colors in the native GBA color space');
    }
  }
  assert.equal(toRuntimeResource({ _resourceType: 'settings', uiCursorImage: null }).uiCursorImage, 'common_cursor.png');
  assert.equal(toRuntimeResource({ _resourceType: 'settings', uiCursorImage: 'cursor.png' }).uiCursorImage, 'cursor.png', 'An explicitly selected project asset remains selected');
  fs.mkdirSync(path.join(savedAssets, 'ui'), { recursive: true });
  fs.writeFileSync(path.join(savedAssets, 'ui', 'frame.png'), 'custom');
  await assets.prepareUiDefaults([defaults]);
  assert.deepEqual(fs.readFileSync(path.join(output, 'graphics/common_frame.bmp')), defaultFrame, 'Project assets must not shadow the common defaults');
  assert.equal(fs.readFileSync(path.join(savedAssets, 'ui', 'frame.png'), 'utf8'), 'custom');
  await assert.rejects(assets.prepareUiDefaults([]), /Default UI asset not found/);
  await assets.prepareUiDefaults([], { uiCursorImage: 'cursor.png', uiFrameImage: 'frame.png' });
  for (const name of ['common_cursor', 'common_frame']) for (const ext of ['bmp', 'json']) {
    assert.equal(fs.existsSync(path.join(output, 'graphics', `${name}.${ext}`)), false, 'Unselected defaults must be retired from reused builds');
    assert.equal(assets.hasPreparedGraphic(name), false);
  }
  await assets.prepareUiDefaults([defaults], { uiCursorImage: null, uiFrameImage: 'frame.png' });
  assert.ok(fs.existsSync(path.join(output, 'graphics/common_cursor.bmp')), 'Empty cursor selection retains fallback');
  assert.equal(fs.existsSync(path.join(output, 'graphics/common_frame.bmp')), false);
  await assets.prepareUiDefaults([defaults], { uiCursorImage: 'cursor.png', uiFrameImage: 'common_frame.png' });
  assert.equal(fs.existsSync(path.join(output, 'graphics/common_cursor.bmp')), false);
  assert.ok(fs.existsSync(path.join(output, 'graphics/common_frame.bmp')), 'Explicit common selection is included');
  console.log('Preparation boundary passed: no preliminary headers, stable order, legacy build copies, invalid JSON errors and UI defaults outside saved assets.');
} finally {
  const resolved = path.resolve(temp);
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep));
  assert.ok(path.basename(resolved).startsWith('gba-studio-preparation-boundary-'));
  fs.rmSync(resolved, { recursive: true, force: true });
}
