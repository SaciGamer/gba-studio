import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';

const filename='src/renderer/frontend/src/components/gameWorld/GameWorld.tsx';
const source=ts.createSourceFile(filename,fs.readFileSync(filename,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const handlers={};
function visit(node){if(ts.isVariableDeclaration(node)&&['handleKeyDown','enterSceneEditingLayer'].includes(node.name.getText(source)))handlers[node.name.getText(source)]=`const ${node.getText(source)};`;ts.forEachChild(node,visit);}
visit(source);assert.equal(Object.keys(handlers).length,2);
const bundle=await build({stdin:{resolveDir:path.resolve('src/renderer/frontend/src'),loader:'ts',contents:`
import{isModalOpen}from'./utils/isModalOpen';import{isTextEditingTarget}from'./utils/isTextEditingTarget';import{ETypeScene}from'./providers/contexts/interfaces/ISceneElement';
let cleanup=()=>{};
window.mount=(sceneType,editing=false)=>{
 cleanup();const selectedScene={id:'0f1d94d8-d1a8-416b-b4b6-ecc23347fc01',sceneType},scenes=[selectedScene],selectedObject=null;
 let settingUtils={tileEditSceneId:editing?selectedScene.id:null,tileEditLayerId:editing?2:4,activeButton:editing?'tiles':'select',activeSubButton:'',activeSceneObject:null,activeTriggerId:null};
 const setSettingUtils=update=>{settingUtils=update(settingUtils);};
 ${handlers.handleKeyDown}
 ${handlers.enterSceneEditingLayer}
 document.addEventListener('keydown',enterSceneEditingLayer,true);document.addEventListener('keydown',handleKeyDown);
 cleanup=()=>{document.removeEventListener('keydown',enterSceneEditingLayer,true);document.removeEventListener('keydown',handleKeyDown);};
 window.current=()=>settingUtils;
};`},bundle:true,write:false,platform:'browser',format:'iife'});
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.setContent('<button id="events-tab" role="tab">Events</button><input id="field"><div id="modal" role="dialog" style="display:none">Modal</div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 for(const type of ['Point Click','Logo','Adventure'])for(const editing of [false,true]){
  await page.evaluate(({type,editing})=>window.mount(type,editing),{type,editing});await page.locator('#events-tab').focus();await page.keyboard.press('5');
  const state=await page.evaluate(()=>window.current());assert.equal(state.tileEditSceneId,'0f1d94d8-d1a8-416b-b4b6-ecc23347fc01');assert.equal(state.tileEditLayerId,4);assert.equal(state.activeButton,'select');
 }
 for(const type of ['Point Click','Logo']){await page.evaluate(type=>window.mount(type),type);await page.keyboard.press('2');assert.equal((await page.evaluate(()=>window.current())).tileEditLayerId,4);}
 for(const type of ['Point Click','Logo'])for(const editing of [false,true]){
  await page.evaluate(({type,editing})=>window.mount(type,editing),{type,editing});await page.locator('#events-tab').focus();await page.keyboard.press('3');
  const state=await page.evaluate(()=>window.current());assert.equal(state.tileEditLayerId,2,'3 selects Layer 2');assert.equal(state.tileEditSceneId,null,'Bitmap layer stays outside the tile editor');assert.equal(state.activeButton,'select');
  await page.keyboard.press('5');assert.equal((await page.evaluate(()=>window.current())).tileEditLayerId,4);assert.equal((await page.evaluate(()=>window.current())).tileEditSceneId,'0f1d94d8-d1a8-416b-b4b6-ecc23347fc01');
 }
 await page.evaluate(()=>window.mount('Adventure'));await page.keyboard.press('3');assert.equal((await page.evaluate(()=>window.current())).tileEditLayerId,2);assert.equal((await page.evaluate(()=>window.current())).tileEditSceneId,'0f1d94d8-d1a8-416b-b4b6-ecc23347fc01');

 await page.evaluate(()=>window.mount('Point Click'));await page.locator('#field').focus();await page.keyboard.press('5');assert.equal((await page.evaluate(()=>window.current())).tileEditSceneId,null);
 await page.locator('#events-tab').focus();await page.locator('#modal').evaluate(el=>el.style.display='block');await page.keyboard.press('5');assert.equal((await page.evaluate(()=>window.current())).tileEditSceneId,null);
 await page.locator('#modal').evaluate(el=>el.style.display='none');await page.keyboard.press('Control+5');assert.equal((await page.evaluate(()=>window.current())).tileEditSceneId,null);
 assert.deepEqual(errors,[]);console.log('Layer shortcuts: 3 selects Layer 2 without enabling bitmap tile editing; 5 opens Events; regular layers, legacy 2, focus and input/modal/modifier guards passed.');
}finally{await browser.close();}
