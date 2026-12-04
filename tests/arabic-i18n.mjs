import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { build } from 'esbuild';

const frontend = path.resolve('src/renderer/frontend/src/i18n/I18n.tsx');
const main = path.resolve('src/main/mainI18n.ts');
const bundle = await build({
  stdin: { resolveDir: process.cwd(), contents: `export * from './src/renderer/frontend/src/i18n/I18n'; export * from './src/renderer/frontend/src/i18n/eventPicker'; export * from './src/renderer/frontend/src/i18n/menu'; export * from './src/main/mainI18n';` },
  bundle: true, write: false, platform: 'node', format: 'cjs', external: ['react', 'react/jsx-runtime'],
  plugins: [{ name: 'inspect-catalogs', setup(builder) {
    builder.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'fixture' }));
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `export const app={getLocale:()=>globalThis.systemLocale};`, loader: 'js' }));
    builder.onLoad({ filter: /I18n\.(tsx|ts)$/ }, args => ({
      contents: fs.readFileSync(args.path, 'utf8') + (args.path === frontend ? '\nexport { catalogs };' : args.path === main ? '\nexport { messages };' : ''),
      loader: args.path.endsWith('tsx') ? 'tsx' : 'ts',
    }));
  } }],
});
const module = { exports: {} };
const sandbox = { module, exports: module.exports, require: createRequire(import.meta.url), navigator: { language: 'en-US' }, systemLocale: 'en-US' };
vm.runInNewContext(bundle.outputFiles[0].text, sandbox);
const { catalogs, eventPickerCatalogs, menuCatalogs, messages, resolveLanguage, resolveMainLanguage, createMainTranslator } = module.exports;
const parameters = value => [...value.matchAll(/\{[^{}]+\}/g)].map(match => match[0]).sort();
let checked = 0;
const emulatorEnglish = JSON.parse(fs.readFileSync('src/renderer/frontend/public/emulatorjs/data/localization/en.json', 'utf8'));
const emulatorArabic = JSON.parse(fs.readFileSync('src/renderer/frontend/public/emulatorjs/data/localization/ar.json', 'utf8'));
assert.deepEqual(Object.keys(emulatorArabic).sort(), Object.keys(emulatorEnglish).sort(), 'embedded emulator: Arabic must cover English');
for (const [key, original] of Object.entries(emulatorEnglish)) {
  const translated = emulatorArabic[key];
  assert.ok(translated?.trim(), `embedded emulator: empty Arabic translation ${key}`);
  assert.deepEqual(parameters(translated), parameters(original), `embedded emulator: interpolation changed in ${key}`);
}
for (const [name, english, arabic] of [
  ['frontend', catalogs.en_US, catalogs.ar_SA],
  ['event picker', eventPickerCatalogs.en_US, eventPickerCatalogs.ar_SA],
  ['menus', menuCatalogs.en_US, menuCatalogs.ar_SA],
  ['native menus', messages.en_US, messages.ar_SA],
]) {
  assert.deepEqual(Object.keys(arabic).sort(), Object.keys(english).sort(), `${name}: Arabic must cover every English key`);
  for (const [key, original] of Object.entries(english)) {
    const translated = arabic[key];
    assert.ok(typeof translated === 'string' && translated.trim(), `${name}: empty translation ${key}`);
    assert.deepEqual(parameters(translated), parameters(original), `${name}: interpolation changed in ${key}`);
    assert.doesNotMatch(translated, /\?\?|\uFFFD|ZXQ\d+QXZ|\[\[\[\d+\]\]\]/, `${name}: damaged translation ${key}`);
    assert.notEqual(translated, key, `${name}: raw key ${key}`);
    const technicalOnly = new Set(['RMS', 'BPM', 'FPS', 'vib.', 'arp.', 'PSG 1–2', 'PSG 3', 'PSG 4', 'X', 'atan2', 'BG {used}/{limit} KiB', '{percent}%', 'Bootstrap']);
    if (!technicalOnly.has(translated)) assert.match(translated, /[\u0600-\u06ff]/, `${name}: untranslated English in ${key}`);
    for (const token of original.match(/\b(?:GBA|RGB555|UTF-8|PCM|ADSR|MIDI|WAV|MOD|S3M|IT|XM|PWM|PSG|EWRAM|IWRAM|VRAM|Butano|Maxmod|EmulatorJS)\b/g) ?? []) {
      assert.ok(translated.includes(token), `${name}: technical name ${token} changed in ${key}`);
    }
    checked++;
  }
}
// These labels must retain their meaning in the editor, rather than using
// the unrelated meanings of English words such as Right, Min and IT.
assert.equal(catalogs.ar_SA['values.direction.right'], 'يمين');
assert.equal(catalogs.ar_SA['values.operation.min'], 'القيمة الصغرى');
assert.equal(catalogs.ar_SA['values.property.yTiles'], 'Y بالبلاطات');
assert.equal(catalogs.ar_SA['music.sample.rms'], 'RMS');
for (const locale of ['ar_SA', 'ar-SA', 'ar-EG', 'ar', 'AR']) {
  assert.equal(resolveLanguage(locale), 'ar_SA');
  assert.equal(resolveMainLanguage(locale), 'ar_SA');
}
sandbox.navigator.language = 'ar-EG'; sandbox.systemLocale = 'ar-EG';
assert.equal(resolveLanguage('systemDefault'), 'ar_SA');
assert.equal(resolveMainLanguage('systemDefault'), 'ar_SA');
assert.equal(resolveLanguage('en_US'), 'en_US');
assert.equal(resolveLanguage('fr_FR'), 'fr_FR');
assert.equal(createMainTranslator('ar_SA')('save'), 'حفظ');
assert.equal(createMainTranslator('ar_SA')('missing.key'), 'missing.key');
assert.match(createMainTranslator('ar_SA')('windowTitle.saving'), /[\u0600-\u06ff]/);
console.log(`Arabic coverage passed for ${checked} app/native entries, ${Object.keys(catalogs.en_US).length} frontend keys and ${Object.keys(emulatorEnglish).length} embedded-emulator keys; encoding, interpolation, technical identifiers, locale variants and language switching passed.`);
