import type { AppLanguage } from './I18n';
const keys = ['world.playerSprite.global', 'world.playerSprite.globalHelp', 'world.playerSprite.sceneHelp'];
const rows: Record<AppLanguage, string[]> = {
  en_US: ['Global', 'Default player sprite when entering a scene without its own selection.', 'Leave empty to use the global sprite. Select another sprite to start this scene with it.'],
  pt_BR: ['Global', 'Sprite padrão do player ao entrar em cenas sem uma seleção própria.', 'Deixe vazio para usar o sprite global. Selecione outro para iniciar esta cena com ele.'],
  es_ES: ['Global', 'Sprite predeterminado del jugador al entrar en escenas sin selección propia.', 'Déjalo vacío para usar el sprite global. Selecciona otro para iniciar esta escena con él.'],
  fr_FR: ['Global', 'Sprite du joueur par défaut à l’entrée d’une scène sans sélection propre.', 'Laissez vide pour utiliser le sprite global. Sélectionnez un autre sprite pour cette scène.'],
  ar_SA: ['عام', 'صورة اللاعب الافتراضية عند دخول مشهد دون اختيار خاص.', 'اتركه فارغًا لاستخدام الصورة العامة، أو اختر صورة أخرى لبدء هذا المشهد بها.'],
};
export const playerSpriteCatalogs = Object.fromEntries(Object.entries(rows).map(([language, values]) =>
  [language, Object.fromEntries(keys.map((key, index) => [key, values[index]]))])) as Record<AppLanguage, Record<string, string>>;
