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
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.getByRole('menu').getByText('Actor',{exact:true}).click();
 await page.getByRole('menuitem',{name:'Actor Flip',exact:true}).click();
 const fields=page.locator('#fields');
 await expect.poll(()=>page.evaluate(()=>window.selectedEvent.command)).toBe('EVENT_ACTOR_SET_FLIP');
 assert.deepEqual(await page.evaluate(()=>window.selectedEvent.args),{actorId:'__PLAYER__',axis:'horizontal',operation:'enable'});
 await fields.getByRole('combobox',{name:'Axis',exact:true}).press('ArrowDown');
 await page.locator('.ant-select-dropdown:visible').getByText('Vertical',{exact:true}).click();
 await fields.getByRole('combobox',{name:'Action',exact:true}).press('ArrowDown');
 await page.locator('.ant-select-dropdown:visible').getByText('Toggle',{exact:true}).click();
 assert.equal(await page.evaluate(()=>window.selectedEvent.args.axis),'vertical');
 assert.equal(await page.evaluate(()=>window.selectedEvent.args.operation),'toggle');
 for(const [language,label,axis] of [['pt_BR', 'Flip do ator', 'Eixo'], ['es_ES', 'Reflejar actor', 'Eje'], ['fr_FR', 'Retourner l’acteur', 'Axe'], ['ar_SA', 'عكس الشخصية', 'المحور']]) {
  await page.evaluate(language=>{window.setLanguage(language);window.openEvents();},language);
  await page.getByRole('textbox').fill(label);
  await page.getByRole('menuitem',{name:label,exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.selectedEvent.command)).toBe('EVENT_ACTOR_SET_FLIP');
  await expect(fields.getByRole('combobox',{name:axis,exact:true})).toBeVisible();
 }
 assert.deepEqual(errors,[]);
 console.log('Flip editor passed: Actor category, independent axis/action selectors, defaults and translated search in five locales.');
} finally {await browser.close();}
