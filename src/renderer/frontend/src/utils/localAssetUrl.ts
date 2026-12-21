export function toLocalAssetUrl(filePath: string | null | undefined): string {
  if (!filePath) return '';
  if (
    filePath.startsWith('local://') ||
    filePath.startsWith('data:') ||
    filePath.startsWith('http://') ||
    filePath.startsWith('https://') ||
    filePath.startsWith('/assets/')
  ) {
    return filePath;
  }

  if (filePath.startsWith('/')) return 'local://localhost' + filePath.split('/').map(encodeURIComponent).join('/');
  return 'local://' + filePath.replace(/\\/g, '/').split('/').map((part, index) =>
    index === 0 && /^[a-z]:$/i.test(part) ? part : encodeURIComponent(part)).join('/');
}

// Consumers such as the scene graph already hold a project directory and
// filename. Keep those call sites on the same revisioned URL as the library.
type ImageList = { localPath?: string; descriptors?: { filename: string; source: string }[] };
const projectSources = new Map<string, Map<string, string>>();

export function registerImageSources(response?: ImageList | null) {
  if (!response?.localPath || !response.descriptors) return;
  const directory = response.localPath.replace(/[\\/]+$/, '');
  projectSources.set(directory, new Map(response.descriptors.map(entry => [entry.filename, entry.source])));
}

export function resetImageSources() {
  projectSources.clear();
}

export function joinLocalAssetPath(
  directoryPath: string | null | undefined,
  filename: string | null | undefined,
): string {
  if (!directoryPath || !filename) return '';

  const directory = directoryPath.replace(/[\\/]+$/, '');
  const source = projectSources.get(directory)?.get(filename);
  if (source) return source;
  if (/^(?:local:\/\/|https?:\/\/|\/assets\/)/.test(directoryPath)) {
    return `${directory}/${filename.split(/[\\/]/).map(encodeURIComponent).join('/')}`;
  }
  return toLocalAssetUrl(directory + '/' + filename.replace(/\\/g, '/'));
}
