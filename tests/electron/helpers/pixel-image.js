import { _electron as electron, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTestProfile } from './test-profile.js';

export function createImageTest(testInfo) {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-img-ui-'));
  const profile = createTestProfile('gba-img-user-');
  fs.cpSync(path.resolve('templateEngineGame/sample_project_example'), project, {
    recursive: true, filter: source => path.basename(source).toLowerCase() !== 'build',
  });
  const file = path.join(project, 'sample_project.gbaproj');
  const errors = [];
  let app, page;

  const exit = async () => {
    if (!app) return;
    const exited = app.waitForEvent('close', { timeout: 12_000 });
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await exited;
    app = page = undefined;
  };

  const open = async (projectFile = file) => {
    await exit();
    const packaged = process.env.GBA_IMAGE_EXECUTABLE;
    const entry = packaged ? [] : [path.resolve(process.env.ELECTRON_IS_DEV === '0' ? '.' : 'dist/main/main.js')];
    const env = { ...process.env, TMPDIR: profile, TMP: profile, TEMP: profile };
    delete env.ELECTRON_RUN_AS_NODE;
    app = await electron.launch({
      env, executablePath: packaged ? path.resolve(packaged) : undefined,
      args: ['--lang=en-US', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
        '--user-data-dir=' + profile, ...entry, projectFile],
    });
    if (packaged) expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true);
    if (process.env.GBA_STUDIO_DEBUG_PROJECT_LOAD === '1') {
      app.process().stderr?.on('data', data => console.log('[main]', data.toString().slice(0, 600)));
      app.process().stdout?.on('data', data => console.log('[main]', data.toString().slice(0, 600)));
    }
    await app.evaluate(({ app, BrowserWindow }) => {
      const prepare = win => {
        win.webContents.setBackgroundThrottling(false);
        win.webContents.on('devtools-opened', () => win.webContents.closeDevTools());
        if (win.webContents.isDevToolsOpened()) win.webContents.closeDevTools();
        win.on('show', () => win.hide());
        win.hide();
      };
      app.on('browser-window-created', (_, win) => prepare(win));
      BrowserWindow.getAllWindows().forEach(prepare);
    });
    if (process.env.GBA_STUDIO_DEBUG_PROJECT_LOAD === '1') {
      for (const window of app.windows()) console.log('Window', window.url());
      app.on('window', window => window.on('framenavigated', frame => console.log('Page', frame.url())));
    }
    await expect.poll(() => app.windows().map(window => window.url()), { timeout: 45_000 })
      .toContainEqual(expect.stringMatching(/#\/?engine/));
    page = app.windows().find(win => /#\/?engine/.test(win.url()));
    page.setDefaultTimeout(15_000);
    page.on('pageerror', error => errors.push(error.stack ?? error.message));
    if (process.env.GBA_STUDIO_DEBUG_PROJECT_LOAD === '1')
      page.on('requestfailed', request => console.log('Request failed', request.failure()?.errorText, request.url().slice(0, 500)));
    page.on('response', response => {
      if (response.url().startsWith('local://') && response.status() >= 400)
        errors.push('Local preview ' + response.status() + ' ' + response.url());
    });
    page.on('console', message => {
      if (process.env.GBA_STUDIO_DEBUG_PROJECT_LOAD === '1' && /error|warning/.test(message.type()))
        console.log(message.type(), message.text().slice(0, 600), message.location().url?.slice(0, 350));
      if (/error|warning/.test(message.type()) && /PixelCanvas|ImageWorkspace|ImageHost|ImageLibrary|NewImageDialog|LayerPanel|PalettePanel|ToolPanel|ImageSession/.test(message.text())) {
        errors.push(message.text().slice(0, 650));
      }
    });
    await expect(page.getByTestId('left-panel')).toBeVisible({ timeout: 30_000 });
    await resize(1420, 920);
    return page;
  };

  const resize = (width, height) => expect.poll(async () => {
    try {
      return await app.evaluate(({ BrowserWindow }, size) => {
        const engine = BrowserWindow.getAllWindows().find(w => /#\/?engine/.test(w.webContents.getURL()));
        engine.setContentSize(...size);
        return engine.getContentSize();
      }, [width, height]);
    } catch (error) {
      if (!String(error).includes('garbage collected')) throw error;
      return [];
    }
  }).toEqual([width, height]);

  const view = async name => {
    const dialogs = await page.locator('.ant-modal:visible').allInnerTexts();
    if (dialogs.length) console.log('Active dialog before switching panels', dialogs.map(text => text.slice(0,350)));
    await page.locator('[data-preview-topbar]').getByRole('button').first().click();
    await page.getByRole('menuitem', { name, exact: true }).click();
  };

  let invocation = 0;
  const menu = async accelerator => {
    const payload = { accelerator, id: ++invocation };
    // Electron may collect Playwright's evaluation promise during a save.
    // A retry must acknowledge an already dispatched command, never repeat it.
    const dispatch = () => app.evaluate(({ Menu }, { accelerator, id }) => {
      if (globalThis.lastImageTestMenu === id) return id;
      const item = Menu.getApplicationMenu()?.items.flatMap(entry => entry.submenu?.items ?? [])
        .find(entry => entry.accelerator === accelerator);
      if (!item) throw new Error('Menu command not found ' + accelerator);
      globalThis.lastImageTestMenu = id;
      item.click();
      return id;
    }, payload);
    try { return await dispatch(); }
    catch (error) {
      if (!String(error).includes('Resulting promise was garbage collected')) throw error;
      return dispatch();
    }
  };

  const capture = async label => {
    if (!page || page.isClosed() || !process.env.GBA_IMAGE_SCREENSHOTS) return;
    const filename = testInfo.outputPath(label + '.png');
    const png = await app.evaluate(async ({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find(w => /#\/?engine/.test(w.webContents.getURL()));
      window.webContents.invalidate();
      return Promise.race([
        window.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true })
          .then(image => image.toPNG().toString('base64')),
        new Promise(resolve => setTimeout(() => resolve(null), 2500)),
      ]);
    });
    if (!png) return;
    fs.writeFileSync(filename, Buffer.from(png, 'base64'));
    if (process.env.GBA_IMAGE_SCREENSHOTS) {
      fs.copyFileSync(filename, path.join(process.env.GBA_IMAGE_SCREENSHOTS, label + '.png'));
    }
    await testInfo.attach(label, { path: filename, contentType: 'image/png' });
  };

  const close = async () => {
    try {
      const unexpected = await page?.locator('.ant-modal:visible').allInnerTexts().catch(() => []);
      if (unexpected?.length) console.log('Open dialog at end of test', unexpected.map(text => text.slice(0,350)));
      if (errors.length || process.env.GBA_IMAGE_SCREENSHOTS) {
        if (errors.length) console.log((await page?.locator('body').innerText({ timeout: 1200 }).catch(() => ''))?.slice(-900), errors.slice(0, 4));
        await capture('last').catch(() => {});
      }
    } finally {
      await exit();
      for (const root of [project, profile]) fs.rmSync(root, { recursive: true, force: true, maxRetries: 6 });
    }
    expect(errors).toEqual([]);
  };
  return { project, profile, file, open, exit, resize, view, menu, capture, close,
    get page() { return page; }, get app() { return app; } };
}
