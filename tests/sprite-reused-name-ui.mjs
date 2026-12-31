import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
const frontend = path.resolve('src/renderer/frontend/src');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-sprite-reused-name-'));
const oldId = '026e58dd-9c54-4b5a-8418-a9f114b974a7', newId = 'fa9aa544-dc01-40e8-84f8-1fe6a2b01f97';
const svg = color => `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><path fill="${color}" d="M0 0h16v16H0z"/></svg>`;
fs.writeFileSync(path.join(temporary, 'Old.png'), svg('red'));fs.writeFileSync(path.join(temporary, 'Fresh.png'), svg('blue'));
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import SpriteEditor from'./components/SpriteEditor';
const animation={id:'30bdc600-875a-4a97-bf84-f8bbcb27b1e8',key:'idle',name:'Fresh animation',type:'idle',frames:[],canvasFrames:[{id:'57959da7-66ad-471f-a99b-c037ec290ff5',width:16,height:16,pieces:[]}]};
function Fixture(){const[resources,setResources]=useState([{_resourceType:'sprite',id:'${oldId}',name:'Old',filename:'Old.png',_deleted:true,playerAnimationStates:[]},{_resourceType:'sprite',id:'${newId}',name:'Fresh',filename:'Fresh.png',playerFrameWidth:16,playerFrameHeight:16,playerAnimationStates:[{id:'ccaa8455-4bec-4248-9e88-34513ffb85e5',name:'Fresh state',type:'fixed-direction',animations:[animation]}],playerAnimations:[animation]}]);window.resources=resources;window.context={settings:{playerSpriteId:'${newId}',startDirection:'down'},setSettings:()=>{},spriteResources:resources,setSpriteResources:setResources,userSettingsRef:{current:{}},setUserSettings:()=>{},settingUtils:{projectPathFile:'fixture'}};return <ConfigProvider><App><I18nProvider language="en_US"><SpriteEditor/></I18nProvider></App></ConfigProvider>};createRoot(document.getElementById('root')).render(<Fixture/>);` }, loader: { '.css': 'empty' }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'context', setup(builder) { builder.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ loader: 'js', contents: 'export default()=>window.context;' })); } }] });
const app = express();app.get('/test.js', (_, response) => response.type('js').send(bundle.outputFiles[0].text));
app.get('/:filename.png', (request, response) => response.set('Cache-Control','public,max-age=31536000').type('svg').send(fs.readFileSync(path.join(temporary, request.params.filename + '.png'))));
app.get('/', (_, response) => response.type('html').send(`<html><body style="margin:0"><div id="root" style="height:950px"></div><script>window.files=['Fresh.png'];window.electronAPI={fetchImages:async folder=>({status:'success',localPath:location.origin,fileImages:folder==='sprites'?window.files:[]}),readImageBytes:async source=>Array.from(new Uint8Array(await(await fetch(source,{cache:'no-store'})).arrayBuffer())),renameAsset:async(folder,from,to)=>{const result=await window.renameSpriteSheet(from,to);if(result.status==='success')window.files=window.files.map(file=>file===from?to:file);return result;}};</script><script src="/test.js"></script></body></html>`));
const server = await new Promise(resolve => { const server=app.listen(0,'127.0.0.1',()=>resolve(server)); });const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1400,height:1000}}), errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.exposeFunction('renameSpriteSheet', async(from,to)=>{fs.renameSync(path.join(temporary,from),path.join(temporary,to));return{status:'success',filename:to};});
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByTestId('sprite-sidebar').getByText('Fresh.png', { exact: true }).click();
  await page.getByRole('textbox',{name:'Tile name',exact:true}).waitFor();
  await page.evaluate(()=>new Promise((resolve,reject)=>{const image=new Image();image.onload=resolve;image.onerror=reject;image.src=location.origin+'/Old.png';}));
  fs.unlinkSync(path.join(temporary,'Old.png'));
  const before=await page.evaluate(id=>structuredClone(window.resources.find(resource=>resource.id===id).playerAnimationStates),newId);
  const name=page.getByRole('textbox',{name:'Tile name',exact:true});await name.fill('Old');await name.press('Enter');
  await expect.poll(()=>page.evaluate(id=>window.resources.find(resource=>resource.id===id).filename,newId)).toBe('Old.png');
  const image=page.getByAltText('Original sprite sheet',{exact:true});
  await expect.poll(()=>image.evaluate(node=>{if(!node.complete||!node.naturalWidth)return[];const canvas=document.createElement('canvas');canvas.width=16;canvas.height=16;const context=canvas.getContext('2d');context.drawImage(node,0,0);return Array.from(context.getImageData(0,0,1,1).data);})).toEqual([0,0,255,255]);
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('gba-studio:assets-reloaded')));
  await expect(page.getByText('Old.png',{exact:true})).toHaveCount(1);
  assert.deepEqual(await page.evaluate(id=>window.resources.find(resource=>resource.id===id).playerAnimationStates,newId),before);
  assert.equal(await page.evaluate(id=>window.resources.find(resource=>resource.id===id)._deleted,oldId),true);
  assert.equal(await page.evaluate(()=>window.context.settings.playerSpriteId),newId);
  assert.deepEqual(await page.evaluate(()=>window.resources.filter(resource=>!resource._deleted).map(resource=>resource.id)),[newId]);
  assert.deepEqual(errors,[]);
  console.log('Reused sprite name passed: stale red image rejected, blue replacement shown, new UUID/animations/player reference preserved and old UUID remains deleted.');
} finally {
  await browser.close();await new Promise(resolve=>server.close(resolve));assert.equal(path.dirname(temporary),path.resolve(os.tmpdir()));assert.ok(path.basename(temporary).startsWith('gba-sprite-reused-name-'));fs.rmSync(temporary,{recursive:true,force:true});
}
