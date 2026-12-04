import { Form, Select, Space, Typography } from 'antd';
import useAppContexts from '@/providers/contexts/AppContexts';
import { useI18n } from '@/i18n/I18n';
import type { IArgs, IScriptsElement } from '@/providers/contexts/interfaces/ISceneElement';
import { PaletteSwatch } from '../PaletteSwatch';
import { loadPaletteLibrary } from '../resourceEditors/paletteLibrary';
import useActorSelf from './useActorSelf';
import useEventScene from './useEventScene';

export default function ActorChangePaletteEvent({ event, onValueChange }: {
  event: IScriptsElement;
  onValueChange: (id: string, args: IArgs) => void;
}) {
  const { palettes } = useAppContexts();
  const { t } = useI18n();
  const self = useActorSelf();
  const { actors } = useEventScene();
  const args = event.args ?? {};
  const library = palettes.palettes.length ? palettes.palettes : loadPaletteLibrary();
  const paletteLabel = t('events.changeActorPalette.palette');
  return <Form layout="vertical">
    <Form.Item label={t('events.state.actor')}>
      <Select aria-label={t('events.state.actor')} showSearch optionFilterProp="label" value={args.actorId || undefined}
        options={[...self.options, { value: '__PLAYER__', label: t('values.player') }, ...actors.map(actor => ({ value: actor.id, label: actor.name || actor.id }))]}
        onChange={actorId => onValueChange(event.id, { ...args, actorId })} />
    </Form.Item>
    <Form.Item label={paletteLabel}>
      <Select aria-label={paletteLabel} showSearch optionFilterProp="label" value={String(args.paletteId || '') || undefined}
        status={args.paletteId && !library.some(palette => palette.id === args.paletteId) ? 'error' : undefined}
        options={library.map(palette => ({ value: palette.id, label: palette.name, colors: palette.colors }))}
        optionRender={option => <Space><PaletteSwatch colors={option.data.colors} transparentIndex={0} />{option.label}</Space>}
        onChange={paletteId => onValueChange(event.id, { ...args, paletteId })} />
    </Form.Item>
    <Typography.Text type="secondary">{t('events.description.EVENT_ACTOR_CHANGE_PALETTE')}</Typography.Text>
  </Form>;
}
