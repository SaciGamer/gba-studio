import assert from 'node:assert/strict';import path from 'node:path';
import {build} from 'esbuild';import express from 'express';import {chromium} from 'playwright';
const frontend=path.resolve('src/renderer/frontend/src');
const bundle=await build({stdin:{resolveDir:frontend,loader:'tsx',contents:`
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{ConfigProvider,App}from'antd';import{DndContext}from'@dnd-kit/core';import GameElement from'./components/gameWorld/GameElement';
const empty=()=>Array.from({length:12},()=>Array(16).fill(-1));
const map=empty(),autoTileMap=empty(),ids=Array.from({length:12},()=>Array(16).fill(null));
autoTileMap[2][2]=0;for(let y=2;y<4;y++)for(let x=2;x<4;x++){map[y][x]=0;ids[y][x]='auto-tile:auto';}
map[2][5]=0;ids[2][5]='tiles';
const initial={id:'72ee15fd-00b3-4a63-9508-05df26f3e245',name:'Mixed',script:[{id:'3bf84dc1-53e5-4942-9a96-90d1ef39e4c3',command:'EVENT_CALL_SCRIPT',args:{scriptId:''}}],x:40,y:40,width:128,height:96,gridSize:8,sceneType:'Top Down',backgrounds:[{layerId:0,selectedTilesetId:'tiles',paintPaletteId:'__slot__:0',tileMap:map,tileMapTilesetIds:ids,autoTileMap,tileMapCellOverrides:[{index:37,tileIndex:0,horizontalFlip:true}]}],actors:[],triggers:[],collisions:[]};
function Fixture(){const[scenes,setScenes]=useState([initial]);const[utils,setUtils]=useState({tileEditSceneId:'72ee15fd-00b3-4a63-9508-05df26f3e245',tileEditLayerId:0,activeButton:'select',activeSubButton:'',localImagePath:location.origin,projectPathFile:'fixture'});
window.setErase=()=>setUtils(s=>({...s,activeButton:'erase',activeSubButton:'8px'}));window.colorizeTool=erase=>setUtils(s=>({...s,activeButton:'colorize',activeSubButton:erase?'subAction2':'subAction1'}));window.scenes=scenes;window.reset=()=>setScenes([structuredClone(initial)]);
window.testContext={backgrounds:[],spriteResources:[],variables:{variables:[]},palettes:{palettes:[{id:'08467e64-a9f4-4494-903b-b14e2344d4c4',name:'Blue',colors:Array(16).fill('#0000ff')}]},settingUtils:utils,setSettingUtils:setUtils,settings:{colorPaletteIds:['08467e64-a9f4-4494-903b-b14e2344d4c4'],autoTileSlots:[{autoTileId:'auto',tileSize:16,parts:Array(47).fill(0)}]},setSettings:()=>{},setScenes,setElementSelected:()=>{},userSettings:{zoom:100,showTileEditorGrid:true}};
return <ConfigProvider theme={{token:{colorPrimary:"#b03060"}}}><App><DndContext><GameElement sceneElement={scenes[0]} isSelected={true} onSelect={()=>{}} onMoveChangeScenePreview={()=>{}}/></DndContext></App></ConfigProvider>}
createRoot(document.getElementById('root')).render(<Fixture/>);`},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',alias:{'@':frontend},loader:{'.png':'dataurl','.jpg':'dataurl'},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'context',setup(b){b.onResolve({filter:/AppContexts$/},()=>({path:'context',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const useGameElementContexts=()=>window.testContext;export default useGameElementContexts;',loader:'js'}));}}]});
const app=express();app.get('/test.js',(_,r)=>r.type('js').send(bundle.outputFiles[0].text));
for(const name of ['auto','tiles'])app.get('/'+name+'.svg',(_,r)=>r.type('svg').send(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><path fill="${name==='auto'?'green':'blue'}" d="M0 0h64v64H0z"/></svg>`));
app.get('/',(_,r)=>r.type('html').send(`<html><body><div id="root"></div><script>window.electronAPI={getCommonFontImages:async()=>({}),fetchImages:async folder=>({status:'success',localPath:location.origin,fileImages:folder==='auto-tiles'?['auto.svg']:folder==='tilesets'?['tiles.svg']:[]}),readImageBytes:async src=>Array.from(new Uint8Array(await(await fetch(src)).arrayBuffer()))};</script><script src="/test.js"></script></body></html>`));
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:800,height:600}});page.setDefaultTimeout(10000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 const canvas=page.locator('canvas[data-scene-id="72ee15fd-00b3-4a63-9508-05df26f3e245"]');await canvas.waitFor();
 await page.waitForFunction(()=>document.querySelector('canvas[data-scene-id]')?.width===128);
 const box=await canvas.boundingBox(),point=(col,row)=>({x:box.x+col*8+4,y:box.y+row*8+4});
 async function boxDrag(a,b,erase){await page.evaluate(erase=>window.colorizeTool(erase),erase);await page.mouse.move(point(...a).x,point(...a).y);await page.mouse.down();await page.mouse.move(point(...b).x,point(...b).y,{steps:5});}
 await boxDrag([1,1],[4,3],false);
 const preview=page.getByTestId('colorize-area-preview');await preview.waitFor();
 assert.equal(await preview.locator('rect').getAttribute('stroke'),'#b03060','Colorize preview follows the active theme');
 assert.equal(await preview.evaluate(node=>node.style.width),'32px');assert.equal(await preview.evaluate(node=>node.style.height),'24px');
 assert.equal(await page.evaluate(()=>window.scenes[0].backgrounds[0].tilePaletteIds?.[2]?.[2]??null),null,'drag only previews until release');
 await page.mouse.up();await preview.waitFor({state:'detached'});
 let colors=await page.evaluate(()=>window.scenes[0].backgrounds[0].tilePaletteIds);
 for(let row=0;row<12;row++)for(let col=0;col<16;col++)assert.equal(colors[row][col],row>=1&&row<=3&&col>=1&&col<=4?'__slot__:0':null);
 await boxDrag([4,3],[2,2],true);await preview.waitFor();await page.mouse.up();
 colors=await page.evaluate(()=>window.scenes[0].backgrounds[0].tilePaletteIds);
 for(let row=1;row<=3;row++)for(let col=1;col<=4;col++)assert.equal(colors[row][col],row>=2&&col>=2?'__original__':'__slot__:0','reverse erase clears only its rectangle');
 await page.evaluate(()=>window.colorizeTool(false));await page.waitForFunction(()=>document.querySelector('canvas[data-scene-id]')?.dataset.editTool==='colorize:subAction1');await page.mouse.click(point(7,7).x,point(7,7).y);
 assert.equal(await page.evaluate(()=>window.scenes[0].backgrounds[0].tilePaletteIds[7][7]),'__slot__:0','click applies a one-cell rectangle');
 assert.deepEqual(errors,[]);
 console.log('Colorize apply/erase rectangle drag passed: filled interior, reverse direction, preview before release and preserved outside cells.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
