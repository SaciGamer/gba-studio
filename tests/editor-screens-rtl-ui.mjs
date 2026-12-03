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
const sceneId='225dcf76-7d38-48ef-90a7-1b4687fc86a6';
const spriteId='44444444-4444-4444-8444-444444444444';
const spriteState={id:'55555555-5555-4555-8555-555555555555',name:'Default',type:'cursor',animations:[{id:'66666666-6666-4666-8666-666666666666',name:'Idle',type:'idle',frames:[],canvasFrames:[{id:'88888888-8888-4888-8888-888888888888',width:16,height:16,pieces:[]}]},{id:'77777777-7777-4777-8777-777777777777',name:'Hover',type:'hover',frames:[],canvasFrames:[{id:'99999999-9999-4999-8999-999999999999',width:16,height:16,pieces:[]}]}]};
const initialScene={id:sceneId,_resourceType:'scene',name:'Authored Scene',x:0,y:0,width:240,height:160,sceneType:'Top Down',gridSize:8,actors:[],triggers:[],collisions:[],backgrounds:[],script:[{id:'4b0f16bb-a935-46d4-b6a9-4de5f8e2eea1',version:1,command:'EVENT_DISPLAY_DIALOGUE',args:{text:'Authored dialogue stays unchanged'}},{id:'5f3a0bb7-bdf0-47d8-b8ce-f749d5ce7aee',version:1,command:'EVENT_MENU_OPEN',args:{prompt:'Authored question',options:['Authored A','Authored B']}}]};
window.electronAPI=new Proxy({fetchImages:async folder=>({status:'success',fileImages:folder==='backgrounds'?['UserBackground.png']:folder==='sprites'?['FixtureSprite.png']:[],localPath:location.origin}),getCommonFontImages:async()=>({}),getProjectResourceUsage:async()=>({status:'error'})},{get:(target,key)=>target[key]??((String(key).startsWith('on')||key==='subscribe')?()=>()=>{}:key==='send'||key==='removeListener'?()=>{}:async()=>({status:'success',fileImages:[],projects:[],localPath:location.origin}))});
function MusicSidebarFixture(){const workspace=useMusicEditorWorkspace();React.useEffect(()=>{workspace.setAssets([{id:'music-fixture',name:'fixture.xm',url:location.origin+'/fixture.xm',extension:'xm',musicRole:'project'}]);workspace.setSelectedAssetId('music-fixture');workspace.setEditorInfo({title:'Fixture',artist:'',format:'XM',capabilities:{maxInstruments:4},channels:2,patterns:1,instruments:2,tempo:125,speed:6,speedEditable:true,selectedChannel:0,selectedPattern:0,patternName:'',patternRows:64,patternMinimumRows:1,patternEvents:0,patternNameEditable:false,patternLengthEditable:false,patternOrderEditable:false,selectedInstrument:1,scratch:false,canonicalProject:true,channelMuteStates:[false,false],channelMuted:false,channelVolume:64,channelPan:0,instrumentCategories:{'1':'Duty','2':'Wave'}})},[]);return <LeftPanel musicEditorMode/>;}
function Views({view,rect}){const{t,language}=useI18n();window.uiText=t;const direction=getLanguageDirection(language);
if(view==='world')return <div dir={direction} style={{position:'absolute',left:rect.left+(direction==='rtl'?90:0),top:rect.top,width:rect.width,height:rect.height}}><GameWorld resetPanelSize={()=>{}} setShowFloatButton={()=>{}} showFloatButton={true}/></div>;
return <div dir={direction} style={{height:850,width:'100%',minWidth:0}}>{view==='settings'?<Settings/>:view==='defaults'?<div style={{width:400,marginInlineStart:24}}><Defaults controllerView={()=>{}}/></div>:view==='sprites'?<SpriteEditor/>:view==='tile-animation'?<TileAnimationEditor scene={{...initialScene,tileAnimations:[{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',layerId:0,targetTileIndex:0,frameTileIndices:[0,1],durationFrames:8,loop:true,initialFrame:0,collapsed:true}]}} layerId={0} onChange={()=>{}}/>:view==='dialogue'?<DialogueReviewEditor/>:view==='sound'?<SfxGenerator onSaved={()=>{}}/>:view==='events'?<CollapseEventManager scripts={initialScene.script}/>:view==='left-panel'?<div style={{paddingLeft:400}}><LeftPanel/></div>:view==='music-panel'?<MusicEditorWorkspaceProvider><MusicSidebarFixture/></MusicEditorWorkspaceProvider>:<AssetLibraryEditor kind={view==='background'?'images':'music'}/>}</div>;}
function Harness(){const[language,setLanguage]=useState('en_US'),[view,setView]=useState('settings'),[rect,setRect]=useState({left:170,top:70,width:700,height:520});const[dark,setDark]=useState(false);window.setDark=setDark;window.setLanguage=setLanguage;window.setView=setView;window.setRect=setRect;
const[settings,setSettings]=useState({fadeDirection:1,backgroundColorMode:'white',inputMap:{},startSceneId:sceneId,startX:8,startY:12,startDirection:'right',startMoveSpeed:1,startAnimSpeed:6,colorPaletteIds:[],playerSpriteId:spriteId});const[project,setProject]=useState({name:'Authored Project',author:'Authored Author'});const[scenes,setScenes]=useState([initialScene]);const[selected,setSelected]=useState(initialScene);const[utils,setUtils]=useState({projectPathFile:'fixture',localImagePath:location.origin,activeButton:'select',activeSubButton:''});const[user,setUser]=useState({zoom:100});const userRef=useRef(user);userRef.current=user;const[sprites,setSprites]=useState([{id:spriteId,name:'FixtureSprite.png',filename:'FixtureSprite.png',path:location.origin+'/FixtureSprite.png',playerAnimationStates:[spriteState]}]);
window.context={settings,setSettings,project,setProject,scenes,setScenes,elementSelected:selected,setElementSelected:setSelected,settingUtils:utils,setSettingUtils:setUtils,userSettings:user,userSettingsRef:userRef,setUserSettings:setUser,spriteResources:sprites,setSpriteResources:setSprites,backgrounds:[],setBackgrounds:()=>{},scripts:{scripts:[]},prefabs:{prefabs:[]},palettes:{palettes:[]},variables:{variables:[]},setVariables:()=>{}};
return <ConfigProvider direction={getLanguageDirection(language)} locale={language==='ar_SA'?ar:en} theme={{algorithm:dark?theme.darkAlgorithm:theme.defaultAlgorithm,token:{motion:false}}}><App><I18nProvider language={language}><Views view={view} rect={rect}/></I18nProvider></App></ConfigProvider>;}
createRoot(document.getElementById('root')).render(<Harness/>);
` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, loader: { '.css': 'empty', '.png': 'dataurl', '.jpg': 'dataurl' }, define: { 'import.meta.url': '"http://gba-editor.test/fixture.js"', 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'context', setup(builder) {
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
  const errors = []; page.on('pageerror', error => errors.push(error.stack ?? error.message));
  await page.route('http://gba-editor.test/**', route => route.fulfill({ contentType: 'text/html', body: '<meta charset="utf-8"><style>body{margin:0}</style><div id="root"></div>' }));
  await page.goto('http://gba-editor.test/');
  await page.addStyleTag({ content: fs.readFileSync(path.join(frontend, 'components/themes/globalStyles.css'), 'utf8') });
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
  await checkHud(false);
  await page.evaluate(()=>window.setLanguage('ar_SA'));
  await expect.poll(()=>viewport.boundingBox().then(rect=>Math.round(rect.x))).toBe(260);
  await checkHud(true);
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
  await checkHud(true);
  await page.evaluate(()=>{window.setLanguage('en_US');window.setRect({left:170,top:70,width:700,height:520})});
  await checkHud(false);

  for(const view of ['sprites','background','music','sound','dialogue']){
    await page.evaluate(view=>{window.setLanguage('ar_SA');window.setView(view)},view);
    await page.waitForTimeout(250);
    assert.deepEqual(errors,[],`${view} screen must mount cleanly`);
    if(view==='sprites')await expect(page.getByText(await page.evaluate(()=>window.uiText('sprites.animation.idle')),{exact:true}).first()).toBeVisible();
    if(view==='background')await expect(page.getByText('الخلفيات',{exact:true}).first()).toBeVisible();
    if(view==='dialogue'){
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
  await navigation.locator('svg.lucide-search').first().hover();
  await expect(page.locator('.ant-tooltip-placement-left:visible')).toBeVisible();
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
  assert.equal(await page.evaluate(()=>window.context.project.author),'Authored Author');
  assert.equal(await page.evaluate(()=>window.context.scenes[0].name),'Authored Scene');
  assert.deepEqual(errors,[]);
  console.log('Settings palette RTL alignment, Game World geometry and event chevrons, LeftPanel add tooltips and RTL placement, Sprite state names, Music Channels/Instruments labels, and Sprite/Background/Music/Sound/Dialogue screens passed. Authored names, scene IDs and dialogue text were preserved.');
  }
} finally {await browser.close();}
