import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const source = fs.readFileSync(path.join(frontend, 'components/RightPanel.tsx'), 'utf8');
const form = source.slice(source.indexOf('const SceneObjectSettingsForm:'), source.indexOf('const PrefabSettingsForm:'));
// Exercise the production scene-object form, event manager and dialogue editor.
const selectedForm = source.slice(source.indexOf('return <SceneObjectSettingsForm'), source.indexOf('const getSceneScripts')).match(/<SceneObjectSettingsForm[\s\S]*?\/>/)[0];
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState,useRef} from 'react';import {createRoot} from 'react-dom/client';
import {App,ConfigProvider,Layout,Typography,Input,InputNumber,Flex,Space,Divider,Dropdown,Button,Checkbox,Tabs,Tag,Select,Radio,Tooltip} from 'antd';
import {SettingOutlined,CopyOutlined,DeleteOutlined,ArrowRightOutlined,CaretLeftFilled,CaretRightFilled,CaretUpFilled,CaretDownFilled} from '@ant-design/icons';
import {I18nProvider,useI18n} from './i18n/I18n';
import {resolvePrefabInstance,unlinkPrefabInstance,updatePrefabEventOverrides,applyPrefabEventOverrides} from '../../../shared/prefabInstances';
const {Content}=Layout;const useAppContexts=()=>window.context;const useNameHoverStyle=()=>({});const useSceneObjectSnapSize=()=>8;
const countEventAttention=()=>0,attentionLabel=label=>label,hasAssetReferenceWarning=()=>false;
const sceneObjectAxisBounds=()=>({min:0,max:240}),sceneObjectAxisPosition=value=>value,uuidv4=()=>crypto.randomUUID();
const actorMoveSpeedOptions=[{value:2,label:'Normal',ppf:2}],actorAnimationSpeedOptions=[];
const AdditionalEventWarnings=()=>null,ActorSpriteSheetPicker=()=>null,ActorOffscreenControl=()=>null,DirectionRadioGroup=Radio.Group;
import CollapseEventManager from './components/events/CollapseEventManager';
import {useLivePreviewDraft} from './components/events/livePreviewDraft';
function PreviewProbe({id}){const draft=useLivePreviewDraft(id,'dialogue');return <output data-testid="live-draft">{draft??'none'}</output>}
const SelectNewEvent=()=>null;
${form}
const sceneId='03fb9ac7-5667-41ec-b8f5-d07d67993d61',objectId='168c1928-514c-4cfa-a06a-9a4588f52cf5',prefabId='24a5a698-c1bc-4d31-b8be-519a899055af';
const first='168c1928-514c-4cfa-a06a-9a4588f52cf5',second='18fe06a8-736e-496c-843c-8b02b9fe6e02';
const dialogue=id=>({id,command:'EVENT_DISPLAY_DIALOGUE',args:{text:'Original',__collapse:true}});
window.electronAPI=new Proxy({getCommonFontImages:async()=>({})},{get:(target,key)=>target[key]??(async()=>({status:'success',fileImages:[],projects:[],sounds:[],localPath:''}))});
function Harness(){const[active,setActive]=useState(first);const[scenes,setState]=useState([{id:sceneId,_resourceType:'scene',width:240,height:160,triggers:[{id:first,x:0,y:0,width:16,height:16,onEnterScript:[dialogue('67f7b023-5a4f-42bd-ae8e-13404ab19cdf')]},{id:second,x:16,y:0,width:16,height:16,onEnterScript:[dialogue('bf929654-dffb-46d9-9b1d-09403d07d9dc')]}],actors:[]}]);
const scenesRef=useRef(scenes);const setScenes=next=>{scenesRef.current=typeof next==='function'?next(scenesRef.current):next;setState(scenesRef.current)};
const [settingUtils,setSettingUtils]=useState({});settingUtils.activeSceneObject={sceneId,type:"trigger",id:active};window.context={scenes,setScenes,scenesRef,prefabs:{prefabs:[]},setPrefabs:()=>{},settingUtils,setSettingUtils,setElementSelected:()=>{},elementSelected:scenes[0],settings:{},variables:{variables:[]},spriteResources:[],userSettings:{},setUserSettings:()=>{}};
window.snapshot=scenes;window.selectTrigger=setActive;window.reuseEventIds=()=>setScenes(previous=>previous.map(scene=>({...scene,triggers:scene.triggers.map((trigger,index)=>index?{...trigger,onEnterScript:trigger.onEnterScript.map(event=>({...event,id:scene.triggers[0].onEnterScript[0].id}))}:trigger)})));const resolvedPlayerSprites=[],availableTilesets=[];return <ConfigProvider><App><I18nProvider language="en_US"><button onClick={()=>setActive(first)}>First trigger</button><button onClick={()=>setActive(second)}>Second trigger</button><button>Outside</button><PreviewProbe id={scenes[0].triggers.find(trigger=>trigger.id===active).onEnterScript[0].id}/><div style={{width:400,marginLeft:400}}>${selectedForm}</div></I18nProvider></App></ConfigProvider>;}
createRoot(document.getElementById('root')).render(<Harness/>);
` }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"', 'import.meta.url': '"http://localhost/glyph.js"' }, loader:{'.png':'dataurl','.jpg':'dataurl','.css':'empty'}, plugins:[{name:'contexts',setup(builder){builder.onResolve({filter:/glyphPreviewRenderer$/},()=>({path:'glyph',namespace:'fixture'}));builder.onResolve({filter:/AppContexts$/},()=>({path:'ctx',namespace:'fixture'}));builder.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.path==='glyph'?'export async function renderGlyphPreview(canvas,key,font,source,width,height,runs){canvas.dataset.previewText=runs.map(run=>run.text).join(" ");return ()=>{}}':'export default()=>window.context;',loader:'js'}));}}] });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();page.setDefaultTimeout(5000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.setContent('<div id="root"></div>');await page.evaluate(()=>{window.Worker=class{postMessage(){}};});await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const text=page.getByRole('textbox',{name:'Text',exact:true});
  await text.fill('Edited dialogue');await page.getByRole('button',{name:'Outside',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.snapshot[0].triggers[0].onEnterScript[0].args.text)).toBe('Edited dialogue');
  await expect(text).toHaveValue('Edited dialogue');
  await text.fill('Quick edit');await page.getByRole('button',{name:'Second trigger',exact:true}).click();
  await page.getByRole('button',{name:'First trigger',exact:true}).click();await expect(text).toHaveValue('Quick edit');
  await expect.poll(()=>page.evaluate(()=>window.snapshot[0].triggers[0].onEnterScript[0].args.text)).toBe('Quick edit');
  assert.equal(await page.evaluate(()=>window.snapshot[0].triggers[1].onEnterScript[0].args.text),'Original');
  await page.evaluate(()=>window.reuseEventIds());
  await text.fill('Unmounted edit');
  await expect(page.getByTestId('live-draft')).toHaveText('Unmounted edit');
  await page.evaluate(()=>window.selectTrigger('18fe06a8-736e-496c-843c-8b02b9fe6e02'));
  await expect(text).toHaveValue('Original');
  await expect(page.getByTestId('live-draft')).toHaveText('none');
  await expect.poll(()=>page.evaluate(()=>window.snapshot[0].triggers[0].onEnterScript[0].args.text)).toBe('Unmounted edit');
  assert.equal(await page.evaluate(()=>window.snapshot[0].triggers[1].onEnterScript[0].args.text),'Original');
  await page.evaluate(()=>window.selectTrigger('168c1928-514c-4cfa-a06a-9a4588f52cf5'));
  await expect(text).toHaveValue('Unmounted edit');
  assert.deepEqual(errors,[]);
  console.log('Dialogue persistence passed: blur, immediate trigger switching, unmount without blur and owner isolation with reused event IDs.');
} finally { await browser.close(); }
