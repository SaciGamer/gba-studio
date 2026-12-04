import type { AppLanguage } from '../shared/i18n/languages';

const english = {
  "game.exportWeb": "Export for Web", 'game.title': 'Game', 'game.playPreview': 'Play Preview Game', 'game.build': 'Build Game', 'game.exportAs': 'Export As', 'game.exportButano': 'Export Butano Project', 'game.exportExecutable': 'Export Executable',
  'edit.undo': 'Undo', 'edit.redo': 'Redo', 'edit.cut': 'Cut', 'edit.copy': 'Copy', 'edit.paste': 'Paste', 'edit.duplicate': 'Duplicate', 'edit.delete': 'Delete', 'edit.selectAll': 'Select All',
  'help.checkUpdates': 'Check for Updates...', 'theme.blue': 'Blue', 'theme.silver': 'Silver',
};

export const mainMenuCatalogs: Record<AppLanguage, Record<keyof typeof english, string>> = {
  en_US: english,
  pt_BR: {
    "game.exportWeb": "Exportar para Web", 'game.title': 'Jogo', 'game.playPreview': 'Jogar prévia', 'game.build': 'Compilar jogo', 'game.exportAs': 'Exportar como', 'game.exportButano': 'Exportar projeto Butano', 'game.exportExecutable': 'Exportar executável',
    'edit.undo': 'Desfazer', 'edit.redo': 'Refazer', 'edit.cut': 'Recortar', 'edit.copy': 'Copiar', 'edit.paste': 'Colar', 'edit.duplicate': 'Duplicar', 'edit.delete': 'Excluir', 'edit.selectAll': 'Selecionar tudo',
    'help.checkUpdates': 'Verificar atualizações...', 'theme.blue': 'Azul', 'theme.silver': 'Prata',
  },
  es_ES: {
    "game.exportWeb": "Exportar para Web", 'game.title': 'Juego', 'game.playPreview': 'Jugar vista previa', 'game.build': 'Compilar juego', 'game.exportAs': 'Exportar como', 'game.exportButano': 'Exportar proyecto Butano', 'game.exportExecutable': 'Exportar ejecutable',
    'edit.undo': 'Deshacer', 'edit.redo': 'Rehacer', 'edit.cut': 'Cortar', 'edit.copy': 'Copiar', 'edit.paste': 'Pegar', 'edit.duplicate': 'Duplicar', 'edit.delete': 'Eliminar', 'edit.selectAll': 'Seleccionar todo',
    'help.checkUpdates': 'Buscar actualizaciones...', 'theme.blue': 'Azul', 'theme.silver': 'Plata',
  },
  fr_FR: {
    "game.exportWeb": "Exporter pour le Web", 'game.title': 'Jeu', 'game.playPreview': 'Jouer à l’aperçu', 'game.build': 'Compiler le jeu', 'game.exportAs': 'Exporter sous', 'game.exportButano': 'Exporter le projet Butano', 'game.exportExecutable': 'Exporter l’exécutable',
    'edit.undo': 'Annuler', 'edit.redo': 'Rétablir', 'edit.cut': 'Couper', 'edit.copy': 'Copier', 'edit.paste': 'Coller', 'edit.duplicate': 'Dupliquer', 'edit.delete': 'Supprimer', 'edit.selectAll': 'Tout sélectionner',
    'help.checkUpdates': 'Rechercher des mises à jour...', 'theme.blue': 'Bleu', 'theme.silver': 'Argent',
  },
  ar_SA: {
    "game.exportWeb": "تصدير للويب", 'game.title': 'اللعبة', 'game.playPreview': 'تشغيل معاينة اللعبة', 'game.build': 'بناء اللعبة', 'game.exportAs': 'تصدير بصيغة', 'game.exportButano': 'تصدير مشروع Butano', 'game.exportExecutable': 'تصدير ملف تنفيذي',
    'edit.undo': 'تراجع', 'edit.redo': 'إعادة', 'edit.cut': 'قص', 'edit.copy': 'نسخ', 'edit.paste': 'لصق', 'edit.duplicate': 'تكرار', 'edit.delete': 'حذف', 'edit.selectAll': 'تحديد الكل',
    'help.checkUpdates': 'البحث عن تحديثات...', 'theme.blue': 'أزرق', 'theme.silver': 'فضي',
  },
};
