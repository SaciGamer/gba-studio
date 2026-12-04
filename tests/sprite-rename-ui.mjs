import assert from 'node:assert/strict';import path from 'node:path';import express from 'express';import{build}from'esbuild';import{chromium,expect}from'@playwright/test';
const frontend=path.resolve('src/renderer/frontend/src');const js=await build({stdin:{contents:`import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import SpriteEditor from './components/SpriteEditor';function Fixture(){const[resources,setResources]=useState([{id:'01f233b7-f04e-4b1d-973f-d5f118cd4b21',name:'Sheet',filename:'sheet.png',imageWidth:16,imageHeight:32,playerFrameWidth:16,playerFrameHeight:16,playerAnimationStates:[{id:'81bbc23d-e3ba-4cc2-8a05-2f1c99625292',name:'State',type:'fixed-direction',animations:[{id:'idle',name:'Idle',type:'idle',frames:[0,1],canvasFrames:[{id:'d3d8a53b-4307-4e71-8be2-e356a458a952',width:16,height:16,pieces:[]},{id:'140b0609-f397-4ca4-91be-a88b26697212',width:16,height:16,pieces:[{id:'f520b7fe-347b-42dc-9948-1fdadfdd33b7',sourceX:0,sourceY:16,width:16,height:16,x:0,y:0,flipY:true}]}]}]}]}]);window.resources=resources;window.testContext={settings:{playerSpriteId:'01f233b7-f04e-4b1d-973f-d5f118cd4b21',startDirection:'down'},setSettings:()=>{},spriteResources:resources,setSpriteResources:setResources,userSettingsRef:{current:{}},setUserSettings:()=>{},settingUtils:{projectPathFile:'fixture'}};return <ConfigProvider><App><I18nProvider language="en_US"><SpriteEditor/></I18nProvider></App></ConfigProvider>}createRoot(document.getElementById('root')).render(<Fixture/>);`,resolveDir:frontend,loader:'tsx'},loader:{'.css':'empty'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',alias:{'@':frontend},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'context',setup(b){b.onResolve({filter:/AppContexts$/},()=>({path:'ctx',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default ()=>window.testContext;',loader:'js'}));}}]});
const app=express();app.get('/test.js',(_,r)=>r.type('js').send(js.outputFiles[0].text));app.get(['/sheet.png','/Renamed Hero.png','/Hero Final.png'],(_,r)=>r.type('svg').send('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="32"><path fill="red" d="M0 0h16v16H0z"/><path fill="blue" d="M0 16h16v16H0z"/></svg>'));app.get('/',(_,r)=>r.type('html').send(`<html><body style="margin:0"><div id="root" style="height:950px"></div><script>window.electronAPI={fetchImages:async folder=>({status:'success',localPath:location.origin,fileImages:folder==='sprites'?['sheet.png']: []}),readImageBytes:async source=>Array.from(new Uint8Array(await(await fetch(source)).arrayBuffer()))};</script><script src="/test.js"></script></body></html>`));const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:1400,height:1000}});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 await page.getByTestId('sprite-sidebar').getByText('sheet.png', {exact:true}).click();
 const name=page.getByRole('textbox',{name:'Tile name',exact:true});
 await name.waitFor();
 const original=await page.evaluate(()=>structuredClone(window.resources[0]));
 await page.evaluate(()=>{
   window.originalSpriteSidebar=document.querySelector('[data-testid="sprite-sidebar"]');
   window.assetFilename='sheet.png';window.renames=[];
   window.electronAPI.renameAsset=async(folder,previous,next)=>{
     window.renames.push({folder,previous,next});window.assetFilename=next;
     return {status:'success',filename:next};
   };
   window.electronAPI.fetchImages=async folder=>({status:'success',localPath:location.origin,fileImages:folder==='sprites'?[window.assetFilename]: []});
 });
 for(const nextName of ['Renamed Hero','Hero Final']){
   await name.fill(nextName);await name.press('Enter');
   await expect.poll(()=>page.evaluate(()=>window.resources[0].filename)).toBe(nextName+'.png');
   assert.equal(await page.evaluate(()=>window.resources.length),1);
   assert.equal(await page.evaluate(()=>window.resources[0].id),original.id,'rename preserves saved resource identity');
   assert.equal(await page.evaluate(()=>window.testContext.settings.playerSpriteId),original.id,'player reference stays valid');
   assert.deepEqual(await page.evaluate(()=>window.resources[0].playerAnimationStates),original.playerAnimationStates,'rename preserves animation content');
   await page.evaluate(()=>window.dispatchEvent(new CustomEvent('gba-studio:assets-reloaded')));
   await expect(page.getByText(nextName+'.png',{exact:true})).toBeVisible();
   await expect(name).toHaveValue(nextName);
   assert.equal(await page.evaluate(()=>window.resources.length),1,'catalog reload must not create a second resource');
   assert.equal(await page.evaluate(()=>document.querySelector('[data-testid="sprite-sidebar"]')===window.originalSpriteSidebar),true,'Rename and background asset refresh must preserve the mounted editor');
 }
 assert.deepEqual(errors,[]);
 console.log('Sprite rename preserves stable UUID, player reference, animation content and single resource across repeated renames and asset reloads.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
