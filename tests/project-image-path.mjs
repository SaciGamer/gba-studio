import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const source = fs.readFileSync('src/main/utils/projectImagePath.ts', 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { resolveProjectImagePath: resolve, localAssetUrl, decodeLocalAssetPath } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const unix = '/Users/João #1%/assets/sprites/Ícone 1.bmp';
assert.equal(localAssetUrl(unix), 'local://localhost/Users/Jo%C3%A3o%20%231%25/assets/sprites/%C3%8Dcone%201.bmp');
assert.equal(decodeLocalAssetPath(localAssetUrl(unix) + '?revision=1'), unix);
assert.equal(decodeLocalAssetPath('local:///tmp/%23test.bmp'), '/tmp/#test.bmp');
assert.equal(decodeLocalAssetPath('local://%2Ftmp%2F%23test.bmp'), '/tmp/#test.bmp');
const original = path.resolve('test-project');
const working = path.resolve('test-sandbox');
const roots = [original, working];
for (const root of roots) {
  const image = path.join(root, 'assets', 'backgrounds', 'image name.png');
  assert.equal(resolve(image, roots), image);
  assert.equal(resolve(`local://${encodeURIComponent(image)}`, roots), image);
  assert.equal(resolve(`local://${encodeURIComponent(image)}?sprite=uuid&revision=updated`, roots), image);
  const named = path.join(root, 'assets', 'sprites', 'Sprite #1.png');
  assert.equal(resolve(localAssetUrl(named), roots), named);
  assert.equal(resolve(`local://${encodeURIComponent(named)}?sprite=uuid`, roots), named, 'Encoded filename symbols must survive preview cache revisions');
  if (process.platform === 'win32') {
    assert.equal(resolve(image.toUpperCase(), roots), image.toUpperCase());
    assert.equal(resolve(`local://${image.replace(':', '').replaceAll('\\', '/')}`, roots), image);
  }
  for (const invalid of [path.join(root, 'assets-other', 'image.png'), path.join(root, 'assets', '..', 'secret.png'), path.join(root, 'assets')]) {
    assert.throws(() => resolve(invalid, roots), /outside project assets/);
  }
}
assert.throws(() => resolve(path.resolve('unrelated/assets/image.png'), roots), /outside project assets/);
assert.throws(() => resolve('image.png', []), /directory is unavailable/);
console.log('Project image path validation passed.');
