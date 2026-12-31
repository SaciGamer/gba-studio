import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readImageAssetCatalog } from '../../dist/main/services/imageAssetCatalog.js';
import { decodeRaster } from '../../dist/main/services/pixelImage/raster.js';
import { decodeDocument } from '../../dist/main/services/pixelImage/document.js';
import { readPixel } from '../../dist/shared/pixelImage/surface.js';
import { createImageTest } from './helpers/pixel-image.js';

const workspace = page => page.locator('[data-pixel-workspace]');
const button = (root, name) => root.getByRole('button', { name, exact: true });
const canvas = page => workspace(page).locator('[data-pixel-canvas]');
const create = async (page, name, bmp = false, title = 'New image') => {
  const dialog = page.getByRole('dialog', { name: title, exact: true });
  await expect(dialog).toBeVisible();
  const field = dialog.getByRole('textbox', { name: 'Name', exact: true });
  await expect(field).not.toHaveValue('');
  await field.fill(name);
  if (bmp) await dialog.getByText('BMP (.bmp)', { exact: true }).click();
  await button(dialog, 'Create').click();
  await expect(dialog).toBeHidden();
  await expect(workspace(page).locator('.pixel-title')).toContainText(name);
  await expect(canvas(page)).toBeVisible();
};
const sourceFiles = project => {
  const dir = path.join(project, 'project', 'image-sources');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter(name => name.endsWith('.gbaimage')).map(name => path.join(dir, name)) : [];
};

test('saves multiple drawings together and reopens a layered asset', async ({}, testInfo) => {
  test.setTimeout(150_000);
  const env = createImageTest(testInfo);
  try {
    const page = await env.open();
    await env.view('Image Editor');
    await button(page, 'New image').click();
    await create(page, 'Pôr do sol #1%');
    const editor = workspace(page);
    await expect(editor).toHaveAttribute('data-inline', 'true');
    await canvas(page).click();
    await expect(button(editor, 'Undo')).toBeEnabled();
    await env.capture('workspace');
    await button(editor, 'New image').click();
    await create(page, 'Clouds', true);
    await canvas(page).click();
    await editor.locator('.pixel-library-row').filter({ hasText: 'Pôr do sol #1%' }).click();
    await expect(editor.locator('.pixel-title')).toContainText('Pôr do sol #1%');
    const bmp = path.join(env.project, 'assets', 'backgrounds', 'Clouds.bmp');
    expect(fs.existsSync(bmp)).toBe(false);
    expect(sourceFiles(env.project)).toEqual([]);
    await env.menu('CmdOrCtrl+S');
    await expect.poll(() => sourceFiles(env.project).length, { timeout: 15_000 }).toBe(1);
    await expect.poll(() => fs.existsSync(bmp)).toBe(true);
    await expect(editor.locator('.pixel-title')).not.toContainText('●', { timeout: 30_000 });
    const source = sourceFiles(env.project)[0];
    const document = decodeDocument(fs.readFileSync(source));
    expect(path.basename(source)).toBe(document.assetId + '.gbaimage');
    expect(readPixel(document.layers[0].pixels, 120, 80)).not.toBe(0);
    const bgRoot = path.join(env.project, 'project', 'backgrounds');
    const backgrounds = fs.readdirSync(bgRoot).map(name => path.join(bgRoot, name, 'background.gbasres'))
      .filter(file => fs.existsSync(file)).map(file => json(file));
    for (const name of ['Pôr do sol #1%', 'Clouds']) {
      const matches = backgrounds.filter(bg => bg.name === name);
      expect(matches).toHaveLength(1);
      expect(matches[0]).toMatchObject({ imageWidth: 240, imageHeight: 160, hd: false });
      expect(matches[0].id).not.toBe(document.assetId);
    }
    expect(fs.existsSync(path.join(env.project, 'assets', 'backgrounds', 'Pôr do sol #1%.bmp'))).toBe(false);
    const next = await env.open();
    await env.view('Image Editor');
    const previews = await next.evaluate(async () => {
      const { descriptors } = await window.electronAPI.fetchImages('backgrounds');
      return Promise.all(['Pôr do sol #1%.bmp', 'Clouds.bmp'].map(async filename => {
        const { source } = descriptors.find(item => item.filename === filename);
        const preview = new Image();
        preview.src = source;
        await preview.decode();
        const bytes = await window.electronAPI.readImageBytes(source);
        return [preview.naturalWidth, preview.naturalHeight, ...new Uint8Array(bytes, 0, 2)];
      }));
    });
    expect(previews).toEqual([[240, 160, 66, 77], [240, 160, 66, 77]]);
    await next.getByText('Pôr do sol #1%').first().click();
    await button(next, 'Edit Image').click();
    await expect(canvas(next)).toBeVisible();
    const clouds = workspace(next).locator('.pixel-library-row').filter({ hasText: 'Clouds' });
    await expect(clouds.locator('img')).toBeVisible();
    await clouds.click();
    await expect(clouds).toHaveAttribute('aria-current', 'true');
    await expect(clouds.locator('img')).toHaveAttribute('src', /^data:image\/png/);
    await workspace(next).locator('.pixel-library-row').filter({ hasText: 'Pôr do sol #1%' }).click();
    await expect(workspace(next).locator('.pixel-title')).toHaveText('Pôr do sol #1%');
    await button(workspace(next), 'Back').click();
    await expect(workspace(next)).toBeHidden();
    await expect(button(next, 'Edit Image')).toBeVisible();
  } finally { await env.close(); }
});

