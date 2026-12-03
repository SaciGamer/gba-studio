import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {App,ConfigProvider} from 'antd';
import {I18nProvider,getLanguageDirection} from './i18n/I18n';import Launcher from './components/pages/launcher/Launcher';import PreferencesModal from './components/PreferencesModal';import Emulator from './components/pages/emulator/Emulator';
window.apiCalls=[];window.projectExists=false;window.tempCleared=0;
window.electronAPI=new Proxy({
  loadPreferences:async()=>({recentProjects:[{title:'Project Ω',path:'C:/Projects'}]}),loadLastSplashTab:async()=> 'new_project',loadCredits:async()=>[{entry:'Contributor Name'}],getVersionsAPI:async()=>({projectVersion:'0.5.1'}),loadLastUsedPath:async()=> 'C:/Projects',
  pathJoin:async(...parts)=>parts.join('/'),checkProjectFile:async()=>window.projectExists,createProjectPath:async(...args)=>{window.apiCalls.push(['createProjectPath',...args]);return args[0]},
  getCpuCount:async()=>4,getBuildConfig:async()=>({parallel:1}),getTempBuildPath:async()=> 'C:/Temp',getTempProjectBackupLimit:async()=>5,getHistoryLimit:async()=>50,clearTempProjectData:async()=>window.tempCleared++,
  on:()=>{},removeListener:()=>{},send:(...args)=>window.apiCalls.push(args),
},{get:(target,key)=>target[key]??(async()=>undefined)});
function Harness(){const[language,setLanguage]=useState('en_US'),[view,setView]=useState('launcher');window.setLanguage=setLanguage;window.setView=setView;
return <ConfigProvider direction={getLanguageDirection(language)} theme={{token:{motion:false}}}><App><I18nProvider language={language}><MemoryRouter initialEntries={['/launcher?tab=new_project']}>{view==='launcher'?<Launcher/>:view==='preferences'?<PreferencesModal open onClose={()=>{}}/>:<Emulator/>}</MemoryRouter></I18nProvider></App></ConfigProvider>;}
createRoot(document.getElementById('root')).render(<Harness/>);
` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, loader: { '.css': 'empty', '.png': 'dataurl', '.jpg': 'dataurl' }, define: { 'process.env.NODE_ENV': '"production"' } });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('http://localhost:3000/**', route => route.abort());
  await page.route('http://gba-i18n.test/**', route => route.fulfill({ contentType: 'text/html', body: '<meta charset="utf-8"><div id="root"></div>' }));
  await page.goto('http://gba-i18n.test/');
  await page.addStyleTag({ content: fs.readFileSync(path.join(frontend, 'components/themes/globalStyles.css'), 'utf8') });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  for (const [language, open, name, create, required, blank] of [
    ['en_US', 'Open Project', 'Project Name', 'Create Project', 'Please input the project name!', 'Blank Project'],
    ['pt_BR', 'Abrir projeto', 'Nome do projeto', 'Criar projeto', 'Informe o nome do projeto!', 'Projeto em branco'],
    ['es_ES', 'Abrir proyecto', 'Nombre del proyecto', 'Crear proyecto', '¡Introduce el nombre del proyecto!', 'Proyecto en blanco'],
    ['fr_FR', 'Ouvrir un projet', 'Nom du projet', 'Créer le projet', 'Saisissez le nom du projet !', 'Projet vierge'],
    ['ar_SA', 'فتح مشروع', 'اسم المشروع', 'إنشاء مشروع', 'أدخل اسم المشروع!', 'مشروع فارغ'],
  ]) {
    await page.evaluate(language => window.setLanguage(language), language);
    await expect(page.getByRole('menuitem', { name: new RegExp(open + '$') })).toBeVisible();
    await expect(page.getByRole('textbox', { name, exact: true })).toBeVisible();
    await page.getByRole('img', { name: blank, exact: true }).click();
    await page.getByRole('button', { name: create, exact: true }).click();
    await expect(page.getByText(required, { exact: true })).toBeVisible();
  }
  await expect(page.getByRole('textbox', { name: 'المسار', exact: true })).toHaveValue('C:/Projects');
  await expect(page.getByRole('textbox', { name: 'المسار', exact: true })).toHaveCSS('direction', 'ltr');
  await page.getByRole('textbox', { name: 'اسم المشروع', exact: true }).fill('Example');
  await page.getByRole('button', { name: 'إنشاء مشروع', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.apiCalls.filter(call => call[0] === 'createProjectPath'))).toEqual([['createProjectPath', 'C:/Projects/Example', 'blank']]);
  await page.getByRole('menuitem', { name: /المشاريع الأخيرة$/ }).click();
  await page.getByText('Project Ω', { exact: true }).click();
  await expect(page.getByText('لم يُعثر على المشروع Project Ω.', { exact: true })).toBeVisible();
  await page.getByRole('menuitem', { name: /فريق العمل$/ }).click();
  await expect(page.getByLabel('المساهمون')).toBeVisible();
  await page.screenshot({ path: path.join(os.tmpdir(), 'gba-launcher-arabic.png') });

  await page.evaluate(() => window.setView('preferences'));
  await expect(page.getByRole('dialog', { name: 'التفضيلات', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'مسح البيانات المؤقتة', exact: true }).click();
  const confirmation = page.getByRole('dialog').last();
  await expect(confirmation).toContainText('هل تريد مسح بيانات المشاريع المؤقتة؟');
  await confirmation.getByRole('button', { name: 'إلغاء', exact: true }).click();
  assert.equal(await page.evaluate(() => window.tempCleared), 0);
  await page.getByRole('button', { name: 'مسح البيانات المؤقتة', exact: true }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'مسح البيانات المؤقتة', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.tempCleared)).toBe(1);

  await page.evaluate(() => {
    const root = document.createElement('div'); root.id = 'runtime-ui'; root.dir = 'ltr';
    root.innerHTML = '<canvas id="game-canvas" width="240" height="160"></canvas><div class="ejs_context_menu"><button id="settings" title="Settings">Settings</button><span id="record">Start Screen Recording</span><span id="monitor">Resource Monitor</span></div><div class="ejs_virtualGamepad" style="display:flex"><span>LEFT</span><span>RIGHT</span></div><input id="user-data" value="Settings">';
    document.body.appendChild(root);
    window.EJS_emulator = { config: {}, elements: { parent: root }, preservedGameState: 123, restart: () => { throw new Error('Language must not restart the game'); } };
    window.setView('emulator');
  });
  await page.waitForTimeout(200);
  assert.deepEqual(errors, [], 'Launcher, dialogs and emulator must mount cleanly');
  await expect.poll(() => page.evaluate(() => window.EJS_language)).toBe('ar');
  await expect(page.locator('#settings')).toHaveText('إعدادات');
  await expect(page.locator('#record')).toHaveText('بدء تسجيل الشاشة');
  await expect(page.locator('.ejs_context_menu')).toHaveCSS('direction', 'rtl');
  await expect(page.locator('#game-canvas')).toHaveCSS('direction', 'ltr');
  await expect(page.locator('.ejs_virtualGamepad')).toHaveCSS('direction', 'ltr');
  await expect(page.locator('#user-data')).toHaveValue('Settings');
  await page.evaluate(() => window.setLanguage('fr_FR'));
  await expect(page.locator('#settings')).toHaveText('Paramètres');
  await expect.poll(() => page.evaluate(() => window.EJS_language)).toBe('fr');
  await expect(page.locator('.ejs_context_menu')).toHaveCSS('direction', 'ltr');
  await page.evaluate(() => window.setLanguage('en_US'));
  await expect(page.locator('#settings')).toHaveText('Settings');
  assert.equal(await page.evaluate(() => window.EJS_emulator.preservedGameState), 123);
  assert.equal(await page.locator('#gba-studio-emulatorjs-loader').count(), 1, 'Changing language must not reload EmulatorJS');
  assert.equal(await page.locator('[data-gba-language-style]').count(), 1);
  assert.deepEqual(errors, []);
  console.log('Real Launcher: five languages, validation, stable template IDs, recent-project alerts and credits passed. Preferences cancellation/confirmation and live emulator Arabic/French/English switching passed without restarting the ROM or mirroring its controls.');
} finally { await browser.close(); }
