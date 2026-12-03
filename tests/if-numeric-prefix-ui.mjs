import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import IfEvent from'./components/events/IfEvent';import NumericEventInput from'./components/NumericEventInput';
const variable={id:'321310a8-f046-4acb-b087-491a96d6d9e9',name:'Score',symbol:'SCORE',type:'number'};
function Fixture(){const[event,setEvent]=useState({id:'7244c317-e73e-45ea-b3ae-262388070df9',command:'EVENT_IF',version:1,args:{left:{kind:'variable',variableId:variable.id,symbol:'SCORE',type:'number'},operator:'==',right:{kind:'variable',variableId:variable.id,symbol:'SCORE',type:'number'}}}),[boolean,setBoolean]=useState({kind:'literal',type:'boolean',value:true});window.condition=event.args;window.useMigratedInput=()=>setEvent(previous=>({...previous,args:{...previous.args,left:{kind:'input',type:'boolean',inputId:'confirm'}}}));window.boolean=boolean;window.context={settings:{inputMap:{}},settingUtils:{},variables:{variables:[variable]},elementSelected:null,scenes:[]};return <ConfigProvider theme={{token:{motion:false}}}><App><I18nProvider language="en_US"><div id="condition" style={{width:360,padding:24}}><IfEvent event={event} onValueChange={(_,args)=>setEvent(previous=>({...previous,args}))}/></div><div id="boolean" style={{width:360,padding:24}}><NumericEventInput value={boolean} onChange={setBoolean}/></div></I18nProvider></App></ConfigProvider>};createRoot(document.getElementById('root')).render(<Fixture/>);` }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.css': 'empty' }, plugins: [{ name: 'context', setup(builder) {
  builder.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
  builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export default()=>window.context;', loader: 'js' }));
} }] });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage(), errors = [];page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<div id="root"></div>');await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const condition = page.locator('#condition'), prefix = index => condition.getByRole('button', { name: 'Choose value type', exact: true }).nth(index);
  const choose = async(button, name) => { await button.click();await page.getByRole('menuitem', { name, exact: true }).filter({ visible: true }).click(); };
  await expect(prefix(0)).toHaveText('$');await expect(prefix(1)).toHaveText('$');
  await condition.getByRole('button', { name: 'Comparison: ==' }).click();
  const comparisons = page.getByRole('menuitem').filter({ visible: true });
  await expect(comparisons).toHaveCount(6);
  for (const [index, symbol] of ['==', '!=', '>', '>=', '<', '<='].entries()) {
    await expect(comparisons.nth(index).locator('[dir="ltr"]')).toHaveText(symbol);
  }
  await comparisons.filter({ hasText: 'Greater Than Or Equal To' }).click();
  await expect(condition.getByRole('button', { name: 'Comparison: >=' })).toBeVisible();
  await choose(prefix(0), 'Number');await expect(prefix(0)).toHaveText('#');
  await condition.getByRole('spinbutton').fill('42');await condition.getByRole('spinbutton').press('Tab');
  assert.deepEqual(await page.evaluate(() => window.condition.left), { kind: 'literal', type: 'number', value: 42 });
  assert.equal(await page.evaluate(() => window.condition.right.kind), 'variable');
  for (let repeat = 0; repeat < 2; repeat++) {
    await choose(prefix(1), 'Number');await expect(prefix(1)).toHaveText('#');
    assert.deepEqual(await page.evaluate(() => window.condition.right), { kind: 'literal', type: 'number', value: 0 });
    await choose(prefix(1), 'Variable');await expect(prefix(1)).toHaveText('$');
  }
  const boolean = page.locator('#boolean').getByRole('button', { name: 'Choose value type', exact: true });
  await choose(boolean, 'Number');await expect(boolean).toHaveText('#');
  assert.deepEqual(await page.evaluate(() => window.boolean), { kind: 'literal', type: 'number', value: 0 });
  assert.equal(await page.evaluate(() => window.condition.operator), '>=');
  await page.evaluate(() => window.useMigratedInput());
  await expect(prefix(0)).toHaveText('B');
  await expect(condition.getByText('Action: confirm', { exact: true })).toBeVisible();
  await choose(prefix(0), 'Number');
  await expect(prefix(0)).toHaveText('#');
  assert.deepEqual(errors, []);
  console.log('If/Else numeric prefix passed: typed variable to number on first click, independent operands, repeated switches and boolean-to-number conversion.');
} finally { await browser.close(); }
