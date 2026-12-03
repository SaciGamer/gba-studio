import { Alert, Space, Typography } from 'antd';
import { useSceneColorBudget } from '@/utils/sceneColorBudgets';
import { useI18n } from '@/i18n/I18n';

export default function SceneColorWarning({ sceneId }: { sceneId: string }) {
  const { t } = useI18n();
  const budget = useSceneColorBudget(sceneId);
  if (!budget || budget.total <= 255) return null;
  return <Alert type="info" showIcon data-testid="scene-color-warning-details"
    message={t('scene.colors.exceeded', { count: budget.total })}
    description={<Space direction="vertical" size={4}>
      <Typography.Text>{t('scene.colors.layerOrder')}</Typography.Text>
      <Typography.Text>{t('scene.colors.layerBadgeHint')}</Typography.Text>
      {budget.layers.map(layer => <Typography.Text key={layer.layerId} strong={layer.cumulative > 255 && layer.added > 0}>
        {t('scene.colors.layerContribution', { layer: layer.layerId, colors: layer.colors, added: layer.added, total: layer.cumulative })}
        {layer.cumulative > 255 && layer.added > 0 ? ` — ${t('scene.colors.layerExceeded')}` : ''}
      </Typography.Text>)}
    </Space>} />;
}
