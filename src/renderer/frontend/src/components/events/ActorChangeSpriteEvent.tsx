import { Form, Select, Typography } from 'antd';
import useAppContexts from '@/providers/contexts/AppContexts';
import { useI18n } from '@/i18n/I18n';
import useActorSelf from './useActorSelf';
import useEventScene from './useEventScene';
import type { IArgs, IScriptsElement } from '@/providers/contexts/interfaces/ISceneElement';

export default function ActorChangeSpriteEvent({ event, onValueChange }: { event: IScriptsElement; onValueChange: (id: string, args: IArgs) => void }) {
  const { spriteResources } = useAppContexts();
  const { t } = useI18n();
  const self = useActorSelf();
  const { actors } = useEventScene();
  const args = event.args ?? {};
  const update = (patch: Record<string, unknown>) => onValueChange(event.id, { ...args, ...patch });
  return <Form layout="vertical">
    <Form.Item label={t('events.state.actor')}><Select aria-label={t('events.state.actor')} showSearch optionFilterProp="label" allowClear value={args.actorId || undefined}
      options={[...self.options, { value: '__PLAYER__', label: t('values.player') }, ...actors.map((actor: any) => ({ value: actor.id, label: actor.name || actor.id }))]}
      onChange={actorId => update({ actorId: actorId ?? '' })} /></Form.Item>
    <Form.Item label={t('events.changeSprite.sprite')}><Select aria-label={t('events.changeSprite.sprite')} showSearch optionFilterProp="label" allowClear value={args.spriteId || undefined}
      status={args.spriteId && !spriteResources.some(sprite => sprite.id === args.spriteId && !sprite._deleted) ? 'error' : undefined}
      options={spriteResources.filter(sprite => !sprite._deleted).map(sprite => ({ value: sprite.id, label: sprite.name || sprite.id }))}
      onChange={spriteId => update({ spriteId: spriteId ?? '' })} /></Form.Item>
    <Typography.Text type="secondary">{t('events.changeSprite.help')}</Typography.Text>
  </Form>;
}
