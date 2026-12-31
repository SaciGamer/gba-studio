import { _electron as electron, expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('engine and blank-project tours save independent dismissals', async ({}, testInfo) => {
  test.setTimeout(180_000);
  const profile = testInfo.outputPath('profile');
  const sample = testInfo.outputPath('sample');
  const first = testInfo.outputPath('First Blank');
  const second = testInfo.outputPath('Second Blank');
  fs.mkdirSync(profile, { recursive: true });
  fs.cpSync(path.resolve('templateEngineGame/sample_project_example'), sample, {
    recursive: true, filter: source => path.basename(source) !== 'build',
  });

  let app;
  const open = async project => {
    if (app) await app.evaluate(({ app: instance }) => instance.exit(0));
    app = await electron.launch({
      args: ['--lang=en-US', `--user-data-dir=${profile}`, path.resolve('dist/main/main.js'), project],
    });
    await expect.poll(() => app.windows().some(window => /#\/?engine/.test(window.url())), { timeout: 30_000 }).toBe(true);
    const page = app.windows().find(window => /#\/?engine/.test(window.url()));
    await page.bringToFront();
    await expect(page.getByTestId('game-world-viewport')).toBeVisible({ timeout: 30_000 });
    return page;
  };

  try {
    let page = await open(path.join(sample, 'sample_project.gbaproj'));
    const tour = () => page.locator('.ant-tour');
    const skip = () => tour().getByRole('button', { name: /Skip tour|Pular tour/ });
    await expect(tour()).toContainText(/Welcome to GBA Studio|Bem-vindo ao GBA Studio/);
    const tourLayer = await tour().evaluate(element => Number(getComputedStyle(element).zIndex));
    const toolbarLayer = await page.locator('.gba-floating-toolbar').first()
      .evaluate(element => Number(getComputedStyle(element).zIndex));
    expect(toolbarLayer).toBeLessThan(tourLayer);
    await skip().click();
    await expect(tour()).toHaveCount(0);
    await page.evaluate(async directories => {
      for (const directory of directories) await window.electronAPI.createProjectPath(directory, 'blank');
    }, [first, second]);
    const firstProject = path.join(first, 'First Blank.gbaproj');
    const secondProject = path.join(second, 'Second Blank.gbaproj');
    const firstId = JSON.parse(fs.readFileSync(firstProject, 'utf8')).id;
    const secondId = JSON.parse(fs.readFileSync(secondProject, 'utf8')).id;
    expect(firstId).not.toBe(secondId);

    page = await open(firstProject);
    await expect(tour()).toContainText(/Create your first scene|Crie sua primeira cena/);
    await skip().click();
    await expect(tour()).toHaveCount(0);

    page = await open(firstProject);
    expect(await page.evaluate(async () => (await window.electronAPI.loadPreferences()).dismissedBeginnerTours)).toContain(firstId);
    await expect(tour()).toHaveCount(0);

    page = await open(secondProject);
    await expect(tour()).toContainText(/Create your first scene|Crie sua primeira cena/);
    const spotlight = page.locator('.ant-tour-mask.gba-onboarding-tour mask rect[fill="black"]');
    await expect(spotlight).toHaveCount(1);
    const next = tour().getByRole('button', { name: /Next|Avançar/, exact: true });
    await expect(next).toBeDisabled();
    await page.locator('[data-tour="add-scene"]').click();
    const world = page.getByTestId('game-world-viewport');
    await expect.poll(async () => {
      const bounds = await world.boundingBox();
      const highlight = await spotlight.evaluate(rect => ({
        x: Number(rect.getAttribute('x')), y: Number(rect.getAttribute('y')),
        width: Number(rect.getAttribute('width')), height: Number(rect.getAttribute('height')),
      }));
      return bounds && Math.abs(highlight.x + highlight.width / 2 - bounds.x - bounds.width / 2) < 1
        && Math.abs(highlight.y + highlight.height / 2 - bounds.y - bounds.height / 2) < 1;
    }).toBe(true);
    await world.click();
    await expect(next).toBeEnabled();
    await next.click();
    await expect(tour()).toContainText(/Set up the scene|Configure a cena/);
    await next.click();
    await expect(tour()).toContainText(/Choose the starting scene|Escolha a cena inicial/);
    await expect(next).toBeDisabled();
    await tour().getByRole('button', { name: /Set as starting scene|Definir como cena inicial/i }).click();
    await expect(next).toBeEnabled();
    await next.click();
    await expect(tour()).toContainText(/Add your first event|Adicione seu primeiro evento/);
    const inspector = page.getByTestId('right-panel-scroll');
    await inspector.getByRole('button', { name: /(?:Add Event|Adicionar evento)$/ }).last().click();
    const picker = page.getByRole('dialog', { name: /Add Event|Adicionar evento/ });
    const search = picker.getByRole('textbox', { name: /Search events|Buscar eventos/ });
    const portuguese = (await search.getAttribute('aria-label')).startsWith('Buscar');
    const dialogue = portuguese ? 'Exibir diálogo' : 'Display Dialogue';
    await search.fill(dialogue);
    await picker.getByRole('menuitem', { name: dialogue, exact: true }).click();
    await expect(picker).not.toBeVisible();
    await expect(inspector.getByText(dialogue, { exact: true }).first()).toBeVisible();
    await next.click();
    await next.click();
    await tour().getByRole('button', { name: /Finish|Concluir/, exact: true }).click();
    await expect(tour()).toHaveCount(0);
    expect(await page.evaluate(async () => (await window.electronAPI.loadPreferences()).dismissedBeginnerTours)).toEqual([firstId, secondId]);
  } finally {
    if (app) await app.evaluate(({ app: instance }) => instance.exit(0)).catch(() => undefined);
  }
});
