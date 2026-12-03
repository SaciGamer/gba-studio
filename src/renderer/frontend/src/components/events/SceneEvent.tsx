import DirectionRadioGroup from '../DirectionRadioGroup';
import SceneLayersThumbnail from '../SceneLayersThumbnail';
import useAppContexts from "@/providers/contexts/AppContexts";
import { ISceneSettings, IScriptsElement } from "@/providers/contexts/interfaces/ISceneElement";
import { CaretDownFilled, CaretLeftFilled, CaretRightFilled, CaretUpFilled } from "@/components/common/EditorIcons";
import { Button, Flex, Form, Radio, Select, Space, Typography } from "antd";
import { useI18n } from '@/i18n/I18n';
import useActorSelf from './useActorSelf';
import StepInputNumber, { InputNumber } from '../StepInputNumber';
import NumericEventInput from '../NumericEventInput';
import { normalizeNumericValue, formatNumericValue } from '../../../../../shared/numericValues';
import { Content } from 'antd/es/layout/layout';
import { useEffect, useMemo, useRef } from 'react';
import { IChangeScene } from './interfaces/IScene';
import FadeTransitionField from './FadeTransitionField';

interface ChangeSceneEventProps {
  event: IScriptsElement | undefined;
  customTitle: (newTitle: string) => void;
  onValueChange: (eventId: string, eventArgs: IChangeScene) => void;
}

