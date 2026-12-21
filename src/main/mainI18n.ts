import { app } from 'electron';
import { resolveAppLanguage, type AppLanguage } from '../shared/i18n/languages';
import { mainMenuCatalogs } from './mainMenuCatalogs';
import { dialogCatalogs } from '../shared/i18n/dialogs';

export type SupportedLanguage = AppLanguage;

const messages: Record<SupportedLanguage, Record<string, string>> = {
  ar_SA: {
    ...mainMenuCatalogs.ar_SA,
    ...dialogCatalogs.ar_SA,
    "file": "ملف",
    "newProject": "مشروع جديد",
    "open": "فتح...",
    "switchProject": "تبديل المشروع",
    "save": "حفظ",
    "saveAs": "حفظ باسم...",
    "reloadAssets": "إعادة تحميل الموارد",
    "close": "إغلاق",
    "edit": "تحرير",
    "preferences": "التفضيلات...",
    "view": "عرض",
    "theme": "المظهر",
    "language": "اللغة",
    "systemDefault": "إعداد النظام",
    "light": "فاتح",
    "dark": "داكن",
    "glass": "زجاجي",
    "bootstrap": "Bootstrap",
    "cartoon": "كرتوني",
    "window": "نافذة",
    "minimize": "تصغير",
    "help": "مساعدة",
    "documentation": "التوثيق",
    "learnMore": "معرفة المزيد",
    "about": "حول GBA Studio",
    "world": "عالم اللعبة",
    "tiles": "محرر البلاطات",
    "sprites": "الرسوم المتحركة",
    "images": "محرر الصور",
    "music": "الموسيقى",
    "sounds": "المؤثرات الصوتية",
    "palettes": "لوحات الألوان",
    "dialogues": "مراجعة الحوارات",
    "settings": "الإعدادات",
    "actualSize": "الحجم الفعلي",
    "zoomIn": "تكبير",
    "zoomOut": "تصغير العرض",
    "windowTitle.saving": "جارٍ الحفظ...",
    "windowTitle.modified": "معدّل"
  },
  en_US: {
    ...mainMenuCatalogs.en_US,
    ...dialogCatalogs.en_US,
    'windowTitle.saving': 'Saving...', 'windowTitle.modified': 'Modified',
    file: 'File', newProject: 'New Project', open: 'Open...', switchProject: 'Switch Project', save: 'Save', saveAs: 'Save As...', reloadAssets: 'Reload Assets', close: 'Close',
    edit: 'Edit', preferences: 'Preferences...', view: 'View', theme: 'Theme', language: 'Language', systemDefault: 'System Default', light: 'Light', dark: 'Dark', glass: 'Glass', bootstrap: 'Bootstrap', cartoon: 'Cartoon', actualSize: 'Actual Size', zoomIn: 'Zoom In', zoomOut: 'Zoom Out',
    window: 'Window', minimize: 'Minimize', help: 'Help', documentation: 'Documentation', learnMore: 'Learn More', about: 'About GBA Studio',
    world: 'Game World', tiles: 'Tiles Editor', sprites: 'Sprites', images: 'Image Editor', music: 'Music', sounds: 'Sound Effects', palettes: 'Palettes', dialogues: 'Dialogue Review', settings: 'Settings',
  },
  es_ES: {
    ...mainMenuCatalogs.es_ES,
    ...dialogCatalogs.es_ES,
    'windowTitle.saving': 'Guardando...', 'windowTitle.modified': 'Modificado',
    file: 'Archivo', newProject: 'Nuevo proyecto', open: 'Abrir...', switchProject: 'Cambiar de proyecto', save: 'Guardar', saveAs: 'Guardar como...', reloadAssets: 'Recargar recursos', close: 'Cerrar',
    edit: 'Editar', preferences: 'Preferencias...', view: 'Ver', theme: 'Tema', language: 'Idioma', systemDefault: 'Predeterminado del sistema', light: 'Claro', dark: 'Oscuro', glass: 'Cristal', bootstrap: 'Bootstrap', cartoon: 'Dibujos', actualSize: 'Tamaño real', zoomIn: 'Acercar', zoomOut: 'Alejar',
    window: 'Ventana', minimize: 'Minimizar', help: 'Ayuda', documentation: 'Documentación', learnMore: 'Más información', about: 'Acerca de GBA Studio',
    world: 'Mundo del juego', tiles: 'Editor de tiles', sprites: 'Sprites', images: 'Editor de imágenes', music: 'Música', sounds: 'Efectos de sonido', palettes: 'Paletas', dialogues: 'Revisión de diálogos', settings: 'Configuración',
  },
  fr_FR: {
    ...mainMenuCatalogs.fr_FR,
    ...dialogCatalogs.fr_FR,
    'windowTitle.saving': 'Enregistrement...', 'windowTitle.modified': 'Modifié',
    file: 'Fichier', newProject: 'Nouveau projet', open: 'Ouvrir...', switchProject: 'Changer de projet', save: 'Enregistrer', saveAs: 'Enregistrer sous...', reloadAssets: 'Recharger les ressources', close: 'Fermer',
    edit: 'Édition', preferences: 'Préférences...', view: 'Affichage', theme: 'Thème', language: 'Langue', systemDefault: 'Valeur par défaut du système', light: 'Clair', dark: 'Sombre', glass: 'Verre', bootstrap: 'Bootstrap', cartoon: 'Cartoon', actualSize: 'Taille réelle', zoomIn: 'Zoom avant', zoomOut: 'Zoom arrière',
    window: 'Fenêtre', minimize: 'Réduire', help: 'Aide', documentation: 'Documentation', learnMore: 'En savoir plus', about: 'À propos de GBA Studio',
    world: 'Monde du jeu', tiles: 'Éditeur de tuiles', sprites: 'Sprites', images: 'Éditeur d’images', music: 'Musique', sounds: 'Effets sonores', palettes: 'Palettes', dialogues: 'Révision des dialogues', settings: 'Paramètres',
  },
  pt_BR: {
    ...mainMenuCatalogs.pt_BR,
    ...dialogCatalogs.pt_BR,
    'windowTitle.saving': 'Salvando...', 'windowTitle.modified': 'Modificado',
    file: 'Arquivo', newProject: 'Novo projeto', open: 'Abrir...', switchProject: 'Trocar projeto', save: 'Salvar', saveAs: 'Salvar como...', reloadAssets: 'Recarregar recursos', close: 'Fechar',
    edit: 'Editar', preferences: 'Preferências...', view: 'Exibir', theme: 'Tema', language: 'Idioma', systemDefault: 'Padrão do sistema', light: 'Claro', dark: 'Escuro', glass: 'Vidro', bootstrap: 'Bootstrap', cartoon: 'Cartoon', actualSize: 'Tamanho real', zoomIn: 'Aumentar zoom', zoomOut: 'Diminuir zoom',
    window: 'Janela', minimize: 'Minimizar', help: 'Ajuda', documentation: 'Documentação', learnMore: 'Saiba mais', about: 'Sobre o GBA Studio',
    world: 'Mundo do jogo', tiles: 'Editor de tiles', sprites: 'Sprites', images: 'Editor de imagens', music: 'Músicas', sounds: 'Efeitos sonoros', palettes: 'Paletas', dialogues: 'Revisão de diálogos', settings: 'Configurações',
  },
};

export function resolveMainLanguage(language?: string): SupportedLanguage {
  const requested = language === 'systemDefault' || !language ? app.getLocale() : language;
  return resolveAppLanguage(requested);
}

export function createMainTranslator(language?: string) {
  const locale = resolveMainLanguage(language);
  return (key: string, params: Record<string, string | number> = {}): string => {
    const template = messages[locale][key] ?? messages.en_US[key] ?? key;
    return Object.entries(params).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), template);
  };
}

export function formatMainWindowTitle(baseTitle: string, projectName: string, isSaved: boolean, isSaving: boolean, language?: string): string {
  const t = createMainTranslator(language);
  const status = isSaving ? t('windowTitle.saving') : !isSaved ? t('windowTitle.modified') : '';
  return `${baseTitle || ''} - ${projectName || ''}${status ? ` (${status})` : ''}`;
}
