import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
import { deleteSpriteAsset } from '../dist/main/services/deleteSpriteAsset.js';
const frontend = path.resolve('src/renderer/frontend/src');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-sprite-delete-ui-'));
const roots = ['project', 'sandbox'].map(name => path.join(directory, name));
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><path fill="red" d="M0 0h16v16H0z"/></svg>';
for (const root of roots) {
  fs.mkdirSync(path.join(root, 'assets/sprites'), { recursive: true });
  for (const filename of ['Created.png', 'Keep.png']) fs.writeFileSync(path.join(root, 'assets/sprites', filename), svg);
}
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import SpriteEditor from'./components/SpriteEditor';
const resource={_resourceType:'sprite',_saved:false,id:'821e7041-13cc-4b90-8141-579b17a21201',name:'Created',filename:'Created.png',imageWidth:16,imageHeight:16,playerFrameWidth:16,playerFrameHeight:16,playerAnimationStates:[{id:'1b9902a5-dab3-46b1-9e31-5f8d6fcaec74',name:'State',type:'fixed-direction',animations:[{id:'dd3d7be3-c80f-4810-a0ca-c8d7bb8d76ca',key:'idle',name:'Idle',type:'idle',frames:[],canvasFrames:[{id:'0e8e7c64-f782-4961-bbe7-d8129c6c69b9',width:16,height:16,pieces:[{id:'543c0600-415a-45ac-9e9b-4a3c7063f2dc',sourceX:0,sourceY:0,width:16,height:16,x:0,y:0}]}]}]}]};
function Fixture(){const[resources,setResources]=useState([resource]);window.resources=resources;window.context={settings:{playerSpriteId:resource.id,startDirection:'down'},setSettings:()=>{},spriteResources:resources,setSpriteResources:setResources,userSettingsRef:{current:{}},setUserSettings:()=>{},settingUtils:{projectPathFile:'fixture'}};return <ConfigProvider theme={{token:{motion:false}}}><App><I18nProvider language="en_US"><SpriteEditor/></I18nProvider></App></ConfigProvider>};createRoot(document.getElementById('root')).render(<Fixture/>);` }, loader: { '.css': 'empty' }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'context', setup(builder) {
  builder.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
  builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export default()=>window.context;', loader: 'js' }));
} }] });
const app = express();
app.get('/test.js', (_, response) => response.type('js').send(bundle.outputFiles[0].text));
app.get('/:filename.png', (_, response) => response.type('svg').send(svg));
app.get('/', (_, response) => response.type('html').send(`<html><body style="margin:0"><div id="root" style="height:950px"></div><script>window.files=['Created.png','Keep.png'];window.electronAPI={fetchImages:async()=>({status:'success',localPath:location.origin,fileImages:window.files}),readImageBytes:async source=>Array.from(new Uint8Array(await(await fetch(source)).arrayBuffer())),deleteProjectSpriteAsset:async filename=>{if(window.failDelete)return{status:'error'};const result=await window.deleteSpriteSheet(filename);if(result.status==='success')window.files=window.files.filter(file=>file!==filename);return result;}};</script><script src="/test.js"></script></body></html>`));
const server = await new Promise(resolve => { const server = app.listen(0, '127.0.0.1', () => resolve(server)); });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } }), errors = [], deleted = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.exposeFunction('deleteSpriteSheet', async filename => { deleted.push(filename); return deleteSpriteAsset(roots, filename); });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const name = page.getByRole('textbox', { name: 'Tile name', exact: true });await name.waitFor();
  await name.focus();await page.keyboard.press('Delete');assert.deepEqual(deleted, []);
  // A selected frame piece must survive Delete in the hierarchy and cancellation.
  await page.getByLabel('Tile at 0, 0', { exact: true }).click();
  const pieceIds = await page.evaluate(() => window.resources[0].playerAnimationStates[0].animations[0].canvasFrames[0].pieces.map(piece => piece.id));
  const row = page.getByText('Created.png', { exact: true });await row.click();await page.keyboard.press('Delete');
  const confirmation = page.getByRole('dialog');await expect(confirmation).toContainText('Delete Created.png?');
  await page.keyboard.press('Delete');assert.deepEqual(deleted, []);
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.resources[0].playerAnimationStates[0].animations[0].canvasFrames[0].pieces.map(piece => piece.id)), pieceIds);
  await row.click();await page.keyboard.press('Delete');await confirmation.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.resources[0]._deleted)).toBe(true);
  assert.equal(await page.evaluate(() => window.resources[0]._saved), false);
  assert.deepEqual(deleted, ['Created.png']);
  for (const root of roots) assert.equal(fs.existsSync(path.join(root, 'assets/sprites/Created.png')), false);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('gba-studio:assets-reloaded')));
  await expect(row).toHaveCount(0);await expect(page.getByText('Keep.png', { exact: true })).toBeVisible();
  for (const root of roots) fs.writeFileSync(path.join(root, 'assets/sprites/Created.png'), svg);
  await page.evaluate(() => { window.files.push('Created.png');window.dispatchEvent(new CustomEvent('gba-studio:assets-reloaded')); });
  await row.click();
  await expect.poll(() => page.evaluate(() => window.resources.some(resource => resource.filename === 'Created.png' && !resource._deleted && resource.id !== '821e7041-13cc-4b90-8141-579b17a21201'))).toBe(true);
  assert.equal(await page.evaluate(() => window.resources[0]._deleted), true, 'Reimport must not revive a deleted resource or its animations');
  await page.evaluate(() => { window.failDelete = true; });
  await page.getByText('Keep.png', { exact: true }).click();await page.keyboard.press('Delete');
  await confirmation.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Unable to delete the sprite.', { exact: true })).toBeVisible();
  await expect(page.getByText('Keep.png', { exact: true })).toBeVisible();
  for (const root of roots) assert.ok(fs.existsSync(path.join(root, 'assets/sprites/Keep.png')));
  assert.deepEqual(errors, []);
  console.log('Sprite hierarchy Delete passed: unsaved resource, confirmation/cancel, frame-piece isolation, project/sandbox deletion, reload persistence and failure preservation.');
} finally {
  await browser.close();await new Promise(resolve => server.close(resolve));
  assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('gba-sprite-delete-ui-'));
  fs.rmSync(directory, { recursive: true, force: true });
}
