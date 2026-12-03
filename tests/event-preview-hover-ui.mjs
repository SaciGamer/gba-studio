import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider,Collapse}from'antd';
import{I18nProvider}from'./i18n/I18n';import Panel from'./components/events/RuntimeEventPanel';
import FadeEvent from'./components/events/FadeEvent';import SceneEvent from'./components/events/SceneEvent';
import{EVENT_DEFAULTS}from'../../../shared/events/eventCatalog';
const iconPath = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="red"/></svg>') + '#icon';
window.electronAPI=new Proxy({getCommonFontImages:async()=>({}),fetchImages:async folder=>({status:'success',fileImages:folder==='sprites'?['icon.svg']:[],localPath:iconPath})},{get:(target,key)=>target[key]??(async()=>({status:'success',fileImages:[],projects:[],sounds:[],localPath:''}))});
window.context={elementSelected:{id:'2f709d2b-cd9f-437a-8aaf-3c02f35ebfc6',actors:[],backgrounds:[],script:[{id:'7f85dcf1-225a-4c32-829f-be5bc7f752c4',command:'EVENT_UI_SET_TEXT',args:{text:'Source'}}]},variables:{variables:[]},settings:{},settingUtils:{},scenes:[],backgrounds:[],spriteResources:[{id:'c1196a88-7e81-4305-9cc5-fe15182a5ba4',name:'HUD Icon',filename:'icon.svg',playerFrameWidth:16,playerFrameHeight:16}],prefabs:{prefabs:[]},palettes:{palettes:[]}};
function Harness(){const[command,setCommand]=useState('EVENT_CAMERA_FOLLOW'),[expanded,setExpanded]=useState(false),[args,setArgs]=useState({}),[language,setLanguage]=useState('en_US');
window.currentArgs=args;window.changeArgs=setArgs;window.previewLanguage=setLanguage;
window.choose=command=>{setCommand(command);setArgs({...EVENT_DEFAULTS[command],uiId:'7f85dcf1-225a-4c32-829f-be5bc7f752c4',text:'Preview',optionA:'Yes',optionB:'No'});setExpanded(false);};
const event={id:'d3bbe7c6-355a-47c6-bce0-05833050da02',command,args:{...args,__collapse:expanded}};
const Inspector=command==='EVENT_CHANGE_SCENE'?SceneEvent:command==='EVENT_FADE_IN'||command==='EVENT_FADE_OUT'?FadeEvent:Panel;
return <ConfigProvider theme={{token:{motion:false}}}><App><I18nProvider language={language}><div data-event-preview-center-view style={{position:'fixed',left:0,top:0,width:380,height:900}}/><div style={{marginLeft:450,width:440}}><Collapse activeKey={expanded?['event']:[]} onChange={keys=>setExpanded(keys.length>0)} items={[{key:'event',label:'Event header',children:<Inspector key={command} event={event} customTitle={()=>{}} onValueChange={(_id,args)=>setArgs(args)}/>}]} /></div></I18nProvider></App></ConfigProvider>;}createRoot(document.getElementById('root')).render(<Harness/>);
` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, loader: { '.css': 'empty', '.png': 'dataurl', '.jpg': 'dataurl' }, define: { 'process.env.NODE_ENV': '"production"', 'import.meta.url': '"https://preview.test/fixture.js"' }, plugins: [{ name: 'context', setup(builder) {
  builder.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
  builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export default()=>window.context;', loader: 'js' }));
  // This regression checks visibility; glyph pixels are covered separately.
  builder.onResolve({ filter: /glyphPreviewRenderer$/ }, () => ({ path: 'glyphs', namespace: 'glyphs' }));
  builder.onLoad({ filter: /.*/, namespace: 'glyphs' }, () => ({ contents: 'export const renderGlyphPreview=async (...args)=>{window.glyphRuns=args[6];return ()=>{};};', loader: 'js' }));
} }] });
const [workerCode, maskWorkerCode] = await Promise.all(['components/events/transitionPreview.worker.ts', 'utils/transitionMask.worker.ts'].map(async file => {
  const buildResult = await build({ entryPoints: [path.join(frontend, file)], bundle: true, write: false, platform: 'browser', format: 'iife' });
  return buildResult.outputFiles[0].text;
}));
const frameMs = 280896 * 1000 / 2 ** 24;
const frameCount = 120;
const tones = Uint8Array.from({ length: 240 * 160 }, (_, index) => [0, 95, 128, 255][index % 4]);
for (const reveal of [true, false]) {
  let time = 0;
  let timer;
  let visible;
  let draws = 0;
  const self = { postMessage() {} };
  const context = {
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: image => { visible = image.data.slice(); ++draws; },
  };
  runInNewContext(workerCode, { self, performance: { now: () => time }, setTimeout: (callback, delay) => {
    timer = { callback, time: time + delay };
  } });
  self.onmessage({ data: { canvas: { getContext: () => context }, mask: { kind: 'sprites', pixels: tones }, frameCount, reveal, white: true } });
  const advance = to => {
    while (timer.time <= to) {
      time = timer.time;
      timer.callback();
    }
    time = to;
  };
  for (let frame = 0; frame < frameCount; ++frame) {
    advance((frame + 0.5) * frameMs);
    const level = frame === frameCount - 1 ? 255 : Math.floor(frame * 256 / frameCount);
    assert.deepEqual([0, 95, 128, 255].map(tone => (tone > level) === reveal ? 255 : 0),
      [visible[3], visible[7], visible[11], visible[15]], `Sprite mask at GBA frame ${frame}`);
  }
  assert.equal(draws, 4, 'Repeat frames at absent tones without redrawing');
  advance(frameCount * frameMs + 690);
  assert.equal(draws, 4, 'Keep the endpoint during the preview pause');
  advance(frameCount * frameMs + 730);
  assert.equal(draws, 5, 'Resume at the first mask frame after the pause');
  assert.equal(visible[7], reveal ? 255 : 0);
}
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1300, height: 1200 } });
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  page.on('console', message => { if (message.type() === 'error') console.error(message.text()); });
  await page.route('https://preview.test/', route => route.fulfill({
    contentType: 'text/html',
    body: '<div id="root"></div>',
  }));
  await page.goto('https://preview.test/');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.waitForFunction(() => typeof window.choose === 'function');
  await page.evaluate(() => window.choose('EVENT_WINDOW_EFFECT_ENABLE'));
  await page.getByText('Event header', { exact: true }).click();
  const spotlightSprites = value => page.getByText(`Sprites while Spotlight is active · ${value}`, { exact: true });
  await expect(spotlightSprites('0')).toBeVisible();
  const spotlight = { intensity: 13, centerX: 120, centerY: 80, radiusX: 95, radiusY: 72, edgeSoftness: 32 };
  await page.evaluate(options => window.changeArgs(options), spotlight);
  await expect(spotlightSprites('28')).toBeVisible();
  await page.getByRole('switch', { name: 'Follow actor' }).click();
  await expect(spotlightSprites('up to 33')).toBeVisible();
  for (const [dimension, value] of [['width', '64'], ['height', '40']]) {
    const field = page.getByRole('spinbutton', { name: `Central area ${dimension} (px)` });
    await field.fill(value);
    await field.press('Tab');
  }
  await expect.poll(() => page.evaluate(() => [window.currentArgs.deadZoneWidth, window.currentArgs.deadZoneHeight])).toEqual([64, 40]);
  await page.getByRole('spinbutton', { name: 'Central area width (px)' }).hover();
  const deadZone = page.getByLabel('Spotlight preview', { exact: true }).getByRole('img', { name: 'Spotlight dead zone' });
  await expect(deadZone).toHaveCSS('width', '64px');
  await expect(deadZone).toHaveCSS('height', '40px');
  await page.evaluate(() => window.previewLanguage('pt_BR'));
  await expect(page.getByText('Sprites com o Spotlight ativo · até 33', { exact: true })).toBeVisible();
  await expect(page.getByText('Área morta do Spotlight', { exact: true })).toBeVisible();
  await page.evaluate(() => window.previewLanguage('en_US'));
  await page.evaluate(options => window.changeArgs({ ...options, centerX: { kind: 'engine', field: 'cameraX' } }), spotlight);
  await expect(spotlightSprites('up to 40')).toBeVisible();
  await expect(page.getByRole('spinbutton', { name: 'Central area width (px)' })).toHaveCount(0);
  await page.evaluate(options => window.changeArgs({ ...options, intensity: 0 }), spotlight);
  await expect(spotlightSprites('0')).toBeVisible();
  const cases = [
    ['EVENT_CAMERA_FOLLOW', 'Camera central area'],
    ['EVENT_IF_ACTOR_FACING', null],
    ['EVENT_BACKGROUND_SET_ROTATION', 'Background transform preview'],
    ['EVENT_BACKGROUND_SET_SHEAR', 'Background transform preview'],
    ['EVENT_DISPLAY_DIALOGUE', 'Dialogue preview'],
    ['EVENT_DIALOGUE_SHOW', 'Dialogue preview'],
    ['EVENT_DIALOGUE_CHOICE', null],
    ['EVENT_MENU_OPEN', null],
    ['EVENT_UI_SET_TEXT', 'UI text preview'],
    ['EVENT_UI_SET_VALUE', 'UI text preview'],
    ['EVENT_UI_ANIMATE', 'UI text preview'],
    ['EVENT_HBE_EFFECT_ENABLE', 'H-Blank effect preview'],
    ['EVENT_WINDOW_EFFECT_ENABLE', 'Spotlight preview'],
  ];
  for (const [command, label] of cases) {
    await page.evaluate(command => window.choose(command), command);
    const header = page.getByText('Event header', { exact: true });
    const preview = label ? page.getByLabel(label, { exact: true }) : command === 'EVENT_IF_ACTOR_FACING' ? page.getByTestId('facing-preview') : page.getByTestId('menu-preview');
    await header.click();
    await expect(preview, command + ': expanding must not open preview').toHaveCount(0);
    const field = page.locator('.ant-collapse-content').locator('input:not([type=radio]):not([type=checkbox]),textarea,button,[role="switch"]').first();
    await field.hover({ force: true });
    await expect(preview, command + ': first entry must open preview').toBeVisible();
    await field.focus();
    await page.mouse.move(1100, 10);
    await expect(preview, command + ': focus must not retain preview').toHaveCount(0);
    await header.focus();
    await field.focus();
    await expect(preview, command + ': keyboard focus must not open preview').toHaveCount(0);
    await field.hover({ force: true });
    await expect(preview).toBeVisible();
    await header.hover();
    await expect(preview, command + ': header must not retain preview').toHaveCount(0);
    await header.click();
    await expect(preview).toHaveCount(0);
  }
  await page.evaluate(() => window.choose('EVENT_DISPLAY_DIALOGUE'));
  const dialogueHeader = page.getByText('Event header', { exact: true });
  await dialogueHeader.click();
  const waitAction = page.getByRole('switch', { name: 'Wait Action' });
  await expect(waitAction).toHaveAttribute('aria-checked', 'true');
  assert.deepEqual(await page.getByRole('switch').evaluateAll(nodes => nodes.slice(0, 3).map(node => node.getAttribute('aria-label'))),
    ['Show frame', 'RTL (right to left)', 'Wait Action']);
  await waitAction.click();
  await expect(waitAction).toHaveAttribute('aria-checked', 'false');
  assert.equal(await page.evaluate(() => window.currentArgs.waitAction), false);
  await page.evaluate(() => window.changeArgs({ ...window.currentArgs, text: 'One\nTwo\nThree\nFour' }));
  await page.getByRole('switch', { name: 'Confirm every three lines' }).click();
  await expect(waitAction).toBeDisabled();
  await page.getByRole('textbox', { name: 'Text' }).hover();
  await expect(page.getByTestId('dialogue-pause-preview').locator('img')).toHaveAttribute('width', '16');
  await dialogueHeader.hover();
  await expect(page.getByTestId('dialogue-pause-preview')).toHaveCount(0);
  await page.route('https://preview.test/*.svg', route => {
    const top = route.request().url().endsWith('/top.svg');
    return route.fulfill({
      contentType: 'image/svg+xml',
      headers: { 'access-control-allow-origin': '*' },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="' +
        (top ? '120" fill="blue"' : '240" fill="red"') + ' height="160"/></svg>',
    });
  });
  await page.evaluate(() => {
    window.context.settingUtils.localImagePath = 'https://preview.test';
    window.context.elementSelected.name = 'Spotlight layout';
    window.context.elementSelected.backgrounds = [
      { layerId: 0, backgroundId: 'bottom' },
      { layerId: 2, backgroundId: 'top' },
    ];
    window.context.backgrounds = [
      { id: 'bottom', filename: 'bottom.svg' },
      { id: 'top', filename: 'top.svg' },
    ];
    window.context.scenes = [window.context.elementSelected];
    window.spotlightDraws = { layout: 0, mask: 0 };
    const toDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      if (this.width === 240 && this.height === 160) window.spotlightDraws.layout++;
      return toDataURL.apply(this, args);
    };
    const putImageData = CanvasRenderingContext2D.prototype.putImageData;
    CanvasRenderingContext2D.prototype.putImageData = function (...args) {
      if (this.canvas.closest('[aria-label="Spotlight preview"]')) window.spotlightDraws.mask++;
      return putImageData.apply(this, args);
    };
  });
  for (const command of ['EVENT_WINDOW_EFFECT_ENABLE', 'EVENT_HBE_EFFECT_ENABLE']) {
    await page.evaluate(command => {
      window.choose(command);
      window.changeArgs({ preset: 'spotlight', intensity: 8, centerX: 120, centerY: 80, radiusX: 56, radiusY: 48,
        ...(command === 'EVENT_WINDOW_EFFECT_ENABLE' ? { edgeSoftness: 12 } : {}) });
    }, command);
    const header = page.getByText('Event header', { exact: true });
    await header.click();
    for (const [index, field] of ['centerX', 'centerY', 'radiusX', 'radiusY'].entries()) {
      await page.getByRole('button', { name: 'Choose value type' }).nth(index + 1).click();
      await page.getByRole('menuitem', { name: 'Engine Field', exact: true }).filter({ visible: true }).last().click();
      await expect.poll(() => page.evaluate(field => window.currentArgs[field].kind, field)).toBe('engine');
    }
    await page.getByRole('button', { name: 'Choose value type' }).first().hover();
    const preview = page.getByLabel('Spotlight preview', { exact: true });
    await expect(preview).toBeVisible();
    const layout = preview.getByRole('img', { name: 'Spotlight layout' }).locator('img');
    await expect.poll(() => layout.evaluate(image => {
      if (!image.complete || !image.naturalWidth) return null;
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      return [60, 180].map(x => Array.from(context.getImageData(x, 80, 1, 1).data));
    })).toEqual([[0, 0, 255, 255], [255, 0, 0, 255]]);
    const alphaAt = (x, y) => preview.locator('canvas').evaluate((canvas, [x, y]) =>
      canvas.getContext('2d').getImageData(x, y, 1, 1).data[3], [x, y]);
    await expect.poll(() => alphaAt(239, 80)).toBe(128);
    assert.equal(await alphaAt(176, 80), 0);
    assert.equal(await alphaAt(183, 80), 128);
    assert.equal(await alphaAt(182, 80), command === 'EVENT_WINDOW_EFFECT_ENABLE' ? 0 : 128);
    const follow = page.getByRole('switch', { name: 'Follow actor' });
    if (command === 'EVENT_WINDOW_EFFECT_ENABLE') {
      await follow.click();
      await expect(follow).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByRole('combobox', { name: 'Actor' })).toBeVisible();
      assert.equal(await page.evaluate(() => window.currentArgs.actorId), '__PLAYER__');
      const drawCounts = () => page.evaluate(() => new Promise(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(window.spotlightDraws)));
      }));
      const before = await drawCounts();
      const zone = preview.getByRole('img', { name: 'Spotlight dead zone' });
      for (const [dimension, values] of [['width', [32, 64]], ['height', [24, 40]]]) {
        const field = page.getByRole('spinbutton', { name: `Central area ${dimension} (px)` });
        await field.hover();
        for (const value of values) {
          await field.fill(String(value));
          await expect(zone).toHaveCSS(dimension, `${value}px`);
        }
      }
      await expect.poll(() => page.evaluate(() => [window.currentArgs.deadZoneWidth, window.currentArgs.deadZoneHeight])).toEqual([64, 40]);
      assert.deepEqual(await drawCounts(), before, 'Dead-zone edits should reuse the scene thumbnail and Spotlight mask');
      await follow.click();
      await expect(follow).toHaveAttribute('aria-checked', 'false');
    } else {
      await expect(follow).toHaveCount(0);
    }
    await header.click();
  }
  await page.evaluate(() => {
    window.choose('EVENT_HBE_EFFECT_ENABLE');
    window.changeArgs({ preset: 'position_wave', intensity: 8, target: 'background', amplitude: 12,
      waveform: 'square', phaseSpeed: 0, startLine: 80, endLine: 119 });
  });
  const waveHeader = page.getByText('Event header', { exact: true });
  await waveHeader.click();
  const waveTarget = page.getByRole('combobox', { name: 'Target', exact: true });
  await expect(waveTarget).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Waveform', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Choose value type' }).first().hover();
  await expect(page.getByLabel('H-Blank effect preview', { exact: true }).locator('canvas')).toBeVisible();
  await page.getByText('Background layer', { exact: true }).click();
  await page.getByText('Actor', { exact: true }).filter({ visible: true }).click();
  await expect(page.getByRole('combobox', { name: 'Actor', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.currentArgs.target)).toBe('actor');
  await waveHeader.click();
  await page.evaluate(() => {
    window.choose('EVENT_UI_SET_VALUE');
    window.context.variables.variables = [{ id: 'score', type: 'number', initialValue: 120 }];
    window.changeArgs({ label: 'ilMW Score', value: { kind: 'variable', variableId: 'score' }, font: 'variable8x16' });
  });
  const valueHeader = page.getByText('Event header', { exact: true });
  await valueHeader.click();
  const fontPicker = page.getByRole('combobox', { name: 'Font', exact: true });
  await expect(fontPicker.locator('xpath=ancestor::*[contains(@class,"ant-select-lg")][1]').locator('span[style*="image-rendering"]').first()).toBeVisible();
  await page.getByPlaceholder('Score').hover();
  await expect.poll(() => page.evaluate(() => window.glyphRuns?.[0]?.text)).toBe('ilMW Score: 120');
  await valueHeader.click();
  await page.evaluate(() => window.choose('EVENT_UI_SET_IMAGE'));
  const imageHeader = page.getByText('Event header', { exact: true });
  await imageHeader.click();
  const imagePicker = page.getByRole('combobox', { name: 'Sprite', exact: true });
  await imagePicker.press('ArrowDown');
  await page.locator('.ant-select-dropdown:visible').getByText('HUD Icon', { exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.currentArgs.spriteId)).toBe('c1196a88-7e81-4305-9cc5-fe15182a5ba4');
  await imagePicker.locator('xpath=ancestor::*[contains(@class,"ant-select-selector")][1]').hover();
  const imagePreview = page.getByLabel('UI image preview', { exact: true });
  await expect(imagePreview.locator('img')).toBeVisible();
  assert.equal(await imagePreview.locator('img').evaluate(img => img.naturalWidth), 16);
  await imageHeader.click();
  await page.evaluate(()=>window.choose('EVENT_UI_ANIMATE'));
  await page.getByText('Event header', {exact:true}).click();
  const animationSelect=page.locator('.ant-collapse-content').getByRole('combobox').nth(1);
  for (const [label,animation] of [['Wave (letters)','wave'],['Fade in / out','fade']]) {
    await animationSelect.press('ArrowDown');
    await page.locator('.ant-select-dropdown:visible').getByText(label,{exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>window.currentArgs.animation)).toBe(animation);
    await expect(page.getByText('Target position',{exact:true})).toHaveCount(0);
    const duration = page.getByRole('spinbutton', {name:'Duration (frames; 0 = infinite)', exact:true});
    for (const value of ['12', '0']) {
      await duration.fill(value);
      await duration.press('Tab');
      await expect.poll(()=>page.evaluate(()=>window.currentArgs.durationFrames)).toBe(Number(value));
      await expect(duration).toHaveValue(value);
    }
    await page.mouse.move(1100,10);
    await animationSelect.locator('xpath=ancestor::*[contains(@class,"ant-select-selector")][1]').hover();
    const preview=page.getByLabel('UI text preview',{exact:true});
    await expect(preview).toBeVisible();
    if(animation==='wave') {
      await expect.poll(()=>page.evaluate(()=>new Set((window.glyphRuns??[]).map(run=>run.y)).size)).toBeGreaterThan(1);
    } else {
      assert.ok(await preview.locator('style').textContent().then(text=>text.includes('50%{opacity:0}')));
    }
  }
  const maskNames = ['dissolucao-granulada.png', 'iris-radial.png'];
  const maskFiles = Object.fromEntries(await Promise.all(maskNames.map(async name =>
    [name, await readFile(path.join('src/main/assets/transitions', name))])));
  await page.route('https://preview.test/*.png*', route => route.fulfill({
    contentType: 'image/png', body: maskFiles[new URL(route.request().url()).pathname.slice(1)],
  }));
  await page.route('https://preview.test/transitionPreview.worker.ts', route => route.fulfill({
    contentType: 'text/javascript', body: `
      const putImageData = OffscreenCanvasRenderingContext2D.prototype.putImageData;
      OffscreenCanvasRenderingContext2D.prototype.putImageData = function (image, ...args) {
        putImageData.call(this, image, ...args);
        self.postMessage({ time: performance.timeOrigin + performance.now(), alpha: image.data[3] });
      };
      ${workerCode}`,
  }));
  await page.route('https://preview.test/transitionMask.worker.ts', route => route.fulfill({
    contentType: 'text/javascript', body: maskWorkerCode,
  }));
  await page.evaluate(maskNames => {
    const fetchImages = window.electronAPI.fetchImages;
    window.electronAPI.fetchImages = folder => folder === 'transitions'
      ? Promise.resolve({ status: 'success', fileImages: maskNames, localPath: location.origin })
      : fetchImages(folder);
    window.electronAPI.readImageBytes = async url => Array.from(new Uint8Array(await (await fetch(url)).arrayBuffer()));
    window.transitionWorkers = [];
    window.maskWorkerCount = 0;
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options);
        if (url.pathname.endsWith('/transitionMask.worker.ts')) {
          window.maskWorkerCount++;
          return;
        }
        const draws = [];
        window.transitionWorkers.push(draws);
        this.addEventListener('message', ({ data }) => { if (typeof data === 'object') draws.push(data); });
      }
    };
    window.choose('EVENT_FADE_IN');
    window.changeArgs({ speed: 2, transitionMask: maskNames[0] });
  }, maskNames);
  const fadeHeader = page.getByText('Event header', { exact: true });
  await fadeHeader.click();
  await page.mouse.move(1100, 10);
  await fadeHeader.hover();
  const transitionPreview = page.getByLabel('Transition preview', { exact: true });
  await expect(transitionPreview).toBeVisible();
  await expect(page.getByText(/Transition sprites while active.*20/)).toBeVisible();
  const blocked = await page.evaluate(() => {
    const begin = performance.now();
    while (performance.now() - begin < 250) { /* Simulate a long render on the editor thread. */ }
    return [performance.timeOrigin + begin, performance.timeOrigin + performance.now()];
  });
  await expect.poll(() => page.evaluate(([begin, end]) =>
    window.transitionWorkers[0].filter(draw => draw.time > begin && draw.time < end).length, blocked),
  { message: 'Sprite mask playback must keep drawing while the editor thread is blocked' }).toBeGreaterThan(5);

  await page.evaluate(name => window.changeArgs({ speed: 2, transitionMask: name, invertTransition: true }), maskNames[1]);
  await expect(transitionPreview).toBeVisible();
  await expect(page.getByText(/Transition sprites while active.*0$/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.transitionWorkers[1]?.length ?? 0)).toBeGreaterThan(1);
  const spriteDraws = await page.evaluate(() => window.transitionWorkers[0].length);
  await expect.poll(() => page.evaluate(() => window.transitionWorkers[1].length)).toBeGreaterThan(5);
  assert.equal(await page.evaluate(() => window.transitionWorkers[0].length), spriteDraws, 'Mask changes stop the previous worker');
  assert.equal(await page.evaluate(() => window.maskWorkerCount), 1, 'Mask preparation shares one worker across assets');

  for (const command of ['EVENT_FADE_OUT', 'EVENT_CHANGE_SCENE']) {
    await page.mouse.move(1100, 10);
    await page.evaluate(command => {
      window.choose(command);
      window.changeArgs({ speed: 2, fadeSpeed: 2 });
    }, command);
    await fadeHeader.click();
    await fadeHeader.hover();
    await expect(transitionPreview).toBeVisible();
    const opacity = await transitionPreview.evaluate(overlay => {
      const [animation] = overlay.getAnimations();
      animation.pause();
      return [800, 820, 900, 2200].map(time => {
        animation.currentTime = time;
        return Number(getComputedStyle(overlay).opacity);
      });
    });
    assert.deepEqual(opacity, [6 / 16, 6 / 16, 7 / 16, 1], `${command} should show the hardware opacity levels on their original frames`);
    await page.evaluate(name => window.changeArgs({ speed: 0, fadeSpeed: 0, transitionMask: name }), maskNames[1]);
    const instant = await transitionPreview.evaluate(overlay => ({
      cover: getComputedStyle(overlay).backgroundColor,
      animations: overlay.getAnimations().length,
    }));
    assert.deepEqual(instant, { cover: 'rgb(0, 0, 0)', animations: 0 }, `${command} should show the endpoint at instant speed`);
  }
  assert.deepEqual(errors, []);
  console.log('Shared preview hover passed, including GBA fade timing and sprite mask playback during an editor stall.');
} finally { await browser.close(); }
