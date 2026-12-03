import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';

const frontend = path.resolve('src/renderer/frontend/src');
const speedVariableId = '3133a21d-f8a2-45b3-8db8-bc0fb9192a06';
const bundle = await build({
  stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import { I18nProvider } from './i18n/I18n';
import ActorAnimationEvent from './components/events/ActorAnimationEvent';
import SelectNewEvent from './components/events/SelectNewEvent';

function Fixture() {
  const [event, setEvent] = useState(null);
  const [userSettings, setUserSettings] = useState({ favoriteEvents: [] });
  const variable = { id: '${speedVariableId}', name: 'Animation Rate', type: 'number' };
  window.savedEvent = event;
  window.eventContext = {
    scenes: [], settingUtils: {}, scripts: { scripts: [] }, variables: { variables: [variable] },
    userSettings, setUserSettings, settings: {}, spriteResources: [],
  };
  return <ConfigProvider theme={{ token: { motion: false } }}>
    <I18nProvider language="en_US">
      <SelectNewEvent showFlowButton={false} onEventCreated={setEvent}
        isEventAllowed={command => command === 'EVENT_ACTOR_SET_ANIMATION'} />
      {event && <ActorAnimationEvent event={event} onValueChange={(_, args) => setEvent({ ...event, args })} />}
    </I18nProvider>
  </ConfigProvider>;
}

createRoot(document.getElementById('root')).render(<Fixture />);
` },
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  jsx: 'automatic',
  alias: { '@': frontend },
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.css': 'empty', '.png': 'dataurl' },
  plugins: [{ name: 'isolated-event-editor', setup(bundler) {
    bundler.onResolve({ filter: /AppContexts$/ }, () => ({ path: 'context', namespace: 'fixture' }));
    bundler.onResolve({ filter: /^\.\/FlowEditorManager$/ }, () => ({ path: 'flow', namespace: 'fixture' }));
    bundler.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
      contents: path === 'context' ? 'export default () => window.eventContext;' : 'export default () => null;',
      loader: 'js',
    }));
  } }],
});

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<div id="root"></div>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });

  const addEvent = page.getByRole('button', { name: /Add Event/ });
  const picker = page.getByRole('dialog', { name: 'Add Event', exact: true });
  const shortcutIn = scope => scope.getByRole('menuitem', { name: 'Set Animation Speed', exact: true });
  await addEvent.click();
  await picker.getByText('Actor', { exact: true }).click();
  const shortcut = shortcutIn(page.getByRole('dialog', { name: 'Actor events', exact: true }));
  await shortcut.getByRole('button', { name: 'Add Set Animation Speed to favorites' }).click();
  await expect(shortcut).toBeEnabled();
  await shortcut.click();

  const expectedArgs = { actorId: '__PLAYER__', action: 'speed', speed: 6 };
  const savedEvent = () => page.evaluate(() => window.savedEvent);
  const created = await savedEvent();
  assert.equal(created.command, 'EVENT_ACTOR_SET_ANIMATION');
  assert.equal(created.version, 1);
  assert.deepEqual({ actorId: created.args.actorId, action: created.args.action, speed: created.args.speed }, expectedArgs);

  await page.getByRole('combobox', { name: 'Animation speed', exact: true }).press('ArrowDown');
  await page.locator('.ant-select-dropdown:visible').getByText('Speed 7', { exact: true }).click();
  assert.equal((await savedEvent()).args.speed, 7);

  const prefix = page.getByRole('button', { name: 'Choose value type', exact: true });
  await expect(prefix).toHaveText('#');
  await prefix.click();
  await page.getByRole('menuitem', { name: 'Variable', exact: true }).click();
  await page.getByRole('combobox', { name: 'Variable', exact: true }).press('ArrowDown');
  await page.locator('.ant-select-dropdown:visible').getByText('Animation Rate', { exact: false }).click();
  assert.deepEqual((await savedEvent()).args.speed, { kind: 'variable', variableId: speedVariableId });
  await expect(prefix).toHaveText('$');

  await addEvent.click();
  await shortcutIn(picker).click();
  assert.notEqual((await savedEvent()).id, created.id);
  await addEvent.click();
  await picker.getByRole('textbox', { name: /Search events/i }).fill('Set Animation Speed');
  await shortcutIn(picker).click();
  assert.equal((await savedEvent()).command, 'EVENT_ACTOR_SET_ANIMATION');
  assert.equal((await savedEvent()).args.action, 'speed');
  assert.deepEqual(errors, []);
  console.log('Animation speed shortcut, favorites, search, numeric presets and variable binding passed.');
} finally {
  await browser.close();
}
