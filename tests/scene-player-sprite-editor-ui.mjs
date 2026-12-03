import assert from 'node:assert/strict';
import path from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const frontend=path.resolve('src/renderer/frontend/src');
const ids=['a2589f31-561b-4e06-a5fe-4b7dacd9f54e','b909cf69-575f-4d7d-b32d-347cdb75cdb5','23044a31-83b0-40a4-830b-87fbbe3232f8','2e0b55df-87fa-4708-a027-d70cd1ac51e3'];
const bundle=await build({stdin:{resolveDir:frontend,loader:'tsx',contents:`
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider,Form}from'antd';import{I18nProvider}from'./i18n/I18n';import SettingsPanel from'./components/RightPanelGWSettings';import PlayerSpriteSheetField from'./components/PlayerSpriteSheetField';import ActorStateEvent from'./components/events/ActorStateEvent';
const [hero,knight,first,second]=${JSON.stringify(ids)};
window.electronAPI={loadPreferences:async()=>({}),fetchImages:async()=>({status:'success',fileImages:[]})};
function Fixture(){const[settings,setSettings]=useState({startSceneId:first,startX:0,startY:0,startMoveSpeed:1,startAnimSpeed:6,startDirection:'down',playerSpriteId:hero});const[scenes,setScenes]=useState([{id:first,name:'First',width:240,height:160,backgrounds:[]},{id:second,name:'Second',width:240,height:160,backgrounds:[]}]);const[selected,setSelected]=useState(first),[project,setProject]=useState({name:'Test',author:'Test'});
window.settings=settings;window.scenes=scenes;window.selectScene=setSelected;
const scene=scenes.find(item=>item.id===selected);
window.testContext={settings,setSettings,scenes,setScenes,elementSelected:scene,setElementSelected:()=>{},project,setProject,settingUtils:{},spriteResources:[{id:hero,name:'Hero',playerAnimationStates:[{id:hero,name:'Hero State'}]},{id:knight,name:'Knight',playerAnimationStates:[{id:knight,name:'Knight State'}]}],backgrounds:[],palettes:{palettes:[]}};
return <ConfigProvider theme={{token:{motion:false}}}><App><I18nProvider language="en_US"><div style={{width:420}}><div id="global"><SettingsPanel controllerView={()=>{}}/></div><div id="scene"><Form layout="vertical"><PlayerSpriteSheetField scene={scene}/></Form><ActorStateEvent event={{id:"8d5967d8-9593-4c6b-bbfa-e25074a3d3ef",command:"EVENT_ACTOR_SET_STATE",args:{actorId:"__PLAYER__",stateId:""}}} onValueChange={()=>{}}/></div></div></I18nProvider></App></ConfigProvider>;
}createRoot(document.getElementById('root')).render(<Fixture/>);`},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',alias:{'@':frontend},loader:{'.css':'empty','.png':'dataurl','.jpg':'dataurl'},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'context',setup(b){b.onResolve({filter:/AppContexts$/},()=>({path:'context',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default()=>window.testContext;',loader:'js'}));}}]});
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const global=page.locator('#global').getByRole('combobox',{name:'Player Sprite Sheet',exact:true}),scene=page.locator('#scene').getByRole('combobox',{name:'Player Sprite Sheet',exact:true});
 await expect(global).toBeAttached();const globalBox=await global.boundingBox(),movement=await page.getByRole('combobox',{name:'Movement Speed',exact:true}).boundingBox();assert.ok(globalBox.y<movement.y,'Global sprite belongs above movement/animation speeds');
 const sceneSelect=page.locator('#scene .ant-select').filter({has:page.getByRole('combobox',{name:'Player Sprite Sheet',exact:true})});await expect(sceneSelect.locator('.ant-select-selection-placeholder')).toContainText('Hero');assert.equal(await page.evaluate(()=>window.scenes[0].playerSpriteId),undefined);
 await scene.press('ArrowDown');await page.locator('.ant-select-dropdown:visible').getByText('Knight',{exact:true}).click();assert.equal(await page.evaluate(()=>window.scenes[0].playerSpriteId),ids[1]);assert.equal(await page.evaluate(()=>window.settings.playerSpriteId),ids[0]);await page.locator('#scene').getByRole('combobox',{name:'Main state',exact:true}).press('ArrowDown');await expect(page.locator('.ant-select-dropdown:visible').getByText('Knight State',{exact:true})).toBeVisible();await expect(page.locator('.ant-select-dropdown:visible').getByText('Hero State',{exact:true})).toHaveCount(0);await page.keyboard.press('Escape');
 await page.evaluate(id=>window.selectScene(id),ids[3]);await expect(sceneSelect.locator('.ant-select-selection-placeholder')).toContainText('Hero');
 await global.press('ArrowDown');await page.locator('.ant-select-dropdown:visible').getByText('Knight',{exact:true}).click();await expect(sceneSelect.locator('.ant-select-selection-placeholder')).toContainText('Knight');assert.equal(await page.evaluate(()=>window.scenes[1].playerSpriteId),undefined);
 await page.evaluate(id=>window.selectScene(id),ids[2]);await sceneSelect.hover();await sceneSelect.locator('.ant-select-clear').click();await expect(sceneSelect.locator('.ant-select-selection-placeholder')).toContainText('Knight');assert.equal(await page.evaluate(()=>window.scenes[0].playerSpriteId),undefined);
 assert.deepEqual(errors,[]);console.log('Scene player UI: global field above speeds, inherited placeholder, scene-only override, global changes, scene switching and clear-to-inherit passed.');
}finally{await browser.close();}
