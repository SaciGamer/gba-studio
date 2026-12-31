import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import decompress from 'decompress';
import express from 'express';
import { chromium } from '@playwright/test';
import { exportWebPackage } from '../dist/main/services/WebExportService.js';
import { runWebExport } from '../dist/main/services/WebExportController.js';
import { ImageProject } from '../dist/main/services/pixelImage/project.js';
import { readCover } from '../dist/main/services/pixelImage/cover.js';
import { decodeRaster } from '../dist/main/services/pixelImage/raster.js';
import { createDocument, paintLayer } from '../dist/shared/pixelImage/model.js';
import { plane, readPixel, withAlpha } from '../dist/shared/pixelImage/surface.js';
import { cartridgeCrop } from '../dist/shared/pixelImage/viewport.js';

const root = process.cwd();
const stage = await fs.mkdtemp(path.join(os.tmpdir(), 'gba-web-test-'));
let server, browser;
try {
  const rom = process.argv[2] || path.join(stage, 'fixture.gba');
  if (!process.argv[2]) await fs.writeFile(rom, Buffer.alloc(192));
  const destination = path.join(stage, 'game.zip');
  // Match electron-builder's extraResources layout, rather than relying on the source tree at export time.
  const packagedData = path.join(stage, 'resources/bin/tools/emulatorjs/data');
  await fs.cp(path.join(root, 'src/renderer/frontend/public/emulatorjs/data'), packagedData, { recursive: true });
  const introDirectory = path.join(stage, 'resources/bin/web-intro');
  await fs.cp(path.join(root, 'src/renderer/frontend/public/web-intro'), introDirectory, { recursive: true });
  const projectId = '2a6dc723-483d-4ba5-9492-fc6eecb63d94';
  const otherProjectId = 'ca4ee75c-3260-442e-b709-ce3b075c9433';
  const configuredSettings = { demoShowMenu: true, demoShowCPU: true, demoShowFPS: true, demoShowLicense: false, demoFilter: 'crt-aperture.glslp', demoAudioVolume: 0.7, controls: { 0: { 2: { value: 'shift', keyboardValues: ['shift', 'backspace'] }, 27: { value: 'f1' }, 28: { value: 'f2' }, 29: { value: 'f3' }, 7: { value: 'k', value2: 'DPAD_RIGHT', keyboardValues: ['k', 'd'] } }, 1: {}, 2: {}, 3: {} }, demoJoystick: { id: 'test-gamepad', index: 1 } };
  const appearance = { colorPrimary: '#6a5acd', colorBgContainer: '#202124', colorText: '#eeeeee' };
  const options = { rom, destination, dataDirectory: packagedData, introDirectory, title: '<Game & "á">', projectId, language: 'pt_BR', emulatorSettings: configuredSettings, appearance };
  await exportWebPackage(options);
  const files = await decompress(destination, path.join(stage, 'extracted'));
  const names = files.map(file => file.path);
  const romBytes = await fs.readFile(rom);
  const romAsset = `rom-${createHash('sha256').update(romBytes).digest('hex')}/game.gba`;
  function getPlayerScript(packageFiles) {
    const html = packageFiles.find(file => file.path === 'index.html').data.toString();
    const asset = html.match(/<script src="\.\/(web-player-[a-f0-9]{64}\.js)"/)?.[1];
    assert(asset, 'HTML must reference a versioned player script');
    return packageFiles.find(file => file.path === asset).data.toString();
  }
  const playerScript = getPlayerScript(files);
  for (const name of ['index.html', romAsset, 'web-player.css', 'README.txt', 'licenses/EmulatorJS-license.js', 'emulatorjs/data/cores/mgba-legacy-wasm.data']) assert(names.includes(name), name);
  assert.deepEqual(files.find(file => file.path === romAsset).data, romBytes);
  assert(playerScript.includes(`EJS_gameUrl:"./${romAsset}"`));
  assert(names.length < 1000);
  assert(!names.includes('intro/frame.png'));
  for (const name of ['front.png', 'shell.png', 'back.png', 'side.png', 'console.png']) assert(names.includes('intro/' + name));
  assert(names.every(name => name.length <= 240 && !name.startsWith('/') && !name.split('/').includes('..') && !name.endsWith('.elf') && !name.includes('-thread-')));
  assert((await fs.readFile(path.join(stage, 'extracted/index.html'), 'utf8')).includes('&lt;Game &amp; &quot;á&quot;&gt;'));
  const original = await fs.readFile(destination);
  assert((await fs.readFile(path.join(stage, 'extracted/README.txt'), 'utf8')).includes('https://github.com/SaciGamer/gba-studio'));
  assert(names.includes('licenses/GBA-Studio-GPL-3.0.txt'));
  assert.equal(await fs.readFile(path.join(stage, 'extracted/licenses/GBA-Studio-GPL-3.0.txt'), 'utf8'), await fs.readFile('LICENSE', 'utf8'));
  const exportedEmulator = await fs.readFile(path.join(stage, 'extracted/emulatorjs/data/src/emulator.js'), 'utf8');
  assert(exportedEmulator.includes('addButton("GBA Studio"'));
  assert.doesNotMatch(exportedEmulator, /screen\.orientation\.lock\(/, 'Fullscreen must respect device orientation');
  await assert.rejects(exportWebPackage({ ...options, rom: path.join(stage, 'missing.gba') }));
  assert.deepEqual(await fs.readFile(destination), original, 'Failed export must preserve existing ZIP');
  await assert.rejects(exportWebPackage({ ...options, dataDirectory: path.join(stage, 'missing-resources') }));
  assert.deepEqual(await fs.readFile(destination), original);
  await assert.rejects(exportWebPackage({ ...options, destination: stage }));
  assert((await fs.stat(stage)).isDirectory(), 'Invalid destination must preserve existing directories');
  await exportWebPackage(options); // Replacement of an existing file works on Windows too.
  const repeatedFiles = await decompress(destination);
  assert.deepEqual(repeatedFiles.map(file => file.path), names, 'Identical inputs keep the same asset URLs');
  const updatedRom = path.join(stage, 'updated.gba');
  const updatedBytes = Buffer.concat([romBytes, Buffer.from([1])]);
  await fs.writeFile(updatedRom, updatedBytes);
  // ZIP timestamps have two-second resolution. Model distinct publications.
  await new Promise(resolve => setTimeout(resolve, 2000));
  await exportWebPackage({ ...options, rom: updatedRom });
  const updatedFiles = await decompress(destination);
  const updatedAsset = `rom-${createHash('sha256').update(updatedBytes).digest('hex')}/game.gba`;
  assert.deepEqual(updatedFiles.find(file => file.path === updatedAsset).data, updatedBytes);
  assert(!updatedFiles.some(file => file.path === romAsset));
  assert.equal(getPlayerScript(updatedFiles), playerScript.replace(romAsset, updatedAsset));
  const projectRoot = path.join(stage, 'project'), buildDirectory = path.join(stage, 'build');
  await fs.mkdir(projectRoot); await fs.mkdir(buildDirectory);
  await fs.writeFile(path.join(projectRoot, 'game.gbaproj'), JSON.stringify({ id: projectId, _resourceType: 'project' }));
  const marker = path.join(buildDirectory, '.project.json');
  const writeMarker = value => fs.writeFile(marker, JSON.stringify(value));
  let state = { busy: false, projectRoot, originalRoot: projectRoot, buildDirectory, projectFile: 'game.gbaproj', defaultDirectory: stage, dataDirectory: packagedData, language: 'pt_BR', emulatorSettings: configuredSettings, appearance };
  let chooseDirectory = async () => ({ canceled: true, filePaths: [] });
  const run = () => runWebExport({ context: () => state, translate: (key, params) => key + (params?.error ? ': ' + params.error : ''), chooseDirectory: (...args) => chooseDirectory(...args) });
  assert((await run()).message.includes('dialogs.buildRequired'));
  await fs.writeFile(marker, 'invalid JSON');
  assert((await run()).message.includes('dialogs.invalidBuild'));
  await writeMarker({ projectId: otherProjectId });
  assert((await run()).message.includes('dialogs.buildOtherProject'));
  await writeMarker({ projectId });
  assert.equal((await run()).cancelled, true);
  state.busy = true;
  assert((await run()).message.includes('dialogs.waitForBuild')); state.busy = false;
  chooseDirectory = async () => { state = { ...state, originalRoot: 'another-project' }; return { canceled: false, filePaths: [projectRoot] }; };
  assert((await run()).message.includes('dialogs.buildOtherProject'));
  state.originalRoot = projectRoot;
  chooseDirectory = async defaultPath => { assert.equal(defaultPath, stage); return { canceled: false, filePaths: [projectRoot] }; };
  assert((await run()).message.includes('dialogs.noExecutable'));
  await fs.copyFile(rom, path.join(buildDirectory, 'game.gba'));
  await fs.copyFile(rom, path.join(buildDirectory, 'ambiguous.gba'));
  assert((await run()).message.includes('dialogs.invalidBuild'));
  await fs.rm(path.join(buildDirectory, 'ambiguous.gba'));
  const controllerResult = await run();
  assert.equal(controllerResult.success, true);
  assert.equal(controllerResult.filePath, path.join(projectRoot, 'build/game-web.zip'));
  const existingROM = path.join(projectRoot, 'build/game.gba');
  const existingButano = path.join(projectRoot, 'build/game-build.zip');
  await fs.writeFile(existingROM, 'existing executable');
  await fs.writeFile(existingButano, 'existing Butano export');
  assert.equal((await run()).success, true);
  assert.equal(await fs.readFile(existingROM, 'utf8'), 'existing executable');
  assert.equal(await fs.readFile(existingButano, 'utf8'), 'existing Butano export');
  assert((await decompress(controllerResult.filePath)).some(file => file.path === romAsset));
  await fs.writeFile(path.join(projectRoot, 'game.gbaproj'), JSON.stringify({ id: projectId, _resourceType: 'project', webCartridgeIntro: false }));
  assert.equal((await run()).success, true);
  const direct = await decompress(controllerResult.filePath, path.join(stage, 'direct'));
  assert(!direct.some(file => file.path.startsWith('intro/')));
  // Exercise the opening independently of ROM execution, including delayed loader and keyboard activation.
  const preview = express();
  preview.use('/game', express.static(path.join(stage, 'extracted')));
  preview.use('/direct', express.static(path.join(stage, 'direct')));
  server = await new Promise(resolve => { const listener = preview.listen(0, '127.0.0.1', () => resolve(listener)); });
  browser = await chromium.launch({ headless: true });
  const opening = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const openingErrors = [];
  opening.on('pageerror', error => openingErrors.push(String(error)));
  let loads = 0;
  await opening.route('**/emulatorjs/data/loader.js', route => { loads++; return route.fulfill({ contentType: 'application/javascript', body: 'window.introLoaderLoaded = true;' }); });
  const previewURL = `http://127.0.0.1:${server.address().port}/game/`;
  {
    await opening.goto(previewURL);
    assert.equal(await opening.locator('#show-frame, #frame').count(), 0);
    assert.deepEqual(await opening.evaluate(() => [document.documentElement, document.body, document.getElementById('intro')].map(element => getComputedStyle(element).backgroundColor)), Array(3).fill('rgba(0, 0, 0, 0)'));
    assert.equal(await opening.locator('#play img').first().getAttribute('src'), './intro/front.png');
    const originalGame = await opening.locator('#game').boundingBox();
    await opening.locator('#play').hover();
    await opening.waitForTimeout(220);
    const hoverOffset = () => opening.locator('#cartridge').evaluate(element => new DOMMatrixReadOnly(getComputedStyle(element).transform).m42);
    assert.equal(await hoverOffset(), -16);
    await opening.waitForTimeout(1600);
    assert.equal(await hoverOffset(), -16, 'Hover holds above the idle float limit');
    await opening.mouse.move(0, 0);
    await opening.waitForTimeout(230);
    assert((await hoverOffset()) > -8, 'Leaving resumes the idle motion');
    const shineTiming = await opening.locator('#cartridge').evaluate(element => {
      const shine = document.getAnimations().find(animation => animation.animationName === 'cartridge-shine');
      const duration = shine.effect.getComputedTiming().duration;
      const endsAt = shine.effect.getKeyframes().at(-2).offset * duration;
      shine.pause(); shine.currentTime = endsAt + 500;
      return { duration, endsAt, opacity: getComputedStyle(element, '::after').opacity };
    });
    assert.ok(Math.abs(shineTiming.endsAt - 730.31) < 0.01, 'Shine keeps its previous passage time');
    assert.ok(Math.abs(shineTiming.duration - shineTiming.endsAt - 1000) < 0.01, 'Shine rests for one second');
    assert.equal(shineTiming.opacity, '0', 'No residual shine during the resting part of the loop');
    await opening.locator('#play').focus();
    await opening.keyboard.press('Enter');
    await opening.waitForFunction(() => document.querySelector('#play')?.disabled);
    assert.equal(await opening.evaluate(() => !!window.introLoaderLoaded), false, 'Loader waits for opening');
    await opening.waitForFunction(() => document.getElementById('intro-console')?.getAnimations().some(animation => parseFloat(animation.effect.getKeyframes().at(-1).width) > 140), undefined, { timeout: 5000 });
    assert.equal(await opening.locator('#intro').evaluate(element => getComputedStyle(element).overflow), 'hidden', 'The zoom is clipped to the player');
    await opening.waitForFunction(() => window.introLoaderLoaded === true);
    assert.equal(await opening.locator('#intro').count(), 0);
    assert.deepEqual(await opening.locator('#game').boundingBox(), originalGame, 'The opening keeps the game size');
    await opening.screenshot({ path: path.join(stage, 'intro-bare.png') });
  }
  await opening.goto(previewURL.replace('/game/', '/direct/'));
  await opening.waitForFunction(() => window.introLoaderLoaded === true);
  assert.equal(await opening.locator('#play, #intro, #frame').count(), 0);
  assert.equal(loads, 2, 'Exactly one loader per startup mode');
  assert.deepEqual(openingErrors, []);
  assert.equal(await opening.locator('#player.web-touch').count(), 0, 'Mouse-only browsers retain desktop mode');
  await opening.locator('#game').dispatchEvent('pointerdown', { pointerType: 'touch' });
  assert.equal(await opening.locator('#player.web-touch').count(), 1, 'The first touch recovers omitted browser capability signals');
  await browser.close(); browser = undefined;
  await new Promise(resolve => server.close(resolve)); server = undefined;
  await fs.mkdir(path.join(projectRoot, 'assets/cartridge'), { recursive: true });
  const customCover = await fs.readFile(path.join(introDirectory, 'console.png'));
  await fs.writeFile(path.join(projectRoot, 'assets/cartridge/custom.png'), customCover);
  await fs.writeFile(path.join(projectRoot, 'game.gbaproj'), JSON.stringify({ id: projectId, _resourceType: 'project', cartridgeImage: 'custom.png' }));
  assert.equal((await run()).success, true);
  const customized = await decompress(controllerResult.filePath);
  assert.deepEqual(customized.find(file => file.path === 'intro/cover.png').data, customCover);
  assert(customized.find(file => file.path === 'index.html').data.toString().includes('class="cover"'));

  // The launcher and the web exporter must also resolve a closed project by UUID.
  const cover = new ImageProject({ root: projectRoot, sandbox: projectRoot, state: path.join(stage, 'profile') });
  const coverId = randomUUID();
  const coverName = 'Cover #1.bmp';
  const recipe = { name: coverName, folder: 'cartridge', width: 340, height: 200, mode: 'rgba', outputProfile: 'cover',
    grid: { width: 8, height: 8, x: 0, y: 0 } };
  const base = createDocument(recipe, 'Base', coverId);
  assert.deepEqual(cartridgeCrop(base), { x: 0, y: 13, width: 340, height: 174 });
  assert.deepEqual(cartridgeCrop({ width: 240, height: 87 }), { x: 35, y: 0, width: 170, height: 87 });
  const saveCover = (image, expected = null) => {
    const batch = { session: cover.session, _resourceType: 'image-edits', changes: [{ id: coverId, expected, image }] };
    cover.persist(cover.prepare(batch, cover.physical(), 'save').plan, 'game.gbaproj', () => {});
  };
  const drawCover = (rgb, expected) => {
    const label = { ...paintLayer('Label', plane(340, 174, 4, withAlpha(rgb, 128))), y: 13 };
    const hidden = { ...paintLayer('Hidden', plane(340, 200, 4, withAlpha(0xff0000))), visible: false };
    saveCover({ folder: 'cartridge', filename: coverName, storage: 'gbaimage', revision: randomUUID(),
      document: { ...base, layers: [...base.layers, label, hidden] } }, expected);
  };
  const checkCover = async rgb => {
    const fromLauncher = readCover([projectRoot], coverId);
    assert.equal(fromLauncher.extension, '.png');
    assert.deepEqual(readCover([projectRoot], coverName).bytes, fromLauncher.bytes);
    const { pixels } = decodeRaster(fromLauncher.bytes).raster;
    assert.equal(readPixel(pixels, 0, 12), 0);
    assert.equal(readPixel(pixels, 0, 13), withAlpha(rgb, 128));
    assert.equal(readPixel(pixels, 339, 186), withAlpha(rgb, 128));
    assert.equal(readPixel(pixels, 339, 187), 0);
    assert.equal((await run()).success, true);
    const entries = await decompress(controllerResult.filePath);
    assert.deepEqual(entries.find(file => file.path === 'intro/cover.png').data, fromLauncher.bytes);
    assert(!entries.some(file => /\.gbaimage$/i.test(file.path)));
    return fromLauncher.bytes;
  };
  await fs.writeFile(path.join(projectRoot, 'game.gbaproj'), JSON.stringify({ id: projectId, _resourceType: 'project', cartridgeImage: coverId }));
  drawCover(0x12abef);
  await fs.access(path.join(projectRoot, 'project/image-sources', coverId + '.gbaimage'));
  await assert.rejects(fs.access(path.join(projectRoot, 'assets/cartridge', coverName)));
  const initialCover = await checkCover(0x12abef);
  drawCover(0x931cab, cover.open({ id: coverId }).fingerprint);
  const editedCover = await checkCover(0x931cab);
  assert.notDeepEqual(initialCover, editedCover, 'Updating the same resource must refresh its cover');
  const latest = cover.open({ id: coverId });
  saveCover({ ...latest.image, storage: 'bmp', convert: true, revision: randomUUID() }, latest.fingerprint);
  cover.close();
  await assert.rejects(fs.access(path.join(projectRoot, 'project/image-sources', coverId + '.gbaimage')));
  assert.deepEqual(await checkCover(0x931cab), editedCover);
  assert.equal(readCover([projectRoot], '../custom.png'), undefined);

  if (process.argv[2]) {
    await exportWebPackage({ ...options, destination: path.join(stage, 'other.zip'), projectId: otherProjectId, cartridgeIntro: false, emulatorSettings: { ...configuredSettings, demoShowMenu: false, demoShowLicense: true } });
    await decompress(path.join(stage, 'other.zip'), path.join(stage, 'other'));
    const app = express();
    app.use('/nested/game', express.static(path.join(stage, 'extracted')));
    app.use('/nested/other', express.static(path.join(stage, 'other')));
    app.get('/', (_, response) => response.send('<iframe src="/nested/game/" width="720" height="480" allow="autoplay; fullscreen; gamepad"></iframe>'));
    server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    const origin = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    const failures = [], external = [], errors = [];
    page.on('response', response => { if (response.status() >= 400) failures.push(response.url()); });
    page.on('request', request => { if (/^https?:/.test(request.url()) && !request.url().startsWith(origin)) external.push(request.url()); });
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(origin);
    const frame = page.frames().find(frame => frame.url().includes('/nested/game/'));
    // A full-size GBA ROM can exceed Chromium's response body cache.
    // Check the exact bytes loaded by the core, including after a re-publish.
    const loadedRom = () => frame.evaluate(async () => {
      const emulator = window.EJS_emulator;
      const bytes = emulator.gameManager.FS.readFile('/' + emulator.fileName);
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      return Array.from(digest, n => n.toString(16).padStart(2, '0')).join('');
    });
    await frame.locator('#play').click();
    await frame.waitForFunction(() => window.EJS_emulator?.started === true, undefined, { timeout: 60000 });
    assert.equal(await loadedRom(), createHash('sha256').update(romBytes).digest('hex'));
    const inherited = await frame.evaluate(() => ({ controls: window.EJS_defaultControls, joystick: window.EJS_gbaStudioGamepad, color: window.EJS_emulator.config.color, background: window.EJS_backgroundColor, shader: window.EJS_emulator.preGetSetting('shader'), menu: window.EJS_emulator.config.showBottomMenu, rightClick: window.EJS_emulator.config.buttonOpts.rightClick.visible, gamepadButton: window.EJS_emulator.config.buttonOpts.gamepad.visible, settingsButton: window.EJS_emulator.config.buttonOpts.settings.visible, fullscreen: window.EJS_emulator.config.buttonOpts.fullscreen.visible }));
    assert.deepEqual(inherited.controls[0][7].keyboardValues, ['k', 'd']);
    assert.deepEqual(inherited.joystick, configuredSettings.demoJoystick);
    assert.equal(inherited.color, '#6a5acd'); assert.equal(inherited.background, 'transparent');
    assert.equal(inherited.shader, configuredSettings.demoFilter);
    assert.equal(inherited.menu, true); assert.equal(inherited.rightClick, false);
    assert.equal(inherited.gamepadButton, false); assert.equal(inherited.settingsButton, false); assert.equal(inherited.fullscreen, true);
    await frame.locator('canvas').click({ button: 'right' });
    assert.equal(await frame.locator('.ejs_context_menu').isVisible(), false, 'Right click cannot reveal the emulator menu');
    assert.equal(await frame.locator('#resource-monitor, #web-performance').count(), 0, 'Web export must not create editor diagnostics even when CPU/FPS are enabled');
    assert.equal(await frame.evaluate(() => window.EJS_emulator.gbaStudioMonitorEnabled), false);
    assert.equal(await frame.getByRole('button', { name: /Monitor de recursos|Resource monitor/i }).count(), 0);
    const size = await frame.locator('#player').boundingBox();
    assert.equal(size.width, 720); assert.equal(size.height, 480);
    assert.equal(await frame.evaluate(() => window.crossOriginIsolated), false);
    assert.equal(await frame.evaluate(() => window.EJS_emulator.config.threads), false);
    const runtime = await frame.evaluate(() => ({ canvas: [document.querySelector('canvas').width, document.querySelector('canvas').height], savePath: window.EJS_emulator.gameManager.getSaveFilePath(), audio: window.EJS_emulator.Module.AL?.currentCtx?.audioCtx?.state, frame: window.EJS_emulator.gameManager.functions.getFrameNum() }));
    assert.match(runtime.savePath, /\/game\.srm$/);
    assert.equal(runtime.canvas[0] / runtime.canvas[1], 240 / 160, 'Rendered canvas must preserve native GBA aspect ratio');
    await page.waitForTimeout(5000);
    assert.equal(await frame.locator('#resource-monitor, #web-performance').count(), 0, 'Diagnostics stay absent during gameplay');
    assert.equal(runtime.audio, 'running', 'Audio context starts after Play');
    assert(await frame.evaluate(() => window.EJS_emulator.gameManager.functions.getFrameNum()) > runtime.frame, 'Game continues rendering frames');
    await frame.evaluate(() => {
      window.webInputs = [];
      const manager = window.EJS_emulator.gameManager;
      const original = manager.simulateInput.bind(manager);
      manager.simulateInput = (...args) => { window.webInputs.push(args); return original(...args); };
      window.EJS_emulator.elements.parent.focus();
    });
    for (const key of ['Shift', 'Backspace']) {
      await frame.evaluate(() => { window.webInputs = []; });
      const before = await frame.evaluate(() => window.EJS_emulator.gameManager.functions.getFrameNum());
      await page.keyboard.press(key, { delay: 100 });
      await page.waitForTimeout(250);
      const result = await frame.evaluate(() => ({
        inputs: window.webInputs,
        frame: window.EJS_emulator.gameManager.functions.getFrameNum(),
      }));
      assert.deepEqual(result.inputs, [[0, 2, 1], [0, 2, 0]], key);
      assert(result.frame > before, key + ' must not reset the frame counter');
    }
    for (const key of ['F1', 'F2', 'F3']) await page.keyboard.press(key);
    assert(await frame.evaluate(() => [27, 28, 29].every(id =>
      !(id in window.EJS_defaultControls[0]) && !(id in window.EJS_emulator.controls[0])
    ) && window.webInputs.every(args => args[1] < 27)));
    await page.keyboard.press('k');
    assert(await frame.evaluate(() => window.webInputs.some(args => args[1] === 7 && args[2] !== 0)), 'Keyboard reaches the GBA controller');
    await frame.evaluate(() => { window.webInputs = []; });
    await page.keyboard.press('d');
    assert(await frame.evaluate(() => window.webInputs.some(args => args[1] === 7 && args[2] !== 0)), 'Alternate engine keyboard binding reaches the GBA controller');
    await frame.evaluate(() => window.EJS_emulator.setVolume(0));
    assert.equal(await frame.evaluate(() => window.EJS_emulator.muted), true);
    assert.equal(await frame.locator('input[data-range=volume]').inputValue(), '0');
    await frame.evaluate(() => window.EJS_emulator.setVolume(0.5));
    assert.equal(await frame.evaluate(() => window.EJS_emulator.muted), false);
    assert.equal(await frame.locator('input[data-range=volume]').inputValue(), '0.5');
    const fullscreenLabel = await frame.evaluate(() => window.EJS_emulator.localization(window.EJS_emulator.config.buttonOpts.enterFullscreen.displayName));
    await frame.evaluate(() => window.EJS_emulator.menu.open(true));
    await frame.getByRole('button', { name: fullscreenLabel, exact: true }).click();
    await frame.waitForFunction(() => document.fullscreenElement !== null);
    await frame.evaluate(() => document.exitFullscreen());
    await page.waitForTimeout(1000); // Let WebGL redraw after the fullscreen resize.
    assert.deepEqual(failures, []); assert.deepEqual(external, []); assert.deepEqual(errors, []);
    await page.screenshot({ path: path.join(stage, 'player.png') });
    await frame.evaluate(async () => {
      const manager = window.EJS_emulator.gameManager;
      const mount = manager.getSaveFilePath().slice(0, manager.getSaveFilePath().lastIndexOf('/'));
      manager.FS.writeFile(mount + '/web-export-test.bin', new Uint8Array([42, 16, 24]));
      await new Promise(resolve => setTimeout(resolve, 500));
      await new Promise((resolve, reject) => manager.FS.syncfs(false, error => error ? reject(error) : resolve()));
    });
    await frame.evaluate(() => window.EJS_emulator.menu.open(true));
    await frame.evaluate(() => {
      const fs = window.EJS_emulator.gameManager.FS;
      const sync = fs.syncfs.bind(fs);
      fs.syncfs = (populate, done) => sync(populate, error => setTimeout(() => done?.(error), 750));
    });
    await decompress(destination, path.join(stage, 'extracted'));
    await frame.getByRole('button', { name: 'Exit - ' + options.title, exact: true }).click();
    await page.waitForTimeout(200);
    assert.equal(await frame.getByText(/Emulator(JS)? has exited/i).count(), 0);
    await frame.waitForFunction(() => !!document.getElementById('play'));
    const updatedDownload = page.waitForResponse(response => response.url() === origin + '/nested/game/' + updatedAsset && response.request().method() === 'GET');
    await frame.locator('#play').click();
    await frame.waitForFunction(() => window.EJS_emulator?.started === true, undefined, { timeout: 60000 });
    assert.equal((await updatedDownload).ok(), true);
    assert.equal(await loadedRom(), createHash('sha256').update(updatedBytes).digest('hex'));
    assert.equal(await frame.evaluate(() => window.EJS_emulator.gameManager.getSaveFilePath()), runtime.savePath);
    assert.deepEqual(await frame.evaluate(() => {
      const manager = window.EJS_emulator.gameManager;
      const mount = manager.getSaveFilePath().slice(0, manager.getSaveFilePath().lastIndexOf('/'));
      return Array.from(manager.FS.readFile(mount + '/web-export-test.bin'));
    }), [42, 16, 24], 'Save storage survives an updated ROM at the same page URL');
    await frame.goto(origin + '/nested/other/');
    assert.equal(await frame.locator('#play').count(), 0);
    await frame.waitForFunction(() => window.EJS_emulator?.started === true, undefined, { timeout: 60000 });
    const other = await frame.evaluate(() => {
      const manager = window.EJS_emulator.gameManager;
      const mount = manager.getSaveFilePath().slice(0, manager.getSaveFilePath().lastIndexOf('/'));
      return { savePath: manager.getSaveFilePath(), probe: manager.FS.analyzePath(mount + '/web-export-test.bin').exists, menu: window.EJS_emulator.config.showBottomMenu };
    });
    assert.notEqual(other.savePath, runtime.savePath);
    assert.equal(other.probe, false, 'Projects must have independent save databases');
    assert.equal(other.menu, false, 'Hidden engine menu must stay hidden on web');
    assert.equal(await frame.getByRole('button', { name: 'Configurações', exact: true }).isVisible(), false, 'No settings gear may bypass a hidden menu');
    await frame.locator('canvas').click({ button: 'right' });
    await frame.locator('.ejs_context_menu').getByText(/^EmulatorJS v/).click();
    await frame.getByText('GBA Studio', { exact: true }).first().click();
    await frame.waitForFunction(() => document.querySelector('.ejs_context_menu_tab pre')?.textContent.includes('GNU GENERAL PUBLIC LICENSE'));
    await frame.goto(origin + '/nested/game/');
    await frame.evaluate(() => { document.body.style.minHeight = '0'; });
    await page.locator('iframe').evaluate(element => { element.width = '360'; element.height = '240'; });
    const small = await frame.locator('#player').boundingBox();
    assert.equal(small.width / small.height, 1.5);
    assert.equal(small.width, 360);
    const restricted = await browser.newPage();
    await restricted.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Storage blocked', 'SecurityError'); } }); Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Storage blocked', 'SecurityError'); } }); });
    await restricted.goto(origin + '/nested/game/');
    await restricted.locator('#play').click();
    await restricted.waitForFunction(() => window.EJS_emulator?.started === true, undefined, { timeout: 60000 });
    assert(await restricted.locator('[role=status]').count() > 0);
    assert.equal(await restricted.locator('#error').isVisible(), false);
    await restricted.close();

    function checkTouchLayout(target, portrait) {
      return target.waitForFunction(expected => {
        const bounds = selector => document.querySelector(selector)?.getBoundingClientRect();
        const canvas = bounds('.ejs_canvas');
        const pad = bounds('.ejs_virtualGamepad_parent');
        const a = bounds('.ejs_virtualGamepad_parent .b_a');
        const player = bounds('#player');
        if (!canvas || !pad || !a || !player || !pad.height || !a.height) return false;
        if (Math.abs(canvas.width / canvas.height - 1.5) > 0.001) return false;
        const controlsFit = [...document.querySelectorAll('.ejs_virtualGamepad_parent :is(.ejs_virtualGamepad_button,.ejs_dpad_main)')].every(control => {
          const box = control.getBoundingClientRect();
          return box.top >= pad.top - 1 && box.bottom <= pad.bottom + 1 && box.left >= pad.left - 1 && box.right <= pad.right + 1;
        });
        if (!controlsFit) return false;
        return expected
          ? canvas.bottom <= pad.top + 1 && a.top >= pad.top && Math.abs(pad.bottom - player.bottom) <= 1
          : a.top >= canvas.top && a.bottom <= canvas.bottom && a.right <= canvas.right;
      }, portrait);
    }
    const touch = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 13_6) AppleWebKit/537.36 (KHTML, like Gecko) Version/17.0 Safari/537.36' });
    await touch.goto(origin + '/nested/other/');
    await touch.waitForFunction(() => window.EJS_emulator?.started === true, undefined, { timeout: 60000 });
    await checkTouchLayout(touch, true);
    assert.equal(await touch.evaluate(() => window.EJS_browserMode), 1, 'Desktop-style UA with touch uses mobile controls');
    await touch.evaluate(() => {
      window.touchInputs = [];
      const manager = window.EJS_emulator.gameManager;
      const simulate = manager.simulateInput.bind(manager);
      manager.simulateInput = (...args) => { window.touchInputs.push(args); return simulate(...args); };
    });
    await touch.locator('.ejs_virtualGamepad_button.b_a').tap();
    await touch.waitForFunction(() => window.touchInputs.some(input => input[1] === 8 && input[2] === 0));
    assert.deepEqual(await touch.evaluate(() => window.touchInputs), [[0, 8, 1], [0, 8, 0]]);
    await touch.setViewportSize({ width: 320, height: 480 });
    await checkTouchLayout(touch, true);
    await touch.setViewportSize({ width: 844, height: 390 });
    await checkTouchLayout(touch, false);
    await touch.close();

    const embeddedTouch = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await embeddedTouch.addInitScript(() => {
      window.testOrientation = 'portrait-primary';
      Object.defineProperty(screen.orientation, 'type', { get: () => window.testOrientation });
    });
    await embeddedTouch.goto(origin);
    const touchFrame = embeddedTouch.frames().find(frame => frame.url().includes('/nested/game/'));
    await touchFrame.goto(origin + '/nested/other/');
    await touchFrame.waitForFunction(() => window.EJS_emulator?.started === true, undefined, { timeout: 60000 });
    assert.deepEqual(await touchFrame.evaluate(() => [innerWidth, innerHeight]), [720, 480]);
    await checkTouchLayout(touchFrame, true);
    await touchFrame.evaluate(() => {
      window.testOrientation = 'landscape-primary';
      screen.orientation.dispatchEvent(new Event('change'));
    });
    await checkTouchLayout(touchFrame, false);
    await embeddedTouch.close();
    console.log('Mobile web: actual touch input, separate portrait controls, landscape overlay and rotation in a fixed 720x480 iframe.');
    console.log('Browser: real ROM with running audio/frames in iframe without isolation, GBA aspect 240:160, display 720x480, 3:2 resize, persistent isolated saves, restricted-storage fallback, no failed/external requests or JS errors.', runtime);
  }
  console.log(`Web export passed: ${names.length} files; ${original.length} ZIP bytes. Artifacts: ${stage}`);
} finally {
  await browser?.close();
  await new Promise(resolve => server ? server.close(resolve) : resolve());
  // Keep the package and screenshot for review; all artifacts are outside the repository.
}
