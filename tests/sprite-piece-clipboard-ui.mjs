import assert from 'node:assert/strict';
import path from 'node:path';
import express from 'express';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const pieces = [
  { id: id(5), sourceX: 0, sourceY: 0, width: 8, height: 16, x: 0, y: 0, flipX: true },
  { id: id(6), sourceX: 8, sourceY: 0, width: 8, height: 16, x: 8, y: 0, flipY: true },
];
const frames = [{ id: id(3), width: 32, height: 32, pieces }, { id: id(4), width: 32, height: 32, pieces: [] }];
const initial = [{ id: id(1), filename: 'sheet.png', name: 'Sheet', playerFrameWidth: 32, playerFrameHeight: 32,
  playerAnimationStates: [{ id: id(2), name: 'State', type: 'fixed-direction-movement', animations: [
    { id: id(7), key: 'idle', name: 'Idle', type: 'idle', frames: [], canvasFrames: frames },
    { id: id(8), key: 'moving', name: 'Moving', type: 'movement', frames: [], canvasFrames: [{ id: id(9), width: 32, height: 32, pieces: [] }] },
  ] }] }];
initial.push({ id: id(10), filename: 'other.png', name: 'Other', playerFrameWidth: 32, playerFrameHeight: 32,
  playerAnimationStates: [{ id: id(11), name: 'Other state', type: 'fixed-direction', animations: [{ id: id(12), key: 'idle', name: 'Idle', type: 'idle', frames: [], canvasFrames: [{ id: id(13), width: 32, height: 32, pieces: [] }] }] }] });
