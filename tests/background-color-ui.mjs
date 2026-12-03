import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';import{I18nProvider}from'./i18n/I18n';import Settings from'./components/pages/engine/Settings';import SelectNewEvent from'./components/events/SelectNewEvent';import PanelEvents from'./components/events/PanelEvents';
window.electronAPI=new Proxy({fetchImages:async()=>({status:'success',fileImages:[],localPath:''}),getCommonFontImages:async()=>({})},{get:(t,k)=>t[k]??(async()=>({status:'success',projects:[]}))});
function Fixture(){const[settings,setSettings]=useState({fadeDirection:1,backgroundColorMode:'white',backgroundColor:'#000000',inputMap:{}}),[event,setEvent]=useState(null),[open,setOpen]=useState(false),[language,setLanguage]=useState('en_US');window.settings=settings;window.selectedEvent=event;window.setLanguage=setLanguage;
const scene={id:'3ed80903-8cd7-4fcc-822f-699a72e7c79c',_resourceType:'scene',name:'Backdrop',sceneType:'Adventure',width:240,height:160,script:[],actors:[],triggers:[],backgrounds:[]};
window.context={settings,setSettings,project:{name:'Backdrop test'},setProject:()=>{},scenes:[scene],setScenes:()=>{},palettes:{palettes:[]},settingUtils:{projectPathFile:'fixture',localImagePath:''},setSettingUtils:()=>{},userSettings:{favoriteEvents:[]},setUserSettings:()=>{},variables:{variables:[]},scripts:{scripts:[]},prefabs:{prefabs:[]},spriteResources:[],backgrounds:[],elementSelected:scene,setElementSelected:()=>{}};
return <ConfigProvider theme={{token:{motion:false}}}><App><I18nProvider language={language}><button onClick={()=>setOpen(true)}>Add event</button><div id="settings"><Settings/></div><SelectNewEvent open={open} onOpenChange={setOpen} hideTrigger showFlowButton={false} onEventCreated={setEvent}/><div id="event-fields">{event&&<PanelEvents event={event} onValueChange={(id,args)=>setEvent(previous=>({...previous,args}))}/>}</div></I18nProvider></App></ConfigProvider>};createRoot(document.getElementById('root')).render(<Fixture/>);` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.css': 'empty' }, plugins: [{ name: 'context', setup(builder) {
  builder.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
  builder.onResolve({ filter: /^\.\/FlowEditorManager$/ }, () => ({ path: 'flow', namespace: 'fixture' }));
  builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ loader: 'tsx', contents: args.path === 'context' ? 'export default()=>window.context;' : 'export default()=>null;' }));
} }] });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<div id="root"></div>');await page.addStyleTag({ path: path.join(frontend, 'components/themes/globalStyles.css') });await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const settings = page.locator('#settings'), input = settings.getByRole('combobox', { name: 'Background color', exact: true });
  const selector = input.locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," ant-select ")][1]');
  await expect(settings.getByRole('heading', { name: 'Background Options', exact: true })).toBeVisible();
  await selector.click();await page.locator('.ant-select-dropdown:visible').getByText('Black', { exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.settings.backgroundColorMode)).toBe('black');
  assert.equal(await page.evaluate(() => window.settings.fadeDirection), 1);assert.equal(await page.evaluate(() => window.settings._saved), false);
  const selectedSwatch = selector.locator('.ant-select-selection-item span[aria-hidden="true"]').first();
  await expect(selectedSwatch).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await selector.click();await page.locator('.ant-select-dropdown:visible').getByText('Custom', { exact: true }).click();
  await settings.getByLabel('Custom background color', { exact: true }).click();
  const hex = page.locator('.ant-color-picker-hex-input input');await hex.fill('336699');await hex.press('Tab');
  await expect.poll(() => page.evaluate(() => window.settings.backgroundColor)).toBe('#336699');
  await settings.getByRole('heading', { name: 'Background Options', exact: true }).click();
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  const drawer = page.locator('.ant-drawer-content');
  const categories = (await drawer.getByRole('menuitem').allTextContents()).map(text => text.trim());
  assert.deepEqual(categories, [...categories].sort((a, b) => a.localeCompare(b)), 'Categories must be alphabetical by displayed title');
  await drawer.getByRole('menu').getByText('Screen', { exact: true }).click();
  const categoryDrawer = page.getByRole('dialog', { name: 'Screen events', exact: true });
  const groups = await categoryDrawer.locator('.ant-divider-inner-text').allTextContents();
  assert.deepEqual(groups, [...groups].sort((a, b) => a.localeCompare(b)), 'Subcategories must be alphabetical by displayed title');
  for (const menu of await categoryDrawer.getByRole('menu').all()) {
    const labels = await menu.getByRole('menuitem').evaluateAll(items => items.map(item => item.getAttribute('aria-label')));
    assert.deepEqual(labels, [...labels].sort((a, b) => a.localeCompare(b)), 'Events must be alphabetical within each subcategory');
  }
  await expect(drawer.getByText('Background', { exact: true })).toBeVisible();
  await drawer.getByRole('menuitem', { name: 'Set Background Color', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.selectedEvent?.command)).toBe('EVENT_SET_BACKGROUND_COLOR');
  assert.equal(await page.evaluate(() => window.selectedEvent.version), 1);
  const fields = page.locator('#event-fields');await expect(fields.getByRole('combobox', { name: 'Background color', exact: true })).toBeAttached();
  for (const [language, label, eventLabel] of [['en_US','Background color','Set Background Color'],['pt_BR','Cor de fundo','Definir cor de fundo'],['es_ES','Color de fondo','Definir color de fondo'],['fr_FR','Couleur de fond','Définir la couleur de fond']]) {
    await page.evaluate(language => window.setLanguage(language), language);
    await expect(fields.getByRole('combobox', { name: label, exact: true })).toBeAttached();
    await page.getByRole('button', { name: 'Add event', exact: true }).click();
    await drawer.locator('input').first().fill(eventLabel);
    await drawer.getByRole('menuitem', { name: eventLabel, exact: true }).click();
    await expect(page.locator('.ant-drawer-content:visible')).toHaveCount(0);
  }
  fs.mkdirSync('test-results', { recursive: true });await settings.getByRole('heading', { name: 'Options du fond', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/background-color-settings.png' });
  assert.deepEqual(errors, []);
  console.log('Background UI passed: Settings swatches/custom picker, dirty state, Screen > Background event, schema 1, translated search and matching forms in four languages.');
} finally { await browser.close(); }
