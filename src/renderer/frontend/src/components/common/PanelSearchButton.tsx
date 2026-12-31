import { Button, theme, Tooltip } from 'antd';
import { useI18n } from '@/i18n/I18n';
import { SearchOutlined } from './EditorIcons';

export function usePanelActionTooltip() {
  const { token } = theme.useToken();
  return {
    color: token.colorBorder,
    mouseEnterDelay: 0.1,
    styles: { root: { pointerEvents: 'none' } },
  } as const;
}

export default function PanelSearchButton({ label, open, onToggle }: {
  label?: string;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const { token } = theme.useToken();
  const name = label ?? t('common.search');
  const tooltip = usePanelActionTooltip();

  return <Tooltip {...tooltip} title={name}>
    <Button type="text" size="small" aria-label={name} aria-pressed={open} icon={<SearchOutlined aria-hidden />}
      style={{ backgroundColor: open ? token.colorPrimary : undefined }} onClick={onToggle} />
  </Tooltip>;
}
