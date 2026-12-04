import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import express from 'express';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const spriteId = '36314ecd-db81-4ca0-93ac-ec935ae66c0c';
const deletedId = '420c1172-643a-4c92-bd99-649b07aee479';
const missingId = '9418d1a7-270b-4496-9c03-347999382a7b';
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';
import{I18nProvider}from'./i18n/I18n';import{ActorSpriteSheetPicker}from'./components/RightPanel';
const sprites=[{id:'${spriteId}',name:'Renamed Hero',filename:'original_image.png'},
{id:'${deletedId}',name:'Deleted sprite',filename:'deleted.png',_deleted:true},
{id:'${missingId}',name:'Missing image',filename:'missing.png'}];
function Fixture(){const[selected,setSelected]=useState();window.selected=selected;
window.testContext={spriteResources:sprites,setSpriteResources:()=>{}};
return <ConfigProvider><App><I18nProvider language="en_US"><div style={{width:360}}><ActorSpriteSheetPicker tilesets={[]}
spriteFiles={[{id:'${spriteId}',name:'Renamed Hero',path:location.origin+'/original_image.png'},
{id:'${deletedId}',name:'Deleted sprite',path:location.origin+'/deleted.png'}]}
spriteId={selected} onSpriteSelected={setSelected}/></div></I18nProvider></App></ConfigProvider>}
createRoot(document.getElementById('root')).render(<Fixture/>);` },
  bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', alias: { '@': frontend },
  loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{ name: 'fixture', setup(builder) {
    builder.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export default()=>window.testContext;', loader: 'js' }));
    builder.onLoad({ filter: /[\\/]RightPanel\.tsx$/ }, args => ({ contents: fs.readFileSync(args.path, 'utf8') + '\nexport {ActorSpriteSheetPicker};', loader: 'tsx' }));
  } }],
});
const app = express();
app.get('/fixture.js', (_, response) => response.type('js').send(bundle.outputFiles[0].text));
app.get('/original_image.png', (_, response) => response.type('svg').send('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><path fill="red" d="M0 0h16v16H0z"/></svg>'));
app.get('/', (_, response) => response.type('html').send('<div id="root"></div><script src="/fixture.js"></script>'));
const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const select = page.locator('.ant-select').filter({ has: page.getByRole('combobox', { name: 'Sprite Sheet', exact: true }) });
  await select.locator('.ant-select-selector').click();
  const option = page.locator('.ant-select-item-option').filter({ hasText: 'Renamed Hero' });
  await expect(option).toBeVisible();
  await expect(option.locator('img')).toHaveAttribute('src', /original_image\.png$/);
  await expect(page.locator('.ant-select-item-option').filter({ hasText: 'Deleted sprite' })).toHaveCount(0);
  await expect(page.locator('.ant-select-item-option').filter({ hasText: 'Missing image' })).toHaveCount(0);
  await option.click();
  await expect.poll(() => page.evaluate(() => window.selected)).toBe(spriteId);
  await expect(select).toContainText('Renamed Hero');
  assert.deepEqual(errors, []);
  console.log('Actor Sprite Sheet picker passed: UUID matching, display name independent of filename, thumbnail and selected UUID.');
} finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
