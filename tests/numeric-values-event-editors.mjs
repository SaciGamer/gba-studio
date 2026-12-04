import assert from 'node:assert/strict';import path from 'node:path';import fs from 'node:fs';
import {build}from'esbuild';import express from'express';import {chromium}from'playwright';
const frontend=path.resolve('src/renderer/frontend/src');
const js=await build({stdin:{resolveDir:frontend,loader:'tsx',contents:`
import {motionEventTitle} from './components/events/motionEventTitle';import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider,Button,Space}from'antd';import{I18nProvider}from'./i18n/I18n';import Runtime from'./components/events/RuntimeEventPanel';import Camera from'./components/events/CameraEvent';import{SceneEvent}from'./components/events/SceneEvent';import Variable from'./components/events/VariableEvent';import If from'./components/events/IfEvent';import{WaitEvent}from'./components/events/WaitEvent';
const scenes=[{id:'target',name:'Target',width:730,height:200,backgrounds:[],actors:[]},{id:'other',name:'Other',width:256,height:256,backgrounds:[],actors:[]}];
const initial={PropertyMove:{command:'EVENT_MOVE_ACTOR',args:{actorId:'__PLAYER__',x:3,xUnit:'tiles',yUnit:'tiles',y:{kind:'expression',operation:'add',left:{kind:'property',actorId:'__PLAYER__',property:'y'},right:{kind:'number',value:2}}}},Move:{command:'EVENT_MOVE_ACTOR',args:{actorId:'__PLAYER__',x:3,y:5,xUnit:'tiles',yUnit:'tiles'}},LegacyMove:{command:'EVENT_MOVE_ACTOR',args:{actorId:'__PLAYER__',x:48,y:80}},Actor:{command:'EVENT_ACTOR_SET_POSITION',args:{actorId:'__PLAYER__',x:0,y:0}},Camera:{command:'EVENT_PAN_CAMERA',args:{x:{type:'number',value:0},y:{type:'number',value:0}}},Scene:{command:'EVENT_CHANGE_SCENE',args:{sceneId:'target',x:{type:'number',value:0},y:{type:'number',value:0},direction:'right',fadeSpeed:2}},Variable:{command:'EVENT_VARIABLE',args:{variableId:'flag',value:{kind:'literal',type:'boolean',value:false}}},If:{command:'EVENT_IF',args:{left:{kind:'literal',type:'number',value:0},operator:'==',right:{kind:'literal',type:'number',value:1}}},Wait:{command:'EVENT_WAIT',args:{units:'frames',time:1,frames:30}}};
import FadeEvent from './components/events/FadeEvent';
initial['Fade In']={command:'EVENT_FADE_IN',args:{speed:2}};
initial['Fade Out']={command:'EVENT_FADE_OUT',args:{speed:2}};
function Fixture(){const[mode,setMode]=useState('Actor'),[event,setEvent]=useState({id:'event',...initial.Actor});window.eventValue=event;window.motionLabel=motionEventTitle(event,code=>code==='EVENT_PAN_CAMERA'?'Pan Camera':'Move Actor');window.reloadEvent=()=>setEvent(JSON.parse(JSON.stringify(event)));
window.testContext={variables:{variables:[{id:'local-0',name:'Local 0',symbol:'LOCAL0',type:'number',initialValue:20},{id:'flag',name:'Flag',symbol:'FLAG',type:'boolean',initialValue:false}]},scenes,elementSelected:scenes[0],backgrounds:[],settings:{},settingUtils:{localImagePath:'',localImagePathHD:''}};
const props={event,customTitle:()=>{},onValueChange:(id,args)=>setEvent({...event,args})};const content=mode==='Camera'?<Camera {...props}/>:mode==='Scene'?<SceneEvent {...props}/>:mode==='Variable'?<Variable {...props}/>:mode==='If'?<If {...props}/>:mode==='Wait'?<WaitEvent {...props}/>:mode.startsWith('Fade ')?<FadeEvent {...props}/>:<Runtime {...props}/>;
return <ConfigProvider><App><I18nProvider language="en_US"><Space>{Object.keys(initial).map(name=><Button key={name} onClick={()=>{setMode(name);setEvent({id:'event',...structuredClone(initial[name])});}}>{name}</Button>)}</Space><div key={mode} className={mode.startsWith('Fade ')?'ant-collapse-item':undefined} data-testid="event-panel" style={{width:420,padding:20}}>{mode.startsWith('Fade ')&&<div data-testid="fade-header">{mode}</div>}{content}</div></I18nProvider></App></ConfigProvider>}
createRoot(document.getElementById('root')).render(<Fixture/>);`},bundle:true,write:false,format:'esm',platform:'browser',jsx:'automatic',alias:{'@':frontend},loader:{'.png':'dataurl','.jpg':'dataurl','.css':'empty'},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'ctx',setup(b){b.onResolve({filter:/AppContexts$/},()=>({path:'ctx',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default ()=>window.testContext;',loader:'js'}));}}]});
const app=express();app.get('/test.js',(_,r)=>r.type('js').send(js.outputFiles[0].text));app.get('/',(_,r)=>r.type('html').send('<html><body><div id="root"></div><script>window.electronAPI={getCommonFontImages:async()=>({}),fetchImages:async()=>({status:"success",fileImages:[],localPath:""})};</script><script type="module" src="/test.js"></script></body></html>'));
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const browser=await chromium.launch({headless:true});
try{const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(8000);await page.goto(`http://127.0.0.1:${server.address().port}`);
 const maskPng = await page.evaluate(() => {
   const center = document.createElement('div');
   center.dataset.eventPreviewCenterView = '';
   center.style.cssText = 'position:fixed;left:500px;top:0;width:500px;height:600px;pointer-events:none';
   document.body.appendChild(center);
   const canvas = document.createElement('canvas');
   canvas.width = 240;
   canvas.height = 160;
   const context = canvas.getContext('2d');
   const gradient = context.createLinearGradient(0, 0, 240, 0);
   gradient.addColorStop(0, '#000');
   gradient.addColorStop(1, '#fff');
   context.fillStyle = gradient;
   context.fillRect(0, 0, 240, 160);
   const fetchImages = window.electronAPI.fetchImages;
   window.electronAPI.fetchImages = folder => folder === 'transitions'
     ? Promise.resolve({ status: 'success', fileImages: ['slide.png', 'stripes.png'], localPath: location.origin + '/transitions' })
     : folder === 'transition-presets'
       ? Promise.resolve({ status: 'success', fileImages: ['reverse.png'], localPath: location.origin + '/transitions' })
       : fetchImages(folder);
   window.electronAPI.readImageBytes = source => fetch(source).then(response => response.arrayBuffer());
   const original = canvas.toDataURL().split(',')[1];
   context.translate(240, 0);
   context.scale(-1, 1);
   context.drawImage(canvas, 0, 0);
   const reverse = canvas.toDataURL().split(',')[1];
   context.resetTransform();
   context.fillStyle = '#fff';
   context.fillRect(0, 0, 240, 160);
   context.fillStyle = '#000';
   for (let x = 0; x < 240; x += 2) context.fillRect(x, 0, 1, 160);
   return { original, reverse, stripes: canvas.toDataURL().split(',')[1] };
 });
 await page.route('**/transitions/*.png*', route => route.fulfill({
   contentType: 'image/png',
   body: Buffer.from(route.request().url().includes('stripes.png') ? maskPng.stripes
     : route.request().url().includes('reverse.png') ? maskPng.reverse : maskPng.original, 'base64'),
 }));
 const panel=page.getByTestId('event-panel');
 await page.getByRole('button',{name:'Fade In',exact:true}).click();
 const preview = page.locator('canvas[aria-label="Transition preview"]');
 const waitForStandardFade = reveal => page.waitForFunction(reveal => {
   const context = document.querySelector('canvas[aria-label="Transition preview"]')?.getContext('2d');
   if (!context) return false;
   const left = context.getImageData(0, 80, 1, 1).data[3];
   const right = context.getImageData(239, 80, 1, 1).data[3];
   return left === right && (reveal ? left > 128 && left < 255 : left > 0 && left < 128);
 }, reveal);
 async function selectTransition(filename = 'slide.png') {
   await panel.getByRole('combobox',{name:'Transition mask'}).press('Enter');
   await page.getByText(filename,{exact:true}).filter({visible:true}).last().click();
   await page.waitForFunction(value => window.eventValue.args.transitionMask === value, filename);
   const thumbnail = panel.locator('.ant-select img[src*="transition-revision="]');
   await thumbnail.waitFor();
   await page.waitForFunction(() => document.querySelector('[data-testid="event-panel"] .ant-select img[src*="transition-revision="]')?.naturalWidth === 240);
   assert.equal(await panel.locator('canvas').count(), 0);
   await preview.waitFor();
 }
 const waitForMaskEdges = (left, right) => page.waitForFunction(({ left, right }) => {
   const context = document.querySelector('canvas[aria-label="Transition preview"]')?.getContext('2d');
   return context && context.getImageData(0, 80, 1, 1).data[3] === left && context.getImageData(239, 80, 1, 1).data[3] === right;
 }, { left, right });
 await panel.getByTestId('fade-header').hover();
 await waitForStandardFade(true);
 await selectTransition();
 await waitForMaskEdges(0, 255);
 const waitForCoveredWidth = (minimum, maximum) => page.waitForFunction(({ minimum, maximum }) => {
   const context = document.querySelector('canvas[aria-label="Transition preview"]')?.getContext('2d');
   const row = context?.getImageData(0, 80, 240, 1).data;
   if (!row) return false;
   let covered = 0;
   for (let index = 3; index < row.length; index += 4) if (row[index]) ++covered;
   return covered >= minimum && covered <= maximum;
 }, { minimum, maximum });
 await waitForCoveredWidth(130, 165);
 await waitForCoveredWidth(75, 110);
 await waitForMaskEdges(0, 0);
 assert.equal(await preview.evaluate(element => getComputedStyle(element.parentElement).position), 'fixed');
 await page.waitForTimeout(250);
 assert.equal(await preview.evaluate(element => element.getContext('2d').getImageData(239, 80, 1, 1).data[3]), 0);
 await waitForMaskEdges(0, 255);
 await selectTransition('reverse.png');
 await waitForMaskEdges(255, 0);
 await page.mouse.click(490, 400);
 await preview.waitFor({ state: 'hidden' });
 await panel.getByTestId('fade-header').hover();
 await preview.waitFor();
 await preview.evaluate(canvas => { canvas.dataset.hoverCheck = 'header'; });
 await panel.getByText('Speed 2', { exact: true }).hover();
 assert.equal(await preview.getAttribute('data-hover-check'), 'header');
 await page.mouse.move(490, 400);
 await preview.waitFor({ state: 'hidden' });
 await panel.getByRole('combobox',{name:'Fade Speed'}).press('Enter');
 await page.getByText('Instant',{exact:true}).filter({visible:true}).click();
 await page.waitForFunction(()=>window.eventValue.args.speed===0);
 await page.evaluate(()=>window.reloadEvent());
 assert.equal(await panel.getByText('Instant',{exact:true}).filter({visible:true}).count(),1);
 await panel.getByRole('button',{name:'Choose value type'}).click();
 await page.getByRole('menuitem',{name:'Variable',exact:true}).filter({visible:true}).click();
 await page.waitForFunction(()=>window.eventValue.args.speed.kind==='variable');
 await page.getByRole('button',{name:'Fade Out',exact:true}).click();
 await panel.getByTestId('fade-header').hover();
 await waitForStandardFade(false);
 await selectTransition();
 await waitForMaskEdges(255, 0);
 await selectTransition('stripes.png');
 await page.waitForFunction(() => {
   const context = document.querySelector('canvas[aria-label="Transition preview"]')?.getContext('2d');
   if (!context) return false;
   const samples = context.getImageData(64, 80, 4, 1).data;
   return [samples[3], samples[7], samples[11], samples[15]].join() === '255,0,255,0';
 });
 await panel.getByRole('combobox',{name:'Fade Speed'}).press('Enter');
 await page.getByText('Instant',{exact:true}).filter({visible:true}).click();
 await page.waitForFunction(()=>window.eventValue.args.speed===0);
 await page.getByRole('button',{name:'Scene',exact:true}).click();
 await selectTransition('reverse.png');
 await waitForMaskEdges(0, 255);
 await panel.getByText('Transition sprites while active · 0', { exact: true }).waitFor();
 await selectTransition('stripes.png');
 await panel.getByText('Transition sprites while active · 20', { exact: true }).waitFor();
 await panel.getByRole('combobox',{name:'Fade Speed'}).press('Enter');
 await page.getByText('Instant',{exact:true}).filter({visible:true}).click();
 await page.waitForFunction(()=>window.eventValue.args.fadeSpeed===0);
 await panel.getByText('Transition sprites while active · 0', { exact: true }).waitFor();

 await page.evaluate(()=>window.addEventListener('gba-studio:actor-position-preview',event=>window.actorPreview=event.detail));
 await page.getByRole('button',{name:'Move',exact:true}).click();await panel.getByRole('spinbutton').first().hover();
 for(const name of ['Options','Movement Type'])assert.equal(await panel.getByRole('tab',{name,exact:true}).isDisabled(),true);
 assert.equal(await page.evaluate(()=>window.actorPreview.x),48);assert.equal(await page.evaluate(()=>window.actorPreview.y),80);
 await panel.getByRole('button',{name:'Unit for X'}).click();
 assert.equal(await panel.getByRole('button',{name:'Unit for X'}).textContent(),'px');
 assert.equal(await page.evaluate(()=>window.actorPreview.x),3);assert.equal(await page.evaluate(()=>window.actorPreview.y),80);
 assert.equal(await page.evaluate(()=>window.eventValue.args.yUnit),'tiles');assert.equal(await panel.getByRole('button',{name:'Unit for Y'}).textContent(),'tiles');
 await panel.getByRole('button',{name:'Unit for Y'}).click();assert.equal(await page.evaluate(()=>window.eventValue.args.xUnit),'pixels');
 assert.equal(await page.evaluate(()=>window.actorPreview.y),5);await page.evaluate(()=>window.reloadEvent());
 assert.equal(await page.evaluate(()=>window.eventValue.args.xUnit),'pixels');

 await page.getByRole('button',{name:'PropertyMove',exact:true}).click();
 assert.equal(await panel.getByRole('button',{name:'Unit for Y'}).textContent(),'tiles');
 assert.equal(await panel.getByRole('button',{name:'Unit for Y'}).isDisabled(),false);
 await panel.getByRole('button',{name:'Unit for X'}).click();
 assert.equal(await page.evaluate(()=>window.eventValue.args.yUnit),'tiles');
 await panel.getByRole('button',{name:'Unit for X'}).click();
 assert.equal(await page.evaluate(()=>window.eventValue.args.xUnit),'tiles');
 assert.equal(await page.evaluate(()=>window.eventValue.args.yUnit),'tiles');
 await page.getByRole('button',{name:'LegacyMove',exact:true}).click();await panel.getByRole('spinbutton').first().hover();assert.equal(await panel.getByRole('button',{name:'Unit for X'}).textContent(),'px');assert.equal(await page.evaluate(()=>window.actorPreview.x),48);assert.equal(await page.evaluate(()=>window.actorPreview.y),80);assert.equal(await page.evaluate(()=>window.eventValue.args.x),48);
 await page.getByRole('button',{name:'Actor',exact:true}).hover();assert.equal(await page.evaluate(()=>window.actorPreview),null);await page.getByRole('button',{name:'Actor',exact:true}).click();
 async function choose(index,group,item){await panel.getByRole('button',{name:'Choose value type'}).nth(index).click();await page.getByText(group,{exact:true}).filter({visible:true}).last().hover();await page.getByText(item,{exact:true}).filter({visible:true}).last().click();}
 await choose(0,'Math','Add');await page.waitForFunction(()=>window.eventValue.args.x.kind==='expression');
 await panel.getByRole('button',{name:'Choose value type'}).nth(1).click();await page.getByRole('menuitem',{name:'Variable',exact:true}).filter({visible:true}).last().click();await page.waitForFunction(()=>window.eventValue.args.x.right.kind==='variable');
 const saved=await page.evaluate(()=>JSON.stringify(window.eventValue));await page.evaluate(()=>window.reloadEvent());assert.equal(await page.evaluate(()=>JSON.stringify(window.eventValue)),saved);
 await page.getByRole('button',{name:'Camera',exact:true}).click();await panel.getByRole('button',{name:'Choose value type'}).first().click();await page.getByRole('menuitem',{name:'Variable',exact:true}).filter({visible:true}).last().click();await page.waitForFunction(()=>window.eventValue.args.x.kind==='variable');
 await page.getByRole('button',{name:'Scene',exact:true}).click();await choose(0,'Math','Modulus');await page.waitForFunction(()=>window.eventValue.args.x.operation==='modulo');
 await page.getByRole('button',{name:'Variable',exact:true}).click();await choose(0,'Boolean','NOT');await page.waitForFunction(()=>window.eventValue.args.value.operation==='not');assert.equal(await page.evaluate(()=>window.eventValue.args.variableId),'flag');
 await page.getByRole('button',{name:'If',exact:true}).click();await choose(0,'Comparison','Greater Than');await page.waitForFunction(()=>window.eventValue.args.left.operation==='greater');
 await page.getByRole('button',{name:'Wait',exact:true}).click();await panel.getByRole('button',{name:'Choose value type'}).first().click();await page.getByRole('menuitem',{name:'Variable',exact:true}).filter({visible:true}).last().click();await page.waitForFunction(()=>window.eventValue.args.frames.kind==='variable');

 await page.getByRole('button',{name:'Camera',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.motionLabel),'Pan Camera');
 await panel.getByRole('checkbox',{name:'Move to destination with speed'}).check();
 await page.waitForFunction(()=>window.eventValue.args.animated===true);
 assert.equal(await page.evaluate(()=>window.motionLabel),'Pan Camera → {0, 0}');
 await panel.locator('.ant-select').filter({has:page.getByRole('combobox',{name:'Movement speed',exact:true})}).locator('.ant-select-selector').click();
 await page.getByText('Speed 2',{exact:true}).filter({visible:true}).click();
 assert.equal(await page.evaluate(()=>window.eventValue.args.speed),2);
 await panel.getByRole('checkbox',{name:'Move to destination with speed'}).uncheck();
 assert.equal(await page.evaluate(()=>window.motionLabel),'Pan Camera');
 await page.getByRole('button',{name:'Move',exact:true}).click();
 await panel.getByRole('checkbox',{name:'Move to destination with speed'}).check();
 assert.equal(await page.evaluate(()=>window.motionLabel),'Move Actor → {3, 5}');
 await page.evaluate(()=>window.reloadEvent());assert.equal(await panel.getByRole('checkbox',{name:'Move to destination with speed'}).isChecked(),true);
 await panel.locator('.ant-select').filter({has:page.getByRole('combobox',{name:'Movement speed',exact:true})}).locator('.ant-select-selector').click();
 await page.getByText('Speed \u00bd',{exact:true}).filter({visible:true}).click();
 assert.equal(await page.evaluate(()=>window.eventValue.args.speed),0.5);
 await panel.locator('.ant-select').filter({has:page.getByRole('combobox',{name:'Animation speed',exact:true})}).locator('.ant-select-selector').click();
 await page.getByText('Speed 8 (Faster)',{exact:true}).filter({visible:true}).click();
 assert.equal(await page.evaluate(()=>window.eventValue.args.animationSpeed),8);

 for(const name of ['Movement','Options','Movement Type'])assert.equal(await panel.getByRole('tab',{name,exact:true}).count(),1);
 await panel.getByRole('tab',{name:'Options',exact:true}).click();
 assert.equal(await panel.getByRole('checkbox',{name:'Walls',exact:true}).isChecked(),true);
 assert.equal(await panel.getByRole('checkbox',{name:'Actors',exact:true}).isChecked(),false);
 await panel.getByRole('checkbox',{name:'Walls',exact:true}).uncheck();await panel.getByRole('checkbox',{name:'Actors',exact:true}).check();
 assert.equal(await panel.evaluate(element=>element.scrollWidth<=element.clientWidth+1),true,'Movement options must fit the event panel');
 fs.mkdirSync('test-results',{recursive:true});await panel.screenshot({path:'test-results/actor-movement-options.png'});
 const lock=panel.locator('.ant-select').filter({has:page.getByRole('combobox',{name:'Lock Direction H/V',exact:true})});await lock.locator('.ant-select-selector').click();
 await page.getByText('Horizontal (H)',{exact:true}).filter({visible:true}).click();
 await panel.getByRole('tab',{name:'Movement Type',exact:true}).click();
 await panel.locator('.ant-select-selector').filter({visible:true}).click();await page.getByText('Diagonal',{exact:true}).filter({visible:true}).click();
 assert.equal(await page.evaluate(()=>window.eventValue.args.movementType),'diagonal');
 await page.evaluate(()=>window.reloadEvent());await panel.getByRole('tab',{name:'Options',exact:true}).click();
 assert.equal(await panel.getByRole('checkbox',{name:'Walls',exact:true}).isChecked(),false);assert.equal(await panel.getByRole('checkbox',{name:'Actors',exact:true}).isChecked(),true);
 assert.equal(await page.evaluate(()=>window.eventValue.args.lockDirection),'horizontal');
 await panel.getByRole('checkbox',{name:'Walls',exact:true}).check();await panel.getByRole('checkbox',{name:'Actors',exact:true}).uncheck();
 await panel.getByRole('tab',{name:'Movement',exact:true}).click();
 await panel.getByRole('checkbox',{name:'Move to destination with speed'}).uncheck();
 for(const name of ['Options','Movement Type'])assert.equal(await panel.getByRole('tab',{name,exact:true}).isDisabled(),true);
 assert.equal(await panel.getByRole('tab',{name:'Movement',exact:true}).getAttribute('aria-selected'),'true');
 await panel.getByRole('checkbox',{name:'Move to destination with speed'}).check();
 for(const name of ['Options','Movement Type'])assert.equal(await panel.getByRole('tab',{name,exact:true}).isEnabled(),true);
 await panel.locator('.ant-select').filter({has:page.getByRole('combobox',{name:'Movement speed',exact:true})}).locator('.ant-select-selector').click();
 await page.getByText('Custom speed',{exact:true}).filter({visible:true}).click();
 await panel.getByRole('spinbutton',{name:'Movement speed',exact:true}).fill('0.75');await page.keyboard.press('Tab');
 assert.equal(await page.evaluate(()=>window.eventValue.args.speed),0.75);
 assert.equal(await page.evaluate(()=>window.eventValue.args.animationSpeed),8);

 assert.deepEqual(errors,[]);console.log('Actual event editors passed: Actor/Camera/Change Scene X-Y, boolean variable logic, numeric IF operand, WAIT variation and JSON save/reload.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
