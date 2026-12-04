import assert from 'node:assert/strict';
import path from 'node:path';
import express from 'express';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const frontend=path.resolve('src/renderer/frontend/src');
const tileId='f8205bb6-7b4f-4e66-a9da-bb5a11ac8193';
const bundle=await build({stdin:{resolveDir:frontend,loader:'tsx',contents:`
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{ConfigProvider}from'antd';
import{I18nProvider}from'./i18n/I18n';import{CurrentBackgroundThumbnail}from'./components/events/BackgroundEvents';
import{EventScriptContext}from'./components/events/ActorSpriteContext';
const event={id:'4152cc9d-4c14-42ba-8755-69cc079559a4',command:'EVENT_BACKGROUND_SET_BLEND',args:{layerId:1}};
const scene={id:'ba285d15-359b-47b0-b501-4b563b509578',_resourceType:'scene',sceneType:'Adventure',width:32,height:16,gridSize:8,actors:[],triggers:[],script:[event],backgrounds:[{layerId:1,backgroundId:null,selectedTilesetId:'${tileId}',tileMap:[[0,1]]}]};
function Fixture(){const[owner,setOwner]=useState(null),[layer,setLayer]=useState(1);window.setOwner=setOwner;window.setLayer=setLayer;
window.context={elementSelected:{...scene,backgrounds:[]},scenes:[scene],backgrounds:[],settings:{},palettes:{palettes:[]},prefabs:{prefabs:[]},
settingUtils:{activeSceneObject:owner?{sceneId:scene.id,type:owner,id:'a1f58b93-fe92-40ce-915c-9b868b844d16'}:null,localImagePath:location.origin,projectPathFile:'fixture'}};
return <ConfigProvider><I18nProvider language="en_US"><EventScriptContext.Provider value={[event]}><CurrentBackgroundThumbnail eventId={event.id} layerId={layer}/></EventScriptContext.Provider></I18nProvider></ConfigProvider>;}
createRoot(document.getElementById('root')).render(<Fixture/>);
`},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',alias:{'@':frontend},loader:{'.css':'empty','.png':'dataurl'},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'context',setup(b){b.onResolve({filter:/AppContexts$/},()=>({path:'context',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default()=>window.context;',loader:'js'}));}}]});
const app=express();app.get('/test.js',(_,r)=>r.type('js').send(bundle.outputFiles[0].text));
app.get('/:file.svg',(_,r)=>r.type('svg').send('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="8"><path fill="red" d="M0 0h8v8H0z"/><path fill="blue" d="M8 0h8v8H8z"/></svg>'));
app.get('/',(_,r)=>r.type('html').send(`<html><div id="root"></div><script>window.electronAPI={fetchImages:async folder=>({status:'success',localPath:location.origin,fileImages:folder==='tilesets'?['${tileId}.svg']:[]}),readImageBytes:async src=>Array.from(new Uint8Array(await(await fetch(src)).arrayBuffer()))};</script><script src="/test.js"></script></html>`));
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto(`http://127.0.0.1:${server.address().port}`);
 const pixel=(x,y)=>page.getByRole('img',{name:'Layer 1',exact:true}).locator('img').evaluate((image,{x,y})=>{const c=document.createElement('canvas');c.width=240;c.height=160;c.getContext('2d').drawImage(image,0,0);return Array.from(c.getContext('2d').getImageData(x,y,1,1).data);},{x,y});
 for(const owner of [null,'trigger','actor']) {
  await page.evaluate(owner=>window.setOwner(owner),owner);
  await expect.poll(()=>pixel(0,0)).toEqual([255,0,0,255]);
  assert.deepEqual(await pixel(8,0),[0,0,255,255]);
  assert.deepEqual(await pixel(16,0),[0,0,0,0]);
  await expect(page.getByRole('img',{name:'Layer 1',exact:true})).toHaveCSS('width','64px');
 }
 await page.evaluate(()=>window.setLayer(0));
 await expect(page.getByText('Empty',{exact:true})).toBeVisible();
 assert.deepEqual(errors,[]);
 console.log('Event mini preview: painted layer without a background image, scene/trigger/actor context, tile pixels, transparency and empty layers passed.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
