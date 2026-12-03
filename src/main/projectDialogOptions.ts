import type { MessageBoxOptions } from 'electron';
import { createMainTranslator } from './mainI18n';

export function saveChangesDialogOptions(language?: string, projectName?: string): MessageBoxOptions {
  const t = createMainTranslator(language);
  return {
    type: 'info', title: 'GBA Studio',
    message: t('dialogs.saveChanges', { name: projectName || t('dialogs.untitledProject') }),
    detail: t('dialogs.unsavedDetail'),
    // Keep the response indices used by the close/save handler stable.
    buttons: [t('dialogs.save'), t('dialogs.dontSave'), t('dialogs.cancel')],
    defaultId: 0, cancelId: 2,
  };
}

export function projectMigrationDialogOptions(projectName: string, language?: string): MessageBoxOptions {
  const t = createMainTranslator(language);
  return {
    type: 'warning',
    title: 'GBA Studio',
    message: t('dialogs.migrateProject', { name: projectName }),
    detail: t('dialogs.migrateProjectDetail'),
    buttons: [t('dialogs.migrateAndOpen'), t('dialogs.cancel')],
    defaultId: 1,
    cancelId: 1,
  };
}
