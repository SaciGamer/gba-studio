import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import PreferencesModal from'./components/PreferencesModal';import EditImageButton from'./components/EditImageButton';
window.saved={};window.choice='C:/Art tools/editor.exe';window.calls=[];window.openResult={success:true};
window.events=[];window.updates=[];window.modes=[];window.writes=[];
window.addEventListener('gba-studio:open-image',event=>window.events.push(event.detail));
window.addEventListener('gba-studio:preferences',()=>window.preferenceRequested=true);
window.electronAPI=new Proxy({
  loadPreferences:async()=>({...window.saved}),
  subscribe:(name,fn)=>{if(name==='preferences-updated')window.updates.push(fn);return()=>{}},
  selectImageEditor:async()=>window.choice,
  setImageEditorPath:async value=>{
    window.writes.push(value);
    if(value && window.removed) throw new Error('invalid');
    window.saved.imageEditorPath=value;
    window.updates.forEach(fn=>fn());
  },
  editImage:async (source,internal)=>{
    window.calls.push(source);window.modes.push(internal);
    if(window.hold) await new Promise(resolve=>{window.release=resolve});
    return internal||!window.saved.imageEditorPath
      ? {success:true,mode:'internal',session:'current-project',id:'sheet-id'}
      : window.openResult;
  },
},{get:(target,key)=>target[key]??(async()=>undefined)});
function Fixture(){const[open,setOpen]=useState(true);return <ConfigProvider theme={{token:{motion:false}}}><App><I18nProvider language="en_US"><button onClick={()=>setOpen(true)}>Preferences</button><PreferencesModal open={open} onClose={()=>setOpen(false)}/><EditImageButton source="local://C:/Project/assets/sprites/image%20%231.png?revision=123"/></I18nProvider></App></ConfigProvider>};createRoot(document.getElementById('root')).render(<Fixture/>);` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' } });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1100 } });
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.setContent('<div id="root"></div>');await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const column = page.getByTestId('preferences-image-editor-column');
  await expect(column).toBeVisible();
  await expect.poll(async () => {
    const [history, editor] = await Promise.all([page.getByTestId('preferences-history-column').boundingBox(), column.boundingBox()]);
    return history && editor && history.y === editor.y && editor.x > history.x;
  }).toBe(true);
  await column.getByRole('button', { name: 'Browse', exact: true }).click();
  await expect(column.getByRole('textbox')).toHaveValue('C:/Art tools/editor.exe');
  await page.evaluate(()=>window.choice=null);
  await column.getByRole('button', { name: 'Browse', exact: true }).click();
  await expect(column.getByRole('textbox')).toHaveValue('C:/Art tools/editor.exe');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect.poll(()=>page.evaluate(()=>window.saved.imageEditorPath)).toBe('C:/Art tools/editor.exe');
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await expect(column.getByRole('textbox')).toHaveValue('C:/Art tools/editor.exe');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  const edit = page.getByRole('button', { name: 'Edit Image', exact: true });
  const internal = page.getByRole('button', { name: 'Edit in GBA Studio', exact: true });
  const source = 'local://C:/Project/assets/sprites/image%20%231.png?revision=123';
  await expect(internal).toBeVisible();
  await edit.click();
  assert.deepEqual(await page.evaluate(()=>window.calls), [source]);
  assert.deepEqual(await page.evaluate(()=>window.events), []);
  await internal.click();
  await expect.poll(()=>page.evaluate(()=>window.events)).toEqual([{source, id:'sheet-id',session:'current-project'}]);
  await page.evaluate(()=>{window.removed=true;window.openResult={success:false,error:'invalidExecutable'}});
  await edit.click();
  const dialog = page.getByRole('dialog').filter({hasText:'The image editor executable is invalid'});
  await dialog.getByRole('button', {name:'Open in the internal editor'}).click();
  await expect.poll(()=>page.evaluate(()=>window.events.length)).toBe(2);
  await edit.click();
  await dialog.getByRole('button', {name:'Preferences'}).click();
  await expect(dialog).toBeHidden();
  assert.equal(await page.evaluate(()=>window.preferenceRequested),true);
  const preferences = page.getByRole('button', { name:'Preferences',exact:true });
  const close = page.getByRole('button', { name: 'Close', exact: true });
  await preferences.click();
  await expect(column.getByRole('textbox')).toHaveValue('C:/Art tools/editor.exe');
  await close.click();
  await expect(column).toBeHidden();
  assert.deepEqual(await page.evaluate(()=>window.writes),['C:/Art tools/editor.exe']);
  await preferences.click();
  await expect(column.getByRole('textbox')).toHaveValue('C:/Art tools/editor.exe');
  await column.getByRole('textbox').fill('');
  await close.click();
  await expect(internal).toHaveCount(0);
  await page.evaluate(()=>{window.hold=true});
  await edit.evaluate(button=>{button.click();button.click()});
  await page.waitForFunction(()=>!!window.release);
  await page.evaluate(()=>window.release());
  await expect.poll(()=>page.evaluate(()=>window.events.length)).toBe(3);
  assert.deepEqual(await page.evaluate(()=>window.modes),[false,true,false,true,false,false]);
  assert.deepEqual(errors,[]);
  console.log('Editor preferences passed: layout, persistence, external launch, internal override, removed executable, clear, double click and live routing.');
} finally { await browser.close(); }
