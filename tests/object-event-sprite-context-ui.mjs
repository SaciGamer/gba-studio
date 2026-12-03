import assert from 'node:assert/strict';
import path from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const frontend=path.resolve('src/renderer/frontend/src');
const ids=['7c13942a-f63f-4cd5-abaa-07cba21d7185','186df7c5-70d8-4e5d-a221-e4fc3850470e','d27140db-635b-4ec8-a65c-a22cb2e5c5f7','ed1ac4d7-cab4-4bea-96d3-b32996a93cbc','60584424-8108-4c99-b946-dc3049d1b158','29467a4b-fca1-4193-92a0-d84be2d3f8e6','1a0dfcec-c257-4157-9d28-e18fb2f0f755','652a148e-e21c-4491-b810-75224b124bfc','f6c4f31a-27b0-49c6-8d99-f895b194e07e','86b9a750-2ea0-4f61-be70-87c02e4b8ee3','c5aa89c3-6cf7-410f-8491-a47f546aef93','3a6a7212-3b7d-4e89-9653-b053d89fbd61'];
const bundle=await build({stdin:{resolveDir:frontend,loader:'tsx',contents:`
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';
import ActorStateEvent from'./components/events/ActorStateEvent';import ActorAnimationEvent from'./components/events/ActorAnimationEvent';import{EventScriptContext}from'./components/events/ActorSpriteContext';
const [sceneId,actorId,triggerId,globalId,sceneSprite,initSprite,localSprite,prefabSprite,prefabId,changeId,eventId,actorInitId]=${JSON.stringify(ids)};
function Harness(){const[config,setConfig]=useState({type:'trigger',phase:'default',target:'__PLAYER__'}),[args,setArgs]=useState({actorId:'__PLAYER__',stateId:''}),[animation,setAnimation]=useState(false);
window.currentConfig=config;window.load=value=>{setConfig(value);setArgs({actorId:value.target,stateId:''});setAnimation(false);};window.animation=()=>{setAnimation(true);setArgs({actorId:config.target,action:'frame',stateId:initSprite,animationId:initSprite,frame:0});};window.args=args;
const change=(target,spriteId,id=changeId)=>({id,command:'EVENT_ACTOR_CHANGE_SPRITE',args:{actorId:target,spriteId}});
const owner={id:actorId,name:'Guard',spriteId:globalId,prefabId};
const scene={id:sceneId,_resourceType:'scene',playerSpriteId:sceneSprite,actors:[owner],triggers:[{id:triggerId}],script:config.phase==='default'||config.phase==='actor-init'?[]:[change('__PLAYER__',initSprite)]};
const prefabs={prefabs:[{id:prefabId,type:'actor',actor:{spriteId:prefabSprite,onInitScript:config.phase==='actor-init'?[change('__SELF__',initSprite,actorInitId)]:[]}}]};
const event={id:eventId,command:animation?'EVENT_ACTOR_SET_ANIMATION':'EVENT_ACTOR_SET_STATE',args};
const roots=config.phase==='local'?[change(config.target,localSprite),event]:config.phase==='comment'?[{...change(config.target,localSprite),args:{...change(config.target,localSprite).args,__comment:true}},event]:[event];
window.testContext={elementSelected:{...scene,playerSpriteId:globalId,actors:[{...owner,spriteId:globalId}]},scenes:[scene],prefabs,settings:{playerSpriteId:globalId},settingUtils:{activeSceneObject:{sceneId,type:config.type,id:config.type==='actor'?actorId:triggerId}},scripts:{scripts:[]},spriteResources:[[globalId,'Global'],[sceneSprite,'Scene'],[initSprite,'Initialized'],[localSprite,'Local'],[prefabSprite,'Prefab']].map(([id,name])=>({id,name,playerAnimationStates:[{id,name:name+' State',animations:[{id,name:name+' Clip',frames:[0]}]}]}))};
return <ConfigProvider theme={{token:{motion:false}}}><I18nProvider language="en_US"><EventScriptContext.Provider value={roots}><div style={{width:380}}>{animation?<ActorAnimationEvent event={event} onValueChange={(_,next)=>setArgs(next)}/>:<ActorStateEvent event={event} onValueChange={(_,next)=>setArgs(next)}/>}</div></EventScriptContext.Provider></I18nProvider></ConfigProvider>;
}createRoot(document.getElementById('root')).render(<Harness/>);`},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',alias:{'@':frontend},define:{'process.env.NODE_ENV':'"production"'},loader:{'.css':'empty'},plugins:[{name:'context',setup(b){b.onResolve({filter:/AppContexts$/},()=>({path:'context',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default()=>window.testContext;',loader:'js'}));}}]});
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const load=async(type,phase,target='__PLAYER__')=>{const config={type,phase,target};await page.evaluate(config=>window.load(config),config);await page.waitForFunction(config=>JSON.stringify(window.currentConfig)===JSON.stringify(config),config);};
 const options=async()=>{await page.getByRole('combobox',{name:'Main state',exact:true}).press('ArrowDown');await page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').first().waitFor();const values=await page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').allTextContents();await page.keyboard.press('Escape');return values;};
 for(const type of ['actor','trigger']){
  await load(type,'default');assert.deepEqual(await options(),['Scene State']);
  await load(type,'scene-init');let values=await options();assert.ok(values.some(value=>value.includes('Initialized State')),JSON.stringify(values));assert.ok(!values.some(value=>value.includes('Global State')));
  await page.evaluate(()=>window.animation());await page.getByRole('combobox',{name:'Animation',exact:true}).press('ArrowDown');await expect(page.locator('.ant-select-dropdown:visible').getByText('Initialized Clip',{exact:true})).toBeVisible();await page.keyboard.press('Escape');
  await load(type,'local');assert.deepEqual(await options(),['Local State']);
  await load(type,'comment');{const values=await options();assert.ok(!values.some(value=>value.includes('Local State')),JSON.stringify(values));}
  const target=type==='actor'?'__SELF__':ids[1];
  await load(type,'default',target);assert.deepEqual(await options(),['Prefab State']);
  await load(type,'actor-init',target);values=await options();assert.ok(values.some(value=>value.includes('Initialized State')),JSON.stringify(values));
  await load(type,'local',target);assert.deepEqual(await options(),['Local State']);
 }
 assert.deepEqual(errors,[]);console.log('Object event sprite context passed: actor/trigger owners, latest scene override, initialization changes, animations, local precedence, comments, prefab sprites and Self.');
}finally{await browser.close();}
