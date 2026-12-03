import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({
  stdin: { resolveDir: frontend, loader: 'tsx', contents: `
    import React, { useState } from 'react';
    import { createRoot } from 'react-dom/client';
    import { App, ConfigProvider } from 'antd';
    import { I18nProvider } from './i18n/I18n';
    import SelectNewEvent from './components/events/SelectNewEvent';
    import PanelEvents from './components/events/PanelEvents';

    window.electronAPI = {
      fetchImages: async () => ({ status: 'success', fileImages: [] }),
      getCommonFontImages: async () => ({}),
    };
    window.context = {
      scenes: [], variables: { variables: [] }, scripts: { scripts: [] }, settings: { inputMap: {} },
      settingUtils: {}, userSettings: { favoriteEvents: [] }, spriteResources: [], palettes: { palettes: [] },
      backgrounds: [], setUserSettings: () => {},
    };

    function Fixture() {
      const [open, setOpen] = useState(true);
      const [event, setEvent] = useState(null);
      const [language, setLanguage] = useState('pt_BR');
      window.selectedEvent = event;
      return <ConfigProvider theme={{ token: { motion: false } }}><App><I18nProvider language={language}>
        <button onClick={() => { setLanguage('en_US'); setOpen(true); }}>English event picker</button>
        <SelectNewEvent key={language} open={open} onOpenChange={setOpen} hideTrigger showFlowButton={false} onEventCreated={setEvent} />
        <main id="event-fields">{event && <PanelEvents event={event} onValueChange={(_id, args) => setEvent(previous => ({ ...previous, args }))} />}</main>
      </I18nProvider></App></ConfigProvider>;
    }
    createRoot(document.getElementById('root')).render(<Fixture />);
  ` },
  bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic',
  alias: { '@': frontend }, define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.css': 'empty', '.png': 'dataurl', '.jpg': 'dataurl' },
  plugins: [{ name: 'event-fixture', setup(builder) {
    builder.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
    builder.onResolve({ filter: /^\.\/FlowEditorManager$/ }, () => ({ path: 'flow', namespace: 'fixture' }));
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({
      contents: args.path === 'context' ? 'export default () => window.context;' : 'export default () => null;',
    }));
    builder.onLoad({ filter: /glyphPreviewRenderer\.ts$/ }, () => ({ contents: 'export const renderGlyphPreview = async () => () => {};' }));
  } }],
});

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<div id="root"></div>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });

  await page.getByRole('textbox').fill('Pausar execução');
  await page.getByRole('menuitem', { name: 'Pausar execução', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.selectedEvent?.command)).toBe('EVENT_PAUSE_EXECUTION');
  assert.equal(await page.evaluate(() => window.selectedEvent.version), 1);
  assert.deepEqual(await page.evaluate(() => window.selectedEvent.args), { actors: true, triggers: true, world: false });
  await expect(page.getByRole('checkbox', { name: 'Scripts de atores' })).toBeChecked();
  await page.getByRole('checkbox', { name: 'Scripts de triggers' }).uncheck();
  await page.getByRole('checkbox', { name: 'Atualização do mundo' }).check();
  await expect.poll(() => page.evaluate(() => window.selectedEvent.args)).toEqual({ actors: true, triggers: false, world: true });

  await page.getByRole('button', { name: 'English event picker' }).click();
  await page.getByRole('menu').getByText('Scene', { exact: true }).click();
  await page.getByRole('menuitem', { name: 'Resume Execution', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.selectedEvent?.command)).toBe('EVENT_RESUME_EXECUTION');
  await expect(page.locator('#event-fields')).toContainText('Suspended scripts continue where they stopped.');
  assert.deepEqual(errors, []);
  console.log('Execution pause editor passed: localized search, Scene menu, selectable groups and resume form.');
} finally {
  await browser.close();
}
