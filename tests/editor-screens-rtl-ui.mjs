import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useRef,useState} from 'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider,theme}from'antd';import ar from'antd/locale/ar_EG';import en from'antd/locale/en_US';
import{I18nProvider,useI18n,getLanguageDirection}from'./i18n/I18n';import Settings from'./components/pages/engine/Settings';import Defaults from'./components/RightPanelGWSettings';import GameWorld from'./components/gameWorld/GameWorld';import SpriteEditor from'./components/SpriteEditor';import TileAnimationEditor from'./components/TileAnimationEditor';import AssetLibraryEditor from'./components/resourceEditors/AssetLibraryEditor';import DialogueReviewEditor from'./components/resourceEditors/DialogueReviewEditor';import SfxGenerator from'./components/resourceEditors/SfxGenerator';import CollapseEventManager from'./components/events/CollapseEventManager';import LeftPanel from'./components/LeftPanel';import{MusicEditorWorkspaceProvider,useMusicEditorWorkspace}from'./components/resourceEditors/MusicEditorWorkspace';
import { HistoryContext } from './providers/HistoryProvider';
import { ImageSession } from './components/resourceEditors/image/ImageSession';
import { ImageContext } from './components/resourceEditors/image/ImageContext';
import ImageHost from './components/resourceEditors/image/ImageHost';
import { createDocument } from '../../../shared/pixelImage/model';
const sceneId='225dcf76-7d38-48ef-90a7-1b4687fc86a6';
const spriteId='44444444-4444-4444-8444-444444444444';
const spriteState={id:'55555555-5555-4555-8555-555555555555',name:'Default',type:'cursor',animations:[{id:'66666666-6666-4666-8666-666666666666',name:'Idle',type:'idle',frames:[],canvasFrames:[{id:'88888888-8888-4888-8888-888888888888',width:16,height:16,pieces:[]}]},{id:'77777777-7777-4777-8777-777777777777',name:'Hover',type:'hover',frames:[],canvasFrames:[{id:'99999999-9999-4999-8999-999999999999',width:16,height:16,pieces:[]}]}]};
const initialScene={id:sceneId,_resourceType:'scene',name:'Authored Scene',x:0,y:0,width:240,height:160,sceneType:'Top Down',gridSize:8,actors:[],triggers:[],collisions:[],backgrounds:[],script:[{id:'4b0f16bb-a935-46d4-b6a9-4de5f8e2eea1',version:1,command:'EVENT_DISPLAY_DIALOGUE',args:{text:'Authored dialogue stays unchanged'}},{id:'5f3a0bb7-bdf0-47d8-b8ce-f749d5ce7aee',version:1,command:'EVENT_MENU_OPEN',args:{prompt:'Authored question',options:['Authored A','Authored B']}}]};
const backgrounds = ['UserBackground.png', 'Sky.bmp', 'A very long image project name that needs ellipsis.bmp'].map((filename,index) => ({
  id: crypto.randomUUID(), folder:'backgrounds', filename, sourceKind:index === 0 ? 'raster' : 'gbaimage',
}));
const spriteAssets = Object.fromEntries(['avatars','emotes','ui'].map(folder=>[folder,[
  {id:crypto.randomUUID(),folder,filename:'SpriteOnly-'+folder+'.bmp',sourceKind:'raster'}
]]));
window.electronAPI=new Proxy({fetchImages:async folder=>({status:'success',localPath:location.origin,
  fileImages:folder==='backgrounds'?backgrounds.map(item=>item.filename):folder==='sprites'?['FixtureSprite.png','Layered.bmp']:spriteAssets[folder]?.map(item=>item.filename)??[],
  assets:folder==='backgrounds'?backgrounds:folder==='sprites'?[{id:sceneId,folder,filename:'Layered.bmp',sourceKind:'gbaimage'}]:spriteAssets[folder],
}),getCommonFontImages:async()=>({}),getProjectResourceUsage:async()=>({status:'error'})},{get:(target,key)=>target[key]??((String(key).startsWith('on')||key==='subscribe')?()=>()=>{}:key==='send'||key==='removeListener'?()=>{}:async()=>({status:'success',fileImages:[],projects:[],localPath:location.origin}))});
function ImageFixture() {
  const [session] = useState(() => new ImageSession());
  window.imageSession = session;
  return <ImageContext.Provider value={session}><HistoryContext.Provider value={{canUndo:false,canRedo:false,limit:50,
    undo:()=>session.restore(window.beforeDrag),redo:()=>session.restore(window.afterDrag)}}>
    <button id="open-pixels" onClick={() => session.open({id:sceneId,origin:{view:'images'}})}>Open</button>
    <ImageHost view={4}/>
  </HistoryContext.Provider></ImageContext.Provider>;
}
window.electronAPI.imageEditor = {
  onChange: () => () => {}, onError: () => () => {},
  async request(session, command) {
    if (command === 'info') return {ok:true,value:{session:sceneId,recoveries:[]}};
    if (command === 'decode') return {ok:true,value:window.imageSession.clipboard.clip};
    if (command !== 'open') return {ok:true,value:false};
    const recipe = {width:32,height:16,outputProfile:'indexed16',mode:'indexed16',grid:{x:0,y:0,width:8,height:8}};
    const document = createDocument(recipe,'Pixel fixture',sceneId);
    return {ok:true,value:{image:{document,filename:'Maré #1.bmp',folder:'sprites',storage:'gbaimage',revision:crypto.randomUUID()},
      fingerprint:'fixture',missing:[]}};
  },
};
function MusicSidebarFixture(){const workspace=useMusicEditorWorkspace();React.useEffect(()=>{workspace.setAssets([{id:'music-fixture',name:'fixture.xm',url:location.origin+'/fixture.xm',extension:'xm',musicRole:'project'}]);workspace.setSelectedAssetId('music-fixture');workspace.setEditorInfo({title:'Fixture',artist:'',format:'XM',capabilities:{maxInstruments:4},channels:2,patterns:1,instruments:2,tempo:125,speed:6,speedEditable:true,selectedChannel:0,selectedPattern:0,patternName:'',patternRows:64,patternMinimumRows:1,patternEvents:0,patternNameEditable:false,patternLengthEditable:false,patternOrderEditable:false,selectedInstrument:1,scratch:false,canonicalProject:true,channelMuteStates:[false,false],channelMuted:false,channelVolume:64,channelPan:0,instrumentCategories:{'1':'Duty','2':'Wave'}})},[]);return <LeftPanel musicEditorMode/>;}
function Views({view,rect}){const{t,language}=useI18n();window.uiText=t;const direction=getLanguageDirection(language);
if(view==='image-editor')return <div dir={direction}><ImageFixture/></div>;
if(view==='sound-library')return <div dir={direction} style={{height:850}}><AssetLibraryEditor kind="sounds"/></div>;
if(view==='palettes')return <div dir={direction} style={{height:850}}><AssetLibraryEditor kind="palettes"/></div>;
if(view==='world')return <div dir={direction} style={{position:'absolute',left:rect.left+(direction==='rtl'?90:0),top:rect.top,width:rect.width,height:rect.height}}><GameWorld resetPanelSize={()=>{}} setShowFloatButton={()=>{}} showFloatButton={true}/></div>;
return <div dir={direction} style={{height:850,width:'100%',minWidth:0}}>{view==='settings'?<Settings/>:view==='defaults'?<div style={{width:400,marginInlineStart:24}}><Defaults controllerView={()=>{}}/></div>:view==='sprites'?<SpriteEditor/>:view==='tile-animation'?<TileAnimationEditor scene={{...initialScene,tileAnimations:[{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',layerId:0,targetTileIndex:0,frameTileIndices:[0,1],durationFrames:8,loop:true,initialFrame:0,collapsed:true}]}} layerId={0} onChange={()=>{}}/>:view==='dialogue'?<DialogueReviewEditor/>:view==='sound'?<SfxGenerator onSaved={()=>{}}/>:view==='events'?<CollapseEventManager scripts={initialScene.script}/>:view==='left-panel'?<div style={{paddingLeft:400}}><LeftPanel/></div>:view==='music-panel'?<MusicEditorWorkspaceProvider><MusicSidebarFixture/></MusicEditorWorkspaceProvider>:<AssetLibraryEditor kind={view==='background'?'images':'music'}/>}</div>;}
function Harness(){const[language,setLanguage]=useState('en_US'),[view,setView]=useState('settings'),[rect,setRect]=useState({left:170,top:70,width:700,height:520});const[dark,setDark]=useState(false);window.setDark=setDark;window.setLanguage=setLanguage;window.setView=setView;window.setRect=setRect;
const[settings,setSettings]=useState({fadeDirection:1,backgroundColorMode:'white',inputMap:{},startSceneId:sceneId,startX:8,startY:12,startDirection:'right',startMoveSpeed:1,startAnimSpeed:6,colorPaletteIds:[],playerSpriteId:spriteId});const[project,setProject]=useState({name:'Authored Project',author:'Authored Author'});const[scenes,setScenes]=useState([initialScene]);const[selected,setSelected]=useState(initialScene);const[utils,setUtils]=useState({projectPathFile:'fixture',localImagePath:location.origin,activeButton:'select',activeSubButton:''});const[user,setUser]=useState({zoom:100});const userRef=useRef(user);userRef.current=user;const[sprites,setSprites]=useState([{id:spriteId,name:'FixtureSprite.png',filename:'FixtureSprite.png',path:location.origin+'/FixtureSprite.png',playerAnimationStates:[spriteState]}]);
window.context={settings,setSettings,project,setProject,scenes,setScenes,elementSelected:selected,setElementSelected:setSelected,settingUtils:utils,setSettingUtils:setUtils,userSettings:user,userSettingsRef:userRef,setUserSettings:setUser,spriteResources:sprites,setSpriteResources:setSprites,backgrounds:[],setBackgrounds:()=>{},scripts:{scripts:[]},prefabs:{prefabs:[]},palettes:{palettes:[]},variables:{variables:[]},setVariables:()=>{}};
const [motion, setMotion] = useState(false);
window.setMotion = setMotion;
return <ConfigProvider direction={getLanguageDirection(language)} locale={language==='ar_SA'?ar:en} theme={{algorithm:dark?theme.darkAlgorithm:theme.defaultAlgorithm,token:{motion}}}><App><I18nProvider language={language}><Views view={view} rect={rect}/></I18nProvider></App></ConfigProvider>;}
createRoot(document.getElementById('root')).render(<Harness/>);
` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, loader: { '.css': 'empty', '.png': 'dataurl', '.jpg': 'dataurl' }, define: { 'import.meta.url': '"https://gba-editor.test/fixture.js"', 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'context', setup(builder) {
  builder.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
  builder.onResolve({ filter: /^\.\/GameElement$/ }, () => ({ path: 'scene-surface', namespace: 'fixture' }));
  builder.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'asset-url' }));
  builder.onLoad({ filter: /.*/, namespace: 'asset-url' }, () => ({ loader: 'js', contents: 'export default "/test-worklet.js";' }));
  builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ loader: 'tsx', contents: args.path === 'context' ? 'export const useAppContexts=()=>window.context;export default useAppContexts;' : 'export default()=>null;' }));
} }] });
const pilotOnly = process.argv.includes('--left-panel');
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1050 } });
  const checkHeaderTooltip = async (button, label) => {
    await button.hover();
    await expect(page.locator('.ant-tooltip-placement-top:visible, .ant-tooltip-placement-bottom:visible')
      .getByRole('tooltip').filter({hasText:label})).toBeVisible();
  };
  const errors = []; page.on('pageerror', error => errors.push(error.stack ?? error.message));
  await page.route('https://gba-editor.test/**', route => route.fulfill({ contentType: 'text/html', body: '<meta charset="utf-8"><style>body{margin:0}</style><div id="root"></div>' }));
  await page.goto('https://gba-editor.test/');
  await page.evaluate(() => {
    let items = [];
    Object.defineProperty(navigator, 'clipboard', {value: {
      write: async next => { items = next; },
      read: async () => items,
    }});
  });
  await page.addStyleTag({ content: fs.readFileSync(path.join(frontend, 'components/themes/globalStyles.css'), 'utf8') });
  await page.addStyleTag({ content: fs.readFileSync(path.join(frontend, 'components/resourceEditors/image/image.css'), 'utf8') });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.waitForTimeout(250);
  if (!pilotOnly) {
  assert.deepEqual(errors, [], 'Settings must mount cleanly');
  const webIntro = page.getByRole('switch', { name: 'Web cartridge animation', exact: true });
  await expect(webIntro).toBeChecked();
  await webIntro.click();
  await expect(webIntro).not.toBeChecked();
  assert.equal(await page.evaluate(() => window.context.project.webCartridgeIntro), false);
  const near = (a,b,message) => assert.ok(Math.abs(a-b) <= 1.5, `${message}: ${a} vs ${b}`);
  const grid = page.getByTestId('settings-palette-slots'), holder = page.getByTestId('settings-palette-alignment');
  const settingsSidebar = page.getByRole('complementary');
  const settingsFilterLabel = await page.evaluate(() => window.uiText('settings.interface.filterContent'));
  const settingsFilter = settingsSidebar.getByRole('textbox', { name: settingsFilterLabel });
  const settingsSections = settingsSidebar.getByRole('menuitem');
  await expect(settingsSections).toHaveCount(6);
  const searchField = settingsSidebar.locator('.ant-input-affix-wrapper').filter({ has: page.getByRole('textbox', { name: settingsFilterLabel }) });
  const [sidebarBox, searchBox] = await Promise.all([searchField.locator('..').boundingBox(), searchField.boundingBox()]);
  near(searchBox.x - sidebarBox.x, 6, 'Settings search left inset');
  near(sidebarBox.x + sidebarBox.width - searchBox.x - searchBox.width, 6, 'Settings search right inset');
  const backgroundOptions = await page.evaluate(() => window.uiText('backgroundColor.options'));
  await settingsFilter.fill(backgroundOptions);
  await expect(settingsSections).toHaveCount(1);
  await expect(grid).toBeVisible();
  await settingsFilter.fill('no matching settings section');
  await expect(settingsSections).toHaveCount(0);
  await expect(grid).toHaveCount(0);
  const noSettings = await page.evaluate(() => window.uiText('common.noItems'));
  const emptySettings = page.locator('main > .ant-empty').filter({ hasText: noSettings });
  await expect(emptySettings.getByText(noSettings, { exact: true })).toBeVisible();
  await expect(emptySettings.locator('svg')).toBeVisible();
  const [panelBox, contentBox] = await Promise.all([
    emptySettings.locator('..').boundingBox(),
    emptySettings.locator('../../..').boundingBox(),
  ]);
  near(panelBox.y - contentBox.y, 20, 'Settings empty panel top inset');
  near(panelBox.height, (contentBox.height - 40) / 2, 'Settings empty panel half height');
  await settingsFilter.clear();
  await expect(settingsSections).toHaveCount(6);
  await expect(emptySettings).toHaveCount(0);
  await expect(grid).toBeVisible();
  let gridBox=await grid.boundingBox(), holderBox=await holder.boundingBox();
  near(gridBox.x,holderBox.x,'English palette grid starts on the left');
  const firstSlot = grid.locator('.ant-select').first();
  await firstSlot.click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').nth(1).click();
  const swatch = firstSlot.locator('.ant-select-selection-item > span');
  await expect(swatch.locator('[data-color-state]')).toHaveCount(16);
  near((await swatch.boundingBox()).width, (await firstSlot.boundingBox()).width - 2, 'Selected palette fills the slot');
  assert.ok(await page.evaluate(() => window.context.settings.colorPaletteIds[0]));
  await page.evaluate(()=>window.setLanguage('ar_SA'));
  await expect(page.getByRole('heading',{name:'خيارات الألوان',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'خيارات لوحات الألوان',exact:true})).toBeVisible();
  gridBox=await grid.boundingBox();holderBox=await holder.boundingBox();
  near(gridBox.x+gridBox.width,holderBox.x+holderBox.width,'Arabic palette grid starts on the right');
  const cells=grid.locator('.ant-select');await expect(cells).toHaveCount(16);
  assert.ok((await cells.nth(0).boundingBox()).x < (await cells.nth(1).boundingBox()).x,'Physical slot indices remain LTR');
  assert.ok((await cells.nth(4).boundingBox()).y > (await cells.nth(0).boundingBox()).y,'Slots retain row order');
  assert.equal(await page.locator('body').innerText().then(text=>text.includes('EmulatorJS')),false,'Settings names the emulator without exposing its implementation');
  await page.screenshot({path:path.join(os.tmpdir(),'gba-settings-rtl.png'),fullPage:true});

  await page.evaluate(()=>window.setView('defaults'));
  await expect(page.getByLabel(await page.evaluate(()=>window.uiText('settings.author')),{exact:true})).toHaveValue('Authored Author');
  await expect(page.getByText(await page.evaluate(()=>window.uiText('world.defaults.startingScene')),{exact:true})).toBeVisible();
  await expect(page.getByText(await page.evaluate(()=>window.uiText('world.defaults.movementSpeed')),{exact:true})).toBeVisible();
  assert.equal(await page.evaluate(()=>window.context.settings.startSceneId),'225dcf76-7d38-48ef-90a7-1b4687fc86a6');

  await page.evaluate(()=>{window.setView('world');window.setLanguage('en_US')});
  await page.waitForTimeout(250);
  assert.deepEqual(errors, [], 'World must mount cleanly');
  const viewport=page.getByTestId('game-world-viewport'), toolbar=page.getByTestId('game-world-overlays').locator('.ant-float-btn-group').first();
  await expect(toolbar).toBeVisible();
  async function checkHud(rtl){
    const view=await viewport.boundingBox(), tool=await toolbar.boundingBox();
    near(tool.y,view.y+15,'Toolbar top inset');
    near(rtl?tool.x+tool.width:tool.x,rtl?view.x+view.width-12:view.x+12,'Toolbar inline inset');
    const usage=await page.getByTestId('resource-usage-bars').boundingBox(), info=await page.getByTestId('scene-tile-position').boundingBox();
    near(usage.y+usage.height,view.y+view.height-12,'Resource cards bottom inset');
    near(rtl?usage.x:usage.x+usage.width,rtl?view.x+12:view.x+view.width-12,'Resource cards inline end');
    near(rtl?info.x+info.width:info.x,rtl?view.x+view.width-12:view.x+12,'Info stays at inline start');
    const rom=await page.getByTestId('rom-usage').boundingBox(), mini=await page.getByTestId('game-world-minimap-panel').boundingBox();
    near(rtl?mini.x:mini.x+mini.width,rtl?rom.x:rom.x+rom.width,'Minimap aligns with ROM card');
    for(const bounds of[tool,usage,info,mini])assert.ok(bounds.x>=view.x-1&&bounds.x+bounds.width<=view.x+view.width+1,'HUD stays inside Center View');
  }
  await expect(() => checkHud(false)).toPass({timeout:3000});
  await page.evaluate(()=>window.setLanguage('ar_SA'));
  await expect.poll(()=>viewport.boundingBox().then(rect=>Math.round(rect.x))).toBe(260);
  await expect(() => checkHud(true)).toPass({timeout:3000});
  await page.screenshot({path:path.join(os.tmpdir(),'gba-world-rtl.png')});
  const addToScene=toolbar.getByRole('button',{name:await page.evaluate(()=>window.uiText('world.tools.multiAdd'))});
  await expect(addToScene.locator('svg.lucide-plus')).toBeVisible();
  await addToScene.click();
  for (const [label, icon] of [['scene','image'], ['actor','user-round'], ['trigger','zap']]) {
    const item = page.getByRole('menuitem',{name:await page.evaluate(label=>window.uiText('world.tools.'+label),label)});
    await expect(item.locator('svg.lucide-' + icon)).toBeVisible();
  }
  await page.keyboard.press('Escape');
  for (const type of ['actor','trigger']) {
    await page.evaluate(type=>window.context.setSettingUtils(previous=>({...previous,activeSceneObject:{sceneId:'225dcf76-7d38-48ef-90a7-1b4687fc86a6',type,id:'fixture-object'}})),type);
    await expect(page.getByRole('button',{name:await page.evaluate(type=>window.uiText(`world.tools.deselect${type==='actor'?'Actor':'Trigger'}`),type),exact:true})).toBeVisible();
  }
  await page.evaluate(()=>window.context.setSettingUtils(previous=>({...previous,activeSceneObject:null})));
  await page.evaluate(()=>window.setRect({left:170,top:70,width:360,height:520}));
  await expect.poll(()=>viewport.boundingBox().then(rect=>Math.round(rect.width))).toBe(360);
  await expect(() => checkHud(true)).toPass({timeout:3000});
  await page.evaluate(()=>{window.setLanguage('en_US');window.setRect({left:170,top:70,width:700,height:520})});
  await expect(() => checkHud(false)).toPass({timeout:3000});

  for(const view of ['sprites','background','music','sound','dialogue']){
    await page.evaluate(view=>{window.setLanguage('ar_SA');window.setView(view)},view);
    await page.waitForTimeout(250);
    assert.deepEqual(errors,[],`${view} screen must mount cleanly`);
    if (view === 'sprites') {
      const spriteSearch = page.getByTestId('sprite-sidebar').getByRole('button', {name:await page.evaluate(() => window.uiText('common.search')), exact:true});
      await spriteSearch.press('Enter');
      await expect(spriteSearch).toHaveAttribute('aria-pressed', 'true');
      await spriteSearch.press('Space');
      await expect(spriteSearch).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByRole('listitem').filter({hasText:'SpriteOnly-'})).toHaveCount(3);
      const layered = page.getByRole('listitem').filter({hasText:'Layered'});
      await expect(layered.locator('.ant-tag')).toHaveText('.gbaimage');
      await expect(layered).not.toContainText('.bmp');
      await page.getByRole('listitem').filter({hasText:'FixtureSprite.png'}).click();
      const addState = page.getByRole('button', {name:await page.evaluate(() => window.uiText('sprites.addState')), exact:true});
      const stateSearch = page.getByRole('button', {name:await page.evaluate(() => window.uiText('sprites.searchStates')), exact:true});
      await expect(addState).toHaveClass(/ant-btn-sm/);
      await checkHeaderTooltip(addState, await addState.getAttribute('aria-label'));
      await stateSearch.press('Enter');
      await expect(stateSearch).toHaveAttribute('aria-pressed', 'true');
      await stateSearch.press('Space');
      await expect(stateSearch).toHaveAttribute('aria-pressed', 'false');
      const center = page.getByTestId('sprite-center-view');
      const centerButton = async key => center.getByRole('button', {name:await page.evaluate(key => window.uiText(key), key), exact:true});
      for (const key of ['sprites.previousFrame', 'sprites.nextFrame', 'sprites.interface.zoomInTiles', 'sprites.interface.autoGenerateAnimationFrames']) {
        await expect(await centerButton(key)).toHaveClass(/ant-btn-text/);
      }
      const buttonGap = async (first, second) => {
        const buttons = await Promise.all([centerButton(first), centerButton(second)]);
        const [left, right] = (await Promise.all(buttons.map(button => button.boundingBox()))).sort((a, b) => a.x - b.x);
        return right.x - left.x - left.width;
      };
      const tilesGap = await buttonGap('sprites.interface.recenterTiles', 'sprites.interface.zoomOutTiles');
      near(await buttonGap('sprites.previousFrame', 'topbar.play'), tilesGap, 'Preview playback button gap matches Tiles');
      near(await buttonGap('sprites.nextFrame', 'sprites.clipboard.copy'), tilesGap, 'Preview clipboard group gap matches Tiles');
      const grid = await centerButton('sprites.toggleGrid');
      const gridPressed = await grid.getAttribute('aria-pressed');
      await grid.press('Space');
      await expect(grid).toHaveAttribute('aria-pressed', gridPressed === 'true' ? 'false' : 'true');
      await grid.press('Space');
      const resetZoom = await centerButton('sprites.interface.resetTilesZoomTo100');
      await (await centerButton('sprites.interface.zoomInTiles')).click();
      await expect(resetZoom).not.toHaveText('100%');
      await resetZoom.press('Enter');
      await expect(resetZoom).toHaveText('100%');
      for (const key of ['sprites.animation.static', 'sprites.animation.hover']) {
        const name = await page.evaluate(key => window.uiText(key),key);
        const animationRow = page.getByRole('treeitem', {name, exact:true});
        await expect(animationRow).toBeVisible();
        await expect(animationRow.getByRole('button')).toHaveCount(0);
        if (key === 'sprites.animation.hover') {
          await animationRow.locator('.ant-tree-node-content-wrapper').click({position:{x:4, y:10}});
          await expect(animationRow).toHaveClass(/ant-tree-treenode-selected/);
        }
      }
    }
    if (view === 'background') {
      await expect(page.getByText('الخلفيات',{exact:true}).first()).toBeVisible();
      const library = page.locator('[data-asset-kind="images"] aside').first();
      const rows = page.locator('[data-asset-kind="images"] .ant-list-item');
      await expect(rows.filter({hasText:'SpriteOnly-'})).toHaveCount(0);
      await expect(rows.filter({hasText:'UserBackground'}).locator('.ant-tag')).toHaveCount(0);
      for (const language of ['ar_SA', 'pt_BR']) {
        await page.evaluate(value => window.setLanguage(value), language);
        const rtl = language === 'ar_SA';
        await expect(library).toHaveCSS('direction', rtl ? 'rtl' : 'ltr');
        const labels = await page.evaluate(() => ['new','import','importRaster','layered'].map(k=>window.uiText('pixelImage.' + k)));
        const create = library.getByRole('button', {name:labels[0], exact:true});
        const upload = library.getByRole('button', {name:labels[1], exact:true});
        await expect(create).toHaveText('');
        await expect(upload).toHaveText('');
        const icons = [create, upload, library.locator('.anticon-search')];
        const [plus, arrow, lens] = await Promise.all(icons.map(icon => icon.locator('svg').boundingBox()));
        for (const icon of [plus, arrow]) near(icon.y + icon.height/2, lens.y + lens.height/2, 'Image action in header');
        assert.ok(rtl ? plus.x > arrow.x && arrow.x > lens.x : plus.x < arrow.x && arrow.x < lens.x);
        await upload.click();
        await expect(page.getByRole('menuitem',{name:labels[2],exact:true})).toBeVisible();
        await expect(page.getByRole('menuitem',{name:labels[3] + ' (.gbaimage)',exact:true})).toBeVisible();
        await page.keyboard.press('Escape');
        for (const name of ['Sky', 'A very long image']) {
          const row = rows.filter({hasText:name});
          const tag = row.getByText('.gbaimage', {exact:true});
          await expect(tag).toBeVisible();
          await expect(row).toHaveCSS('direction', rtl ? 'rtl' : 'ltr');
          const [item, badge] = await Promise.all([row.boundingBox(), tag.boundingBox()]);
          near(rtl ? badge.x - item.x : item.x + item.width - badge.x - badge.width, 8, 'Image tag at row end');
        }
      }
    }
    if(view==='dialogue'){
      await page.evaluate(() => window.context.setScenes(scenes => scenes.map((scene, index) => index === 0 ? {
        ...scene,
        script: [...scene.script, ...Array.from({ length: 55 }, (_, dialogueIndex) => ({
          id: crypto.randomUUID(), version: 1, command: 'EVENT_DISPLAY_DIALOGUE',
          args: { text: 'Dialogue ' + (dialogueIndex + 1) },
        }))],
      } : scene)));
      const dialogues = page.locator('.ant-table-row-level-0');
      await expect(dialogues).toHaveCount(20);
      await page.locator('.ant-pagination-options .ant-select-selector').click();
      await page.locator('.ant-select-item-option-content').filter({ hasText: /^10\b/ }).click();
      await expect(dialogues).toHaveCount(10);
      assert.ok((await page.locator('textarea').evaluateAll(nodes=>nodes.map(node=>node.value))).includes('Authored dialogue stays unchanged'));
      await expect(page.getByText('عند التهيئة',{exact:true}).first()).toBeVisible();
    }
  }
  }
  await page.evaluate(()=>{window.setLanguage('ar_SA');window.setView('left-panel')});
  await page.waitForTimeout(250);
  assert.deepEqual(errors,[],'Left navigation must mount cleanly');
  const sceneAddName=await page.evaluate(()=>window.uiText('world.library.addScene'));
  const sceneAdd=page.getByRole('button',{name:sceneAddName,exact:true});
  await expect(sceneAdd).toBeVisible();await sceneAdd.hover();await expect(page.getByRole('tooltip')).toContainText(sceneAddName);
  const prefabAddName=await page.evaluate(()=>window.uiText('prefabs.add'));
  const prefabAdd=page.getByRole('button',{name:prefabAddName,exact:true});
  await expect(prefabAdd).toBeVisible();await prefabAdd.hover();await expect(page.getByRole('tooltip')).toContainText(prefabAddName);
  const navigation = page.getByTestId('left-panel');
  const headers = navigation.locator('.left-navigation-section > .ant-collapse-item > .ant-collapse-header');
  await expect(headers).toHaveCount(4);
  const scriptHeader = headers.nth(2);
  const scriptSearch = scriptHeader.locator('button').last();
  await expect(scriptSearch.locator('svg.lucide-search')).toBeVisible();
  await scriptSearch.hover();
  await expect(page.locator('.ant-tooltip-placement-top:visible')).toBeVisible();
  if ((await scriptHeader.getAttribute('aria-expanded')) === 'false') {
    await scriptHeader.locator('.ant-collapse-header-text').click();
  }
  const expandedBeforeSearch = await scriptHeader.getAttribute('aria-expanded');
  await scriptSearch.press('Enter');
  await expect(scriptSearch).toHaveAttribute('aria-pressed', 'true');
  assert.equal(await scriptHeader.getAttribute('aria-expanded'), expandedBeforeSearch);
  await expect(navigation.getByPlaceholder(await page.evaluate(() => window.uiText('world.library.search')))).toBeFocused();
  await scriptSearch.click();
  await scriptHeader.locator('.ant-collapse-header-text').click();
  await expect(scriptHeader.locator(`svg.lucide-chevron-${expandedBeforeSearch === 'true' ? 'left' : 'down'}`)).toBeVisible();
  for (const [language, dark] of [['ar_SA', false], ['en_US', false], ['ar_SA', true], ['en_US', true]]) {
    await page.evaluate(([language, dark]) => { window.setLanguage(language); window.setDark(dark); }, [language, dark]);
    for (const header of await headers.all()) {
      const tooltipColors = [];
      const actions = await header.locator('button').all();
      const buttonBounds = await Promise.all(actions.map(action => action.boundingBox()));
      const buttonTop = Math.min(...buttonBounds.map(({y}) => y));
      const buttonBottom = Math.max(...buttonBounds.map(({y, height}) => y + height));
      for (const action of actions) {
        const label = await action.getAttribute('aria-label');
        await action.hover();
        const tooltip = page.locator('.ant-tooltip-placement-top:visible, .ant-tooltip-placement-bottom:visible')
          .getByRole('tooltip').filter({hasText:label});
        await expect(tooltip).toBeVisible();
        const { y, height } = await tooltip.boundingBox();
        assert.ok(y + height <= buttonTop || y >= buttonBottom,
          'The tooltip must stay above or below both header buttons');
        tooltipColors.push(await tooltip.evaluate(node => getComputedStyle(node).backgroundColor));
      }
      assert.equal(tooltipColors[0], tooltipColors[1], 'Add and search tooltips must use the same color');
    }
    for (const width of [320, 180]) {
      await navigation.evaluate((node, width) => { node.style.width = width + 'px'; }, width);
      const centers = await headers.evaluateAll(nodes => nodes.map(node => {
        const title = node.getBoundingClientRect();
        return [...node.querySelectorAll('button svg')].map(icon => {
          const bounds = icon.getBoundingClientRect();
          return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 - title.y - title.height / 2 };
        });
      }));
      for (const pair of centers) {
        assert.equal(pair.length, 2);
        pair.forEach(({ x, y }, index) => {
          assert.ok(Math.abs(x - centers[0][index].x) < 1, 'Header icon columns must line up');
          assert.ok(Math.abs(y) < 1, 'Header icons must be vertically centered');
        });
      }
    }
  }
  await page.evaluate(() => { window.setLanguage('ar_SA'); window.setDark(false); });

  if (pilotOnly) {
    assert.deepEqual(errors, []);
    console.log('Left panel Lucide alignment, keyboard search, collapse and tooltips passed in light/dark and LTR/RTL.');
  } else {
  await page.evaluate(()=>window.setView('music-panel'));
  await page.waitForTimeout(300);
  assert.deepEqual(errors,[],'Music navigation must mount cleanly');
  await expect(page.getByText(await page.evaluate(()=>window.uiText('music.interface.channels2')),{exact:true})).toBeVisible();
  await expect(page.getByText(await page.evaluate(()=>window.uiText('music.interface.instruments')),{exact:true})).toBeVisible();
  await expect(page.getByText(await page.evaluate(()=>window.uiText('music.instruments.instrumentNumber',{number:'01'}),{exact:true})).first()).toBeVisible();
  const instrumentsName = await page.evaluate(() => window.uiText('music.interface.instruments'));
  const instrumentHeader = page.getByRole('button', {name:instrumentsName, exact:true}).locator('..');
  const instrumentButtons = instrumentHeader.locator('button');
  await expect(instrumentButtons).toHaveCount(4);
  const instrumentBounds = await instrumentButtons.evaluateAll(buttons => buttons.map(button => {
    const { y, width, height } = button.getBoundingClientRect();
    return { y, width, height };
  }));
  for (const bounds of instrumentBounds) assert.deepEqual(bounds, instrumentBounds[0]);
  const addInstrumentName = await page.evaluate(() => window.uiText('music.instruments.add'));
  const addInstrument = instrumentHeader.getByRole('button', {name:addInstrumentName, exact:true});
  await checkHeaderTooltip(addInstrument, addInstrumentName);
  await addInstrument.click();
  await expect(page.getByRole('menuitem').first()).toBeVisible();
  await page.keyboard.press('Escape');

  await page.evaluate(() => window.setView('sound-library'));
  const soundLibrary = page.locator('[data-asset-kind="sounds"] aside').first();
  const addSoundName = await page.evaluate(() => window.uiText('sfx.generate'));
  const addSound = soundLibrary.getByRole('button', {name:addSoundName, exact:true});
  const soundSearch = soundLibrary.getByRole('button', {name:await page.evaluate(() => window.uiText('common.search')), exact:true});
  await expect(addSound.locator('svg.lucide-plus')).toBeVisible();
  const [addBounds, searchBounds] = await Promise.all([addSound.boundingBox(), soundSearch.boundingBox()]);
  assert.equal(addBounds.width, searchBounds.width);
  assert.equal(addBounds.height, searchBounds.height);
  await checkHeaderTooltip(addSound, addSoundName);

  await page.evaluate(() => window.setView('palettes'));
  const paletteCreateName = await page.evaluate(() => window.uiText('music.interface.create16ColorPalette'));
  await checkHeaderTooltip(page.getByRole('button', {name:paletteCreateName, exact:true}), paletteCreateName);

  await page.evaluate(()=>window.setView('events'));
  await page.waitForTimeout(300);
  assert.deepEqual(errors,[],'Game World events must mount cleanly');
  await expect.poll(()=>page.locator('.gba-event-header .anticon-left').count()).toBeGreaterThan(0);
  assert.match(await page.locator('.gba-event-header .anticon-left').first().evaluate(node=>getComputedStyle(node).transition),/transform/,'Event chevron keeps a rotation transition');
  await page.evaluate(()=>window.setLanguage('en_US'));
  await expect.poll(()=>page.locator('.gba-event-header .anticon-right').count()).toBeGreaterThan(0);
  await page.evaluate(()=>{window.setLanguage('ar_SA');window.setView('tile-animation')});
  await page.waitForTimeout(250);
  assert.deepEqual(errors,[],'Tile animation editor must mount cleanly');
  await expect(page.locator('[data-testid="tile-animation-0"] button').first().locator('.anticon-left')).toBeVisible();
  await page.evaluate(()=>window.setLanguage('en_US'));
  await expect(page.locator('[data-testid="tile-animation-0"] button').first().locator('.anticon-right')).toBeVisible();
  await page.evaluate(() => { window.setMotion(true); window.setView('image-editor'); });
  await page.waitForFunction(() => !!window.imageSession?.info);
  const opener = page.locator('#open-pixels');
  await opener.click();
  const pixels = page.locator('[data-pixel-workspace]');
  const imageSearch = pixels.getByRole('button', {name:await page.evaluate(() => window.uiText('pixelImage.search')), exact:true});
  await checkHeaderTooltip(imageSearch, await imageSearch.getAttribute('aria-label'));
  await imageSearch.press('Enter');
  await expect(imageSearch).toHaveAttribute('aria-pressed', 'true');
  await imageSearch.press('Space');
  await expect(imageSearch).toHaveAttribute('aria-pressed', 'false');
  const rail = pixels.locator('.pixel-rail');
  const canvas = pixels.locator('[data-pixel-canvas]');
  const preview = pixels.locator('.pixel-pinned canvas');
  const previewZoom = pixels.locator('.pixel-pinned').getByRole('button');
  const drawingState = () => page.evaluate(() => {
    const { current, view } = window.imageSession.focused;
    return { revision: current.revision, zoom: view.zoom, x: view.x, y: view.y };
  });
  const checkPreview = async (zoom, next) => {
    const tip = await page.evaluate(values => window.uiText('pixelImage.previewZoom', values), { zoom, next });
    await expect(previewZoom).toHaveAccessibleName(tip);
    await expect(previewZoom).toHaveText(zoom + '×');
    await expect(preview).toHaveCSS('width', 32 * zoom + 'px');
    await expect(preview).toHaveCSS('height', 16 * zoom + 'px');
    await expect(preview).toHaveAttribute('width', '32');
    await expect(preview).toHaveAttribute('height', '16');
    return tip;
  };
  const checkTools = async () => {
    await expect(canvas).toBeVisible();
    const [tools, area, surface] = await Promise.all([rail.boundingBox(), canvas.boundingBox(), pixels.locator('.pixel-surface').boundingBox()]);
    assert.ok(tools.x + tools.width <= area.x + 1 && area.width >= 100, 'The rail stays left of the pixel area');
    assert.ok(Math.abs(tools.x - surface.x) <= 1, 'Fixed rail must touch the physical left edge');
    assert.ok(area.x + area.width <= surface.x + surface.width + 1);
  };
  // Sample the SVGs while Ant Design transitions are running. Waiting for
  // stable buttons would miss the brief shift at the boundaries between tools.
  await checkTools();
  const tools = rail.getByRole('button');
  const iconPositions = () => rail.locator('button svg').evaluateAll(icons =>
    icons.map(icon => icon.getBoundingClientRect().top));
  const original = await iconPositions();
  assert.equal(original.length, 13);
  const indexes = original.map((_, index) => index);
  for (const index of [...indexes.slice(1), ...indexes.slice(0, -1).reverse()]) {
    const tool = tools.nth(index);
    await tool.click();
    await expect(tool).toHaveAttribute('aria-pressed', 'true');
    assert.deepEqual(await iconPositions(), original, 'Switching to tool ' + index + ' must not move the rail');
  }
  await page.evaluate(() => window.setMotion(false));
  const beforeZoom = await drawingState();
  const zoomTip = await checkPreview(1, 2);
  await previewZoom.hover();
  await expect(page.getByRole('tooltip').filter({ hasText: zoomTip })).toBeVisible();
  await previewZoom.click();
  await checkPreview(2, 5);
  await previewZoom.press('Enter');
  await checkPreview(5, 1);
  assert.deepEqual(await drawingState(), beforeZoom, 'Preview zoom must leave the drawing and viewport intact');
  await previewZoom.press('Space');
  await checkPreview(1, 2);
  await page.mouse.move(5,5);
  await pixels.locator('.pixel-inspector').getByText('Tools', {exact:true}).click();
  for (const [language, title] of Object.entries({en_US:'Image Editor',pt_BR:'Editor de imagens',es_ES:'Editor de imágenes',fr_FR:'Éditeur d’images',ar_SA:'محرر الصور'})) {
    await page.evaluate(language => window.setLanguage(language),language);
    await expect(pixels).toHaveAccessibleName(title);
    assert.equal(await page.evaluate(() => window.uiText('editor.images')), title);
    const label = key => page.evaluate(k => window.uiText('pixelImage.' + k),key);
    await expect(pixels.getByRole('button',{name:await label('applyBack'),exact:true})).toBeVisible();
    await expect(rail.getByRole('button',{name:await label('tool.pencil'),exact:true})).toBeVisible();
    await expect(pixels.locator('.pixel-title')).toHaveText('Maré #1');
    await expect(pixels.locator('.pixel-pinned strong')).toHaveText(await label('flatPreview'));
    await checkPreview(1, 2);
    const brushRow = pixels.locator('.pixel-grid-fields').filter({
      has: page.getByRole('spinbutton', {name:await label('brushSizeLabel'), exact:true}),
    });
    await expect(brushRow.getByRole('combobox', {name:await label('brush'), exact:true})).toBeVisible();
    const brush = await brushRow.locator('.ant-select').boundingBox();
    const size = await brushRow.locator('.ant-input-number').boundingBox();
    assert.equal(size.y, brush.y, 'Brush and Size must align in ' + language);
    assert.equal(size.height, brush.height, 'Brush and Size must have the same height in ' + language);
    assert.ok(Math.abs(size.width - brush.width) < 1, 'Brush and Size must share the row equally in ' + language);
    await expect(pixels).not.toContainText('pixelImage.');
    await expect.poll(()=>pixels.evaluate(el=>getComputedStyle(el).direction)).toBe(language==='ar_SA'?'rtl':'ltr');
    for (const dark of [false,true]) {
      await page.evaluate(value => window.setDark(value),dark);
      await checkTools();
      if (language === 'en_US') {
        const pencil = rail.getByRole('button', { name: 'Pencil', exact: true });
        await pencil.hover();
        const tooltip = page.getByRole('tooltip').filter({ hasText: 'Pencil' });
        await expect(tooltip).toBeVisible();
        await expect(tooltip.locator('kbd')).toHaveText('B');
        const ratio = await tooltip.evaluate(el => {
          const light = value => {
            const channels = value.match(/[\d.]+/g).slice(0,3).map(n => Number(n)/255)
              .map(c => c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4);
            return 0.2126*channels[0]+0.7152*channels[1]+0.0722*channels[2];
          };
          const style = getComputedStyle(el);
          const fg = light(style.color), bg = light(style.backgroundColor);
          return (Math.max(fg,bg)+0.05)/(Math.min(fg,bg)+0.05);
        });
        assert.ok(ratio >= 4.5, 'Pencil tooltip has insufficient contrast in ' + (dark ? 'dark' : 'light') + ' mode: ' + ratio);
        await page.mouse.move(5, 5);
        await expect(tooltip).toBeHidden();
      }
    }
  }
  const libraryToggle = pixels.getByRole('button',{name:await page.evaluate(()=>window.uiText('pixelImage.library')),exact:true});
  await libraryToggle.click();
  await expect(pixels.locator('.pixel-library')).toHaveCount(0);
  await page.setViewportSize({width:720,height:555});
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const checkPanels = async () => {
    const used = await pixels.locator('.ant-splitter-panel').evaluateAll(nodes =>
      nodes.reduce((sum,node) => sum + node.getBoundingClientRect().width,0));
    const expected = (await pixels.locator('.pixel-workspace-body').boundingBox()).width;
    assert.ok(Math.abs(used - expected) < 2, 'Panels should fill ' + expected + ' px, used ' + used);
  };
  await checkPanels();
  assert.ok((await canvas.boundingBox()).width > 300, 'Collapsing the library gives its space to the canvas');
  await checkTools();
  await page.screenshot({path:path.join(os.tmpdir(),'gba-image-rtl-narrow.png')});
  const inspectorToggle = pixels.getByRole('button',{name:await page.evaluate(()=>window.uiText('pixelImage.inspector')),exact:true});
  await inspectorToggle.click();
  await expect(pixels.locator('.pixel-inspector')).toHaveCount(0);
  await checkPanels();
  await checkTools();
  await inspectorToggle.click();
  await expect(pixels.locator('.pixel-inspector')).toBeVisible();
  await page.setViewportSize({width:1400,height:1050});
  await libraryToggle.click();
  await expect(pixels.locator('.pixel-library')).toBeVisible();
  await checkTools();
  await checkPanels();
  await page.screenshot({path:path.join(os.tmpdir(),'gba-image-rtl.png')});
  await page.evaluate(()=>window.setLanguage('en_US'));
  await canvas.focus();
  const imageView = () => page.evaluate(() => {
    const { tool, paint, selection } = window.imageSession.focused.view;
    return { tool, size:paint.size, primary:paint.primary, secondary:paint.secondary, selected:!!selection };
  });
  const state = await imageView();
  for (const [key,tool] of Object.entries({e:'eraser',g:'fill',i:'eyedropper',m:'select',l:'line',t:'text',b:'pencil'})) {
    await page.keyboard.press(key);
    await expect.poll(imageView).toMatchObject({tool});
  }
  await page.keyboard.press(']');
  await expect.poll(imageView).toMatchObject({size:state.size+1});
  await page.keyboard.press('[');
  await page.keyboard.press('x');
  await expect.poll(imageView).toMatchObject({size:state.size,primary:state.secondary,secondary:state.primary});
  await page.keyboard.press('x');
  await expect.poll(imageView).toEqual(state);
  const library = pixels.locator('.pixel-library');
  await expect(library.locator('.pixel-library-row').filter({hasText:'UserBackground'})).toHaveCount(1);
  await expect(library.locator('.pixel-library-row').filter({hasText:'SpriteOnly-'})).toHaveCount(0);
  await expect(library.locator('.pixel-temporary').filter({hasText:'Maré #1'})).toHaveCount(1);
  const searchToggle = library.getByRole('button', {name:'Search images', exact:true});
  const search = library.getByRole('textbox', {name:'Search images', exact:true});
  await expect(library.locator('header button svg')).toHaveCount(3);
  await searchToggle.click();
  await expect(search).toBeFocused();
  await page.keyboard.type('egtbi[]x');
  await expect(search).toHaveValue('egtbi[]x');
  assert.deepEqual(await imageView(),state,'Typing in search cannot change the drawing tool or brush');
  await searchToggle.click();
  await expect(search).toBeHidden();
  await expect(library.locator('.pixel-library-row').filter({hasText:'Maré #1'})).toBeVisible();
  await previewZoom.click();
  await canvas.focus();
  const ink = () => preview.evaluate(el => {
    const data = el.getContext('2d').getImageData(0,0,el.width,el.height).data;
    return data.reduce((n,v,i) => n + Number(i%4===3 && v>0),0);
  });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect.poll(ink).toBe(1);
  await page.keyboard.press('Meta+a');
  await expect.poll(imageView).toMatchObject({selected:true});
  await page.keyboard.press('Meta+x');
  await expect.poll(ink).toBe(0);
  await page.keyboard.press('Meta+v');
  await expect.poll(ink).toBe(1);
  await checkPreview(2, 5);
  await page.keyboard.press('Escape');
  await expect.poll(imageView).toMatchObject({selected:false});
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect.poll(ink).toBe(0);
  await page.keyboard.press('Control+d');
  await expect.poll(imageView).toEqual(state);
  // Internal paste and drag are committed immediately, without Enter.
  const area = await canvas.boundingBox();
  const zoom = Number((await pixels.locator('.pixel-status bdi').innerText()).replace('%','')) / 100;
  const cx = area.x + area.width / 2 + zoom / 2, cy = area.y + area.height / 2 + zoom / 2;
  await page.mouse.click(cx, cy);
  await expect.poll(ink).toBe(1);
  const painted = await preview.evaluate(el=>Array.from(el.getContext('2d').getImageData(16,8,1,1).data));
  await page.keyboard.press('m');
  await page.mouse.click(cx, cy);
  await page.keyboard.press('Control+x');
  await expect.poll(ink).toBe(0);
  const beforePaste = await drawingState();
  await page.keyboard.press('Control+v');
  await expect(canvas).toHaveCSS('cursor','move');
  await expect(pixels.locator('.pixel-pending')).toHaveCount(0);
  const confirmPaste = pixels.locator('.pixel-top').getByRole('button',{name:/Confirm/});
  await expect(confirmPaste).toHaveCount(0);
  assert.notEqual((await drawingState()).revision, beforePaste.revision);
  await expect(pixels.locator('.pixel-status')).toContainText('Selection 1 × 1');
  await page.mouse.down();
  await page.mouse.move(cx + 3 * zoom, cy, {steps:3});
  const canvasPixel = offset => canvas.evaluate((el, {offset, zoom}) => {
    const x = el.width / 2 + (offset + .5) * zoom * devicePixelRatio;
    const y = el.height / 2 + .5 * zoom * devicePixelRatio;
    return Array.from(el.getContext('2d').getImageData(x,y,1,1).data);
  }, {offset, zoom});
  await expect.poll(()=>canvasPixel(3)).toEqual(painted);
  assert.notDeepEqual(await canvasPixel(0), painted);
  const moved = () => preview.evaluate(el=>el.getContext('2d').getImageData(19,8,1,1).data[3]);
  await page.mouse.up();
  await expect.poll(moved).toBe(255);
  await expect(confirmPaste).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect.poll(moved).toBe(255);
  await expect.poll(imageView).toMatchObject({selected:false});
  await page.mouse.click(cx + 3 * zoom, cy);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect(canvas).toHaveCSS('cursor','move');
  const moveTool = rail.getByRole('button',{name:'Move layer or selection',exact:true});
  await moveTool.click();
  await canvas.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => page.evaluate(()=>window.imageSession.focused.view.selection?.x)).toBe(20);
  await expect.poll(ink).toBe(2);
  await expect.poll(moved).toBe(255);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => page.evaluate(()=>window.imageSession.focused.view.selection?.x)).toBe(21);
  await expect.poll(ink).toBe(2);
  await expect(confirmPaste).toHaveCount(0);
  // A PNG copied elsewhere supersedes the previous internal selection.
  await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const png = await item.getType('image/png');
    await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);
  });
  await page.keyboard.press('Control+v');
  const pasteOptions = pixels.locator('.pixel-top .pixel-paste');
  await expect(pixels.locator('.pixel-pending')).toHaveCount(0);
  await expect(pasteOptions.getByRole('combobox')).toBeVisible();
  await expect(confirmPaste).toBeVisible();
  const pasteBox = await pasteOptions.boundingBox();
  const externalConfirm = await confirmPaste.boundingBox();
  assert.ok(Math.abs(pasteBox.x + pasteBox.width - externalConfirm.x) < 8);
  await page.setViewportSize({width:720,height:555});
  await pasteOptions.getByRole('button',{name:'Paste',exact:true}).click();
  await expect(confirmPaste).toBeInViewport();
  await expect(page.locator('.ant-popover:visible').getByRole('combobox')).toBeVisible();
  await pasteOptions.getByRole('button',{name:'Paste',exact:true}).click();
  await page.setViewportSize({width:1400,height:1050});
  await canvas.focus();
  await page.keyboard.press('Escape');
  await expect(pasteOptions).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('m');
  await page.mouse.click(cx + 3 * zoom, cy);
  const beforeMove = await drawingState();
  await page.evaluate(()=>{window.beforeDrag = window.imageSession.readHistory();});
  await page.mouse.down();
  await page.mouse.move(cx + 2 * zoom, cy);
  await expect.poll(()=>canvasPixel(2)).toEqual(painted);
  assert.notDeepEqual(await canvasPixel(3), painted);
  assert.deepEqual(await drawingState(), beforeMove);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(()=>canvasPixel(3)).toEqual(painted);
  assert.deepEqual(await drawingState(), beforeMove);
  await moveTool.click();
  await page.mouse.move(cx + 3 * zoom, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 2 * zoom, cy);
  await expect.poll(()=>canvasPixel(2)).toEqual(painted);
  assert.notDeepEqual(await canvasPixel(3), painted);
  assert.deepEqual(await drawingState(), beforeMove);
  await page.mouse.up();
  await expect.poll(moved).toBe(0);
  assert.notEqual((await drawingState()).revision, beforeMove.revision);
  await page.evaluate(()=>{window.afterDrag = window.imageSession.readHistory();});
  const selectedArea = () => page.evaluate(()=>window.imageSession.focused.view.selection);
  await expect.poll(selectedArea).toMatchObject({x:18,y:8,width:1,height:1});
  await page.keyboard.press('Control+z');
  await expect.poll(moved).toBe(255);
  await expect.poll(selectedArea).toMatchObject({x:19,y:8,width:1,height:1});
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(moved).toBe(0);
  await expect.poll(selectedArea).toMatchObject({x:18,y:8,width:1,height:1});
  await expect.poll(ink).toBe(2);
  await expect(confirmPaste).toHaveCount(0);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await page.mouse.click(area.x+3,area.y+3);
  await expect.poll(imageView).toMatchObject({selected:false});
  await rail.getByRole('button',{name:'Magic wand',exact:true}).click();
  await page.mouse.click(cx,cy);
  await expect.poll(imageView).toMatchObject({selected:true});
  await page.mouse.click(area.x+3,area.y+3);
  await expect.poll(imageView).toMatchObject({selected:false});
  await canvas.focus();
  await page.keyboard.press('b');
  await expect.poll(ink).toBe(0);
  await pixels.getByText('Output and usage', { exact: true }).click();
  const mode = page.getByRole('dialog', { name: 'Color mode' });
  const chooseFree = async () => {
    await pixels.getByRole('combobox', { name: 'Color mode' }).click({force:true});
    await page.locator('.ant-select-dropdown:visible').getByText('Free · RGBA', {exact:true}).click();
    await expect(mode.getByRole('img', { name:'Before', exact:true })).toBeVisible();
    await expect(mode.getByRole('img', { name:'After', exact:true })).toBeVisible();
    await expect(mode.getByText(/Pixels with transparency/)).toHaveCount(2);
    await expect(mode.getByRole('button',{ name:'Confirm' })).toBeEnabled();
  };
  await chooseFree();
  await page.evaluate(()=>{
    const session = window.imageSession;
    session.change({...session.focused.current.document, backdrop:0x123456});
  });
  await expect(mode.getByRole('button',{name:'Confirm'})).toBeDisabled();
  await mode.getByRole('button',{name:'Cancel'}).click();
  assert.equal(await page.evaluate(()=>window.imageSession.focused.current.document.mode),'indexed16');
  await chooseFree();
  await mode.getByRole('button',{name:'Confirm'}).click();
  await expect(mode).toHaveCount(0);
  assert.equal(await page.evaluate(()=>window.imageSession.focused.current.document.mode),'rgba');
  assert.equal(await page.evaluate(()=>window.imageSession.focused.current.document.backdrop),0x123456);
  await pixels.getByRole('button',{name:await page.evaluate(()=>window.uiText('pixelImage.back')),exact:true}).click();
  await expect(pixels).toHaveCount(0);
  await expect(opener).toBeFocused();
  assert.equal(await page.evaluate(()=>window.context.project.author),'Authored Author');
  assert.equal(await page.evaluate(()=>window.context.scenes[0].name),'Authored Scene');
  assert.deepEqual(errors,[]);
  console.log('Image Editor in five languages, preview zoom, fixed rail, focus and narrow RTL layout passed.');
  console.log('Settings palette RTL alignment, Game World geometry and event chevrons, LeftPanel add tooltips and RTL placement, Sprite state names, Music Channels/Instruments labels, and Sprite/Background/Music/Sound/Dialogue screens passed. Authored names, scene IDs and dialogue text were preserved.');
  }
} finally {await browser.close();}
