import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
const frontend = path.resolve('src/renderer/frontend/src');
const source = ts.createSourceFile('App.tsx', fs.readFileSync(path.join(frontend, 'App.tsx'), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let enabledExpression;
function visit(node) {
  if (ts.isJsxOpeningElement(node) && node.tagName.getText(source) === 'AppProvider')
    enabledExpression = node.attributes.properties.find(property => property.name?.getText(source) === 'enabled')?.initializer?.expression?.getText(source);
  ts.forEachChild(node, visit);
}
visit(source);assert.ok(enabledExpression);
const names = ['BuildStateProvider','HistoryProvider','BackgroundProvider','ElementProvider','PalettesProvider','PrefabsProvider','ProjectProvider','SceneProvider','ScriptsProvider','SettingsProvider','SettingsUtilsProvider','SpriteProvider','UserSettingsProvider','VariablesProvider'];
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `import React from'react';import{createRoot}from'react-dom/client';import AppProvider from'./providers/AppProviders';const root=createRoot(document.getElementById('root'));window.mounts=[];window.renderRoute=()=>root.render(<AppProvider enabled={${enabledExpression}}><div>Window content</div></AppProvider>);window.renderRoute();` }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'project-services', setup(builder) {
  builder.onResolve({ filter: /^\.\/(BuildStateProvider|HistoryProvider|Providers)$/ }, args => ({ path: args.path, namespace: 'fixture' }));
  builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ loader: 'jsx', resolveDir: frontend, contents: `import React from'react';${names.map(name => `export function ${name}({children}){window.mounts.push('${name}');return <>{children}</>}`).join('\n')}` }));
} }] });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();await page.goto('about:blank#/emulator');
  await page.setContent('<div id="root"></div>');await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await expect(page.getByText('Window content')).toBeVisible();assert.deepEqual(await page.evaluate(() => window.mounts), []);
  for (const route of ['#emulator?rom=test', '#/runtime-monitor']) {
    await page.evaluate(route => { location.hash = route;window.renderRoute(); }, route);
    assert.deepEqual(await page.evaluate(() => window.mounts), [], 'Auxiliary windows must not mount project providers');
  }
  await page.evaluate(() => { location.hash = '#/engine';window.renderRoute(); });
  await expect.poll(() => page.evaluate(() => window.mounts.length)).toBeGreaterThan(0);
  console.log('Emulator and monitor skip project providers; the editor retains its project services.');
} finally { await browser.close(); }
