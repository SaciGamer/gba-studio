import assert from 'node:assert/strict';
import { composeReleaseNotes } from '../scripts/compose-release-notes.mjs';

const changelog = `# Changelog

## [Unreleased]

### Added

- Add a new project workflow.

### Fixed

- Fix a runtime palette allocation issue.

## [0.5.0-beta] - 2026-10-01
`;
const generatedNotes = `## What's Changed

* Improve editor startup by @contributor in https://github.com/SaciGamer/gba-studio/pull/42

## New Contributors

* @contributor made their first contribution

**Full Changelog**: https://github.com/SaciGamer/gba-studio/compare/v0.5.0-beta...v0.6.0
`;
const notes = composeReleaseNotes({
  tagName: 'v0.6.0',
  releaseDate: '2026-12-03',
  packageVersion: '0.6.0',
  changelog,
  generatedNotes,
});

assert.ok(notes.startsWith('## Overview\n'));
assert.match(notes, /## Added\n\n- Add a new project workflow\./);
assert.match(notes, /## Fixed\n\n- Fix a runtime palette allocation issue\./);
assert.match(notes, /## Validation\n/);
assert.match(notes, /## What's Changed\n\n\* Improve editor startup/);
assert.match(notes, /\*\*Full Changelog\*\*: https:\/\/github\.com\/SaciGamer\/gba-studio\/compare/);
assert.doesNotMatch(notes, /New Contributors/);
assert.throws(() => composeReleaseNotes({ tagName: 'v0.7.0', releaseDate: '2026-12-03', packageVersion: '0.6.0', changelog, generatedNotes }), /does not match/);

console.log('Release notes follow the GBA Studio sections and match the package version to the tag.');
