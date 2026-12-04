import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { build } from 'esbuild';
import { _electron as electron } from '@playwright/test';
import { emulatorLaunchSettings, normalizeEmulatorPreferences } from '../dist/shared/emulatorPreferences.js';

const root = path.resolve('.'), rom = path.resolve(process.argv.slice(2).find(argument => !argument.startsWith('--')) ?? 'test-results/miauween-runtime/Miauween.gba');
assert.ok(fs.existsSync(rom), 'Pass a GBA ROM for the real emulator test');
const threaded = !process.argv.includes('--standard');
const productionUi = process.argv.includes('--production-ui');
const frontend = path.join(root, 'src/renderer/frontend/src');
// Development serves the document and core assets on different local ports.
const assetApp = express();
assetApp.use((_, response, next) => { response.setHeader('Access-Control-Allow-Origin', '*');response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');next(); });
assetApp.use('/emulatorjs-data', express.static(path.join(root, 'src/renderer/frontend/public/emulatorjs/data')));
const assetServer = await new Promise(resolve => { const s = assetApp.listen(0, '127.0.0.1', () => resolve(s)); });
const assetOrigin = `http://127.0.0.1:${assetServer.address().port}`;
const bundle = await build({ stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import{ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import Emulator from'./components/pages/emulator/Emulator';createRoot(document.getElementById('root')).render(<ConfigProvider><I18nProvider language="en_US"><Emulator/></I18nProvider></ConfigProvider>);`, resolveDir: frontend, loader: 'tsx' }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'origin', setup(b) { b.onLoad({ filter: /pages[\\/]emulator[\\/]Emulator\.tsx$/ }, a => ({ contents: fs.readFileSync(a.path, 'utf8').replaceAll('http://localhost:3000', assetOrigin), loader: 'tsx', resolveDir: path.dirname(a.path) })); } }] });
const app = express();
app.use('/emulatorjs-data', express.static(path.join(root, 'src/renderer/frontend/public/emulatorjs/data')));
app.get('/game.gba', (_, res) => res.sendFile(rom));
app.get('/test.js', (_, res) => res.type('js').send(bundle.outputFiles[0].text));
if (productionUi) {
  app.get('/emulator/assets/:filename', (request, response, next) => {
    if (!request.params.filename.endsWith('.js')) return next();
    response.type('js').send(fs.readFileSync(path.join(root, 'dist/renderer/assets', request.params.filename), 'utf8').replaceAll('http://localhost:3000', assetOrigin));
  });
  app.use('/emulator', express.static(path.join(root, 'dist/renderer')));
}
app.get('/emulator', (_, res) => res.send('<div id="root"></div><script src="/test.js"></script>'));
app.get('/editor', (_, res) => res.send(`<canvas width="800" height="600"></canvas><script>window.delays=[];let last=performance.now();setInterval(()=>{const now=performance.now();delays.push(now-last);last=now;},16);const ctx=document.querySelector('canvas').getContext('2d');function render(){for(let i=0;i<150;i++){ctx.fillStyle=i%2?'#558866':'#182838';ctx.fillRect(i*7%800,i*13%600,30,30);}requestAnimationFrame(render);}render();</script>`));
const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
const origin = `http://127.0.0.1:${server.address().port}`;
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-emulator-execution-'));
const harness = path.join(directory, 'main.cjs');
const preferences = normalizeEmulatorPreferences(undefined);
const settings = Buffer.from(JSON.stringify(emulatorLaunchSettings({ demoShowCPU: false, controls: {
  0: { 2: { value: 'shift', keyboardValues: ['shift', 'backspace'] }, 3: { value: 'enter' } },
} }, undefined, preferences, threaded ? 2 : 1))).toString('base64url');
fs.writeFileSync(harness, `const{app,BrowserWindow,ipcMain}=require('electron');global.os=require('node:os');global.preferenceRequests=0;global.stopRequests=0;ipcMain.on('stop-emulator',()=>{global.stopRequests++});ipcMain.handle('loadPreferences',()=>{global.preferenceRequests++;return {theme:'light',language:'en_US'}});app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');app.whenReady().then(async()=>{
 const{configureEmulatorSession,configureEmulatorExecution}=await import(${JSON.stringify(pathToFileURL(path.join(root, 'dist/main/managers/EmulatorExecution.js')).href)});
 global.editor=new BrowserWindow({show:false,webPreferences:{offscreen:true,backgroundThrottling:false}});await editor.loadURL(${JSON.stringify(origin + '/editor')});
 global.emulator=new BrowserWindow({show:false,webPreferences:{partition:'gba-emulator-execution-test',preload:${JSON.stringify(path.join(root, 'dist/main/preload/preload.js'))},offscreen:true,backgroundThrottling:false,webSecurity:true,contextIsolation:true}});
 global.visible=true;emulator.isVisible=()=>global.visible;configureEmulatorSession(emulator.webContents.session);configureEmulatorExecution(emulator,${JSON.stringify(preferences)});
 await emulator.loadURL(${JSON.stringify(origin + (productionUi ? '/emulator/index.html' : '/emulator') + '#/emulator?rom=' + encodeURIComponent(origin + '/game.gba') + '&settings=' + settings)});
});`);
let session;
const logs = [], requests = [];
try {
  session = await electron.launch({ args: [harness] });
  let pages;
  for (let tries = 0; tries < 100; tries++) { pages = session.windows(); if (pages.length === 2) break; await new Promise(resolve => setTimeout(resolve, 100)); }
  assert.equal(pages.length, 2);
  const [editor, emulator] = pages;
  emulator.on('console', message => logs.push(message.text()));
  emulator.on('request', request => { if (/cores\/mgba[^/]*\.data/.test(request.url())) requests.push(request.url()); });
  await emulator.waitForFunction(() => Boolean(window.EJS_emulator?.gameManager && !window.EJS_emulator.paused), null, { timeout: 45000 });
  const gameplayDeadline = Date.now() + 45000;
  while (!logs.some(line => line.includes('Game RUN')) && Date.now() < gameplayDeadline) await emulator.waitForTimeout(100);
  assert.ok(logs.some(line => line.includes('Game RUN')), 'The ROM must reach gameplay before measuring responsiveness');
  await emulator.evaluate(() => {
    const emu = window.EJS_emulator;
    window.selectInputs = [];
    window.resetCalls = 0;
    const manager = emu.gameManager;
    const input = manager.simulateInput.bind(manager);
    manager.simulateInput = (...args) => { window.selectInputs.push(args); return input(...args); };
    const reset = manager.functions.restart;
    manager.functions.restart = (...args) => { window.resetCalls++; return reset(...args); };
    emu.elements.parent.focus();
  });
  if (process.argv.includes('--miauween-select')) {
    const waitForLog = async (match, start = 0) => {
      const deadline = Date.now() + 30000;
      while (!logs.slice(start).some(match) && Date.now() < deadline) await emulator.waitForTimeout(100);
      assert(logs.slice(start).some(match), 'Expected scene transition');
    };
    await waitForLog(line => /sceneName:.*title/i.test(line));
    await waitForLog(line => line.includes('text=START'));
    const start = logs.length;
    await emulator.keyboard.press('Enter', { delay: 150 });
    await waitForLog(line => /sceneName:/.test(line), start);
    await emulator.waitForTimeout(1000);
    console.log('Gameplay transition:', logs.slice(start).filter(line => /sceneName:/.test(line)));
  }
  for (const key of ['Shift', 'Backspace']) {
    const before = await emulator.evaluate(() => {
      window.selectInputs = [];
      return window.EJS_emulator.gameManager.functions.getFrameNum();
    });
    const logStart = logs.length;
    await emulator.keyboard.press(key, { delay: 100 });
    await emulator.waitForTimeout(250);
    const after = await emulator.evaluate(() => ({
      frame: window.EJS_emulator.gameManager.functions.getFrameNum(),
      inputs: window.selectInputs,
      resets: window.resetCalls,
    }));
    console.log(key, before, after, logs.slice(logStart).filter(line => /sceneName:|Game RUN|Scene encontrada/.test(line)));
    assert(!logs.slice(logStart).some(line => /sceneName:|Game RUN|Scene encontrada/.test(line)));
    assert.deepEqual(after.inputs, [[0, 2, 1], [0, 2, 0]]);
    assert.equal(after.resets, 0);
    assert(after.frame > before);
  }
  const execution = await session.evaluate(() => {
    return { editorPid: global.editor.webContents.getOSProcessId(), emulatorPid: global.emulator.webContents.getOSProcessId(), priority: global.os.getPriority(global.emulator.webContents.getOSProcessId()), normalPriority: global.os.constants.priority.PRIORITY_NORMAL };
  });
  assert.notEqual(execution.editorPid, execution.emulatorPid, 'The emulator must never share the editor renderer process');
  assert.equal(execution.priority, execution.normalPriority);
  const capabilities = await emulator.evaluate(() => ({ isolated: crossOriginIsolated, threads: window.EJS_threads, sharedMemoryAvailable: typeof SharedArrayBuffer === 'function' }));
  assert.equal(capabilities.isolated, true);
  assert.equal(capabilities.threads, threaded);
  assert.equal(capabilities.sharedMemoryAvailable, true);
  assert.equal(await emulator.evaluate(() => window.EJS_hideSettings.includes('ejs_threads')), true);
  if (threaded) assert.ok(emulator.workers().length >= 1, 'The threaded core must create real workers');
  await editor.evaluate(() => { window.delays.length = 0; });
  await emulator.waitForTimeout(3000);
  const responsiveness = await editor.evaluate(() => ({ count: window.delays.length, maxMs: Math.max(...window.delays), meanMs: window.delays.reduce((a, b) => a + b, 0) / window.delays.length }));
  assert.ok(responsiveness.count > 60 && responsiveness.maxMs < 500, 'The editor event loop must stay responsive while emulating');
  await session.evaluate(() => { global.visible = false; global.emulator.emit('hide'); });
  await emulator.waitForFunction(() => window.EJS_emulator.paused);
  await session.evaluate(() => { global.visible = true; global.emulator.emit('show'); });
  await emulator.waitForFunction(() => !window.EJS_emulator.paused);
  await emulator.evaluate(() => window.EJS_emulator.pause());
  await session.evaluate(() => { global.visible = false; global.emulator.emit('hide'); global.visible = true; global.emulator.emit('show'); });
  await emulator.waitForTimeout(100);
  assert.equal(await emulator.evaluate(() => window.EJS_emulator.paused), true, 'Restoring must preserve a manual pause');
  if (productionUi) {
    assert.equal(await session.evaluate(() => global.preferenceRequests), 1, 'The complete auxiliary window must share its preferences snapshot');
    assert.ok(!logs.some(line => line.includes('Error invoking remote method')), 'The emulator must not request editor-only project services');
  }
  await emulator.evaluate(() => document.querySelector('button[aria-label^="Exit Demo - "]').click());
  await emulator.waitForTimeout(250);
  assert.equal(await session.evaluate(() => global.stopRequests), 1);
  assert.equal(await emulator.getByText(/Emulator(JS)? has exited/i).count(), 0);
  console.log(JSON.stringify({ threaded, productionUi, execution, capabilities, workers: emulator.workers().length, responsiveness, requests }));
} catch (error) { console.error(logs.slice(-20).join('\n')); throw error; }
finally { if (session) await session.close(); await Promise.all([new Promise(resolve => server.close(resolve)), new Promise(resolve => assetServer.close(resolve))]); fs.rmSync(directory, { recursive: true, force: true }); }
