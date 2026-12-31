import assert from 'node:assert/strict';import path from 'node:path';import express from 'express';import{build}from'esbuild';import{chromium,expect}from'@playwright/test';
const frontend=path.resolve('src/renderer/frontend/src');const js=await build({stdin:{contents:`import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import SpriteEditor from './components/SpriteEditor';const imageResources = [
  ['avatars', 'a66e4493-2775-4143-b446-80624d0e8048', 'b5bf1db4-3c25-4d33-b544-ef7663beb5df'],
  ['ui', '62b06e75-c699-448c-9d43-ff0a6e29c3e8'],
  ['emotes', 'eb9e97c3-1059-428e-aa7b-88960954dff9', '87169031-b5d3-4419-8466-5725ca0ba353'],
].map(([sourceFolder, id, stateId]) => {
  const animation = { id: '0c329b6c-9d11-4913-896f-7f467927bc0d', name: 'Idle', key: 'idle', type: 'idle', frames: [1, 0] };
  return { id, sourceFolder, name: sourceFolder, filename: sourceFolder + '.png', imageWidth: 0,
    playerFrameWidth: 16, playerFrameHeight: 16, playerAnimations: [animation],
    playerAnimationStates: sourceFolder === 'ui' ? [] : [
      { id: stateId, name: 'Default', type: 'fixed-direction', animations: [animation] },
    ],
  };
});
window.pendingNavigation = {};
window.electronAPI = {
  ...window.electronAPI,
  loadLastPositionSplitters: project => new Promise(resolve => window.pendingNavigation[project] = resolve),
  saveLastPositionSplitters: async () => {},
};
function Fixture(){const [project, switchProject] = useState('fixture');window.switchProject = switchProject;
const[resources,setResources]=useState([{id:'sheet',name:'Sheet',filename:'sheet.png',imageWidth:16,imageHeight:32,playerFrameWidth:16,playerFrameHeight:16,playerAnimationStates:[{id:'state',name:'State',type:'fixed-direction',animations:[{id:'idle',name:'Idle',type:'idle',frames:[0,1],canvasFrames:[{id:'d3d8a53b-4307-4e71-8be2-e356a458a952',width:16,height:16,pieces:[]},{id:'140b0609-f397-4ca4-91be-a88b26697212',width:16,height:16,pieces:[{id:'f520b7fe-347b-42dc-9948-1fdadfdd33b7',sourceX:0,sourceY:16,width:16,height:16,x:0,y:0,flipY:true}]}]}]}]}, ...imageResources]);window.resources=resources;window.testContext={settings:{playerSpriteId:'sheet',startDirection:'down'},setSettings:()=>{},spriteResources:resources,setSpriteResources:setResources,userSettingsRef:{current:{}},setUserSettings:()=>{},settingUtils:{projectPathFile:project}};return <ConfigProvider><App><I18nProvider language="en_US"><SpriteEditor/></I18nProvider></App></ConfigProvider>}createRoot(document.getElementById('root')).render(<Fixture/>);`,resolveDir:frontend,loader:'tsx'},loader:{'.css':'empty'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',alias:{'@':frontend},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'context',setup(b){b.onResolve({filter:/AppContexts$/},()=>({path:'ctx',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default ()=>window.testContext;',loader:'js'}));}}]});
const app=express();app.get('/test.js',(_,r)=>r.type('js').send(js.outputFiles[0].text));app.get(['/sheet.png', '/avatars.png', '/ui.png', '/emotes.png'],(_,r)=>r.type('svg').send('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="32"><path fill="red" d="M0 0h16v16H0z"/><path fill="blue" d="M0 16h16v16H0z"/></svg>'));app.get('/',(_,r)=>r.type('html').send(`<html><body style="margin:0"><div id="root" style="height:950px"></div><script>window.electronAPI={fetchImages:async folder=>({status:'success',localPath:location.origin,fileImages:folder==='sprites'?['sheet.png']: [folder + '.png']}),readImageBytes:async source=>Array.from(new Uint8Array(await(await fetch(source)).arrayBuffer()))};</script><script src="/test.js"></script></body></html>`));const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:1400,height:1000}});page.setDefaultTimeout(10000);page.on('pageerror',e=>console.log('PAGEERROR',e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 await page.waitForFunction(() => !!window.pendingNavigation.fixture);
 await page.evaluate(() => window.switchProject('second'));
 await page.waitForFunction(() => !!window.pendingNavigation.second);
 await page.getByTestId('sprite-sidebar').getByText('sheet.png', {exact:true}).click();
 const selectedFrame = page.locator('[data-canvas-frame-id="d3d8a53b-4307-4e71-8be2-e356a458a952"]');
 await expect(selectedFrame).toBeVisible();
 for (const key of ['fixture', 'second']) {
   await page.evaluate(async project => {
     window.pendingNavigation[project]({spriteNavigation: {selectedSpriteId: window.resources[1].id}});
     await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
   }, key);
   await expect(selectedFrame).toBeVisible();
 }
 const first=page.locator('div[draggable="true"]').filter({has:page.locator('img[alt="Editable frame 1"]')});
 const second=page.locator('div[draggable="true"]').filter({has:page.locator('img[alt="Editable frame 2"]')});
 await first.waitFor();
 assert.equal(await page.locator('img[alt="Frame 1"]').count(),0,'legacy indexed cards are removed');
 await expect.poll(()=>page.evaluate(()=>window.resources[0].playerAnimationStates[0].animations[0].frames.length)).toBe(0);
 await first.getByRole('button').first().click();
 await expect(first.getByRole('button').first()).toHaveAttribute('aria-pressed','true');
 await second.getByRole('button').first().click();
 await expect(second.getByRole('button').first()).toHaveAttribute('aria-pressed','true');
 await first.getByRole('button').first().click();
 await expect(first.getByRole('button').first()).toHaveAttribute('aria-pressed','true');
 const original=await page.evaluate(()=>window.resources[0].playerAnimationStates[0].animations[0].canvasFrames.map(f=>f.id));
 const a=await first.boundingBox(),b=await second.boundingBox();
 await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
 await page.mouse.move(a.x+a.width/2+10,a.y+a.height/2,{steps:3});
 await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:4});
 await expect.poll(()=>page.evaluate(id=>getComputedStyle(document.querySelector('[data-canvas-frame-id="'+id+'"]')).order,original[0])).toBe('1');
 assert.deepEqual(await page.evaluate(()=>window.resources[0].playerAnimationStates[0].animations[0].canvasFrames.map(f=>f.id)),original,'hover previews order without saving');
 await page.mouse.move(b.x+b.width/2+1,b.y+b.height/2);await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
 await expect.poll(()=>page.evaluate(id=>getComputedStyle(document.querySelector('[data-canvas-frame-id="'+id+'"]')).order,original[0])).toBe('1');
 await page.keyboard.press('Escape');await page.mouse.up();
 await expect.poll(()=>page.evaluate(id=>getComputedStyle(document.querySelector('[data-canvas-frame-id="'+id+'"]')).order,original[0])).toBe('0');
 assert.deepEqual(await page.evaluate(()=>window.resources[0].playerAnimationStates[0].animations[0].canvasFrames.map(f=>f.id)),original,'cancel restores order');
 await first.dragTo(second);
 assert.deepEqual(await page.evaluate(()=>window.resources[0].playerAnimationStates[0].animations[0].canvasFrames.map(f=>f.id)),[...original].reverse());
 const sheet = page.locator('[data-animation-canvas-preview]');
 await expect(sheet).toBeVisible();
 const initialSheetWidth = await sheet.evaluate(async image => { await image.decode(); return image.naturalWidth; });
 const frameCards = page.locator('[data-canvas-frame-id]');
 await frameCards.first().hover();
 await frameCards.first().getByRole('button', { name: /^Clone / }).click();
 await expect(frameCards).toHaveCount(3);
 await expect(page.getByTestId('animation-graphic-sequence')).toHaveText(/^1 → 1 → [12]$/);
 await expect.poll(() => sheet.evaluate(async image => { await image.decode(); return image.naturalWidth; })).toBe(initialSheetWidth);
 await page.getByRole('button',{name:'Add animation state',exact:true}).click();
 const state=await page.evaluate(()=>window.resources[0].playerAnimationStates.at(-1));
 assert.equal(state.name,'Default');
 assert.equal(state.animations.length,6);
 const ids=state.animations.flatMap(animation=>{
   assert.deepEqual(animation.frames,[]);
   assert.equal(animation.canvasFrames.length,1);
   assert.deepEqual(animation.canvasFrames[0].pieces,[]);
   return animation.canvasFrames.map(frame=>frame.id);
 });
 assert.equal(new Set(ids).size,ids.length);
 for(const id of [state.id,...state.animations.map(animation=>animation.id),...ids]) assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
 await page.getByRole('button',{name:'Auto-generate animation frames',exact:true}).click();
 const generated=await page.evaluate(()=>window.resources[0].playerAnimationStates.at(-1).animations[0].canvasFrames);
 assert.equal(generated.length,2);
 await page.getByRole('button',{name:'Create an empty editable frame',exact:true}).click();
 const generatedCard=page.locator('[data-canvas-frame-id="'+generated[0].id+'"]');
 await generatedCard.hover();
 await page.getByRole('button',{name:'Clone editable frame 1',exact:true}).click();
 const all=await page.evaluate(()=>window.resources[0].playerAnimationStates.at(-1).animations[0].canvasFrames);
 assert.equal(all.length,4);
 const allIds=all.flatMap(frame=>[frame.id,...frame.pieces.map(piece=>piece.id)]);
 assert.equal(new Set(allIds).size,allIds.length);
 for(const id of allIds) assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
 const preview = page.getByTestId('sprite-center-view');
 const play = preview.getByRole('button', { name: 'play-square', exact: true });
 const pause = preview.getByRole('button', { name: 'pause', exact: true });
 const sidebar = page.getByTestId('sprite-sidebar');
 await play.click();
 await sidebar.getByText('State', { exact: true }).click();
 await expect(pause).toBeVisible();
 await expect(second.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
 await sidebar.getByText('Default', { exact: true }).click();
 await expect(pause).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(play).toBeVisible();
 await sidebar.getByText('State', { exact: true }).click();
 await expect(play).toBeVisible();
 await page.evaluate(()=>window.testContext.setSpriteResources(previous=>previous.map(resource=>resource.id==='sheet'?({...resource,
   playerAnimationStates:resource.playerAnimationStates.map((state,index)=>index===0?{...state,animations:state.animations.map(animation=>({...animation,frames:[0],canvasFrames:[]}))}:state),
 }):resource)));
 await expect.poll(()=>page.evaluate(()=>window.resources[0].playerAnimationStates[0].animations.every(animation=>animation.frames.length===0&&animation.canvasFrames.length===1&&animation.canvasFrames[0].pieces.length===0))).toBe(true);
 for (const sourceFolder of ['avatars', 'ui', 'emotes']) {
   await page.getByTestId('sprite-sidebar').getByText(sourceFolder + '.png', { exact: true }).click();
   await expect.poll(() => page.evaluate(folder => {
     const [state] = window.resources.find(resource => resource.sourceFolder === folder).playerAnimationStates;
     const [animation] = state?.animations ?? [];
     return animation?.canvasFrames?.map(frame => frame.pieces[0]?.sourceY);
   }, sourceFolder)).toEqual([16, 0]);
   await expect(page.getByRole('button', { name: 'Editable frame 2', exact: true })).toBeVisible();
 }
 console.log('Canvas-only sprite editor passed: legacy cards removed, selection, reorder, and Default state with editable UUID frames.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
