import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{ConfigProvider}from'antd';
import{Grid2X2,ArrowLeftRight,ArrowDownUp,Pencil}from'lucide-react';
import Toolbar,{SubMenuType}from'./components/FloatButtons';
function Fixture(){const[state,setState]=useState({activeButton:'tiles',activeSubButton:'square'});window.toolbarState=state;window.selectBrush=brush=>setState(s=>({...s,activeSubButton:brush}));window.toolbarContext={settingUtils:state,setSettingUtils:setState};
const actions=[{key:'tiles',icon:<Grid2X2 size="1em"/>,tooltip:'Tiles',active:true,subMenu:{type:SubMenuType.POPOVER,items:[
{key:'pencil',icon:<Pencil size="1em"/>,iconSize:36,tooltip:'Pencil (p)',onClick:()=>{}},
...['horizontal','vertical'].map(axis=>({key:'flip-'+axis,preserveActiveTool:true,icon:axis==='horizontal'?<ArrowLeftRight size="1em"/>:<ArrowDownUp size="1em"/>,tooltip:'Flip '+axis,active:state[axis],onClick:()=>setState(s=>({...s,[axis]:!s[axis]}))}))]}}];
return <ConfigProvider><Toolbar actions={actions}/></ConfigProvider>};createRoot(document.getElementById('root')).render(<Fixture/>);
` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'context', setup(b) {
  b.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
  b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export default ()=>window.toolbarContext;', loader: 'js' }));
} }] });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<div id="root"></div>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const groups = page.locator('.gba-floating-toolbar');
  await expect(groups).toHaveCount(2);
  const measureGroups = () => groups.evaluateAll(nodes => nodes.map(node => {
    const { width, height } = node.getBoundingClientRect();
    return { width, height };
  }));
  const originalSizes = await measureGroups();
  await page.addStyleTag({ content: fs.readFileSync(path.join(frontend, 'components/themes/globalStyles.css'), 'utf8') });
  assert.deepEqual(await measureGroups(), originalSizes, 'The toolbar and submenu retain their dimensions');
  const icons = await groups.locator('svg.lucide').evaluateAll(nodes => nodes.map(icon => {
    const svg = icon.getBoundingClientRect();
    const content = icon.closest('.ant-float-btn-content').getBoundingClientRect();
    return { width: svg.width, left: svg.left - content.left, right: content.right - svg.right,
      top: svg.top - content.top, bottom: content.bottom - svg.bottom };
  }));
  assert.equal(icons.length, 4);
  assert.ok(icons.some(icon => icon.width === 36));
  for (const { left, right, top, bottom } of icons) {
    assert.ok(Math.min(left, right, top, bottom) >= 0, 'The SVG fits inside the clipped content box');
    assert.ok(Math.abs(left - right) < 1, 'The icon is horizontally centered');
  }
  for (const theme of ['glass', 'bootstrap', 'cartoon']) {
    await page.evaluate(theme => { document.body.className = 'gba-theme-' + theme; }, theme);
    assert.deepEqual(await measureGroups(), [{ width: 50, height: 50 }, { width: 150, height: 50 }], theme);
    const alignment = await groups.locator('svg.lucide').evaluateAll(nodes => nodes.map(icon => {
      const svg = icon.getBoundingClientRect();
      const content = icon.closest('.ant-float-btn-content').getBoundingClientRect();
      const button = icon.closest('button').getBoundingClientRect();
      return { contentTop: content.top - button.top, contentBottom: button.bottom - content.bottom,
        centerX: svg.left + svg.width / 2 - button.left - button.width / 2,
        centerY: svg.top + svg.height / 2 - button.top - button.height / 2 };
    }));
    assert.equal(alignment.length, 4);
    for (const { contentTop, contentBottom, centerX, centerY } of alignment) {
      assert.ok(Math.abs(contentTop) < 1 && Math.abs(contentBottom) < 1, theme + ' content fills the button height');
      assert.ok(Math.abs(centerX) <= 1 && Math.abs(centerY) < 1, theme + ' icon stays centered across border seams');
    }
  }
  await page.evaluate(() => { document.body.className = ''; });
  for (const brush of ['pencil', 'square', 'same']) {
    await page.evaluate(brush => window.selectBrush(brush), brush);
    for (const axis of ['horizontal', 'vertical']) for (const enabled of [true, false]) {
      await page.getByRole('button', { name: 'Flip ' + axis, exact: true }).click();
      await expect.poll(() => page.evaluate(() => window.toolbarState.activeSubButton)).toBe(brush);
      assert.equal(await page.evaluate(() => window.toolbarState.activeButton), 'tiles');
      assert.equal(await page.evaluate(axis => window.toolbarState[axis], axis), enabled);
    }
  }
  await page.getByRole('button', { name: 'Pencil (p)', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.toolbarState.activeSubButton)).toBe('pencil');
  assert.deepEqual(errors, []);
  console.log('Both flip controls preserve pencil, square and matching brushes; normal brush selection still works.');
} finally { await browser.close(); }
