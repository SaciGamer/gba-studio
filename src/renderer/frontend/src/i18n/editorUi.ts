import type { AppLanguage } from '../../../../shared/i18n/languages';
import en from './editor.en.json';
import pt from './editor.pt.json';
import es from './editor.es.json';
import fr from './editor.fr.json';
import ar from './editor.ar.json';

/** Labels of editor controls; project-authored names and values are not translated. */
export const editorUiCatalogs: Record<AppLanguage, Record<keyof typeof en, string>> = {
  en_US: en, pt_BR: pt, es_ES: es, fr_FR: fr, ar_SA: ar,
};

export function localizeEditorOptions<T extends { label?: unknown; labelKey?: string }>(options: readonly T[], t: (key: string) => string): T[] {
  return options.map(option => option.labelKey ? { ...option, label: t(option.labelKey) } : option);
}
