import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const [, , artifactsDirectory, expectedVersion, expectedCommit] = process.argv;
if (![artifactsDirectory, expectedVersion, expectedCommit].every(Boolean)) {
  throw new Error('Usage: node scripts/verify-build-artifacts.mjs <artifacts-directory> <version> <commit>');
}

const expectedTargets = new Set(['windows/x64', 'windows/x86', 'linux/x64', 'macos/x64']);
const artifactRoot = path.resolve(artifactsDirectory);
const artifactDirectories = (await readdir(artifactRoot, { withFileTypes: true }))
  .filter(entry => entry.isDirectory())
  .map(entry => path.join(artifactRoot, entry.name));
const foundTargets = new Set();

async function sha256(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

for (const artifactDirectory of artifactDirectories) {
  const manifestPath = path.join(artifactDirectory, 'build-manifest.json');
  const checksumsPath = path.join(artifactDirectory, 'checksums-sha256.txt');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  assert.equal(manifest.version, expectedVersion, `${manifestPath}: wrong version`);
  assert.equal(manifest.commit, expectedCommit, `${manifestPath}: wrong commit`);
  assert.ok(Array.isArray(manifest.files) && manifest.files.length > 0, `${manifestPath}: no packages recorded`);

  const target = `${manifest.platform}/${manifest.architecture}`;
  assert.ok(expectedTargets.has(target), `${manifestPath}: unexpected target ${target}`);
  assert.ok(!foundTargets.has(target), `${manifestPath}: duplicate target ${target}`);
  foundTargets.add(target);

  const checksumLines = [];
  for (const item of manifest.files) {
    const filePath = path.resolve(artifactDirectory, item.file);
    assert.ok(filePath.startsWith(`${artifactDirectory}${path.sep}`), `${item.file}: path escapes artifact`);
    assert.equal((await stat(filePath)).size, item.sizeBytes, `${item.file}: size mismatch`);
    const digest = await sha256(filePath);
    assert.equal(digest, item.sha256, `${item.file}: SHA-256 mismatch`);
    checksumLines.push(`${digest}  ${item.file}`);
  }
  assert.equal(await readFile(checksumsPath, 'utf8'), `${checksumLines.join('\n')}\n`, `${checksumsPath}: checksum list mismatch`);
}

assert.deepEqual([...foundTargets].sort(), [...expectedTargets].sort(), 'build matrix is incomplete');
console.log(`Verified ${foundTargets.size} platform manifests for version ${expectedVersion} at ${expectedCommit}`);
