import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
const frontend=path.resolve('src/renderer/frontend/src');
const ids=['39050263-b35f-4eca-895d-b651d1548cf6','3d484785-289d-41f4-a583-4e5de69f1b20','d12a5a36-2f98-4452-a766-e8993dbaad1b','17ca1735-90c4-41cd-ab96-52a838d67683','33fb2eb1-fe85-43c7-aae5-e08b435118d8','c27733b7-de16-4f83-ab4a-d381969428dd','7e17015d-fba1-4058-a95b-144a8cf3ed62','1484d26a-e986-4d18-aa61-91d290a09b75'];
const bundle=await build({stdin:{resolveDir:frontend,loader:'tsx',contents:`
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';
import{I18nProvider}from'./i18n/I18n';import SelectNewEvent from './components/events/SelectNewEvent';import PanelEvents from './components/events/PanelEvents';import{EventScriptContext}from'./components/events/ActorSpriteContext';
const [sceneId,oldId,newId,npc,changeId,stateId,oldState,newState]=${JSON.stringify(ids)};
window.electronAPI={fetchImages:async()=>({status:'success',fileImages:[]}),listTrackerProjects:async()=>({status:'success',projects:[]}),listProjectSfx:async()=>({status:'success',projects:[]}),getCommonFontImages:async()=>({})};
function Harness(){const[open,setOpen]=useState(true),[event,setEvent]=useState(null),[language,setLanguage]=useState('en_US'),[order,setOrder]=useState('before');window.selectedEvent=event;window.setEvent=setEvent;window.setOrder=setOrder;window.setLanguage=setLanguage;window.openEvents=()=>setOpen(true);
const change={id:changeId,command:'EVENT_ACTOR_CHANGE_SPRITE',args:{actorId:'__PLAYER__',spriteId:newId,__comment:order==='comment'}};
const events=order==='after'?[event,change]:[change,event];
window.eventContext={elementSelected:{id:sceneId,_resourceType:'scene',sceneType:'Top Down',width:240,height:160,actors:[{id:npc,name:'Guard',spriteId:oldId}],backgrounds:[],triggers:[]},scenes:[{id:sceneId}],variables:{variables:[]},scripts:{scripts:[]},settings:{inputMap:{},playerSpriteId:oldId},settingUtils:{activeSceneObject:null},userSettings:{favoriteEvents:[]},spriteResources:[{id:oldId,name:'Hero',playerAnimationStates:[{id:oldState,name:'Original',animations:[{id:oldState,name:'Original idle',frames:[0]}]}]},{id:newId,name:'Armored Hero',playerAnimationStates:[{id:newState,name:'Armored',animations:[{id:newState,name:'Armored idle',frames:[0,1]}]}]}],palettes:{palettes:[]},backgrounds:[],setScenes:()=>{},setSettingUtils:()=>{},setElementSelected:()=>{},setUserSettings:()=>{}};
return <ConfigProvider theme={{token:{motion:false}}}><App><I18nProvider language={language}><SelectNewEvent tabIndex={0} subTabIndex={0} open={open} onOpenChange={setOpen} hideTrigger showFlowButton={false} onEventCreated={setEvent}/><EventScriptContext.Provider value={events.filter(Boolean)}><div id="fields" style={{width:380,padding:16}}>{event&&<PanelEvents event={event} onValueChange={(_,args)=>setEvent(previous=>({...previous,args}))}/>}</div></EventScriptContext.Provider></I18nProvider></App></ConfigProvider>;
}createRoot(document.getElementById('root')).render(<Harness/>);`},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',alias:{'@':frontend},define:{'process.env.NODE_ENV':'"production"'},loader:{'.css':'empty','.png':'dataurl','.jpg':'dataurl'},plugins:[{name:'context',setup(b){
 b.onResolve({filter:/^\.\/glyphPreviewRenderer$/},()=>({path:'glyph',namespace:'fixture'}));b.onResolve({filter:/AppContexts$/},()=>({path:'context',namespace:'fixture'}));b.onResolve({filter:/^\.\/FlowEditorManager$/},()=>({path:'flow',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},args=>({loader:'tsx',contents:args.path==='glyph'?'export function renderGlyphPreview(){} export function clearGlyphPreview(){}':args.path==='context'?'export default()=>window.eventContext;':'export default()=>null;'}));
}}]});
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.getByRole('menu').getByText('Actor',{exact:true}).click();await page.getByRole('menuitem',{name:'Change Actor Sprite',exact:true}).click();
 await expect(page.getByRole('combobox',{name:'Sprite',exact:true})).toBeVisible();assert.deepEqual(await page.evaluate(()=>window.selectedEvent.args),{actorId:'',spriteId:''});
 await page.evaluate(()=>window.openEvents());
 await page.getByRole('textbox').fill('Change Actor Palette');
 await page.getByRole('menuitem',{name:'Change Actor Palette',exact:true}).click();
 const paletteField=page.getByRole('combobox',{name:'Palette',exact:true});
 await expect(paletteField).toBeVisible();
 await paletteField.press('ArrowDown');
 await page.locator('.ant-select-dropdown:visible').getByText('GBA Classic',{exact:true}).click();
 assert.equal(await page.evaluate(()=>window.selectedEvent.args.paletteId),'preset-gba');
 await page.evaluate(()=>{window.setLanguage('pt_BR');window.openEvents();});
 await page.getByRole('textbox').fill('Trocar paleta do ator');
 await page.getByRole('menuitem',{name:'Trocar paleta do ator',exact:true}).click();
 await expect(page.getByRole('combobox',{name:'Paleta',exact:true})).toBeVisible();
 await page.evaluate(()=>window.setLanguage('en_US'));
 const setState=async(actorId='__PLAYER__')=>page.evaluate(({ids,actorId})=>window.setEvent({id:ids[5],command:'EVENT_ACTOR_SET_STATE',args:{actorId,stateId:''}}),{ids,actorId});
 const options=async(label)=>{await page.getByRole('combobox',{name:label,exact:true}).press('ArrowDown');return page.locator('.ant-select-dropdown:visible');};
 await setState();let dropdown=await options('Main state');await expect(dropdown.getByText('Armored',{exact:true})).toBeVisible();await expect(dropdown.getByText('Original',{exact:true})).toHaveCount(0);await dropdown.getByText('Armored',{exact:true}).click();assert.equal(await page.evaluate(()=>window.selectedEvent.args.stateId),ids[7]);
 await page.evaluate(()=>window.setOrder('after'));await expect(page.getByText('This state is unavailable in the sprite at this point in the script. Select a state again.')).toBeVisible();
 dropdown=await options('Main state');await expect(dropdown.getByText('Original',{exact:true})).toBeVisible();await page.keyboard.press('Escape');
 await page.evaluate(()=>window.setOrder('comment'));await setState();dropdown=await options('Main state');await expect(dropdown.getByText('Original',{exact:true})).toBeVisible();await page.keyboard.press('Escape');
 await page.evaluate(()=>window.setOrder('before'));await setState(ids[3]);dropdown=await options('Main state');await expect(dropdown.getByText('Original',{exact:true})).toBeVisible();await expect(dropdown.getByText('Armored',{exact:true})).toHaveCount(0);await page.keyboard.press('Escape');
 await page.evaluate(ids=>window.setEvent({id:ids[5],command:'EVENT_ACTOR_SET_ANIMATION',args:{actorId:'__PLAYER__',action:'frame',stateId:ids[7],animationId:ids[7],frame:0}}),ids);
 dropdown=await options('Animation');await expect(dropdown.getByText('Armored idle',{exact:true})).toBeVisible();await page.keyboard.press('Escape');
 for(const[language,label]of[['pt_BR','Trocar sprite do ator'],['es_ES','Cambiar sprite del actor'],['fr_FR','Changer le sprite de l’acteur'],['ar_SA','تغيير صورة الشخصية']]){await page.evaluate(language=>{window.setLanguage(language);window.openEvents();},language);await page.getByRole('textbox').fill(label);await page.getByRole('menuitem',{name:label,exact:true}).click();await expect.poll(()=>page.evaluate(()=>window.selectedEvent.command)).toBe('EVENT_ACTOR_CHANGE_SPRITE');}
 assert.deepEqual(errors,[]);console.log('Change sprite UI: Actor picker and translated search, registered form, effective player states/animations, reordering, stale selections, comments and actor isolation passed.');
}finally{await browser.close();}
