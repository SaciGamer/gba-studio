import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import express from 'express';
import { chromium, expect } from '@playwright/test';

const frontend=path.resolve('src/renderer/frontend/src');
const ids=JSON.parse(fs.readFileSync('tools/verification/fixtures/actor-capacity-ids.json','utf8'));
const [bundle,transitionMaskWorker]=await Promise.all([build({stdin:{resolveDir:frontend,loader:'tsx',contents:`
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';import{DndContext}from'@dnd-kit/core';
import{I18nProvider}from'./i18n/I18n';import GameElement from'./components/gameWorld/GameElement';
const ids=${JSON.stringify(ids)};const sceneId=ids[0],spriteId=ids[1],prefabId=ids[2];
const spawn=id=>({id,version:1,command:'EVENT_SPAWN_ACTOR',args:{source:'prefab',prefabId,x:16,y:16}});
window.electronAPI=new Proxy({getCommonFontImages:async()=>({}),
 fetchImages:async folder=>({status:'success',fileImages:folder==='transition-presets'?['xadrez-em-blocos.png']:[],localPath:''}),
 readImageBytes:async()=>{
  const canvas=document.createElement('canvas');canvas.width=240;canvas.height=160;
  const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,240,160);
  context.fillStyle='#000';for(let x=0;x<240;x+=2)context.fillRect(x,0,1,160);
  return (await fetch(canvas.toDataURL())).arrayBuffer();
 },
},{get:(target,key)=>target[key]??(async()=>({status:'success',fileImages:[],images:[],projects:[],sounds:[],localPath:''}))});
function Harness(){
 const[scenes,setScenes]=useState([{id:sceneId,name:'Budget',x:16,y:16,width:240,height:160,gridSize:8,sceneType:'Adventure',backgrounds:[],actors:[],triggers:[],script:[spawn(ids[3]),spawn(ids[4])]}]);
 const[settingUtils,setSettingUtils]=useState({tileEditSceneId:sceneId,tileEditLayerId:4,activeButton:'add',activeSubButton:'Actor',localImagePath:''});
 const scene=scenes[0];window.scenes=scenes;window.replaceScene=changes=>setScenes(previous=>[{...previous[0],...changes}]);
 window.fullScene=()=>setScenes(previous=>[{...previous[0],script:[],actors:ids.slice(5,132).map(id=>({id,spriteId,x:16,y:16,width:16,height:8,anchor:'center'}))}]);
 window.repeated=()=>setScenes(previous=>[{...previous[0],actors:[],script:[{id:ids[3],command:'EVENT_WAIT_FOR_BUTTON',args:{buttons:['A']},children:{then:[spawn(ids[4])]}}]}]);
 window.withEffects=()=>setScenes(previous=>[{...previous[0],actors:[],script:[spawn(ids[3]),
  {id:ids[4],command:'EVENT_DISPLAY_DIALOGUE',args:{text:'ABCDE',waitAction:false}},
  {id:ids[5],command:'EVENT_CHANGE_SCENE',args:{sceneId,transitionMask:'xadrez-em-blocos.png'}},
 ]}]);
 window.context={scenes,setScenes,settingUtils,setSettingUtils,settings:{startSceneId:sceneId,playerSpriteId:spriteId,startX:0,startY:0},setSettings:()=>{},setElementSelected:()=>{},userSettings:{},palettes:{palettes:[]},spriteResources:[{id:spriteId,name:'Hero',filename:'hero.bmp',imageWidth:16,imageHeight:16,playerFrameWidth:16,playerFrameHeight:16}],variables:{variables:[]},prefabs:{prefabs:[{id:prefabId,type:'actor',actor:{id:ids[140],spriteId}}]},scripts:{scripts:[]},backgrounds:[]};
 return <ConfigProvider theme={{token:{motion:false}}}><App><I18nProvider language="pt_BR"><DndContext><GameElement sceneElement={scene} isSelected onSelect={()=>{}} onMoveChangeScenePreview={()=>{}}/></DndContext></I18nProvider></App></ConfigProvider>;
}createRoot(document.getElementById('root')).render(<Harness/>);
`},bundle:true,write:false,platform:'browser',format:'esm',jsx:'automatic',alias:{'@':frontend},loader:{'.png':'dataurl','.jpg':'dataurl','.css':'empty'},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'context',setup(builder){builder.onResolve({filter:/AppContexts$/},()=>({path:'context',namespace:'fixture'}));builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const useAppContexts=()=>window.context;export const useGameElementContexts=useAppContexts;export default useAppContexts;',loader:'js'}));}}]}),build({entryPoints:[path.join(frontend,'utils/transitionMask.worker.ts')],bundle:true,write:false,format:'esm',platform:'browser'})]);
const app=express();app.get('/',(_,response)=>response.type('html').send('<div id="root"></div><script type="module" src="/test.js"></script>'));app.get('/test.js',(_,response)=>response.type('js').send(bundle.outputFiles[0].text));app.get('/transitionMask.worker.ts',(_,response)=>response.type('js').send(transitionMaskWorker.outputFiles[0].text));
const server=await new Promise(resolve=>{const value=app.listen(0,'127.0.0.1',()=>resolve(value));});const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:900,height:650}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(origin);
 await expect(page.getByText('Sprites: 3/128',{exact:true})).toBeVisible();
 await page.evaluate(()=>window.withEffects());
 const effects=page.getByText('Sprites: 28/128',{exact:true});
 await expect(effects).toBeVisible();await effects.focus();
 await expect(page.getByRole('tooltip')).toContainText('Sprites durante a transição · 20');
 await expect(page.getByRole('tooltip')).toContainText('Estimativa de sprites com o diálogo aberto · 6');
 await page.evaluate(()=>window.fullScene());await expect(page.getByText('Sprites: 128/128',{exact:true})).toBeVisible();
 await page.locator('canvas[data-scene-id]').evaluate(canvas=>{
  const rect=canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1,button:0,clientX:rect.left+220,clientY:rect.top+140}));
 });
 await expect.poll(()=>page.evaluate(()=>window.scenes[0].actors.length)).toBe(128);
 const overflow = page.getByText('Sprites: 129/128', { exact: true });
 await expect(overflow).toBeVisible();
 await overflow.focus();
 await expect(page.getByRole('tooltip')).toContainText('Alguns sprites podem não aparecer ou ser exibidos incorretamente no jogo.');
 await page.evaluate(()=>window.repeated());await expect(page.getByText(/^Sprites: ≥\d+\/128$/)).toBeVisible();
 assert.deepEqual(errors,[]);fs.mkdirSync('test-results',{recursive:true});await page.screenshot({path:'test-results/scene-sprite-budget-ui.png'});
 console.log('Scene sprite budget UI passed: event-created sprites, initial player, 128/128 warning, placement beyond the warning and recurring button spawns.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
