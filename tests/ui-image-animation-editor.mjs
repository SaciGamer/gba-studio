import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const origin = 'https://ui-image.test';
const ids = ['ddcd2bbf-2484-43d4-9b17-ad476ab3354e', '3558bf20-892c-437c-8bd4-60de58879ed6',
  '0cd00cbe-0a49-4c6d-b53d-ccd3bb81e5ec', 'a4b6f43b-1f4d-4027-b5ca-49caa840d6c2',
  'a68a1f76-476f-4da2-8a8b-60df025679e4', '2ea942a8-6261-4062-b945-ba59fa027b0b',
  'f70a3d92-b5dd-4552-b34e-2ebf21e950c6', '4cc0d590-4cb8-4ac5-8a7a-c494521cd62d'];
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState} from 'react'; import {createRoot} from 'react-dom/client'; import {App,ConfigProvider} from 'antd';
import {I18nProvider} from './i18n/I18n'; import SelectNewEvent from './components/events/SelectNewEvent'; import PanelEvents from './components/events/PanelEvents';
const [imageId,spriteId,sceneId,idleState,idleClip,actionState,actionClip,textId] = ${JSON.stringify(ids)};
const sourceEvent = {id:imageId,command:'EVENT_UI_SET_IMAGE',version:1,args:{spriteId,x:16,y:16,__collapse:true}};
const scene = {id:sceneId,_resourceType:'scene',width:240,height:160,actors:[{id:textId,spriteId,name:'Test Actor'}],triggers:[],backgrounds:[],script:[sourceEvent,{id:textId,command:'EVENT_UI_SET_TEXT',args:{text:'HUD text'}}]};
const sprite = {id:spriteId,name:'Animated Badge',filename:'sprite.svg',playerFrameWidth:16,playerFrameHeight:16,imageWidth:48,playerAnimSpeed:4,playerAnimationStates:[
  {id:idleState,name:'Default',type:'fixed-direction',animations:[{id:idleClip,name:'Idle',key:'idle',type:'idle',frames:[1,2]},{id:textId,name:'Idle Down',key:'idle-down',type:'idle',frames:[0]}]},
  {id:actionState,name:'Alert',type:'fixed-direction',animations:[{id:actionClip,name:'Flash',key:'flash',frames:[0,2]}]},
]};
const emoteSprite={...sprite,id:'1720a8c1-d64a-4939-99ca-a0a029069ab6',sourceFolder:'emotes',filename:'Animated.svg'};
const avatarSprite={...sprite,id:'53dd6274-0765-4d01-b48b-bb3b5969c3eb',sourceFolder:'avatars',filename:'Animated.svg'};
window.eventContext={elementSelected:scene,scenes:[scene],variables:{variables:[]},scripts:{scripts:[]},settings:{},settingUtils:{},userSettings:{favoriteEvents:[]},spriteResources:[sprite,emoteSprite,avatarSprite],palettes:{palettes:[]},prefabs:{prefabs:[]},backgrounds:[],setScenes:()=>{},setSettingUtils:()=>{},setElementSelected:()=>{},setUserSettings:()=>{}};
window.electronAPI=new Proxy({getCommonFontImages:async()=>({}),fetchImages:async folder=>({status:'success',localPath:location.origin,fileImages:folder==='sprites'?['sprite.svg']:folder==='emotes'?['Small.svg','Medium.svg','Large.svg','Animated.svg']:folder==='avatars'?['Animated.svg']:[]}),readImageBytes:async source=>await (await fetch(source)).arrayBuffer()},{get:(target,key)=>target[key]??(async()=>({status:'success',fileImages:[],projects:[],sounds:[]}))});
function Harness(){const [event,setEvent]=useState(sourceEvent),[open,setOpen]=useState(false),[language,setLanguage]=useState('en_US');window.event=event;window.setEvent=setEvent;window.openEvents=()=>setOpen(true);window.setLanguage=setLanguage;
return <ConfigProvider theme={{token:{motion:false}}}><App><I18nProvider language={language}>
<div data-event-preview-center-view style={{position:'fixed',left:0,top:0,width:380,height:900}}/>
<SelectNewEvent open={open} onOpenChange={setOpen} hideTrigger showFlowButton={false} onEventCreated={next=>setEvent({...next,args:{...next.args,__collapse:true}})}/>
<div id="fields" style={{marginLeft:450,width:380}}><PanelEvents event={event} onValueChange={(_,args)=>setEvent(previous=>({...previous,args}))}/></div>
</I18nProvider></App></ConfigProvider>;}
createRoot(document.getElementById('root')).render(<Harness/>);
` }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"', 'import.meta.url': JSON.stringify(origin + '/fixture.js') }, loader: { '.css': 'empty', '.png': 'dataurl', '.jpg': 'dataurl' }, plugins: [{ name: 'fixtures', setup(builder) {
  builder.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'contexts', namespace: 'fixture' }));
  builder.onResolve({ filter: /glyphPreviewRenderer$/ }, () => ({ path: 'glyphs', namespace: 'fixture' }));
  builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ loader: 'tsx', contents: args.path === 'contexts'
    ? 'export default()=>window.eventContext;' : 'export const renderGlyphPreview=async()=>()=>undefined;' }));
} }] });

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.route(origin + '/', route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }));
  await page.route(url => ['/sprite.svg', '/Animated.svg'].includes(url.pathname), route => route.fulfill({ contentType: 'image/svg+xml', body:
    '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="16"><path fill="red" d="M2 2h12v12H2z"/><path fill="lime" d="M18 2h12v12H18z"/><path fill="blue" d="M34 2h12v12H34z"/></svg>' }));
  for (const [name, size] of [['Small', 8], ['Medium', 16], ['Large', 32]]) {
    await page.route(origin + '/' + name + '.svg', route => route.fulfill({ contentType: 'image/svg+xml', body:
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="100%" height="100%" fill="red"/></svg>` }));
  }
  await page.goto(origin + '/');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const fields = page.locator('#fields');
  const previewCanvas = page.getByLabel('UI image preview').locator('canvas');
  const readColor = () => previewCanvas.evaluate(canvas => canvas.width === 16
    ? [...canvas.getContext('2d').getImageData(8, 8, 1, 1).data] : []);
  await fields.getByRole('combobox', { name: 'Sprite', exact: true }).locator('xpath=ancestor::*[contains(@class,"ant-select-selector")][1]').hover();
  await expect.poll(readColor).toEqual([0, 255, 0, 255]);
  await expect.poll(readColor).toEqual([0, 0, 255, 255]);
  assert.equal(await previewCanvas.evaluate(canvas => canvas.getContext('2d').getImageData(0, 0, 1, 1).data[3]), 0);

  const alias = fields.getByRole('textbox', { name: 'Alias (optional)' });
  await expect(alias).toHaveValue('');
  await alias.fill('Door notice');
  await alias.press('Tab');
  await expect.poll(() => page.evaluate(() => window.event.args.__uiAlias)).toBe('Door notice');
  await page.evaluate(() => {
    window.eventContext.elementSelected.script[0] = window.event;
    window.setEvent({ ...window.event, command: 'EVENT_UI_DESTROY', args: { __collapse: true } });
  });
  await fields.getByRole('combobox', { name: 'UI', exact: true }).press('ArrowDown');
  await page.locator('.ant-select-dropdown:visible').getByText('Door notice', { exact: false }).click();
  await expect.poll(() => page.evaluate(() => window.event.args.uiId)).toBe(ids[0]);

  await page.evaluate(() => window.openEvents());
  await page.getByRole('menu').getByText('UI', { exact: true }).click();
  await page.getByText('UI Image Animation', { exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.event.command)).toBe('EVENT_UI_IMAGE_ANIMATION');
  const choose = async (name, option) => {
    await fields.getByRole('combobox', { name, exact: true }).press('ArrowDown');
    await page.locator('.ant-select-dropdown:visible').getByText(option, { exact: true }).click();
  };
  await choose('UI', 'Door notice');
  assert.equal(await page.evaluate(() => window.event.args.action), 'loop');
  await fields.getByRole('combobox', { name: 'Action', exact: true }).press('ArrowDown');
  const actions = page.locator('.ant-select-dropdown:visible');
  await expect(actions.getByText('Play animation once', { exact: true })).toBeVisible();
  await expect(actions.getByText('Return to idle', { exact: true })).toHaveCount(0);
  await fields.getByRole('combobox', { name: 'Action', exact: true }).press('Escape');
  await choose('Action', 'Play animation once');
  await choose('Animation state', 'Alert');
  await choose('Animation', 'Flash');
  await fields.getByRole('switch', { name: 'Play in reverse' }).click();
  assert.deepEqual(await page.evaluate(() => {
    const { uiId, stateId, animationId, speed, reverse } = window.event.args;
    return [uiId, stateId, animationId, speed, reverse];
  }), [ids[0], ids[5], ids[6], 4, true]);
  await choose('Action', 'Select frame');
  const frame = fields.getByRole('spinbutton', { name: 'Select frame' });
  await frame.fill('1');
  await frame.press('Tab');
  await frame.hover();
  await expect.poll(readColor).toEqual([0, 0, 255, 255]);

  const valueUiId = 'd7fe32b6-a162-471c-9f8e-b4d7c7b5648e';
  await page.evaluate(id => window.setEvent({
    id, version: 1, command: 'EVENT_UI_SET_VALUE',
    args: { label: 'Score', value: 10, x: 0, y: 0, font: 'fixed8x16', __collapse: true },
  }), valueUiId);
  await alias.fill('Score counter');
  await alias.press('Tab');
  await expect.poll(() => page.evaluate(() => [window.event.args.__uiAlias, window.event.args.label]))
    .toEqual(['Score counter', 'Score']);
  await page.evaluate(() => {
    window.eventContext.elementSelected.script.push(window.event);
    window.setEvent({ ...window.event, command: 'EVENT_UI_DESTROY', args: { __collapse: true } });
  });
  await fields.getByRole('combobox', { name: 'UI', exact: true }).press('ArrowDown');
  await page.locator('.ant-select-dropdown:visible').getByText('Score counter', { exact: false }).click();
  await expect.poll(() => page.evaluate(() => window.event.args.uiId)).toBe(valueUiId);

  await page.evaluate(actorId => window.setEvent({ ...window.event, command: 'EVENT_SHOW_EMOTE', args: { actorId, size: '16', __collapse: true } }), ids[7]);
  const emote = fields.getByRole('combobox', { name: 'Emote', exact: true });
  await emote.press('ArrowDown');
  const emotes = page.locator('.ant-select-dropdown:visible');
  await expect(emotes.locator('.ant-select-item-group')).toHaveText(['8×8', '16×16', '32×32']);
  await expect(emotes.locator('.ant-select-item-option-disabled', { hasText: 'Small' })).toBeVisible();
  await expect(emotes.locator('.ant-select-item-option-disabled', { hasText: 'Large' })).toBeVisible();
  await emotes.getByText('Medium', { exact: true }).click();
  await emote.locator('xpath=ancestor::*[contains(@class,"ant-select-selector")][1]').hover();
  const emotePreview = page.getByTestId('emote-preview').locator('img').last();
  await expect(emotePreview).toHaveAttribute('width', '16');
  await expect.poll(() => page.getByTestId('emote-preview').locator('img').first().evaluate(image => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    return [...ctx.getImageData(8, 8, 1, 1).data];
  })).toEqual([255, 0, 0, 255]);
  await expect.poll(() => emotePreview.evaluate(image => image.style.transform)).toBe('translateY(-8px)');
  const moveSwitch = fields.getByRole('switch', { name: 'Move upward' });
  const distanceLabel = fields.getByText('Distance above actor origin (pixels)', { exact: true });
  assert.ok((await moveSwitch.boundingBox()).y < (await distanceLabel.boundingBox()).y);
  const fadeIn = await fields.getByRole('switch', { name: 'Fade in', exact: true }).boundingBox();
  const fadeOut = await fields.getByRole('switch', { name: 'Fade out', exact: true }).boundingBox();
  assert.equal(fadeIn.y, fadeOut.y);
  await fields.getByRole('switch', { name: 'Move upward' }).click();
  await expect.poll(() => emotePreview.evaluate(image => image.style.transform)).toBe('translateY(0px)');
  await page.mouse.move(1000, 900);
  await expect(emotePreview).toHaveCount(0);

  await choose('Emote', 'Animated');
  await fields.getByRole('switch', { name: 'Override actor direction' }).click();
  await choose('Direction', 'Left');
  assert.equal(await page.evaluate(() => window.event.args.direction), 'left');
  await fields.getByRole('switch', { name: 'Initial animation' }).click();
  await choose('Animation state', 'Alert');
  await choose('Action', 'Play animation once');
  assert.equal(await page.evaluate(() => window.event.args.initialAnimationId), ids[6]);
  assert.equal(await page.evaluate(() => window.event.args.initialAnimationMode), 'once');

  for (const [command, label, field] of [['EVENT_EMOTE_ANIMATION', 'Emote', 'emoteId'], ['EVENT_AVATAR_ANIMATION', 'Portrait image', 'avatarImage']]) {
    await page.evaluate(command => window.setEvent({ ...window.event, command, args: { action: 'loop', __collapse: true } }), command);
    await choose(label, 'Animated');
    await choose('Animation state', 'Alert');
    await expect.poll(() => page.evaluate(() => window.event.args.animationId)).toBe(ids[6]);
    assert.ok(await page.evaluate(field => window.event.args[field], field));
  }

  await page.evaluate(() => { window.setLanguage('pt_BR'); window.openEvents(); });
  await page.getByRole('textbox').fill('Animação da imagem da UI');
  await page.getByRole('menuitem', { name: /Animação da imagem da UI/ }).click();
  await expect.poll(() => page.evaluate(() => window.event.command)).toBe('EVENT_UI_IMAGE_ANIMATION');
  await page.evaluate(() => {
    window.setLanguage('en_US');
    window.setEvent({
      ...window.event, command: 'EVENT_DISPLAY_DIALOGUE',
      args: { text: 'Hello', portraitEnabled: true, __collapse: true },
    });
  });
  const portrait = fields.getByRole('combobox', { name: 'Portrait image', exact: true });
  await portrait.press('ArrowDown');
  const animatedPortrait = page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'Animated' });
  const thumbnail = animatedPortrait.locator('canvas');
  await expect.poll(() => thumbnail.evaluate(canvas => {
    if (canvas.width !== 16 || canvas.height !== 16) return [];
    const context = canvas.getContext('2d');
    return [canvas.width, canvas.height, ...context.getImageData(8, 8, 1, 1).data];
  })).toEqual([16, 16, 0, 255, 0, 255]);
  await animatedPortrait.click();
  await fields.getByRole('switch', { name: 'Initial animation' }).click();
  await expect(fields.getByRole('combobox', { name: 'Animation state', exact: true })).toBeVisible({ timeout: 3000 });
  await choose('Animation state', 'Alert');
  await choose('Animation', 'Flash');
  const speed = fields.locator('.ant-form-item').filter({ has: page.getByText('Animation speed', { exact: true }) }).getByRole('spinbutton');
  await expect(speed).toHaveValue('4');
  await speed.fill('8');
  await speed.press('Tab');
  await expect.poll(() => page.evaluate(() => window.event.args.initialAnimationSpeed)).toBe(8);
  assert.equal(await page.evaluate(() => window.event.args.initialAnimationId), ids[6]);

  assert.deepEqual(errors, []);
  console.log('UI image animation passed: idle preview, frame pixels, image target, state/clip controls and localized picker.');
} finally { await browser.close(); }
