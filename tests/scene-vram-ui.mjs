import assert from 'node:assert/strict';
import path from 'node:path';
import express from 'express';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{ConfigProvider,App}from'antd';
import{I18nProvider}from'./i18n/I18n';import GameWorld from'./components/gameWorld/GameWorld';
const scene={id:'09eb6402-2b16-40df-b310-195ca48922ac',name:'VRAM test',x:0,y:0,width:480,height:320,gridSize:8,
sceneType:'Top Down',script:[],actors:[],triggers:[],collisions:[],backgrounds:[0,1,2].map(layerId=>({layerId,selectedTilesetId:'de6e86ed-8e5d-42bf-9334-b1a0b1dcab71',tileMap:[[0]]}))};
function Fixture(){const[language,setLanguage]=useState('en_US');window.setLanguage=setLanguage;const[width,setWidth]=useState(700);window.setWorldWidth=setWidth;const[scenes,setScenes]=useState([scene]);const[selected,setSelected]=useState(scene);
const[utils,setUtils]=useState({projectPathFile:'fixture',localImagePath:location.origin,activeButton:'select',activeSubButton:''});
const[user,setUser]=useState({zoom:100});const[sprites,setSprites]=useState([]);
window.context={scenes,setScenes,elementSelected:selected,setElementSelected:setSelected,settingUtils:utils,setSettingUtils:setUtils,
userSettings:user,setUserSettings:setUser,settings:{},setSettings:()=>{},spriteResources:sprites,setSpriteResources:setSprites,
backgrounds:[],setBackgrounds:()=>{},scripts:{scripts:[]},prefabs:{prefabs:[]},palettes:{palettes:[]},variables:{variables:[]}};
return <ConfigProvider><App><I18nProvider language={language}><div style={{width,height:520}}><GameWorld resetPanelSize={()=>{}} setShowFloatButton={()=>{}} showFloatButton={true}/></div></I18nProvider></App></ConfigProvider>}
createRoot(document.getElementById('root')).render(<Fixture/>);` }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
  alias: { '@': frontend }, loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{ name: 'fixture', setup(builder) {
    builder.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
    builder.onResolve({ filter: /^\.\/GameElement$/ }, () => ({ path: 'element', namespace: 'fixture' }));
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ loader: 'tsx', resolveDir: frontend, contents: args.path === 'context'
      ? 'export default()=>window.context;'
      : `import React,{useEffect}from'react';import{publishSceneColorBudget}from'./utils/sceneColorBudgets';
export default function Element({sceneElement}){useEffect(()=>{publishSceneColorBudget(sceneElement.id,{total:0,colors:[],layers:[200,250,237].map((tileCount,layerId)=>({layerId,tileCount,colors:0,added:0,cumulative:0}))});window.publishShared=()=>publishSceneColorBudget(sceneElement.id,{total:0,colors:[],layers:[200,250,237].map((tileCount,layerId)=>({layerId,tileCount,colors:0,added:0,cumulative:0,vramTiles:{tileKeys:Array.from({length:tileCount},(_,i)=>'tile:'+i),animationTargets:0}}))});},[sceneElement]);return <div/>;}` }));
  } }],
});
const app = express();
app.get('/fixture.js', (_, response) => response.type('js').send(bundle.outputFiles[0].text));
app.get('/', (_, response) => response.type('html').send(`<div id="root"></div><script>
window.electronAPI=new Proxy({getProjectResourceUsage:async()=>({status:'error'})},{get:(target,key)=>target[key]??(async()=>({status:'success',fileImages:[],projects:[],localPath:location.origin}))});
</script><script src="/fixture.js"></script>`));
const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await expect(page.getByTestId('scene-bg-vram-usage')).toContainText('BG 70.0/64 KiB');
  await expect(page.getByTestId('scene-bg-vram-usage').locator('.ant-progress-status-exception')).toHaveCount(1);
  await expect(page.getByTestId('scene-obj-vram-usage')).toContainText('Sprites 0.0/32 KiB');
  const rom = await page.getByTestId('rom-usage').boundingBox();
  const minimap = await page.getByTestId('game-world-minimap-panel').boundingBox();
  const viewport = await page.getByTestId('game-world-viewport').boundingBox();
  assert.ok(rom && minimap);
  assert.ok(Math.abs(rom.width - minimap.width) < 1, 'ROM estimate must match the complete minimap panel width');
  assert.ok(Math.abs((viewport.y + viewport.height) - (minimap.y + minimap.height) - 74) < 2,
    'With a selected scene, the minimap aligns above the ROM card without reserving the taller VRAM card height');
  for (const [language, label, help, sharedHelp] of [['en_US','Estimated ROM','Run Build','shared identical tiles'],['pt_BR','ROM estimada','Execute o Build','tiles idênticos compartilhados'],['es_ES','ROM estimada','Ejecuta Build','tiles idénticos compartidos'],['fr_FR','ROM estimée','Lancez Build','tiles identiques partagés']]) {
    await page.evaluate(language => window.setLanguage(language), language);
    await expect(page.getByTestId('rom-usage')).toContainText(label);
    await page.getByTestId('rom-usage').hover();
    const romHelp = page.getByRole('tooltip').filter({ hasText: help });
    await expect(romHelp).toBeVisible();
    assert.ok(!(await romHelp.innerText()).includes('{source}'));
    await page.getByTestId('scene-vram-usage').hover();
    await expect(page.getByRole('tooltip').filter({ hasText: sharedHelp })).toBeVisible();
  }
  await page.evaluate(() => window.setWorldWidth(380));
  await expect(page.getByTestId('game-world-viewport')).toHaveCSS('width','380px');
  const narrowRom = await page.getByTestId('rom-usage').boundingBox();
  const narrowMap = await page.getByTestId('game-world-minimap-panel').boundingBox();
  assert.ok(Math.abs(narrowRom.width - narrowMap.width) < 1);
  await page.evaluate(() => window.publishShared());
  await expect(page.getByTestId('scene-bg-vram-usage')).toContainText('BG 40.0/64');
  await expect(page.getByTestId('scene-bg-vram-usage').locator('.ant-progress-status-exception')).toHaveCount(0);
  assert.deepEqual(errors, []);
  console.log('Scene VRAM UI passed: separate pools, BG overflow, localized ROM label/tooltip in four languages and matching minimap width.');
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
