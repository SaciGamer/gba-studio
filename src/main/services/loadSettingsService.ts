import path from 'path';
import fs from 'fs';
import { directoryPathProject, originalProjectDirectory } from '@/main';
import { ensureImageAssetCatalog } from './imageAssetCatalog';
import { imageAssetFilename, mapImageAssetReferences } from '../../shared/imageAssetIdentity';
import { createSpriteResource, migrateSpriteIdentities } from '../../shared/spriteIdentity';
import { normalizeLegacyDialogue } from '../../shared/events/eventCatalog';

export async function loadSettings(filePath: string): Promise<any[]>{
  console.log('..: Carregando configurações :..');
  console.log('..: filePath:', filePath);

  const directory = directoryPathProject || path.dirname(filePath);
  const resources: any[] = [];

  try {
    const imageAssets = ensureImageAssetCatalog([originalProjectDirectory, directory]);
    const allResources = await loadAllResourcesRecursively(directory);
    const parsedFiles = allResources.map(file => ({ ...file, resource: JSON.parse(file.content, (_, value) => normalizeLegacyDialogue(value)) }));
    const latestPalettes = new Map<string, typeof parsedFiles[number]>();
    for (const file of parsedFiles) {
      const resource = file.resource;
      if (resource._resourceType !== 'palette' || typeof resource.id !== 'string' || !resource.id) continue;
      const previous = latestPalettes.get(resource.id);
      if (!previous || file.modifiedAt >= previous.modifiedAt) latestPalettes.set(resource.id, file);
    }
    // Legacy rename copies share an ID. Keep the newest saved contents rather
    // than presenting duplicate rows that both edit/delete the same palette.
    const parsed = parsedFiles.filter(file => file.resource._resourceType !== 'palette' ||
      !latestPalettes.has(file.resource.id) || latestPalettes.get(file.resource.id) === file).map(file => file.resource);
    const resolved = mapImageAssetReferences(parsed, imageAssets);
    // The catalog includes recursive physical sheets and layered documents
    // whose logical BMP has never been written to the assets directory.
    for (const asset of imageAssets) {
      if (asset.folder !== 'sprites') continue;
      const filename = imageAssetFilename(asset);
      if (!resolved.some(resource => resource._resourceType === 'sprite' && !resource._deleted
        && (resource.sourceFolder ?? 'sprites') === 'sprites' && resource.filename === filename))
        resolved.push(createSpriteResource(filename));
    }
    resources.push(...migrateSpriteIdentities(resolved).map(resource => JSON.stringify(resource)));

    console.log(`..: Project resources loaded: ${resources.length}`);
    
    return resources;

  } catch (error) {
    console.error('..: Erro ao carregar configurações:', error);
    throw error;
  }
}

async function loadAllResourcesRecursively(dirPath: string): Promise<Array<{ content: string; modifiedAt: number }>> {
  const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async entry => {
    const filePath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) return loadAllResourcesRecursively(filePath);
    if (!entry.isFile() || (!entry.name.endsWith('.gbasres') && !entry.name.endsWith('.gbaproj'))) return [];
    const data = await loadSettingsFile(filePath);
    return data ? [{ content: data, modifiedAt: (await fs.promises.stat(filePath)).mtimeMs }] : [];
  }));
  return nested.flat();
}

async function loadSettingsFile(filePath: string): Promise<any | null> {
  try {
    const fileContent = await fs.promises.readFile(filePath, 'utf8');
    return fileContent;
  } catch (error) {
    console.error(`..: Erro ao ler arquivo ${filePath}:`, error);
    return null;
  }
}
