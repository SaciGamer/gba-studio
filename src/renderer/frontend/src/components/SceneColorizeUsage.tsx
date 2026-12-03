import { Flex, Space, Tooltip, Typography } from 'antd';
import { PaletteSwatch } from './PaletteSwatch';
import { useI18n } from '@/i18n/I18n';
import { useSceneColorBudget } from '@/utils/sceneColorBudgets';

export default function SceneColorizeUsage({ sceneId, palettes }: { sceneId: string; palettes: Array<{ id: string; name?: string; colors?: string[] }> }) {
  const { t } = useI18n();
  const budget = useSceneColorBudget(sceneId);
  const colorHex = (color: number) => '#' + [color & 31, color >> 5 & 31, color >> 10 & 31].map(channel => Math.round(channel * 255 / 31).toString(16).padStart(2, '0')).join('');
  return <Space direction="vertical" size={4} style={{ width: '100%' }} data-testid="scene-colorize-usage">
    <Tooltip title={t('scene.colorize.sharedBudget')} placement="top" trigger={['hover', 'focus']}>
    <Typography.Text tabIndex={0} style={{ cursor: 'help' }} type={budget && budget.total > 255 ? 'warning' : 'secondary'}>
      {budget ? t('scene.colors.counter', { count: budget.total }) : t('scene.colorize.calculating')}
    </Typography.Text>
    </Tooltip>
      <Typography.Text type="secondary">{t('scene.colorize.appliedPalettes')}</Typography.Text>
      <Flex gap={6} style={{ overflowX: 'auto', paddingBottom: 4 }} data-testid="scene-applied-palette-slots">
        {!palettes.length && <Space direction="vertical" size={4}>
          <Typography.Text type="secondary">{t('scene.colorize.noAppliedPalettes')}</Typography.Text>
          <PaletteSwatch aria-hidden="true" colors={[]} />
        </Space>}
        {palettes.map(palette => <Tooltip key={palette.id} title={palette.name}>
          <PaletteSwatch tabIndex={0} aria-label={palette.name} colors={palette.colors ?? []} />
        </Tooltip>)}
      </Flex>
      <Typography.Text type="secondary">{t('scene.colorize.usedColors')}</Typography.Text>
      <Flex gap={6} wrap="wrap" style={{ paddingBottom: 4 }} data-testid="scene-used-color-slots" data-full={budget && budget.total >= 255 ? 'true' : 'false'}>
        {Array.from({ length: 16 }, (_, bank) => <PaletteSwatch key={bank} transparentIndex={bank === 0 ? 0 : undefined} colors={Array.from({ length: 16 }, (_, cell) => {
            const index = bank * 16 + cell;
            const color = index > 0 ? budget?.colors[index - 1] : undefined;
            return color !== undefined ? colorHex(color) : undefined;
          })} />)}
      </Flex>
      {budget && budget.total > 255 && <Typography.Text type="warning">{t('scene.colorize.overflowColors', { count: budget.total - 255 })}</Typography.Text>}
  </Space>;
}
