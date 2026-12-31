import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
const frontend=path.resolve('src/renderer/frontend/src');
const bundle=await build({stdin:{resolveDir:frontend,loader:'tsx',contents:`
import React,{useContext}from'react';import{createRoot}from'react-dom/client';
import * as P from './providers/Providers';import{HistoryProvider,useHistory}from'./providers/HistoryProvider';
import { useImageSession } from './components/resourceEditors/image/ImageContext';
import { createDocument } from '../../../shared/pixelImage/model';
import { PlaneWriter, readPixel } from '../../../shared/pixelImage/surface';
window.electronAPI={loadPreferences:async()=>({historyLimit:50}),subscribe:()=>()=>{}};
const sceneId='52482b06-507a-49f7-806c-61c559c466b3',otherId='838bf911-a22d-4ee8-93d2-7a4fdd845034';
function Harness(){
 const scene=useContext(P.SceneContext),sprite=useContext(P.SpriteContext),project=useContext(P.ProjectContext),selected=useContext(P.ElementContext),variables=useContext(P.VariablesContext),prefabs=useContext(P.PrefabsContext),settings=useContext(P.SettingsContext);
 const history=useHistory();
 const session=useImageSession();
 const backgrounds=useContext(P.BackgroundContext);
 window.backgroundIds=()=>backgrounds.backgrounds.map(row=>row.id);
 window.createBackground=async()=>{
   await session.open({create:'backgrounds',origin:{view:'images'}});
   const doc=createDocument({width:240,height:160,mode:'indexed16',outputProfile:'indexed16'},'Layer');
   await session.createImage({folder:'backgrounds',filename:'Clouds.bmp',document:doc,revision:crypto.randomUUID(),storage:'gbaimage'});
   return doc.assetId;
 };
 window.registerBackground=()=>{
   const item=session.focused;
   const id=item.backgroundId=crypto.randomUUID();
   backgrounds.setBackgrounds(previous=>[...previous,{id,filename:item.current.filename,hd:false,_saved:true}]);
   return id;
 };
 window.images=session;
 window.imageStatus=()=>{
   const item=session.focused, next=item?.current;
   return {id:item?.id, filename:sprite.spriteResources[0]?.filename, active:session.active, dirty:session.dirty(),
     pixels:next && readPixel(next.document.layers[0].pixels, 1, 1),
     visible:item?.applied && readPixel(item.applied.document.layers[0].pixels, 1, 1),
     storage:next?.storage, attached:item?.origin?.view};
 };
 window.draw=(value)=>{
   const doc=session.focused.current.document;
   const pen=new PlaneWriter(doc.layers[0].pixels);
   pen.set(1,1,value);
   session.change({...doc,layers:[{...doc.layers[0],pixels:pen.finish()}]});
 };
 window.createSheet=async()=>{
   window.disconnect=session.connect({
     request:async(_,method,input)=>({ok:true,value:method==='info'?Object.freeze({session:'project',recoveries:[],templates:[]}):
       method==='apply'?{id:input.id}:method==='saved'?window.ack:undefined}),
     onChange:()=>()=>{},onError:()=>()=>{},
   });
   await session.initialize();
   await session.open({create:'sprites',origin:{view:'sprite',attach(image){
     sprite.setSpriteResources(old=>old.map(r=>({...r,filename:image.filename,_saved:false})));
   }}});
   const doc=createDocument({width:64,height:16,mode:'indexed16',outputProfile:'indexed16'},'Layer');
   await session.createImage({folder:'sprites',filename:'Sheet.bmp',document:doc,revision:crypto.randomUUID(),storage:'gbaimage'});
   return doc.assetId;
 };
 window.saveImages=async()=>{
   const batch=await session.saveBatch(false);
   window.ack=Object.fromEntries(batch.changes.map(({id,image})=>[id,{fingerprint:image?'file':null,revision:image?.revision}]));
   await session.acknowledge(batch);
 };
 window.read=()=>({name:scene.scenes[0]?.name,selected:selected.elementSelected?.id,canUndo:history.canUndo,canRedo:history.canRedo,dirty:scene.scenes[0]?._saved,variable: variables.variables.variables[0]?.initialValue,prefab:prefabs.prefabs.prefabs[0]?.name,limit:history.limit});
 window.seed=()=>{project.setProject({_saved:true,id:'60d0d1d0-d2a3-4ff2-81a9-5b710d565df8'});scene.setScenes([{id:sceneId,name:'Before',_saved:true,actors:[]},{id:otherId,name:'Other',_saved:true,actors:[]}]);sprite.setSpriteResources([{id:'769483f8-9b42-4584-bb11-fc815bc9b49b',_saved:true,tiles:Array(10000).fill(0)}]);selected.setElementSelected({id:sceneId});variables.setVariables({_saved:true,variables:[{id:'0101c128-ea28-4ef1-91fe-63fbc1be30e9',initialValue:0}]});prefabs.setPrefabs({_saved:true,prefabs:[{id:'ddcd732f-9c18-43f8-af66-40d845901f89',name:'Before'}]});};
 window.edit=(name='After')=>{scene.setScenes(previous=>previous.map((item,index)=>index?item:{...item,name,_saved:false}));};
 window.select=()=>selected.setElementSelected({id:otherId});
 window.save=()=>scene.setScenes(previous=>previous.map(item=>({...item,_saved:true})));
 window.editVariable=()=>variables.setVariables(previous=>({...previous,_saved:false,variables:previous.variables.map(item=>({...item,initialValue:10}))}));
 window.editPrefab=()=>prefabs.setPrefabs(previous=>({...previous,_saved:false,prefabs:previous.prefabs.map(item=>({...item,name:'After'}))}));
 window.remember=()=>{window.kept={sprite:sprite.spriteResources,other:scene.scenes[1],settings:settings.settings};};
 window.identities=()=>({sprite:window.kept.sprite===sprite.spriteResources,other:window.kept.other===scene.scenes[1],settings:window.kept.settings===settings.settings});
 window.clear=history.clearHistory;
 return <div tabIndex={0} id='editor'><button onClick={history.undo}>Undo</button><button onClick={history.redo}>Redo</button></div>;
}
const providers=Object.entries(P).filter(([name])=>name.endsWith('Provider')).map(([,Provider])=>Provider);
createRoot(document.getElementById('root')).render(providers.reduce((child,Provider)=><Provider>{child}</Provider>,<HistoryProvider><Harness/></HistoryProvider>));
`},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',alias:{'@':frontend},define:{'process.env.NODE_ENV':'"production"'}});
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('http://localhost/history',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
 await page.goto('http://localhost/history');await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.evaluate(()=>window.seed());await expect.poll(()=>page.evaluate(()=>window.read().name)).toBe('Before');
 assert.equal(await page.evaluate(()=>window.read().canUndo),false,'loaded project is the baseline');
 await page.evaluate(()=>window.remember());await page.evaluate(()=>window.edit());await expect.poll(()=>page.evaluate(()=>window.read().canUndo)).toBe(true);
 await page.locator('#editor').focus();await page.keyboard.press('Control+z');await expect.poll(()=>page.evaluate(()=>window.read().name)).toBe('Before');
 assert.deepEqual(await page.evaluate(()=>window.identities()),{sprite:true,other:true,settings:true});
 assert.equal(await page.evaluate(()=>window.read().dirty),false);
 await page.keyboard.press('Control+Shift+z');await expect.poll(()=>page.evaluate(()=>window.read().name)).toBe('After');
 await page.evaluate(()=>window.save());await page.keyboard.press('Control+z');await expect.poll(()=>page.evaluate(()=>window.read().name)).toBe('Before');
 await page.keyboard.press('Control+Shift+z');await expect.poll(()=>page.evaluate(()=>window.read().name)).toBe('After');
 await page.evaluate(()=>window.select());await expect.poll(()=>page.evaluate(()=>window.read().selected)).toBe('838bf911-a22d-4ee8-93d2-7a4fdd845034');
 await page.keyboard.press('Control+z');await expect.poll(()=>page.evaluate(()=>window.read().selected)).toBe('52482b06-507a-49f7-806c-61c559c466b3');
 await page.evaluate(()=>window.editVariable());await expect.poll(()=>page.evaluate(()=>window.read().variable)).toBe(10);
 assert.equal(await page.evaluate(()=>window.read().canRedo),false,'a new edit clears redo');
 await page.keyboard.press('Control+z');await expect.poll(()=>page.evaluate(()=>window.read().variable)).toBe(0);
 await page.keyboard.press('Control+Shift+z');await expect.poll(()=>page.evaluate(()=>window.read().variable)).toBe(10);
 await page.evaluate(()=>window.editPrefab());await expect.poll(()=>page.evaluate(()=>window.read().prefab)).toBe('After');
 await page.keyboard.press('Control+z');await expect.poll(()=>page.evaluate(()=>window.read().prefab)).toBe('Before');
 await page.keyboard.press('Control+Shift+z');await expect.poll(()=>page.evaluate(()=>window.read().prefab)).toBe('After');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('gba-studio:history-limit',{detail:2})));
 await expect.poll(()=>page.evaluate(()=>window.read().limit)).toBe(2);
 for(const name of ['A','B','C']){await page.evaluate(name=>window.edit(name),name);await expect.poll(()=>page.evaluate(()=>window.read().name)).toBe(name);}
 await page.keyboard.press('Control+z');await expect.poll(()=>page.evaluate(()=>window.read().name)).toBe('B');
 await page.keyboard.press('Control+z');await expect.poll(()=>page.evaluate(()=>window.read().name)).toBe('A');
 assert.equal(await page.evaluate(()=>window.read().canUndo),false);
 await page.evaluate(()=>window.clear());await expect.poll(()=>page.evaluate(()=>window.read().canRedo)).toBe(false);
 // Images and scene changes use one global history, including when the panel is closed.
 const getImage=()=>page.evaluate(()=>window.imageStatus());
 const key=async key=>{await page.locator('#editor').focus();await page.keyboard.press(key);};
 const undo=()=>key('Control+z'), redo=()=>key('Control+Shift+z');
 const setLimit=async limit=>{
   await page.evaluate(limit=>window.dispatchEvent(new CustomEvent('gba-studio:history-limit',{detail:limit})),limit);
   await expect.poll(()=>page.evaluate(()=>window.read().limit)).toBe(limit);
 };
 await setLimit(50);
 const id=await page.evaluate(()=>window.createSheet());
 await page.evaluate(()=>window.draw(1));
 await page.evaluate(()=>window.images.apply(true));
 await expect.poll(getImage).toMatchObject({id,active:false,pixels:1,visible:1,filename:'Sheet.bmp'});
 await undo();
 await expect.poll(getImage).toMatchObject({id,attached:'sprite',pixels:1,visible:undefined,filename:undefined});
 await redo();
 await expect.poll(getImage).toMatchObject({id,pixels:1,visible:1,filename:'Sheet.bmp'});
 await page.evaluate(()=>window.saveImages());
 assert.equal((await getImage()).dirty,false);
 await page.evaluate(()=>window.draw(2));
 await page.evaluate(()=>window.edit('Interleaved'));
 await page.evaluate(()=>window.draw(3));
 await undo();
 await expect.poll(getImage).toMatchObject({pixels:2,visible:1,dirty:true});
 assert.equal(await page.evaluate(()=>window.read().name),'Interleaved');
 await undo();
 await expect.poll(()=>page.evaluate(()=>window.read().name)).toBe('A');
 await undo();
 await expect.poll(getImage).toMatchObject({pixels:1,visible:1,dirty:false});
 await redo();
 await expect.poll(getImage).toMatchObject({pixels:2,visible:1,dirty:true});
 await page.evaluate(()=>window.images.discard());
 await expect.poll(getImage).toMatchObject({pixels:1,visible:1,dirty:false});
 assert.equal(await page.evaluate(()=>window.read().canRedo),false);
 await undo();
 await expect.poll(getImage).toMatchObject({pixels:2,visible:1,dirty:true});
 await page.evaluate(()=>window.images.convert(window.images.focused,'bmp'));
 await page.evaluate(()=>window.saveImages());
 await expect.poll(getImage).toMatchObject({storage:'bmp',pixels:2,visible:2,dirty:false});
 await undo();
 await expect.poll(getImage).toMatchObject({storage:'gbaimage',pixels:2,visible:2,dirty:true});
 await redo();
 await expect.poll(getImage).toMatchObject({storage:'bmp',pixels:2,dirty:false});
 await setLimit(500);
 for(const value of [5,6,7])await page.evaluate(n=>window.draw(n),value);
 await setLimit(1);
 await undo();
 await expect.poll(getImage).toMatchObject({pixels:6,visible:2,dirty:true});
 assert.equal(await page.evaluate(()=>window.read().canUndo),false);
 await redo();
 await expect.poll(getImage).toMatchObject({pixels:7,visible:2,dirty:true});
 await setLimit(50);
 await page.evaluate(()=>window.saveImages());
 const background=await page.evaluate(()=>window.createBackground());
 await page.evaluate(()=>window.draw(3));
 await page.evaluate(()=>window.saveImages());
 await undo();
 // A catalog entry may arrive even after the first Undo. It belongs to
 // the sheet's creation and must survive Redo without an extra action.
 const consumer=await page.evaluate(()=>window.registerBackground());
 assert.notEqual(background,consumer);
 const ids=()=>page.evaluate(()=>window.backgroundIds());
 await expect.poll(ids).toEqual([consumer]);
 await expect.poll(()=>page.evaluate(()=>window.read().canRedo)).toBe(true);
 await redo();
 await expect.poll(getImage).toMatchObject({id:background,pixels:3,dirty:false});
 await expect.poll(ids).toEqual([consumer]);
 await undo();
 await expect.poll(getImage).toMatchObject({id:background,pixels:0,dirty:true});
 await expect.poll(ids).toEqual([consumer]);
 await undo();
 await expect.poll(ids).toEqual([]);
 await page.evaluate(()=>window.saveImages());
 await redo();
 await expect.poll(ids).toEqual([consumer]);
 await redo();
 await expect.poll(()=>page.evaluate(()=>window.images.items.get(window.images.focused.id).current.filename)).toBe('Sheet.bmp');
 assert.equal(await page.evaluate(id=>window.images.items.get(id).current.document.assetId,background),background);
 await expect.poll(ids).toEqual([consumer]);
 await page.evaluate(()=>window.disconnect());
 assert.deepEqual(errors,[]);
 console.log('History UI passed: keyboard undo/redo, saved baseline, save acknowledgements, dirty flags, selection, variables, prefabs, retained resource identities, contextual images, drafts, conversion, redo invalidation and history limits 1, 2, 50, 500.');
}finally{await browser.close();}
