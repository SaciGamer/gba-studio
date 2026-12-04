import React from 'react';
import NumericValueInput from './NumericValueInput';

/** Adapt legacy literal fields while retaining the shared AST for variations. */
export default function NumericEventInput({ value, onChange, ...props }: Omit<React.ComponentProps<typeof NumericValueInput>, 'onChange'> & {
  onChange: (value: any) => void;
}) {
  return <NumericValueInput {...props} value={value} onChange={next => {
    if (next.kind === 'constant' && (next.constant === 'true' || next.constant === 'false') && value && typeof value === 'object' && 'kind' in value && value.kind === 'literal') {
      onChange({ kind: 'literal', type: 'boolean', value: next.constant === 'true' }); return;
    }
    if (next.kind !== 'number') { onChange(next); return; }
    if (value && typeof value === 'object' && 'kind' in value && value.kind === 'literal') onChange({ kind: 'literal', type: 'number', value: next.value });
    // Typed variables also carry type: 'number'. Preserve only legacy literal
    // wrappers here; switching away from a reference must discard its kind/ID.
    else if (value && typeof value === 'object' && !('kind' in value) && 'type' in value && value.type === 'number') onChange({ ...value, value: next.value });
    else onChange(next.value);
  }} />;
}
