import { APP_LANGUAGES, getLanguageDirection, type AppLanguage } from '../../../../shared/i18n/languages';
import en from '../../public/emulatorjs/data/localization/en.json';
import es from '../../public/emulatorjs/data/localization/es.json';
import fr from '../../public/emulatorjs/data/localization/fr.json';
import pt from '../../public/emulatorjs/data/localization/pt-BR.json';
import ar from '../../public/emulatorjs/data/localization/ar.json';

const catalogs: Record<AppLanguage, Record<string, string>> = { en_US: en, es_ES: es, fr_FR: fr, pt_BR: pt, ar_SA: ar };

interface EmulatorRuntime {
  config: { language?: string; langJson?: Record<string, string> };
  elements?: { parent?: HTMLElement };
  missingLang?: string[];
}

/** Update UI language without recreating the emulator or restarting its ROM. */
export function applyEmulatorLanguage(runtime: EmulatorRuntime | undefined, language: AppLanguage, extraLabels: Record<string, string> = {}): void {
  if (!runtime?.config) return;
  const previous: Record<string, string> = runtime.config.langJson ?? en;
  const next: Record<string, string> = { ...en, ...catalogs[language], ...extraLabels };
  runtime.config.language = APP_LANGUAGES[language].emulatorLocale;
  runtime.config.langJson = next;
  runtime.missingLang = [];
  const root = runtime.elements?.parent;
  if (!root) return;

  // Existing menus contain translated text; future menus use config.langJson.
  const replacements = new Map(Object.keys(next).map(key => [previous[key] ?? key, next[key]]));
  const translate = (value: string) => {
    const trimmed = value.trim();
    const replacement = replacements.get(trimmed);
    return replacement === undefined ? value : value.replace(trimmed, replacement);
  };
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest('input, textarea, pre, code, script, style')) continue;
    node.nodeValue = translate(node.nodeValue ?? '');
  }
  for (const element of root.querySelectorAll('[title], [aria-label], [placeholder]')) {
    for (const attribute of ['title', 'aria-label', 'placeholder']) {
      const value = element.getAttribute(attribute);
      if (value) element.setAttribute(attribute, translate(value));
    }
  }

  root.dataset.gbaUiDirection = getLanguageDirection(language);
  // Scope RTL to EmulatorJS chrome; canvas and virtual gamepad stay LTR.
  if (!root.querySelector('[data-gba-language-style]')) {
    const style = root.ownerDocument.createElement('style');
    style.dataset.gbaLanguageStyle = '';
    style.textContent = `[data-gba-ui-direction="rtl"] :is(.ejs_context_menu,.ejs_popup_container,.ejs_settings_parent,.ejs_menu_bar,.ejs_setting_menu,.ejs_settings_main_bar){direction:rtl;text-align:right}
[data-gba-ui-direction="ltr"] :is(.ejs_context_menu,.ejs_popup_container,.ejs_settings_parent,.ejs_menu_bar,.ejs_setting_menu,.ejs_settings_main_bar){direction:ltr;text-align:left}
[data-gba-ui-direction] :is(input[type="number"],code,pre){direction:ltr}`;
    root.appendChild(style);
  }
}
