import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
import path from 'node:path';
const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {App,ConfigProvider} from 'antd';
import {I18nProvider} from './i18n/I18n';import SelectNewEvent from './components/events/SelectNewEvent';import PanelEvents from './components/events/PanelEvents';
window.electronAPI={fetchImages:async()=>({status:'success',fileImages:[]}),listTrackerProjects:async()=>({status:'success',projects:[]}),listProjectSfx:async()=>({status:'success',projects:[]}),getCommonFontImages:async()=>({})};
function Harness(){const [open,setOpen]=useState(true),[event,setEvent]=useState(null),[language,setLanguage]=useState('en_US');window.selectedEvent=event;window.setPreviewEvent=setEvent;window.openEvents=()=>setOpen(true);window.setLanguage=setLanguage;
 window.eventContext={elementSelected:{id:'74e67e71-59bd-49dc-89f0-c6db61c3e532',_resourceType:'scene',sceneType:'Platformer',width:240,height:160,backgrounds:[{layerId:0,backgroundId:'55d22158-ae49-49b5-b935-a6a2e38a99db',x:0,y:0}],actors:[{id:'7adbb437-fcf0-4669-9190-91e5f3f9ec43',name:'NPC'}],triggers:[]},scenes:[{id:'74e67e71-59bd-49dc-89f0-c6db61c3e532'}],variables:{variables:[]},scripts:{scripts:[]},settings:{inputMap:{}},settingUtils:{activeSceneObject:null,localImagePath:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect x="80" y="50" width="80" height="60" fill="red"/></svg>')+'#'},userSettings:{favoriteEvents:[]},spriteResources:[],palettes:{palettes:[]},backgrounds:[{id:'55d22158-ae49-49b5-b935-a6a2e38a99db',filename:'fixture.svg',name:'Fixture'}],setScenes:()=>{},setSettingUtils:()=>{},setElementSelected:()=>{},setUserSettings:()=>{}};
 return <ConfigProvider theme={{token:{motion:false}}}><App><I18nProvider language={language}><SelectNewEvent tabIndex={0} subTabIndex={0} open={open} onOpenChange={setOpen} hideTrigger showFlowButton={false} onEventCreated={setEvent}/>
 <div id="fields" style={{width:380,padding:16}}>{event&&<PanelEvents event={event} onValueChange={(id,args)=>setEvent(previous=>({...previous,args}))}/>}</div></I18nProvider></App></ConfigProvider>;
}createRoot(document.getElementById('root')).render(<Harness/>);
` }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.css': 'empty', '.png': 'dataurl', '.jpg': 'dataurl' }, plugins: [{ name: 'event-test-context', setup(bundler) {
  bundler.onResolve({ filter: /^\.\/glyphPreviewRenderer$/ }, () => ({path:'glyph',namespace:'fixture'}));
  bundler.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
  bundler.onResolve({ filter: /^\.\/FlowEditorManager$/ }, () => ({ path: 'flow', namespace: 'fixture' }));
  bundler.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ loader: 'tsx', contents: args.path === 'glyph' ? 'export function renderGlyphPreview(){} export function clearGlyphPreview(){}' : args.path === 'context' ? 'export default function useAppContexts(){return window.eventContext;}' : 'export default function Flow(){return null;}' }));
} }] });
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage(); const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const fields=page.locator('#fields');
 for(const [category,label,code,field] of [
  ['Actor','Actor Blend','EVENT_ACTOR_SET_BLEND','Participate in blend'],
  ['Scene','Background Blend','EVENT_BACKGROUND_SET_BLEND','Bottom participant'],
  ['Screen','Set Blend Transparency','EVENT_BLEND_ALPHA','Bottom weight (%)'],
 ]) {
  await page.evaluate(()=>window.openEvents());
  await page.getByRole('textbox').fill('');
  await page.getByRole('menu').getByText(category,{exact:true}).click();
  await page.getByRole('menuitem',{name:label,exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.selectedEvent?.command)).toBe(code);
  await expect(fields).toContainText(field);
  if(code==='EVENT_ACTOR_SET_BLEND') {
   await expect(fields.getByRole('combobox',{name:'Actor',exact:true})).toBeVisible();
   await fields.getByRole('switch',{name:field,exact:true}).click();
   assert.equal(await page.evaluate(()=>window.selectedEvent.args.enabled),false);
  } else if(code==='EVENT_BACKGROUND_SET_BLEND') {
   await fields.getByRole('switch',{name:'Top participant',exact:true}).click();
   await fields.getByRole('switch',{name:'Bottom participant',exact:true}).click();
   assert.deepEqual(await page.evaluate(()=>window.selectedEvent.args),{layerId:0,top:true,bottom:false});
  } else {
   await fields.getByRole('spinbutton').nth(1).fill('70');
   await fields.getByRole('spinbutton').nth(1).blur();
   await expect.poll(()=>page.evaluate(()=>window.selectedEvent.args.bottomAlpha)).toBe(70);
  }
 }
 for(const [language,label] of [['pt_BR','Blend do ator'],['es_ES','Mezcla del actor'],['fr_FR','Mélange de l’acteur'],['ar_SA','مزج الشخصية']]) {
  await page.evaluate(language=>{window.setLanguage(language);window.openEvents();},language);
  await page.getByRole('textbox').fill(label);
  await page.getByRole('menuitem',{name:label,exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.selectedEvent.command)).toBe('EVENT_ACTOR_SET_BLEND');
 }
 assert.deepEqual(errors,[]);
 console.log('Blend editor passed: category selection, actor/background switches, independent weights and translated search in five languages.');
} finally {await browser.close();}
