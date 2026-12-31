import { _electron as electron, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestProfile } from './helpers/test-profile.js';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);
const electronEntryPoint = path.join(repositoryRoot, 'dist', 'main', 'main.js');
const sampleProject = path.join(
  repositoryRoot,
  'templateEngineGame',
  'sample_project_example',
  'sample_project.gbaproj',
);

async function stopElectronApp(electronApp) {
  const child = electronApp.process();
  if (child.exitCode !== null) return;
  const exited = new Promise(resolve => child.once('exit', resolve));
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      if (child.exitCode === null) child.kill();
    }
  } else {
    child.kill('SIGKILL');
  }
  await exited;
}

async function openTilesetEditor() {
  const temporaryProject = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-tileset-project-'));
  const temporaryProfile = createTestProfile('gba-tileset-profile-');
  const sourceProject = path.dirname(sampleProject);
  fs.cpSync(sourceProject, temporaryProject, {
    recursive: true,
    filter: source => path.basename(source).toLowerCase() !== 'build',
  });
  const projectFile = path.join(temporaryProject, path.basename(sampleProject));
  const electronApp = await electron.launch({ args: ['--lang=en-US', `--user-data-dir=${temporaryProfile}`, electronEntryPoint, projectFile] }).catch(error => {
    fs.rmSync(temporaryProject, { recursive: true, force: true });
    fs.rmSync(temporaryProfile, { recursive: true, force: true });
    throw error;
  });
  electronApp.process().once('exit', () => fs.rmSync(temporaryProject, { recursive: true, force: true, maxRetries: 5 }));
  electronApp.process().once('exit', () => fs.rmSync(temporaryProfile, { recursive: true, force: true, maxRetries: 5 }));
  try {
  await electronApp.firstWindow();
  await expect
    .poll(() => electronApp.windows().map(page => page.url()), { timeout: 20_000 })
    .toContainEqual(expect.stringMatching(/#engine/));

  const engine = electronApp.windows().find(page => page.url().includes('#engine'));
  if (!engine) {
    await stopElectronApp(electronApp);
    throw new Error('Game World window was not found');
  }
  engine.setDefaultTimeout(5_000);

  await expect(engine.getByTestId('project-editor')).toBeVisible({ timeout: 15_000 });

  const topDownSceneCanvas = engine.locator('canvas[data-scene-id="738ec3e3-374f-44a8-8bda-8a027cce1d08"]');
  const scene = engine.locator('.game-element').filter({ has: topDownSceneCanvas });
  await expect(scene).toHaveCount(1, { timeout: 15_000 });
  await expect(topDownSceneCanvas).toBeVisible();
  await scene.evaluate(element => {
    const panel = document.querySelector('[data-testid="right-panel-scroll"]');
    window.__sceneInspectorLoadingSeen = false;
    const observer = new MutationObserver(() => {
      if (!panel.querySelector('[data-testid="scene-events-loading"]')) return;
      window.__sceneInspectorLoadingSeen = true;
      observer.disconnect();
    });
    observer.observe(panel, { subtree: true, childList: true });
    element.click();
  });
  await expect(topDownSceneCanvas).toHaveAttribute('data-selected', 'true');
  const inspector = engine.getByTestId('right-panel-scroll');
  await expect(inspector.getByRole('tab', { name: /On Init/ })).toHaveAttribute('aria-selected', 'true');
  await expect(inspector.getByRole('button', { name: /\bAdd Event$/ })).toBeVisible();
  expect(await engine.evaluate(() => window.__sceneInspectorLoadingSeen)).toBe(true);
  await scene.hover();
  const editTilesButton = engine.locator('button[aria-label="Edit tiles"]');
  await expect(editTilesButton).toBeVisible();
  await editTilesButton.dispatchEvent('click');
  await expect(topDownSceneCanvas).toHaveAttribute('data-tile-editing', 'true');
  await expect(engine.getByTestId('game-world-viewport').locator('.react-transform-component').first())
    .toHaveCSS('will-change', 'auto');
  await expect(topDownSceneCanvas).toHaveCSS('image-rendering', 'pixelated');
  await engine.keyboard.press('3');
  const tilesTool = engine.locator('button[aria-label="Tiles (l)"]');
  await expect(tilesTool).toHaveCount(1);
  await tilesTool.dispatchEvent('click');
  await expect(engine.getByText(/^(Layer|Camada) 2$/)).toBeVisible();
  return { electronApp, engine };
  } catch (error) {
    await stopElectronApp(electronApp);
    throw error;
  }
}

test('tileset controls and auto-tile slots are available', async () => {
  test.setTimeout(45_000);
  const { electronApp, engine } = await openTilesetEditor();
  try {
    const gridCheckbox = engine.getByRole('checkbox', { name: /^(Grid|Grade|Cuadrícula|Grille)$/i });
    await expect(gridCheckbox).toBeVisible();
    await expect(gridCheckbox).toBeChecked();

    await engine.getByText(/^16×16$/).click();
    await expect(engine.getByRole('radio', { name: '16×16' })).toBeChecked();

    await gridCheckbox.uncheck();
    await expect(gridCheckbox).not.toBeChecked();

    await engine.getByText(/^(Auto-tiles|Autotiles)$/i).click();
    await expect(engine.getByRole('dialog')).toBeHidden();
    await expect(engine.getByTestId('auto-tile-slots-view')).toBeVisible();
    await expect(engine.getByText(/Auto-Tile Slots|Slots de auto-tile|Espacios de auto-tile|Emplacements d’auto-tile/i)).toHaveCount(0);
    await engine.locator('.ant-segmented').getByText(/^Tileset$/).click();
    await engine.getByText(/^(Auto-tiles|Autotiles)$/i).click();
    await expect(engine.getByRole('dialog')).toBeHidden();
    await engine.getByRole('button', { name: /Autotile Settings|Configurações do autotile|Configuración del autotile|Paramètres de l’autotile/i }).click();
    const dialog = engine.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('combobox', { name: /Autotile source image|Imagem de origem do autotile|Imagen de origen del autotile|Image source de l’autotile/i })).toBeVisible();

    const slotTabs = dialog.getByRole('tab');
    await expect(slotTabs).toHaveCount(5);
    await expect(dialog.getByRole('tab', { name: 'Grass' })).toBeVisible();
    await expect(dialog.getByRole('tab', { name: 'Blue Platform' })).toBeVisible();
    await expect(dialog.getByRole('tab', { name: 'Red Platform' })).toBeVisible();
    const partGrid = engine.getByTestId('auto-tile-part-grid');
    await expect(partGrid.getByRole('button')).toHaveCount(48);
    await expect(engine.getByTestId('auto-tile-preview')).toBeVisible();
    expect(await engine.getByTestId('auto-tile-configuration-layout').evaluate(layout =>
      layout.firstElementChild?.firstElementChild?.getAttribute('data-testid') === 'auto-tile-preview'
      && layout.firstElementChild?.children[1]?.getAttribute('data-testid') === 'auto-tile-part-grid'
      && getComputedStyle(layout).justifyContent === 'flex-start'
      && getComputedStyle(layout.firstElementChild?.children[1]).gridTemplateColumns.split(' ').length === 8,
    )).toBe(true);
    await expect(partGrid.getByRole('button').first()).toBeVisible();
    await expect(partGrid.getByRole('button').first()).toHaveAttribute('aria-label', /Blob position 1: Tile \d+/);
    await expect(dialog.getByText('No tiles of this size are available in this tileset.')).toBeVisible();
    await expect(dialog.getByRole('button', { name: /^(OK|Cancel|Cancelar|Annuler)$/i })).toHaveCount(0);
    await engine.locator('.ant-modal-close').click();
    await expect(engine.getByRole('dialog')).toBeHidden();
  } finally {
    await stopElectronApp(electronApp);
  }
});
