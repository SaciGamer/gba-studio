import { isActiveProjectEntry } from '../../../../../shared/projectCollectionEntries';
import { withDefaultInputMap } from '../../../../../shared/inputMap';
import { NUMERIC_OPERATIONS } from '../../../../../shared/numericValues';
import useAppContexts from '@/providers/contexts/AppContexts';
import { useScriptParameterVariables } from './ScriptParameterContext';
import { useI18n } from '@/i18n/I18n';
import { IConditionValue, IIfArgs, IScriptsElement } from '@/providers/contexts/interfaces/ISceneElement';
import type { IVariableDefinition } from '@/providers/contexts/interfaces/IVariablesElement';
import { Button, Dropdown, Flex, Space, Typography } from 'antd';
import { DownOutlined } from '@/components/common/EditorIcons';
import NumericEventInput from '../NumericEventInput';
import { useEffect, useState } from 'react';

interface IfEventProps {
  event: IScriptsElement | undefined;
  onValueChange: (eventId: string, eventArgs: IIfArgs) => void;
}

const comparisons = Object.entries(NUMERIC_OPERATIONS).filter(([, operation]) => operation.group === 'comparison');

const defaultValue = (): IConditionValue => ({ kind: 'literal', type: 'number', value: 0 });

export function Operand({
  value,
  variables,
  buttonOptions,
  onChange,
}: {
  value: IConditionValue;
  variables: ReturnType<typeof useAppContexts>['variables']['variables'];
  buttonOptions: Array<{ value: string; label: string }>;
  onChange: (value: IConditionValue) => void;
}) {
  return <NumericEventInput value={value} extended={{ variables, buttonOptions, onChange }} onChange={next => {
    if (typeof next === 'number') {
      onChange({ kind: 'literal', type: 'number', value: next });
    } else if (next.kind === 'constant' && (next.constant === 'true' || next.constant === 'false')) {
      onChange({ kind: 'literal', type: 'boolean', value: next.constant === 'true' });
    } else if (next.kind === 'variable') {
      const selected = variables.find(variable => variable.id === next.variableId);
      onChange(selected ? { ...next, type: selected.type, symbol: selected.symbol } : next);
    } else {
      onChange(next);
    }
  }} />;
}

export default function IfEvent({ event, onValueChange }: IfEventProps) {
  const { t } = useI18n();
  const { variables: globalVariables, settings } = useAppContexts();
  const parameters = useScriptParameterVariables();
  const availableVariables: IVariableDefinition[] = [...parameters, ...globalVariables.variables];
  const variables = availableVariables.filter(isActiveProjectEntry);
  const buttonOptions = [
    ...['A', 'B', 'L', 'R', 'START', 'SELECT', 'UP', 'DOWN', 'LEFT', 'RIGHT'].map(button => ({ value: button, label: button })),
    ...Object.keys(withDefaultInputMap(settings?.inputMap)).map(action => ({ value: action, label: `Action: ${action}` })),
  ];
  const args = event?.args as IIfArgs | undefined;
  const [condition, setCondition] = useState<IIfArgs>({
    left: args?.left || defaultValue(),
    operator: args?.operator || '==',
    right: args?.right || defaultValue(),
  });

  useEffect(() => {
    if (args) setCondition({ left: args.left ?? defaultValue(), operator: args.operator ?? '==', right: args.right ?? defaultValue() });
  }, [args]);

  const update = (next: IIfArgs) => {
    setCondition(next);
    if (event?.id) onValueChange(event.id, next);
  };
  const operator = condition.operator ?? '==';
  const comparisonItems = comparisons.map(([key, { symbol }]) => ({
    key: symbol,
    label: <Flex justify="space-between" gap={20}>
      <span>{t(`values.operation.${key}`)}</span>
      <Typography.Text type="secondary" dir="ltr">{symbol}</Typography.Text>
    </Flex>,
  }));

  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Typography.Text strong>Condition</Typography.Text>
      <Operand value={condition.left} variables={variables} buttonOptions={buttonOptions} onChange={(left) => update({ ...condition, left })} />
      <Dropdown trigger={['click']} menu={{
        items: comparisonItems,
        selectable: true,
        selectedKeys: [operator],
        onClick: ({ key }) => update({ ...condition, operator: key as IIfArgs['operator'] }),
      }}>
        <Button aria-label={`${t('values.comparison')}: ${operator}`} icon={<DownOutlined />} iconPosition="end">
          <span dir="ltr">{operator}</span>
        </Button>
      </Dropdown>
      <Operand value={condition.right} variables={variables} buttonOptions={buttonOptions} onChange={(right) => update({ ...condition, right })} />
    </Space>
  );
}