test('cancels a large bucket, waits for a new fill on save and selects the area in a worker', async ({}, testInfo) => {
  test.setTimeout(240_000);
  const env = createImageTest(testInfo);
  try {
    const page = await env.open();
    await env.view('Image Editor');
    await button(page, 'New image').click();
    const dialog = page.getByRole('dialog', { name:'New image', exact:true });
    await dialog.getByRole('spinbutton', { name:'Width (px)', exact:true }).fill('1024');
    await dialog.getByRole('spinbutton', { name:'Height (px)', exact:true }).fill('1024');
    await create(page, 'Flood plain');
    const editor = workspace(page);
    const preview = editor.locator('.pixel-pinned canvas');
    await expect(preview).toHaveAttribute('width','1024', { timeout:20_000 });
    await expect(preview).toHaveAttribute('height','1024');
    const alpha = () => preview.evaluate(el => el.getContext('2d').getImageData(1023,1023,1,1).data[3]);
    expect(await alpha()).toBe(0);
    // Observe real workers, including successful replies. A fallback to the
    // synchronous implementation must not make this test pass.
    await page.evaluate(() => {
      window.flood = { started:0, stopped:0, replies:[] };
      window.Worker = class extends window.Worker {
        constructor(url, options) {
          super(url, options);
          if (!String(url).includes('flood.worker')) return;
          window.flood.started++;
          this.addEventListener('message', ({ data }) => window.flood.replies.push(data.result?.tool));
          const stop = this.terminate.bind(this);
          this.terminate = () => { window.flood.stopped++; stop(); };
        }
      };
    });
    await button(editor, 'Paint bucket').click();
    // Enter and Escape in the same input turn guarantee cancellation before
    // the worker response arrives, including on a fast host.
    await canvas(page).evaluate(element => {
      element.focus();
      for (const key of ['Enter','Escape']) element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles:true, cancelable:true }));
    });
    await expect.poll(()=>page.evaluate(()=>window.flood.stopped)).toBeGreaterThan(0);
    await expect(editor.locator('.pixel-wait')).toHaveCount(0);
    expect(await alpha()).toBe(0);
    await canvas(page).click();
    await env.menu('CmdOrCtrl+S');
    await expect.poll(() => sourceFiles(env.project).length, {timeout:45_000}).toBe(1);
    const document = decodeDocument(fs.readFileSync(sourceFiles(env.project)[0]));
    expect(readPixel(document.layers[0].pixels,1023,1023)).toBe(1);
    await expect.poll(alpha, {timeout:20_000}).toBe(255);
    await button(editor, 'Magic wand').click();
    await canvas(page).click();
    await expect(editor.locator('.pixel-status')).toContainText('Selection 1024 × 1024', {timeout:20_000});
    expect(await page.evaluate(()=>window.flood.replies)).toEqual(['fill','wand']);
    await button(editor, 'Undo').click();
    await expect.poll(alpha, {timeout:20_000}).toBe(0);
    await button(editor, 'Redo').click();
    await expect.poll(alpha, {timeout:20_000}).toBe(255);
  } finally { await env.close(); }
});

