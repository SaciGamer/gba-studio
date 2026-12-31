import { NUMERIC_MAX_DEPTH, NUMERIC_OPERATIONS, formatNumericValue, type NumericValue } from '../../../../../shared/numericValues';
import type { IScriptsElement } from '@/providers/contexts/interfaces/ISceneElement';

function formatMotionValue(value: unknown, actorName: (id: string) => string, depth = 0): string {
  if (depth > NUMERIC_MAX_DEPTH) return '…';
  if (value && typeof value === 'object') {
    const node = value as NumericValue;
    if (node.kind === 'property') return `${node.actorId === '__SELF__' ? 'self' : actorName(node.actorId)}.${node.property}`;
    if (node.kind === 'expression') {
      const operation = NUMERIC_OPERATIONS[node.operation];
      if (!operation) return '?';
      const symbol = operation.symbol.replace('-', '−').replace('*', '×').replace('/', '÷');
      const left = formatMotionValue(node.left, actorName, depth + 1);
      return operation.arity === 1 ? `${symbol}(${left})`
        : `(${left} ${symbol} ${node.right ? formatMotionValue(node.right, actorName, depth + 1) : '?'})`;
    }
  }
  return formatNumericValue(value);
}

export function motionEventTitle(
  event: IScriptsElement,
  label: (command: string) => string,
  actorName: (id: string) => string = id => typeof id === 'string' && id.length > 0 ? id.slice(0, 8) : '?',
  actorAnimationTitle?: (actorId: string) => string,
): string {
  const aliases: Record<string, string> = { EVENT_CAMERA_MOVE_TO: 'EVENT_PAN_CAMERA', EVENT_ACTOR_MOVE_TO: 'EVENT_MOVE_ACTOR' };
  const command = aliases[event.command] ?? event.command;
  if (event.command === 'EVENT_ACTOR_SET_ANIMATION') {
    const actorId = typeof event.args?.actorId === 'string' ? event.args.actorId : '';
    if (!actorId.trim()) return label(event.command);
    return actorAnimationTitle?.(actorId) ?? `Actor ${actorName(actorId)} Animation`;
  }
  if (!['EVENT_PAN_CAMERA', 'EVENT_MOVE_ACTOR'].includes(command)) return label(event.command);
  const args = event.args;
  const animated = args?.animated ?? Boolean(aliases[event.command]);
  return label(command) + (animated ? ` → {${formatMotionValue(args?.x ?? 0, actorName)}, ${formatMotionValue(args?.y ?? 0, actorName)}}` : '');
}
