import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';

// Exercise the production keyboard handler with real browser focus and bubbling.
const source = ts.createSourceFile('GameWorld.tsx', fs.readFileSync('src/renderer/frontend/src/components/gameWorld/GameWorld.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let handler;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'handleKeyDown') {
    assert.equal(handler, undefined);
    handler = `const ${node.getText(source)};`;
  }
  ts.forEachChild(node, visit);
}
visit(source);
assert.ok(handler);
const sceneId = 'd47b02c6-4fb3-4cc3-b8ea-f5b36348440a';
const objectId = 'e5a5d338-5362-47fb-bac1-04892e10d3c6';
const bundle = await build({ stdin: { resolveDir: path.resolve('src/renderer/frontend/src'), loader: 'ts', contents: `
import { isModalOpen } from './utils/isModalOpen';
import { isTextEditingTarget } from './utils/isTextEditingTarget';
let cleanup=()=>{};
window.mountKeyboard=(type)=>{
 cleanup();
 const scene={id:${JSON.stringify(sceneId)},name:'Current scene',actors:[],triggers:[]};
 const scenes=[scene],selectedScene=scene,settings={};
 let settingUtils={activeButton:'select',activeSubButton:'',tileEditSceneId:scene.id,tileEditLayerId:4,selectedSceneIds:[scene.id],activeSceneObject:{sceneId:scene.id,type,id:${JSON.stringify(objectId)}},activeTriggerId:type==='trigger'?${JSON.stringify(objectId)}:null};
 let elementSelected=scene;
 const setElementSelected=value=>{elementSelected=value;};
 const setSettingUtils=update=>{settingUtils=update(settingUtils);};
 ${handler}
 document.addEventListener('keydown',handleKeyDown);
 cleanup=()=>document.removeEventListener('keydown',handleKeyDown);
 window.currentSelection=()=>({utils:settingUtils,scene:elementSelected});
};
` }, bundle: true, write: false, platform: 'browser', format: 'iife' });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.setContent('<button id="canvas-focus">Scene</button><input id="field"><div id="modal" role="dialog" style="display:none">Dialog</div>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  for (const type of ['actor', 'trigger']) {
    await page.evaluate(type => window.mountKeyboard(type), type);
    await page.locator('#canvas-focus').focus();
    for (const key of ['1', '2', '3', '4', '5']) {
      await page.keyboard.press(key);
      const selection = await page.evaluate(() => window.currentSelection());
      assert.equal(selection.utils.tileEditLayerId, 4, 'Layer shortcuts must preserve the object editing layer');
      assert.equal(selection.utils.activeSceneObject.type, type);
    }
    for (const options of [{ repeat: true }, { isComposing: true }]) {
      await page.evaluate(init => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', ...init })), options);
      assert.equal((await page.evaluate(() => window.currentSelection())).utils.activeSceneObject.type, type);
    }
    await page.keyboard.press('Escape');
    const { utils, scene } = await page.evaluate(() => window.currentSelection());
    assert.equal(utils.activeSceneObject, null);
    assert.equal(utils.activeTriggerId, null);
    assert.equal(utils.activeButton, 'select');
    assert.equal(scene.id, sceneId);
    assert.equal(utils.tileEditSceneId, sceneId, 'Keep edit mode active');
    assert.equal(utils.tileEditLayerId, 4);
    assert.deepEqual(utils.selectedSceneIds, [sceneId]);
    await page.keyboard.press('Escape');
    const exited = await page.evaluate(() => window.currentSelection());
    assert.equal(exited.scene.id, sceneId);
    assert.equal(exited.utils.tileEditSceneId, null, 'Second Escape exits scene editing');
    assert.equal(exited.utils.tileEditLayerId, null);
  }
  await page.evaluate(() => window.mountKeyboard('actor'));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  assert.equal((await page.evaluate(() => window.currentSelection())).utils.tileEditSceneId, null, 'Escape exits when no object remains selected');
  await page.evaluate(() => window.mountKeyboard('actor'));
  await page.locator('#field').focus();
  await page.keyboard.press('Escape');
  assert.equal((await page.evaluate(() => window.currentSelection())).utils.activeSceneObject.type, 'actor');
  await page.locator('#canvas-focus').focus();
  await page.locator('#modal').evaluate(el => { el.style.display = 'block'; });
  await page.keyboard.press('Escape');
  assert.equal((await page.evaluate(() => window.currentSelection())).utils.activeSceneObject.type, 'actor');
  await page.locator('#modal').evaluate(el => { el.style.display = 'none'; });
  await page.locator('#canvas-focus').evaluate(el => el.addEventListener('keydown', event => event.preventDefault(), { once: true }));
  await page.keyboard.press('Escape');
  assert.equal((await page.evaluate(() => window.currentSelection())).utils.activeSceneObject.type, 'actor');
  await page.keyboard.press('Escape');
  assert.equal((await page.evaluate(() => window.currentSelection())).utils.activeSceneObject, null);
  console.log('Escape deselects actors/triggers first, then exits editing while retaining the scene and respecting fields, modals and handled keys.');
} finally { await browser.close(); }
