import assert from 'node:assert/strict';import path from 'node:path';import express from 'express';import {build} from 'esbuild';import {chromium,expect} from '@playwright/test';
const frontend=path.resolve('src/renderer/frontend/src');
const bundle = await build({
  stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import SelectNewEvent from './components/events/SelectNewEvent';import{copyEvent}from'./components/events/eventClipboard';
const sceneId='99cd291c-f26c-4d43-95a8-baee06010c59', actorId='4e95293e-ac49-46b7-bf1c-d6cd2d50fa32', triggerId='a4f233c5-14c9-4943-a005-99a072c2a510', scriptId='5db083b1-be42-4380-8838-920ec6c8f1c8', loopId='68c2c954-fd4b-430e-a6a8-811c88450932';
function Fixture(){const[mode,setMode]=useState('scene');const[lists,setLists]=useState({scene:[],actor:[],trigger:[],script:[],loop:[]});const[language,setLanguage]=useState('en_US');window.pasteMode=setMode;window.pasteLists=lists;window.pasteLanguage=setLanguage;window.copyTestEvent=copyEvent;
const scene={id:sceneId,_resourceType:'scene',actors:[{id:actorId,name:'Actor'}],triggers:[{id:triggerId,name:'Trigger'}],script:lists.scene};
window.eventContext={elementSelected:mode==='script'?{id:scriptId,_resourceType:'script'}:scene,settingUtils:{activeSceneObject:mode==='actor'?{sceneId,type:'actor',id:actorId}:mode==='trigger'?{sceneId,type:'trigger',id:triggerId}:null},scenes:[scene],scripts:{scripts:[]},variables:{variables:[]},userSettings:{favoriteEvents:[]},setUserSettings:()=>{},setSettingUtils:()=>{},setScenes:()=>{},setElementSelected:next=>setLists(prev=>({...prev,scene:next.script}))};
const loop={id:loopId,version:1,command:'EVENT_WHILE',children:{then:lists.loop}};
return <ConfigProvider><I18nProvider language={language}><div style={{width:300}}><SelectNewEvent key={mode} compact={mode!=='scene'} tabIndex="1" showFlowButton={mode==='scene'} {...(mode==='scene'?{}:{onEventCreated:event=>setLists(prev=>({...prev,[mode]:[...prev[mode],event]}))})} {...(mode==='loop'?{pasteDestination:{events:[loop],destination:{parentId:loopId,branch:'then'}}}:{})}/></div></I18nProvider></ConfigProvider>}
createRoot(document.getElementById('root')).render(<Fixture/>);` }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
  alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.css': 'empty', '.png': 'dataurl', '.jpg': 'dataurl' },
  plugins: [{ name: 'isolated-event-forms', setup(build) {
    build.onResolve({ filter: /providers\/contexts\/AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
    build.onResolve({ filter: /^\.\/PanelEvents$|^\.\/FlowEditorManager$/ }, args => ({ path: args.path, namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ loader: 'tsx', resolveDir: frontend, contents: args.path === 'context'
      ? 'export default function useAppContexts(){return window.eventContext;}'
      : args.path.includes('PanelEvents') ? 'export default function Panel(){return <div style={{height:90}}>Event fields</div>;}'
        : 'export default function Flow(){return null;}' }));
  } }],
});

const app=express();app.get('/app.js',(_,res)=>res.type('js').send(bundle.outputFiles[0].text));app.get('/',(_,res)=>res.send('<div id="root"></div><script src="/app.js"></script>'));const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const browser=await chromium.launch({headless:true});
try{const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);const paste=()=>page.getByRole('button',{name:'Paste Event',exact:true});await expect(page.getByRole('button',{name:/Add Event/})).toBeVisible();await expect(paste()).toHaveCount(0);
const addEventStyle = () => page.getByRole('button', { name: /Add Event/ }).evaluate(button => {
  const { backgroundColor, borderColor, color, height } = getComputedStyle(button);
  return { backgroundColor, borderColor, color, height };
});
const rootButtonStyle = await addEventStyle();
await page.evaluate(() => window.pasteMode('loop'));
await expect.poll(addEventStyle).toEqual(rootButtonStyle);
await page.evaluate(() => window.pasteMode('scene'));
const source={id:'7baed7c4-9f81-4e13-a388-10787c753ccc',version:1,command:'EVENT_IF',args:{__name:'Copied condition'},children:{then:[{id:'c6f45812-942b-4dbb-98e5-b57b407bd992',version:1,command:'EVENT_WAIT',args:{frames:12}}],else:[]}};
await page.evaluate(event=>window.copyTestEvent(event),source);
await expect(paste()).toBeVisible();const addBounds=await page.getByRole('button',{name:/Add Event/}).boundingBox(),pasteBounds=await paste().boundingBox();assert.equal(addBounds.y,pasteBounds.y);assert.ok(pasteBounds.x>=addBounds.x+addBounds.width);assert.ok(pasteBounds.x+pasteBounds.width<=308,'paste fits beside Add Event in a narrow panel');
for(const mode of ['scene','actor','trigger','script']){await page.evaluate(mode=>window.pasteMode(mode),mode);await expect(paste()).toBeVisible();await expect(paste()).toBeEnabled();await paste().click();await expect.poll(()=>page.evaluate(mode=>window.pasteLists[mode].length,mode)).toBe(1);const result=await page.evaluate(mode=>window.pasteLists[mode][0],mode);assert.equal(result.command,source.command);assert.equal(result.children.then[0].args.frames,12);assert.notEqual(result.id,source.id);assert.notEqual(result.children.then[0].id,source.children.then[0].id);assert.match(result.id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);}
await paste().click();await expect.poll(()=>page.evaluate(()=>window.pasteLists.script.length)).toBe(2);assert.notEqual(...await page.evaluate(()=>window.pasteLists.script.map(event=>event.id)));
await page.evaluate(()=>window.copyTestEvent({id:'bba2c018-d1c9-41fc-9d35-9d9f80f19c92',version:1,command:'EVENT_BREAK'}));await expect(paste()).toBeDisabled();await page.evaluate(()=>window.pasteMode('loop'));await expect(paste()).toBeEnabled();await paste().click();await expect.poll(()=>page.evaluate(()=>window.pasteLists.loop.length)).toBe(1);
await page.evaluate(()=>{window.pasteMode('script');window.copyTestEvent({id:'89105b36-657d-48d9-8c42-a3798979adca',version:1,command:'EVENT_ACTOR_SET_POSITION',args:{actorId:'e0631bcb-3de4-4dc5-90a8-2d08af3eb5ae',x:1,y:1}});});await expect(paste()).toBeEnabled();await paste().click();const repaired=await page.evaluate(()=>window.pasteLists.script.at(-1));assert.equal(repaired.args.actorId,undefined);assert.ok(repaired.args.__referenceWarnings.actorId);
await page.evaluate(()=>window.pasteLanguage('pt_BR'));await expect(page.getByRole('button',{name:'Colar evento',exact:true})).toBeVisible();await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'Colar evento',exact:true})).toHaveCount(0);
console.log('Paste beside Add Event passed: empty scene/actor/trigger/script lists, independent nested UUIDs, repeated paste, loop restrictions, localization and Escape clearing.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