test('updates the live preview on a continuous pencil stroke with eight layers and cancels capture', async ({}, testInfo) => {
  test.setTimeout(260_000);
  const env = createImageTest(testInfo);
  try {
    const page = await env.open();
    await env.view('Image Editor');
    await button(page, 'New image').click();
    await create(page, 'Stroke timing');
    const editor = workspace(page);
    for (let i = 1; i < 8; i++) await button(editor, 'Add layer').click();
    await expect(editor.locator('[data-layer]')).toHaveCount(8);
    await button(editor, '1×').click();
    await editor.locator('.pixel-color').nth(7).click();
    const preview = editor.locator('.pixel-pinned canvas');
    await expect(preview).toHaveAttribute('width','240');
    await expect(preview).toHaveAttribute('height','160');
    const pixels = () => preview.evaluate(el => {
      const bytes = el.getContext('2d').getImageData(0,80,240,1).data;
      return Array.from({length:240},(_,x)=>bytes[4*x+3]);
    });
    const box = await canvas(page).boundingBox();
    const left = box.x + (box.width - 240)/2, y = box.y + box.height/2 + .5;
    const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.mouse.move(left+5.5,y);
    await page.mouse.down();
    await frame();
    // Bracket React's pointer handler and the existing paint callback in the same
    // display frame. Keep the time waiting for the refresh separate from CPU work.
    await canvas(page).evaluate(element => {
      const samples = [];
      let sample, pointer;
      const before = event => {
        if (!event.buttons || sample) return;
        pointer = event.pointerId;
        const current = sample = {start:performance.now()};
        requestAnimationFrame(() => { current.frame = performance.now(); });
      };
      const after = () => {
        if (!sample || sample.scheduled) return;
        const current = sample;
        current.scheduled = true;
        const input = performance.now() - current.start;
        requestAnimationFrame(() => {
          const end = performance.now();
          samples.push({work: input + end - current.frame, elapsed:end-current.start});
          sample = undefined;
        });
      };
      element.addEventListener('pointermove',before,true);
      window.addEventListener('pointermove',after);
      window.endStrokeTiming = () => {
        element.removeEventListener('pointermove',before,true);
        window.removeEventListener('pointermove',after);
        if (element.hasPointerCapture(pointer)) element.releasePointerCapture(pointer);
        return samples;
      };
    });
    await page.mouse.move(left+234.5,y,{steps:96});
    await frame();
    const strip = await pixels();
    expect(strip.slice(6,234).every(v=>v===255)).toBe(true);
    expect(strip[0]).toBe(0);
    const samples = await page.evaluate(() => window.endStrokeTiming());
    await page.mouse.move(left+235.5,y);
    await page.mouse.up();
    await expect.poll(async () => (await pixels()).some(Boolean)).toBe(false);
    expect(samples.length).toBeGreaterThan(30);
    const p95 = key => samples.map(s => s[key]).sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1];
    const metric = {updates:samples.length,workMs:p95('work'),includingRefreshMs:p95('elapsed')};
    console.log('Pencil 1 px, 240×160, 8 layers, p95',metric);
    await testInfo.attach('pencil-timing',{body:JSON.stringify(metric),contentType:'application/json'});
    expect(metric.workMs).toBeLessThanOrEqual(16.7);
    await drawLine(page,80,0);
    await expect.poll(async () => (await pixels()).slice(41,200).every(v=>v===255)).toBe(true);
    await button(editor,'Undo').click();
    await expect.poll(async () => (await pixels()).some(Boolean)).toBe(false);
    await expect(editor.locator('[data-layer]')).toHaveCount(8);
    await button(editor,'Redo').click();
    await expect.poll(async () => (await pixels()).slice(41,200).every(v=>v===255)).toBe(true);
  } finally { await env.close(); }
});

