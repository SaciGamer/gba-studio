import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync('src/renderer/frontend/src/components/SpriteEditor.tsx', 'utf8');
const start = source.indexOf('const animationsByType');
const end = source.indexOf('const SpriteEditor:', start);
assert.ok(start >= 0 && end > start);
const normalizeCursor = fs.readFileSync('src/shared/cursorAnimation.ts', 'utf8');
const compiled = ts.transpileModule(`import { randomUUID as uuidv4 } from 'node:crypto';\n${normalizeCursor}\n${source.slice(start, end)}\nexport { animationsForType };`, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { animationsForType } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
for (const [preset, families] of [['eight-directions', ['idle']], ['eight-directions-movement', ['idle', 'moving']]]) {
  for (const flip of [true, false]) {
    const animations = animationsForType(preset, [], flip, 24, 32);
    const directions = ['right', 'up', 'down', 'up-right', 'down-right', ...(!flip ? ['left', 'up-left', 'down-left'] : [])];
    assert.deepEqual(new Set(animations.map(a => a.key)), new Set(families.flatMap(f => directions.map(d => `${f}-${d}`))));
    const ids = animations.flatMap(a => [a.id, ...a.canvasFrames.map(f => f.id)]);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.every(id => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)));
    assert.ok(animations.every(a => a.canvasFrames[0].width === 24 && a.canvasFrames[0].height === 32));
  }
}
const existing = animationsForType('four-directions-movement');
existing[0].frames = [3, 5];
const extended = animationsForType('eight-directions-movement', existing);
assert.equal(extended[0].id, existing[0].id);
assert.deepEqual(extended[0].frames, [3, 5]);
assert.equal(extended[0].canvasFrames, existing[0].canvasFrames);
const legacyCursor = [{ ...existing[0], key: 'idle', type: 'idle' }];
const cursor = animationsForType('cursor', legacyCursor);
assert.deepEqual(cursor.map(clip => clip.key), ['static', 'hover']);
assert.equal(cursor[0].id, legacyCursor[0].id);
assert.deepEqual(cursor[0].frames, legacyCursor[0].frames);
assert.equal(animationsForType('fixed-direction', cursor)[0].id, cursor[0].id);
const original = animationsForType('four-directions-movement', extended);
assert.deepEqual(original.map(a => a.key), existing.map(a => a.key));
for (const locale of ['en', 'pt', 'es', 'fr', 'ar']) {
  const catalog = JSON.parse(fs.readFileSync(`src/renderer/frontend/src/i18n/editor.${locale}.json`, 'utf8'));
  for (const key of ['sprites.interface.eightDirections', 'sprites.interface.eightDirectionsMovement', 'sprites.animation.static', 'sprites.animation.hover', ...animationsForType('eight-directions-movement', [], false).map(a => `sprites.animation.${a.key}`)]) assert.ok(catalog[key], `${locale}: ${key}`);
}
console.log('Eight-direction presets: idle/movement, mirrored/explicit left, UUIDs, editable frames, existing animation preservation and five locales passed.');
