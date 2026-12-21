import { imageAssetFilenameFromResponse } from '../../../../shared/imageAssetIdentity';
import { FONT_PROFILES } from '../../../../shared/pixelImage/model';
import { profileFields } from '../../../../shared/pixelImage/requirements';
import type { IMainSettings } from '../providers/contexts/interfaces/ISettingElement';
import { PREVIEW_FONTS } from './fontMetrics';
import { loadMappedFontPreview } from './mappedFontPreview';
import { fetchCachedProjectImages, loadCachedProjectResource, projectImageUrl } from './projectAssetCache';

/** Scene overlays and event previews use the same selected bitmap and metrics.
 * An unresolved project override must never show an unrelated common font. */
export async function projectFontPreview(settings: IMainSettings | undefined, scope: string) {
  const [common, files] = await Promise.all([
    loadCachedProjectResource<Record<string, string>>(scope, 'common-fonts', () => window.electronAPI.getCommonFontImages()),
    fetchCachedProjectImages('fonts', scope),
  ]);
  const sources: Record<string, string> = {};
  for (const font of FONT_PROFILES) {
    const name = PREVIEW_FONTS[font].image;
    const ref = settings?.[profileFields[font] as keyof IMainSettings];
    if (typeof ref === 'string' && ref) {
      const file = files?.status === 'success' && imageAssetFilenameFromResponse(files, ref);
      if (file) sources[name] = projectImageUrl(files, file);
    } else if (common?.[name]) sources[name] = common[name];
  }
  const previews = await Promise.all(Object.entries(sources).map(async ([name, source]) => {
    const canvas = await loadMappedFontPreview(source);
    return [name, canvas?.toDataURL('image/png') ?? ''] as const;
  }));
  return { sources, previews: Object.fromEntries(previews) };
}