test('shares a source across three sprites and makes an exclusive copy for one', async ({}, testInfo) => {
  test.setTimeout(180_000);
  const env = createImageTest(testInfo);
  try {
    const resource = openedSprites(env.project).find(s => s.filename === 'door.bmp');
    const peers = [resource];
    for (const name of ['Gate', 'Portal']) {
      const dir = path.join(env.project, 'project/sprites', name.toLowerCase());
      fs.mkdirSync(dir);
      const sprite = { ...resource, id: randomUUID(), name };
      peers.push(sprite);
      fs.writeFileSync(path.join(dir, 'sprite.gbasres'), JSON.stringify(sprite));
    }
    const page = await env.open();
    await env.view('Sprites');
    const editor = workspace(page);
    const row = (page, sprite) => page.locator('[data-sprite-id="' + sprite.id + '"]');
    const chosen = row(page, peers[1]);
    await expect(spriteRows(page, 'door.bmp')).toHaveCount(3);
    await expect(chosen).toContainText(peers[1].name);
    await chosen.click();
    await button(page, 'Edit Image').click();
    await expect(editor.locator('.pixel-title')).toContainText('door');
    await clickSection(editor, 'Output and usage');
    for (const sprite of peers) await expect(editor.locator('.pixel-inspector small').filter({ hasText: sprite.name }).first()).toBeVisible();
    await editor.locator('.pixel-color').nth(3).click();
    await canvas(page).click();
    await applyBack(editor);
    await expect(chosen).toHaveAttribute('aria-current', 'true');
    await expect(spriteRows(page, 'door.bmp')).toHaveCount(3);
    await button(page, 'Edit Image').click();
    await clickSection(editor, 'Output and usage');
    await button(editor, 'Create a copy for this sprite').click();
    await page.getByRole('dialog', { name: 'Save a copy' }).getByText('Image project (.gbaimage)', { exact: true }).click();
    await create(page, 'PortalSolo', false, 'Save a copy');
    await editor.locator('.pixel-color').nth(7).click();
    await canvas(page).click();
    await applyBack(editor);
    await expect(chosen).toContainText('PortalSolo.gbaimage');
    await expect(chosen.locator('.ant-tag')).toHaveText('.gbaimage');
    await expect(spriteRows(page, 'door.bmp')).toHaveCount(2);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(chosen).toContainText('door.bmp');
    await expect(spriteRows(page, 'PortalSolo')).toHaveCount(0);
    await expect(chosen.locator('.ant-tag')).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(chosen).toContainText('PortalSolo.gbaimage');
    await expect(chosen.locator('.ant-tag')).toHaveText('.gbaimage');
    await save(env);
    await expect.poll(() => openedSprites(env.project).find(s => s.id === peers[1].id)?.filename, { timeout: 40_000 })
      .toBe('PortalSolo.bmp');
    await expect.poll(() => sourceFiles(env.project).length).toBe(1);
    const doc = decodeDocument(fs.readFileSync(sourceFiles(env.project)[0]));
    expect(readPixel(doc.layers[0].pixels,doc.width >> 1,doc.height >> 1)).toBe(7);
    const original = decodeRaster(fs.readFileSync(path.join(env.project, 'assets/sprites/door.bmp'))).raster;
    expect(readPixel(original.pixels, original.width >> 1, original.height >> 1)).toBe(3);
    await expect.poll(() => localEntries(env.profile, 'drafts'), { timeout: 15_000 }).toEqual([]);
    const next = await env.open();
    await expect(next.getByRole('dialog')).toHaveCount(0);
    await env.view('Sprites');
    for (const [index, sprite] of peers.entries())
      await expect(row(next, sprite)).toContainText(index === 1 ? 'PortalSolo.gbaimage' : 'door.bmp');
    await expect(spriteRows(next, 'door.bmp')).toHaveCount(2);
  } finally { await env.close(); }
});

const chooseOption = async (root, label, name) => {
  const input = root.getByRole('combobox', { name: label, exact: true });
  await input.locator('xpath=ancestor::div[contains(@class,"ant-select-selector")][1]').click();
  await root.page().locator('.ant-select-dropdown:visible .ant-select-item-option-content').filter({ hasText: name }).first().click();
};

test('creates a tiled sheet by cell count and uses it in the tile editor', async ({}, testInfo) => {
  test.setTimeout(180_000);
  const env = createImageTest(testInfo);
  try {
    const page = await env.open();
    await env.view('Image Editor');
    await button(page,'New image').click();
    const dialog = page.getByRole('dialog', { name: 'New image', exact: true });
    await chooseOption(dialog,'Category','Tilesets');
    const number = name => dialog.getByRole('spinbutton', { name, exact: true });
    for (const [label,value] of [['Cell width',8],['Cell height',8],['Columns',4],['Rows',2]]) {
      await number(label).fill(String(value));
      await number(label).press('Tab');
    }
    await expect(number('Width (px)')).toHaveValue('32');
    await expect(number('Height (px)')).toHaveValue('16');
    await create(page,'Mosaic');
    const editor = workspace(page);
    await clickSection(editor,'Tools');
    await editor.getByRole('checkbox', { name:'Tiled mode' }).check();
    await button(editor,'1×').click();
    await editor.locator('.pixel-color').nth(7).click();
    await drawLine(page,19,0);
    await env.capture('tiled-sheet');
    await applyBack(editor);
    await expect(editor).toBeHidden();
    await env.view('Game World');
    const scene = await chooseTestScene(page);
    await scene.hover();
    await page.locator('button[aria-label="Edit tiles"]').dispatchEvent('click');
    await expect(scene.locator('canvas[data-scene-id]')).toHaveAttribute('data-tile-editing', 'true');
    await page.keyboard.press('3');
    await button(page,'Tiles (l)').dispatchEvent('click');
    await chooseOption(page.locator('body'),'Select Tileset','Mosaic');
    const source = page.locator('[data-tileset-source]');
    await expect(source).toBeVisible();
    await expect(source).toHaveAttribute('width','32');
    await expect(source).toHaveAttribute('height','16');
    await source.click();
    await save(env);
    await expect.poll(() => sourceFiles(env.project).length,{ timeout: 30_000 }).toBe(1);
    const image = decodeDocument(fs.readFileSync(sourceFiles(env.project)[0]));
    expect([image.width, image.height, image.grid.width, image.grid.height]).toEqual([32,16,8,8]);
    for (let x = 0; x < 32; x++) expect(readPixel(image.layers[0].pixels,x,8)).toBe(7);
    const sceneFile = path.join(env.project, 'project/scenes/logobutano_sacigamer/scene.gbasres');
    await expect.poll(() => JSON.stringify(json(sceneFile))).toContain(image.assetId);
    expect(fs.existsSync(path.join(env.project, 'assets/tilesets/Mosaic.bmp'))).toBe(false);
  } finally { await env.close(); }
});

