import assert from 'node:assert/strict';import path from 'node:path';
import {build} from 'esbuild';import express from 'express';import {chromium} from 'playwright';
const frontend=path.resolve('src/renderer/frontend/src');
const bundle=await build({stdin:{resolveDir:frontend,loader:'tsx',contents:`
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{ConfigProvider,App}from'antd';import{DndContext}from'@dnd-kit/core';import GameElement from'./components/gameWorld/GameElement';
const empty=()=>Array.from({length:12},()=>Array(16).fill(-1));
const map=empty(),autoTileMap=empty(),ids=Array.from({length:12},()=>Array(16).fill(null));
autoTileMap[2][2]=0;for(let y=2;y<4;y++)for(let x=2;x<4;x++){map[y][x]=0;ids[y][x]='auto-tile:auto';}
map[2][5]=0;ids[2][5]='tiles';
const initial={id:'scene',name:'Mixed',script:[{id:'pending-event',command:'EVENT_CALL_SCRIPT',args:{scriptId:''}}],x:40,y:40,width:128,height:96,gridSize:8,sceneType:'Top Down',backgrounds:[{layerId:0,tileMap:map,tileMapTilesetIds:ids,autoTileMap,tileMapCellOverrides:[{index:37,tileIndex:0,horizontalFlip:true}]}],actors:[],triggers:[],collisions:[]};
function Fixture(){const[scenes,setScenes]=useState([initial]);const[utils,setUtils]=useState({tileEditSceneId:'scene',tileEditLayerId:0,activeButton:'select',activeSubButton:'',localImagePath:location.origin,projectPathFile:'fixture'});
window.selectTile=tile=>setScenes(scenes=>scenes.map(scene=>({...scene,backgrounds:scene.backgrounds.map(layer=>({...layer,selectedTiles:[tile],selectedTilesetId:'tiles'}))})));window.setBrush=brush=>setUtils(s=>({...s,activeButton:'tiles',activeSubButton:brush}));window.setErase=()=>setUtils(s=>({...s,activeButton:'erase',activeSubButton:'8px'}));window.scenes=scenes;window.reset=()=>setScenes([structuredClone(initial)]);
window.testContext={backgrounds:[],spriteResources:[],variables:{variables:[]},palettes:{palettes:[]},settingUtils:utils,setSettingUtils:setUtils,settings:{autoTileSlots:[{autoTileId:'auto',tileSize:16,parts:Array(47).fill(0)}]},setSettings:()=>{},setScenes,setElementSelected:()=>{},userSettings:{zoom:100,showTileEditorGrid:true}};
return <ConfigProvider theme={{token:{colorPrimary:"#b03060"}}}><App><DndContext><GameElement sceneElement={scenes[0]} isSelected={true} onSelect={()=>{}} onMoveChangeScenePreview={()=>{}}/></DndContext></App></ConfigProvider>}
createRoot(document.getElementById('root')).render(<Fixture/>);`},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',alias:{'@':frontend},loader:{'.png':'dataurl','.jpg':'dataurl'},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'context',setup(b){b.onResolve({filter:/AppContexts$/},()=>({path:'context',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const useGameElementContexts=()=>window.testContext;export default useGameElementContexts;',loader:'js'}));}}]});
const app=express();app.get('/test.js',(_,r)=>r.type('js').send(bundle.outputFiles[0].text));
for(const name of ['auto','tiles'])app.get('/'+name+'.svg',(_,r)=>r.type('svg').send(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><path fill="${name==='auto'?'green':'blue'}" d="M0 0h64v64H0z"/></svg>`));
app.get('/',(_,r)=>r.type('html').send(`<html><body><div id="root"></div><script>window.electronAPI={getCommonFontImages:async()=>({}),fetchImages:async folder=>({status:'success',localPath:location.origin,fileImages:folder==='auto-tiles'?['auto.svg']:folder==='tilesets'?['tiles.svg']:[]}),readImageBytes:async src=>Array.from(new Uint8Array(await(await fetch(src)).arrayBuffer()))};</script><script src="/test.js"></script></body></html>`));
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:800,height:600}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 const canvas=page.locator('canvas[data-scene-id="scene"]');await canvas.waitFor();await page.waitForFunction(()=>document.querySelector('canvas[data-scene-id]')?.width===128);
 const warning=page.getByTestId('scene-pending-events');await warning.waitFor();
 assert.equal(await warning.evaluate(node=>node.parentElement.parentElement===node.closest('.game-element')),true,'Scene warning is outside the isolated canvas stacking context');
 assert.equal(await warning.locator('.ant-badge-count').evaluate(node=>{const r=node.getBoundingClientRect();return node.closest('[data-testid="scene-pending-events"]').contains(document.elementFromPoint(r.x+r.width/2,r.y+1));}),true,'Selected scene title must not cover the badge');
 const box=await canvas.boundingBox(),point=(col,row)=>({x:box.x+col*8+4,y:box.y+row*8+4});
 async function drag(a,b){await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:5});await page.mouse.up();}
 // Start the area directly on an occupied autotile, ending on a regular tile.
 await page.mouse.move(point(2,2).x,point(2,2).y);await page.mouse.down();
 await page.mouse.move(point(5,3).x,point(5,3).y,{steps:5});
 const outlines=page.locator('.game-element rect[stroke="#b03060"]');
 await page.locator('.game-element rect[stroke="#b03060"][stroke-dasharray]').first().waitFor({timeout:5000});
 await page.mouse.up();
 await outlines.and(page.locator('rect:not([stroke-dasharray])[stroke-width="1"]')).first().waitFor({timeout:5000});
 await page.keyboard.press('Control+c');
 await page.mouse.move(point(8,4).x,point(8,4).y);await page.keyboard.press('Control+v');
 await page.waitForFunction(()=>window.scenes[0].backgrounds[0].autoTileMap[4]?.[8]===0);
 let layer=await page.evaluate(()=>window.scenes[0].backgrounds[0]);assert.equal(layer.autoTileMap[2][2],0);assert.equal(layer.tileMapTilesetIds[4][11],'tiles');assert.ok(layer.tileMapCellOverrides.some(item=>item.index===75&&item.horizontalFlip));
 // Drag the selected mixed area; source units disappear and destination retains identity.
 await drag(point(8,4),point(10,6));await page.waitForFunction(()=>window.scenes[0].backgrounds[0].autoTileMap[6]?.[10]===0);
 layer=await page.evaluate(()=>window.scenes[0].backgrounds[0]);assert.equal(layer.autoTileMap[4][8],-1);assert.equal(layer.tileMapTilesetIds[6][13],'tiles');assert.equal(layer.autoTileMap[2][2],0);
 await page.keyboard.press('Control+x');await page.waitForFunction(()=>window.scenes[0].backgrounds[0].autoTileMap[6]?.[10]===-1);
 await page.mouse.move(point(6,8).x,point(6,8).y);await page.keyboard.press('Control+v');await page.waitForFunction(()=>window.scenes[0].backgrounds[0].autoTileMap[8]?.[6]===0);
 await page.keyboard.press('Delete');await page.waitForFunction(()=>window.scenes[0].backgrounds[0].autoTileMap[8]?.[6]===-1);
 await page.evaluate(()=>{window.reset();window.setErase()});
 await page.mouse.click(point(5,2).x,point(5,2).y);
 await page.waitForFunction(()=>window.scenes[0].backgrounds[0].tileMap[2][5]===-1);
 layer=await page.evaluate(()=>window.scenes[0].backgrounds[0]);
 assert.ok(!layer.tileMapCellOverrides.some(item=>item.index===37),'erase removes flip metadata with the tile');
 // Exercise all three painting paths after switching tools.
 await page.evaluate(()=>{window.reset();window.setBrush('pencil')});
 await page.waitForFunction(()=>window.scenes[0].backgrounds[0].tileMap[2][5]===0);
 // The picker selection is stored on the scene/layer, as in the real editor.
 await page.evaluate(()=>{window.selectTile(1);window.setBrush('square')});
 await page.waitForTimeout(50);
 await page.mouse.move(point(7,6).x,point(7,6).y);await page.mouse.down();
 await page.mouse.move(point(9,7).x,point(9,7).y,{steps:3});
 assert.equal(await page.evaluate(()=>window.scenes[0].backgrounds[0].tileMap[7][9]),-1,'stroke is not committed until release');
 assert.deepEqual(await canvas.evaluate(node=>Array.from(node.getContext('2d').getImageData(9*8+4,7*8+4,1,1).data)),[0,0,255,255],'paint is visible before scene data is committed');
 await page.mouse.move(point(8,6).x,point(8,6).y);
 assert.equal(await canvas.evaluate(node=>node.getContext('2d').getImageData(9*8+4,7*8+4,1,1).data[3]),0,'shrinking the rectangle restores the original canvas');
 await page.mouse.move(point(9,7).x,point(9,7).y);await page.mouse.up();
 await page.waitForFunction(()=>window.scenes[0].backgrounds[0].tileMap[7][9]===1);
 assert.equal(await page.evaluate(()=>window.scenes[0].backgrounds[0].tileMap[6][7]),1);
 await page.evaluate(()=>window.setBrush('pencil'));
 await page.mouse.click(point(10,8).x,point(10,8).y);
 await page.waitForFunction(()=>window.scenes[0].backgrounds[0].tileMap[8][10]===1);
 await page.evaluate(()=>{window.selectTile(2);window.setBrush('same')});
 await page.mouse.click(point(10,8).x,point(10,8).y);
 await page.waitForFunction(()=>window.scenes[0].backgrounds[0].tileMap[8][10]===2);
 assert.equal(await page.evaluate(()=>window.scenes[0].backgrounds[0].tileMap[6][7]),2);
 assert.deepEqual(errors,[]);
 console.log('Real map editor mixed selection passed: rectangle from occupied autotile, tileset/autotile copy, paste, drag move, cut, delete and preserved flips.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