export function SceneEvent({ event, customTitle, onValueChange }: ChangeSceneEventProps) {
  // const {scenes} = useSceneContext();
  // const {backgrounds} = useSceneContext();
  // const {settingUtils} = useSettingsUtilsContext();
  const { scenes } = useAppContexts();
  const { t } = useI18n();
  const self = useActorSelf();
  const args = event?.args as IChangeScene;
  const previewArea = useRef<HTMLDivElement>(null);

  const optSpeed = [
    { value: 0, label: t('events.fade.instant') },
    { value: 1, label: t("dialogue.events.speed1Faster") },
    { value: 2, label: t("world.properties.speed2") },
    { value: 3, label: t("world.properties.speed3") },
    { value: 4, label: t("world.properties.speed4") },
    { value: 5, label: t("world.properties.speed5") },
    { value: 6, label: t("dialogue.events.speed6Slower") }
  ];

  const defaultValues = useMemo(() => {
    const initValue = SceneEvent.defaultValue(scenes);
    const scene = scenes.find(s => s.id === args?.sceneId && s._deleted !== true)
      ?? scenes.find(s => s.id === initValue.sceneId && s._deleted !== true);
    const sceneName = scene?.name || 'Unknown Scene';

    return {
      sceneId: args?.sceneId ?? initValue.sceneId,
      sceneName: sceneName,
      x: args?.x ?? initValue.x,
      y: args?.y ?? initValue.y,
      sceneWidth: scene?.width ?? 256,
      sceneHeight: scene?.height ?? 256,
      direction: args?.direction ?? initValue.direction,
      fadeSpeed: args?.fadeSpeed ?? initValue.fadeSpeed,
    };
  }, [event?.args, scenes]);

  const clampDestination = (value: number | null | undefined, limit: number) =>
    Math.max(0, Math.min(Math.max(0, Math.trunc(limit) - 1), Math.trunc(Number(value ?? 0))));
  const axisLimit = (axis: 'x' | 'y', dimension: number) => args?.[axis === 'x' ? 'xUnit' : 'yUnit'] === 'pixels' ? dimension : Math.ceil(dimension / 16);

  const updateDestination = (field: 'x' | 'y', value: any) => {
    const limit = axisLimit(field, field === 'x' ? defaultValues.sceneWidth : defaultValues.sceneHeight);
    onValueChange(event?.id!, { ...event?.args as IChangeScene, [field]: value && typeof value === 'object' ? value : { type: 'number', value: clampDestination(value, limit) } });
  };

  const selectDestinationScene = (sceneId: string) => {
    const destination = scenes.find(scene => scene.id === sceneId && !scene._deleted);
    const width = destination?.width ?? 256;
    const height = destination?.height ?? 256;
    onValueChange(event?.id!, {
      ...event?.args as IChangeScene,
      sceneId,
      x: normalizeNumericValue(defaultValues.x).kind === 'number' ? { type: 'number', value: clampDestination((normalizeNumericValue(defaultValues.x) as { value: number }).value, axisLimit('x', width)) } : defaultValues.x,
      y: normalizeNumericValue(defaultValues.y).kind === 'number' ? { type: 'number', value: clampDestination((normalizeNumericValue(defaultValues.y) as { value: number }).value, axisLimit('y', height)) } : defaultValues.y,
    });
  };

  useEffect(() => {
    const nameForId = (id: string) => id === '__SELF__' ? self.options[0]?.label ?? 'Self' : id?.slice(0, 8) || '?';
    customTitle(` To ${defaultValues.sceneName} At {${formatNumericValue(defaultValues.x, nameForId)},${formatNumericValue(defaultValues.y, nameForId)}}`);
  }, [defaultValues.sceneName, defaultValues.x, defaultValues.y, self.options[0]?.label]);

	return (
    <div ref={previewArea}><Form layout="vertical">
      <Form.Item label={ t("dialogue.events.changeScene") } style={{ flex: 1, textAlign: 'center' }}>
        <Select
          aria-label={t('dialogue.events.changeScene')}
          showSearch
          optionFilterProp="label"
          style={{ height: 40 }}
          options={scenes.filter(sf => !sf._deleted).map(scene => ({
            value: scene.id, // ID único da cena
            sceneName: scene.name || scene.id,
            label: (
              <Content style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: 8, minHeight: 36, lineHeight: 1 }}>
                <SceneLayersThumbnail scene={scene} alt={scene.name || scene.id} />
                <span>{scene.name}</span>
              </Content>
            ),
          }))}
          filterOption={(input, option) => String((option as { sceneName?: string } | undefined)?.sceneName ?? '').toLowerCase().includes(input.trim().toLowerCase())}
          value={defaultValues.sceneId}
          onChange={selectDestinationScene}
        >
        </Select>
      </Form.Item>

      <Flex gap={8} style={{ width: '100%' }}>
        {(['x', 'y'] as const).map(axis => <Form.Item key={axis} style={{ flex: 1, minWidth: 0 }}>
          <Flex align="center" gap={4}><Typography.Text style={{ fontSize: 12 }}>{axis.toUpperCase()}</Typography.Text>
            <Button type="text" size="small" aria-label={t('events.actor.coordinateUnit', { axis: axis.toUpperCase() })} title={t('events.actor.tileUnitHint')} style={{ height: 20, paddingInline: 4, fontSize: 11 }} onClick={() => onValueChange(event?.id!, { ...event?.args as IChangeScene, [axis + 'Unit']: args?.[axis === 'x' ? 'xUnit' : 'yUnit'] === 'pixels' ? 'tiles' : 'pixels' })}>{args?.[axis === 'x' ? 'xUnit' : 'yUnit'] === 'pixels' ? 'px' : t('events.actor.tiles')}</Button>
          </Flex>
          <NumericEventInput value={defaultValues[axis]} min={0} max={Math.max(0, axisLimit(axis, axis === 'x' ? defaultValues.sceneWidth : defaultValues.sceneHeight) - 1)} onChange={value => updateDestination(axis, value)} />
        </Form.Item>)}
      </Flex>

      <Flex>
        <Form.Item label={t("prefabs.direction")} style={{ flex: 1, minWidth: 0 }}>
          <DirectionRadioGroup
            optionType="button" 
            buttonStyle="solid" 
            value={defaultValues.direction}
            onChange={(e) => onValueChange(event?.id!, { ...event?.args as IChangeScene, direction: e.target.value })}
          >
              <Radio value="left" ><CaretLeftFilled /></Radio>
              <Radio value="right" ><CaretRightFilled /></Radio>
              <Radio value="up" ><CaretUpFilled /></Radio>
              <Radio value="down"><CaretDownFilled /></Radio>
          </DirectionRadioGroup>
        </Form.Item>
        <Form.Item label={t("dialogue.events.fadeSpeed")}  style={{flex: 1, marginLeft: '10px' }}>
          <NumericEventInput value={defaultValues.fadeSpeed} min={0} max={6}
            onChange={fadeSpeed => onValueChange(event?.id!, { ...event?.args as IChangeScene, fadeSpeed })}
            renderNumber={(speed, onChange) => <Select aria-label={t('dialogue.events.fadeSpeed')} showSearch value={speed} options={optSpeed} style={{ flex: 1, minWidth: 0 }} onChange={onChange} />}
          />
        </Form.Item>
      </Flex>
      {event && <FadeTransitionField eventId={event.id} expanded={event.args?.__collapse} previewArea={previewArea}
        filename={args?.transitionMask} inverted={args?.invertTransition} speed={defaultValues.fadeSpeed} reveal={false}
        onChange={(transitionMask, invertTransition) => onValueChange(event.id, { ...args, transitionMask, invertTransition })} />}
    </Form></div>
	
	);
}

SceneEvent.defaultValue = (scenes: ISceneSettings[]): IChangeScene => ({
  sceneId: scenes[0]?.id || null,
  x: { type: 'number', value: 0 },
  y: { type: 'number', value: 0 },
  xUnit: 'tiles',
  yUnit: 'tiles',
  direction: 'right',
  fadeSpeed: 2,
});

export default SceneEvent;
