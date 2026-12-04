import type { AppLanguage } from '../../../../shared/i18n/languages';

const english = {
  'preferences.title': 'Preferences', 'preferences.heading': 'GBA Studio Configuration', 'preferences.history': 'History', 'preferences.historyLimit': 'Undo and Redo history limit', 'preferences.historyHelp': 'Maximum number of project states kept for undo and redo across all editors.',
  'preferences.canvas': 'Canvas Configuration', 'preferences.build': 'Build Configuration', 'preferences.tempPath': 'Temporary Build Path', 'preferences.tempPathHelp': 'Where to store temporary build files', 'preferences.browse': 'Browse', 'preferences.backupLimit': 'Temporary Project Backups Limit', 'preferences.backupLimitHelp': 'Maximum temp project backups to keep',
  'preferences.parallelBuild': 'Parallel Butano Build', 'preferences.parallelHelp': 'Uses multiple CPU threads during compilation (up to {count} available).', 'preferences.singleThread': 'This computer has one CPU thread available, so parallel compilation is unavailable.', 'preferences.threads': 'Threads',
};

export const preferenceCatalogs: Record<AppLanguage, Record<keyof typeof english, string>> = {
  en_US: english,
  pt_BR: {
    'preferences.title': 'Preferências', 'preferences.heading': 'Configuração do GBA Studio', 'preferences.history': 'Histórico', 'preferences.historyLimit': 'Limite do histórico de desfazer e refazer', 'preferences.historyHelp': 'Quantidade máxima de estados do projeto mantidos para desfazer e refazer em todos os editores.',
    'preferences.canvas': 'Configuração da área de edição', 'preferences.build': 'Configuração do build', 'preferences.tempPath': 'Caminho temporário do build', 'preferences.tempPathHelp': 'Onde armazenar arquivos temporários do build', 'preferences.browse': 'Procurar', 'preferences.backupLimit': 'Limite de cópias temporárias do projeto', 'preferences.backupLimitHelp': 'Quantidade máxima de cópias temporárias a manter',
    'preferences.parallelBuild': 'Build paralelo do Butano', 'preferences.parallelHelp': 'Usa múltiplos threads da CPU durante a compilação (até {count} disponíveis).', 'preferences.singleThread': 'Este computador tem apenas um thread de CPU disponível; a compilação paralela está indisponível.', 'preferences.threads': 'Threads',
  },
  es_ES: {
    'preferences.title': 'Preferencias', 'preferences.heading': 'Configuración de GBA Studio', 'preferences.history': 'Historial', 'preferences.historyLimit': 'Límite del historial de deshacer y rehacer', 'preferences.historyHelp': 'Número máximo de estados del proyecto guardados para deshacer y rehacer en todos los editores.',
    'preferences.canvas': 'Configuración del área de edición', 'preferences.build': 'Configuración de compilación', 'preferences.tempPath': 'Ruta temporal de compilación', 'preferences.tempPathHelp': 'Dónde guardar los archivos temporales de compilación', 'preferences.browse': 'Examinar', 'preferences.backupLimit': 'Límite de copias temporales del proyecto', 'preferences.backupLimitHelp': 'Número máximo de copias temporales que se conservarán',
    'preferences.parallelBuild': 'Compilación paralela de Butano', 'preferences.parallelHelp': 'Usa varios hilos de CPU durante la compilación (hasta {count} disponibles).', 'preferences.singleThread': 'Este equipo solo tiene un hilo de CPU disponible; la compilación paralela no está disponible.', 'preferences.threads': 'Hilos',
  },
  fr_FR: {
    'preferences.title': 'Préférences', 'preferences.heading': 'Configuration de GBA Studio', 'preferences.history': 'Historique', 'preferences.historyLimit': 'Limite de l’historique d’annulation et de rétablissement', 'preferences.historyHelp': 'Nombre maximal d’états du projet conservés pour annuler et rétablir dans tous les éditeurs.',
    'preferences.canvas': 'Configuration de la zone d’édition', 'preferences.build': 'Configuration de compilation', 'preferences.tempPath': 'Dossier temporaire de compilation', 'preferences.tempPathHelp': 'Où conserver les fichiers temporaires de compilation', 'preferences.browse': 'Parcourir', 'preferences.backupLimit': 'Limite des copies temporaires du projet', 'preferences.backupLimitHelp': 'Nombre maximal de copies temporaires à conserver',
    'preferences.parallelBuild': 'Compilation parallèle de Butano', 'preferences.parallelHelp': 'Utilise plusieurs threads CPU pendant la compilation (jusqu’à {count} disponibles).', 'preferences.singleThread': 'Cet ordinateur ne dispose que d’un thread CPU ; la compilation parallèle est indisponible.', 'preferences.threads': 'Threads',
  },
  ar_SA: {
    'preferences.title': 'التفضيلات', 'preferences.heading': 'إعداد GBA Studio', 'preferences.history': 'السجل', 'preferences.historyLimit': 'حد سجل التراجع والإعادة', 'preferences.historyHelp': 'الحد الأقصى لحالات المشروع المحفوظة للتراجع والإعادة في جميع المحررات.',
    'preferences.canvas': 'إعداد منطقة التحرير', 'preferences.build': 'إعداد البناء', 'preferences.tempPath': 'مسار البناء المؤقت', 'preferences.tempPathHelp': 'مكان تخزين ملفات البناء المؤقتة', 'preferences.browse': 'استعراض', 'preferences.backupLimit': 'حد النسخ المؤقتة للمشروع', 'preferences.backupLimitHelp': 'الحد الأقصى للنسخ المؤقتة المحتفظ بها',
    'preferences.parallelBuild': 'بناء Butano المتوازي', 'preferences.parallelHelp': 'يستخدم عدة خيوط معالجة أثناء البناء (حتى {count} متاحًا).', 'preferences.singleThread': 'يتوفر خيط معالجة واحد فقط على هذا الحاسوب، لذا لا يتوفر البناء المتوازي.', 'preferences.threads': 'خيوط المعالجة',
  },
};
