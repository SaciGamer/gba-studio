import { useRef, useState } from 'react';
import { AutoComplete, Input, Typography } from 'antd';
import type { InputRef } from 'antd';
import { parseNumericFormula } from '../../../../shared/numericFormula';
import { useI18n } from '@/i18n/I18n';
import { variableOptionLabel } from './events/variableOptions';
import useThrottledTextDraft from './events/useThrottledTextDraft';

type Props = { source: string; bindings: Record<string, string>; variables: Parameters<typeof variableOptionLabel>[0][]; disabled?: boolean; onCommit: (source: string) => void };

/** Autocomplete and typing stay local instead of rebuilding the scene per key. */
export default function FormulaInput({ source, bindings, variables, disabled, onCommit }: Props) {
  const { t } = useI18n();
  const input = useRef<InputRef>(null);
  const [range, setRange] = useState<{ start: number; end: number; query: string } | null>(null);
  const { draft, changeDraft, focus, blur } = useThrottledTextDraft(source, onCommit);
  const findVariable = (text: string, cursor: number) => {
    const match = text.slice(0, cursor).match(/\$([A-Za-z0-9_]*)$/);
    if (!match) { setRange(null); return; }
    const tail = text.slice(cursor).match(/^[A-Za-z0-9_]*/)?.[0] ?? '';
    setRange({ start: cursor - match[0].length, end: cursor + tail.length, query: match[1] });
  };
  const options: Array<{ value: string; label: string; reference: string } | { value: string; label: string; disabled: true }> = range ? variables.filter(variable => `${variable.name} ${variable.symbol} ${variable.id}`.toLowerCase().includes(range.query.toLowerCase())).map(variable => {
    const symbol = variable.symbol?.replace(/^\$/, '') || variable.name || '';
    const reference = /^[A-Za-z_][A-Za-z0-9_]*$/.test(symbol) && bindings[symbol] === variable.id ? '$' + symbol : '$[' + variable.id + ']';
    return { value: draft.slice(0, range.start) + reference + draft.slice(range.end), label: variableOptionLabel(variable, t), reference };
  }) : [];
  let invalid = false;
  // Validate committed text after the pause, allowing incomplete text while typing.
  if (draft === source && !range) { try { parseNumericFormula(source, bindings); } catch { invalid = true; } }
  return <div style={{ flex: 1, minWidth: 0 }}>
    <AutoComplete<string, (typeof options)[number]> style={{ width: '100%' }} disabled={disabled} value={draft} open={range !== null} virtual={false}
      options={options.length ? options : [{ value: '__no_variable__', label: t('values.noVariables'), disabled: true }]}
      filterOption={false} onFocus={focus} onBlur={() => { setRange(null); blur(); }}
      onChange={changeDraft}
      onSearch={text => findVariable(text, input.current?.input?.selectionStart ?? text.length)}
      onSelect={(text, option) => {
        if (!('reference' in option)) return;
        const cursor = (range?.start ?? text.length) + option.reference.length;
        setRange(null);
        changeDraft(text);
        requestAnimationFrame(() => { input.current?.focus(); input.current?.input?.setSelectionRange(cursor, cursor); });
      }}>
      <Input ref={input} aria-label={t('values.expression')} placeholder={t('values.formulaHint')} disabled={disabled}
        onClick={() => findVariable(draft, input.current?.input?.selectionStart ?? draft.length)}
        onKeyDown={event => { if (event.key === 'Escape') { setRange(null); event.stopPropagation(); } }} />
    </AutoComplete>
    {invalid && <Typography.Text type="danger" style={{ fontSize: 12 }}>{t('values.formulaInvalid')}</Typography.Text>}
  </div>;
}
