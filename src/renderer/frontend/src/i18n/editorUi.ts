import type { AppLanguage } from '../../../../shared/i18n/languages';
import en from './editor.en.json';
import pt from './editor.pt.json';
import es from './editor.es.json';
import fr from './editor.fr.json';
import ar from './editor.ar.json';
import pixelEn from './pixel.en.json';
import pixelPt from './pixel.pt.json';
import pixelEs from './pixel.es.json';
import pixelFr from './pixel.fr.json';
import pixelAr from './pixel.ar.json';

/** Labels of editor controls; project-authored names and values are not translated. */
export const editorUiCatalogs: Record<AppLanguage, Record<keyof typeof en | keyof typeof pixelEn, string>> = {
  en_US: { ...en, ...pixelEn }, pt_BR: { ...pt, ...pixelPt }, es_ES: { ...es, ...pixelEs },
  fr_FR: { ...fr, ...pixelFr }, ar_SA: { ...ar, ...pixelAr },
};

export function localizeEditorOptions<T extends { label?: unknown; labelKey?: string }>(options: readonly T[], t: (key: string) => string): T[] {
  return options.map(option => option.labelKey ? { ...option, label: t(option.labelKey) } : option);
}
