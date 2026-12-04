/** UI language metadata. Technical drawing surfaces keep their own direction. */
export const APP_LANGUAGES = {
  en_US: { label: 'English (United States)', rtl: false, emulatorLocale: 'en' },
  es_ES: { label: 'Español (España)', rtl: false, emulatorLocale: 'es' },
  fr_FR: { label: 'Français (France)', rtl: false, emulatorLocale: 'fr' },
  pt_BR: { label: 'Português (Brasil)', rtl: false, emulatorLocale: 'pt-BR' },
  ar_SA: { label: 'العربية (المملكة العربية السعودية)', rtl: true, emulatorLocale: 'ar' },
} as const;

export type AppLanguage = keyof typeof APP_LANGUAGES;

export const getLanguageDirection = (language: AppLanguage): 'rtl' | 'ltr' => APP_LANGUAGES[language].rtl ? 'rtl' : 'ltr';

export function resolveAppLanguage(language: string): AppLanguage {
  const normalized = language.replace(/-/g, '_').toLowerCase();
  const supported = Object.keys(APP_LANGUAGES) as AppLanguage[];
  return supported.find(id => id.toLowerCase() === normalized)
    ?? supported.find(id => id.split('_')[0] === normalized.split('_')[0])
    ?? 'en_US';
}
