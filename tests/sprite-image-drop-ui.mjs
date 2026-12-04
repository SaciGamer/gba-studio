import assert from 'node:assert/strict';import path from 'node:path';import express from 'express';import{build}from'esbuild';import{chromium,expect}from'@playwright/test';
const frontend=path.resolve('src/renderer/frontend/src');const js=await build({stdin:{contents:`import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import SpriteEditor from './components/SpriteEditor';function Fixture(){const[resources,setResources]=useState([{id:'sheet',name:'Sheet',filename:'sheet.png',imageWidth:16,imageHeight:32,playerFrameWidth:16,playerFrameHeight:16,playerAnimationStates:[{id:'state',name:'State',type:'fixed-direction',animations:[{id:'idle',name:'Idle',type:'idle',frames:[0,1],canvasFrames:[{id:'d3d8a53b-4307-4e71-8be2-e356a458a952',width:16,height:16,pieces:[]},{id:'140b0609-f397-4ca4-91be-a88b26697212',width:16,height:16,pieces:[{id:'f520b7fe-347b-42dc-9948-1fdadfdd33b7',sourceX:0,sourceY:16,width:16,height:16,x:0,y:0,flipY:true}]}]}]}]}]);window.resources=resources;window.testContext={settings:{playerSpriteId:'sheet',startDirection:'down'},setSettings:()=>{},spriteResources:resources,setSpriteResources:setResources,userSettingsRef:{current:{}},setUserSettings:()=>{},settingUtils:{projectPathFile:'fixture'}};return <ConfigProvider><App><I18nProvider language="en_US"><SpriteEditor/></I18nProvider></App></ConfigProvider>}createRoot(document.getElementById('root')).render(<Fixture/>);`,resolveDir:frontend,loader:'tsx'},loader:{'.css':'empty'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',alias:{'@':frontend},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'context',setup(b){b.onResolve({filter:/AppContexts$/},()=>({path:'ctx',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default ()=>window.testContext;',loader:'js'}));}}]});
const app=express();app.get('/test.js',(_,r)=>r.type('js').send(js.outputFiles[0].text));app.get('/sheet.png',(_,r)=>r.type('svg').send('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="32"><path fill="red" d="M0 0h16v16H0z"/><path fill="blue" d="M0 16h16v16H0z"/></svg>'));app.get('/',(_,r)=>r.type('html').send(`<html><body style="margin:0"><div id="root" style="height:950px"></div><script>window.electronAPI={fetchImages:async folder=>({status:'success',localPath:location.origin,fileImages:folder==='sprites'?['sheet.png']: []}),readImageBytes:async source=>Array.from(new Uint8Array(await(await fetch(source)).arrayBuffer()))};</script><script src="/test.js"></script></body></html>`));const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const browser=await chromium.launch({headless:true});
try {
 const page = await browser.newPage({viewport:{width:1400,height:1000}});
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.getByTestId('sprite-sidebar').waitFor();
 await page.evaluate(() => {
   window.imports = [];
   window.electronAPI.getPathForFile = file => 'C:/images/'+file.name;
   window.electronAPI.importDroppedAssets = async (kind, files) => {
     window.imports.push({kind, files});
     return {status:'success',files:[]};
   };
 });
 async function drop(target, internal = false) {
   const transfer = await page.evaluateHandle(internal => {
     const data = new DataTransfer();
     if (internal) data.setData('application/x-gba-studio-asset-path','C:/assets/hero.png');
     else data.items.add(new File(['image'], 'hero.png', {type:'image/png'}));
     return data;
   }, internal);
   await target.dispatchEvent('dragenter', {dataTransfer:transfer});
   await expect(page.getByText('Drop a sprite image here', {exact:true})).toBeVisible();
   const center = await page.getByTestId('sprite-center-view').boundingBox();
   const bounds = await page.getByText('Drop a sprite image here', {exact:true}).locator('..').boundingBox();
   assert.ok(bounds.x >= center.x && bounds.y >= center.y && bounds.x + bounds.width <= center.x + center.width && bounds.y + bounds.height <= center.y + center.height, 'drop overlay stays inside the center view');
   await page.getByText('Drop a sprite image here', {exact:true}).locator('..').dispatchEvent('drop', {dataTransfer:transfer});
   const overlay = await page.getByText('Drop a sprite image here', {exact:true}).count();
   assert.equal(overlay, 0, 'drop clears the center overlay');
   assert.ok(center.width > 0);
   await transfer.dispose();
 }
 const rejected = await page.evaluateHandle(() => {
   const data = new DataTransfer();
   data.items.add(new File(['image'], 'outside.png', {type:'image/png'}));
   return data;
 });
 await page.getByTestId('sprite-sidebar').dispatchEvent('dragenter', {dataTransfer:rejected});
 await expect(page.getByText('Drop a sprite image here', {exact:true})).toHaveCount(0);
 await page.getByTestId('sprite-sidebar').dispatchEvent('drop', {dataTransfer:rejected});
 assert.equal(await page.evaluate(() => window.imports.length), 0);
 await rejected.dispose();
 await drop(page.getByTestId('sprite-center-view'));
 await expect.poll(() => page.evaluate(() => window.imports.length)).toBe(1);
 await drop(page.getByTestId('sprite-center-view'), true);
 await expect.poll(() => page.evaluate(() => window.imports.length)).toBe(2);
 // Simulate a project with no sprite assets; the empty editor must accept imports.
 await page.evaluate(() => {
   window.electronAPI.fetchImages = async () => ({status:'success',localPath:location.origin,fileImages:[]});
   window.dispatchEvent(new CustomEvent('gba-studio:assets-reloaded'));
 });
 await expect(page.getByText('PREVIEW', {exact:true})).toHaveCount(0);
 await drop(page.getByTestId('sprite-center-view'));
 await expect.poll(() => page.evaluate(() => window.imports.length)).toBe(3);
 assert.deepEqual(await page.evaluate(() => window.imports), [
   {kind:'sprites',files:['C:/images/hero.png']},
   {kind:'sprites',files:['C:/assets/hero.png']},
   {kind:'sprites',files:['C:/images/hero.png']},
 ]);
 await page.evaluate(() => {
   window.electronAPI.fetchImages = async () => ({
     status: 'success', localPath: location.origin, fileImages: ['sheet.png']
   });
   window.dispatchEvent(new CustomEvent('gba-studio:assets-reloaded'));
 });
 const sidebar = page.getByTestId('sprite-sidebar');
 await expect(sidebar.locator('.ant-divider')).toHaveText(['Sprites', 'Avatars', 'Emotes', 'UI Elements']);
 for (const [label, folder] of [['Emotes', 'emotes'], ['Avatars', 'avatars'], ['UI Elements', 'ui']]) {
   await expect(sidebar.getByText(label, { exact: true })).toBeVisible();
   await sidebar.locator(`[data-sprite-folder="${folder}"]`).getByText('sheet.png', { exact: true }).click();
   await expect.poll(() => page.evaluate(folder => window.resources.find(sprite => sprite.sourceFolder === folder)?.filename, folder)).toBe('sheet.png');
   const type = page.getByRole('combobox', { name: 'Animation Type' });
   await type.press('ArrowDown');
   const types = page.locator('.ant-select-dropdown:visible');
   await expect(types.getByText('Fixed Direction', { exact: true })).toBeVisible();
   await expect(types.getByText(/\+ Movement/i)).toHaveCount(0);
   if (folder === 'ui') {
     await expect(types.locator('.ant-select-item-option')).toHaveCount(1);
     await expect(page.getByRole('checkbox', { name: /flip 'right'/i })).toBeDisabled();
   }
   await type.press('Escape');
 }
 assert.equal(await page.evaluate(() => new Set(window.resources.filter(sprite => sprite.filename === 'sheet.png').map(sprite => sprite.id)).size), 4);
 console.log('Sprite imports accept file and library drops only in the center view, including an empty project.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
