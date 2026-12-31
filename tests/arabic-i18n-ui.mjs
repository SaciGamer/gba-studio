import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React, {useState} from 'react'; import {createRoot} from 'react-dom/client';
import {App, ConfigProvider, Splitter} from 'antd'; import ar from 'antd/locale/ar_EG';
import {getLanguageDirection, I18nProvider, useI18n} from './i18n/I18n';
import SelectNewEvent from './components/events/SelectNewEvent';
import BackgroundColorInput from './components/BackgroundColorInput';
import TileAnimationPicker from './components/TileAnimationPicker';
import {PaletteSwatch} from './components/PaletteSwatch';
import InputNumber from './components/StepInputNumber';
import {FontOptionPreview} from './components/events/RuntimeEventPanel';
window.electronAPI = new Proxy({}, {get:()=>async()=>({status:'success',fileImages:[],projects:[],sounds:[],localPath:''})});
function Controls(){ const {t}=useI18n(); const [color,setColor]=useState({mode:'white',color:'#000000'}); const [open,setOpen]=useState(true); const [picking,setPicking]=useState(false);
window.openTiles=()=>{setOpen(false);setPicking(true)};
const [image]=useState(()=>{const canvas=document.createElement('canvas');canvas.width=32;canvas.height=16;return canvas;});
return <><h1>{t('settings.projectTitle')}</h1><div data-testid="settings" style={{width:280}}><BackgroundColorInput {...color} onChange={setColor}/></div>
<div style={{height:180,width:800}}><Splitter><Splitter.Panel defaultSize="25%"><div data-testid="navigation">{t('events.picker.categories')}</div></Splitter.Panel><Splitter.Panel><div data-testid="technical"><PaletteSwatch colors={Array.from({length:16},(_,i)=>i%2?'#000000':'#ffffff')}/><InputNumber aria-label="coordinate" defaultValue={-12}/></div></Splitter.Panel><Splitter.Panel defaultSize="25%"><div data-testid="inspector">{t('values.sourcesTitle')}</div></Splitter.Panel></Splitter></div>
<p data-testid="audio">{t('music.effects.choose')}</p><p data-testid="variables">{t('values.property.yTiles')}</p>
<div data-testid="font-preview"><FontOptionPreview font="fixed8x16" fontSources={{'common_fixed_8x16_font.bmp':'/font.bmp'}} paletteColors={{}}/></div>
<p data-testid="interpolated">{t('events.menu.capacity',{rows:3,capacity:12,pages:2,max:32,characters:24})}</p>
<p data-testid="fallback">{t('missing.translation.key')}</p>
<SelectNewEvent tabIndex={0} subTabIndex={0} open={open} onOpenChange={setOpen} hideTrigger showFlowButton={false} onEventCreated={event=>window.createdEvent=event}/>
{picking&&<TileAnimationPicker tilesets={[{id:'fixture',name:'Tiles',image,tileWidth:8,tileHeight:8,columns:4,rows:2}]} tilesetId="fixture" value={0} title={t('tileAnimations.destination')} onSelect={tile=>window.pickedTile=tile} onClose={()=>setPicking(false)}/>}</>;}
function Harness(){ const [language,setLanguage]=useState('ar_SA'); window.setLanguage=setLanguage;
window.context={userSettings:{favoriteEvents:[]},variables:{variables:[]},settings:{},settingUtils:{},elementSelected:{id:'scene',actors:[]},scenes:[],spriteResources:[],prefabs:{prefabs:[]}};
return <ConfigProvider locale={ar} direction={getLanguageDirection(language)} theme={{token:{motion:false}}}><App><I18nProvider language={language}><main style={{padding:24}}><Controls/></main></I18nProvider></App></ConfigProvider>;}
createRoot(document.getElementById('root')).render(<Harness/>);
` }, bundle: true, write: false, platform: 'browser', format: 'esm', jsx: 'automatic', alias: { '@': frontend }, loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'context', setup(builder) {
  builder.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
  builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export default()=>window.context;', loader: 'js' }));
} }] });
const worker = await build({ entryPoints: [path.join(frontend, 'components/events/glyphPreview.worker.ts')], write: false, format: 'esm' });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const origin = 'https://gba-editor.test';
  await page.route(origin + '/', route => route.fulfill({ contentType:'text/html',
    body:'<meta charset="utf-8"><div id="root"></div><script type="module" src="/fixture.js"></script>' }));
  await page.route(origin + '/fixture.js', route => route.fulfill({ contentType:'application/javascript', body:bundle.outputFiles[0].text }));
  await page.route(origin + '/glyphPreview.worker.ts', route => route.fulfill({ contentType:'application/javascript', body:worker.outputFiles[0].text }));
  await page.route(origin + '/font.bmp', route => route.fulfill({ path:path.resolve('tools/butano/common/graphics/common_fixed_8x16_font.bmp') }));
  await page.goto(origin + '/');
  await page.addStyleTag({ content: fs.readFileSync(path.join(frontend, 'components/themes/globalStyles.css'), 'utf8') });
  await expect(page.getByRole('heading')).toBeVisible();
  assert.deepEqual(errors, [], 'The UI must mount without runtime errors');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar-SA');
  await expect(page.getByRole('heading')).toHaveCSS('direction', 'rtl');
  const navigationArabic = await page.getByTestId('navigation').boundingBox();
  const inspectorArabic = await page.getByTestId('inspector').boundingBox();
  assert.ok(navigationArabic.x > inspectorArabic.x, 'The first navigation panel belongs on the right in Arabic');
  const palette = page.getByTestId('technical').locator('i');
  assert.ok((await palette.nth(0).boundingBox()).x < (await palette.nth(1).boundingBox()).x, 'Physical palette indices must retain their left-to-right positions');
  await expect(page.getByRole('spinbutton', {name:'coordinate'})).toHaveValue('-12');
  await expect(page.getByRole('spinbutton', {name:'coordinate'})).toHaveCSS('direction', 'ltr');
  const glyphs = page.getByTestId('font-preview').locator('span > span > span');
  assert.ok((await glyphs.nth(0).boundingBox()).x < (await glyphs.nth(1).boundingBox()).x, 'Bitmap font glyphs retain their source order in Arabic');
  await expect(page.getByRole('combobox', { name: 'لون الخلفية', exact: true })).toBeVisible();
  await expect(page.getByTestId('variables')).toHaveText('Y بالبلاطات');
  await expect(page.getByTestId('audio')).toHaveText('اختر تأثيرًا');
  await expect(page.getByTestId('interpolated')).toContainText('32');
  assert.doesNotMatch(await page.getByTestId('interpolated').innerText(), /\{(?:rows|capacity|pages|max|characters)\}/);
  await expect(page.getByTestId('fallback')).toHaveText('missing.translation.key');
  const search = page.getByRole('textbox').last();
  await expect(search).toBeVisible();
  assert.match(await search.getAttribute('placeholder'), /[\u0600-\u06ff]/);
  const screenshot = path.join(os.tmpdir(), 'gba-studio-arabic-ui.png');
  await page.screenshot({ path: screenshot, fullPage: true });
  await page.evaluate(() => window.openTiles());
  const tiles = page.getByRole('button', {name:/^اختر البلاط \d$/});
  await expect(tiles).toHaveCount(8);
  assert.ok((await tiles.nth(0).boundingBox()).x < (await tiles.nth(1).boundingBox()).x, 'Tile hit targets must match the unchanged image coordinates in RTL');
  await tiles.nth(1).click();
  assert.equal(await page.evaluate(() => window.pickedTile), 1);
  await page.evaluate(() => window.setLanguage('en_US'));
  await expect(page.getByRole('combobox', { name: 'Background color', exact: true })).toBeVisible();
  await expect(page.getByTestId('variables')).toHaveText('Tiles Y');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  assert.ok((await page.getByTestId('navigation').boundingBox()).x < (await page.getByTestId('inspector').boundingBox()).x, 'Navigation returns to LTR when changing back to English');
  await page.evaluate(() => window.setLanguage('ar_SA'));
  await expect(page.getByTestId('variables')).toHaveText('Y بالبلاطات');
  assert.deepEqual(errors, []);
  console.log(`Arabic Settings input, audio labels, variables, event picker, interpolation and live language switching passed. Screenshot: ${screenshot}`);
} finally { await browser.close(); }
