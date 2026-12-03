import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron as electron, expect } from '@playwright/test';
import { PROJECT_FORMAT_VERSION, requiresProjectMigration } from '../dist/main/services/projectMigration.js';
import { ResourceBuilder } from '../dist/main/utils/builders/ResourceBuilder.js';
import { toRuntimeScripts } from '../dist/main/utils/types/RuntimeScript.js';
import { audioResourcePath, readAudioAssets } from '../dist/main/services/audioAssetCatalog.js';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-project-migration-'));
const projectDirectory = path.join(temporary, 'legacy');
const projectFile = path.join(projectDirectory, 'Legacy.gbaproj');
const metadata = { _resourceType: 'project', name: 'Legacy', author: '', notes: '', _version: '0.5.0', projectFormatVersion: PROJECT_FORMAT_VERSION };
const legacy = JSON.stringify({ ...metadata, projectFormatVersion: 1 });
const mainUrl = pathToFileURL(path.resolve('dist/main/main.js')).href;
const saveUrl = pathToFileURL(path.resolve('dist/main/services/saveSettingsService.js')).href;
let application;
try {
  assert.equal(requiresProjectMigration(metadata, '0.5.0'), false);
  assert.equal(requiresProjectMigration(metadata, '0.5.1'), true);
  assert.equal(requiresProjectMigration(metadata, '0.6.0'), true);
  assert.equal(requiresProjectMigration({ ...metadata, _version: '0.5.1' }, '0.5.1'), false);
  assert.equal(requiresProjectMigration({ ...metadata, _version: '0.5.1' }, '0.5.2'), false);
  assert.equal(requiresProjectMigration({ ...metadata, _version: '0.5.1' }, '0.6.0'), true);
  assert.equal(requiresProjectMigration({ ...metadata, _version: '0.6.0' }, '0.6.0'), false);
  assert.equal(requiresProjectMigration({ ...metadata, _version: '0.6.0', projectFormatVersion: 1 }, '0.6.0'), true);
  assert.equal(requiresProjectMigration({ ...metadata, projectFormatVersion: undefined }, '0.5.0'), true, 'Legacy project entrypoints retain the existing consent check');
  fs.mkdirSync(projectDirectory);
  const settingsDirectory = path.join(projectDirectory, 'project');
  fs.mkdirSync(settingsDirectory);
  for (const name of ['settings.gbasres', 'user_settings.gbasres']) {
    fs.copyFileSync(path.resolve('templateEngineGame/sample_project_example/project', name), path.join(settingsDirectory, name));
  }
  const assets = path.join(projectDirectory, 'assets', 'musics');
  fs.mkdirSync(assets, { recursive: true });
  fs.copyFileSync(path.resolve('templateEngineGame/sample_project_example/assets/musics/cyberrid.mod'), path.join(assets, 'cyberrid.mod'));
  const legacyMusicId = '8fb5fe0b-3e97-45bd-9238-db2006881f91';
  fs.writeFileSync(path.join(assets, '.cyberrid.mod.music-id'), legacyMusicId + '\n');
  fs.writeFileSync(path.join(assets, 'title.mp3'), '');
  const sounds = path.join(projectDirectory, 'assets', 'sounds');
  fs.mkdirSync(sounds);
  fs.copyFileSync(path.resolve('tools/butano/template/audio/gba_startup.wav'), path.join(sounds, 'door.wav'));
  const scriptsFile = path.join(settingsDirectory, 'scripts.gbasres');
  const scripts = JSON.stringify({ _resourceType: 'scripts', _version: '1.0', scripts: [{
    id: 'de2cb761-f252-457c-ad8b-651e60700874', name: 'Music',
    events: [
      { id: '66ceacaa-6499-43a7-8df3-ed1f6c58501f', version: 1, command: 'EVENT_PLAY_MUSIC', args: { musicId: 'cyberrid' } },
      { id: '29bb8690-bae6-41d4-9549-764aca8bc24a', version: 1, command: 'EVENT_MUSIC_PLAY_JINGLE', args: { music_id: 'title' } },
      { id: 'c070b1fb-ef19-4ecc-ac53-c20969abeda0', version: 1, command: 'EVENT_IF',
        args: { left: { kind: 'button', type: 'boolean', button: 'confirm' }, operator: '==', right: { kind: 'literal', type: 'boolean', value: true } },
        children: { then: [
          { id: 'ab4a9d74-99bf-491f-ae5c-a06850a03321', version: 1, command: 'EVENT_WHILE',
            args: { left: { kind: 'literal', type: 'boolean', value: true }, operator: '==', right: { kind: 'button', type: 'boolean', button: 'L' } } },
        ], else: [
          { id: 'ba554530-e9c0-4f0b-b13e-f39427643821', version: 1, command: 'EVENT_SWITCH',
            args: { value: { kind: 'button', type: 'boolean', button: 'cancel' } },
            children: { then: [{ id: 'b127e8ce-da53-4ee5-a541-e636a83ba9a6', version: 1, command: 'EVENT_SWITCH_CASE',
              args: { value: { kind: 'literal', type: 'boolean', value: true } } }], else: [] } },
        ] },
      },
      { id: 'c80fc6dc-cc5c-4d3d-b411-52bcf6e3f1b8', version: 1, command: 'EVENT_PLAY_SOUND', args: { soundId: 'door' } },
    ],
  }] });
  fs.writeFileSync(scriptsFile, scripts);
  fs.mkdirSync(path.join(temporary, 'user-data'));
  fs.writeFileSync(projectFile, legacy);
  const harness = path.join(temporary, 'main.cjs');
  fs.writeFileSync(harness, `const {app,dialog,protocol}=require('electron');
    process.env.ELECTRON_IS_DEV = '0';
    require('os').tmpdir = () => ${JSON.stringify(temporary)};
    process.argv.push(${JSON.stringify(projectFile)});
    app.setAppPath(${JSON.stringify(path.resolve('.'))});
    app.setPath('userData', ${JSON.stringify(path.join(temporary, 'user-data'))});
    app.requestSingleInstanceLock = () => true;
    protocol.registerSchemesAsPrivileged = () => {};
    global.prompts = [];
    global.save = async () => {
      const {requestSaveChanges,waitForSaveComplete} = await import(${JSON.stringify(saveUrl)});
      const complete = waitForSaveComplete();
      requestSaveChanges({ source: 'save', persistToOriginal: true });
      await complete;
    };
    dialog.showMessageBox = (...args) => {
      const options = args.at(-1);
      if (options.type !== 'warning' || options.buttons?.length !== 2) {
        return Promise.resolve({response: options.cancelId ?? 0});
      }
      global.prompts.push(options);
      return new Promise(resolve => { global.answer = response => { delete global.answer; resolve({response}); }; });
    };
    import(${JSON.stringify(mainUrl)}).catch(error => { global.startupError = String(error.stack ?? error); });`);
  application = await electron.launch({
    args: [harness, projectFile],
    env: { ...process.env, ELECTRON_IS_DEV: '0', TEMP: temporary, TMP: temporary },
  });
  const open = () => application.evaluate(({ ipcMain }, filename) => ipcMain.emit('load-project-window', {}, filename), projectFile);
  const waitForPrompt = async count => {
    await expect.poll(() => application.evaluate(() => global.startupError ?? (global.prompts?.length ?? 0)), { timeout: 15000 }).toBe(count);
    const options = await application.evaluate(() => global.prompts.at(-1));
    assert.equal(options.defaultId, options.cancelId);
    assert.equal(fs.readFileSync(projectFile, 'utf8'), legacy);
    assert.deepEqual(fs.readdirSync(projectDirectory).sort(), ['Legacy.gbaproj', 'assets', 'project']);
    assert.equal(fs.readFileSync(scriptsFile, 'utf8'), scripts);
    assert.equal(fs.existsSync(path.join(temporary, 'gba-studio-temp', 'projects')), false);
  };
  await application.firstWindow();
  await waitForPrompt(1);
  await application.evaluate(() => global.answer(1));
  await expect.poll(() => application.windows().map(page => page.url())).toContainEqual(expect.stringMatching(/#\/launcher/));
  assert.equal(fs.readFileSync(projectFile, 'utf8'), legacy);

  await open();
  await waitForPrompt(2);
  await application.evaluate(() => global.answer(0));
  await expect.poll(() => application.windows().map(page => page.url())).toContainEqual(expect.stringMatching(/#\/?engine/));
  const engine = application.windows().find(page => /#\/?engine/.test(page.url()));
  await expect(engine.getByTestId('left-panel')).toBeVisible();
  assert.ok(fs.existsSync(path.join(temporary, 'gba-studio-temp', 'projects')), 'The accepted project uses an isolated sandbox');
  const approved = JSON.parse(fs.readFileSync(projectFile));
  assert.ok(approved.id, 'Project identity can only be written after consent');
  assert.equal(approved._version, '0.5.0', 'Opening does not record a completed save');
  assert.equal(fs.readFileSync(scriptsFile, 'utf8'), scripts);
  const identityPath = audioResourcePath(projectDirectory, 'musics', 'cyberrid-mod');
  assert.equal(fs.existsSync(identityPath), false);
  await application.evaluate(() => global.save());
  assert.equal(JSON.parse(fs.readFileSync(projectFile)).projectFormatVersion, PROJECT_FORMAT_VERSION);
  assert.equal(JSON.parse(fs.readFileSync(projectFile))._version, '0.6.0');
  const music = JSON.parse(fs.readFileSync(identityPath, 'utf8'));
  assert.equal(music.id, legacyMusicId);
  assert.equal(music.path, 'assets/musics/cyberrid.mod');
  const sound = readAudioAssets(projectDirectory, 'sounds')[0];
  assert.match(sound.id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.equal(sound.path, 'assets/sounds/door.wav');
  const events = JSON.parse(fs.readFileSync(scriptsFile, 'utf8')).scripts[0].events;
  assert.equal(events[0].args.musicId, music.id);
  assert.equal(events[1].args.musicId, '');
  assert.equal(events[1].args.music_id, undefined);
  assert.equal(events[3].args.soundId, sound.id);
  const condition = events[2];
  assert.deepEqual(condition.args.left, { kind: 'input', type: 'boolean', inputId: 'confirm' });
  assert.deepEqual(condition.children.then[0].args.right, { kind: 'input', type: 'boolean', inputId: 'L' });
  assert.deepEqual(condition.children.else[0].args.value, { kind: 'input', type: 'boolean', inputId: 'cancel' });
  fs.mkdirSync(path.join(temporary, 'include'));
  const generated = new ResourceBuilder(temporary, path.resolve('tools/butano/template')).processResourceObject({
    _resourceType: 'scene', id: '10a30662-43e8-4024-992b-2f6ab5ed245b', name: 'Migration contract',
    script: toRuntimeScripts([condition]),
  }).headerContent.toString();
  for (const inputId of ['confirm', 'L', 'cancel']) assert.match(generated, new RegExp(`VariableType::boolean, false, nullptr, 0, false, nullptr, "${inputId}"`));
  const legacyCondition = JSON.parse(scripts).scripts[0].events[2];
  assert.throws(() => toRuntimeScripts([legacyCondition]), /Unknown numeric value type/);
  await application.evaluate(() => global.save());
  assert.equal(JSON.parse(fs.readFileSync(projectFile)).projectFormatVersion, PROJECT_FORMAT_VERSION, 'A later save preserves the marker');
  await open();
  await expect.poll(() => application.windows().some(page => page !== engine && /#\/?engine/.test(page.url()))).toBe(true);
  assert.equal(await application.evaluate(() => global.prompts.length), 2);
  console.log('Project migration consent passed: startup cancellation, unchanged source before acceptance, save and prompt-free reopening.');
} finally {
  if (application && application.process().exitCode === null) {
    const stopped = new Promise(resolve => application.process().once('exit', resolve));
    await application.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await stopped;
  }
  fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 5 });
}
