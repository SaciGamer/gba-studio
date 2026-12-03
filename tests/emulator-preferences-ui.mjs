import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';import PreferencesModal from'./components/PreferencesModal';import{I18nProvider}from'./i18n/I18n';
window.cpuCount=4;window.saved={};window.buildConfig={parallel:3};window.electronAPI=new Proxy({getCpuCount:async()=>window.cpuCount,loadPreferences:async()=>structuredClone(window.saved),getBuildConfig:async()=>window.buildConfig,setBuildConfig:async cfg=>{window.buildConfig=cfg},setEmulatorPreferences:async prefs=>{window.saved={...window.saved,...prefs}}},{get:(t,k)=>t[k]??(async()=>undefined)});
function Fixture(){const[open,setOpen]=useState(true),[language,setLanguage]=useState('en_US');window.setLanguage=setLanguage;return <ConfigProvider><App><I18nProvider language={language}><button onClick={()=>setOpen(true)}>Open preferences</button><PreferencesModal open={open} onClose={()=>setOpen(false)}/></I18nProvider></App></ConfigProvider>};createRoot(document.getElementById('root')).render(<Fixture/>);` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' } });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1100 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<div id="root"></div>');await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const emulator = page.getByTestId('preferences-emulator-column');
  const pause = emulator.getByTestId('preferences-emulator-pause-hidden');
  await expect(pause).toBeChecked();
  await expect(emulator.getByRole('switch')).toHaveCount(1);
  const left = await page.getByTestId('preferences-build-column').boundingBox(), right = await emulator.boundingBox();
  assert.ok(right.x > left.x && Math.abs(right.y - left.y) < 2, 'Build and emulator settings must occupy separate columns');
  for (const [language, title] of [['en_US','Pause when minimized or hidden'],['pt_BR','Pausar ao minimizar ou ocultar'],['es_ES','Pausar al minimizar u ocultar'],['fr_FR','Mettre en pause si réduit ou masqué'],['ar_SA','توقف مؤقتًا عند تصغيره أو إخفائه']]) {
    await page.evaluate(language => window.setLanguage(language), language);
    await expect(page.getByRole('switch', { name: title, exact: true })).toBeAttached();
  }
  await page.evaluate(() => window.setLanguage('en_US'));
  fs.mkdirSync('test-results', { recursive: true });await page.getByRole('dialog').screenshot({ path: 'test-results/emulator-preferences.png' });
  await pause.click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  assert.deepEqual(await page.evaluate(() => window.saved), { emulatorPauseWhenHidden: false });
  assert.equal(await page.evaluate(() => window.buildConfig.parallel), 3, 'Emulator settings must not overwrite Butano thread settings');
  await page.getByRole('button', { name: 'Open preferences', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(pause).not.toBeChecked();
  await page.setViewportSize({ width: 580, height: 1000 });
  await expect.poll(async () => { const a = await page.getByTestId('preferences-build-column').boundingBox(), b = await page.getByTestId('preferences-emulator-column').boundingBox(); return Boolean(a && b && b.y > a.y && Math.abs(b.x - a.x) < 2); }).toBe(true);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.evaluate(() => { window.cpuCount = 1; });
  await page.getByRole('button', { name: 'Open preferences', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(pause).toBeEnabled();
  await page.setViewportSize({ width: 1280, height: 1200 });
  assert.deepEqual(errors, []);
  console.log('Emulator preferences passed: one pause control, persistence, independent build settings, responsive layout and five languages.');
} finally { await browser.close(); }
