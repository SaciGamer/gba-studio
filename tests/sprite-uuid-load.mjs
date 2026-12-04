import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { validate as isUuid } from 'uuid';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-sprite-uuid-load-'));
globalThis.spriteLoadFixture = temporary;
try {
  const bundle = await build({ entryPoints: ['src/main/services/loadSettingsService.ts'], bundle: true, write: false,
    platform: 'node', format: 'esm', plugins: [{ name: 'load-boundaries', setup(builder) {
      builder.onResolve({ filter: /^(?:@\/main|\.\.\/controllers\/SettingsController)$/ }, args => ({ path: args.path, namespace: 'fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: args.path === '@/main'
        ? 'export const directoryPathProject=globalThis.spriteLoadFixture;export const originalProjectDirectory=null;'
        : 'export const SettingsController={getInstance:()=>({getSettingsData:()=>[]})};', loader: 'js' }));
    } }] });
  const { loadSettings } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
  fs.mkdirSync(path.join(temporary, 'assets', 'sprites'), { recursive: true });
  fs.mkdirSync(path.join(temporary, 'project'));
  fs.writeFileSync(path.join(temporary, 'assets', 'sprites', 'Legacy.bmp'), 'catalog-only fixture');
  fs.writeFileSync(path.join(temporary, 'assets', 'sprites', 'New Image.bmp'), 'catalog-only fixture');
  // Intentionally invalid legacy identity to verify the real project loading boundary.
  const oldSprite = { _resourceType: 'sprite', id: 'Legacy', name: 'Legacy', filename: 'Legacy.bmp', playerAnimationStates: [], playerAnimations: [] };
  const saved = JSON.stringify(oldSprite);
  fs.writeFileSync(path.join(temporary, 'project', 'sprite.gbasres'), saved);
  fs.writeFileSync(path.join(temporary, 'project', 'settings.gbasres'), JSON.stringify({ _resourceType: 'settings', playerSpriteId: 'Legacy' }));
  const uiSprite = { ...oldSprite, id: '513721ca-724e-4ee8-a779-9ad95aa15478', sourceFolder: 'ui', filename: 'New Image.bmp', name: 'New Image' };
  fs.mkdirSync(path.join(temporary, 'assets', 'ui'));
  fs.writeFileSync(path.join(temporary, 'assets', 'ui', uiSprite.filename), 'UI catalog fixture');
  fs.writeFileSync(path.join(temporary, 'project', 'ui-sprite.gbasres'), JSON.stringify(uiSprite));
  const loaded = (await loadSettings(path.join(temporary, 'game.gbaproj'))).map(JSON.parse);
  const sprites = loaded.filter(resource => resource._resourceType === 'sprite');
  assert.equal(sprites.length, 3);
  assert.ok(sprites.every(sprite => isUuid(sprite.id)));
  assert.equal(new Set(sprites.map(sprite => sprite.id)).size, 3);
  assert.equal(loaded.find(resource => resource._resourceType === 'settings').playerSpriteId, sprites.find(sprite => sprite.filename === 'Legacy.bmp').id);
  const sharedName = sprites.filter(sprite => sprite.filename === 'New Image.bmp');
  assert.equal(sharedName.length, 2);
  assert.equal(sharedName.find(sprite => sprite.sourceFolder === 'ui').id, uiSprite.id);
  assert.equal(sharedName.find(sprite => !sprite.sourceFolder).name, 'New Image');
  assert.ok(sprites.filter(sprite => !sprite.sourceFolder).every(sprite => sprite._saved === false));
  assert.equal(fs.readFileSync(path.join(temporary, 'project', 'sprite.gbasres'), 'utf8'), saved, 'Loading does not overwrite the source project');
  console.log('Sprite loading passed: UUID catalog discovery, legacy migration, player reference and save flags without source writes.');
} finally {
  delete globalThis.spriteLoadFixture;
  fs.rmSync(temporary, { recursive: true, force: true });
}
