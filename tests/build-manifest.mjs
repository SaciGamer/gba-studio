import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gba-build-manifest-'));
const version = '0.6.0-test';
const commit = '1234567890abcdef1234567890abcdef12345678';
const targets = [
  { platform: 'windows', architecture: 'x64', packages: ['app-installer.exe', 'app-standalone.exe', 'app.zip'] },
  { platform: 'windows', architecture: 'x86', packages: ['app-installer.exe', 'app-standalone.exe', 'app.zip'] },
  { platform: 'linux', architecture: 'x64', packages: ['app.AppImage', 'app.deb', 'app.snap'] },
  { platform: 'macos', architecture: 'x64', packages: ['app.dmg', 'app.zip'] },
];

function run(script, ...args) {
  const result = spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, encoding: 'utf8' });
  return result;
}

try {
  const artifactsRoot = path.join(temporary, 'artifacts');
  fs.mkdirSync(artifactsRoot, { recursive: true });
  for (const target of targets) {
    const artifactDirectory = path.join(artifactsRoot, `gba-studio-${target.platform}-${target.architecture}`);
    fs.mkdirSync(artifactDirectory, { recursive: true });
    for (const packageName of target.packages) {
      fs.writeFileSync(path.join(artifactDirectory, packageName), `${target.platform} package ${packageName}`);
    }
    const generated = run('scripts/write-build-manifest.mjs', target.platform, target.architecture, version, commit, artifactDirectory);
    assert.equal(generated.status, 0, generated.stderr || generated.stdout);
  }

  const verified = run('scripts/verify-build-artifacts.mjs', artifactsRoot, version, commit);
  assert.equal(verified.status, 0, verified.stderr || verified.stdout);

  const releaseAssets = path.join(temporary, 'release-assets');
  const collected = run('scripts/collect-release-assets.mjs', artifactsRoot, releaseAssets);
  assert.equal(collected.status, 0, collected.stderr || collected.stdout);
  const metadataFiles = targets.flatMap(({ platform, architecture }) => [
    `${platform}-${architecture}-build-manifest.json`,
    `${platform}-${architecture}-checksums-sha256.txt`,
  ]);
  const collectedFiles = fs.readdirSync(releaseAssets);
  assert.deepEqual(collectedFiles.filter(file => !metadataFiles.includes(file)).sort(), [
    'gba-studio-linux-x64-installer.AppImage',
    'gba-studio-linux-x64-installer.deb',
    'gba-studio-linux-x64-installer.snap',
    'gba-studio-macos-x64-installer.dmg',
    'gba-studio-macos-x64-installer.zip',
    'gba-studio-windows-x64-installer.exe',
    'gba-studio-windows-x64-installer.zip',
    'gba-studio-windows-x64-standalone.exe',
    'gba-studio-windows-x86-installer.exe',
    'gba-studio-windows-x86-installer.zip',
    'gba-studio-windows-x86-standalone.exe',
  ]);
  for (const { platform, architecture } of targets) {
    const prefix = `${platform}-${architecture}`;
    const manifest = JSON.parse(fs.readFileSync(path.join(releaseAssets, `${prefix}-build-manifest.json`), 'utf8'));
    assert.equal(manifest.version, version);
    assert.equal(manifest.commit, commit);
    const expected = collectedFiles.filter(file => file.startsWith(`gba-studio-${prefix}-`)).sort();
    assert.deepEqual(manifest.files.map(item => item.file).sort(), expected);
    const checksums = manifest.files.map(item => {
      const bytes = fs.readFileSync(path.join(releaseAssets, item.file));
      assert.equal(item.sizeBytes, bytes.length);
      assert.equal(item.sha256, createHash('sha256').update(bytes).digest('hex'));
      return `${item.sha256}  ${item.file}`;
    });
    assert.equal(fs.readFileSync(path.join(releaseAssets, `${prefix}-checksums-sha256.txt`), 'utf8'), `${checksums.join('\n')}\n`);
  }

  fs.appendFileSync(path.join(artifactsRoot, 'gba-studio-linux-x64', 'app.AppImage'), 'tampered');
  const tampered = run('scripts/verify-build-artifacts.mjs', artifactsRoot, version, commit);
  assert.notEqual(tampered.status, 0, 'tampered package must fail checksum verification');
  console.log('Build manifests verify platform, version, commit, file size and SHA-256 integrity.');
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
