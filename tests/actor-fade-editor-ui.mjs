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
 window.eventContext={elementSelected:{id:'d181ed2c-a61c-43f7-ac43-347501d83b44',_resourceType:'scene',sceneType:'Platformer',width:240,height:160,backgrounds:[{layerId:0,backgroundId:'3739f67d-53be-4e72-a696-c30007f344d6',x:0,y:0}],actors:[{id:'7544208c-7e34-48bb-83c5-90894f13713a',name:'NPC'}],triggers:[]},scenes:[{id:'d181ed2c-a61c-43f7-ac43-347501d83b44'}],variables:{variables:[]},scripts:{scripts:[]},settings:{inputMap:{}},settingUtils:{activeSceneObject:null,localImagePath:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect x="80" y="50" width="80" height="60" fill="red"/></svg>')+'#'},userSettings:{favoriteEvents:[]},spriteResources:[],palettes:{palettes:[]},backgrounds:[{id:'3739f67d-53be-4e72-a696-c30007f344d6',filename:'fixture.svg',name:'Fixture'}],setScenes:()=>{},setSettingUtils:()=>{},setElementSelected:()=>{},setUserSettings:()=>{}};
 return <ConfigProvider theme={{token:{motion:false}}}><App><I18nProvider language={language}><SelectNewEvent tabIndex={0} subTabIndex={0} open={open} onOpenChange={setOpen} hideTrigger showFlowButton={false} onEventCreated={setEvent}/>
 <div id="fields" style={{width:380,padding:16}}>{event&&<PanelEvents event={event} onValueChange={(id,args)=>setEvent(previous=>({...previous,args}))}/>}</div></I18nProvider></App></ConfigProvider>;
}createRoot(document.getElementById('root')).render(<Harness/>);
` }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.css': 'empty', '.png': 'dataurl', '.jpg': 'dataurl' }, plugins: [{ name: 'event-test-context', setup(bundler) {
  bundler.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
  bundler.onResolve({ filter: /glyphPreviewRenderer$/ }, () => ({ path: 'glyphs', namespace: 'fixture' }));
  bundler.onResolve({ filter: /^\.\/FlowEditorManager$/ }, () => ({ path: 'flow', namespace: 'fixture' }));
  bundler.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ loader: 'tsx', contents: args.path === 'glyphs' ? 'export const renderGlyphPreview=async()=>()=>{};' : args.path === 'context' ? 'export default function useAppContexts(){return window.eventContext;}' : 'export default function Flow(){return null;}' }));
} }] });
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage();page.setDefaultTimeout(8000);const errors=[];
 page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
 await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const fields=page.locator('#fields');
 for(const [label,code] of [['Fade In Actor','EVENT_ACTOR_FADE_IN'],['Fade Out Actor','EVENT_ACTOR_FADE_OUT']]) {
  if(code==='EVENT_ACTOR_FADE_IN') await page.getByText('Actor',{exact:true}).click();
  else {await page.evaluate(()=>window.openEvents());await page.getByRole('textbox').fill(label);}
  await page.getByRole('menuitem',{name:label,exact:true}).click();
  assert.equal(await page.evaluate(()=>window.selectedEvent.command),code);
  assert.equal(await page.evaluate(()=>window.selectedEvent.version),1);
  assert.deepEqual(await page.evaluate(()=>window.selectedEvent.args),{actorId:'__PLAYER__',durationFrames:60});
  const duration=fields.getByRole('spinbutton').first();
  await expect(duration).toHaveValue('60');await duration.fill('30');await duration.press('Tab');
  assert.equal(await page.evaluate(()=>window.selectedEvent.args.durationFrames),30);
  await fields.getByRole('combobox').first().press('ArrowDown');
  await page.locator('.ant-select-dropdown:visible').getByText('NPC',{exact:true}).click();
  assert.equal(await page.evaluate(()=>window.selectedEvent.args.actorId),'7544208c-7e34-48bb-83c5-90894f13713a');
  await expect(fields).toContainText('Scene transitions take priority');
 }
 await page.evaluate(()=>{window.setLanguage('pt_BR');window.openEvents();});
 await page.getByRole('textbox').fill('Fade in do ator');
 await page.getByRole('menuitem',{name:'Fade in do ator',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.selectedEvent.command),'EVENT_ACTOR_FADE_IN');
 assert.deepEqual(errors,[]);
 console.log('Actor fades: Actor/Animation menu, localized search, schema 1 defaults, target and duration controls passed.');
}finally{await browser.close();}
