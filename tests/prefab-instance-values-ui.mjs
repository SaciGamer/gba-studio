import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const ids = { scene: 'e167cb7c-6f65-46be-bca4-aa17d02d64bd', otherScene: '8e7a8ff0-0113-4587-91b1-808c905856ff', prefab: '0220fad9-cec1-4f1a-8bfa-5a5f5358cdf2', first: 'decd9689-5837-4301-940c-c8d3f0969e8b', second: '14ab609c-69e6-4bb0-be0d-30665b3857b4', independent: '81299c9b-7501-44a1-953f-65c818ca1c58', event: '5c48dc65-4f86-4576-8fd3-f107091d6071' };
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider,Button}from'antd';import{I18nProvider}from'./i18n/I18n';
import{SceneObjectSettingsForm,PrefabSettingsForm}from'./components/RightPanel';
const ids=${JSON.stringify(ids)};
function Harness(){
 const[type,setType]=useState('trigger'),[view,setView]=useState('first'),[scenes,setScenes]=useState([]),[prefabs,setPrefabs]=useState({prefabs:[]}),[language,setLanguage]=useState('en_US');
 const[settingUtils,setSettingUtils]=useState({}),[userSettings,setUserSettings]=useState({});
 const field=type==='actor'?'onInteractScript':'onEnterScript',collection=type==='actor'?'actors':'triggers';
 window.reset=type=>{const field=type==='actor'?'onInteractScript':'onEnterScript',collection=type==='actor'?'actors':'triggers';const event={id:ids.event,command:'EVENT_WAIT',version:1,args:{__name:'Delay',units:'frames',frames:30,time:1}};const object={prefabId:ids.prefab,x:0,y:0,width:16,height:16,enabled:true,[field]:[event]};setType(type);setView('first');setScenes([{id:ids.scene,name:'Scene',_resourceType:'scene',width:240,height:160,actors:[],triggers:[],[collection]:[{...object,id:ids.first,name:'First'},{...object,id:ids.independent,name:'Independent',prefabId:undefined}]},{id:ids.otherScene,name:'Other',_resourceType:'scene',width:240,height:160,actors:[],triggers:[],[collection]:[{...object,id:ids.second,name:'Second'}]}]);setPrefabs({prefabs:[{id:ids.prefab,type,name:'Shared behavior',[type]:{[field]:[event]}}]});setSettingUtils({});};
 window.snapshot={scenes,prefabs,type,settingUtils};window.setView=setView;window.setLanguage=setLanguage;window.setUtils=setSettingUtils;
 window.nest=()=>setPrefabs(previous=>({...previous,prefabs:previous.prefabs.map(prefab=>({...prefab,[type]:{...prefab[type],[field]:[{id:'f5c661de-3fa7-45eb-b36c-c949e616062f',command:'EVENT_IF',version:1,args:{__name:'Condition',left:{kind:'literal',type:'number',value:0},operator:'==',right:{kind:'literal',type:'number',value:0}},children:{then:prefab[type][field],else:[]}}]}}))}));
 const ownerScene=view==='second'?ids.otherScene:ids.scene,objectId=view==='second'?ids.second:ids.first;
 window.context={scenes,setScenes,prefabs,setPrefabs,elementSelected:scenes.find(scene=>scene.id===ownerScene),setElementSelected:()=>{},settingUtils,setSettingUtils,userSettings,setUserSettings,settings:{inputMap:{}},variables:{variables:[]},spriteResources:[],backgrounds:[],palettes:{palettes:[]}};
 return <ConfigProvider theme={{token:{motion:false}}}><App><I18nProvider language={language}><div id="panel" style={{width:340,padding:10}}>{view==='prefab'?(prefabs.prefabs[0]&&<PrefabSettingsForm prefab={prefabs.prefabs[0]} availableSprites={[]} availableTilesets={[]}/>):<SceneObjectSettingsForm key={type+view} sceneId={ownerScene} type={type} objectId={objectId}/>}</div></I18nProvider></App></ConfigProvider>;
}createRoot(document.getElementById('root')).render(<Harness/>);
` }, bundle:true, write:false, platform:'browser', format:'iife', jsx:'automatic', alias:{'@':frontend}, loader:{'.png':'dataurl','.jpg':'dataurl','.css':'empty'}, define:{'process.env.NODE_ENV':'"production"','import.meta.url':'"http://localhost/app.js"'}, plugins:[{name:'fixture',setup(builder){
 builder.onResolve({filter:/AppContexts$/},()=>({path:'context',namespace:'fixture'}));
 builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default()=>window.context;',loader:'js'}));
 builder.onLoad({filter:/components[\\/]RightPanel\.tsx$/},args=>({contents:fs.readFileSync(args.path,'utf8')+'\nexport {SceneObjectSettingsForm,PrefabSettingsForm};',loader:'tsx',resolveDir:path.dirname(args.path)}));
 builder.onLoad({filter:/SelectNewEvent\.tsx$/},()=>({contents:'import React from "react";export default({disabled})=> <button disabled={disabled}>Add event</button>;',loader:'tsx'}));
 builder.onLoad({filter:/glyphPreviewRenderer\.ts$/},()=>({contents:'export const renderGlyphPreview=async()=>undefined;',loader:'ts'}));
 // Load the production event CSS even though unrelated fixture CSS is omitted.
 builder.onLoad({filter:/eventHeaders\.css$/},args=>({contents:`const style=document.createElement('style');style.textContent=${JSON.stringify(fs.readFileSync(args.path,'utf8'))};document.head.appendChild(style);`,loader:'js'}));
 }}] });
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage(),errors=[];page.setDefaultTimeout(7000);page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
 await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const snapshot=()=>page.evaluate(()=>window.snapshot);
 const frames=event=>event.args.frames?.value??event.args.frames;
 const eventInput=()=>page.locator('#panel .ant-collapse-item').filter({has:page.getByText('Delay',{exact:true})}).last().locator('input[role="spinbutton"]').last();
 const openDelay=async()=>{if(!await eventInput().isVisible()) await page.getByText('Delay',{exact:true}).click();};
 const setValue=async value=>{const input=eventInput();await input.fill(String(value));await input.press('Tab');};
 const openActions=()=>page.getByRole('button',{name:'Component actions',exact:true}).click();
 const assertStructureDisabled=async()=>{for(const button of await page.locator('button').and(page.getByRole('button',{name:/Reorder |Event options|Add event/})).all()) await expect(button).toBeDisabled();};
 const assertEventWidth=async()=>{
  const panel=await page.locator('#panel > .ant-layout-content').boundingBox();
  for(const locator of [page.locator('#panel .ant-tabs').first(),page.locator('#panel .gba-event-list').first()]) {
   const bounds=await locator.boundingBox();
   assert.ok(Math.abs(bounds.x-panel.x)<=1 && Math.abs(bounds.width-panel.width)<=1,'Object event tabs and lists must fill the panel width');
  }
 };
 for(const type of ['trigger','actor']) {
  await page.evaluate(type=>window.reset(type),type);
  await expect(page.getByRole('heading',{name:'First',exact:true})).toBeVisible();
  const beforeInspect=JSON.stringify(await snapshot());
  await openDelay();await expect(eventInput()).toBeDisabled();
  await expect(page.locator('fieldset[inert]')).toHaveCount(1);
  await expect(page.locator('fieldset[inert] .ant-input-number')).toHaveClass(/ant-input-number-disabled/);
  await page.getByRole('tab',{name:type==='actor'?'On Init':'On Leave',exact:true}).click();
  await page.getByRole('tab',{name:type==='actor'?'On Interact':'On Enter',exact:true}).click();
  await page.getByText('Delay',{exact:true}).click();await expect(eventInput()).not.toBeVisible();await openDelay();
  assert.equal(JSON.stringify(await snapshot()),beforeInspect,'Inspecting a linked event must not update its data');
  await eventInput().evaluate(element=>{window.lockedInput=element;});
  await assertStructureDisabled();
  if(type==='trigger') await page.screenshot({path:path.join(os.tmpdir(),'gba-prefab-linked-event-disabled.png'),animations:'disabled',fullPage:true});
  await openActions();await page.getByRole('checkbox',{name:'Enable Parameters',exact:true}).check();await page.keyboard.press('Escape');
  await expect(page.locator('fieldset[inert]')).toHaveCount(0);
  await expect(eventInput()).toBeEnabled();
  assert.equal(await eventInput().evaluate(element=>element===window.lockedInput),true,'Enable Parameters must keep the same input node');
  await openDelay();
  await assertEventWidth();
  await expect(eventInput()).toHaveValue('30');
  await assertStructureDisabled();
  await setValue(60);
  const field=type==='actor'?'onInteractScript':'onEnterScript',collection=type==='actor'?'actors':'triggers';
  await expect.poll(async()=>frames((await snapshot()).scenes[0][collection][0][field][0])).toBe(60);
  await openActions();await page.getByRole('checkbox',{name:'Enable Parameters',exact:true}).uncheck();await page.keyboard.press('Escape');
  await expect(eventInput()).toBeDisabled();
  assert.equal(await eventInput().evaluate(element=>element===window.lockedInput),true,'Relocking must keep the same event controls');
  await openActions();await page.getByRole('checkbox',{name:'Enable Parameters',exact:true}).check();await page.keyboard.press('Escape');
  await expect(eventInput()).toBeEnabled();
  let state=await snapshot();assert.equal(frames(state.prefabs.prefabs[0][type][field][0]),30);assert.equal(frames(state.scenes[1][collection][0][field][0]),30);
  assert.ok(state.scenes[0][collection][0].prefabEventOverrides[ids.event]);
  // Editing a sibling in Editable mode propagates to the definition, preserving another instance's arguments.
  await page.evaluate(()=>window.setView('second'));await expect(page.getByRole('heading',{name:'Second',exact:true})).toBeVisible();
  await openActions();await page.getByRole('checkbox',{name:'Editable',exact:true}).check();await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'Event options',exact:true})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Add event',exact:true})).toBeEnabled();
  await openDelay();await expect(eventInput()).toHaveValue('30');await setValue(45);
  await assertEventWidth();
  await expect.poll(async()=>frames((await snapshot()).prefabs.prefabs[0][type][field][0])).toBe(45);
  state=await snapshot();assert.equal(frames(state.scenes[0][collection][0][field][0]),60);assert.equal(frames(state.scenes[1][collection][0][field][0]),45);
  await page.evaluate(()=>window.setView('prefab'));await openDelay();
  await assertEventWidth();
  await expect(eventInput()).toHaveValue('45');await setValue(50);
  await expect.poll(async()=>frames((await snapshot()).scenes[1][collection][0][field][0])).toBe(50);
  assert.equal(frames((await snapshot()).scenes[0][collection][0][field][0]),60,'Editing the prefab also preserves local arguments');
  await page.evaluate(()=>window.setView('first'));await expect(page.getByRole('heading',{name:'First',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Unlink prefab',exact:true}).click();
  await expect(page.getByText('Prefab: Shared behavior',{exact:true})).toHaveCount(0);
  state=await snapshot();assert.equal(state.scenes[0][collection][0].prefabId,undefined);assert.equal(state.scenes[0][collection][0].prefabParametersEnabled,undefined);assert.equal(frames(state.scenes[0][collection][0][field][0]),60);
  await openActions();await expect(page.getByRole('checkbox',{name:'Editable',exact:true})).toHaveCount(0);await expect(page.getByRole('checkbox',{name:'Enable Parameters',exact:true})).toHaveCount(0);await page.keyboard.press('Escape');
  // The default deletion choice unlinks the remaining instance across scenes.
  await page.evaluate(()=>window.setView('prefab'));await page.getByRole('button',{name:'Delete prefab',exact:true}).click();
  await expect(page.getByRole('radio',{name:'Unlink instances and keep their current values',exact:true})).toBeChecked();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal((await snapshot()).prefabs.prefabs.length,1);
  await page.getByRole('button',{name:'Delete prefab',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Delete',exact:true}).click();
  await expect.poll(async()=>(await snapshot()).prefabs.prefabs.length).toBe(0);
  state=await snapshot();assert.equal(state.scenes[1][collection].length,1);assert.equal(state.scenes[1][collection][0].prefabId,undefined);assert.equal(frames(state.scenes[1][collection][0][field][0]),50);
  // Switching a customized instance into Editable must let its new values propagate without reverting to old overrides.
  await page.evaluate(type=>window.reset(type),type);await expect(page.getByRole('heading',{name:'First',exact:true})).toBeVisible();
  await openActions();await page.getByRole('checkbox',{name:'Enable Parameters',exact:true}).check();await page.keyboard.press('Escape');
  await openDelay();await expect(eventInput()).toHaveValue('30');await setValue(60);
  await expect.poll(async()=>frames((await snapshot()).scenes[0][collection][0][field][0])).toBe(60);
  await openActions();await page.getByRole('checkbox',{name:'Editable',exact:true}).check();await page.keyboard.press('Escape');
  await openDelay();await expect(eventInput()).toHaveValue('60');await setValue(70);
  await expect.poll(async()=>frames((await snapshot()).prefabs.prefabs[0][type][field][0])).toBe(70);
  assert.equal(frames((await snapshot()).scenes[0][collection][0][field][0]),70);
  assert.equal(frames((await snapshot()).scenes[1][collection][0][field][0]),70);
  // Explicit deletion removes linked instances across scenes but retains independent objects.
  await page.evaluate(type=>window.reset(type),type);await expect(page.getByRole('heading',{name:'First',exact:true})).toBeVisible();await page.evaluate(()=>window.setView('prefab'));
  await page.evaluate(({type,ids})=>window.setUtils({activeSceneObject:{sceneId:ids.scene,type,id:ids.first},activeTriggerId:type==='trigger'?ids.first:null,pendingPrefabPlacement:ids.prefab}),{type,ids});
  await page.getByRole('button',{name:'Delete prefab',exact:true}).click();await page.getByRole('radio',{name:'Delete all linked instances',exact:true}).check();await page.getByRole('dialog').getByRole('button',{name:'Delete',exact:true}).click();
  await expect.poll(async()=>(await snapshot()).prefabs.prefabs.length).toBe(0);
  state=await snapshot();assert.deepEqual(state.scenes[0][collection].map(item=>item.id),[ids.independent]);assert.equal(state.scenes[1][collection].length,0);
  assert.equal(state.settingUtils.activeSceneObject,null);assert.equal(state.settingUtils.activeTriggerId,null);assert.equal(state.settingUtils.pendingPrefabPlacement,null);
 }
 await page.evaluate(()=>window.reset('trigger'));await expect(page.getByRole('heading',{name:'First',exact:true})).toBeVisible();
 await openActions();await page.getByRole('checkbox',{name:'Enable Parameters',exact:true}).check();await page.keyboard.press('Escape');
 await page.evaluate(()=>window.nest());await page.getByText('Condition',{exact:true}).click();await openDelay();
 await expect(eventInput()).toHaveValue('30');await setValue(90);
 await page.screenshot({path:path.join(os.tmpdir(),'gba-prefab-instance-event-borders.png'),animations:'disabled',fullPage:true});
 await expect.poll(async()=>frames((await snapshot()).scenes[0].triggers[0].onEnterScript[0].children.then[0])).toBe(90);
 assert.equal(frames((await snapshot()).prefabs.prefabs[0].trigger.onEnterScript[0].children.then[0]),30);
 await assertStructureDisabled();
 const beforeDrag=JSON.stringify(await snapshot());
 const nestedHeader=page.locator('[data-reference-event]').filter({hasText:'Delay'}).last();
 const dragBounds=await nestedHeader.boundingBox();
 await page.mouse.move(dragBounds.x+15,dragBounds.y+15);await page.mouse.down();await page.mouse.move(dragBounds.x+100,dragBounds.y-80,{steps:10});
 await expect(page.locator('[data-event-drag-preview]')).toHaveCount(0);await page.mouse.up();
 assert.equal(JSON.stringify(await snapshot()),beforeDrag,'Parameter mode must not move events');
 await page.evaluate(()=>window.reset('trigger'));await expect(page.getByRole('heading',{name:'First',exact:true})).toBeVisible();
 for(const [language,parameters,unlink] of [['en_US','Enable Parameters','Unlink prefab'],['pt_BR','Habilitar parâmetros','Desvincular prefab'],['es_ES','Habilitar parámetros','Desvincular prefab'],['fr_FR','Activer les paramètres','Délier le prefab'],['ar_SA','تمكين المعلمات','إلغاء ربط القالب']]) {
  await page.evaluate(language=>window.setLanguage(language),language);
  await expect(page.locator('#panel').getByRole('button',{name:unlink,exact:true})).toBeVisible();
  await page.locator('#panel .editable-name-title').locator('..').getByRole('button').click();
  await expect(page.getByRole('checkbox',{name:parameters,exact:true})).toBeVisible();
  if(language==='pt_BR') await page.locator('.ant-dropdown:not(.ant-dropdown-hidden)').screenshot({path:path.join(os.tmpdir(),'gba-prefab-instance-options.png'),animations:'disabled'});
  await page.keyboard.press('Escape');
 }
 assert.deepEqual(errors,[]);
 console.log('Prefab UI passed for actors/triggers: parameter-only fields, no structural controls, local values across instances/scenes, Editable propagation, complete Unlink, cancellation and both prefab deletion choices.');
} finally {await browser.close();}
