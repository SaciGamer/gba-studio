import fs from 'node:fs';
import path from 'node:path';

const [, , artifactsDirectory, outputDirectory] = process.argv;
if (![artifactsDirectory, outputDirectory].every(Boolean)) {
  throw new Error('Usage: node scripts/collect-release-assets.mjs <artifacts-directory> <output-directory>');
}

const root = path.resolve(artifactsDirectory);
const output = path.resolve(outputDirectory);
if (output === root || output.startsWith(`${root}${path.sep}`) || root.startsWith(`${output}${path.sep}`)) {
  throw new Error('Artifact input and release output directories must be separate');
}
if (fs.existsSync(output) && fs.readdirSync(output).length > 0) {
  throw new Error(`Release output directory must be empty: ${output}`);
}
fs.mkdirSync(output, { recursive: true });

const artifacts = fs.readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory());
const releaseExtensions = {
  windows: new Set(['.exe', '.zip']),
  linux: new Set(['.deb', '.appimage', '.snap']),
  macos: new Set(['.dmg', '.zip']),
};
const usedPackageNames = new Set();
let packageCount = 0;
for (const artifact of artifacts) {
  const source = path.join(root, artifact.name);
  const manifestPath = path.join(source, 'build-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const extensions = releaseExtensions[manifest.platform];
  if (!extensions) throw new Error(`Unsupported release platform: ${manifest.platform}`);
  const prefix = `${manifest.platform}-${manifest.architecture}`;
  const releaseFiles = [];

  for (const item of manifest.files) {
    const extension = path.extname(item.file);
    if (!extensions.has(extension.toLowerCase())) continue;
    const sourceFile = path.resolve(source, item.file);
    if (!sourceFile.startsWith(`${source}${path.sep}`)) throw new Error(`Package path escapes artifact: ${item.file}`);
    const kind = path.basename(item.file).toLowerCase().endsWith('-standalone.exe') ? 'standalone' : 'installer';
    const name = `gba-studio-${manifest.platform}-${manifest.architecture}-${kind}${extension}`;
    if (usedPackageNames.has(name)) throw new Error(`Duplicate release package filename: ${name}`);
    usedPackageNames.add(name);
    fs.copyFileSync(sourceFile, path.join(output, name));
    releaseFiles.push({ ...item, file: name });
    packageCount += 1;
  }

  if (!releaseFiles.length) throw new Error(`No release packages found for ${prefix}`);
  fs.writeFileSync(path.join(output, `${prefix}-build-manifest.json`), `${JSON.stringify({ ...manifest, files: releaseFiles }, null, 2)}\n`);
  fs.writeFileSync(path.join(output, `${prefix}-checksums-sha256.txt`), `${releaseFiles.map(item => `${item.sha256}  ${item.file}`).join('\n')}\n`);
}

if (packageCount === 0) throw new Error('No platform packages were collected');
console.log(`Collected ${packageCount} packages for release`);
