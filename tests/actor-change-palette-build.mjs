import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ResourceBuilder } from '../dist/main/utils/builders/ResourceBuilder.js';
import { DEFAULT_PALETTES } from '../dist/shared/defaultPalettes.js';
import { catalog } from './helpers/event-catalog.mjs';

const command = 'EVENT_ACTOR_CHANGE_PALETTE';
const paletteId = DEFAULT_PALETTES[0].id;
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-actor-palette-'));
process.on('exit', () => fs.rmSync(temp, { recursive: true, force: true }));
fs.mkdirSync(path.join(temp, 'include'));
const builder = new ResourceBuilder(temp, path.resolve('tools/butano/template'));
const emit = args => builder.processResourceObject({
  _resourceType: 'scene', id: 'd099fc75-43fc-44b1-bb74-7c8cbb00a5ab',
  width: 240, height: 160, backgrounds: [],
  script: [{ id: 'ba4fd8fd-3fe2-4f58-b6da-a7a9caa9b82b', command, version: 1, args }],
}).headerContent.toString();

assert.equal(catalog.EVENT_CATALOG_BY_CODE[command].version, 1);
assert.deepEqual(catalog.EVENT_DEFAULTS[command], { actorId: '', paletteId: '' });
for (const actorId of ['__SELF__', '__PLAYER__', '90d8a46d-616f-4d76-8540-d43baa65ea04']) {
  const header = emit({ actorId, paletteId });
  assert.match(header, /ActorChangePaletteEventData/);
  assert.match(header, /"EVENT_ACTOR_CHANGE_PALETTE", &/);
  assert.ok(header.includes(`{ "${actorId}", "${paletteId}" }`));
}
for (const args of [{}, { actorId: '__PLAYER__' }, { paletteId }, { actorId: '__PLAYER__', paletteId: 3 }]) {
  assert.throws(() => emit(args));
}
console.log('Change Actor Palette schema and generated payload passed.');