const chooseTestScene = async page => {
  const background = page.locator('canvas[data-scene-id="738ec3e3-374f-44a8-8bda-8a027cce1d08"]');
  const scene = page.locator('.game-element').filter({ has: background });
  await expect(background).toBeVisible();
  await scene.evaluate(element => element.click());
  await expect(page.locator('.gba-background-tabs')).toBeVisible();
  return scene;
};

test('uses a personal template from another project and text to create a scene background', async ({}, testInfo) => {
  test.setTimeout(240_000);
  const env = createImageTest(testInfo);
  try {
    const page = await env.open();
    await env.view('Image Editor');
    await button(page, 'New image').click();
    await create(page, 'Meadow');
    await canvas(page).click();
    const first = workspace(page);
    await clickSection(first, 'Output and usage');
    await button(first, 'Save as template').click();
    const saveDialog = page.locator('.ant-modal-confirm');
    await saveDialog.getByRole('checkbox', { name: 'Include the drawing' }).check();
    await button(saveDialog, 'Save as template').click();
    await expect(saveDialog).toBeHidden({ timeout: 15_000 });
    await expect.poll(() => localEntries(env.profile, 'templates').length).toBe(1);
    await save(env, first);
    const original = decodeDocument(fs.readFileSync(sourceFiles(env.project)[0]));
    await env.exit();

    const other = path.join(env.profile, 'second-project');
    fs.cpSync(path.resolve('templateEngineGame/sample_project_example'), other, {
      recursive: true, filter: source => path.basename(source).toLowerCase() !== 'build',
    });
    const file = path.join(other, 'sample_project.gbaproj');
    const sceneFile = path.join(other, 'project', 'scenes', 'logobutano_sacigamer', 'scene.gbasres');
    const previous = json(sceneFile);
    const next = await env.open(file);
    const scene = await chooseTestScene(next);
    const active = next.locator('.gba-background-tabs .ant-tabs-tabpane-active');
    const target = button(active, 'New image');
    const pose = () => scene.evaluate(node => [node.style.left, node.style.top, node.style.transform]);
    const before = await pose();
    await target.click();
    const dialog = next.getByRole('dialog', { name: 'New image' });
    await dialog.getByRole('tab', { name: 'My templates' }).click();
    await dialog.getByText('Meadow',{exact:true}).click();
    await expect(dialog.getByRole('textbox', { name:'Name' })).toHaveValue('Meadow');
    await create(next, 'Skyline');
    const editor = workspace(next);
    await expect(editor).toHaveAttribute('data-inline','false');
    const preview = editor.locator('.pixel-pinned canvas');
    await expect.poll(() => preview.evaluate(el => el.getContext('2d').getImageData(120,80,1,1).data[3])).toBe(255);
    await button(editor,'Text').click();
    await canvas(next).click();
    const text = editor.locator('.pixel-text');
    await text.getByRole('textbox', {name:'Text'}).fill('Pôr do sol\nGBA');
    await expect(text.getByText('Installed fonts').locator('..')).not.toHaveClass(/disabled/, {timeout:20000});
    await text.getByText('Installed fonts').click();
    await expect(text.getByRole('combobox', { name:'Font family' })).toBeVisible();
    await button(text,'Confirm').click();
    await expect(editor.locator('[data-layer]')).toHaveCount(2);
    await applyBack(editor);
    await expect(editor).toBeHidden();
    expect(await pose()).toEqual(before);
    await expect(target).toBeFocused();
    const targetId = scene => scene.backgrounds.find(l => l.layerId === 2).backgroundId;
    await save(env);
    await expect.poll(() => targetId(json(sceneFile)), {timeout:35000}).not.toBe(targetId(previous));
    const updated = json(sceneFile);
    expect(updated.cameraPosition).toEqual(previous.cameraPosition);
    expect(updated.backgrounds.filter(l=>l.layerId!==2).map(l=>l.backgroundId))
      .toEqual(previous.backgrounds.filter(l=>l.layerId!==2).map(l=>l.backgroundId));
    const background = json(path.join(other, 'project','backgrounds','skyline','background.gbasres'));
    expect(targetId(updated)).toBe(background.id);
    expect(background.imageWidth).toBe(240);
    expect(background.imageHeight).toBe(160);
    const source = decodeDocument(fs.readFileSync(sourceFiles(other)[0]));
    expect(source.assetId).not.toBe(original.assetId);
    expect(source.layers[0].id).not.toBe(original.layers[0].id);
    expect(source.layers[1].text.value).toBe('Pôr do sol\nGBA');
    expect(source.layers[1].text.font.kind).toBe('system');
    expect(source.layers[1].pixels.blocks.some(block => block.some(Boolean))).toBe(true);
    const reopened = await env.open(file);
    await chooseTestScene(reopened);
    await button(reopened.locator('.gba-background-tabs .ant-tabs-tabpane-active'), 'Edit Image').click();
    await expect(workspace(reopened).locator('.pixel-title')).toHaveText('Skyline');
    await expect(workspace(reopened).locator('[data-layer]')).toHaveCount(2);
  } finally { await env.close(); }
});

