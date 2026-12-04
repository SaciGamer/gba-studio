import { isActiveProjectEntry } from '../../../../../shared/projectCollectionEntries';
import useAppContexts from '@/providers/contexts/AppContexts';
import { IVariableBooleanArgs, IVariableSetValueArgs, IVariableValue, IScriptsElement } from '@/providers/contexts/interfaces/ISceneElement';
import { EVariableType, IVariableDefinition, VariableValue } from '@/providers/contexts/interfaces/IVariablesElement';
import { Button, Flex, Select, Space, Typography } from 'antd';
import NumericEventInput from '../NumericEventInput';
import type { NumericValue } from '../../../../../shared/numericValues';
import { useEffect, useState } from 'react';
import { EEvents } from './interfaces/IEvents';
import { useScriptParameterVariables } from './ScriptParameterContext';
import { variableOptions } from './variableOptions';
import { useI18n } from '@/i18n/I18n';

interface VariableEventProps {
  event: IScriptsElement | undefined;
  onValueChange: (eventId: string, eventArgs: any) => void;
}


const valueForType = (type: EVariableType): VariableValue => type === 'number' ? 0 : type === 'boolean' ? false : '';

function VariableSelector({
  value,
  variables,
  onChange,
}: {
  value: string;
  variables: IVariableDefinition[];
  onChange: (variable: IVariableDefinition) => void;
}) {
  const { t } = useI18n();
  return (
    <Space.Compact block style={{ width: 0, minWidth: 0, flex: '1 1 0' }}>
      <Button type="text" style={{ width: 42, flex: '0 0 42px', paddingInline: 0, fontWeight: 600 }}>$</Button>
      <Select
        aria-label="Variable"
        showSearch optionFilterProp="label"
        style={{ minWidth: 0, flex: 1 }}
        placeholder="Variable"
        value={value || undefined}
        options={variableOptions(variables, t)}
        onChange={(id: string) => {
          const variable = variables.find(item => item.id === id);
          if (variable) onChange(variable);
        }}
      />
    </Space.Compact>
  );
}

export default function VariableEvent({ event, onValueChange }: VariableEventProps) {
  const { t } = useI18n();
  const { variables: globalVariables } = useAppContexts();
  const parameters = useScriptParameterVariables();
  const availableVariables: IVariableDefinition[] = [...parameters, ...globalVariables.variables];
  const variables = availableVariables.filter(isActiveProjectEntry);
  const [variableId, setVariableId] = useState('');
  const [value, setValue] = useState<IVariableValue | NumericValue>({ kind: 'literal', type: 'number', value: 0 });
  const selectedVariable = variables.find(variable => variable.id === variableId);
  const type = selectedVariable?.type || 'number';

  useEffect(() => {
    const args = event?.args as Partial<IVariableSetValueArgs & IVariableBooleanArgs> | undefined;
    setVariableId(args?.variableId || '');
    if (args && 'value' in args && args.value) setValue(args.value);
  }, [event]);

  const update = (patch: Record<string, unknown>) => {
    if (!event?.id) return;
    onValueChange(event.id, { ...event.args, ...patch });
  };

  if (event?.command === EEvents.LOCAL_VARIABLE_RESET) {
    return <Typography.Text type="secondary">{t('events.variables.resetLocalHelp')}</Typography.Text>;
  }
  if (event?.command === EEvents.VARIABLE_RESET_ALL) {
    return <Typography.Text type="secondary">{t('events.variables.resetAllHelp')}</Typography.Text>;
  }

  const selectVariable = (variable: IVariableDefinition) => {
    const nextValue = value.kind === 'literal'
      ? value.type === variable.type || (value.type === 'boolean' && variable.type !== 'string') ? value : { kind: 'literal' as const, type: variable.type, value: valueForType(variable.type) }
      : variable.type === 'string' ? { kind: 'literal' as const, type: variable.type, value: '' }
        : value.kind === 'variable' ? { kind: 'variable' as const, variableId: value.variableId } : value;
    setVariableId(variable.id);
    setValue(nextValue);
    update({ variableId: variable.id, variableSymbol: variable.symbol, ...(event?.command === EEvents.VARIABLE ? { value: nextValue } : {}) });
  };

  const changeValue = (next: IVariableValue | NumericValue | number) => {
    const source = typeof next !== 'number' && next.kind === 'variable' && type === 'string'
      ? variables.find(variable => variable.id === next.variableId && variable.type === 'string')
      : undefined;
    const operand = typeof next === 'number'
      ? { kind: 'literal' as const, type, value: type === 'boolean' ? next !== 0 : next }
      : source ? { kind: 'variable' as const, variableId: source.id, symbol: source.symbol, type: source.type } : next;
    setValue(operand);
    update({ value: operand });
  };

  return (
    <Flex vertical gap={8} style={{ width: '100%', minWidth: 0 }}>
      <Flex align="center" gap={8} style={{ width: '100%' }}>
        <Typography.Text style={{ width: 56, flex: '0 0 56px' }}>Variable</Typography.Text>
        <VariableSelector value={variableId} variables={variables} onChange={selectVariable} />
      </Flex>
      {event?.command === EEvents.VARIABLE && (
        <Flex align="center" gap={8} style={{ width: '100%' }}>
          <Typography.Text style={{ width: 56, flex: '0 0 56px' }}>Value</Typography.Text>
          <NumericEventInput style={{ flex: '1 1 0', width: 0, minWidth: 0 }}
            extended={type === 'string' ? { textOnly: true, onChange: next => { if (next.kind === 'literal') changeValue(next); } } : undefined}
            renderNumber={type === 'boolean' ? (number, onChange) => <Select value={number !== 0} style={{ flex: 1, minWidth: 0 }} options={[{ value: true, label: 'True' }, { value: false, label: 'False' }]} onChange={value => onChange(value ? 1 : 0)} /> : undefined}
            value={value} onChange={changeValue} />
        </Flex>
      )}
    </Flex>
  );
}
