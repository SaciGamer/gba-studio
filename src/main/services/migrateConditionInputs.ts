import { rewriteProjectEvents } from './rewriteProjectEvents';

export function migrateConditionInputs(projectDirectory: string): void {
  rewriteProjectEvents(projectDirectory, (command, args) => {
    const operands = command === 'EVENT_SWITCH' ? ['value']
      : command === 'EVENT_IF' || command === 'EVENT_WHILE' ? ['left', 'right'] : [];
    let changed = false;
    for (const field of operands) {
      const operand = args[field] as { kind?: unknown; button?: unknown } | undefined;
      if (operand?.kind !== 'button') continue;
      args[field] = typeof operand.button === 'string' && operand.button.trim()
        ? { kind: 'input', type: 'boolean', inputId: operand.button }
        : null;
      changed = true;
    }
    return changed;
  });
}
