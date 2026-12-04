import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
  import React from 'react';
  import {createRoot} from 'react-dom/client';
  import {ConfigProvider} from 'antd';
  import {BuildStateProvider,useBuildState} from './providers/BuildStateProvider';
  import BottomPanel from './components/BottomPanel';
  import {I18nProvider} from './i18n/I18n';
  const listeners=new Map(); window.sent=[];
  window.electronAPI={on:(name,callback)=>{const all=listeners.get(name)||new Set();all.add(callback);listeners.set(name,all)},
    removeListener:(name,callback)=>listeners.get(name)?.delete(callback),
    send:(name,payload)=>window.sent.push({name,payload})};
  window.emit=(name,payload)=>{for(const callback of listeners.get(name)||[])callback(null,payload)};
  function Fixture(){const state=useBuildState();return <>
    <button disabled={state.isBuilding} onClick={()=>state.setBuilding(true)}>Build</button>
    <button disabled={state.isBuilding}>Play</button>
    <button disabled={!state.isBuilding||state.isCancelling} onClick={state.cancelBuild}>Stop</button>
    <div data-testid="state">{JSON.stringify({building:state.isBuilding,cancelling:state.isCancelling,outcome:state.outcome})}</div>
    <div style={{height:300}}><BottomPanel expanded onToggle={()=>{}}/></div>
  </>}
  createRoot(document.getElementById('root')).render(<ConfigProvider><I18nProvider language="pt_BR"><BuildStateProvider><Fixture/></BuildStateProvider></I18nProvider></ConfigProvider>);
` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' } });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<div id="root"></div>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const emit = (name, payload) => page.evaluate(({name,payload}) => window.emit(name,payload), {name,payload});
  const state = page.getByTestId('state');
  await expect(state).toContainText('"building":false');
  await emit('compile-progress', { status: 'started', messageKey: 'compiler.started' });
  await expect(page.getByRole('button', { name: 'Build', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(state).toContainText('"cancelling":true');
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeDisabled();
  await expect(page.getByText('Cancelando...', { exact: true })).toBeVisible();
  await emit('compile-progress', { status: 'running', message: 'Late process output' });
  await expect(state).toContainText('"cancelling":true');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
  await emit('compile-progress', { status: 'cancelled', messageKey: 'compiler.cancelled' });
  await expect(state).toContainText('"outcome":"cancelled"');
  await expect(page.getByRole('button', { name: 'Build', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  await expect(page.locator('.ant-notification-notice-success')).toHaveCount(0);
  assert.equal(await page.evaluate(() => window.sent.filter(event => event.name === 'stop-build').length), 1);
  await emit('compile-progress', { status: 'started', messageKey: 'compiler.started' });
  await emit('compile-error', { message: 'Compiler failed while finishing' });
  await expect(page.getByRole('button', { name: 'Build', exact: true })).toBeDisabled();
  await emit('compile-progress', { status: 'failed', messageKey: 'compiler.failed' });
  await expect(state).toContainText('"outcome":"failed"');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  await expect(page.locator('.ant-notification-notice-success')).toHaveCount(0);
  assert.deepEqual(errors, []);
  console.log('Build cancellation UI passed: immediate cancelling, locked controls through late output/error, terminal unlock, Portuguese labels and no false success notification.');
} finally { await browser.close(); }
