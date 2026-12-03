import { Form, Select } from 'antd';
import { useI18n } from '@/i18n/I18n';
import useActorSelf from './useActorSelf';
import useEventScene from './useEventScene';
import { useActorSprites } from './ActorSpriteContext';
import type { IArgs, IScriptsElement } from '@/providers/contexts/interfaces/ISceneElement';

export default function ActorStateEvent({ event, onValueChange }: { event: IScriptsElement; onValueChange: (id: string, args: IArgs) => void }) {
  const { t } = useI18n();
  const self = useActorSelf();
  const args = event.args as { actorId?: string; stateId?: string };
  const { actors } = useEventScene();
  const { states } = useActorSprites(event);
  const update = (patch: Record<string, unknown>) => onValueChange(event.id, { ...event.args, ...patch });
  return <Form layout="vertical">
    <Form.Item label={t('events.state.actor')}><Select aria-label={t('events.state.actor')} showSearch optionFilterProp="label" allowClear value={args?.actorId || undefined} placeholder={t('events.state.selectActor')}
      options={[...self.options, { value: '__PLAYER__', label: t('values.player') }, ...actors.map(actor => ({ value: actor.id, label: actor.name || actor.id }))]} onChange={actorId => update({ actorId: actorId ?? '', stateId: '' })} /></Form.Item>
    <Form.Item label={t('events.state.main')} validateStatus={args?.stateId && !states.some(state => state.id === args.stateId) ? 'error' : undefined} help={args?.stateId && !states.some(state => state.id === args.stateId) ? t('events.changeSprite.invalidState') : undefined}><Select aria-label={t('events.state.main')} showSearch optionFilterProp="label" allowClear value={args?.stateId || undefined} disabled={!args?.actorId} placeholder={t('events.state.selectState')}
      options={states.map(state => ({ value: state.id, label: state.name || state.id }))} onChange={stateId => update({ stateId: stateId ?? '' })} /></Form.Item>
  </Form>;
}
