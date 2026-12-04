import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [, , platform, architecture, version, commit, outputDirectory] = process.argv;
if (![platform, architecture, version, commit, outputDirectory].every(Boolean)) {
  throw new Error('Usage: node scripts/write-build-manifest.mjs <platform> <architecture> <version> <commit> <output-directory>');
}

const packageExtensions = new Set(['.appimage', '.deb', '.dmg', '.exe', '.snap', '.zip']);
const requiredFormats = {
  windows: ['-installer.exe', '-standalone.exe', '.zip'],
  linux: ['.appimage', '.deb', '.snap'],
  macos: ['.dmg', '.zip'],
};
const root = path.resolve(outputDirectory);

async function sha256(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

const entries = await readdir(root, { withFileTypes: true });
const packages = entries
  .filter(entry => entry.isFile() && packageExtensions.has(path.extname(entry.name).toLowerCase()))
  .map(entry => path.join(root, entry.name))
  .sort((left, right) => left.localeCompare(right));
if (!packages.length) throw new Error(`No distributable packages found under ${root}`);
for (const requiredFormat of requiredFormats[platform] ?? []) {
  if (!packages.some(filePath => path.basename(filePath).toLowerCase().endsWith(requiredFormat))) {
    throw new Error(`Missing ${requiredFormat} package for ${platform}/${architecture}`);
  }
}
if (!requiredFormats[platform]) throw new Error(`Unsupported package platform: ${platform}`);

const files = await Promise.all(packages.map(async filePath => ({
  file: path.relative(root, filePath).split(path.sep).join('/'),
  sizeBytes: (await stat(filePath)).size,
  sha256: await sha256(filePath),
})));

const manifest = {
  version,
  commit,
  platform,
  architecture,
  files,
};
await mkdir(root, { recursive: true });
await writeFile(path.join(root, 'build-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
await writeFile(path.join(root, 'checksums-sha256.txt'), `${files.map(item => `${item.sha256}  ${item.file}`).join('\n')}\n`);
console.log(`Wrote manifest for ${platform}/${architecture}: ${files.length} package(s)`);
