import { _electron as electron, expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PROJECT_FORMAT_VERSION } from '../../dist/main/services/projectMigration.js';
import { createTestProfile } from './helpers/test-profile.js';

test('keeps newly edited Avatar, UI and Emote animations after reopening', async () => {
  test.setTimeout(180_000);
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-image-animation-save-'));
  const profile = createTestProfile('gba-image-animation-profile-');
  const template = path.resolve('templateEngineGame/sample_project_example');
  let app;
  try {
    fs.cpSync(template, project, { recursive: true, filter: source => path.basename(source).toLowerCase() !== 'build' });
    const file = path.join(project, 'sample_project.gbaproj');
    const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify({ ...metadata, _version: '0.6.0', projectFormatVersion: PROJECT_FORMAT_VERSION }));
    const groups = ['ui', 'avatars', 'emotes'];
    for (const folder of groups) {
      const directory = path.join(project, 'assets', folder);
      fs.mkdirSync(directory, { recursive: true });
      fs.copyFileSync(path.join(project, 'assets', 'ui', 'frame.png'), path.join(directory, folder + '-persistence.png'));
    }

    const openEditor = async () => {
      app = await electron.launch({ args: ['--lang=en-US', `--user-data-dir=${profile}`, path.resolve('dist/main/main.js'), file] });
      if (process.env.GBA_STUDIO_DEBUG_PROJECT_LOAD === '1') {
        app.process().stdout?.on('data', chunk => console.log(`[project-load stdout] ${chunk.toString()}`));
        app.process().stderr?.on('data', chunk => console.log(`[project-load stderr] ${chunk.toString()}`));
        app.on('window', window => {
          console.log(`[project-load window] ${window.url()}`);
          window.on('framenavigated', frame => console.log(`[project-load navigation] ${frame.url()}`));
          window.on('pageerror', error => console.log(`[project-load pageerror] ${error.stack ?? error.message}`));
        });
      }
      await app.firstWindow();
      try {
        await expect.poll(() => app.windows().map(window => window.url()), { timeout: 45_000 }).toContainEqual(expect.stringMatching(/#engine/));
      } catch (error) {
        if (process.env.GBA_STUDIO_DEBUG_PROJECT_LOAD === '1') {
          console.log('[project-load BrowserWindows]', JSON.stringify(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(window => ({ url: window.webContents.getURL(), loading: window.webContents.isLoading(), loadingMainFrame: window.webContents.isLoadingMainFrame(), destroyed: window.isDestroyed() })))));
        }
        throw error;
      }
      const engine = app.windows().find(window => window.url().includes('#engine'));
      if (process.env.GBA_STUDIO_DEBUG_PROJECT_LOAD === '1') {
        engine.on('console', message => console.log(`[renderer ${message.type()}] ${message.text()}`));
        engine.on('pageerror', error => console.log(`[renderer error] ${error.stack ?? error.message}`));
      }
      await expect(engine.getByTestId('left-panel')).toBeVisible({ timeout: 15_000 });
      await engine.locator('[data-preview-topbar]').getByRole('button').first().click();
      await engine.getByRole('menuitem').filter({ hasText: /^Sprites$/ }).click();
      return engine;
    };
    const select = (engine, folder) => engine.getByTestId('sprite-sidebar').getByText(folder + '-persistence.png', { exact: true }).click();
    const verticalStrip = engine => engine.getByRole('checkbox', { name: 'Vertical', exact: true });
    const frames = engine => engine.locator('[data-canvas-frame-id]');
    const engine = await openEditor();
    const authored = new Map();
    for (const folder of groups) {
      await select(engine, folder);
      await expect(frames(engine)).toHaveCount(1);
      await engine.getByRole('button', { name: /Auto-generate animation frames|Gerar quadros/i }).click();
      await expect.poll(() => frames(engine).count()).toBeGreaterThan(1);
      await verticalStrip(engine).check();
      authored.set(folder, await frames(engine).evaluateAll(elements => elements.map(element => element.dataset.canvasFrameId)));
    }

    await app.evaluate(({ Menu }) => {
      const save = Menu.getApplicationMenu()?.items.flatMap(item => item.submenu?.items ?? [])
        .find(item => item.accelerator === 'CmdOrCtrl+S');
      if (!save) throw new Error('Save menu item unavailable');
      save.click();
    });
    const persisted = folder => {
      const name = folder + '-persistence';
      const file = path.join(project, 'project', 'sprites', name, 'sprite.gbasres');
      if (!fs.existsSync(file)) return [];
      const resource = JSON.parse(fs.readFileSync(file, 'utf8'));
      expect(resource.sourceFolder).toBe(folder);
      expect(resource.playerAnimationStripOrientation).toBe('vertical');
      return resource.playerAnimationStates[0].animations[0].canvasFrames.map(frame => frame.id);
    };
    for (const folder of groups) await expect.poll(() => persisted(folder)).toEqual(authored.get(folder));

    await app.evaluate(({ app }) => app.exit(0));
    const reopened = await openEditor();
    for (const folder of groups) {
      await select(reopened, folder);
      await expect(verticalStrip(reopened)).toBeChecked();
      await expect.poll(() => frames(reopened).evaluateAll(elements => elements.map(element => element.dataset.canvasFrameId))).toEqual(authored.get(folder));
    }
  } finally {
    if (app) await app.close();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    fs.rmSync(project, { recursive: true, force: true, maxRetries: 5 });
  }
});

