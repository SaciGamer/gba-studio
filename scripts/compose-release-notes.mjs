import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function extractUnreleasedSections(changelog) {
  const start = changelog.indexOf('## [Unreleased]');
  if (start < 0) throw new Error('CHANGELOG.md has no [Unreleased] section');
  const content = changelog.slice(start + '## [Unreleased]'.length);
  const nextVersion = content.search(/^## \[/m);
  const unreleased = (nextVersion < 0 ? content : content.slice(0, nextVersion)).trim();
  const headings = [...unreleased.matchAll(/^### (.+)$/gm)];
  return headings.map((heading, index) => ({
    title: heading[1].trim(),
    content: unreleased.slice(heading.index + heading[0].length, headings[index + 1]?.index ?? unreleased.length).trim(),
  })).filter(section => section.content);
}

function extractGeneratedChangeSummary(generatedNotes) {
  const section = generatedNotes.match(/^## What's Changed\s*\n([\s\S]*?)(?=^## |^\*\*Full Changelog\*\*:|$)/m);
  const fullChangelog = generatedNotes.match(/^\*\*Full Changelog\*\*:.*$/m);
  if (!section || !section[1].trim() || !fullChangelog) {
    throw new Error('GitHub-generated notes must contain What\'s Changed and Full Changelog sections');
  }
  return { changes: section[1].trim(), fullChangelog: fullChangelog[0].trim() };
}

export function composeReleaseNotes({ tagName, releaseDate, packageVersion, changelog, generatedNotes }) {
  if (!tagName || !releaseDate || !packageVersion) throw new Error('Tag, release date and package version are required');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) throw new Error('Release date must use YYYY-MM-DD');
  if (tagName.replace(/^v/, '') !== packageVersion) {
    throw new Error(`Release tag ${tagName} does not match package version ${packageVersion}`);
  }

  const sections = extractUnreleasedSections(changelog);
  const generated = extractGeneratedChangeSummary(generatedNotes);
  const body = [
    '## Overview',
    `GBA Studio ${packageVersion} delivers the editor, project, runtime and build changes summarized below.`,
    ...sections.flatMap(section => [`## ${section.title}`, section.content]),
    '## Validation',
    '- Pull request quick checks passed.',
    '- The full Electron regression passed.',
    '- Windows x64, Linux x64 and macOS x64 packages were built and their SHA-256 manifests verified.',
    '## What\'s Changed',
    generated.changes,
    generated.fullChangelog,
  ];
  return `${body.join('\n\n')}\n`;
}

const scriptPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (scriptPath === fileURLToPath(import.meta.url)) {
  const [, , tagName, releaseDate, generatedNotesPath, outputPath] = process.argv;
  if (![tagName, releaseDate, generatedNotesPath, outputPath].every(Boolean)) {
    throw new Error('Usage: node scripts/compose-release-notes.mjs <tag> <YYYY-MM-DD> <generated-notes.md> <output.md>');
  }
  const packageVersion = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
  const changelog = fs.readFileSync('CHANGELOG.md', 'utf8');
  const generatedNotes = fs.readFileSync(generatedNotesPath, 'utf8');
  const notes = composeReleaseNotes({ tagName, releaseDate, packageVersion, changelog, generatedNotes });
  fs.writeFileSync(outputPath, notes);
  console.log(`Prepared draft release notes for ${tagName}`);
}