const localEntries = (profile, subdir) => {
  const dir = path.join(profile, 'image-editor', subdir);
  return fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).filter(file => file.endsWith('.json')) : [];
};

test('recovers unsaved images independently after a forced exit and keeps the original intact', async ({}, testInfo) => {
  test.setTimeout(210_000);
  const env = createImageTest(testInfo);
  try {
    const page = await env.open();
    await env.view('Image Editor');
    await button(page, 'New image').click();
    await create(page, 'Saved locally');
    await canvas(page).click();
    await button(workspace(page), 'New image').click();
    await create(page, 'Thrown away', true);
    await canvas(page).click();
    const drafts = () => localEntries(env.profile, 'drafts').length;
    await expect.poll(drafts, { timeout: 15_000 }).toBe(2);
    await env.exit();
    expect(drafts()).toBe(2);
    expect(sourceFiles(env.project)).toHaveLength(0);
    const deleted = path.join(env.project,'assets','backgrounds','Thrown away.bmp');
    expect(fs.existsSync(deleted)).toBe(false);
    const next = await env.open();
    const dialog = next.getByRole('dialog', { name: 'Recover unsaved drawings' });
    const rows = dialog.locator('.pixel-review');
    await expect(rows).toHaveCount(2);
    await button(rows.filter({ hasText: 'Thrown away' }), 'Discard edit').click();
    await expect.poll(drafts).toBe(1);
    await button(rows.filter({ hasText: 'Saved locally' }), 'Recover').click();
    await expect(dialog).toBeHidden();
    const editor = workspace(next);
    await expect(editor.locator('.pixel-title')).toContainText('Saved locally ●');
    expect(sourceFiles(env.project)).toHaveLength(0);
    await save(env, editor);
    await expect.poll(drafts).toBe(0);
    const files = sourceFiles(env.project);
    expect(files).toHaveLength(1);
    expect(readPixel(decodeDocument(fs.readFileSync(files[0])).layers[0].pixels,120,80)).toBe(1);
    expect(fs.existsSync(deleted)).toBe(false);
    const reopened = await env.open();
    await expect(reopened.getByRole('dialog', { name: 'Recover unsaved drawings' })).toHaveCount(0);
    expect(drafts()).toBe(0);
  } finally { await env.close(); }
});

const spriteRows = (page, name) => page.getByTestId('sprite-sidebar').locator('[data-sprite-folder="sprites"]').filter({ hasText: name });
const drawLine = async (page, dx, dy) => {
  const box = await canvas(page).boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x - dx, y - dy);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
};
const frames = page => page.locator('[data-canvas-frame-id]');
const frameIds = page => frames(page).evaluateAll(elements => elements.map(node => node.dataset.canvasFrameId));
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const openedSprites = project => fs.readdirSync(path.join(project, 'project', 'sprites'))
  .map(name => path.join(project, 'project', 'sprites', name, 'sprite.gbasres'))
  .filter(file => fs.existsSync(file)).map(json);