const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{App,ConfigProvider}from'antd';
import{I18nProvider}from'./i18n/I18n';import SpriteEditor from'./components/SpriteEditor';
function Fixture(){const[resources,setResources]=useState(${JSON.stringify(initial)});window.resources=resources;
window.testContext={settings:{playerSpriteId:'${id(1)}',colorPaletteIds:['preset-grayscale']},setSettings:()=>{},spriteResources:resources,setSpriteResources:setResources,userSettingsRef:{current:{}},setUserSettings:()=>{},settingUtils:{projectPathFile:'fixture'}};
return <React.StrictMode><ConfigProvider><App><I18nProvider language="en_US"><SpriteEditor/></I18nProvider></App></ConfigProvider></React.StrictMode>}
createRoot(document.getElementById('root')).render(<Fixture/>);` }, loader: { '.css': 'empty' }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"development"' }, plugins: [{ name: 'context', setup(b) {
  b.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
  b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export default ()=>window.testContext;', loader: 'js' }));
} }] });
const app = express();
app.get('/test.js', (_, res) => res.type('js').send(bundle.outputFiles[0].text));
app.get(['/sheet.png', '/other.png'], (_, res) => res.type('svg').send('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><path fill="red" d="M0 0h8v16H0z"/><path fill="blue" d="M8 0h8v16H8z"/></svg>'));
app.get('/', (_, res) => res.send('<div id="root" style="height:950px"></div><script>window.electronAPI={fetchImages:async folder=>({status:"success",localPath:location.origin,fileImages:folder==="sprites"?["sheet.png","other.png"]:[]}),readImageBytes:async source=>Array.from(new Uint8Array(await(await fetch(source)).arrayBuffer()))};</script><script src="/test.js"></script>'));
const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const warnings = []; page.on('console', message => { if (message.text().includes('findDOMNode')) warnings.push(message.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByTestId('sprite-sidebar').getByText('sheet.png', { exact: true }).click();
  const frame = n => page.locator(`[data-canvas-frame-id="${id(n)}"]`).getByRole('button').first();
  const read = () => page.evaluate(() => window.resources[0].playerAnimationStates[0].animations);
  await frame(3).click();
  const previewPieces = page.locator('[data-canvas-piece="true"]');
  await previewPieces.nth(0).click();
  await previewPieces.nth(1).click({ modifiers: ['Control'] });
  await expect(page.locator('[data-canvas-piece="true"][data-selected="true"]')).toHaveCount(2);
  const palette = page.getByRole('combobox', {name:'Tile palette'});
  await palette.press('ArrowDown');
  await page.locator('.ant-select-dropdown:visible').getByText('0: Grayscale',{exact:true}).click();
  await expect.poll(async () => (await read())[0].canvasFrames[0].pieces.map(piece => piece.paletteSlot)).toEqual([0,0]);
  await expect.poll(() => page.locator('[data-preview-viewport="true"] img').first().evaluate(image => {
    if (!image.complete || !image.naturalWidth) return null;
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=32;
    const context=canvas.getContext('2d');
    context.drawImage(image,0,0);
    return [Array.from(context.getImageData(0,0,1,1).data), Array.from(context.getImageData(8,0,1,1).data), context.getImageData(0,20,1,1).data[3]];
  })).toEqual([[0,0,0,255],[16,16,16,255],0]);
  await palette.press('ArrowDown');
  await page.locator('.ant-select-dropdown:visible').getByText('Original colors',{exact:true}).click();
  await expect.poll(async () => (await read())[0].canvasFrames[0].pieces.map(piece => piece.paletteSlot)).toEqual([undefined,undefined]);
  await previewPieces.nth(0).click({ modifiers: ['Control'] });
  await expect(previewPieces.nth(0)).toHaveAttribute('data-selected','false');
  await expect(previewPieces.nth(1)).toHaveAttribute('data-selected','true');
  await previewPieces.nth(1).click({ modifiers: ['Control'] });
  await expect(page.locator('[data-canvas-piece="true"][data-selected="true"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy selected tiles', exact: true })).toBeDisabled();
  assert.deepEqual((await read())[0].canvasFrames[0].pieces,pieces,'Ctrl+click changes selection without moving or editing tiles');
  const canvas = page.locator('[data-preview-viewport="true"] img').first();
  const box = await canvas.boundingBox(); assert.ok(box);
  await page.mouse.move(box.x + box.width * .95, box.y + box.height * .95);
  await page.mouse.down(); await page.mouse.move(box.x + 1, box.y + 1, { steps: 5 }); await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Copy selected tiles', exact: true })).toBeEnabled();
  await page.keyboard.press('Control+c');
  await frame(4).click(); await page.keyboard.press('Control+v');
  await expect.poll(async () => (await read())[0].canvasFrames[1].pieces.length).toBe(2);
  const pasted = (await read())[0].canvasFrames[1].pieces;
  assert.deepEqual(pasted.map(({ id, ...piece }) => piece), pieces.map(({ id, ...piece }) => piece));
  assert.ok(pasted.every(piece => !pieces.some(original => original.id === piece.id)));
  assert.ok(pasted.every(piece => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(piece.id)));
  await page.keyboard.press('Control+x');
  await expect.poll(async () => (await read())[0].canvasFrames[1].pieces.length).toBe(0);
  await page.getByRole('button', { name: 'Moving', exact: true }).click();
  await frame(9).click();
  await page.getByRole('button', { name: 'Paste tiles', exact: true }).click();
  await expect.poll(async () => (await read())[1].canvasFrames[0].pieces.length).toBe(2);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('gba-studio:sprite-edit-command', { detail: { command: 'paste' } })));
  await expect.poll(async () => (await read())[1].canvasFrames[0].pieces.length).toBe(4);
  assert.equal(new Set((await read())[1].canvasFrames[0].pieces.map(p => p.id)).size, 4);
  assert.deepEqual((await read())[0].canvasFrames[0].pieces, pieces, 'Copying leaves the original frame intact');
  await page.getByRole('button', { name: 'Search animation states', exact: true }).click();
  const text = page.getByRole('textbox', { name: 'Search animation states', exact: true });
  await text.fill('keep me'); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+x');
  await expect(text).toHaveValue('');
  assert.equal((await read())[1].canvasFrames[0].pieces.length, 4, 'Text editing must not cut sprite pieces');
  await page.getByText('other.png', { exact: true }).click();
  await frame(13).click();
  await expect(page.getByRole('button', { name: 'Paste tiles', exact: true })).toBeDisabled();
  await page.keyboard.press('Control+v');
  assert.equal(await page.evaluate(() => window.resources[1].playerAnimationStates[0].animations[0].canvasFrames[0].pieces.length), 0);
  await page.getByText('sheet.png', { exact: true }).click();
  await page.getByRole('button', { name: 'Idle', exact: true }).click();
  await frame(3).click();
  await page.getByRole('button', { name: 'play-square', exact: true }).click();
  await expect(page.getByRole('button', { name: 'pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Moving', exact: true }).click();
  await expect(page.getByRole('button', { name: 'pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Idle', exact: true }).click();
  await frame(4).click();
  await expect(page.getByRole('button', { name: 'pause', exact: true })).toBeVisible();
  await expect.poll(async () => await frame(3).getAttribute('aria-pressed')).toBe('true');
  await expect.poll(async () => await frame(4).getAttribute('aria-pressed')).toBe('true');
  await page.getByRole('button', { name: 'pause', exact: true }).click();
  await page.getByRole('button', { name: 'Moving', exact: true }).click();
  await expect(page.getByRole('button', { name: 'play-square', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Idle', exact: true }).click();
  await frame(3).click();
  await page.locator('[data-canvas-piece="true"]').first().click();
  const source = page.locator('[data-sprite-source="true"]');
  const sourceBox = await source.boundingBox(); assert.ok(sourceBox);
  await source.click({ position: { x: sourceBox.width * .3, y: sourceBox.height * .1 } });
  const preview = page.locator('[data-canvas-preview="true"]');
  const previewBox = await preview.boundingBox(); assert.ok(previewBox);
  await preview.click({ position: { x: previewBox.width / 32 * 2, y: previewBox.height / 32 * 2 } });
  await expect.poll(async () => (await read())[0].canvasFrames[0].pieces.length).toBe(3);
  const layered = (await read())[0].canvasFrames[0].pieces;
  assert.deepEqual(layered.slice(0,2), pieces, 'Placing on an existing tile must preserve it');
  assert.equal(layered[2].sourceX, 8); assert.equal(layered[2].x, 0); assert.equal(layered[2].y, 0);
  await source.click({ position: { x: sourceBox.width * .3, y: sourceBox.height * .1 } });
  await page.keyboard.press('Escape');
  await page.locator('[data-canvas-piece="true"]').last().click();
  assert.equal((await read())[0].canvasFrames[0].pieces.length, 3, 'Escape restores selection instead of placement');
  await expect(page.getByRole('button', { name: 'Copy selected tiles', exact: true })).toBeEnabled();
  await page.getByTitle('Reset preview zoom to 100%', { exact: true }).click();
  await source.click({ position: { x: sourceBox.width * .3, y: sourceBox.height * .1 } });
  const outsideBounds = await preview.boundingBox(); assert.ok(outsideBounds);
  const outside = { x: outsideBounds.x + 2, y: outsideBounds.y - 7 };
  const viewportBounds = await page.locator('[data-preview-viewport="true"]').boundingBox();
  assert.ok(outside.y > viewportBounds.y, 'Placement target must be outside the grid but inside its viewport');
  await page.mouse.move(outside.x, outside.y);
  const ghost = page.locator('[data-sprite-placement-ghost="true"]');
  await expect(ghost).toBeVisible();
  await expect(ghost).toHaveCSS('top', '-8px');
  await page.mouse.click(outside.x, outside.y);
  await expect.poll(async () => (await read())[0].canvasFrames[0].pieces.length).toBe(4);
  const partial = (await read())[0].canvasFrames[0].pieces.at(-1);
  assert.equal(partial.y, -8); assert.equal(partial.x, 0); assert.equal(partial.height, 16);
  // A tile wholly above the frame must still be discarded by the existing rule.
  await source.click({ position: { x: sourceBox.width * .3, y: sourceBox.height * .1 } });
  await page.mouse.click(outsideBounds.x + 2, outsideBounds.y - 17);
  assert.equal((await read())[0].canvasFrames[0].pieces.length, 4);
  assert.deepEqual(errors, []); assert.deepEqual(warnings, []);
  console.log('Sprite piece clipboard passed: multi-selection, copy/cut/paste across frames and animations, toolbar/menu commands, UUIDs, order/flips/positions, text-input isolation and StrictMode refs.');
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
