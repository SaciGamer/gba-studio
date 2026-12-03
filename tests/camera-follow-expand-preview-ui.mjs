import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{Collapse,ConfigProvider}from'antd';
import{I18nProvider}from'./i18n/I18n';import CameraFollowPreview from'./components/events/CameraFollowPreview';
function Harness(){const[expanded,setExpanded]=useState(false);const event={id:'f255cc67-7bd9-484a-8574-9aa3423b2d64',command:'EVENT_CAMERA_FOLLOW',args:{__collapse:expanded,deadZoneWidth:80,deadZoneHeight:40}};
return <ConfigProvider theme={{token:{motion:false}}}><I18nProvider language="en_US"><div data-event-preview-center-view style={{position:"absolute",left:0,top:0,width:350,height:700}}/><div style={{marginLeft:400,width:400,marginTop:80}}><Collapse activeKey={expanded?['follow']:[]} onChange={keys=>setExpanded(keys.length>0)} items={[{key:'follow',label:'Camera Follow',children:<CameraFollowPreview event={event}><div data-testid="settings" style={{height:160,padding:20}}>Camera settings<input aria-label="Camera setting"/></div></CameraFollowPreview>}]}/></div></I18nProvider></ConfigProvider>;}createRoot(document.getElementById('root')).render(<Harness/>);
` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' } });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<div id="root"></div>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const preview = page.getByRole('region', { name: 'Camera central area', exact: true });
  const header = page.getByText('Camera Follow', { exact: true });
  await expect(preview).toHaveCount(0);
  await header.click();
  await expect(preview).toHaveCount(0);
  await page.getByTestId('settings').hover();
  await expect(preview).toBeVisible();
  await expect(page.getByTestId('camera-follow-central-area')).toHaveAttribute('data-width', '80');
  await header.click();
  await expect(preview).toHaveCount(0);
  await header.click();
  await page.getByTestId('settings').hover();
  await expect(preview).toBeVisible();
  await page.mouse.move(20, 20);
  await expect(preview).toHaveCount(0);
  await page.getByTestId('settings').hover();
  await expect(preview).toBeVisible();
  await header.hover();
  await expect(preview).toHaveCount(0);
  const field = page.getByRole('textbox', { name: 'Camera setting' });
  await field.click();
  await expect(preview).toBeVisible();
  await page.mouse.move(20, 20);
  await expect(field).toBeFocused();
  await expect(preview).toHaveCount(0);
  assert.deepEqual(errors, []);
  console.log('Camera Follow preview passed: first expansion and entry, collapse, reopen and pointer exit.');
} finally {
  await browser.close();
}
