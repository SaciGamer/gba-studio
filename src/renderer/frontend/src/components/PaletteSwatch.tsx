import { useI18n } from '@/i18n/I18n';
import { theme } from 'antd';
import type { HTMLAttributes } from 'react';

export const PaletteSwatch = ({ colors, transparentIndex, ...props }: HTMLAttributes<HTMLSpanElement> & { colors: Array<string | undefined>; transparentIndex?: number }) => {
  const { token } = theme.useToken();
  const { t } = useI18n();
  return <span {...props} dir="ltr" style={{ width: 26, height: 26, flex: '0 0 26px', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gridTemplateRows: 'repeat(4, 1fr)', overflow: 'hidden', border: `1px solid ${token.colorBorder}`, borderRadius: 2 }}>
    {Array.from({ length: 16 }, (_, index) => {
      const color = colors[index];
      const transparent = index === transparentIndex;
      const state = transparent ? 'transparent' : color !== undefined ? 'used' : 'empty';
      const label = transparent ? t('scene.colorize.transparentColor') : color ?? t('scene.colorize.unusedColor');
      return <i key={index} title={label} aria-label={label} data-color-state={state} data-color={color} style={{ background: transparent ? `repeating-conic-gradient(${token.colorFillSecondary} 0% 25%, ${token.colorBgContainer} 0% 50%) 0 0 / 6px 6px` : color ?? token.colorFillQuaternary, outline: state === 'empty' ? `1px solid ${token.colorBorderSecondary}` : undefined }} />;
    })}
  </span>;
};

export const EmptyPaletteSlot = ({ index }: { index: number }) => {
  const { t } = useI18n();
  return (<span dir="ltr" aria-label={t("backgrounds.interface.emptyPaletteSlot", { value0: String(index + 1) })} style={{ width: 26, height: 26, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gridTemplateRows: 'repeat(4, 1fr)', overflow: 'hidden', border: '1px dashed rgba(127,127,127,.6)', borderRadius: 2 }}>
  {Array.from({ length: 16 }, (_, cell) => <i key={cell} style={{ background: cell % 2 ? 'rgba(127,127,127,.05)' : 'rgba(127,127,127,.12)' }} />)}
</span>);
};
