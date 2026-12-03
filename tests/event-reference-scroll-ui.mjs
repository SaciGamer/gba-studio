import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState} from 'react';import{createRoot}from'react-dom/client';
import{ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';
import CollapseEventManager from './components/events/CollapseEventManager';
import {insertEvent} from './components/events/eventTree';
const loopId='90d611bd-fcf9-41fb-8772-e1b72176fb74',textId='7c13a142-0bc5-482e-98f1-41f7fe74e57e';
function Harness(){
 const[request,setRequest]=useState(1),[events,setEvents]=useState([
  {id:loopId,version:1,command:'EVENT_FOR',args:{__collapse:true,start:0,end:3,step:1},children:{then:[]}},
  {id:textId,version:1,command:'EVENT_UI_SET_TEXT',args:{__collapse:true,text:'Hello'}}
 ]);
 window.events=events;window.navigateAgain=()=>setRequest(value=>value+1);
 window.moveText=()=>setEvents(previous=>insertEvent(previous,previous[1],{parentId:loopId,branch:'then'},true));
 window.context={elementSelected:{id:'20232381-3b6d-4b93-978a-cb2119a546c9',_resourceType:'scene',actors:[]},
 settingUtils:{referenceTarget:{requestId:request,eventId:loopId}},scenes:[],variables:{variables:[]},
 userSettings:{favoriteEvents:[]},setUserSettings:()=>{},setSettingUtils:()=>{},setScenes:()=>{},setElementSelected:()=>{}};
 return <ConfigProvider theme={{token:{motion:false}}}><I18nProvider language="en_US">
 <div data-testid="scroll" style={{height:450,width:480,overflow:'auto'}}><div style={{height:650}}/>
 <CollapseEventManager scripts={events} onScriptsChange={setEvents}/><div style={{height:1200}}/></div>
 </I18nProvider></ConfigProvider>;
}createRoot(document.getElementById('root')).render(<Harness/>);
` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic',
alias: { '@': frontend }, loader: { '.css': 'empty', '.png': 'dataurl', '.jpg': 'dataurl' }, define: { 'process.env.NODE_ENV': '"production"' },
plugins: [{ name: 'fixture', setup(builder) {
 builder.onResolve({filter:/AppContexts$/},()=>({path:'context',namespace:'fixture'}));
 builder.onResolve({filter:/^\.\/PanelEvents$|^\.\/FlowEditorManager$/},args=>({path:args.path,namespace:'fixture'}));
 builder.onLoad({filter:/.*/,namespace:'fixture'},({path})=>({loader:'tsx',resolveDir:frontend,contents:path==='context'
  ? 'export default()=>window.context;'
  : path.includes('PanelEvents') ? 'export default()=> <div style={{height:150}}>Event fields</div>;'
  : 'export default()=>null;'}));
}}] });
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.setContent('<div id="root"></div>');
 await page.evaluate(()=>{window.scrollCalls=0;const original=Element.prototype.scrollIntoView;Element.prototype.scrollIntoView=function(...args){window.scrollCalls++;return original.apply(this,args);};});
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 await expect.poll(()=>page.evaluate(()=>window.scrollCalls)).toBe(1);
 const scroll=page.getByTestId('scroll');
 // Moving the text into the loop changes the script tree, as a drop does.
 await page.evaluate(()=>window.moveText());
 const textId='7c13a142-0bc5-482e-98f1-41f7fe74e57e';
 const text=page.locator('[data-reference-event="'+textId+'"]');
 const header=text.locator('xpath=ancestor::*[contains(@class,"ant-collapse-header")][1]');
 await scroll.evaluate(element=>element.scrollTop=850);
 await header.hover();
 await page.waitForTimeout(800);
 assert.equal(await page.evaluate(()=>window.scrollCalls),1,'Hovering after manual scrolling must not repeat reference navigation');
 await page.evaluate(()=>window.navigateAgain());
 await expect.poll(()=>page.evaluate(()=>window.scrollCalls)).toBe(2);
 assert.deepEqual(errors,[]);
 console.log('Reference navigation scrolls once per request; manual scroll and event hover remain stable.');
}finally{await browser.close();}
