import assert from 'node:assert/strict';
import path from 'node:path';
import express from 'express';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
const frontend=path.resolve('src/renderer/frontend/src');
const ids=['71b96b87-786b-4ef0-a0f7-bb8b39468c1d','f57f94fd-6f20-4227-8e8c-4dbd66854dfb','46a05930-3153-4ed8-8099-a83b3c2509fa','b33d255e-bd5e-4d2b-ac09-21e074a12b77','358b8603-2184-4d21-bfc8-df003f11d03b','5718be15-5b1d-4a12-8797-146d2a88fdb8','de1712cb-4dbb-4b9f-89be-3575c1fab417'];
const bundle=await build({stdin:{resolveDir:frontend,loader:'tsx',contents:`
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import SceneEvent from'./components/events/SceneEvent';
const [painted,composite,empty,tile,front,back,eventId]=${JSON.stringify(ids)};
function Fixture(){const[args,setArgs]=useState({sceneId:painted}),[shift,setShift]=useState(false);window.args=args;window.shift=()=>setShift(true);
const scenes=[{id:painted,name:'Painted',width:240,height:160,gridSize:8,sceneType:'Adventure',backgrounds:[{layerId:0,selectedTilesetId:tile,tileMap:[shift?[-1,0]:[0]]}]},{id:composite,name:'Composite',width:240,height:160,sceneType:'Adventure',backgrounds:[{layerId:3,backgroundId:front},{layerId:0,backgroundId:back}]},{id:empty,name:'Empty',width:240,height:160,backgrounds:[]}];
window.testContext={scenes,elementSelected:scenes[0],backgrounds:[{id:front,filename:'front.svg'},{id:back,filename:'back.svg',hd:true}],settings:{backgroundColorMode:'white'},palettes:{palettes:[]},settingUtils:{localImagePath:location.origin,localImagePathHD:location.origin+'/hd',projectPathFile:'thumbnail-fixture'}};
return <ConfigProvider theme={{token:{motion:false}}}><I18nProvider language="en_US"><div style={{width:380}}><SceneEvent event={{id:eventId,command:'EVENT_CHANGE_SCENE',args}} customTitle={()=>{}} onValueChange={(_,value)=>setArgs(value)}/></div></I18nProvider></ConfigProvider>;
}createRoot(document.getElementById('root')).render(<Fixture/>);`},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',alias:{'@':frontend},loader:{'.png':'dataurl','.css':'empty'},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/AppContexts$/},()=>({path:'context',namespace:'fixture'}));
 b.onResolve({filter:/NumericEventInput$/},()=>({path:'numeric',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},args=>({loader:'tsx',contents:args.path==='context'?'export default()=>window.testContext;':'export default()=>null;'}));
}}]});
const app=express();const requested=[];
app.get('/test.js',(_,r)=>r.type('js').send(bundle.outputFiles[0].text));
app.get(/\.svg$/,(req,r)=>{requested.push(req.path);r.type('svg').send(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><path fill="${req.path.includes('front')?'red':req.path.includes('back')?'green':'blue'}" d="M0 0h${req.path.includes('front')?8:240}v160H0z"/></svg>`);});
app.get('/',(_,r)=>r.type('html').send(`<div id="root"></div><script>window.electronAPI={fetchImages:async folder=>({status:'success',localPath:location.origin,fileImages:folder==='tilesets'?['${ids[3]}.svg']:[]}),readImageBytes:async src=>Array.from(new Uint8Array(await(await fetch(src)).arrayBuffer()))};</script><script src="/test.js"></script>`));
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);
 const image=page.locator('.ant-select-selector [role="img"] img');
 const pixel=(locator,x,y)=>locator.evaluate((img,{x,y})=>{const c=document.createElement('canvas');c.width=240;c.height=160;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);return Array.from(ctx.getImageData(x,y,1,1).data);},{x,y});
 await expect.poll(()=>pixel(image,1,1)).toEqual([0,0,255,255]);
 await page.evaluate(()=>window.shift());await expect.poll(()=>pixel(image,1,1)).toEqual([0,0,0,0]);await expect.poll(()=>pixel(image,9,1)).toEqual([0,0,255,255]);
 await page.getByRole('combobox',{name:'Change Scene'}).press('ArrowDown');const composed=page.locator('.ant-select-dropdown:visible').getByRole('img',{name:'Composite',exact:true}).locator('img');
 await expect.poll(()=>pixel(composed,1,1)).toEqual([255,0,0,255]);await expect.poll(()=>pixel(composed,16,1)).toEqual([0,128,0,255]);
 await page.locator('.ant-select-dropdown:visible').getByText('Composite',{exact:true}).click();assert.equal(await page.evaluate(()=>window.args.sceneId),ids[1]);
 await expect.poll(()=>pixel(image,16,1)).toEqual([0,128,0,255]);assert.ok(requested.includes('/hd/back.svg'));assert.deepEqual(errors,[]);
 console.log('Change Scene thumbnails passed: tile-only scenes, live edits, layer order/transparency, HD assets, selected preview and destination selection.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
