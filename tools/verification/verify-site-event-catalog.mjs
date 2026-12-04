import fs from 'node:fs';
import path from 'node:path';
import { catalog as runtimeCatalog } from '../../tests/helpers/event-catalog.mjs';

const appRoot = path.resolve(import.meta.dirname, '../..');
const siteRoot = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(appRoot, '..', 'gba-studio-site');
const docsPaths = [
  { locale: 'en', file: path.join(siteRoot, 'docs', 'reference', 'events.md') },
  { locale: 'pt', file: path.join(siteRoot, 'i18n', 'pt', 'docusaurus-plugin-content-docs', 'current', 'reference', 'events.md') },
  { locale: 'es', file: path.join(siteRoot, 'i18n', 'es', 'docusaurus-plugin-content-docs', 'current', 'reference', 'events.md') },
];
const catalog = runtimeCatalog.EVENT_CATALOG.map(entry => ({
  ...entry,
  payload: Object.entries(entry.payload).map(([name, field]) => ({
    name,
    type: field.type,
    required: field.required,
    min: field.min,
    max: field.max,
  })),
  defaults: runtimeCatalog.EVENT_DEFAULTS[entry.code] ?? {},
}));
const documentedByLocale = new Map();
for (const { locale, file } of docsPaths) {
  const markdown = fs.readFileSync(file, 'utf8');
  const documented = new Map();
  for (const line of markdown.split(/\r?\n/).filter(line => /^\| `EVENT_/.test(line))) {
    const cells = line.split('|').slice(1, -1).map(cell => cell.trim());
    if (cells.length !== 6) throw new Error(`Malformed ${locale} event table row: ${line}`);
    const fields = ['none', 'nenhum', 'ninguno'].includes(cells[4]) ? [] : cells[4].split(', ').map((value) => {
      const match = value.match(/^`([^`]+)`:([A-Za-z][A-Za-z0-9_-]*)(\*)?(?: \[([^…]+)…([^\]]+)\])?$/);
      if (!match) throw new Error(`Malformed ${locale} payload field contract: ${value}`);
      const range = value.match(/ \[([^…]+)…([^\]]+)\]$/);
      return { name: match[1], type: match[2], required: match[3] ? true : undefined, min: range ? range[1] : undefined, max: range ? range[2] : undefined };
    });
    const rangeValue = value => value === undefined || value === '−∞' || value === '-∞' || value === '∞' ? undefined : Number(value);
    const payload = fields.map(field => ({ ...field, min: rangeValue(field.min), max: rangeValue(field.max) }));
    documented.set(cells[0].replace(/`/g, ''), { version: Number(cells[1]), category: cells[2], execution: cells[3], payload, defaults: JSON.parse(cells[5].replace(/^`|`$/g, '')) });
  }
  documentedByLocale.set(locale, documented);
}
const errors = [];
for (const { locale } of docsPaths) {
  const documented = documentedByLocale.get(locale);
  for (const entry of catalog) {
    const actual = documented.get(entry.code);
    if (!actual) errors.push(`${locale}: missing ${entry.code}`);
    else {
      if (actual.version !== entry.version) errors.push(`${locale} ${entry.code}: version ${actual.version}, expected ${entry.version}`);
      if (actual.category !== entry.category) errors.push(`${locale} ${entry.code}: category ${actual.category}, expected ${entry.category}`);
      if (actual.execution !== entry.execution) errors.push(`${locale} ${entry.code}: execution ${actual.execution}, expected ${entry.execution}`);
      if (JSON.stringify(actual.payload) !== JSON.stringify(entry.payload)) errors.push(`${locale} ${entry.code}: payload fields differ from the catalog`);
      if (JSON.stringify(actual.defaults) !== JSON.stringify(entry.defaults)) errors.push(`${locale} ${entry.code}: defaults differ from the catalog`);
    }
  }
  for (const code of documented.keys()) if (!catalog.some(entry => entry.code === code)) errors.push(`${locale}: obsolete ${code}`);
}
if (errors.length) {
  console.error(`Event documentation differs from EVENT_CATALOG (${catalog.length} catalog entries):\n- ${errors.join('\n- ')}`);
  process.exitCode = 1;
} else {
  console.log(`Event documentation matches ${catalog.length} catalog codes, versions, categories, execution modes, payload fields and defaults across en, pt and es.`);
}
