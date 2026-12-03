import type { AppLanguage } from '../../../../shared/i18n/languages';

const rows = [
  ['enableParameters', 'Enable Parameters', 'Habilitar parâmetros', 'Habilitar parámetros', 'Activer les paramètres', 'تمكين المعلمات'],
  ['parametersHint', 'Change event values for this instance. The prefab controls the event structure.', 'Altere os valores dos eventos nesta instância. O prefab controla a estrutura dos eventos.', 'Cambia los valores de los eventos en esta instancia. El prefab controla la estructura de los eventos.', 'Modifiez les valeurs des événements de cette instance. Le prefab contrôle la structure des événements.', 'غيّر قيم الأحداث لهذا المثيل. يتحكم القالب في بنية الأحداث.'],
  ['unlink', 'Unlink prefab', 'Desvincular prefab', 'Desvincular prefab', 'Délier le prefab', 'إلغاء ربط القالب'],
  ['deleteLinkedConfirm', 'Delete {name}? Choose what happens to its {count} linked instances.', 'Excluir {name}? Escolha o que fazer com suas {count} instâncias vinculadas.', '¿Eliminar {name}? Elige qué hacer con sus {count} instancias vinculadas.', 'Supprimer {name} ? Choisissez le sort de ses {count} instances liées.', 'هل تريد حذف {name}؟ اختر ما يحدث للمثيلات المرتبطة وعددها {count}.'],
  ['unlinkInstances', 'Unlink instances and keep their current values', 'Desvincular instâncias e manter seus valores atuais', 'Desvincular las instancias y conservar sus valores actuales', 'Délier les instances et conserver leurs valeurs actuelles', 'إلغاء ربط المثيلات والاحتفاظ بقيمها الحالية'],
  ['deleteInstances', 'Delete all linked instances', 'Excluir todas as instâncias vinculadas', 'Eliminar todas las instancias vinculadas', 'Supprimer toutes les instances liées', 'حذف جميع المثيلات المرتبطة'],
  ['eventBranch', 'Events', 'Eventos', 'Eventos', 'Événements', 'الأحداث'],
  ['elseBranch', 'Else / Default', 'Senão / Padrão', 'Si no / Predeterminado', 'Sinon / Par défaut', 'وإلا / الافتراضي'],
] as const;
const languages: AppLanguage[] = ['en_US', 'pt_BR', 'es_ES', 'fr_FR', 'ar_SA'];
export const prefabCatalogs = Object.fromEntries(languages.map((language, index) => [language,
  Object.fromEntries(rows.map(([key, ...values]) => [`prefabs.${key}`, values[index]])),
])) as Record<AppLanguage, Record<string, string>>;
