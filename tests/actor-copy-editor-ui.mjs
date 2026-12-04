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
 await page.getByRole('menuitem',{name:'Copy Actor Properties',exact:true}).click();
 const fields=page.locator('#fields');
 await expect.poll(()=>page.evaluate(()=>window.selectedEvent.command)).toBe('EVENT_ACTOR_COPY_PROPERTIES');
 await expect(fields.getByRole('combobox',{name:'Source actor',exact:true})).toBeVisible();
 const target=fields.getByRole('combobox',{name:'Destination actor',exact:true});await target.click();
 await page.locator('.ant-select-dropdown:visible').getByText('NPC',{exact:true}).click();
 assert.equal(await page.evaluate(()=>window.selectedEvent.args.actorId),'7adbb437-fcf0-4669-9190-91e5f3f9ec43');
 const selectOption=async(name,option)=>{const input=fields.getByRole('combobox',{name,exact:true});await input.press('ArrowDown');await page.locator('.ant-select-dropdown:visible').getByText(option,{exact:true}).click();await input.press('Escape');};
 const clear=async(name)=>{const input=fields.getByRole('combobox',{name,exact:true});const root=input.locator('xpath=ancestor::div[contains(concat(" ",normalize-space(@class)," ")," ant-select ")][1]');await root.hover();await root.locator('.ant-select-clear').click();};
 await expect(fields.getByRole('combobox',{name:'Animation',exact:true})).toHaveCount(0);
 assert.deepEqual(await page.evaluate(()=>window.selectedEvent.args.properties),[]);
 for(const category of ['Position','Animation','Transformation','Palette','Effects','Display']) await selectOption('Categories to copy',category);
 await selectOption('Invert direction','X (left/right)');
 await selectOption('Invert animation direction','X and Y');
 assert.deepEqual(await page.evaluate(()=>[window.selectedEvent.args.directionInvert,window.selectedEvent.args.animationInvert]),['x','both']);
 await fields.getByRole('switch',{name:'Invert value: Rotation',exact:true}).click();
 await fields.getByRole('switch',{name:'Invert value: Visibility',exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>window.selectedEvent.args.invertedProperties),['rotation','visibility']);
 await clear('Categories to copy');
 await expect(fields.getByRole('combobox',{name:'Animation',exact:true})).toHaveCount(0);
 assert.deepEqual(await page.evaluate(()=>window.selectedEvent.args.properties),[]);
 await selectOption('Categories to copy','Animation');
 await expect(fields.getByRole('combobox',{name:'Animation',exact:true})).toBeVisible();
 await expect(fields.getByRole('combobox',{name:'Transformation',exact:true})).toHaveCount(0);
 await clear('Animation');
 await selectOption('Animation','Frame');await selectOption('Animation','Speed');
 assert.deepEqual(await page.evaluate(()=>window.selectedEvent.args.properties),['animationFrame','animationSpeed']);
 await expect(fields.getByRole('combobox',{name:'Invert animation direction',exact:true})).toHaveCount(0);
 // Existing checkbox events show the active category and preserve legacy inversion.
 await page.evaluate(()=>window.setPreviewEvent({...window.selectedEvent,id:'eab8416f-fcf8-42cc-820f-514bb27b5fc5',args:{sourceActorId:'__PLAYER__',actorId:'__PLAYER__',position:false,direction:false,animation:true,transform:false,priority:false,visibility:false,palette:false,blend:false,invertVertical:true}}));
 await expect(fields.getByRole('combobox',{name:'Animation',exact:true})).toBeVisible();
 await expect(fields.getByRole('combobox',{name:'Position',exact:true})).toHaveCount(0);
 await selectOption('Invert animation direction','X (left/right)');
 assert.deepEqual(await page.evaluate(()=>[window.selectedEvent.args.invertVertical,window.selectedEvent.args.directionInvert,window.selectedEvent.args.animationInvert]),[false,'y','x']);
 await clear('Animation');
 assert.deepEqual(await page.evaluate(()=>window.selectedEvent.args.properties),[]);
 assert.equal(await page.evaluate(()=>window.selectedEvent.args.animation),undefined);
 for(const [language,label,source] of [['pt_BR', 'Copiar propriedades do ator', 'Ator de origem'], ['es_ES', 'Copiar propiedades del actor', 'Actor de origen'], ['fr_FR', 'Copier les propriétés de l’acteur', 'Acteur source'], ['ar_SA', 'نسخ خصائص الشخصية', 'الشخصية المصدر']]) {
  await page.evaluate(language=>{window.setLanguage(language);window.openEvents();},language);
  await page.getByRole('textbox').fill(label);
  await page.getByRole('menuitem',{name:label,exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.selectedEvent.command)).toBe('EVENT_ACTOR_COPY_PROPERTIES');
  await expect(fields.getByRole('combobox',{name:source,exact:true})).toBeVisible();
 }
 assert.deepEqual(errors,[]);
 console.log('Actor copy editor passed: Actor category, both selectors, category-first forms, independent direction/animation axes, per-property inversion, frame/speed without clip, legacy conversion, defaults and translated search/forms in five locales.');
} finally {await browser.close();}
