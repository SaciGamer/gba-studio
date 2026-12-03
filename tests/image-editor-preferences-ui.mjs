import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import PreferencesModal from'./components/PreferencesModal';import EditImageButton from'./components/EditImageButton';
window.saved={};window.choice='C:/Art tools/editor.exe';window.calls=[];window.openResult={success:true};
window.electronAPI=new Proxy({loadPreferences:async()=>window.saved,selectImageEditor:async()=>window.choice,setImageEditorPath:async value=>{window.saved.imageEditorPath=value},editImage:async source=>{window.calls.push(source);return window.openResult;}},{get:(target,key)=>target[key]??(async()=>undefined)});
function Fixture(){const[open,setOpen]=useState(true);return <ConfigProvider><App><I18nProvider language="en_US"><button onClick={()=>setOpen(true)}>Preferences</button><PreferencesModal open={open} onClose={()=>setOpen(false)}/><EditImageButton source="local://C:/Project/assets/sprites/image%20%231.png?revision=123"/></I18nProvider></App></ConfigProvider>};createRoot(document.getElementById('root')).render(<Fixture/>);` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' } });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1100 } });
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.setContent('<div id="root"></div>');await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const column = page.getByTestId('preferences-image-editor-column');
  await expect(column).toBeVisible();
  const history = await page.getByTestId('preferences-history-column').boundingBox(), editor = await column.boundingBox();
  assert.equal(history.y, editor.y); assert.ok(editor.x > history.x);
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
  await page.getByRole('button', { name: 'Edit Image', exact: true }).click();
  assert.deepEqual(await page.evaluate(()=>window.calls), ['local://C:/Project/assets/sprites/image%20%231.png?revision=123']);
  await page.evaluate(()=>window.openResult={success:false,error:'notConfigured'});
  await page.getByRole('button', { name: 'Edit Image', exact: true }).click();
  await expect(page.getByText('Choose an image editor in Preferences → Image Editor first.', { exact: true })).toBeVisible();
  assert.deepEqual(errors,[]);
  console.log('Image editor UI: history/editor columns, executable picker, cancellation, save/reopen, original source forwarding and missing configuration passed.');
} finally { await browser.close(); }