test('creates a sprite sheet in context, edits across frames and returns to the selected frame', async ({}, testInfo) => {
  test.setTimeout(180_000);
  const env = createImageTest(testInfo);
  try {
    const page = await env.open();
    await env.view('Sprites');
    const sidebar = page.getByTestId('sprite-sidebar');
    await button(sidebar,'New image').click();
    await create(page,'BluebirdDraft');
    const editor = workspace(page);
    await expect(editor).toHaveAttribute('data-inline','false');
    await expect(editor.locator('.pixel-pinned canvas')).toHaveAttribute('width','64');
    await expect(editor.locator('.pixel-pinned canvas')).toHaveAttribute('height','16');
    await button(editor,'1×').click();
    await drawLine(page, 23, 0);
    await expect(button(editor,'Apply')).toBeEnabled();
    await applyBack(editor);
    await expect(editor).toBeHidden();
    await expect(spriteRows(page,'BluebirdDraft').locator('.ant-tag')).toHaveText('.gbaimage', {timeout:15000});
    const name = page.getByRole('textbox',{name:'Tile name',exact:true});
    await name.fill('Bluebird.gbaimage');
    await name.press('Enter');
    await expect(spriteRows(page,'BluebirdDraft')).toHaveCount(0);
    await expect(spriteRows(page,'Bluebird').locator('.ant-tag')).toHaveText('.gbaimage');
    await expect(name).toHaveValue('Bluebird');
    await expect(button(page,'Edit Image')).toBeVisible();
    const add = button(page,'Create an empty editable frame');
    await add.click();
    await add.click();
    const ids = await frameIds(page);
    expect(ids.length).toBeGreaterThanOrEqual(3);
    const middle = frames(page).nth(1).locator('button').first();
    await middle.click();
    await expect(middle).toHaveAttribute('aria-pressed','true');
    await button(page,'Edit Image').click();
    await expect(canvas(page)).toBeVisible();
    await expect(editor.locator('.pixel-library-row').filter({hasText:'Bluebird'})).toHaveCount(1);
    await button(editor,'Remove from this list. The image and its draft are kept.').click();
    await expect(editor.locator('.pixel-library-row').filter({hasText:'Bluebird'})).toHaveCount(0);
    await editor.locator('.pixel-color').nth(7).click();
    await drawLine(page, 23, 0);
    await button(editor,'Undo').click();
    await expect(button(editor,'Redo')).toBeEnabled();
    await button(editor,'Redo').click();
    await applyBack(editor);
    await expect(middle).toHaveAttribute('aria-pressed','true');
    expect(await frameIds(page)).toEqual(ids);
    await expect(spriteRows(page,'Bluebird')).toHaveCount(1);
    await env.capture('sprite-return');
    await save(env);
    await expect.poll(()=>openedSprites(env.project).filter(s=>s.filename==='Bluebird.bmp').length, {timeout:30000}).toBe(1);
    await expect.poll(()=>sourceFiles(env.project).length, {timeout:30000}).toBe(1);
    const sheet = decodeDocument(fs.readFileSync(sourceFiles(env.project)[0]));
    const art = sheet.layers[0].pixels;
    for (const x of [12,29,46]) expect(readPixel(art,x,8)).toBe(7);
    const sprite = openedSprites(env.project).find(s=>s.filename==='Bluebird.bmp');
    expect(sprite.playerFrameWidth).toBe(16);
    expect(sprite.playerAnimationStates[0].animations[0].canvasFrames.map(f=>f.id)).toEqual(ids);
    expect(fs.existsSync(path.join(env.project,'assets','sprites','Bluebird.bmp'))).toBe(false);
    const source = sourceFiles(env.project)[0];
    await name.fill('Kingfisher');
    await name.press('Enter');
    await expect(spriteRows(page,'Kingfisher').locator('.ant-tag')).toHaveText('.gbaimage');
    await save(env);
    await expect.poll(()=>openedSprites(env.project).find(s=>s.id===sprite.id)?.filename,{timeout:30000}).toBe('Kingfisher.bmp');
    expect(sourceFiles(env.project)).toEqual([source]);
    expect(decodeDocument(fs.readFileSync(source))).toEqual(sheet);
  } finally { await env.close(); }
});

const clickSection = (editor, name) => editor.getByText(name, { exact: true }).first().click();
const applyBack = (editor) => button(editor, 'Apply and return').click();
const save = async (env, editor) => {
  await env.menu('CmdOrCtrl+S');
  if (editor) await expect(editor.locator('.pixel-title')).not.toContainText('●', { timeout: 40_000 });
};
const confirmConversion = async (page, name) => {
  await button(workspace(page), name).click();
  const dialog = page.locator('.ant-modal-confirm');
  await expect(dialog.locator('canvas')).toBeVisible();
  await button(dialog, name).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
};

