import assert from 'node:assert/strict';
import { build } from 'esbuild';

globalThis.languageTest = { language: 'en_US', commands: [], updates: [] };
const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
export {default as menuTemplate} from './src/main/menuTemplate';
export * from './src/main/projectDialogOptions';
export * from './src/main/mainMenuCatalogs';
export * from './src/shared/i18n/languages';
export * from './src/shared/i18n/dialogs';
export * from './src/renderer/frontend/src/i18n/launcher';
export * from './src/renderer/frontend/src/i18n/preferences';
export * from './src/renderer/frontend/src/i18n/editorUi';
export * from './src/renderer/frontend/src/i18n/onboarding';
` }, bundle: true, write: false, platform: 'node', format: 'esm', plugins: [{ name: 'native-boundaries', setup(builder) {
  builder.onResolve({ filter: /^electron$|^\.\/handlers\/preferenceHandlers$|^\.\/main$|^\.\/services\/(saveSettingsService|updateService)$/ }, args => ({ path: args.path, namespace: 'fixture' }));
  builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ loader: 'js', contents: ({
    electron: `export const app={getLocale:()=>languageTest.language,quit:()=>{}};export const ipcMain={emit:(...args)=>languageTest.commands.push(args)};export const shell={openExternal:()=>{}};export const Menu={buildFromTemplate:x=>x,setApplicationMenu:()=>{}};`,
    './handlers/preferenceHandlers': `export const getPreferences=()=>({language:languageTest.language,theme:'dark'});export const updatePreferences=(key,value)=>{languageTest[key]=value;languageTest.updates.push([key,value])};`,
    './main': `const main={webContents:{send:(...args)=>languageTest.commands.push(args)}};export const windows={main};export const packageJson={version:'0.5.1'};export const changeTheme=()=>{};export const createAboutWindow=()=>{};export const createLauncherWindow=()=>{};`,
    './services/saveSettingsService': `export const refreshWindowTitle=()=>{};export const requestSaveChanges=()=>{};`,
    './services/updateService': `export const checkForUpdates=()=>{};`,
  })[args.path] }));
} }] });
const { menuTemplate, saveChangesDialogOptions, mainMenuCatalogs, APP_LANGUAGES, getLanguageDirection, dialogCatalogs, launcherCatalogs, preferenceCatalogs, editorUiCatalogs, onboardingCatalogs } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const params = value => [...value.matchAll(/\{[^{}]+\}/g)].map(match => match[0]).sort();
for (const catalogs of [mainMenuCatalogs, dialogCatalogs, launcherCatalogs, preferenceCatalogs, editorUiCatalogs, onboardingCatalogs]) {
  for (const language of Object.keys(APP_LANGUAGES)) {
    assert.deepEqual(Object.keys(catalogs[language]).sort(), Object.keys(catalogs.en_US).sort());
    for (const [key, value] of Object.entries(catalogs[language])) {
      assert.ok(value.trim(), `${language}: ${key}`);
      assert.deepEqual(params(value), params(catalogs.en_US[key]), `${language}: ${key}`);
      assert.doesNotMatch(value, /\?\?|\uFFFD/, `${language}: ${key}`);
    }
  }
}
for (const language of Object.keys(APP_LANGUAGES)) {
  languageTest.language = language; languageTest.commands = [];
  const menu = menuTemplate();
  const game = menu.find(item => item.label === mainMenuCatalogs[language]['game.title']);
  assert.ok(game, `${language}: localized Game menu`);
  assert.equal(game.submenu[0].label, mainMenuCatalogs[language]['game.playPreview']);
  assert.equal(game.submenu[1].label, mainMenuCatalogs[language]['game.build']);
  assert.equal(game.submenu[2].label, mainMenuCatalogs[language]['game.exportAs']);
  game.submenu[0].click(); game.submenu[1].click();
  game.submenu[2].submenu[0].click(); game.submenu[2].submenu[1].click();
  assert.deepEqual(languageTest.commands.map(command => command[0]), ['game-play-preview', 'game-build', 'game-export-butano', 'game-export-executable']);
  const choices = menu.flatMap(item => item.submenu ?? []).find(item => item.submenu?.some(option => option.label === APP_LANGUAGES.ar_SA.label));
  assert.deepEqual(choices.submenu.filter(item => item.type === 'checkbox').slice(1).map(item => item.label), Object.values(APP_LANGUAGES).map(item => item.label));
  const selected = choices.submenu.find(item => item.label === APP_LANGUAGES[language].label);
  assert.equal(selected.checked, true);
  const options = saveChangesDialogOptions(language, 'Project Ω');
  assert.ok(options.message.includes('Project Ω'));
  assert.doesNotMatch(options.message, /\{name\}|"title"/);
  assert.deepEqual(options.buttons, ['dialogs.save', 'dialogs.dontSave', 'dialogs.cancel'].map(key => dialogCatalogs[language][key]));
  assert.equal(options.defaultId, 0); assert.equal(options.cancelId, 2);
  assert.equal(getLanguageDirection(language), APP_LANGUAGES[language].rtl ? 'rtl' : 'ltr');
}
// The flag is authoritative; a new RTL language needs no Arabic-specific check.
APP_LANGUAGES.fr_FR.rtl = true;
assert.equal(getLanguageDirection('fr_FR'), 'rtl');
APP_LANGUAGES.fr_FR.rtl = false;
assert.match(APP_LANGUAGES.ar_SA.label, /العربية.*السعودية/);
console.log('All five languages: Launcher/preferences/dialog/editor catalog coverage, Game menu labels and commands, language metadata, save/discard/cancel semantics, and RTL flag passed.');
