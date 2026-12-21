import path from 'path';

/** Electron treats the first segment of a standard-scheme URL as a host.
 * Use an explicit authority so /tmp, /home and /Users stay in the path. */
export function localAssetUrl(filename: string) {
  const name = path.normalize(filename).replace(/\\/g, '/');
  const host = name.startsWith('/') ? 'localhost' : '';
  return encodeURI('local://' + host + name).replace(/#/g, '%23').replace(/\?/g, '%3F');
}

/** Strip preview revisions before decoding, preserving encoded filename symbols. */
export function decodeLocalAssetPath(source: string): string {
  const name = source.replace(/^local:\/\/(?:localhost(?=\/))?/, '').split(/[?#]/, 1)[0];
  const decoded = decodeURIComponent(name);
  // The Chromium URL parser drops an empty port on legacy Windows drive URLs.
  return process.platform === 'win32' ? decoded.replace(/^([a-zA-Z])[\\/]/, '$1:\\') : decoded;
}

/** A legacy URL may contain only a cache buster or sprite id. An editor
 * reference also names a session and asset, which must be validated together. */
export function imagePreviewParameters(source: string) {
  if (!source.startsWith('local://')) return;
  const index = source.indexOf('?');
  if (index < 0) return;
  const params = new URLSearchParams(source.slice(index + 1).split('#', 1)[0]);
  if (params.has('session') || params.has('image')) return params;
}

/** Resolve preview images only within the open project's source or working assets. */
export function resolveProjectImagePath(source: string, projectRoots: Array<string | null | undefined>): string {
  const roots = projectRoots.filter((root): root is string => Boolean(root));
  if (!roots.length) throw new Error('Project directory is unavailable.');
  const decoded = source.startsWith('local://')
    ? decodeLocalAssetPath(source)
    : source;
  const imagePath = path.resolve(decoded);
  const allowed = roots.some(root => {
    const relative = path.relative(path.resolve(root, 'assets'), imagePath);
    return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
  });
  if (!allowed) throw new Error('Image source is outside project assets.');
  return imagePath;
}
