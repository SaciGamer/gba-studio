import { ColorPicker, Select, Space, Tooltip } from 'antd';
import { useI18n } from '@/i18n/I18n';
import type { BackgroundColorMode } from '../../../../shared/backgroundColor';

interface Props {
  mode?: BackgroundColorMode;
  color?: string;
  square?: boolean;
  onChange: (value: { mode: BackgroundColorMode; color: string }) => void;
}

/** Shared Settings/event input: keep both the name and color visible. */
export default function BackgroundColorInput({ mode = 'white', color = '#000000', square = false, onChange }: Props) {
  const { t } = useI18n();
  const custom = /^#[0-9a-f]{6}$/i.test(color) ? color : '#000000';
  return <Space direction="vertical" style={{ width: '100%' }}>
    <Tooltip title={t(`backgroundColor.${mode}`)}><Select aria-label={t('backgroundColor.label')} value={mode} style={{ width: square ? 48 : 240, height: square ? 48 : undefined, maxWidth: '100%' }}
      className={square ? 'palette-slot-select' : undefined} suffixIcon={square ? null : undefined}
      popupMatchSelectWidth={square ? 240 : undefined}
      labelRender={square ? () => <span aria-hidden="true" style={{ display: 'block', width: 26, height: 26, background: mode === 'custom' ? custom : mode === 'black' ? '#000000' : '#ffffff' }} /> : undefined}
      onChange={next => onChange({ mode: next, color: custom })}
      options={(['black', 'white', 'custom'] as const).map(value => ({ value, label: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: '100%', verticalAlign: 'top' }}>
        <span aria-hidden="true" style={{ display: 'block', flexShrink: 0, width: 18, height: 18, borderRadius: 3, border: '1px solid #888', background: value === 'custom' ? custom : value === 'black' ? '#000000' : '#ffffff' }} />
        <span>{t(`backgroundColor.${value}`)}</span>
      </span> }))} /></Tooltip>
    {mode === 'custom' && <ColorPicker aria-label={t('backgroundColor.customColor')} disabledAlpha rootClassName="gba-palette-color-picker" value={custom}
      showText={value => value.toHexString().toUpperCase()} onChange={value => onChange({ mode: 'custom', color: value.toHexString() })} />}
  </Space>;
}
