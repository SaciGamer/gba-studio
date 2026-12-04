import React, { useState } from 'react';
import { Form, Select, Switch } from 'antd';
import { useI18n } from '@/i18n/I18n';
import { ACTOR_COPY_CATEGORIES, LEGACY_ACTOR_COPY_PROPERTIES, ACTOR_COPY_INVERT_AXES, ACTOR_COPY_INVERTIBLE, actorCopyInversions, actorCopySelection, type ActorCopyProperty } from '../../../../../shared/events/actorCopy';

export default function ActorCopyPropertiesFields({ args, update }: {
  args: Record<string, unknown>; update: (patch: Record<string, unknown>) => void;
}) {
  const { t } = useI18n();
  let properties: ActorCopyProperty[];
  try { properties = actorCopySelection(args); } catch { properties = []; }
  let inversions: ReturnType<typeof actorCopyInversions>;
  try { inversions = actorCopyInversions(args); } catch { inversions = actorCopyInversions({}); }
  const invert = (patch: Record<string, unknown>) => update({ invertVertical: false, directionInvert: ACTOR_COPY_INVERT_AXES[inversions.direction], animationInvert: ACTOR_COPY_INVERT_AXES[inversions.animation], invertedProperties: inversions.properties, ...patch });
  const [categories, setCategories] = useState<string[]>(() => ACTOR_COPY_CATEGORIES
    .filter(category => category.properties.some(property => properties.includes(property))).map(category => category.key));
  const save = (selection: readonly string[]) => update({
    ...Object.fromEntries(LEGACY_ACTOR_COPY_PROPERTIES.map(property => [property, undefined])), properties: selection,
  });
  return <>
    <Form.Item label={t('events.copyActor.categories')}>
      <Select mode="multiple" aria-label={t('events.copyActor.categories')} style={{ width: '100%' }} allowClear
        value={categories} optionFilterProp="label"
        options={ACTOR_COPY_CATEGORIES.map(category => ({ value: category.key, label: t('events.copyActor.category.' + category.key) }))}
        onChange={next => {
          setCategories(next);
          save(ACTOR_COPY_CATEGORIES.filter(category => next.includes(category.key)).flatMap(category =>
            categories.includes(category.key) ? category.properties.filter(property => properties.includes(property)) : [...category.properties]));
        }} />
    </Form.Item>
    {ACTOR_COPY_CATEGORIES.filter(category => categories.includes(category.key)).map(category => <React.Fragment key={category.key}>
      <Form.Item label={t('events.copyActor.category.' + category.key)}>
        <Select mode="multiple" aria-label={t('events.copyActor.category.' + category.key)} allowClear style={{ width: '100%' }}
          value={category.properties.filter(property => properties.includes(property))} optionFilterProp="label"
          options={category.properties.map(property => ({ value: property, label: t('events.copyActor.property.' + property) }))}
          onChange={selection => save([...properties.filter(property => !(category.properties as readonly string[]).includes(property)), ...selection])} />
      </Form.Item>
      {((category.key === 'position' && properties.includes('direction')) || (category.key === 'animation' && properties.includes('animationClip'))) &&
        <Form.Item label={t('events.copyActor.' + (category.key === 'position' ? 'directionInvert' : 'animationInvert'))}>
          <Select aria-label={t('events.copyActor.' + (category.key === 'position' ? 'directionInvert' : 'animationInvert'))}
            value={ACTOR_COPY_INVERT_AXES[category.key === 'position' ? inversions.direction : inversions.animation]}
            options={ACTOR_COPY_INVERT_AXES.map(value => ({ value, label: t('events.copyActor.axis.' + value) }))}
            onChange={value => invert({ [category.key === 'position' ? 'directionInvert' : 'animationInvert']: value })} />
        </Form.Item>}
      {category.properties.filter(property => properties.includes(property) && (ACTOR_COPY_INVERTIBLE as readonly string[]).includes(property)).map(property =>
        <Form.Item key={property} label={t('events.copyActor.invertValue') + ': ' + t('events.copyActor.property.' + property)}>
          <Switch aria-label={t('events.copyActor.invertValue') + ': ' + t('events.copyActor.property.' + property)} checked={inversions.properties.includes(property)}
            onChange={checked => invert({ invertedProperties: checked ? [...inversions.properties, property] : inversions.properties.filter(value => value !== property) })} />
        </Form.Item>)}
    </React.Fragment>)}
  </>;
}
