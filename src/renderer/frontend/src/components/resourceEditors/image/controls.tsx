import React from 'react';
import { Button, InputNumber, theme, Tooltip, type ButtonProps, type InputNumberProps } from 'antd';
import type { LucideIcon } from 'lucide-react';
import { useI18n } from '@/i18n/I18n';

export function usePixelText() {
  const { t } = useI18n();
  return (key: string, values?: Record<string, string | number>) => t('pixelImage.' + key, values);
}

export function IconButton({ icon: Icon, label, active, shortcut, ...props }: Omit<ButtonProps, 'icon'> & {
  icon: LucideIcon; label: string; active?: boolean; shortcut?: string;
}) {
  const { token } = theme.useToken();
  return <Tooltip title={shortcut ? <>{label} <kbd dir="ltr">{shortcut}</kbd></> : label}
    mouseEnterDelay={0.35} color={token.colorBorder}>
    <Button type={active ? 'primary' : 'text'} aria-label={label} aria-pressed={active}
      icon={<Icon aria-hidden size="1em" />} {...props} />
  </Tooltip>;
}

export function NumberField({ label, value, min = 1, max = 32767, onChange, disabled, size }: {
  label: string; value: number; min?: number; max?: number; disabled?: boolean; onChange: (n: number) => void;
  size?: InputNumberProps['size'];
}) {
  return <label className="pixel-field">
    <span>{label}</span>
    <InputNumber size={size} aria-label={label} value={value} min={min} max={max} precision={0} disabled={disabled}
      style={{ width: '100%' }} onChange={n => { if (typeof n === 'number' && n >= min && n <= max) onChange(n); }} />
  </label>;
}

export function NameField({ value, onRename, label }: { value: string; onRename: (name: string) => void; label: string }) {
  const [name, setName] = React.useState(value);
  React.useEffect(() => { setName(value); }, [value]);
  return <input className="pixel-name" aria-label={label} value={name} maxLength={100} onChange={event => setName(event.target.value)}
    onBlur={event => {
      const next = event.target.value.trim();
      if (next && next !== value) onRename(next);
      else setName(value);
    }}
    onKeyDown={event => {
      if (event.key === 'Enter') event.currentTarget.blur();
      if (event.key === 'Escape') { event.currentTarget.value = value; setName(value); event.currentTarget.blur(); }
    }} />;
}
