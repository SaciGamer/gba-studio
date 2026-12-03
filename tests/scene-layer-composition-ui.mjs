import assert from 'node:assert/strict';
import path from 'node:path';
import {build} from 'esbuild';
import express from 'express';
import {chromium,expect} from '@playwright/test';
const frontend=path.resolve('src/renderer/frontend/src');
const sceneId='9b546bda-e28f-4950-89a4-010b7b180e28';
const tileId='e320cba3-5821-4fdf-8b3d-6d25c7d8dc72';
const [bundle, colorBudgetWorker, transitionMaskWorker]=await Promise.all([
build({stdin:{resolveDir:frontend,loader:'tsx',contents:`
import SceneColorWarning from './components/SceneColorWarning';import SceneColorizeUsage from './components/SceneColorizeUsage';import {I18nProvider} from './i18n/I18n';import React,{useState}from'react';import{createRoot}from'react-dom/client';import{ConfigProvider,App}from'antd';import{DndContext}from'@dnd-kit/core';import GameElement from'./components/gameWorld/GameElement';
import{getCachedSceneCanvas,deleteCachedSceneCanvas,getCachedSceneRenderParts}from'./utils/sceneRenderCache';
const scene={id:'${sceneId}',name:'Layer composition',x:20,y:20,width:32,height:16,gridSize:8,sceneType:'Adventure',backgrounds:[{layerId:3,backgroundId:'a761fbb9-77ab-4cb4-996f-e5bb3d31e7f9',x:0,y:0},{layerId:2,selectedTilesetId:'${tileId}',tileMap:[[0,-1,0,0]],tileMapCellOverrides:[{index:3,tileIndex:0,horizontalFlip:true,verticalFlip:true}],tileMapTilesetIds:[['${tileId}',null,'${tileId}',null]]},{layerId:0,backgroundId:'71fd274f-cefd-46b7-b6a9-2a7945a53f44',x:0,y:0}],actors:[],triggers:[],collisions:[]};
function Fixture(){const[fadeDirection,setFadeDirection]=useState(0);window.setFadeDirection=setFadeDirection;const[backgroundColorMode,setBackgroundColorMode]=useState('white');window.setBackgroundColorMode=setBackgroundColorMode;const[utils,setUtils]=useState({tileEditSceneId:null,tileEditLayerId:4,activeButton:'select',localImagePath:location.origin,projectPathFile:'fixture'});const[hidden,setHidden]=useState([]);
window.setGhost=value=>setUtils(previous=>({...previous,showTileLayerGhost:value}));window.setEdit=layer=>setUtils(previous=>({...previous,tileEditSceneId:layer===null?null:scene.id,tileEditLayerId:layer??4}));window.setHidden=setHidden;window.setColorOverflow=()=>{window.colorOverflow=true;setHidden([])};
window.layerOrder=()=>scene.backgrounds.map(layer=>layer.layerId);
window.cachePixel=(x,y)=>Array.from(getCachedSceneCanvas(scene.id)?.getContext('2d').getImageData(x,y,1,1).data??[]);
window.cacheParts=()=>Boolean(getCachedSceneRenderParts(scene.id)?.foreground);
window.testContext={backgrounds:[{id:'a761fbb9-77ab-4cb4-996f-e5bb3d31e7f9',filename:window.colorOverflow?'colors.svg':'front.svg'},{id:'71fd274f-cefd-46b7-b6a9-2a7945a53f44',filename:'back.svg'}],spriteResources:[],variables:{variables:[]},palettes:{palettes:[]},settingUtils:utils,setSettingUtils:setUtils,settings:{fadeDirection,backgroundColorMode,backgroundColor:'#336699'},setSettings:()=>{},setScenes:()=>{},setElementSelected:()=>{},userSettings:{zoom:100,hiddenBackgroundLayers:hidden}};
return <I18nProvider language="pt_BR"><ConfigProvider><App><DndContext><GameElement sceneElement={scene} isSelected={true} onSelect={()=>{}}/></DndContext>{utils.tileEditLayerId===4&&<><SceneColorWarning sceneId={scene.id}/><SceneColorizeUsage sceneId={scene.id} palettes={[{id:"c31bbe01-08b6-4dd3-9b88-a1e316ad1261",name:"Applied Blue",colors:Array(16).fill("#0000ff")}]}/></>}</App></ConfigProvider></I18nProvider>}
createRoot(document.getElementById('root')).render(<Fixture/>);
`},bundle:true,write:false,format:'esm',platform:'browser',jsx:'automatic',alias:{'@':frontend},loader:{'.png':'dataurl','.jpg':'dataurl'},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'context',setup(b){b.onResolve({filter:/AppContexts$/},()=>({path:'context',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const useGameElementContexts = ()=>window.testContext; export default useGameElementContexts;',loader:'js'}));}}]}),
build({entryPoints:[path.join(frontend,'utils/sceneLayerColorBudget.worker.ts')],bundle:true,write:false,format:'esm',platform:'browser'}),
build({entryPoints:[path.join(frontend,'utils/transitionMask.worker.ts')],bundle:true,write:false,format:'esm',platform:'browser'}),
]);
const app=express();app.get('/colors.svg',(_,r)=>r.type('svg').send('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="16">'+Array.from({length:256},(_,i)=>`<rect x="${i%32}" y="${Math.floor(i/32)}" width="1" height="1" fill="rgb(${Math.round((i%32)*255/31)},${Math.round(Math.floor(i/32)*255/31)},255)"/>`).join('')+'</svg>'));app.get('/sceneLayerColorBudget.worker.ts',(_,r)=>r.type('js').send(colorBudgetWorker.outputFiles[0].text));app.get('/transitionMask.worker.ts',(_,r)=>r.type('js').send(transitionMaskWorker.outputFiles[0].text));app.get('/test.js',(_,r)=>r.type('js').send(bundle.outputFiles[0].text));
app.get('/:file.svg',(req,r)=>r.type('svg').send(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="16"><path fill="${req.params.file==='front'?'red':req.params.file==='back'?'green':'blue'}" d="M0 0h${req.params.file==='front'?8:32}v16H0z${!['front','back'].includes(req.params.file)?' M4 4h4v4H4z':''}" fill-rule="evenodd"/>${!['front','back'].includes(req.params.file)?'<path fill="yellow" fill-opacity="0.5" d="M4 4h4v4H4z"/>':''}</svg>`));
app.get('/',(_,r)=>r.type('html').send(`<html><body><div id="root"></div><script>window.electronAPI={getCommonFontImages:async()=>({}),fetchImages:async folder=>({status:'success',localPath:location.origin,fileImages:folder==='tilesets'?['${tileId}.svg']:[]}),readImageBytes:async src=>Array.from(new Uint8Array(await(await fetch(src)).arrayBuffer()))};</script><script type="module" src="/test.js"></script></body></html>`));
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${server.address().port}`);
 await expect.poll(()=>page.evaluate(()=>window.cachePixel(0,0))).toEqual([255,0,0,255]);
 const sceneSurface=page.locator('canvas[data-scene-id]').locator('..');
 await expect(sceneSurface).toHaveCSS('background-color','rgb(255, 255, 255)');
 await page.evaluate(()=>window.setFadeDirection(1));
  await expect(sceneSurface).toHaveCSS('background-color','rgb(255, 255, 255)');
  await page.evaluate(()=>window.setBackgroundColorMode('black'));
 await expect(sceneSurface).toHaveCSS('background-color','rgb(0, 0, 0)');
  await page.evaluate(()=>window.setBackgroundColorMode('custom'));
  await expect(sceneSurface).toHaveCSS('background-color','rgb(49, 99, 156)');
  await page.evaluate(()=>window.setBackgroundColorMode('white'));
 await page.evaluate(()=>window.setFadeDirection(0));
 await expect(sceneSurface).toHaveCSS('background-color','rgb(255, 255, 255)');

 await expect.poll(()=>page.evaluate(()=>window.cachePixel(16,0))).toEqual([0,0,255,255]);
 assert.deepEqual(await page.evaluate(()=>window.cachePixel(8,0)),[0,128,0,255]);
 assert.equal(await page.evaluate(()=>window.cacheParts()),true);
 assert.deepEqual(await page.evaluate(()=>window.cachePixel(24,0)),[255,255,0,255],'inactive painted cells preserve both flips');
 assert.deepEqual(await page.evaluate(()=>window.layerOrder()),[3,2,0],'Rendering must not reorder saved layers');
 await expect(page.getByTestId('scene-foreground-layers')).toBeAttached();
 await page.evaluate(()=>window.setEdit(2));
 const pixel=()=>page.locator('canvas[data-scene-id]').evaluate(c=>Array.from(c.getContext('2d').getImageData(0,0,1,1).data));
 await expect.poll(async()=> (await pixel())[0]).toBeGreaterThan(0);
 await expect.poll(async()=> (await pixel())[2]).toBeGreaterThan(0);
 await page.evaluate(()=>window.setGhost(false));
 await expect.poll(pixel).toEqual([0,0,255,255]);
 assert.deepEqual(await page.locator('canvas[data-scene-id]').evaluate(c=>Array.from(c.getContext('2d').getImageData(8,0,1,1).data)),[0,0,0,0],'ghost off shows only current layer, including transparent holes');
 assert.deepEqual(await page.evaluate(()=>window.cachePixel(0,0)),[255,0,0,255],'isolating an editor layer must not overwrite the world cache');
 await page.evaluate(()=>window.setGhost(true));
 await expect.poll(async()=> (await pixel())[0]).toBeGreaterThan(0);
 await expect.poll(async()=> (await pixel())[2]).toBeGreaterThan(0);
 await page.evaluate(()=>window.setEdit(null));
 await expect.poll(()=>page.evaluate(()=>window.cachePixel(0,0))).toEqual([255,0,0,255]);
 assert.deepEqual(await page.evaluate(()=>window.cachePixel(24,0)),[255,255,0,255],'world composition must not restore partial alpha after leaving layer editing');
 await page.evaluate(id=>window.setHidden([id+':3']),sceneId);
 await expect.poll(()=>page.evaluate(()=>window.cachePixel(0,0))).toEqual([0,0,255,255]);
 await expect(page.getByTestId('scene-color-budget')).toHaveCount(0);
 await expect(page.getByTestId('scene-colorize-usage')).toContainText('Cores: 4/255');
 await expect(page.getByTestId('scene-applied-palette-slots').getByLabel('Applied Blue')).toHaveCount(1);
 const slots=page.getByTestId('scene-used-color-slots');
 await expect(slots.locator('[data-color-state="used"]')).toHaveCount(4);
 await expect(slots.locator('[data-color-state="empty"]')).toHaveCount(251);
 await expect(slots.locator('[data-color-state="transparent"]')).toHaveCount(1);
 assert.deepEqual(await slots.locator('[data-color-state="used"]').evaluateAll(nodes=>nodes.map(node=>node.dataset.color).sort()),['#0000ff','#008400','#ff0000','#ffff00']);
 await page.evaluate(()=>window.setColorOverflow());
 await expect(page.getByTestId('scene-pending-events')).toBeVisible();
 await expect(page.getByTestId('scene-color-warning')).toHaveCount(0);
 await expect(page.getByTestId('scene-pending-events')).not.toHaveAttribute('role','button');
 await page.evaluate(()=>window.setEdit(4));
 await expect(page.getByTestId('scene-colorize-usage')).toContainText('Cores: 258/255');
 await expect(slots).toHaveAttribute('data-full','true');
 await expect(slots.locator('[data-color-state="used"]')).toHaveCount(255);
 await expect(slots.locator('[data-color-state="empty"]')).toHaveCount(0);
 await expect(page.getByTestId('scene-colorize-usage')).toContainText('3 cores adicionais');
 await expect(page.getByTestId('scene-color-warning-details')).toContainText('Layer 3:');
 await expect(page.getByTestId('scene-color-warning-details')).toContainText('acrescenta cores acima do limite');
 await expect(page.getByTestId('scene-color-warning-details')).toHaveClass(/ant-alert-info/);
 await expect(page.getByTestId('scene-color-warning-details')).toContainText('Um badge identifica cada layer');
 assert.deepEqual(errors,[]);
 console.log('Real scene preview passed: custom layer 2 below background 3, transparency, complete cache, hidden layers, edit/world transitions and immutable order.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
