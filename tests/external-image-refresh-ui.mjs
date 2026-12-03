import assert from 'node:assert/strict';
import path from 'node:path';
import express from 'express';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
import { encodeSpriteBmp } from '../dist/main/utils/builders/spriteCanvasPixels.js';
const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import AssetLibraryEditor from'./components/resourceEditors/AssetLibraryEditor';import SpriteEditor from'./components/SpriteEditor';
function Fixture(){const[view,setView]=useState('images');window.setView=setView;const[sprites,setSprites]=useState([{id:'d5e8a2fb-0be6-46fd-8b4f-b709bf2c7da9',filename:'picture #1.png',name:'Picture',playerFrameWidth:16,playerFrameHeight:16}]);window.testContext={userSettings:{},setUserSettings:()=>{},userSettingsRef:{current:{}},settings:{playerSpriteId:'d5e8a2fb-0be6-46fd-8b4f-b709bf2c7da9'},setSettings:()=>{},spriteResources:sprites,setSpriteResources:setSprites,setSettingUtils:()=>{},settingUtils:{projectPathFile:'fixture'},backgrounds:[]};return <ConfigProvider><App><I18nProvider language="en_US">{view==='images'?<AssetLibraryEditor kind="images"/>:<SpriteEditor/>}</I18nProvider></App></ConfigProvider>};createRoot(document.getElementById('root')).render(<Fixture/>);` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'context', setup(b) {
  b.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
  b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export const useAppContexts=()=>window.testContext;export default useAppContexts;', loader: 'js' }));
  b.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'asset-url' }));
  b.onLoad({ filter: /.*/, namespace: 'asset-url' }, args => ({ contents: `export default ${JSON.stringify(args.path)};`, loader: 'js' }));
} }] });
let color = 'red';
const treated = 'data:image/bmp;base64,' + encodeSpriteBmp(Uint8Array.from({ length: 16 * 16 * 4 }, (_, i) => [0,255,0,255][i % 4]), 16, 16).toString('base64');
const app = express();
app.get('/app.js', (_, res) => res.type('js').send(bundle.outputFiles[0].text));
app.get('/save', (_, res) => { color = 'blue';res.sendStatus(200); });
app.get('/assets/:folder/:file', (_, res) => res.type('svg').send(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><path fill="${color}" d="M0 0h16v16H0z"/></svg>`));
app.get('/', (_, res) => res.send(`<div id="root" style="height:950px"></div><script>
window.edits=[];window.treatment={equalize:false,limit:0};
let imageName='picture #1.png';
const imageId='3e19c311-ff1c-4479-a62d-c5b2d57929bc';
const remote=source=>source.replace('local://fixture',location.origin);
window.electronAPI={
  fetchImages:async folder=>{
    if(window.delayImageReload) await new Promise(resolve=>setTimeout(resolve,300));
    return {status:'success',localPath:(folder==='backgrounds'?'local://fixture':location.origin)+'/assets/'+folder,fileImages:folder==='backgrounds'?[imageName]:folder==='sprites'?['picture #1.png']:[],assets:folder==='backgrounds'?[{id:imageId,filename:imageName,paletteTreatment:window.treatment}]:undefined};
  },
  renameAsset:async (folder,previous,filename)=>{
    if(folder!=='backgrounds'||previous!==imageName) return {status:'error'};
    imageName=filename;
    return {status:'success',asset:{id:imageId,folder,filename}};
  },
  editImage:async source=>{window.edits.push(source);return{success:true}},
  setImagePaletteTreatment:async (_,value)=>{window.treatment=value;return true},
  getTreatedImage:async source=>window.treatment.limit||window.treatment.equalize?${JSON.stringify(treated)}:remote(source),
  readImageBytes:async source=>Array.from(new Uint8Array(await(await fetch(remote(source))).arrayBuffer()))
};
</script><script src="/app.js"></script>`));
const server = await new Promise(resolve => { const s=app.listen(0,'127.0.0.1',()=>resolve(s)); });
const browser = await chromium.launch({ headless: true });
try {
  const page=await browser.newPage({viewport:{width:1500,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  try { await expect(page.getByRole('button',{name:'Edit Image',exact:true})).toBeVisible(); }
  catch(error) { console.log(errors, await page.locator('body').innerText());throw error; }
  await page.getByRole('button',{name:'Edit Image',exact:true}).click();
  const before=await page.evaluate(()=>window.edits[0]);assert.match(before,/\/assets\/backgrounds\/picture%20%231\.png\?revision=/);
  const pixel=()=>page.locator('.ant-image-img').first().evaluate(image=>{if(!image.complete||!image.naturalWidth)return [];const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d');ctx.drawImage(image,0,0,1,1);return Array.from(ctx.getImageData(0,0,1,1).data);});
  await expect.poll(pixel).toEqual([255,0,0,255]);
  await page.evaluate(async()=>{await fetch('/save');window.dispatchEvent(new Event('gba-studio:assets-reloaded'));});
  await expect.poll(pixel).toEqual([0,0,255,255]);
  await page.getByRole('button',{name:'Edit Image',exact:true}).click();
  const after=await page.evaluate(()=>window.edits[1]);assert.notEqual(before,after);
  await page.locator('.ant-segmented-item-label').filter({ hasText: /^16$/ }).click();
  await expect.poll(()=>page.evaluate(()=>window.treatment.limit)).toBe(16);
  await expect.poll(pixel).toEqual([0,255,0,255]);
  await page.getByRole('switch',{name:'Equalize colors'}).click();
  await expect.poll(()=>page.evaluate(()=>window.treatment.equalize)).toBe(true);
  await page.locator('.ant-segmented-item-label').filter({ hasText: /^Original$/ }).click();
  await expect.poll(()=>page.evaluate(()=>window.treatment.limit)).toBe(0);
  await page.getByRole('switch',{name:'Equalize colors'}).click();
  await expect.poll(()=>page.evaluate(()=>window.treatment.equalize)).toBe(false);
  await expect.poll(pixel).toEqual([0,0,255,255]);
  await page.evaluate(() => {
    window.imageBeforeRename = document.querySelector('.ant-image-img');
    window.rowBeforeRename = [...document.querySelectorAll('.ant-list-item')].find(row => row.textContent === 'picture #1');
    window.delayImageReload = true;
  });
  const imageName = page.getByRole('textbox', { name: 'Image file name' });
  await imageName.fill('Renamed image');
  await imageName.press('Enter');
  await expect(page.getByText('Renamed image', { exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('gba-studio:assets-reloaded')));
  assert(await page.evaluate(() => window.rowBeforeRename.isConnected && window.imageBeforeRename.isConnected));
  assert.equal(await page.locator('.ant-spin').count(), 0);
  await expect.poll(pixel).toEqual([0,0,255,255]);
  await expect(imageName).toHaveValue('Renamed image');
  await page.evaluate(()=>window.setView('sprites'));
  await page.getByText('picture #1.png', { exact: true }).click();
  await page.getByRole('button',{name:'Edit Image',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.edits.length)).toBe(3);
  assert.match(await page.evaluate(()=>window.edits[2]),/\/assets\/sprites\/picture%20%231\.png\?sprite=/);
  assert.deepEqual(errors,[]);
  console.log('Images and Sprites: Edit Image forwards source URLs, external edits refresh pixels, and rename keeps the image and library row mounted.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