test('converts a layered background in both directions and uses engine undo across save', async ({}, testInfo) => {
  test.setTimeout(240_000);
  const env = createImageTest(testInfo);
  try {
    const page = await env.open();
    await env.view('Image Editor');
    await button(page, 'New image').click();
    await create(page, 'Landscape');
    const editor = workspace(page);
    await canvas(page).click();
    await button(editor, 'Add layer').click();
    const layers = editor.locator('[data-layer]');
    await expect(layers).toHaveCount(2);
    await editor.locator('.pixel-color').nth(7).click();
    await canvas(page).click();
    const preview = editor.locator('.pixel-pinned canvas');
    const sample = () => preview.evaluate(element => Array.from(element.getContext('2d').getImageData(120,80,1,1).data));
    await expect.poll(sample).toEqual([255,249,228,255]);
    await button(editor, 'Apply').click();
    await expect(button(editor, 'Apply')).toBeDisabled();
    await save(env, editor);
    const file = sourceFiles(env.project)[0];
    const source = decodeDocument(fs.readFileSync(file));
    expect(source.layers).toHaveLength(2);
    const bmp = path.join(env.project, 'assets', 'backgrounds', 'Landscape.bmp');
    expect(fs.existsSync(bmp)).toBe(false);
    await button(layers.first(), 'Hide').click();
    await expect.poll(sample).toEqual([28,27,50,255]);
    await clickSection(editor, 'Output and usage');
    await env.capture('conversion');
    await confirmConversion(page, 'Convert to BMP');
    await expect(layers).toHaveCount(1);
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.existsSync(bmp)).toBe(false);
    await save(env, editor);
    expect(sourceFiles(env.project)).toEqual([]);
    const flat = decodeRaster(fs.readFileSync(bmp)).raster;
    expect(readPixel(flat.pixels,120,80)).toBe(1);
    expect(flat.palette[1]).toBe(0x1c1b32);
    await button(editor, 'Undo').click();
    await expect(layers).toHaveCount(2);
    await expect.poll(sample).toEqual([28,27,50,255]);
    await button(editor, 'Redo').click();
    await expect(layers).toHaveCount(1);
    await expect(editor.locator('.pixel-title')).not.toContainText('●');
    await confirmConversion(page, 'Convert to image project');
    await save(env, editor);
    expect(fs.existsSync(bmp)).toBe(false);
    expect(sourceFiles(env.project)).toEqual([file]);
    const restored = decodeDocument(fs.readFileSync(file), source.assetId);
    expect(readPixel(restored.layers[0].pixels,120,80)).toBe(1);
    await applyBack(editor);
    await expect(workspace(page)).toBeHidden();
    await expect(page.getByText(/Landscape/).first()).toBeVisible();
  } finally { await env.close(); }
});

test('removes and restores a new image and its separate background registration across saves', async ({}, testInfo) => {
  test.setTimeout(180_000);
  const env = createImageTest(testInfo);
  try {
    const page = await env.open();
    await env.view('Image Editor');
    await button(page, 'New image').click();
    await create(page, 'Cloudroom');
    const editor = workspace(page);
    await save(env, editor);
    const file = sourceFiles(env.project)[0];
    const config = path.join(env.project, 'project', 'backgrounds', 'cloudroom', 'background.gbasres');
    const source = decodeDocument(fs.readFileSync(file));
    const record = json(config);
    expect(record.id).not.toBe(source.assetId);
    await button(editor, 'Undo').click();
    await expect(editor).toBeHidden();
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.existsSync(config)).toBe(true);
    await env.menu('CmdOrCtrl+S');
    await expect.poll(() => [fs.existsSync(file), fs.existsSync(config)], { timeout: 20_000 }).toEqual([false, false]);
    await env.menu('CmdOrCtrl+Shift+Z');
    await expect(page.getByText(/Cloudroom/).first()).toBeVisible();
    await env.menu('CmdOrCtrl+S');
    // The files can be visible before the journal is committed. Close the app
    // only after the renderer acknowledges the save and the library is clean.
    const savedRow = page.locator('.ant-list-item').filter({ hasText:'Cloudroom' });
    await expect(savedRow).toBeVisible({ timeout:20_000 });
    await expect(savedRow).not.toContainText('●', { timeout:20_000 });
    await expect.poll(() => [fs.existsSync(file), fs.existsSync(config)], { timeout: 20_000 }).toEqual([true, true]);
    expect(json(config).id).toBe(record.id);
    expect(decodeDocument(fs.readFileSync(file)).assetId).toBe(source.assetId);
    const savedAssets = readImageAssetCatalog(env.project).filter(asset => asset.id === source.assetId);
    expect(savedAssets).toHaveLength(1);
    expect(savedAssets[0]).toMatchObject({ sourceKind:'gbaimage', folder:'backgrounds', filename:'Cloudroom.bmp' });
    const next = await env.open();
    await env.view('Image Editor');
    const current = await next.evaluate(async () => {
      const response = await window.electronAPI.fetchImages('backgrounds');
      return { files:response.fileImages, assets:response.assets?.map(a=>[a.id,a.filename]), status:response.status };
    });
    expect(current.files).toContain('Cloudroom.bmp');
    expect(current.assets).toContainEqual([source.assetId,'Cloudroom.bmp']);
    const row = next.locator('.ant-list-item').filter({ hasText:'Cloudroom' });
    await expect(row).toHaveCount(1, { timeout:15_000 });
    await expect(row).toContainText('.gbaimage');
    await row.click();
    await button(next, 'Edit Image').click();
    await expect(canvas(next)).toBeVisible();
    await expect(workspace(next).locator('.pixel-title')).toHaveText('Cloudroom');
  } finally { await env.close(); }
});
