import { projectImageUrl } from '@/utils/projectAssetCache';
import { createSpriteResource } from '../../../../shared/spriteIdentity';
import { mapImageAssetReferences } from '../../../../shared/imageAssetIdentity';
import { LinkOutlined } from '@/components/common/EditorIcons';
import { resolvePrefabInstance, unlinkPrefabInstance, updatePrefabEventOverrides, applyPrefabEventOverrides } from '../../../../shared/prefabInstances';
import { resizeSceneTileMaps } from '@/utils/resizeSceneTileMaps';
import NameInput, { useNameHoverStyle } from './NameHover';
import useSceneObjectSnapSize from '@/utils/useSceneObjectSnapSize';
import { sceneObjectAxisBounds, sceneObjectAxisPosition } from '@/utils/sceneObjectPosition';
import ActorOffscreenControl from './ActorOffscreenControl';
import { AttentionLabel, WarningField } from './WarningIndicator';
import AdditionalEventWarnings from './events/AdditionalEventWarnings';
import SceneColorWarning from './SceneColorWarning';
import SceneColorizeUsage from './SceneColorizeUsage';
import { useSceneColorBudget } from '@/utils/sceneColorBudgets';
import { usesIndexedBackgroundColorBudget } from '@/utils/sceneColorBudgetEligibility';
import { hasAssetReferenceWarning } from '../../../../shared/events/sceneReferenceCleanup';
import { trackerInstrumentOptions, trackerInstrumentHierarchyColor, trackerInstrumentHierarchyNumber } from '@/utils/trackerInstrumentOptions';
import PlayerSpriteSheetField from './PlayerSpriteSheetField';
import DirectionRadioGroup from './DirectionRadioGroup';
import ResourceNameInput from './ResourceNameInput';
import useAppContexts from '@/providers/contexts/AppContexts';
import { sceneSearchAfterSelection } from '@/utils/sceneSearch';
import { EImageType, ETypeScene, IBackgroundElement, ISceneActor, ISceneSettings, ISceneTrigger, IScriptsElement } from '@/providers/contexts/interfaces/ISceneElement';
import { EVariableType, IVariableDefinition, VariableValue } from '@/providers/contexts/interfaces/IVariablesElement';
import { IScriptDefinition } from '@/providers/contexts/interfaces/IScriptElement';
import { exposeScriptInputs, scriptUsesParameter } from '../../../../shared/scriptParameters';
import { ScriptParameterContext } from './events/ScriptParameterContext';
import ScriptInputs from './events/ScriptInputs';
import { AudioMutedOutlined, SoundOutlined, ArrowRightOutlined, AudioOutlined, BgColorsOutlined, CaretDownFilled, CaretLeftFilled, CaretRightFilled, CaretUpFilled, CopyOutlined, DeleteOutlined, PictureOutlined, SettingOutlined } from '@/components/common/EditorIcons';
import { Alert, App, Button, Checkbox, ColorPicker, ConfigProvider, Descriptions, Divider, Dropdown, Flex, Form, Input, Layout, Modal, Radio, Segmented, Select, Skeleton, Slider, Space, Tabs, Tag, theme, Tooltip, Typography } from 'antd';
import { countEventAttention, countObjectAttention } from '../../../../shared/events/eventAttention';
import StepInputNumber, { InputNumber } from './StepInputNumber';
import React, { startTransition, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ElementContext, SettingsUtilsContext } from '@/providers/Providers';
import { SceneEventActivity } from './events/SceneEventActivity';
import { v4 as uuidv4, validate as isUuid } from 'uuid';
import { BackgroundSelector } from './BackgroundSelector';
import CollapseEventManager, { EventCollapseChevron } from './events/CollapseEventManager';
import SelectNewEvent from './events/SelectNewEvent';
import FlowEditorManager from './events/FlowEditorManager';
import RightPanelGWSettings from './RightPanelGWSettings';
// TODO(restore-shooter-game): re-import CombatConfigEditor and ShooterConfigEditor when restoring Shooter scene configuration.
import { EEvents } from './events/interfaces/IEvents';
import { getPaletteSlotOptions, getPreviewPalettes, loadPaletteLibrary } from './resourceEditors/paletteLibrary';
import imgPlaceholder from '@/img/placeholder.png';
import { joinLocalAssetPath } from '@/utils/localAssetUrl';
import { loadPaletteTransparentImage } from '@/utils/paletteTransparency';
import { collectReferenceLocations, ReferenceLocation } from '@/utils/referenceLocations';
import TileAnimationEditor from './TileAnimationEditor';
import { useI18n } from '@/i18n/I18n';
import TilesetAutoTileView, { AutoTileSlot, AutoTileTilesetImage } from './TilesetAutoTileView';
import { loadTilesetAssets } from '@/utils/tilesetAssets';
import { renamedAssetPath, type ImageRename } from '@/utils/imageAssetRename';
import { AUTO_TILE_VIEW_KEY, loadAutoTileAssets, toAutoTileSourceKey } from '@/utils/autoTileAssets';
import { BLOB47_MASK_INDEX, BLOB47_MASKS, getBlob47Mask } from '@/utils/blobAutoTile';
import { getEventDepthColor } from './events/EventColors';
import { ISpriteSettings } from '@/providers/contexts/interfaces/ISpriteElement';
import { useMusicEditorWorkspace } from './resourceEditors/MusicEditorWorkspace';
import MusicDial from './resourceEditors/MusicDial';
import MusicInstrumentEnvelopeEditor from './resourceEditors/MusicInstrumentEnvelopeEditor';
import MusicInstrumentZoneEditor from './resourceEditors/MusicInstrumentZoneEditor';
import { quantizeTrackerNotePan } from '@/utils/trackerNotePan';
import { sanitizeMusicAssetName } from '@/utils/musicAssetName';
import type { IPrefabDefinition } from '@/providers/contexts/interfaces/IPrefabElement';

const { useToken } = theme;
const { Content } = Layout;

const actorMoveSpeedOptions = [
  { value: 0.25, label: "Speed ¼ (Slower)", labelKey: "world.properties.speedSlower", ppf: '0.25 PPF' },
  { value: 0.5, label: "Speed ½", labelKey: "world.properties.speed", ppf: '0.5 PPF' },
  { value: 1, label: "Speed 1", labelKey: "world.properties.speed1", ppf: '1 PPF' },
  { value: 2, label: "Speed 2", labelKey: "world.properties.speed2", ppf: '2 PPF' },
  { value: 3, label: "Speed 3", labelKey: "world.properties.speed3", ppf: '3 PPF' },
  { value: 4, label: "Speed 4 (Faster)", labelKey: "world.properties.speed4Faster", ppf: '4 PPF' },
];
const actorAnimationSpeedOptions = [
  { value: 0, label: "None", labelKey: "events.motion.none", fps: '0' },
  { value: 1, label: "Speed 1 (Slower)", labelKey: "world.properties.speed1Slower", fps: '0.47 FPS' },
  { value: 2, label: "Speed 2", labelKey: "world.properties.speed2", fps: '0.94 FPS' },
  { value: 3, label: "Speed 3", labelKey: "world.properties.speed3", fps: '1.88 FPS' },
  { value: 4, label: "Speed 4", labelKey: "world.properties.speed4", fps: '3.75 FPS' },
  { value: 5, label: "Speed 5", labelKey: "world.properties.speed5", fps: '7.5 FPS' },
  { value: 6, label: "Speed 6", labelKey: "world.properties.speed6", fps: '15 FPS' },
  { value: 7, label: "Speed 7", labelKey: "world.properties.speed7", fps: '30 FPS' },
];

const PlayerSpriteOption: React.FC<{ name: string; path: string }> = ({ name, path }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
    <span
      aria-hidden="true"
      style={{
        width: 16,
        height: 16,
        overflow: 'hidden',
        flex: '0 0 16px',
        lineHeight: 0,
      }}
    >
      <img
        src={path}
        alt=""
        style={{ display: 'block', imageRendering: 'pixelated' }}
      />
    </span>
    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
  </span>
);

const getVariableDefaultName = (symbol: string): string => {
  const readableName = symbol.replace(/^variable_?/i, '').replace(/_/g, ' ').trim();
  if (!readableName) return symbol;

  return `Variable ${readableName}`;
};

const ReferenceList: React.FC<{ locations: ReferenceLocation[]; onSelect: (location: ReferenceLocation) => void; sceneNameOnly?: boolean }> = ({ locations, onSelect, sceneNameOnly }) => {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const references = locations.length === 0 ? <Typography.Text type="secondary">{t('world.properties.noReferencesFound')}</Typography.Text> : locations.map((location, index) => (
      <span key={`${location.scene ?? ''}-${location.script ?? ''}-${location.event ?? ''}-${index}`} style={{ display: sceneNameOnly ? 'inline' : 'block' }}><Typography.Link onClick={() => onSelect(location)}>
        {sceneNameOnly ? location.scene || location.script : [location.scene && t('world.references.scene', { name: location.scene }), location.script && t('world.references.script', { name: location.script }), location.event && t('world.references.event', { name: location.event })].filter(Boolean).join(', ')}
        {sceneNameOnly && index < locations.length - 1 ? ';' : ''}
      </Typography.Link>{sceneNameOnly && index < locations.length - 1 ? ' ' : ''}</span>
    ));
  const title = t('world.properties.usedIn');
  return (
  <div style={{ width: '100%', padding: '2px 10px', boxSizing: 'border-box', lineHeight: '22px' }}>
    {locations.length > 0 ? (
      <details onToggle={event => setExpanded(event.currentTarget.open)}>
        <summary style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <EventCollapseChevron expanded={expanded} style={{ fontSize: 10 }} />
          <Typography.Text type="secondary">{title} ({locations.length})</Typography.Text>
        </summary>
        {references}
      </details>
    ) : (
      <>
        <Typography.Text type="secondary" style={{ display: 'block' }}>{title}</Typography.Text>
        {references}
      </>
    )}
  </div>
  );
};

const useReferenceNavigation = () => {
  const { scenes, scripts, setSettingUtils, setElementSelected } = useAppContexts();
  return (location: ReferenceLocation) => {
    const scene = scenes.find(item => !item._deleted && (location.sceneId
      ? item.id === location.sceneId : (item.name || item.id) === location.scene));
    const referencedScript = !scene && scripts.scripts.find(item => location.scriptId
      ? item.id === location.scriptId : (item.name || item.id) === location.script);
    const object = scene && location.sceneObject ? { sceneId: scene.id, ...location.sceneObject } : null;
    setSettingUtils(previous => ({
      ...previous,
      selectedSceneIds: scene ? [scene.id] : [],
      worldSceneSearch: sceneSearchAfterSelection(previous.worldSceneSearch, scene),
      tileEditSceneId: object?.sceneId ?? null,
      tileEditLayerId: object ? 4 : null,
      activeSceneObject: object,
      activeTriggerId: object?.type === 'trigger' ? object.id : null,
      activeButton: 'select',
      activeSubButton: '',
      referenceTarget: { eventId: location.eventId, tab: location.tab, requestId: Date.now() },
    }));
    setElementSelected(scene ? { ...scene, _recenter: true, _recenterTarget: object ? { type: object.type, id: object.id } : undefined }
      : referencedScript ? { ...referencedScript, script: referencedScript.events, _resourceType: 'script' } : null);
  };
};

const VariableSettingsForm: React.FC<{ variable: IVariableDefinition }> = ({ variable }) => {
  const { t } = useI18n();
  const { variables, scripts, scenes, setVariables, setElementSelected, setSettingUtils } = useAppContexts();
  const defaultName = getVariableDefaultName(variable.symbol);

  const updateVariable = (patch: Partial<IVariableDefinition>) => {
    const updatedVariable = { ...variable, ...patch };
    setVariables(prev => ({
      ...prev,
      variables: prev.variables.map(item => item.id === variable.id ? updatedVariable : item),
      _saved: false,
    }));
    setElementSelected({ ...updatedVariable, _resourceType: 'variables' });
  };

  const changeType = (type: EVariableType) => {
    const initialValue: VariableValue = type === 'number' ? 0 : type === 'boolean' ? false : '';
    updateVariable({ type, initialValue });
  };

  const locations = collectReferenceLocations(scenes, scripts.scripts, variable.id, 'variable');
  const selectReference = useReferenceNavigation();

  return (
    <Space direction="vertical" size={0} style={{ width: '100%', minWidth: 0, alignItems: 'stretch' }}>
      <ResourceNameInput name={variable.name || ''} defaultName={defaultName} label={t("world.properties.variableName")} onChange={name => updateVariable({ name })} />
      <Divider style={{ margin: 0 }} />
      <ReferenceList key={variable.id} locations={locations} onSelect={selectReference} />
      <Space direction="vertical" style={{ width: '100%', padding: 10 }}>
        <Typography.Text strong>{t("world.properties.variableSettings")}</Typography.Text>
      <Select<EVariableType>
        aria-label={t("world.properties.variableType")}
        style={{ width: '100%' }}
        value={variable.type}
        options={[
          { value: 'number', label: t("scripts.type.number") },
          { value: 'boolean', label: t("scripts.type.boolean") },
          { value: 'string', label: t("world.properties.string") },
        ]}
        onChange={changeType}
      />
      {variable.type === 'number' && (
        <StepInputNumber
          aria-label={t("world.properties.variableInitialValue")}
          addonBefore={t("world.properties.initialValue")}
          style={{ width: '100%' }}
          value={variable.initialValue as number}
          onChange={(value) => updateVariable({ initialValue: value ?? 0 })}
        />
      )}
      {variable.type === 'boolean' && (
        <Space.Compact style={{ width: '100%' }}>
          <Space.Addon>{t("world.properties.initialValue")}</Space.Addon>
          <Select<string>
            aria-label={t("world.properties.variableInitialValue")}
            style={{ flex: 1, minWidth: 0 }}
            value={String(variable.initialValue as boolean)}
            options={[{ value: 'true', label: t("events.switch.true") }, { value: 'false', label: t("events.switch.false") }]}
            onChange={(value) => updateVariable({ initialValue: value === 'true' })}
          />
        </Space.Compact>
      )}
      {variable.type === 'string' && (
        <Space.Compact style={{ width: '100%' }}>
          <Space.Addon>{t("world.properties.initialValue")}</Space.Addon>
          <Input
            aria-label={t("world.properties.variableInitialValue")}
            style={{ flex: 1, minWidth: 0 }}
            value={variable.initialValue as string}
            onChange={(event) => updateVariable({ initialValue: event.target.value })}
          />
        </Space.Compact>
      )}
      </Space>
    </Space>
  );
};

const ScriptSettingsForm: React.FC<{ script: IScriptDefinition }> = ({ script }) => {
  const { t } = useI18n();
  const { scripts, scenes, setScripts, setElementSelected, setSettingUtils } = useAppContexts();
  const scriptIndex = scripts.scripts.findIndex(item => item.id === script.id);
  const defaultName = `Script ${Math.max(0, scriptIndex)}`;
  const updateScript = (patch: Partial<IScriptDefinition>) => {
    if (patch.events || patch.parameters) patch = { ...patch, ...exposeScriptInputs(patch.events ?? script.events, patch.parameters ?? script.parameters) };
    const updated = { ...script, ...patch, ...(patch.events ? { script: patch.events } : {}), _saved: false };
    setScripts(previous => ({ ...previous, scripts: previous.scripts.map(item => item.id === script.id ? updated : item), _saved: false }));
    setElementSelected({ ...updated, script: updated.events, _resourceType: 'script' });
  };
  const locations = collectReferenceLocations(scenes, scripts.scripts, script.id, 'script');
  const selectReference = useReferenceNavigation();
  return <Content><ScriptParameterContext.Provider value={script.parameters ?? []}><Space direction="vertical" size={0} style={{ width: '100%', minWidth: 0, alignItems: 'stretch' }}>
    <ResourceNameInput name={script.name || ''} defaultName={defaultName} label={defaultName} onChange={name => updateScript({ name })} />
    <Divider style={{ margin: 0 }} />
    <ReferenceList key={script.id} sceneNameOnly locations={locations} onSelect={selectReference} />
    <Space direction="vertical" size={4} style={{ width: '100%', padding: '8px 10px', boxSizing: 'border-box' }}>
    <Typography.Text type="secondary">{t('scripts.description')}</Typography.Text>
    <Input.TextArea aria-label={t('scripts.description')} placeholder={t('scripts.descriptionPlaceholder')} value={script.description ?? ''} autoSize={{ minRows: 2, maxRows: 6 }} onChange={event => updateScript({ description: event.target.value })} />
    <ScriptInputs key={script.id} parameters={script.parameters ?? []} onChange={parameters => updateScript({ parameters })} canRemove={id => !scriptUsesParameter([script.events, ...Object.values(script.eventGraphs ?? {}).map(graph => graph.nodes)], id)} />
    </Space>
    <AdditionalEventWarnings visibleFields={['events']} value={script} onChange={updateScript} />
    <Tabs style={{ paddingBottom: 10 }} tabBarStyle={{ paddingInline: 8 }} items={[{
      key: 'script',
      label: t('events.attentionLocation.script'),
      children: <DeferredEventSection>{() => (
        <Space direction="vertical" style={{ width: '100%', minWidth: 0, alignItems: 'stretch' }}>
          <CollapseEventManager scripts={script.events} onScriptsChange={events => updateScript({ events })} />
          <SelectNewEvent tabIndex="1" onEventCreated={event => updateScript({ events: [...script.events, event] })} />
        </Space>
      )}</DeferredEventSection>,
    }]} />
  </Space></ScriptParameterContext.Provider></Content>;
};

const ActorSpriteSheetPicker: React.FC<{ tilesets: any[]; spriteFiles: any[]; spriteId?: string; warning?: boolean; onSpriteSelected: (spriteId?: string) => void }> = ({ tilesets, spriteFiles, spriteId, warning, onSpriteSelected }) => {
  const { t } = useI18n();
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const { spriteResources, setSpriteResources } = useAppContexts();
  const [tilesetId, setTilesetId] = useState<string>();
  const [open, setOpen] = useState(false);
  const [tileSize, setTileSize] = useState<8 | 16 | 32>(16);
  const [zoom, setZoom] = useState(100);
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [crop, setCrop] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const pickerViewportRef = useRef<HTMLDivElement | null>(null);
  const pickerPanStartRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(null);
  const cropDragRef = useRef<{ startX: number; startY: number; endX: number; endY: number } | null>(null);
  const [isPanningPicker, setIsPanningPicker] = useState(false);
  const tileset = tilesets.find(item => item.id === tilesetId);
  const displayScale = zoom / 100;
  const selectedCompositeParts = crop ? (() => {
    const shapes = [[8, 8], [16, 8], [8, 16], [16, 16], [32, 8], [8, 32], [32, 16], [16, 32], [32, 32], [64, 32], [32, 64], [64, 64]];
    const shape = shapes.slice().sort((a, b) => {
      const ac = Math.ceil(crop.width / a[0]) * Math.ceil(crop.height / a[1]);
      const bc = Math.ceil(crop.width / b[0]) * Math.ceil(crop.height / b[1]);
      return ac * a[0] * a[1] - bc * b[0] * b[1] || ac - bc || b[0] * b[1] - a[0] * a[1];
    })[0];
    return Math.ceil(crop.width / shape[0]) * Math.ceil(crop.height / shape[1]);
  })() : 0;
  const selectedCompositePixels = crop ? (() => {
    const shapes = [[8, 8], [16, 8], [8, 16], [16, 16], [32, 8], [8, 32], [32, 16], [16, 32], [32, 32], [64, 32], [32, 64], [64, 64]];
    const shape = shapes.slice().sort((a, b) => {
      const ac = Math.ceil(crop.width / a[0]) * Math.ceil(crop.height / a[1]);
      const bc = Math.ceil(crop.width / b[0]) * Math.ceil(crop.height / b[1]);
      return ac * a[0] * a[1] - bc * b[0] * b[1] || ac - bc || b[0] * b[1] - a[0] * a[1];
    })[0];
    return Math.ceil(crop.width / shape[0]) * Math.ceil(crop.height / shape[1]) * shape[0] * shape[1];
  })() : 0;
  const displayWidth = imageSize.width * displayScale;

  useEffect(() => {
    setImageSize({ width: 0, height: 0 });
    setCrop(null);
    setZoom(100);
    if (pickerViewportRef.current) {
      pickerViewportRef.current.scrollLeft = 0;
      pickerViewportRef.current.scrollTop = 0;
    }
  }, [tilesetId]);

  const setPickerTileSize = (size: 8 | 16 | 32) => {
    setTileSize(size);
    setCrop(null);
  };

  const handlePickerWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    event.stopPropagation();
    setZoom(previous => Math.max(50, Math.min(400, previous + (event.deltaY < 0 ? 25 : -25))));
  };

  const handlePickerPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 1) return;
    const viewport = pickerViewportRef.current;
    if (!viewport) return;
    event.preventDefault();
    pickerPanStartRef.current = { x: event.clientX, y: event.clientY, scrollLeft: viewport.scrollLeft, scrollTop: viewport.scrollTop };
    setIsPanningPicker(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePickerPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = pickerPanStartRef.current;
    const viewport = pickerViewportRef.current;
    if (!start || !viewport) return;
    viewport.scrollLeft = start.scrollLeft - (event.clientX - start.x);
    viewport.scrollTop = start.scrollTop - (event.clientY - start.y);
  };

  const stopPickerPan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pickerPanStartRef.current) return;
    pickerPanStartRef.current = null;
    setIsPanningPicker(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const cropCellAt = (clientX: number, clientY: number) => {
    if (!imageRef.current || imageSize.width < tileSize || imageSize.height < tileSize) return;
    const bounds = imageRef.current.getBoundingClientRect();
    const x = (clientX - bounds.left) * imageSize.width / bounds.width;
    const y = (clientY - bounds.top) * imageSize.height / bounds.height;
    return {
      x: Math.max(0, Math.min(Math.ceil(imageSize.width / tileSize) - 1, Math.floor(x / tileSize))),
      y: Math.max(0, Math.min(Math.ceil(imageSize.height / tileSize) - 1, Math.floor(y / tileSize))),
    };
  };

  const updateCropFromDrag = (endX: number, endY: number) => {
    const start = cropDragRef.current;
    if (!start) return;
    const left = Math.min(start.startX, endX) * tileSize;
    const top = Math.min(start.startY, endY) * tileSize;
    const right = Math.min(imageSize.width, (Math.max(start.startX, endX) + 1) * tileSize);
    const bottom = Math.min(imageSize.height, (Math.max(start.startY, endY) + 1) * tileSize);
    setCrop({ x: left, y: top, width: right - left, height: bottom - top });
  };

  const handleCropPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const cell = cropCellAt(event.clientX, event.clientY);
    if (!cell) return;
    event.preventDefault();
    cropDragRef.current = { startX: cell.x, startY: cell.y, endX: cell.x, endY: cell.y };
    updateCropFromDrag(cell.x, cell.y);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleCropPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!cropDragRef.current) return;
    const cell = cropCellAt(event.clientX, event.clientY);
    if (!cell) return;
    cropDragRef.current.endX = cell.x;
    cropDragRef.current.endY = cell.y;
    updateCropFromDrag(cell.x, cell.y);
  };

  const handleCropPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    cropDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const createSpriteFromCrop = async () => {
    const image = imageRef.current;
    if (!tileset || !image || !crop) return;
    setSaving(true);
    try {
      const canvasWidth = crop.width === 8 && crop.height === 8 && tileSize === 8 ? 8 : crop.width;
      const canvasHeight = crop.width === 8 && crop.height === 8 && tileSize === 8 ? 16 : crop.height;
      const canvas = document.createElement('canvas');
      canvas.width = canvasWidth;
      canvas.height = canvasHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Unable to create sprite image.');
      context.clearRect(0, 0, canvasWidth, canvasHeight);
      const destinationY = canvasHeight === 16 && crop.width === 8 && crop.height === 8 ? 4 : 0;
      context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, destinationY, crop.width, crop.height);
      const baseName = tileset.name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'tileset';
      const filename = `${baseName}_actor_${canvasWidth}x${canvasHeight}_${crop.x}_${crop.y}_${uuidv4().slice(0, 8)}.png`;
      const result = await window.electronAPI.saveGeneratedSpriteImage(filename, canvas.toDataURL('image/png').split(',')[1]);
      if (result?.status !== 'success') throw new Error(result?.message ?? 'Unable to save sprite image.');

      const frameId = uuidv4();
      const pieceId = uuidv4();
      const animation = {
        id: uuidv4(), key: 'idle', name: 'Idle', type: 'idle', frames: [],
        canvasFrames: [{ id: frameId, width: canvasWidth, height: canvasHeight, pieces: [{ id: pieceId, sourceX: 0, sourceY: 0, width: canvasWidth, height: canvasHeight, x: 0, y: 0 }] }],
      };
      const spriteId = uuidv4();
      const resource: ISpriteSettings = {
        id: spriteId, name: `${tileset.name.replace(/\.[^/.]+$/, '')} ${tileSize}x${tileSize}`, filename,
        _resourceType: 'sprite', _saved: false, _deleted: false, _pendingAssetRefresh: true,
        imageWidth: canvasWidth, imageHeight: canvasHeight,
        playerAnimationStripOrientation: 'horizontal', playerFrameWidth: canvasWidth, playerFrameHeight: canvasHeight,
        playerFramesPerDirection: 1, playerAnimSpeed: 6, playerIdleFrame: 0,
        playerCanvasOriginX: Math.floor(canvasWidth / 2), playerCanvasOriginY: Math.floor(canvasHeight / 2),
        playerCollisionX: 0, playerCollisionY: 0, playerCollisionWidth: 16, playerCollisionHeight: 8,
        playerAnimations: [animation],
        playerAnimationStates: [{ id: uuidv4(), name: 'Default', type: 'fixed-direction', flipRightToCreateLeftFacingFrames: false, animations: [animation] }],
      };
      setSpriteResources(previous => [...previous.filter(sprite => sprite.id !== spriteId), resource]);
      onSpriteSelected(spriteId);
      window.dispatchEvent(new Event('gba-studio:assets-reloaded'));
      setOpen(false);
    } catch (error) {
      console.error('Unable to create actor sprite from tileset:', error);
      message.error(t('actor.sprite.createFailed'));
    } finally {
      setSaving(false);
    }
  };

  return <>
    <Space direction="vertical" size={6} style={{ width: '100%' }}>
      <Typography.Text>{t("world.properties.spriteSheet")}</Typography.Text>
      <WarningField warning={!!warning} message={t('events.missingReference')}>
      <Select
        aria-label={t("world.properties.spriteSheet")}
        status={warning ? 'warning' : undefined}
        style={{ width: '100%' }}
        value={spriteId}
        placeholder={t('actor.sprite.selectSprite')}
        allowClear
        showSearch
        optionFilterProp="label"
        onChange={value => {
          if (value === '__CREATE_SPRITE_FROM_TILESET__') {
            setOpen(true);
            return;
          }
          onSpriteSelected(value);
        }}
      >
        <Select.Option key="create-from-tileset" value="__CREATE_SPRITE_FROM_TILESET__" label={t('actor.sprite.chooseTileset')}>
          <span style={{ color: token.colorPrimary }}>{t('actor.sprite.chooseTileset')}</span>
        </Select.Option>
        {spriteResources.filter(sprite => !sprite._deleted && spriteFiles.some(file => file.id === sprite.id)).map(sprite => {
          const file = spriteFiles.find(item => item.id === sprite.id);
          const filename = sprite.filename ?? file?.name;
          const searchable = `${sprite.name} ${sprite.id} ${filename ?? ''}`;
          return <Select.Option key={sprite.id} value={sprite.id} label={searchable}>
            <PlayerSpriteOption name={sprite.name} path={file?.path ?? ''} />
          </Select.Option>;
        })}
      </Select>
      </WarningField>
    </Space>
    <Modal title={t('actor.sprite.createTitle')} open={open} width={760} onCancel={() => setOpen(false)} onOk={() => void createSpriteFromCrop()} okText={t('actor.sprite.create')} confirmLoading={saving} okButtonProps={{ disabled: !tileset || !crop || selectedCompositeParts > 16 || selectedCompositePixels > 32 * 1024 }}>
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Select aria-label={t('actor.sprite.tileset')} placeholder={t('actor.sprite.selectTileset')} showSearch optionFilterProp="label" value={tilesetId} onChange={setTilesetId} options={tilesets.map(item => ({ value: item.id, label: item.name }))} />
        <Flex align="center" gap={12}>
          <Typography.Text>{t('actor.sprite.selectionSize')}</Typography.Text>
          <Segmented size="small" value={tileSize} options={[8, 16, 32].map(size => ({ value: size, label: `${size}×${size}` }))} onChange={value => setPickerTileSize(value as 8 | 16 | 32)} />
        </Flex>
        <div ref={pickerViewportRef} onWheel={handlePickerWheel} onAuxClick={event => { if (event.button === 1) event.preventDefault(); }} style={{ height: 280, minHeight: 280, maxHeight: 280, flex: '0 0 280px', boxSizing: 'border-box', overflow: 'auto', padding: 4, border: `1px solid ${token.colorBorderSecondary}`, borderRadius: token.borderRadius, background: token.colorBgContainer, cursor: isPanningPicker ? 'grabbing' : 'default', touchAction: 'none' }}>
          {tileset ? <div onPointerDown={event => event.button === 1 ? handlePickerPointerDown(event) : handleCropPointerDown(event)} onPointerMove={event => { handlePickerPointerMove(event); handleCropPointerMove(event); }} onPointerUp={event => { stopPickerPan(event); handleCropPointerUp(event); }} onPointerCancel={event => { stopPickerPan(event); handleCropPointerUp(event); }} onContextMenu={event => event.preventDefault()} title={t('actor.sprite.pickerTooltip')} style={{ position: 'relative', display: 'block', width: displayWidth || undefined, height: imageSize.height ? imageSize.height * displayScale : undefined, cursor: isPanningPicker ? 'grabbing' : 'crosshair', lineHeight: 0, touchAction: 'none', userSelect: 'none' }}>
            <img ref={imageRef} src={tileset.path} alt={tileset.name} onLoad={event => { const image = event.currentTarget; setImageSize({ width: image.naturalWidth, height: image.naturalHeight }); }} style={{ display: 'block', width: displayWidth || 'auto', imageRendering: 'pixelated' }} />
            {imageSize.width > 0 && <svg aria-hidden="true" viewBox={`0 0 ${imageSize.width} ${imageSize.height}`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
              {Array.from({ length: Math.floor(imageSize.width / tileSize) }, (_, index) => <line key={`v-${index}`} x1={(index + 1) * tileSize} y1="0" x2={(index + 1) * tileSize} y2={imageSize.height} stroke={token.colorBgContainer} strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
              {Array.from({ length: Math.floor(imageSize.height / tileSize) }, (_, index) => <line key={`h-${index}`} x1="0" y1={(index + 1) * tileSize} x2={imageSize.width} y2={(index + 1) * tileSize} stroke={token.colorBgContainer} strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
            </svg>}
            {crop && <span style={{ position: 'absolute', left: crop.x * displayScale, top: crop.y * displayScale, width: crop.width * displayScale, height: crop.height * displayScale, outline: `2px solid ${token.colorPrimary}`, background: 'rgba(22,119,255,.15)', pointerEvents: 'none' }} />}
          </div> : <Flex style={{ width: '100%', height: '100%' }} align="center" justify="center"><Typography.Text type="secondary">{t('actor.sprite.selectTileset')}</Typography.Text></Flex>}
        </div>
        {tileset && imageSize.width > 0 && (imageSize.width < tileSize || imageSize.height < tileSize) && <Typography.Text type="danger">{t('actor.sprite.tilesetTooSmall')}</Typography.Text>}
        {selectedCompositeParts > 16 && <Typography.Text type="danger">{t('actor.sprite.compositeLimit', { count: selectedCompositeParts })}</Typography.Text>}
        {selectedCompositePixels > 32 * 1024 && <Typography.Text type="danger">{t('actor.sprite.vramLimit', { size: Math.ceil(selectedCompositePixels / 1024) })}</Typography.Text>}
        <Typography.Text type="secondary">{tileSize === 8 ? t('actor.sprite.smallCanvasHint') : t('actor.sprite.selectCropHint')}</Typography.Text>
      </Space>
    </Modal>
  </>;
};

const attentionLabel = (label: React.ReactNode, count: number) => <AttentionLabel label={label} count={count} />;

const SceneObjectSettingsForm: React.FC<{ sceneId: string; type: 'actor' | 'trigger'; objectId: string; availableSprites?: any[]; availableTilesets?: any[] }> = ({ sceneId, type, objectId, availableSprites = [], availableTilesets = [] }) => {
const { scenes, setScenes, prefabs, setPrefabs, setElementSelected, settingUtils, setSettingUtils } = useAppContexts();
  const nameHoverStyle = useNameHoverStyle();
  const { modal } = App.useApp();
  const { t } = useI18n();
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [groupSearch, setGroupSearch] = useState('');
  const cancelNameOnBlur = useRef(false);
  const positionGrid = useSceneObjectSnapSize();
  const scene = scenes.find(item => item.id === sceneId);
  const object = type === 'actor' ? scene?.actors?.find(item => item.id === objectId) : scene?.triggers?.find(item => item.id === objectId);
  if (!scene || !object) return null;
  const label = type === 'actor' ? 'Actor' : 'Trigger';
  const linkedPrefab = object.prefabId ? prefabs.prefabs.find(item => item.id === object.prefabId && item.type === type) : undefined;
  const prefabData: any = linkedPrefab ? type === 'actor' ? linkedPrefab.actor : linkedPrefab.trigger : {};
  const eventKeys = type === 'actor' ? ['onInteractScript', 'onInitScript', 'onUpdateScript'] : ['onEnterScript', 'onLeaveScript', 'onInteractScript', 'onInitScript', 'onUpdateScript'];
  const effectiveObject: any = linkedPrefab ? resolvePrefabInstance(object, linkedPrefab) : object;
  const prefabParametersOnly = !!linkedPrefab && object.prefabParametersEnabled === true && object.prefabEditable !== true && !object.prefabEventsDetached;
  const prefabEventsLocked = !!linkedPrefab && !prefabParametersOnly && object.prefabEditable !== true && object.prefabEventsDetached !== true;
  const scriptTabLabel = (label: string, events: IScriptsElement[] | undefined) => attentionLabel(label, countEventAttention(events ?? []));
  const update = (changes: Record<string, unknown>) => {
    const key = type === 'actor' ? 'actors' : 'triggers';
    const sharedKeys = type === 'actor' ? ['spriteId', 'keepRunningWhileOffscreen', ...eventKeys] : eventKeys;
    if (prefabParametersOnly) {
      let overrides = object.prefabEventOverrides ?? {};
      const eventChanges = Object.entries(changes).filter(([field]) => eventKeys.includes(field));
      for (const [field, events] of eventChanges) overrides = updatePrefabEventOverrides(prefabData[field] ?? [], effectiveObject[field] ?? [], Array.isArray(events) ? events : [], overrides);
      if (eventChanges.length) changes = { ...changes, prefabEventOverrides: overrides, ...Object.fromEntries(eventChanges.map(([field]) => [field, applyPrefabEventOverrides(prefabData[field] ?? [], overrides)])) };
    }
    if (linkedPrefab && object.prefabEditable !== true) {
      changes = Object.fromEntries(Object.entries(changes).filter(([field]) =>
        !sharedKeys.includes(field) || (prefabParametersOnly && eventKeys.includes(field)) || (object.prefabEventsDetached === true && (field.endsWith('Script') || field === 'keepRunningWhileOffscreen'))));
      if (!Object.keys(changes).length) return;
    }
    const sharedChanges = Object.fromEntries(Object.entries(changes).filter(([field]) => sharedKeys.includes(field)));
    const prefabChanges = Object.fromEntries(Object.entries(sharedChanges).filter(([field]) => !(object.prefabEventsDetached && field.endsWith('Script'))));
    const canEditPrefab = !!linkedPrefab && object.prefabEditable === true && Object.keys(prefabChanges).length > 0;
    if (canEditPrefab) {
      let overrides = object.prefabEventOverrides ?? {};
      for (const [field, events] of Object.entries(prefabChanges)) {
        if (eventKeys.includes(field) && Array.isArray(events)) overrides = updatePrefabEventOverrides(events, effectiveObject[field] ?? [], events, overrides);
      }
      changes = { ...changes, prefabEventOverrides: overrides };
      const prefabField = type === 'actor' ? 'actor' : 'trigger';
      setPrefabs(previous => ({ ...previous, prefabs: previous.prefabs.map(item => item.id === linkedPrefab!.id ? { ...item, [prefabField]: { ...item[prefabField], ...prefabChanges } } : item), _saved: false }));
    }
    let updated: any;
    setScenes(previous => previous.map(currentScene => {
      if (currentScene.id !== sceneId && !canEditPrefab) return currentScene;
      const values = ((currentScene as any)[key] ?? []).map((item: any) => {
        const isCurrent = currentScene.id === sceneId && item.id === objectId;
        const isLinkedInstance = canEditPrefab && item.prefabId === linkedPrefab!.id && item.type !== 'other';
        if (!isCurrent && !isLinkedInstance) return item;
        let next = { ...item, ...(isCurrent ? changes : {}) };
        if (isLinkedInstance) next = resolvePrefabInstance(next, { ...linkedPrefab!, [type]: { ...prefabData, ...prefabChanges } });
        if (isCurrent) updated = { ...currentScene, [key]: (currentScene as any)[key].map((entry: any) => entry.id === objectId ? next : entry), _saved: false };
        return next;
      });
      if (!canEditPrefab || currentScene.id === sceneId) return { ...currentScene, [key]: values, _saved: false };
      const sceneHasUpdatedPrefabInstance = values.some((item: any, index: number) => item !== ((currentScene as any)[key] ?? [])[index]);
      return sceneHasUpdatedPrefabInstance ? { ...currentScene, [key]: values, _saved: false } : currentScene;
    }));
    if (!updated) updated = { ...scene, [key]: (scene[key] ?? []).map((item: any) => item.id === objectId ? { ...item, ...changes } : item), _saved: false };
    setElementSelected(updated);
  };
  const getEventList = (value: unknown): any[] => Array.isArray(value) ? value : [];
  const cloneEventList = (events: any[]): any[] => events.map(event => ({ ...event, id: uuidv4(), args: event.args ? { ...event.args } : event.args, ...(event.children ? { children: { ...event.children, then: cloneEventList(event.children.then ?? []), ...(event.children.else ? { else: cloneEventList(event.children.else) } : {}) } } : {}) }));
  const unlinkPrefab = () => {
    if (!linkedPrefab) return;
    const key = type === 'actor' ? 'actors' : 'triggers';
    const detached = unlinkPrefabInstance(object, linkedPrefab);
    const updated = { ...scene, [key]: (scene[key] ?? []).map((item: any) => item.id === objectId ? detached : item), _saved: false };
    setScenes(previous => previous.map(item => item.id === sceneId ? updated : item));
    setElementSelected(updated);
  };
  const convertToPrefab = () => {
    if (linkedPrefab) return;
    const id = uuidv4();
    const name = object.name || `${type === 'actor' ? t('prefabs.addActor') : t('prefabs.addTrigger')} ${prefabs.prefabs.filter(item => item.type === type).length + 1}`;
    const prefab: IPrefabDefinition = type === 'actor'
      ? { id, name, type, folderId: 'prefab-folder-actors', actor: { keepRunningWhileOffscreen: (object as any).keepRunningWhileOffscreen === true, spriteId: (object as any).spriteId, moveSpeed: (object as any).moveSpeed, animationSpeed: (object as any).animationSpeed, onInteractScript: (object as any).onInteractScript ?? [], onInitScript: (object as any).onInitScript ?? [], onUpdateScript: (object as any).onUpdateScript ?? [] } }
      : { id, name, type, folderId: 'prefab-folder-triggers', trigger: { onEnterScript: (object as any).onEnterScript ?? [], onLeaveScript: (object as any).onLeaveScript ?? [], onInteractScript: (object as any).onInteractScript ?? [], onInitScript: (object as any).onInitScript ?? [], onUpdateScript: (object as any).onUpdateScript ?? [] } };
    const key = type === 'actor' ? 'actors' : 'triggers';
    const updated = { ...scene, [key]: (scene[key] ?? []).map((item: any) => item.id === objectId ? { ...item, prefabId: id } : item), _saved: false };
    setPrefabs(previous => ({ ...previous, prefabs: [...previous.prefabs, prefab], _saved: false }));
    setScenes(previous => previous.map(item => item.id === sceneId ? updated : item));
    setElementSelected(updated);
  };
  const copyComponent = () => {
    const id = uuidv4();
    const eventFields = type === 'actor' ? ['onInteractScript', 'onInitScript', 'onUpdateScript'] : ['onEnterScript', 'onLeaveScript', 'onInteractScript', 'onInitScript', 'onUpdateScript'];
    const copy: any = { ...object, id, ...(type === 'actor' ? { actorId: id } : {}), name: `${object.name || label} Copy`, ...Object.fromEntries(eventFields.map(field => [field, cloneEventList(getEventList((object as any)[field] ?? []))])) };
    const key = type === 'actor' ? 'actors' : 'triggers';
    const updated = { ...scene, [key]: [...(scene[key] ?? []), copy], _saved: false };
    setScenes(previous => previous.map(item => item.id === sceneId ? updated : item));
    setElementSelected(updated);
    setSettingUtils(previous => ({ ...previous, activeSceneObject: { sceneId, type, id }, activeTriggerId: type === 'trigger' ? id : null }));
  };
  const deleteComponent = () => modal.confirm({ title: t('prefabs.deleteComponent'), content: t('prefabs.deleteComponentConfirm', { name: object.name || label }), okText: t('common.delete'), okButtonProps: { danger: true }, onOk: () => {
    const key = type === 'actor' ? 'actors' : 'triggers';
    const updated = { ...scene, [key]: (scene[key] ?? []).filter((item: any) => item.id !== objectId), _saved: false };
    setScenes(previous => previous.map(item => item.id === sceneId ? updated : item));
    setSettingUtils(previous => previous.activeSceneObject?.sceneId === sceneId && previous.activeSceneObject?.id === objectId ? { ...previous, activeSceneObject: null, activeTriggerId: null } : previous);
    setElementSelected(updated);
  } });
  const componentMenu = { items: [
    linkedPrefab ? { key: 'editable', label: <Checkbox checked={object.prefabEditable === true} onClick={event => event.stopPropagation()} onChange={event => update({ prefabEditable: event.target.checked, ...(event.target.checked ? { prefabParametersEnabled: false } : {}) })}>{t('prefabs.editableFromScene')}</Checkbox> } : { key: 'convert', label: t('prefabs.convertToPrefab') },
    ...(linkedPrefab ? [{ key: 'parameters', label: <Checkbox checked={object.prefabParametersEnabled === true} onClick={event => event.stopPropagation()} onChange={event => update({ prefabParametersEnabled: event.target.checked, ...(event.target.checked ? { prefabEditable: false } : {}) })}>{t('prefabs.enableParameters')}</Checkbox> }] : []),
    { key: 'copy', icon: <CopyOutlined />, label: t('prefabs.copyComponent') },
    { key: 'delete', danger: true, icon: <DeleteOutlined />, label: t('prefabs.deleteComponent') },
  ], onClick: ({ key }: { key: string }) => { if (key === 'convert') convertToPrefab(); else if (key === 'copy') copyComponent(); else if (key === 'delete') deleteComponent(); } };
  const snap = (value: number, step: number, offset = 0) => Math.round((value - offset) / step) * step + offset;
  const positionWidth = type === 'actor' ? Math.max(16, object.width ?? 16) : object.width ?? 8;
  const positionHeight = type === 'actor' ? Math.max(8, object.height ?? scene.gridSize ?? 8) : object.height ?? 8;
  const centeredPosition = type === 'actor' && 'anchor' in object && object.anchor === 'center';
  const xBounds = sceneObjectAxisBounds(scene.width, positionWidth, centeredPosition);
  const yBounds = sceneObjectAxisBounds(scene.height, positionHeight, centeredPosition);
  const positionX = (value: number | null) => sceneObjectAxisPosition(value ?? xBounds.min, scene.width, positionWidth, centeredPosition, positionGrid);
  const positionY = (value: number | null) => sceneObjectAxisPosition(value ?? yBounds.min, scene.height, positionHeight, centeredPosition, positionGrid);
  const dimension = (value: number | null, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, snap(Math.max(minimum, typeof value === 'number' ? value : minimum), 8)));
  const triggerMaxWidth = Math.max(8, Math.floor(Math.max(0, scene.width - object.x) / 8) * 8);
  const triggerMaxHeight = Math.max(8, Math.floor(Math.max(0, scene.height - object.y) / 8) * 8);
  const trigger = type === 'trigger' ? object as ISceneTrigger : undefined;
  const groupName = groupSearch.trim();
  const sceneGroups = [...new Set((scene.triggers ?? []).flatMap(trigger => trigger.exclusivityGroup?.trim() || []))];
  const groupOptions = sceneGroups
    .filter(group => group.toLowerCase().includes(groupName.toLowerCase()))
    .map(group => ({ value: group, label: group }));
  if (groupName && !sceneGroups.some(group => group.toLowerCase() === groupName.toLowerCase())) {
    groupOptions.push({ value: groupName, label: t('scripts.trigger.createGroup', { name: groupName }) });
  }
  const actorMoveSpeed = Number((object as any).moveSpeed ?? 2);
  const actorMoveSpeedIsCustom = !actorMoveSpeedOptions.some(option => option.value === actorMoveSpeed);
  const defaultName = `${label} ${(scene[type === 'actor' ? 'actors' : 'triggers']?.findIndex((item: any) => item.id === objectId) ?? 0) + 1}`;
  const restoreDefaultName = () => {
    if (cancelNameOnBlur.current) { cancelNameOnBlur.current = false; setNameDraft(object.name ?? ''); setIsEditingName(false); return; }
    const name = nameDraft.trim() ? nameDraft : defaultName;
    if (name !== object.name) update({ name });
    setIsEditingName(false);
  };
  const eventTab = (key: string, label: string, field: string) => {
    const events = getEventList(effectiveObject[field]);
    const disabled = prefabEventsLocked || prefabParametersOnly;
    const editor = <CollapseEventManager disabled={prefabEventsLocked} parametersOnly={prefabParametersOnly}
      storageKey={field} scripts={events} onScriptsChange={next => update({ [field]: next })} />;
    const addEvent = <SelectNewEvent disabled={disabled} compact showFlowButton={false}
      onEventCreated={event => update({ [field]: [...events, event] })} />;
    return {
      key,
      label: scriptTabLabel(label, events),
      children: type === 'trigger' ? (
        <Space direction="vertical" size="small" style={{ width: '100%', alignItems: 'stretch' }}>
          {editor}
          <div style={{ paddingTop: 8 }}>{addEvent}</div>
        </Space>
      ) : (
        <>
          {key === 'update' && <ActorOffscreenControl disabled={disabled} value={effectiveObject.keepRunningWhileOffscreen}
            onChange={keepRunningWhileOffscreen => update({ keepRunningWhileOffscreen })} />}
          {editor}
          {addEvent}
        </>
      ),
    };
  };

  return <Content style={{ padding: 10 }}>
    {isEditingName ? <Input autoFocus variant="borderless" value={nameDraft} placeholder={defaultName} onChange={event => setNameDraft(event.target.value)} onBlur={restoreDefaultName} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancelNameOnBlur.current = true; event.currentTarget.blur(); } }} onPressEnter={event => event.currentTarget.blur()} /> : <Flex align="center" justify="space-between" gap={8}><Typography.Title className="editable-name-title" level={5} onClick={() => { setNameDraft(object.name ?? ''); setIsEditingName(true); }} style={{ ...nameHoverStyle, marginTop: 0, marginBottom: 0, cursor: 'text', flex: 1 }}>{object.name || defaultName}</Typography.Title><Dropdown menu={componentMenu} trigger={['click']}><Button type="text" aria-label={t('prefabs.componentActions')} icon={<SettingOutlined />} onClick={event => event.stopPropagation()} /></Dropdown></Flex>}
    <Divider style={{ margin: '8px 0' }} />
    <Space direction="vertical" style={{ width: '100%', alignItems: 'stretch' }}>
      <Typography.Paragraph style={{ marginBottom: 8 }}>{type === 'actor' ? t("world.defaults.startPosition") : t("music.inspector.position")}</Typography.Paragraph>
      <Flex gap={8}>
        <InputNumber addonBefore="X" min={xBounds.min} max={xBounds.max} step={positionGrid} value={object.x} onChange={value => update({ x: positionX(typeof value === 'number' ? value : null) })} style={{ flex: 1, minWidth: 0 }} />
        <InputNumber addonBefore="Y" min={yBounds.min} max={yBounds.max} step={positionGrid} value={object.y} onChange={value => update({ y: positionY(typeof value === 'number' ? value : null) })} style={{ flex: 1, minWidth: 0 }} />
      </Flex>
      {type === 'actor' && <>
        <Space direction="vertical" size={6} style={{ width: '100%' }}>
          <Typography.Text>{t("prefabs.direction")}</Typography.Text>
              <DirectionRadioGroup buttonStyle="solid" style={{ width: '100%', display: 'flex' }} value={(object as any).direction ?? 'right'} onChange={event => update({ direction: event.target.value })}>
            <Radio.Button value="left" style={{ flex: 1, textAlign: 'center' }}><CaretLeftFilled /></Radio.Button>
            <Radio.Button value="up" style={{ flex: 1, textAlign: 'center' }}><CaretUpFilled /></Radio.Button>
            <Radio.Button value="down" style={{ flex: 1, textAlign: 'center' }}><CaretDownFilled /></Radio.Button>
            <Radio.Button value="right" style={{ flex: 1, textAlign: 'center' }}><CaretRightFilled /></Radio.Button>
          </DirectionRadioGroup>
        </Space>
        {linkedPrefab && <Flex align="center" gap={6} wrap="wrap"><Tag color="purple">{t('prefabs.linkedTo', { name: linkedPrefab.name })}</Tag><Tooltip title={t('prefabs.unlink')}><Button size="small" type="text" icon={<ArrowRightOutlined />} aria-label={t('prefabs.unlink')} onClick={unlinkPrefab} /></Tooltip></Flex>}
        <Divider style={{ margin: '12px 0' }} />
        <Flex gap={8} style={{ width: '100%' }}>
          <Space direction="vertical" size={2} style={{ flex: 1, minWidth: 0 }}>
            <Typography.Text>{t("world.defaults.movementSpeed")}</Typography.Text>
            {actorMoveSpeedIsCustom ? <InputNumber min={0.01} max={10} step={0.0625} value={actorMoveSpeed} onChange={value => update({ moveSpeed: value ?? 1 })} style={{ width: '100%' }} /> : <Select showSearch optionFilterProp="label" value={actorMoveSpeed} onChange={value => update({ moveSpeed: value === -1 ? 1 : value })} style={{ width: '100%' }}>{actorMoveSpeedOptions.map(option => <Select.Option key={option.value} value={option.value} label={`${t(option.labelKey)} ${option.ppf}`}><span style={{ display: 'flex', justifyContent: 'space-between' }}>{t(option.labelKey)}<span style={{ opacity: 0.6, marginLeft: 8 }}>{option.ppf}</span></span></Select.Option>)}<Select.Option value={-1} label={t("world.defaults.customSpeed")}>{t("world.defaults.customSpeed")}</Select.Option></Select>}
          </Space>
          <Space direction="vertical" size={2} style={{ flex: 1, minWidth: 0 }}>
            <Typography.Text>{t("world.defaults.animationSpeed")}</Typography.Text>
            <Select showSearch optionFilterProp="label" value={(object as any).animationSpeed ?? 6} onChange={animationSpeed => update({ animationSpeed })} style={{ width: '100%' }}>{actorAnimationSpeedOptions.map(option => <Select.Option key={option.value} value={option.value} label={`${t(option.labelKey)} ${option.fps}`}><span style={{ display: 'flex', justifyContent: 'space-between' }}>{t(option.labelKey)}<span style={{ opacity: 0.6, marginLeft: 8 }}>{option.fps}</span></span></Select.Option>)}</Select>
          </Space>
        </Flex>
        <Content>
          <fieldset disabled={!!linkedPrefab && object.prefabEditable !== true} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}><ActorSpriteSheetPicker tilesets={availableTilesets} spriteFiles={availableSprites} warning={hasAssetReferenceWarning(effectiveObject, 'spriteId')} spriteId={effectiveObject.spriteId} onSpriteSelected={spriteId => update({ spriteId })} /></fieldset>
        </Content>
      </>}
      {type === 'actor' ? (
        <Flex gap={12} wrap="wrap">
          <Checkbox checked={(object as ISceneActor).showCollider === true} onChange={event => update({ showCollider: event.target.checked })}>{t('events.actor.showColliders')}</Checkbox>
          <Checkbox checked={(object as ISceneActor).collideActors !== false} onChange={event => update({ collideActors: event.target.checked })}>{t('events.actor.collideActors')}</Checkbox>
        </Flex>
      ) : (
        <>
          <Typography.Paragraph style={{ margin: '8px 0' }}>{t("prefabs.size")}</Typography.Paragraph>
          <Flex gap={8}>
            <InputNumber addonBefore="W" min={8} max={triggerMaxWidth} step={8} value={object.width} onChange={value => update({ width: dimension(typeof value === 'number' ? value : null, 8, triggerMaxWidth) })} style={{ flex: 1, minWidth: 0 }} />
            <InputNumber addonBefore="H" min={8} max={triggerMaxHeight} step={8} value={object.height} onChange={value => update({ height: dimension(typeof value === 'number' ? value : null, 8, triggerMaxHeight) })} style={{ flex: 1, minWidth: 0 }} />
          </Flex>
          <Typography.Text>{t('scripts.trigger.exclusivityGroup')}</Typography.Text>
          <Select
            aria-label={t('scripts.trigger.exclusivityGroup')}
            showSearch
            filterOption={false}
            searchValue={groupSearch}
            onSearch={setGroupSearch}
            onOpenChange={open => { if (!open) setGroupSearch(''); }}
            value={trigger?.exclusivityGroup?.trim() || ''}
            options={groupName ? groupOptions : [{ value: '', label: t('scripts.trigger.noGroup') }, ...groupOptions]}
            onChange={value => { setGroupSearch(''); update({ exclusivityGroup: value || undefined }); }}
            style={{ width: '100%' }}
          />
          <Typography.Text>{t('scripts.trigger.activatedBy')}</Typography.Text>
          <Select
            aria-label={t('scripts.trigger.activatedBy')}
            value={trigger?.activatedBy ?? 'player'}
            options={[
              { value: 'player', label: t('scripts.trigger.playerOnly') },
              { value: 'any', label: t('scripts.trigger.anyActor') },
              { value: 'selected', label: t('scripts.trigger.selectedActors') },
            ]}
            onChange={activatedBy => update({ activatedBy })}
            style={{ width: '100%' }}
          />
          {trigger?.activatedBy === 'selected' && <Select
            aria-label={t('scripts.trigger.selectedActors')}
            placeholder={t('scripts.trigger.selectedActors')}
            mode="multiple"
            optionFilterProp="label"
            value={trigger.activatorIds ?? []}
            options={[
              { value: '__PLAYER__', label: t('values.player') },
              ...(scene.actors ?? []).map(actor => ({ value: actor.id, label: actor.name || actor.id })),
            ]}
            onChange={activatorIds => update({ activatorIds })}
            style={{ width: '100%' }}
          />}
        </>
      )}
      {prefabParametersOnly && <Typography.Text type="secondary">{t('prefabs.parametersHint')}</Typography.Text>}
      {type === 'actor' && <div style={{ border: 0, padding: 0, margin: '0 -10px', width: 'calc(100% + 20px)', minWidth: 0 }}><Tabs tabBarStyle={{ paddingInline: 8 }} key={JSON.stringify([settingUtils.referenceTarget?.requestId ?? objectId, linkedPrefab?.id])} defaultActiveKey={settingUtils.referenceTarget?.tab ?? 'interact'} size="small" items={[
        eventTab('interact', t('events.attentionLocation.interact'), 'onInteractScript'),
        eventTab('init', t('events.attentionLocation.init'), 'onInitScript'),
        eventTab('update', t('events.attentionLocation.update'), 'onUpdateScript'),
      ]} /></div>}
      {type === 'trigger' && <><Checkbox checked={object.enabled !== false} onChange={event => update({ enabled: event.target.checked })}>{t('prefabs.enabled')}</Checkbox>{linkedPrefab && <Flex align="center" gap={6}><Tag color="purple">{t('prefabs.linkedTo', { name: linkedPrefab.name })}</Tag><Button size="small" type="text" icon={<ArrowRightOutlined />} aria-label={t('prefabs.unlink')} title={t('prefabs.unlink')} onClick={unlinkPrefab} /></Flex>}<div style={{ border: 0, padding: 0, margin: '0 -10px', width: 'calc(100% + 20px)', minWidth: 0 }}><Tabs tabBarStyle={{ paddingInline: 8 }} key={JSON.stringify([settingUtils.referenceTarget?.requestId ?? objectId, linkedPrefab?.id])} defaultActiveKey={settingUtils.referenceTarget?.tab ?? 'enter'} size="small" items={[
        eventTab('enter', t('events.attentionLocation.enter'), 'onEnterScript'),
        eventTab('leave', t('events.attentionLocation.leave'), 'onLeaveScript'),
      ]} /></div></>}
      <AdditionalEventWarnings disabled={prefabEventsLocked} parametersOnly={prefabParametersOnly} visibleFields={type === 'actor' ? ['onInteractScript', 'onInitScript', 'onUpdateScript'] : ['onEnterScript', 'onLeaveScript']} value={effectiveObject} onChange={update} />
    </Space>
  </Content>;
};

const PrefabSettingsForm: React.FC<{ prefab: IPrefabDefinition; availableSprites: any[]; availableTilesets: any[] }> = ({ prefab, availableSprites, availableTilesets }) => {
  const [prefabNameDraft, setPrefabNameDraft] = useState<string | null>(null);
  const cancelPrefabNameOnBlur = useRef(false);
  const { prefabs, setPrefabs, scenes, setScenes, setElementSelected, setSettingUtils } = useAppContexts();
  const { t } = useI18n();
  const { modal } = App.useApp();
  const data: any = (prefab.type === 'actor' ? prefab.actor : prefab.trigger) ?? {};
  const update = (changes: Record<string, unknown>) => {
    const { name, folderId, ...dataChanges } = changes;
    const next = { ...prefab, name: typeof name === 'string' ? name : prefab.name,
      ...(folderId !== undefined ? { folderId: folderId as string | null } : {}),
      ...(prefab.type === 'actor' ? { actor: { ...prefab.actor, ...dataChanges } } : { trigger: { ...prefab.trigger, ...dataChanges } }) };
    setPrefabs(previous => ({ ...previous, prefabs: previous.prefabs.map(item => item.id === prefab.id ? next : item), _saved: false }));
    const sharedKeys = prefab.type === 'actor' ? ['spriteId', 'keepRunningWhileOffscreen', 'onInteractScript', 'onInitScript', 'onUpdateScript'] : ['onEnterScript', 'onLeaveScript', 'onInteractScript', 'onInitScript', 'onUpdateScript'];
    const sharedChanges = Object.fromEntries(Object.entries(dataChanges).filter(([key]) => sharedKeys.includes(key)));
    if (Object.keys(sharedChanges).length) setScenes(previous => {
      const collection = prefab.type === 'actor' ? 'actors' : 'triggers';
      let changed = false;
      const nextScenes = previous.map(scene => {
        const instances = (scene as any)[collection] ?? [];
        if (!instances.some((instance: any) => instance.prefabId === prefab.id)) return scene;
        let sceneChanged = false;
        const values = instances.map((instance: any) => {
          if (instance.prefabId !== prefab.id) return instance;
          const nextInstance = resolvePrefabInstance(instance, next);
          if (JSON.stringify(instance) === JSON.stringify(nextInstance)) return instance;
          sceneChanged = true;
          return nextInstance;
        });
        if (!sceneChanged) return scene;
        changed = true;
        return { ...scene, [collection]: values, _saved: false };
      });
      return changed ? nextScenes : previous;
    });
    setElementSelected({ ...next, _resourceType: 'prefab' });
  };
  const deletePrefab = () => {
    let instanceAction = 'unlink';
    const collection = prefab.type === 'actor' ? 'actors' : 'triggers';
    const instanceCount = scenes.reduce((count, scene) => count + ((scene as any)[collection] ?? []).filter((instance: any) => instance.prefabId === prefab.id).length, 0);
    modal.confirm({ title: t('prefabs.deleteTitle'), content: <Space direction="vertical" style={{ width: '100%' }}>
      <Typography.Text>{t('prefabs.deleteLinkedConfirm', { name: prefab.name, count: instanceCount })}</Typography.Text>
      {instanceCount > 0 && <Radio.Group defaultValue="unlink" onChange={event => { instanceAction = event.target.value; }}>
        <Space direction="vertical"><Radio value="unlink">{t('prefabs.unlinkInstances')}</Radio><Radio value="delete">{t('prefabs.deleteInstances')}</Radio></Space>
      </Radio.Group>}
    </Space>, okText: t('common.delete'), okButtonProps: { danger: true }, onOk: () => {
      setScenes(previous => previous.map(scene => {
        const instances = ((scene as any)[collection] ?? []);
        if (!instances.some((instance: any) => instance.prefabId === prefab.id)) return scene;
        const values = instanceAction === 'delete'
          ? instances.filter((instance: any) => instance.prefabId !== prefab.id)
          : instances.map((instance: any) => instance.prefabId === prefab.id ? unlinkPrefabInstance(instance, prefab) : instance);
        return { ...scene, [collection]: values, _saved: false };
      }));
      setSettingUtils(previous => {
        const selected = previous.activeSceneObject;
        const selectedInstance = selected?.type === prefab.type
          ? ((scenes.find(scene => scene.id === selected.sceneId) as any)?.[collection] ?? []).find((instance: any) => instance.id === selected.id)
          : undefined;
        return { ...previous,
          ...(instanceAction === 'delete' && selectedInstance?.prefabId === prefab.id ? { activeSceneObject: null, activeTriggerId: null } : {}),
          ...(previous.pendingPrefabPlacement === prefab.id ? { pendingPrefabPlacement: null, activeButton: 'select', activeSubButton: '' } : {}),
        };
      });
      setPrefabs(previous => ({ ...previous, prefabs: previous.prefabs.filter(item => item.id !== prefab.id), _saved: false }));
      setElementSelected(null);
    } });
  };
  const events = (key: string) => Array.isArray((data as any)[key]) ? (data as any)[key] as IScriptsElement[] : [];
  const eventTab = (key: string, label: string) => {
    const items = events(key);
    return {
      key,
      label: attentionLabel(label, countEventAttention(items)),
      children: <>
        {prefab.type === 'actor' && key === 'onUpdateScript' && (
          <ActorOffscreenControl value={data.keepRunningWhileOffscreen}
            onChange={keepRunningWhileOffscreen => update({ keepRunningWhileOffscreen })} />
        )}
        <CollapseEventManager storageKey={key} scripts={items} onScriptsChange={next => update({ [key]: next })} />
        <div style={{ paddingTop: 8 }}>
          <SelectNewEvent compact showFlowButton={false} onEventCreated={item => update({ [key]: [...items, item] })} />
        </div>
      </>,
    };
  };
  return <Content style={{ padding: 10 }}>
    <Flex align="center" justify="space-between"><Typography.Title level={5} style={{ marginTop: 0 }}>{prefab.type === 'actor' ? t('prefabs.actorTitle') : t('prefabs.triggerTitle')}</Typography.Title><Tooltip title={t('prefabs.delete')}><Button type="text" danger aria-label={t('prefabs.delete')} icon={<DeleteOutlined />} onClick={deletePrefab} /></Tooltip></Flex>
    <Input aria-label={t('prefabs.name')} value={prefabNameDraft ?? prefab.name} onFocus={() => setPrefabNameDraft(prefab.name)} onChange={event => setPrefabNameDraft(event.target.value)} onBlur={() => { if (cancelPrefabNameOnBlur.current) { cancelPrefabNameOnBlur.current = false; setPrefabNameDraft(null); return; } if (prefabNameDraft !== null && prefabNameDraft !== prefab.name) update({ name: prefabNameDraft }); setPrefabNameDraft(null); }} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancelPrefabNameOnBlur.current = true; setPrefabNameDraft(null); event.currentTarget.blur(); } }} onPressEnter={event => event.currentTarget.blur()} />
    <Divider style={{ margin: '12px 0' }} />
    {prefab.type === 'actor' ? <>
      <Typography.Text>{t('prefabs.sprite')}</Typography.Text>
      <ActorSpriteSheetPicker tilesets={availableTilesets} spriteFiles={availableSprites} warning={hasAssetReferenceWarning(data, 'spriteId')} spriteId={data.spriteId} onSpriteSelected={spriteId => update({ spriteId })} />
      <Tabs size="small" style={{ marginInline: -10, width: 'calc(100% + 20px)' }} tabBarStyle={{ paddingInline: 8 }} items={[eventTab('onInteractScript', t('events.attentionLocation.interact')), eventTab('onInitScript', t('events.attentionLocation.init')), eventTab('onUpdateScript', t('events.attentionLocation.update'))]} />
    </> : <>
      <Checkbox checked={data.enabled !== false} onChange={event => update({ enabled: event.target.checked })}>{t('prefabs.enabled')}</Checkbox>
      <Typography.Text>{t('prefabs.size')}</Typography.Text>
      <Flex gap={8}><InputNumber addonBefore="W" min={8} step={8} value={data.width ?? 32} onChange={width => update({ width: width ?? 32 })} /><InputNumber addonBefore="H" min={8} step={8} value={data.height ?? 32} onChange={height => update({ height: height ?? 32 })} /></Flex>
      <Tabs size="small" style={{ marginInline: -10, width: 'calc(100% + 20px)' }} tabBarStyle={{ paddingInline: 8 }} items={[eventTab('onEnterScript', t('events.attentionLocation.enter')), eventTab('onLeaveScript', t('events.attentionLocation.leave'))]} />
    </>}
    <AdditionalEventWarnings visibleFields={prefab.type === 'actor' ? ['onInteractScript', 'onInitScript', 'onUpdateScript'] : ['onEnterScript', 'onLeaveScript']} value={data} onChange={update} />
  </Content>;
};

interface IRightPanelProps {
  controllerView: any;
}

function DeferredEventSection({ active = true, placeholder, children }: {
  active?: boolean;
  placeholder?: React.ReactNode;
  children: (active: boolean) => React.ReactNode;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!active || ready) return;
    let task: number | undefined;
    const mount = () => startTransition(() => setReady(true));
    // An occluded Electron window can defer animation frames indefinitely.
    const fallback = window.setTimeout(mount, 150);
    const frame = requestAnimationFrame(() => {
      window.clearTimeout(fallback);
      task = window.setTimeout(mount, 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(fallback);
      window.clearTimeout(task);
    };
  }, [active, ready]);

  if (ready) return <>{children(active)}</>;
  if (!active) return null;
  return <>{placeholder ?? <div aria-busy="true" style={{ padding: '8px 10px' }}>
    <Skeleton active title={false} paragraph={{ rows: 2 }} />
  </div>}</>;
}

function SceneEventSection({ active, children }: { active: boolean; children: (active: boolean) => React.ReactNode }) {
  const { t } = useI18n();
  const placeholder = <div aria-busy="true" data-testid="scene-events-loading">
    <Tabs size="small" items={[
      { key: '1', label: <span style={{ paddingLeft: 8 }}>{t('events.attentionLocation.init')}</span>, children: <Skeleton active title={false} paragraph={{ rows: 2 }} /> },
      { key: '2', label: t('events.attentionLocation.playerHit'), disabled: true },
    ]} />
  </div>;
  return <DeferredEventSection active={active} placeholder={placeholder}>{children}</DeferredEventSection>;
}

type SceneEventEntry = {
  id: string;
  element: React.ContextType<typeof ElementContext>;
  settings: React.ContextType<typeof SettingsUtilsContext>;
  render: (active: boolean) => React.ReactNode;
};

const SceneEventSlot = React.memo(function SceneEventSlot({ entry, active }: { entry: SceneEventEntry; active: boolean }) {
  const slot = useRef<HTMLDivElement>(null);
  const popupContainer = useCallback(() => slot.current ?? document.body, []);
  return <div ref={slot} hidden={!active} data-scene-event-owner={entry.id}>
    <ElementContext.Provider value={entry.element}>
      <SettingsUtilsContext.Provider value={entry.settings}>
        <SceneEventActivity.Provider value={active}>
          <ConfigProvider getPopupContainer={popupContainer}>
            <SceneEventSection active={active}>{entry.render}</SceneEventSection>
          </ConfigProvider>
        </SceneEventActivity.Provider>
      </SettingsUtilsContext.Provider>
    </ElementContext.Provider>
  </div>;
});

function SceneEventCache({ sceneId, children }: { sceneId: string; children: SceneEventEntry['render'] }) {
  const current = {
    id: sceneId,
    element: useContext(ElementContext),
    settings: useContext(SettingsUtilsContext),
    render: children,
  };
  const last = useRef<SceneEventEntry>();
  const previous = useRef<SceneEventEntry>();
  const cached = last.current?.id === sceneId ? previous.current : last.current;
  useLayoutEffect(() => {
    if (last.current?.id !== sceneId) previous.current = last.current;
    last.current = current;
  });
  return <>
    {cached && <SceneEventSlot key={cached.id} entry={cached} active={false} />}
    <SceneEventSlot key={current.id} entry={current} active />
  </>;
}

const SceneRightPanel: React.FC<IRightPanelProps> = ({ controllerView }) => {
  const { t } = useI18n();
  const { token } = useToken();
  const { spriteResources, setSpriteResources, scenes, setScenes, elementSelected: selection, setElementSelected, settings, setSettings, settingUtils, setSettingUtils, palettes, backgrounds, userSettings, setUserSettings } = useAppContexts();
  const elementSelected = selection?._resourceType === 'scene' ? selection : null;
  const isEditingTiles = Boolean(settingUtils.tileEditSceneId);

  const [availableTilesets, setAvailableTilesets] = useState<any[]>([]);
  const [availableAutoTiles, setAvailableAutoTiles] = useState<any[]>([]);
  const [availablePlayerSprites, setAvailablePlayerSprites] = useState<any[]>([]);
  const resolvedPlayerSprites = availablePlayerSprites.flatMap(file => {
    const resource = spriteResources.find(sprite => !sprite._deleted && sprite.filename === file.name);
    return resource ? [{ ...file, id: resource.id, name: resource.name }] : [];
  });
  const [selectedTiles, setSelectedTiles] = useState<number[]>(elementSelected?.selectedTiles || []);
  const isSelectingRef = useRef(false);
  const [isPanningTileset, setIsPanningTileset] = useState(false);
  const tilesetSelectionOverlayRef = useRef<HTMLDivElement | null>(null);
  const tilesetSelectionRef = useRef({ start: { x: 0, y: 0 }, end: { x: 0, y: 0 }, extend: false });
  const tilesetViewportRef = useRef<HTMLDivElement | null>(null);
  const tilesetScrollByLayerRef = useRef(new Map<string, { left: number; top: number }>());
  const [tilesetViewport, setTilesetViewport] = useState<HTMLDivElement | null>(null);
  const bindTilesetViewport = useCallback((node: HTMLDivElement | null) => {
    tilesetViewportRef.current = node;
    setTilesetViewport(node);
  }, []);
  const tilesetPanStartRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(null);
  const [tilesetViewMode, setTilesetViewMode] = useState<'tileset' | 'autoTiles'>('tileset');
  const [autoTileConfigSignal, setAutoTileConfigSignal] = useState(0);
  const modifiedAutoTileSlotsRef = useRef(new Set<number>());
  // TODO(restore-shooter-game): restore these state declarations and reset effect with the Shooter config controls below.
  // const [showSceneCombatConfig, setShowSceneCombatConfig] = useState(false);
  // const [showSceneShooterConfig, setShowSceneShooterConfig] = useState(false);
  // useEffect(() => {
  //   setShowSceneCombatConfig(false);
  //   setShowSceneShooterConfig(false);
  // }, [elementSelected?.id, elementSelected?.sceneType]);

  const TILE_SIZE = 8;
  const editingTilesetLayerId = settingUtils.tileEditLayerId ?? elementSelected?.backgrounds?.[0]?.layerId ?? 0;
  const hoveredAutoTileSceneId = elementSelected?.id;
  const hoverSettingsSetterRef = useRef(setSettingUtils);
  hoverSettingsSetterRef.current = setSettingUtils;
  const handleHoverAutoTileSlot = useCallback((slotIndex: number | null) => {
    hoverSettingsSetterRef.current(previous => {
      if (slotIndex === null) return previous.autoTileSlotHover?.sceneId === hoveredAutoTileSceneId
        ? { ...previous, autoTileSlotHover: null } : previous;
      if (!hoveredAutoTileSceneId) return previous;
      return { ...previous, autoTileSlotHover: { sceneId: hoveredAutoTileSceneId, layerId: editingTilesetLayerId, slotIndex } };
    });
  }, [hoveredAutoTileSceneId, editingTilesetLayerId]);
  const activeTilesetLayer = elementSelected?.backgrounds?.find(layer => layer.layerId === editingTilesetLayerId);
  const activeTilesetId = activeTilesetLayer?.selectedTilesetId ?? elementSelected?.selectedTilesetId ?? '';
  const syncTileSelection = userSettings.syncTileSelectionAcrossLayers ?? false;
  const activeLayerViewKey = `${elementSelected?.id ?? ''}:${syncTileSelection ? 'synced' : editingTilesetLayerId}:${tilesetViewMode}`;
  const activeLayerTileMap = activeTilesetLayer?.tileMap ?? (editingTilesetLayerId === 0 ? elementSelected?.tileMap : undefined);
  const usedTilesetIds = Array.from(new Set((activeLayerTileMap ?? []).flatMap((row: number[], rowIndex: number) => row.flatMap((tile: number, colIndex: number) => {
    if (tile < 0) return [];
    const tilesetId = activeTilesetLayer?.tileMapTilesetIds?.[rowIndex]?.[colIndex] ?? activeTilesetLayer?.selectedTilesetId ?? elementSelected?.selectedTilesetId;
    return tilesetId && !tilesetId.startsWith('auto-tile:') ? [tilesetId] : [];
  }))));
  const tilesetViewById = userSettings.tilesetViews ?? {};
  const activePickerViewId = tilesetViewMode === 'autoTiles' ? AUTO_TILE_VIEW_KEY : syncTileSelection ? `scene:${elementSelected?.id}:synced` : `${elementSelected?.id ?? ''}:${editingTilesetLayerId}:${activeTilesetId}`;
  const activeTilesetView = tilesetViewById[activePickerViewId] ?? { cellSize: tilesetViewMode === 'autoTiles' ? 16 as const : 8 as const, zoom: 100, showGrid: true };
  const tilesetZoom = activeTilesetView.zoom;
  const tilesetCellSize = activeTilesetView.cellSize;
  const autoTileSlots = (settings?.autoTileSlots ?? []).map(slot => typeof slot.autoTileId === 'string'
    ? slot
    : { ...slot, parts: Array.from({ length: 47 }, () => null) });
  const updateTilesetViewForId = (tilesetId: string, patch: Partial<{ cellSize: 8 | 16 | 32; zoom: number; showGrid: boolean }>) => {
    if (!tilesetId) return;
    setUserSettings(previous => ({
      ...previous,
      _saved: false,
      tilesetViews: {
        ...previous.tilesetViews,
        [tilesetId]: { ...(previous.tilesetViews?.[tilesetId] ?? { cellSize: 8, zoom: 100, showGrid: true }), ...patch },
      },
    }));
  };
  const updateTilesetView = (patch: Partial<{ cellSize: 8 | 16 | 32; zoom: number; showGrid: boolean }>) => updateTilesetViewForId(activePickerViewId, patch);
  const [tileset, setTileset] = useState<{
    image: HTMLImageElement | HTMLCanvasElement;
    tileWidth: number;
    tileHeight: number;
    columns: number;
    rows: number;
    source?: string;
  }>({
    image: new Image(),
    tileWidth: TILE_SIZE,
    tileHeight: TILE_SIZE,
    columns: 0,
    rows: 0,
  });
  const tilesPerCell = tilesetCellSize / TILE_SIZE;
  const tilesetDisplayColumns = Math.ceil(tileset.columns / tilesPerCell);
  const tilesetDisplayRows = Math.ceil(tileset.rows / tilesPerCell);
  const tilesetCanvasWidth = tileset.columns * TILE_SIZE;
  const tilesetCanvasHeight = tileset.rows * TILE_SIZE;
  const selectedTileIndexes = useMemo(() => (activeTilesetLayer?.selectedTiles ?? elementSelected?.selectedTiles ?? []).filter((tileIndex: number) => Number.isInteger(tileIndex) && tileIndex >= 0 && tileIndex < tileset.columns * tileset.rows), [activeTilesetLayer?.selectedTiles, elementSelected?.selectedTiles, tileset.columns, tileset.rows]);
  const selectedTilesPath = useMemo(() => {
    const sorted = [...new Set(selectedTileIndexes)].sort((a, b) => a - b);
    const spans: string[] = [];
    for (let index = 0; index < sorted.length;) {
      const start = sorted[index];
      let end = start;
      while (index + 1 < sorted.length && sorted[index + 1] === end + 1 && Math.floor(sorted[index + 1] / tileset.columns) === Math.floor(start / tileset.columns)) end = sorted[++index];
      spans.push(`M${start % tileset.columns * TILE_SIZE} ${Math.floor(start / tileset.columns) * TILE_SIZE}h${(end - start + 1) * TILE_SIZE}v${TILE_SIZE}h-${(end - start + 1) * TILE_SIZE}z`);
      index++;
    }
    return spans.join('');
  }, [selectedTileIndexes, tileset.columns]);
  const selectedTileBounds = selectedTileIndexes.length > 0 ? selectedTileIndexes.reduce((bounds: { minCol: number; minRow: number; maxCol: number; maxRow: number }, tileIndex: number) => {
    const col = tileIndex % tileset.columns;
    const row = Math.floor(tileIndex / tileset.columns);
    return { minCol: Math.min(bounds.minCol, col), minRow: Math.min(bounds.minRow, row), maxCol: Math.max(bounds.maxCol, col), maxRow: Math.max(bounds.maxRow, row) };
  }, { minCol: tileset.columns, minRow: tileset.rows, maxCol: 0, maxRow: 0 }) : null;
  const [mapWidth, setMapWidth] = useState(Math.ceil((elementSelected?.width || 240) / TILE_SIZE));
  const [mapHeight, setMapHeight] = useState(Math.ceil((elementSelected?.height || 160) / TILE_SIZE));
  const [imageType, setImageType] = useState<EImageType>(EImageType.PALETTE_BITMAP_BG);
  const EVENTS_LAYER_ID = 4;
  const backgroundLayers = [0, 1, 2, 3];
  const isSingleLayerScene = elementSelected?.sceneType === ETypeScene.LOGO || elementSelected?.sceneType === ETypeScene.POINTNCLICK;
  const editableLayerIds = isSingleLayerScene ? [2] : backgroundLayers;
  const backgroundPanelLayerIds = [...new Set([...editableLayerIds, ...(elementSelected?.backgrounds ?? []).filter(layer => hasAssetReferenceWarning(layer, 'backgroundId')).map(layer => layer.layerId)])];
  const isEventsLayer = settingUtils.tileEditLayerId === EVENTS_LAYER_ID;
  const sceneForEventsLayer = scenes.find(scene => scene.id === elementSelected?.id) ?? elementSelected;
  const usesIndexedBackgrounds = usesIndexedBackgroundColorBudget(elementSelected);
  const calculatedSceneColorBudget = useSceneColorBudget(elementSelected?.id ?? '');
  const sceneColorBudget = usesIndexedBackgrounds ? calculatedSceneColorBudget : undefined;
  const eventsLayerAttentionCount = [...(sceneForEventsLayer?.actors ?? []), ...(sceneForEventsLayer?.triggers ?? [])]
    .reduce((total, object) => total + countObjectAttention(object), 0) + ((sceneColorBudget?.total ?? 0) > 255 ? 1 : 0);
  const selectedSceneIds = settingUtils.selectedSceneIds ?? (elementSelected?.id ? [elementSelected.id] : []);
  const selectedScenes = scenes.filter(scene => selectedSceneIds.includes(scene.id) && !scene._deleted);
  const moveSelectedScenes = (deltaX: number, deltaY: number) => {
    let activeScene: typeof elementSelected = null;
    setScenes(previous => previous.map(scene => {
      if (!selectedSceneIds.includes(scene.id)) return scene;
      const position = scene.editorPosition ?? { x: scene.x, y: scene.y };
      const updated = { ...scene, x: position.x + deltaX, y: position.y + deltaY, editorPosition: { x: position.x + deltaX, y: position.y + deltaY }, _saved: false };
      if (scene.id === elementSelected?.id) activeScene = updated;
      return updated;
    }));
    if (activeScene) setElementSelected(activeScene);
  };

  useEffect(() => {
    if (selectedSceneIds.length < 2) return;

    const handleGroupMoveKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || target?.closest('input, textarea, select, [contenteditable="true"]')) return;

      const direction: Record<string, [number, number]> = {
        ArrowUp: [0, -16],
        ArrowDown: [0, 16],
        ArrowLeft: [-16, 0],
        ArrowRight: [16, 0],
      };
      const movement = direction[event.key];
      if (!movement) return;

      event.preventDefault();
      moveSelectedScenes(...movement);
    };

    window.addEventListener('keydown', handleGroupMoveKeyDown);
    return () => window.removeEventListener('keydown', handleGroupMoveKeyDown);
  }, [selectedSceneIds, moveSelectedScenes]);
  const groupEvents = [
    {
      key: 'playerHit1Script',
      label: t("world.properties.group1")
    },
    {
      key: 'playerHit2Script',
      label: t("world.properties.group2")
    },
    {
      key: 'playerHit3Script',
      label: t("world.properties.group3")
    },
  ];
  const [activeLayerKey, setActiveLayerKey] = useState("2");
  const [assetReloadVersion, setAssetReloadVersion] = useState(0);

  useEffect(() => {
    const rename = (event: Event) => {
      const detail = (event as CustomEvent<ImageRename>).detail;
      const update = (items: any[]) => items.map(item => item.id === detail.asset.id ? {
        ...item, name: detail.asset.sourceFilename ?? detail.asset.filename,
        path: renamedAssetPath(item.path, detail),
      } : item);
      if (detail.asset.folder === 'tilesets') setAvailableTilesets(update);
      if (detail.asset.folder === 'auto-tiles') setAvailableAutoTiles(update);
      if (detail.asset.folder === 'sprites') setAvailablePlayerSprites(update);
    };
    window.addEventListener('gba-studio:image-renamed', rename);
    return () => window.removeEventListener('gba-studio:image-renamed', rename);
  }, []);

  useEffect(() => {
    const reload = () => setAssetReloadVersion(version => version + 1);
    window.addEventListener('gba-studio:assets-reloaded', reload);
    return () => window.removeEventListener('gba-studio:assets-reloaded', reload);
  }, []);

  useEffect(() => {
    if (!elementSelected) return;
    setMapWidth(Math.ceil((elementSelected.width || 240) / TILE_SIZE));
    setMapHeight(Math.ceil((elementSelected.height || 160) / TILE_SIZE));
    if (isSingleLayerScene) {
      setActiveLayerKey('2');
    }
  }, [elementSelected?.id, elementSelected?.width, elementSelected?.height, isSingleLayerScene, setSettingUtils]);

  useEffect(() => {
    if (!isSingleLayerScene || !elementSelected?.id || settingUtils.tileEditSceneId !== elementSelected.id
      || settingUtils.tileEditLayerId === EVENTS_LAYER_ID) return;
    setSettingUtils(previous => ({
      ...previous,
      tileEditLayerId: EVENTS_LAYER_ID,
      ...(previous.activeButton === 'tiles' || previous.activeButton === 'colorize'
        ? { activeButton: 'select', activeSubButton: '' } : {}),
    }));
  }, [elementSelected?.id, isSingleLayerScene, settingUtils.tileEditSceneId, settingUtils.tileEditLayerId, setSettingUtils]);


  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const viewport = tilesetViewport;
    if (!viewport || tilesetViewMode !== 'tileset') return;
    const saved = tilesetScrollByLayerRef.current.get(activeLayerViewKey);
    viewport.scrollLeft = saved?.left ?? 0;
    viewport.scrollTop = saved?.top ?? 0;
  }, [activeLayerViewKey, tilesetViewport, tilesetViewMode]);

  useEffect(() => {
    const viewport = tilesetViewport;
    if (!viewport) return;
    const saveScroll = () => tilesetScrollByLayerRef.current.set(activeLayerViewKey, { left: viewport.scrollLeft, top: viewport.scrollTop });
    viewport.addEventListener('scroll', saveScroll, { passive: true });
    return () => viewport.removeEventListener('scroll', saveScroll);
  }, [activeLayerViewKey, tilesetViewport]);

  useEffect(() => {
    const viewport = tilesetViewport;
    if (!viewport || tilesetViewMode !== 'tileset') return;

    const handleTilesetWheel = (event: WheelEvent) => {
      if (!event.ctrlKey || !viewport.contains(event.target as Node) || !activePickerViewId) return;
      event.preventDefault();
      event.stopPropagation();
      setUserSettings(previous => {
        const currentView = previous.tilesetViews?.[activePickerViewId] ?? { cellSize: 8 as const, zoom: 100, showGrid: true };
        const zoom = Math.max(50, Math.min(400, currentView.zoom + (event.deltaY < 0 ? 25 : -25)));
        return { ...previous, _saved: false, tilesetViews: { ...previous.tilesetViews, [activePickerViewId]: { ...currentView, zoom } } };
      });
    };

    viewport.addEventListener('wheel', handleTilesetWheel, { capture: true, passive: false });
    return () => viewport.removeEventListener('wheel', handleTilesetWheel, true);
  }, [activePickerViewId, setUserSettings, tilesetViewMode, tilesetViewport]);

  // Load available tilesets
  useEffect(() => {
    const loadTilesets = async () => {
      try {
        if (window.electronAPI && window.electronAPI.fetchImages) {
          setAvailableTilesets(await loadTilesetAssets(settingUtils.projectPathFile ?? settingUtils.localImagePath));
        }
      } catch (error) {
        console.error('Error loading tilesets:', error);
        // A missing asset must remain an empty tileset. Do not invent tiles
        // here: painting without a real tileset is intentionally disabled.
        setAvailableTilesets([]);
      }
    };

    const loadAutoTiles = async () => {
      try {
        setAvailableAutoTiles(await loadAutoTileAssets(settingUtils.projectPathFile ?? settingUtils.localImagePath));
      } catch (error) {
        console.error('Error loading autotile images:', error);
        setAvailableAutoTiles([]);
      }
    };

    const loadPlayerSprites = async () => {
      try {
        if (!window.electronAPI || !window.electronAPI.fetchImages) {
          setAvailablePlayerSprites([]);
          return;
        }

        const spritesData = await window.electronAPI.fetchImages('sprites');
        if (spritesData.status === 'success') {
          setSpriteResources(previous => {
            const missing = (spritesData.fileImages ?? []).filter((filename: string) => /\.(png|jpg|jpeg|gif|bmp)$/i.test(filename) && !previous.some(resource => !resource._deleted && (resource.sourceFolder ?? 'sprites') === 'sprites' && resource.filename === filename));
            return missing.length ? [...previous, ...missing.map(createSpriteResource)] : previous;
          });
          const sprites = spritesData.fileImages?.filter((filename: string) => /\.(png|jpg|jpeg|gif|bmp)$/i.test(filename)).map((filename: string) => ({
            name: filename,
            path: projectImageUrl(spritesData, filename),
          })) || [];
          setAvailablePlayerSprites(sprites);
        } else {
          setAvailablePlayerSprites([]);
        }
      } catch (error) {
        console.error('Error loading player sprites:', error);
        setAvailablePlayerSprites([]);
      }
    };

    loadTilesets();
    loadAutoTiles();
    loadPlayerSprites();
  }, [assetReloadVersion, settingUtils.localImagePath, settingUtils.projectPathFile]);

  useEffect(() => {
    if (elementSelected?.height && elementSelected?.width) {
      setMapWidth((elementSelected.width) / tileset.tileWidth);
      setMapHeight((elementSelected.height) / tileset.tileHeight);
    } 

    const layerSelection = elementSelected?.backgrounds?.find(layer => layer.layerId === editingTilesetLayerId)?.selectedTiles;
    setSelectedTiles(layerSelection ?? elementSelected?.selectedTiles ?? []);
  }, [elementSelected, tileset.tileWidth, tileset.tileHeight, elementSelected?.width, elementSelected?.height, editingTilesetLayerId]);

  // const handleBackgroundChange = (backgroundData: { preview: string, file: File }) => {
  //   if (elementSelected) {
  //     elementSelected.background = backgroundData.preview;
  //     console.log(`..: RightPanel background file ${backgroundData.file}`);
  //   }
  // };

  const handleChangeCameraView = (value: boolean) => {
    if (elementSelected) {
      const updatedElement = { ...elementSelected, showCamera: value };
      setElementSelected(updatedElement);
      setScenes(prevScenes => prevScenes.map(scene => 
        scene.id === updatedElement.id 
          ? { ...scene, ...updatedElement, _saved: false }
          : scene
      ));
    }
  };

  const handleChangeCameraPosition = (axis: 'x' | 'y', value: number | null) => {
    if (!elementSelected) return;

    const cameraPosition = {
      x: Number(elementSelected.cameraPosition?.x) || 0,
      y: Number(elementSelected.cameraPosition?.y) || 0,
      [axis]: Math.round(value ?? 0),
    };
    const updatedElement = { ...elementSelected, cameraPosition };
    setElementSelected(updatedElement);
    setScenes(prevScenes => prevScenes.map(scene =>
      scene.id === updatedElement.id
        ? { ...scene, ...updatedElement, _saved: false }
        : scene
    ));
  };

  const handleSceneNameChange = (name: string) => {
    if (!elementSelected) return;
    const scene = scenes.find(item => item.id === elementSelected.id);
    if (!scene) return;
    setElementSelected({ ...scene, name, _saved: false });
    setScenes(previous => previous.map(item => item.id === scene.id ? { ...item, name, _saved: false } : item));
  };

  const handleMapSizeChange = (dimension: 'width' | 'height', value: number | null, elementId: string) => {
    // World tile editing uses 8×8 GBA tiles. Persist those exact dimensions
    // so reopening a scene does not grow its map by treating them as 16×16.
    const minTiles = dimension === 'width' ? 30 : 20;
    const maxTiles = 128;
    const tileSize = TILE_SIZE;
    
    // Ensure value is multiple of tile size and within bounds
    const clampedValue = Math.max(minTiles, Math.min(maxTiles, Math.floor(value ?? minTiles)));
    const pixelValue = clampedValue * tileSize;
    
    const latestScene = scenes.find(scene => scene.id === elementId) ?? elementSelected;
    if (!latestScene) return;
    if (dimension === 'width') {
      setMapWidth(clampedValue);
      const updatedElement = resizeSceneTileMaps(latestScene, pixelValue, latestScene.height);
      setElementSelected(updatedElement);
      setScenes(prevScenes => prevScenes.map(scene => {
        if (scene.id === elementId) {
          return resizeSceneTileMaps(scene, pixelValue, scene.height);
        }
          return scene;
        })
      );
    } else {
      setMapHeight(clampedValue);
      const updatedElement = resizeSceneTileMaps(latestScene, latestScene.width, pixelValue);
      setElementSelected(updatedElement);
      setScenes(prevScenes => prevScenes.map(scene => {
        if (scene.id === elementId) {
          return resizeSceneTileMaps(scene, scene.width, pixelValue);
        }
          return scene;
        })
      );
    }

  };

  const sceneTypes = [
    { label: t("world.properties.topDown"), value: ETypeScene.TOPDOWN },
    { label: t("world.properties.platformer"), value: ETypeScene.PLATFORM },
    { label: t("world.properties.adventure"), value: ETypeScene.ADVENTURE },
    // TODO(restore-shooter-game): uncomment to let users create/edit Shooter scenes.
    // { label: 'Shooter', value: ETypeScene.SHOOTER },
    { label: t("world.properties.pointClick"), value: ETypeScene.POINTNCLICK },
    { label: t("world.properties.logo"), value: ETypeScene.LOGO }
  ];

  const imageTypes = [
    { icon: <BgColorsOutlined />, label: t("world.properties.paletteBitmapBg"), value: EImageType.PALETTE_BITMAP_BG },
    { icon: <PictureOutlined />, label: t("world.properties.dpDirectBitmapBg"), value: EImageType.DP_DIRECT_BITMAP_BG }
  ];

  const tilesets = availableTilesets;
  const paletteLibrary = palettes.palettes.length ? palettes.palettes : loadPaletteLibrary();
  const paletteOptions = getPreviewPalettes(paletteLibrary, settings?.colorPaletteIds);
  const selectablePaletteSlots = getPaletteSlotOptions(paletteLibrary, settings?.colorPaletteIds);
  const colorizePaletteIds = [...new Set(
    (elementSelected?.backgrounds ?? [])
      .flatMap(layer => layer.tilePaletteIds ?? [])
      .flat()
      .filter((paletteId): paletteId is string => typeof paletteId === 'string' && paletteId.length > 0 && paletteId !== '__original__'),
  )];

  const handleImageTypeChange = (value: EImageType) => {
    if (elementSelected) {
      const updatedElement = { ...elementSelected, imageType: value };
      setElementSelected(updatedElement);
      setScenes(prevScenes => prevScenes.map(scene => 
        scene.id === updatedElement.id 
          ? { ...scene, ...updatedElement, _saved: false }
          : scene
      ));
    }
  };

  const handleTilesetChange = (value: string) => {
    if (elementSelected) {
      const editingLayerId = settingUtils.tileEditLayerId ?? elementSelected.backgrounds?.[0]?.layerId ?? 0;
      const currentLayer = elementSelected.backgrounds?.find(layer => layer.layerId === editingLayerId);
      const currentMap = currentLayer?.tileMap ?? (editingLayerId === 0 ? elementSelected.tileMap : undefined);
      const previousTilesetId = currentLayer?.selectedTilesetId ?? elementSelected.selectedTilesetId ?? null;
      const currentTilesetIds = currentMap?.map((row, rowIndex) => row.map((tile, colIndex) => currentLayer?.tileMapTilesetIds?.[rowIndex]?.[colIndex] ?? (tile >= 0 ? previousTilesetId : null)));
      const layerChanges = {
        selectedTilesetId: value,
        selectedTiles: [],
        ...(currentMap ? { tileMap: currentMap, tileMapTilesetIds: currentTilesetIds } : {}),
      };
      const synchronizedLayers = syncTileSelection
        ? (elementSelected.backgrounds ?? []).map(layer => ({ ...layer, selectedTilesetId: value, selectedTiles: [] }))
        : elementSelected.backgrounds;
      const backgrounds = isEditingTiles
        ? ((synchronizedLayers ?? []).some(layer => layer.layerId === editingLayerId)
          ? (synchronizedLayers ?? []).map(layer => layer.layerId === editingLayerId || syncTileSelection ? { ...layer, ...(syncTileSelection ? { selectedTilesetId: value, selectedTiles: [] } : {}), ...(layer.layerId === editingLayerId ? layerChanges : {}) } : layer)
          : [...(synchronizedLayers ?? []), { layerId: editingLayerId, ...layerChanges }])
        : elementSelected.backgrounds;
      const updatedElement = { ...elementSelected, ...(editingLayerId === 0 || syncTileSelection ? { selectedTilesetId: value, selectedTiles: [] } : {}), ...(isEditingTiles && editingLayerId === 0 && currentMap ? { tileMap: undefined } : {}), backgrounds };
      setSelectedTiles([]);
      setElementSelected(updatedElement);
      setScenes(prevScenes => prevScenes.map(scene => 
        scene.id === updatedElement.id 
          ? { ...scene, ...updatedElement, _saved: false }
          : scene
      ));
    }
  };

  const handleRemoveLayerTileset = (tilesetId: string) => {
    if (!elementSelected) return;
    const layer = activeTilesetLayer ?? { layerId: editingTilesetLayerId, selectedTilesetId: elementSelected.selectedTilesetId };
    const map = (layer.tileMap ?? (editingTilesetLayerId === 0 ? elementSelected.tileMap : undefined) ?? []).map(row => [...row]);
    const tilesetIds = map.map((row, rowIndex) => row.map((tile, colIndex) => layer.tileMapTilesetIds?.[rowIndex]?.[colIndex] ?? (tile >= 0 ? layer.selectedTilesetId ?? elementSelected.selectedTilesetId ?? null : null)));
    const paletteIds = map.map((row, rowIndex) => row.map((_, colIndex) => layer.tilePaletteIds?.[rowIndex]?.[colIndex] ?? null));
    const removedIndices = new Set<number>();
    const columns = map[0]?.length ?? 0;
    map.forEach((row, rowIndex) => row.forEach((tile, colIndex) => {
      if (tile < 0 || tilesetIds[rowIndex][colIndex] !== tilesetId) return;
      row[colIndex] = -1;
      tilesetIds[rowIndex][colIndex] = null;
      paletteIds[rowIndex][colIndex] = null;
      removedIndices.add(rowIndex * columns + colIndex);
    }));
    const remainingTilesetIds = usedTilesetIds.filter(id => id !== tilesetId);
    const backgrounds = (elementSelected.backgrounds?.some(item => item.layerId === editingTilesetLayerId)
      ? elementSelected.backgrounds.map(item => item.layerId === editingTilesetLayerId ? {
      ...item,
      ...layer,
      tileMap: map,
      tileMapTilesetIds: tilesetIds,
      tilePaletteIds: paletteIds,
      tileMapCellOverrides: (item.tileMapCellOverrides ?? []).filter(override => !removedIndices.has(override.index)),
      selectedTilesetId: item.selectedTilesetId === tilesetId ? remainingTilesetIds[0] : item.selectedTilesetId,
      ...(item.selectedTilesetId === tilesetId ? { selectedTiles: [] } : {}),
    } : item)
      : [...(elementSelected.backgrounds ?? []), { ...layer, tileMap: map, tileMapTilesetIds: tilesetIds, tilePaletteIds: paletteIds }]);
    const updatedElement = {
      ...elementSelected,
      selectedTilesetId: elementSelected.selectedTilesetId === tilesetId ? remainingTilesetIds[0] : elementSelected.selectedTilesetId,
      ...(elementSelected.selectedTilesetId === tilesetId ? { selectedTiles: [] } : {}),
      backgrounds,
      _saved: false,
    };
    setElementSelected(updatedElement);
    setScenes(previous => previous.map(scene => scene.id === updatedElement.id ? updatedElement : scene));
    setSettingUtils(previous => previous.tileSourceHover?.tilesetId === tilesetId ? { ...previous, tileSourceHover: null } : previous);
  };

  const handleRelinkTileset = (missingId: string, replacementId: string) => {
    const replacement = availableTilesets.find(asset => asset.id === replacementId && isUuid(asset.id));
    if (!elementSelected || !replacement) return;
    const updated = { ...mapImageAssetReferences(elementSelected, [{ id: replacement.id, folder: 'tilesets', filename: replacement.name, aliases: [missingId] }]), _saved: false };
    setElementSelected(updated);
    setScenes(previous => previous.map(scene => scene.id === updated.id ? updated : scene));
    setSettingUtils(previous => ({ ...previous, tileSourceHover: null }));
  };

  const handleAutoTileSlotsChange = (slots: AutoTileSlot[]) => {
    slots.forEach((slot, index) => {
      const previous = settings?.autoTileSlots?.[index];
      if (slot.autoTileId !== previous?.autoTileId || slot.tileSize !== (previous?.tileSize ?? 16) || slot.parts.some((part, partIndex) => part !== previous?.parts?.[partIndex])) {
        modifiedAutoTileSlotsRef.current.add(index);
      }
    });
    setSettings(previous => ({ ...previous, autoTileSlots: slots, _saved: false }));
  };

  const handleAutoTileConfigurationClose = (slots: AutoTileSlot[], sourceImages: Record<string, AutoTileTilesetImage>) => {
    const changedSlots = new Set(modifiedAutoTileSlotsRef.current);
    modifiedAutoTileSlotsRef.current.clear();
    if (!changedSlots.size) return;

    const recomposeScenes = (images: Record<string, AutoTileTilesetImage>) => {
      const updatedScenes = scenes.map(scene => {
        let sceneChanged = false;
        const backgrounds = scene.backgrounds?.map(layer => {
          if (!layer.autoTileMap?.some(row => row.some(slotIndex => changedSlots.has(slotIndex)))) return layer;
          const columns = Math.max(layer.tileMap?.[0]?.length ?? 0, Math.ceil(scene.width / 8));
          const rows = Math.max(layer.tileMap?.length ?? 0, Math.ceil(scene.height / 8));
          const tileMap = Array.from({ length: rows }, (_, rowIndex) => Array.from({ length: columns }, (_, colIndex) => layer.tileMap?.[rowIndex]?.[colIndex] ?? -1));
          const tilesetIds = Array.from({ length: rows }, (_, rowIndex) => Array.from({ length: columns }, (_, colIndex) => layer.tileMapTilesetIds?.[rowIndex]?.[colIndex] ?? null));
          const autoTileMap = layer.autoTileMap.map(row => [...row]);
          const updatedIndices = new Set<number>();

          autoTileMap.forEach((row, autoRow) => row.forEach((slotIndex, autoCol) => {
            if (!changedSlots.has(slotIndex)) return;
            const slot = slots[slotIndex];
            const parts = slot?.parts ?? [];
            const tileIndexFallback = parts.find(part => part != null) ?? null;
            const imageData = slot?.autoTileId ? images[slot.autoTileId] : undefined;
            const image = imageData?.image;
            const imageWidth = image && 'naturalWidth' in image ? image.naturalWidth : image?.width ?? 0;
            const factor = Math.max(1, (slot?.tileSize ?? 16) / 8);
            const sourceColumns = Math.floor(imageWidth / (factor * 8));
            const mapCol = autoCol;
            const mapRow = autoRow;
            for (let dy = 0; dy < factor; dy += 1) for (let dx = 0; dx < factor; dx += 1) {
              const col = mapCol + dx;
              const r = mapRow + dy;
              if (col < columns && r < rows) updatedIndices.add(r * columns + col);
            }
            if (!parts.some(part => part != null) || !image || sourceColumns < 1) {
              autoTileMap[autoRow][autoCol] = -1;
              for (let dy = 0; dy < factor; dy += 1) for (let dx = 0; dx < factor; dx += 1) {
                const col = mapCol + dx;
                const r = mapRow + dy;
                if (col < columns && r < rows) {
                  tileMap[r][col] = -1;
                  tilesetIds[r][col] = null;
                }
              }
              return;
            }
            const mask = getBlob47Mask((dx, dy) => autoTileMap[autoRow + dy * factor]?.[autoCol + dx * factor] === slotIndex);
            const partIndex = BLOB47_MASK_INDEX.get(mask) ?? BLOB47_MASKS.length - 1;
            const tileIndex = parts[partIndex] ?? tileIndexFallback;
            if (tileIndex == null) return;
            const sourceCol = tileIndex % sourceColumns;
            const sourceRow = Math.floor(tileIndex / sourceColumns);
            const sourceKey = toAutoTileSourceKey(slot.autoTileId!);
            for (let dy = 0; dy < factor; dy += 1) for (let dx = 0; dx < factor; dx += 1) {
              const col = mapCol + dx;
              const r = mapRow + dy;
              if (col >= columns || r >= rows) continue;
              tileMap[r][col] = (sourceRow * factor + dy) * Math.floor(imageWidth / 8) + sourceCol * factor + dx;
              tilesetIds[r][col] = sourceKey;
            }
          }));

          sceneChanged = true;
          return {
            ...layer,
            tileMap,
            tileMapTilesetIds: tilesetIds,
            autoTileMap,
            autoTileMapVersion: 1 as const,
            tileMapCellOverrides: (layer.tileMapCellOverrides ?? []).filter(override => !updatedIndices.has(override.index)),
          };
        });
        return sceneChanged ? { ...scene, backgrounds, _saved: false } : scene;
      });
      setScenes(updatedScenes);
      const updatedSelection = elementSelected && updatedScenes.find(scene => scene.id === elementSelected.id);
      if (updatedSelection && updatedSelection !== elementSelected) setElementSelected(updatedSelection);
    };

    const missingIds = [...changedSlots]
      .map(index => slots[index]?.autoTileId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0 && !sourceImages[id]);
    if (!missingIds.length) {
      recomposeScenes(sourceImages);
      return;
    }
    const scope = settingUtils.projectPathFile ?? settingUtils.localImagePath;
    void loadAutoTileAssets(scope).then(async assets => {
      const loaded = { ...sourceImages };
      await Promise.all([...new Set(missingIds)].map(async id => {
        const asset = assets.find(item => item.id === id);
        if (!asset) return;
        const image = new Image();
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = () => reject(new Error(`Unable to load autotile image ${id}`));
          image.src = asset.path;
        });
        loaded[id] = { image, source: asset.path, width: image.naturalWidth, height: image.naturalHeight };
      }));
      recomposeScenes(loaded);
    }).catch(error => console.error('Unable to refresh autotile cells after configuration:', error));
  };

  const handleAutoTileSlotRemoval = (removedIndex: number, slots: AutoTileSlot[]) => {
    setSettings(previous => ({ ...previous, autoTileSlots: slots, _saved: false }));
    setScenes(previous => previous.map(scene => {
      if (!scene.backgrounds?.some(layer => layer.autoTileMap)) return scene;
      return {
        ...scene,
        backgrounds: scene.backgrounds.map(layer => layer.autoTileMap
          ? { ...layer, autoTileMap: layer.autoTileMap.map(row => row.map(slotIndex => slotIndex === removedIndex ? -1 : slotIndex > removedIndex ? slotIndex - 1 : slotIndex)) }
          : layer),
        _saved: false,
      };
    }));
    setSettingUtils(previous => {
      const selection = previous.selectedAutoTileSlot;
      if (!selection) return previous;
      if (selection.slotIndex === removedIndex) return { ...previous, selectedAutoTileSlot: null };
      return selection.slotIndex > removedIndex
        ? { ...previous, selectedAutoTileSlot: { ...selection, slotIndex: selection.slotIndex - 1 } }
        : previous;
    });
  };

  const selectedSlot = settingUtils.selectedAutoTileSlot;
  const activeSlotIndex = selectedSlot && selectedSlot.sceneId === elementSelected?.id && autoTileSlots[selectedSlot.slotIndex]
    ? selectedSlot.slotIndex : null;
  const handleSelectAutoTileSlot = (slotIndex: number) => {
    if (!elementSelected || !autoTileSlots[slotIndex]) return;
    setSelectedTiles([]);
    const backgrounds = elementSelected.backgrounds?.map(layer =>
      layer.layerId === editingTilesetLayerId ? { ...layer, selectedTiles: [] } : layer,
    );
    const updatedElement = { ...elementSelected, selectedTiles: [], backgrounds, _saved: false };
    setElementSelected(updatedElement);
    setScenes(previous => previous.map(scene => scene.id === updatedElement.id ? updatedElement : scene));
    setSettingUtils(previous => ({
      ...previous,
      selectedAutoTileSlot: { sceneId: elementSelected.id, slotIndex },
      activeButton: 'tiles',
      activeSubButton: 'pencil',
      tileFlipHorizontal: false,
      tileFlipVertical: false,
    }));
  };

  const handleTilesetCellSizeChange = (size: 8 | 16 | 32) => {
    updateTilesetView({ cellSize: size });
    if (tilesetViewMode !== 'autoTiles' || !elementSelected) return;
    const currentIndex = activeSlotIndex ?? undefined;
    const available = (slot: AutoTileSlot | undefined) => Boolean(slot && (slot.tileSize ?? 16) === size && slot.parts.some(part => part != null));
    const nextIndex = currentIndex !== undefined && available(autoTileSlots[currentIndex])
      ? currentIndex : autoTileSlots.findIndex(available);
    if (nextIndex >= 0) handleSelectAutoTileSlot(nextIndex);
    else setSettingUtils(previous => ({ ...previous, selectedAutoTileSlot: null }));
  };

  const handleSceneTypeChange = (value: ETypeScene) => {
    if (!elementSelected) 
      return;

    // função auxiliar para validar backgrounds
    const validChangeBackgrounds = (): IBackgroundElement[] | undefined => {
      const isHDScene = value === ETypeScene.LOGO || value === ETypeScene.POINTNCLICK;
      const elementSelectIsHD = elementSelected?.sceneType === ETypeScene.LOGO || elementSelected?.sceneType === ETypeScene.POINTNCLICK;

      if (elementSelectIsHD != isHDScene) {
        // zera todos os backgrounds
        return elementSelected.backgrounds?.map((bg: IBackgroundElement) => ({
          ...bg,
          backgroundId: null,
          name: "",
          path: ""
        }));
      }
      // mantém os backgrounds atuais
      return elementSelected.backgrounds;
    };

    const updatedElement: ISceneSettings = {
      ...elementSelected,
      sceneType: value,
      renderMode: value === ETypeScene.LOGO || value === ETypeScene.POINTNCLICK ? 'direct_bitmap' : 'regular_tilemap',
      imageType: value === ETypeScene.LOGO || value === ETypeScene.POINTNCLICK ? EImageType.DP_DIRECT_BITMAP_BG : undefined,
      backgrounds: validChangeBackgrounds(),
      _saved: false
    };

    setElementSelected(updatedElement);
    setScenes(prevScenes => prevScenes.map(scene => 
      scene.id === updatedElement.id 
        ? { ...scene, ...updatedElement } 
        : scene
    ));
  }

  // Initialize tileset image
  useEffect(() => {
    const layerId = settingUtils.tileEditLayerId ?? elementSelected?.backgrounds?.[0]?.layerId ?? 0;
    const selectedTilesetId = elementSelected?.backgrounds?.find(layer => layer.layerId === layerId)?.selectedTilesetId ?? elementSelected?.selectedTilesetId;
    let cancelled = false;
    const loadTilesetImage = async () => {
      if (selectedTilesetId) {
        try {
          // Load tileset image from project assets
          const selectedTilesetFile = (await loadTilesetAssets(settingUtils.projectPathFile ?? settingUtils.localImagePath)).find(asset => asset.id === selectedTilesetId);
          if (selectedTilesetFile) {
              const imagePath = selectedTilesetFile.path;
              const img = new Image();
              img.onload = async () => {
                // Calculate tileset dimensions based on actual image size
                const tileWidth = 8;
                const tileHeight = 8;
                const columns = Math.floor(img.naturalWidth / tileWidth);
                const rows = Math.floor(img.naturalHeight / tileHeight);
                const previewImage = await loadPaletteTransparentImage(imagePath);
                if (cancelled) return;
                setTileset({
                  image: previewImage ?? img,
                  tileWidth,
                  tileHeight,
                  columns,
                  rows,
                  source: imagePath,
                });
                // drawTileset();
              };
              img.onerror = () => setTileset({ image: new Image(), tileWidth: TILE_SIZE, tileHeight: TILE_SIZE, columns: 0, rows: 0, source: imagePath });
              img.src = imagePath;
          } else {
            setTileset({ image: new Image(), tileWidth: TILE_SIZE, tileHeight: TILE_SIZE, columns: 0, rows: 0 });
          }
        } catch (error) {
          console.error('Error loading tileset:', error);
          setTileset({ image: new Image(), tileWidth: TILE_SIZE, tileHeight: TILE_SIZE, columns: 0, rows: 0 });
        }
      }
    };

    if (!selectedTilesetId) {
      setTileset({ image: new Image(), tileWidth: TILE_SIZE, tileHeight: TILE_SIZE, columns: 0, rows: 0 });
    }
    loadTilesetImage();
    return () => { cancelled = true; };
  }, [elementSelected?.backgrounds, elementSelected?.selectedTilesetId, settingUtils.localImagePath, settingUtils.tileEditLayerId, assetReloadVersion]);

  const drawTileset = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Desliga o filtro de suavização
    ctx.imageSmoothingEnabled = false;

    if (!tileset.columns || !tileset.rows) return;

    canvas.width = tilesetCanvasWidth;
    canvas.height = tilesetCanvasHeight;

    ctx.fillStyle = token.colorBgContainer;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // If tileset image is loaded, draw it
    const imageWidth = 'naturalWidth' in tileset.image ? tileset.image.naturalWidth : tileset.image.width;
    const imageHeight = 'naturalHeight' in tileset.image ? tileset.image.naturalHeight : tileset.image.height;
    const imageLoaded = !('complete' in tileset.image) || tileset.image.complete;
    if (imageLoaded && imageWidth > 0) {
      for (let cellRow = 0; cellRow < tilesetDisplayRows; cellRow++) {
        for (let cellColumn = 0; cellColumn < tilesetDisplayColumns; cellColumn++) {
          const sourceX = cellColumn * tilesetCellSize;
          const sourceY = cellRow * tilesetCellSize;
          const sourceWidth = Math.min(tilesetCellSize, imageWidth - sourceX);
          const sourceHeight = Math.min(tilesetCellSize, imageHeight - sourceY);
          if (sourceWidth <= 0 || sourceHeight <= 0) continue;
          const destinationX = cellColumn * tilesetCellSize;
          const destinationY = cellRow * tilesetCellSize;
          ctx.drawImage(tileset.image, sourceX, sourceY, sourceWidth, sourceHeight, destinationX, destinationY, sourceWidth, sourceHeight);
        }
      }
    }

  }, [tileset, tilesetCellSize, tilesetDisplayColumns, tilesetDisplayRows, tilesetCanvasWidth, tilesetCanvasHeight, token.colorBgContainer]);

  useEffect(() => {
    if (tilesetViewMode === 'tileset') drawTileset();
  }, [drawTileset, tilesetViewMode]);

  const handleTilesetPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 1) {
      const viewport = tilesetViewportRef.current;
      if (!viewport) return;
      e.preventDefault();
      tilesetPanStartRef.current = { x: e.clientX, y: e.clientY, scrollLeft: viewport.scrollLeft, scrollTop: viewport.scrollTop };
      setIsPanningTileset(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const scale = tilesetZoom / 100;
    const x = (e.clientX - rect.left) / scale;
    const y = (e.clientY - rect.top) / scale;
    const col = Math.max(0, Math.min(tilesetDisplayColumns - 1, Math.floor(x / tilesetCellSize)));
    const row = Math.max(0, Math.min(tilesetDisplayRows - 1, Math.floor(y / tilesetCellSize)));

    tilesetSelectionRef.current = { start: { x: col, y: row }, end: { x: col, y: row }, extend: e.shiftKey };
    isSelectingRef.current = true;
    const overlay = tilesetSelectionOverlayRef.current;
    if (overlay) {
      overlay.style.display = 'block';
      overlay.style.left = `${col * tilesetCellSize * scale}px`;
      overlay.style.top = `${row * tilesetCellSize * scale}px`;
      overlay.style.width = `${Math.min(tilesetCellSize, (tileset.columns - col * tilesPerCell) * TILE_SIZE) * scale}px`;
      overlay.style.height = `${Math.min(tilesetCellSize, (tileset.rows - row * tilesPerCell) * TILE_SIZE) * scale}px`;
    }
  };

  const handleTilesetPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tilesetPanStartRef.current) {
      const viewport = tilesetViewportRef.current;
      if (!viewport) return;
      viewport.scrollLeft = tilesetPanStartRef.current.scrollLeft - (e.clientX - tilesetPanStartRef.current.x);
      viewport.scrollTop = tilesetPanStartRef.current.scrollTop - (e.clientY - tilesetPanStartRef.current.y);
      return;
    }
    if (!isSelectingRef.current) return;

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const scale = tilesetZoom / 100;
    const x = (e.clientX - rect.left) / scale;
    const y = (e.clientY - rect.top) / scale;
    const col = Math.max(0, Math.min(tilesetDisplayColumns - 1, Math.floor(x / tilesetCellSize)));
    const row = Math.max(0, Math.min(tilesetDisplayRows - 1, Math.floor(y / tilesetCellSize)));

    const previousEnd = tilesetSelectionRef.current.end;
    if (previousEnd.x === col && previousEnd.y === row) return;
    tilesetSelectionRef.current.end = { x: col, y: row };
    const overlay = tilesetSelectionOverlayRef.current;
    if (overlay) {
      const left = Math.min(tilesetSelectionRef.current.start.x, col), top = Math.min(tilesetSelectionRef.current.start.y, row);
      const right = Math.max(tilesetSelectionRef.current.start.x, col), bottom = Math.max(tilesetSelectionRef.current.start.y, row);
      const scale = tilesetZoom / 100;
      overlay.style.left = `${left * tilesetCellSize * scale}px`;
      overlay.style.top = `${top * tilesetCellSize * scale}px`;
      overlay.style.width = `${((right - left) * tilesetCellSize + Math.min(tilesetCellSize, (tileset.columns - right * tilesPerCell) * TILE_SIZE)) * scale}px`;
      overlay.style.height = `${((bottom - top) * tilesetCellSize + Math.min(tilesetCellSize, (tileset.rows - bottom * tilesPerCell) * TILE_SIZE)) * scale}px`;
    }
  };

  const handleTilesetPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (tilesetPanStartRef.current) {
      tilesetPanStartRef.current = null;
      setIsPanningTileset(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      return;
    }
    if (!isSelectingRef.current) return;

    isSelectingRef.current = false;
    if (tilesetSelectionOverlayRef.current) tilesetSelectionOverlayRef.current.style.display = 'none';

    const layerId = editingTilesetLayerId;
    const layerSelectedTiles = elementSelected?.backgrounds?.find(layer => layer.layerId === layerId)?.selectedTiles ?? elementSelected?.selectedTiles ?? [];
    const gesture = tilesetSelectionRef.current;
    const anchorTile = gesture.extend ? layerSelectedTiles[0] : undefined;
    const anchorCell = anchorTile === undefined ? gesture.start : {
      x: Math.floor((anchorTile % tileset.columns) / tilesPerCell),
      y: Math.floor(Math.floor(anchorTile / tileset.columns) / tilesPerCell),
    };
    const startCol = Math.min(anchorCell.x, gesture.end.x);
    const endCol = Math.max(anchorCell.x, gesture.end.x);
    const startRow = Math.min(anchorCell.y, gesture.end.y);
    const endRow = Math.max(anchorCell.y, gesture.end.y);

    const newlySelectedTiles: number[] = [];
    for (let row = startRow; row <= endRow; row++) {
      for (let col = startCol; col <= endCol; col++) {
        for (let tileRow = 0; tileRow < tilesPerCell; tileRow++) {
          const baseRow = row * tilesPerCell + tileRow;
          if (baseRow >= tileset.rows) continue;
          for (let tileColumn = 0; tileColumn < tilesPerCell; tileColumn++) {
            const baseCol = col * tilesPerCell + tileColumn;
            if (baseCol >= tileset.columns) continue;
            newlySelectedTiles.push(baseRow * tileset.columns + baseCol);
          }
        }
      }
    }

    const newSelectedTiles = gesture.extend
      ? Array.from(new Set([...layerSelectedTiles, ...newlySelectedTiles]))
      : newlySelectedTiles;
    setSelectedTiles(newSelectedTiles);
    setSettingUtils(previous => ({ ...previous, selectedAutoTileSlot: null, activeButton: 'tiles', activeSubButton: 'pencil', tileFlipHorizontal: false, tileFlipVertical: false }));

    // Update elementSelected with selected tiles
    if (elementSelected) {
      const updatedElement = { ...elementSelected, ...(layerId === 0 || syncTileSelection ? { selectedTiles: newSelectedTiles } : {}), backgrounds: elementSelected.backgrounds?.some(layer => layer.layerId === layerId) ? elementSelected.backgrounds.map(layer => layer.layerId === layerId || syncTileSelection ? { ...layer, selectedTiles: newSelectedTiles, ...(syncTileSelection ? { selectedTilesetId: activeTilesetId } : {}) } : layer) : [...(elementSelected.backgrounds ?? []), { layerId, selectedTiles: newSelectedTiles }] };
      setElementSelected(updatedElement);
      setScenes(prevScenes => prevScenes.map(scene => 
        scene.id === updatedElement.id 
          ? { ...scene, ...updatedElement, _saved: false }
          : scene
      ));
    }
  };

  const handleTilesetPointerCancel = () => {
    tilesetPanStartRef.current = null;
    setIsPanningTileset(false);
    isSelectingRef.current = false;
    if (tilesetSelectionOverlayRef.current) tilesetSelectionOverlayRef.current.style.display = 'none';
  };
  
  useEffect(() => {
    if (!backgroundPanelLayerIds.includes(Number(activeLayerKey))) setActiveLayerKey(String(backgroundPanelLayerIds[0] ?? 2));
  }, [activeLayerKey, elementSelected?.sceneType, elementSelected?.backgrounds]);

  if (selection?._resourceType === 'variables') {
    const variable = selection;
    return (
      <Content>
        <VariableSettingsForm variable={variable} />
      </Content>
    );
  }

  if (selection?._resourceType === 'script') {
    return <ScriptSettingsForm key={selection.id} script={selection} />;
  }

  if (selection?._resourceType === 'prefab') {
    return <PrefabSettingsForm key={selection.id} prefab={selection} availableSprites={resolvedPlayerSprites} availableTilesets={availableTilesets} />;
  }

  if (!elementSelected) {
    return (
      <Content style={{ padding: token.padding }}>
        <RightPanelGWSettings controllerView={controllerView}/>
      </Content>
    );
  }

  if (selectedScenes.length > 1) {
    return (
      <Content style={{ padding: token.padding }}>
        <Space direction="vertical" style={{ width: '100%' }} size="middle">
          <Typography.Text strong>{t("world.properties.groupMovement")}</Typography.Text>
          <Typography.Text type="secondary">{t('world.properties.selectedScenesSummary', { count: selectedScenes.length, name: elementSelected.name })}</Typography.Text>
          <Flex justify="center" gap={8}><Button onClick={() => moveSelectedScenes(0, -16)}>↑</Button></Flex>
          <Flex justify="center" gap={8}><Button onClick={() => moveSelectedScenes(-16, 0)}>←</Button><Button onClick={() => moveSelectedScenes(16, 0)}>→</Button></Flex>
          <Flex justify="center" gap={8}><Button onClick={() => moveSelectedScenes(0, 16)}>↓</Button></Flex>
          <Typography.Text type="secondary">{t("world.properties.eachCommandMovesTheSelectedScenes16")}</Typography.Text>
        </Space>
      </Content>
    );
  }

  if (settingUtils.activeSceneObject) {
    return <SceneObjectSettingsForm
      key={`${settingUtils.activeSceneObject.sceneId}:${settingUtils.activeSceneObject.type}:${settingUtils.activeSceneObject.id}`}
      sceneId={settingUtils.activeSceneObject.sceneId}
      type={settingUtils.activeSceneObject.type}
      objectId={settingUtils.activeSceneObject.id}
      availableSprites={resolvedPlayerSprites}
      availableTilesets={availableTilesets}
    />;
  }

  const getSceneScripts = scenes.find(scene => scene.id === elementSelected.id)?.script;
  const getPlayerHitScripts = (groupKey: string): IScriptsElement[] | undefined => {
    const scene = scenes.find(s => s.id === elementSelected.id);
    if (!scene) return;

    switch (groupKey) {
      case "playerHit1Script":
        return scene.playerHit1Script?.map(s => s);
      case "playerHit2Script":
        return scene.playerHit2Script?.map(s => s);
      case "playerHit3Script":
        return scene.playerHit3Script?.map(s => s);
      default:
        return [];
    }
  };  

  return (
    <Content>
      <Space direction="vertical" size={0} style={{ width: '100%', minWidth: 0, alignItems: 'stretch' }}>
        <ResourceNameInput name={elementSelected.name || ''} defaultName={`SCENE_${elementSelected._index}`} label={t('scene.name')} onChange={handleSceneNameChange} />
        <Divider style={{ margin: 0 }} />
      </Space>
      <Space direction="vertical" style={{ width: '100%' }}>
        {isEditingTiles ? (
          // Tiles Editor Mode - Scene properties + tileset selector
          <Space direction="vertical" style={{ width: '100%', padding: 10 }}>
            <Tabs
              className="gba-background-tabs"
              type="card"
              size="small"
              animated={false}
              activeKey={String(settingUtils.tileEditLayerId ?? elementSelected.backgrounds?.[0]?.layerId ?? 0)}
              items={[...editableLayerIds.map(layerId => ({ key: String(layerId), label: attentionLabel(t('dialogue.events.layer2', { value0: String(layerId) }), sceneColorBudget?.layers.some(layer => layer.layerId === layerId && layer.cumulative > 255 && layer.added > 0) ? 1 : 0), disabled: isSingleLayerScene })), { key: String(EVENTS_LAYER_ID), label: attentionLabel(t('world.properties.eventsTab'), eventsLayerAttentionCount) }]}
              onChange={layerId => setSettingUtils(previous => ({
                ...previous,
                tileEditLayerId: Number(layerId),
                ...(Number(layerId) === EVENTS_LAYER_ID && (previous.activeButton === 'tiles' || previous.activeButton === 'colorize')
                  ? { activeButton: 'select', activeSubButton: '' }
                  : {}),
              }))}
            />
            <Content style={{ width: '100%', height: '100%' }}>
              <Space direction="vertical" >
                <Space>
                  <span>{t("world.properties.mapSize")} {mapWidth * TILE_SIZE} x {mapHeight * TILE_SIZE} px</span>
                </Space>
                <Space direction="vertical" size="small">
                  <span><strong>{t("world.properties.mapSizeInTiles")}</strong></span>
                  <Space>
                    <div>
                      <InputNumber<number>
                        precision={0}
                        addonBefore="W"
                        min={30}
                        max={128}
                        value={mapWidth}
                        onChange={(value) => handleMapSizeChange('width', value, elementSelected.id)}
                        formatter={(value) => `${value} tiles`}
                        parser={(value) => parseInt(value?.replace(' tiles', '') || '30')}
                      />
                    </div>
                    <div>
                      <InputNumber<number>
                        precision={0}
                        addonBefore="H"
                        min={20}
                        max={128}
                        value={mapHeight}
                        onChange={(value) => handleMapSizeChange('height', value, elementSelected.id)}
                        formatter={(value) => `${value} tiles`}
                        parser={(value) => parseInt(value?.replace(' tiles', '') || '20')}
                      />
                    </div>
                  </Space>
                  <span style={{ fontSize: '12px', color: '#666' }}>

                    {t("world.properties.minimum240x160px30x20TilesMaximum1024x1024px128x128")}
                  </span>
                </Space>
              </Space>
            </Content>
            {isEventsLayer ? (
              <>
              <Alert
                type="info"
                showIcon
                message={t('world.properties.eventsLayer')}
                description={t("world.properties.useThisLayerToCreateSelectOr")}
              />{usesIndexedBackgrounds && <SceneColorWarning sceneId={elementSelected.id} />}</>
            ) : <>
            <Divider style={{ margin: '8px 0' }} />
            <Typography.Title level={5} style={{ margin: 0 }}>{t("actor.sprite.tileset")}</Typography.Title>
            <span>{t('tiles.selectedCount', { count: selectedTiles.length })}</span>
            <div style={{ position: 'relative', width: '100%' }}>
              <Segmented
                block
                size="small"
                value={tilesetViewMode}
                options={[{ value: 'tileset', label: t('tiles.viewTileset') }, { value: 'autoTiles', label: <span style={{ display: 'inline-block', paddingRight: 22 }}>{t('tiles.viewAutoTiles')}</span> }]}
                onChange={value => setTilesetViewMode(value as 'tileset' | 'autoTiles')}
              />
              {tilesetViewMode === 'autoTiles' && <Tooltip title={t('tiles.autoTileSettings')}>
                <Button
                  type="text"
                  size="small"
                  aria-label={t('tiles.autoTileSettings')}
                  icon={<SettingOutlined />}
                  onPointerDown={event => event.stopPropagation()}
                  onClick={event => { event.stopPropagation(); setAutoTileConfigSignal(signal => signal + 1); }}
                  style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', zIndex: 2, paddingInline: 5, height: 22 }}
                />
              </Tooltip>}
            </div>
            <Content ref={bindTilesetViewport} style={{
              width: '100%', 
              height: 280,
              minHeight: 280,
              maxHeight: 280,
              flex: '0 0 280px',
              boxSizing: 'border-box',
              backgroundColor: token.colorBgContainer,
              overflow: 'auto',
              position: 'relative'
            }}>
              {tilesetViewMode === 'tileset' ? <>
              {tileset.columns > 0 && tileset.rows > 0 ? <canvas
                  ref={canvasRef}
                  data-tileset-source
                  width={tilesetCanvasWidth}
                  height={tilesetCanvasHeight}
                  onPointerDown={handleTilesetPointerDown}
                  onPointerMove={handleTilesetPointerMove}
                  onPointerUp={handleTilesetPointerUp}
                  onPointerCancel={handleTilesetPointerCancel}
                  onContextMenu={event => event.preventDefault()}
                  title={t("world.properties.holdTheMiddleMouseButtonAndDrag")}
                  style={{ cursor: isPanningTileset ? 'grabbing' : 'crosshair', display: 'block', imageRendering: 'pixelated', touchAction: 'none', width: `${tilesetCanvasWidth * tilesetZoom / 100}px`, height: `${tilesetCanvasHeight * tilesetZoom / 100}px` }}
                /> : <div
                  role="img"
                  aria-label={t("world.properties.noData")}
                  style={{ minHeight: 160, minWidth: 240, display: 'grid', placeItems: 'center', color: '#999', fontSize: 16, userSelect: 'none' }}
                ><img src={imgPlaceholder} alt={t("world.properties.noData")} style={{ width: 96, height: 96, objectFit: 'contain', opacity: .7 }} /></div>}
              {tileset.columns > 0 && tileset.rows > 0 && (
                <svg
                  aria-hidden="true"
                  viewBox={`0 0 ${tilesetCanvasWidth} ${tilesetCanvasHeight}`}
                  style={{ position: 'absolute', left: 0, top: 0, width: `${tilesetCanvasWidth * tilesetZoom / 100}px`, height: `${tilesetCanvasHeight * tilesetZoom / 100}px`, pointerEvents: 'none', overflow: 'visible' }}
                >
                  {activeTilesetView.showGrid && Array.from({ length: tilesetDisplayColumns - 1 }, (_, index) => {
                    const x = (index + 1) * tilesetCellSize;
                    return <line key={`v-${x}`} x1={x} y1={0} x2={x} y2={tilesetCanvasHeight} stroke={token.colorBgContainer} strokeWidth={1} vectorEffect="non-scaling-stroke" />;
                  })}
                  {activeTilesetView.showGrid && Array.from({ length: tilesetDisplayRows - 1 }, (_, index) => {
                    const y = (index + 1) * tilesetCellSize;
                    return <line key={`h-${y}`} x1={0} y1={y} x2={tilesetCanvasWidth} y2={y} stroke={token.colorBgContainer} strokeWidth={1} vectorEffect="non-scaling-stroke" />;
                  })}
                  <path d={selectedTilesPath} fill={token.colorPrimary} fillOpacity={0.2} />
                  {selectedTileBounds && <rect
                    x={selectedTileBounds.minCol * TILE_SIZE}
                    y={selectedTileBounds.minRow * TILE_SIZE}
                    width={(selectedTileBounds.maxCol - selectedTileBounds.minCol + 1) * TILE_SIZE}
                    height={(selectedTileBounds.maxRow - selectedTileBounds.minRow + 1) * TILE_SIZE}
                    fill="none"
                    stroke={token.colorPrimary}
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />}
                </svg>
              )}
              {/* Selection overlay */}
              <div ref={tilesetSelectionOverlayRef} style={{ display: 'none', position: 'absolute', backgroundColor: `color-mix(in srgb, ${token.colorPrimary} 12%, transparent)`, border: `1px solid ${token.colorPrimary}`, boxSizing: 'border-box', pointerEvents: 'none' }} />
              </> : <TilesetAutoTileView
                slots={autoTileSlots}
                autoTiles={availableAutoTiles.map((asset: any) => ({ id: asset.id, name: asset.name }))}
                defaultAutoTileId={availableAutoTiles[0]?.id}
                onChange={handleAutoTileSlotsChange}
                onRemoveSlot={handleAutoTileSlotRemoval}
                onConfigurationClose={handleAutoTileConfigurationClose}
                selectedSlot={activeSlotIndex}
                sceneTileSize={tilesetCellSize}
                onSelectSlot={handleSelectAutoTileSlot}
                onHoverSlot={handleHoverAutoTileSlot}
                zoom={tilesetZoom}
                tilesetViews={tilesetViewById}
                onUpdateSourceView={updateTilesetViewForId}
                assetReloadVersion={assetReloadVersion}
                openConfigurationSignal={autoTileConfigSignal}
              />}
            </Content>
            {tilesetViewMode === 'tileset' && <Space direction="vertical" size={2} style={{ width: '100%', paddingInline: 4 }}>
              <Typography.Text type="secondary" style={{ fontSize: 11 }}>{t('tiles.viewInstructionSelect')}</Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 11 }}>{t('tiles.viewInstructionExtend')}</Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 11 }}>{t('tiles.viewInstructionZoom')}</Typography.Text>
            </Space>}
            <Space align="center">
              <span>{t('tiles.tileSize')}</span>
              <Segmented
                size="small"
                value={tilesetCellSize}
                options={[8, 16, 32].map(size => ({ value: size, label: `${size}×${size}` }))}
                onChange={value => handleTilesetCellSizeChange(value as 8 | 16 | 32)}
              />
              <Checkbox checked={activeTilesetView.showGrid ?? true} onChange={event => updateTilesetView({ showGrid: event.target.checked })}>{t('tiles.grid')}</Checkbox>
              <Checkbox checked={syncTileSelection} onChange={event => {
                const enabled = event.target.checked;
                setUserSettings(previous => ({ ...previous, _saved: false, syncTileSelectionAcrossLayers: enabled }));
                if (!enabled || !elementSelected) return;
                const selected = activeTilesetLayer?.selectedTiles ?? elementSelected.selectedTiles ?? selectedTiles;
                const backgrounds = (elementSelected.backgrounds ?? []).map(layer => ({ ...layer, selectedTilesetId: activeTilesetId || layer.selectedTilesetId, selectedTiles: selected }));
                const updated = { ...elementSelected, selectedTilesetId: activeTilesetId || elementSelected.selectedTilesetId, selectedTiles: selected, backgrounds, _saved: false };
                setSelectedTiles(selected);
                setElementSelected(updated);
                setScenes(previous => previous.map(scene => scene.id === updated.id ? updated : scene));
              }}>{t('tiles.syncSelection')}</Checkbox>
            </Space>
            {usedTilesetIds.length > 0 && <Flex gap={6} wrap="wrap" aria-label={t('tiles.tilesetsUsed')}>
              {usedTilesetIds.map((tilesetId, index) => {
                const color = getEventDepthColor(index);
                const missing = !availableTilesets.some(tileset => tileset.id === tilesetId);
                return <Tag
                key={tilesetId}
                style={{ backgroundColor: `color-mix(in srgb, ${color} 22%, ${token.colorBgContainer})`, borderColor: color, color: token.colorText }}
                closable={!missing}
                onClick={event => {
                  if ((event.target as HTMLElement).closest('.ant-tag-close-icon')) return;
                  handleTilesetChange(tilesetId);
                }}
                onClose={event => { event.preventDefault(); event.stopPropagation(); handleRemoveLayerTileset(tilesetId); }}
                onMouseEnter={() => setSettingUtils(previous => ({ ...previous, tileSourceHover: { sceneId: elementSelected.id, layerId: editingTilesetLayerId, tilesetId, color } }))}
                onMouseLeave={() => setSettingUtils(previous => previous.tileSourceHover?.tilesetId === tilesetId ? { ...previous, tileSourceHover: null } : previous)}
              >{availableTilesets.find(tileset => tileset.id === tilesetId)?.name ?? tilesetId}
                {missing && <span onClick={event => event.stopPropagation()}>
                  <Dropdown trigger={['click']} menu={{ items: availableTilesets.filter(asset => isUuid(asset.id)).map(asset => ({ key: asset.id, label: asset.name })), onClick: ({ key, domEvent }) => { domEvent.stopPropagation(); handleRelinkTileset(tilesetId, key); } }}>
                    <Tooltip title={t('tiles.relinkMissing')} color={token.colorBorder}>
                      <Button type="text" size="small" aria-label={t('tiles.relinkMissing')} icon={<LinkOutlined />} style={{ height: 20, width: 24, minWidth: 24, padding: 0, marginInlineStart: 4 }} />
                    </Tooltip>
                  </Dropdown>
                </span>}
              </Tag>;
              })}
            </Flex>}
            <Select
              aria-label={t('tiles.selectTileset')}
              placeholder={t('tiles.selectTileset')}
              value={elementSelected.backgrounds?.find(layer => layer.layerId === (settingUtils.tileEditLayerId ?? elementSelected.backgrounds?.[0]?.layerId ?? 0))?.selectedTilesetId ?? elementSelected.selectedTilesetId}
              onChange={handleTilesetChange}
              style={{ width: '100%' }}
              options={tilesets.map(ts => ({ label: ts.name, value: ts.id }))}
            />
            <Divider style={{ margin: '8px 0' }} />
            <Typography.Title level={5} style={{ margin: 0 }}>{t("world.properties.colorize")}</Typography.Title>
            <Select
              aria-label={t('scene.colorize.palette')}
              placeholder={t('scene.colorize.palette')}
              style={{ width: '100%' }}
              value={(() => {
                const id = elementSelected.backgrounds?.find(layer => layer.layerId === (settingUtils.tileEditLayerId ?? elementSelected.backgrounds?.[0]?.layerId ?? 0))?.paintPaletteId;
                const slotId = id?.startsWith('__slot__:') ? id : selectablePaletteSlots.find(palette => settings?.colorPaletteIds?.[Number(palette.id.slice(9))] === id)?.id;
                return id ? (selectablePaletteSlots.some(palette => palette.id === slotId) ? slotId : undefined) : '__default__';
              })()}
              onChange={paletteId => {
                const layerId = settingUtils.tileEditLayerId ?? elementSelected.backgrounds?.[0]?.layerId ?? 0;
                const backgrounds = elementSelected.backgrounds?.some(layer => layer.layerId === layerId)
                  ? elementSelected.backgrounds.map(layer => layer.layerId === layerId ? { ...layer, paintPaletteId: paletteId === '__default__' ? null : paletteId ?? null } : layer)
                  : [...(elementSelected.backgrounds ?? []), { layerId, paintPaletteId: paletteId === '__default__' ? null : paletteId ?? null }];
                const updated = { ...elementSelected, backgrounds, _saved: false };
                setElementSelected(updated);
                setScenes(previous => previous.map(scene => scene.id === updated.id ? updated : scene));
              }}
              options={[{ value: '__default__', label: t("world.properties.defaultSettings") }, ...selectablePaletteSlots.map(palette => ({ value: palette.id, label: palette.name }))]}
            />
            {usesIndexedBackgrounds && <SceneColorizeUsage sceneId={elementSelected.id} palettes={paletteOptions.filter(palette => colorizePaletteIds.includes(palette.id))} />}
            </>}
          </Space>
        ) : (
          // Game World Mode - Basic scene properties + Tiles Editor button
          <Content>
            <Space direction="vertical" style={{ width: '100%', padding: 10 }}>
              <Typography.Text>{t("controls.sceneType")}</Typography.Text>
              <Select
                title={t("world.properties.selectSceneType")}
                placeholder={t("world.properties.selectSceneType")}
                value={elementSelected.sceneType || sceneTypes[0].value}
                onChange={handleSceneTypeChange}
                style={{ width: '100%' }}
                options={sceneTypes.map(ts => ({ label: ts.label, value: ts.value }))}
              />
              {/* TODO(restore-shooter-game): restore this Shooter/Combat configuration block when Shooter scenes are re-enabled.
              {(elementSelected.sceneType === ETypeScene.SHOOTER || (settings?.startSceneId === elementSelected.id && hasAssetReferenceWarning(settings?.shooterConfig, 'projectileSpriteId'))) && (
                <>
                  <Button block onClick={() => setShowSceneCombatConfig(value => !value)}>
                    {showSceneCombatConfig ? 'Hide Combat Config' : 'Combat Config'}
                  </Button>
                  {showSceneCombatConfig && <CombatConfigEditor settings={settings} setSettings={setSettings} />}
                  <Button block onClick={() => setShowSceneShooterConfig(value => !value)}>
                    {showSceneShooterConfig ? 'Hide Shooter Config' : 'Shooter Config'}
                  </Button>
                  {(showSceneShooterConfig || (settings?.startSceneId === elementSelected.id && hasAssetReferenceWarning(settings?.shooterConfig, 'projectileSpriteId'))) && <ShooterConfigEditor settings={settings} setSettings={setSettings} />}
                </>
              )}
              */}
              <Typography.Text>{t("world.properties.cameraView")}</Typography.Text>
              <Checkbox 
                defaultChecked={elementSelected.showCamera} 
                onChange={check => handleChangeCameraView(check.target.checked)}
              >

                {t("world.properties.showCameraOnView")}
              </Checkbox>
              <Flex gap={8} style={{ width: '100%' }}>
                <InputNumber<number>
                  precision={0}
                  addonBefore="X"
                  step={1}
                  value={elementSelected.cameraPosition?.x ?? 0}
                  onChange={value => handleChangeCameraPosition('x', value)}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <InputNumber<number>
                  precision={0}
                  addonBefore="Y"
                  step={1}
                  value={elementSelected.cameraPosition?.y ?? 0}
                  onChange={value => handleChangeCameraPosition('y', value)}
                  style={{ flex: 1, minWidth: 0 }}
                />
              </Flex>
              <Divider style={{ margin: `${token.margin}px 0` }} />
              <Typography.Text>{t("world.properties.backgrounds")}</Typography.Text>
              <Tabs 
                className="gba-background-tabs"
                activeKey={activeLayerKey}
                onChange={setActiveLayerKey}
                type="card"
                size={'small'}
                items={backgroundPanelLayerIds.map(key => {
                  const layerId = Number(key);
                  const layer = elementSelected.backgrounds?.find(item => item.layerId === layerId);
                  const layerBackground = backgrounds.find(item => !item._deleted && item.id === layer?.backgroundId);
                  const backgroundAnimationAssets = layerBackground ? [{
                    id: layerBackground.id,
                    name: layerBackground.name,
                    path: joinLocalAssetPath(layerBackground.hd ? settingUtils.localImagePathHD : settingUtils.localImagePath, layerBackground.filename),
                  }] : [];
                  const tileMap = layer?.tileMap ?? (layerId === 0 ? elementSelected.tileMap : undefined) ?? [];
                  const tilesetIds = new Set<string>();
                  tileMap.forEach((row, rowIndex) => row.forEach((tile, colIndex) => {
                    if (tile < 0) return;
                    const tilesetId = layer?.tileMapTilesetIds?.[rowIndex]?.[colIndex] ?? layer?.selectedTilesetId ?? elementSelected.selectedTilesetId;
                    if (tilesetId && !tilesetId.startsWith('auto-tile:')) tilesetIds.add(tilesetId);
                  }));
                  return {
                  key: String(key),
                  label: attentionLabel(t('dialogue.events.layer2', { value0: String(key) }), (hasAssetReferenceWarning(layer, 'backgroundId') ? 1 : 0) + (sceneColorBudget?.layers.some(item => item.layerId === layerId && item.cumulative > 255 && item.added > 0) ? 1 : 0)),
                  children: (
                    <Space direction="vertical" style={{ width: '100%' }}>
                      <BackgroundSelector
                        selectedElementId={elementSelected.id}
                        layerKey={layerId}
                        showPreviewVisibilityToggle
                        tilesetAssets={[...availableTilesets, ...availableAutoTiles.map((asset: any) => ({ id: toAutoTileSourceKey(asset.id), name: asset.name, path: asset.path }))]}
                        hasTilesetTag={tilesetIds.size > 0}
                      />
                      <TileAnimationEditor
                        scene={elementSelected}
                        layerId={layerId}
                        tileset={tileset}
                        tilesetAssets={availableTilesets}
                        backgroundAssets={backgroundAnimationAssets}
                        paletteOptions={paletteOptions}
                        hiddenAnimationIds={(userSettings.hiddenTileAnimations ?? []).filter(key => key.startsWith(`${elementSelected.id}:`)).map(key => key.slice(`${elementSelected.id}:`.length))}
                        onToggleAnimation={id => setUserSettings(previous => {
                          const key = `${elementSelected.id}:${id}`;
                          const hidden = previous.hiddenTileAnimations ?? [];
                          return { ...previous, hiddenTileAnimations: hidden.includes(key) ? hidden.filter(item => item !== key) : [...hidden, key] };
                        })}
                        onSceneChange={updated => {
                          setElementSelected(updated);
                          setScenes(previous => previous.map(scene => scene.id === updated.id ? updated : scene));
                        }}
                        onChange={tileAnimations => {
                          const updated = { ...elementSelected, tileAnimations, _saved: false };
                          setElementSelected(updated);
                          setScenes(previous => previous.map(scene => scene.id === updated.id ? updated : scene));
                        }}
                      />
                    </Space>
                  ),
                  };
                  })
                }
              />
              <Divider variant="solid" style={{ margin: `${token.margin}px 0` }} />

              <PlayerSpriteSheetField scene={elementSelected} />
              
            </Space>

            <SceneEventCache key={settingUtils.projectPathFile} sceneId={elementSelected.id}>
              {active => <>
            <AdditionalEventWarnings visibleFields={['script', 'playerHit1Script', 'playerHit2Script', 'playerHit3Script']} value={scenes.find(scene => scene.id === elementSelected.id) ?? elementSelected} onChange={patch => {
              const updated = { ...(scenes.find(scene => scene.id === elementSelected.id) ?? elementSelected), ...patch, _saved: false };
              setElementSelected(updated);
              setScenes(previous => previous.map(scene => scene.id === updated.id ? updated : scene));
            }} />
            <Tabs 
              key={settingUtils.referenceTarget?.requestId ?? elementSelected?.id}
              // activeKey={'oninit'}
              // onChange={setActiveLayerKey}
              defaultActiveKey="1"
              type="line"
              size={'small'}
              items={
                [
                  {
                    key: '1',
                    label: attentionLabel(<span style={{ paddingLeft: 8 }}>{t("events.attentionLocation.init")}</span>, countEventAttention(getSceneScripts ?? [])),
                    children: (
                      <Content>
                        <CollapseEventManager scripts={getSceneScripts} disabled={!active} />
                        <div data-tour="add-init-event"><SelectNewEvent tabIndex={'1'} disabled={!active} /></div>
                      </Content>
                    )
                  },
                  {
                    key: '2',
                    label: attentionLabel(t('events.attentionLocation.playerHit'), groupEvents.reduce((total, group) => total + countEventAttention(getPlayerHitScripts(group.key) ?? []), 0)),
                    disabled: true,
                    children: (
                      <Tabs
                        defaultActiveKey={settingUtils.referenceTarget?.tab?.startsWith('hit') ? settingUtils.referenceTarget.tab.slice(-1) : '1'}
                        type="card"
                        size={'small'}
                        items={ groupEvents.map((groupEvent) => (
                          {
                            key: groupEvent.key,
                            label: attentionLabel(groupEvent.label, countEventAttention(getPlayerHitScripts(groupEvent.key) ?? [])),
                            children: (
                              <Content>
                                <CollapseEventManager storageKey={`hit:${groupEvent.key}`} scripts={getPlayerHitScripts(groupEvent.key)} onScriptsChange={events => {
                                  const updatedScene = { ...elementSelected, [groupEvent.key]: events, _saved: false };
                                  setElementSelected(updatedScene);
                                  setScenes(previous => previous.map(scene => scene.id === updatedScene.id ? { ...scene, [groupEvent.key]: events, _saved: false } : scene));
                                }} />
                                <SelectNewEvent subTabIndex={groupEvent.key}/>
                              </Content>
                            )
                          }))
                        }
                      />
                    )
                  }
                ]
              }
            />
              </>}
            </SceneEventCache>
          </Content>
        )}
      </Space>
    </Content>
  );
};

function MusicEditorRightPanel() {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const { t } = useI18n();
  const { assets, selectedAssetId, setSelectedAssetId, editorInfo, noteSelection, selectedEditorItem } = useMusicEditorWorkspace();
  const selectedAsset = assets.find(asset => asset.id === selectedAssetId);
  const selectionKind = selectedEditorItem?.kind ?? (noteSelection ? 'note' : 'file');
  const [patternNameDraft, setPatternNameDraft] = useState(editorInfo?.patternName ?? '');
  const [patternRowsDraft, setPatternRowsDraft] = useState(editorInfo?.patternRows ?? 64);
  const [assetNameDraft, setAssetNameDraft] = useState((selectedAsset?.projectSource ? selectedAsset.name.split(/[\\/]/).pop() : selectedAsset?.name)?.replace(/\.[^/.]+$/, '') ?? '');
  const [assetNameFocused, setAssetNameFocused] = useState(false);
  const [artistFocused, setArtistFocused] = useState(false);
  const [instrumentColorOpen, setInstrumentColorOpen] = useState(false);
  const sampleAudioInputRef = useRef<HTMLInputElement>(null);
  const [artistDraft, setArtistDraft] = useState('');
  const [instrumentNameDraft, setInstrumentNameDraft] = useState('');
  const renderInstrumentChoice = (id: number, label: React.ReactNode) => <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, maxWidth: '100%' }}>
    <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: '50%', flex: 'none', background: trackerInstrumentHierarchyColor(id, editorInfo?.instrumentCategories ?? {}, editorInfo?.channelInstrumentTypes?.[String(editorInfo?.selectedChannel)], editorInfo?.instrumentConfigs ?? {}, editorInfo?.instrumentPresetColors ?? {}) }} />
    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
  </span>;
  const [channelNameDraft, setChannelNameDraft] = useState('');
  useEffect(() => { setChannelNameDraft(editorInfo?.channelSettings?.[String(editorInfo.selectedChannel)]?.name ?? ''); }, [editorInfo?.selectedChannel, editorInfo?.channelSettings]);
  const [instrumentTab, setInstrumentTab] = useState('settings');
  const [notePanDraft, setNotePanDraft] = useState(0);
  const [noteVolumeDraft, setNoteVolumeDraft] = useState(100);
  const [notePitchDraft, setNotePitchDraft] = useState(noteSelection?.note ?? 49);
  const [noteLengthDraft, setNoteLengthDraft] = useState(noteSelection?.length ?? 1);
  const [tempoDraft, setTempoDraft] = useState(editorInfo?.tempo ?? 125);
  const [ticksDraft, setTicksDraft] = useState(editorInfo?.speed ?? 6);
  useEffect(() => { setTempoDraft(editorInfo?.tempo ?? 125); }, [editorInfo?.tempo, selectedAsset?.id]);
  useEffect(() => { setTicksDraft(editorInfo?.speed ?? 6); }, [editorInfo?.speed, selectedAsset?.id]);

  useEffect(() => setAssetNameDraft((selectedAsset?.projectSource ? selectedAsset.name.split(/[\\/]/).pop() : selectedAsset?.name)?.replace(/\.[^/.]+$/, '') ?? ''), [selectedAsset?.id, selectedAsset?.name]);
  useEffect(() => setArtistDraft(editorInfo?.artist ?? ''), [editorInfo?.artist, selectedAsset?.id]);
  useEffect(() => { setInstrumentNameDraft(editorInfo?.instrumentNames?.[String(editorInfo.selectedInstrument)] ?? editorInfo?.instrumentSample?.name ?? ''); }, [editorInfo?.selectedInstrument, editorInfo?.instrumentSample?.name, editorInfo?.instrumentNames?.[String(editorInfo?.selectedInstrument ?? 0)]]);
  useEffect(() => { setInstrumentTab('settings'); }, [editorInfo?.format]);
  useEffect(() => { setNotePanDraft(quantizeTrackerNotePan(noteSelection?.pan ?? 0)); }, [noteSelection?.row, noteSelection?.note, noteSelection?.pan]);
  useEffect(() => { setNoteVolumeDraft(noteSelection?.volume ?? 100); }, [noteSelection?.row, noteSelection?.note, noteSelection?.volume]);
  useEffect(() => { setNotePitchDraft(noteSelection?.note ?? 49); }, [noteSelection?.row, noteSelection?.note]);
  useEffect(() => { setNoteLengthDraft(noteSelection?.length ?? 1); }, [noteSelection?.row, noteSelection?.note, noteSelection?.length]);
  const defaultMusicAssetName = sanitizeMusicAssetName((selectedAsset?.name.split(/[\\/]/).pop() ?? '').replace(/\.[^/.]+$/, '')) || 'new-beat';
  const commitAssetName = async () => {
    if (!selectedAsset) return;
    const extensionSource = selectedAsset.projectSource ? selectedAsset.name.split(/[\\/]/).pop() ?? selectedAsset.name : selectedAsset.name;
    const baseName = sanitizeMusicAssetName(assetNameDraft.trim()) || defaultMusicAssetName;
    setAssetNameDraft(baseName);
    const nextLeaf = `${baseName}${extensionSource.match(/\.[^/.]+$/)?.[0] ?? ''}`;
    const parent = selectedAsset.projectSource ? selectedAsset.name.split(/[\\/]/).slice(0, -1).join('/') : '';
    const nextName = parent ? `${parent}/${nextLeaf}` : nextLeaf;
    if (nextName === selectedAsset.name) return;
    const result = selectedAsset.projectSource
      ? await window.electronAPI.renameTrackerProject(selectedAsset.name, nextName)
      : await window.electronAPI.renameAsset('musics', selectedAsset.name, nextName);
    if (result?.status !== 'success') { message.error(t('music.rename.failed')); setAssetNameDraft(extensionSource.replace(/\.[^/.]+$/, '')); return; }
    const savedName = result.filename ?? nextName;
    setSelectedAssetId(selectedAsset.projectSource ? `project:${savedName}` : `0:${savedName}`);
    setAssetNameDraft(nextLeaf.replace(/\.[^/.]+$/, ''));
    window.dispatchEvent(new CustomEvent('gba-studio:assets-reloaded'));
  };
  const commitArtist = () => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-set-artist', { detail: { artist: artistDraft } }));
  useEffect(() => setPatternNameDraft(editorInfo?.patternName ?? ''), [editorInfo?.patternName, editorInfo?.selectedPattern]);
  useEffect(() => setPatternRowsDraft(editorInfo?.patternRows ?? 64), [editorInfo?.patternRows, editorInfo?.selectedPattern]);
  const editNote = (detail: { row?: number; transpose?: number; note?: number; length?: number; instrument?: number; volume?: number; pan?: number; effect?: number; parameter?: number }) =>
    window.dispatchEvent(new CustomEvent('gba-studio:music-editor-edit-note', { detail }));
  const editSample = (detail: { name?: string; volume?: number; loopStart?: number; loopEnd?: number; rootNote?: number; fineTune?: number; panning?: number }) =>
    window.dispatchEvent(new CustomEvent('gba-studio:music-editor-set-sample', { detail }));
  const commitPatternName = () => {
    if (editorInfo?.patternNameEditable && patternNameDraft !== editorInfo.patternName) {
      window.dispatchEvent(new CustomEvent('gba-studio:music-editor-set-pattern', { detail: { name: patternNameDraft } }));
    }
  };
  const commitPatternRows = () => {
    if (editorInfo?.patternNameEditable && patternRowsDraft !== editorInfo.patternRows) {
      window.dispatchEvent(new CustomEvent('gba-studio:music-editor-set-pattern', { detail: { rows: patternRowsDraft } }));
    }
  };
  const transposeNote = (amount: number) => {
    if (noteSelection) editNote({ transpose: amount });
  };
  const instrumentCategory = editorInfo?.instrumentCategories?.[String(editorInfo.selectedInstrument)]
    ?? (editorInfo?.format === 'MOD' ? editorInfo.channelInstrumentTypes?.[String(editorInfo.selectedChannel)] ?? 'Duty' : '');
  const instrumentHierarchyNumber = trackerInstrumentHierarchyNumber(editorInfo?.selectedInstrument ?? 1, editorInfo?.instrumentCategories ?? {});
  const pitchName = noteSelection ? `${['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][(noteSelection.note - 1) % 12]}${Math.floor((noteSelection.note - 1) / 12) + 1}` : '';
  const instrumentSamplePan = editorInfo?.instrumentSample
    ? editorInfo.instrumentSample.panning <= 128
      ? (editorInfo.instrumentSample.panning - 128) / 128
      : (editorInfo.instrumentSample.panning - 128) / 127
    : 0;
  return <div style={{ height: '100%', minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', padding: 12, background: token.colorBgBase, color: token.colorText }}>
    {selectedAsset && <>
      <NameInput className="music-file-name-input" aria-label={t('music.inspector.fileName')} placeholder={defaultMusicAssetName} value={assetNameDraft} onChange={event => setAssetNameDraft(sanitizeMusicAssetName(event.target.value))} onFocus={() => setAssetNameFocused(true)} onBlur={() => { setAssetNameFocused(false); void commitAssetName(); }} onPressEnter={event => event.currentTarget.blur()} style={{ border: `1px solid ${assetNameFocused ? token.colorPrimary : 'transparent'}`, background: assetNameFocused ? token.colorBgContainer : 'transparent', boxShadow: 'none', marginBottom: 6, fontWeight: 600 }} />
      <NameInput aria-label={t('music.inspector.artist')} placeholder={t('music.inspector.artist')} value={artistDraft} onChange={event => setArtistDraft(event.target.value)} onFocus={() => setArtistFocused(true)} onBlur={() => { setArtistFocused(false); commitArtist(); }} onPressEnter={event => event.currentTarget.blur()} maxLength={120} style={{ border: `1px solid ${artistFocused ? token.colorPrimary : 'transparent'}`, background: artistFocused ? token.colorBgContainer : 'transparent', boxShadow: 'none', marginBottom: 10, fontWeight: 600 }} />
    </>}
    {editorInfo ? <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%', flex: 1, minHeight: 0 }}>
      <Typography.Text type="secondary" style={{ display: 'block', width: '100%', paddingBottom: 6, borderBottom: `1px solid ${token.colorBorderSecondary}` }}>{t('music.inspector.properties')}</Typography.Text>
      <Descriptions size="small" column={1}>
        <Descriptions.Item label={t('music.inspector.format')}>{editorInfo.format}</Descriptions.Item>
        <Descriptions.Item>
          <Flex gap={24} justify="center" style={{ width: '100%' }}>
            <Flex vertical align="center" gap={6} style={{ flex: 1, minWidth: 0 }}>
              <Typography.Text>{t('music.inspector.tempo')}</Typography.Text>
              <Flex align="center" justify="center" style={{ height: 80 }}><MusicDial label={t('music.inspector.tempo')} min={32} max={255} step={1} value={tempoDraft} valueText={`${tempoDraft} BPM`} disabled={!editorInfo.capabilities.tempo} onChange={setTempoDraft} onChangeComplete={value => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-set-tempo', { detail: { value } }))} /></Flex>
              <Typography.Text type="secondary">{tempoDraft}  {t("world.properties.bpm")}</Typography.Text>
            </Flex>
            <Flex vertical align="center" gap={6} style={{ flex: 1, minWidth: 0 }}>
              <Typography.Text>{t('music.inspector.ticksPerRow')}</Typography.Text>
              <Flex align="center" justify="center" style={{ height: 80 }}><MusicDial label={t('music.inspector.ticksPerRow')} min={1} max={31} step={1} value={ticksDraft} valueText={`${ticksDraft} ${t('music.inspector.ticks')}`} disabled={!editorInfo.speedEditable} onChange={setTicksDraft} onChangeComplete={value => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-set-speed', { detail: { value } }))} /></Flex>
              <Typography.Text type="secondary">{ticksDraft} {t('music.inspector.ticks')}</Typography.Text>
            </Flex>
          </Flex>
        </Descriptions.Item>
        <Descriptions.Item label={t('music.inspector.channels')}>{editorInfo.channels}</Descriptions.Item>
        <Descriptions.Item label={t('music.inspector.patterns')}>{editorInfo.patterns}</Descriptions.Item>
        <Descriptions.Item label={t('music.inspector.instruments')}>{editorInfo.instruments}</Descriptions.Item>
      </Descriptions>
      {selectionKind === 'pattern' && <section style={{ borderTop: `1px solid ${token.colorBorderSecondary}`, paddingTop: 10 }}>
        <Typography.Text type="secondary">{t('music.inspector.pattern')}</Typography.Text>
        <Descriptions size="small" column={1} style={{ marginTop: 6 }}>
          <Descriptions.Item label={t('music.inspector.patternName')}>
            <Tooltip title={editorInfo.patternNameEditable ? '' : t('music.inspector.readOnlyFormat', { format: editorInfo.format })}>
              <span style={{ display: 'block' }}><Input aria-label={t('music.inspector.patternName')} maxLength={48} value={patternNameDraft} disabled={!editorInfo.patternNameEditable} onChange={event => setPatternNameDraft(event.target.value)} onBlur={commitPatternName} onPressEnter={event => event.currentTarget.blur()} /></span>
            </Tooltip>
          </Descriptions.Item>
          <Descriptions.Item label={t('music.inspector.patternRows')}>
            <Tooltip title={editorInfo.patternLengthEditable ? '' : t('music.inspector.readOnlyFormat', { format: editorInfo.format })}>
              <span style={{ display: 'block' }}><InputNumber aria-label={t('music.inspector.patternRows')} min={editorInfo.patternMinimumRows} max={256} value={patternRowsDraft} disabled={!editorInfo.patternLengthEditable} onChange={value => value !== null && value !== undefined && setPatternRowsDraft(Number(value))} onBlur={commitPatternRows} onPressEnter={event => event.currentTarget.blur()} /></span>
            </Tooltip>
          </Descriptions.Item>
          <Descriptions.Item label={t('music.inspector.patternEvents')}>{editorInfo.patternEvents}</Descriptions.Item>
        </Descriptions>
      </section>}
      {noteSelection && selectionKind === 'note' && <section style={{ borderTop: `1px solid ${token.colorBorderSecondary}`, paddingTop: 10, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <Typography.Text type="secondary">{t('music.inspector.note')}</Typography.Text>
        {noteSelection.count > 1 && <Typography.Text style={{ display: 'block', margin: '5px 0 8px' }}>{t('music.inspector.notesSelected', { count: noteSelection.count })}</Typography.Text>}
        {noteSelection.count > 1 && <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>{t('music.inspector.focusedNoteHint')}</Typography.Text>}
        <Flex vertical gap={10}>
          <Divider orientation="left" plain style={{ margin: '8px 0' }}>{t('music.inspector.instrument')}</Divider>
          <label><Select aria-label={t('music.inspector.instrument')} showSearch optionFilterProp="label" optionRender={option => renderInstrumentChoice(Number(option.value), option.label)} labelRender={option => renderInstrumentChoice(Number(option.value), option.label)} value={noteSelection.instrument} style={{ width: '100%' }} options={trackerInstrumentOptions(editorInfo.instrumentNames && Object.keys(editorInfo.instrumentNames).length ? editorInfo.instrumentNames : Object.fromEntries(Array.from({ length: editorInfo.instruments }, (_, index) => [String(index + 1), ''])), editorInfo.instrumentCategories ?? {}, editorInfo.channelSettings ?? {}, editorInfo.selectedChannel, t)} onChange={value => editNote({ instrument: value })} /></label>
          <Divider orientation="left" plain style={{ margin: '8px 0' }}>{t('music.inspector.position')}</Divider>
          {noteSelection.count === 1 && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Typography.Text>{`${pitchName} · ${t('music.inspector.row', { row: noteSelection.row + 1 })}`}</Typography.Text>
            <Flex justify="space-between" align="center"><Typography.Text>{t('music.inspector.rowLabel')}</Typography.Text><Typography.Text type="secondary">{noteSelection.row + 1}</Typography.Text></Flex>
            <Slider className="gba-music-fader gba-sample-volume-fader" aria-label={t('music.inspector.rowLabel')} min={1} max={editorInfo.patternRows} step={1} value={noteSelection.row + 1} onChange={value => editNote({ row: Number(value) - 1 })} style={{ width: '100%', margin: 0, '--music-accent': token.colorPrimary } as React.CSSProperties} />
          </div>}
          <Flex gap={12} align="stretch">
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <Typography.Text>{t('music.inspector.pitch')}</Typography.Text>
              <Slider className="gba-music-fader gba-sample-volume-fader" aria-label={t('music.inspector.pitch')} vertical min={1} max={96} step={1} value={notePitchDraft} onChange={value => {
                const note = Number(value); setNotePitchDraft(note);
                window.dispatchEvent(new CustomEvent('gba-studio:music-editor-preview-note-pitch', { detail: { note } }));
              }} onChangeComplete={value => {
                const note = Number(value); setNotePitchDraft(note); editNote({ note });
                window.dispatchEvent(new CustomEvent('gba-studio:music-editor-preview-note-pitch', { detail: { clear: true } }));
              }} style={{ height: 112, margin: 0, '--music-accent': token.colorPrimary } as React.CSSProperties} />
              <Typography.Text type="secondary">{pitchName}</Typography.Text>
            </div>
            <Flex vertical justify="center" align="center" gap={12} style={{ flex: 1, minWidth: 0 }}>
              <Flex vertical align="center" gap={4} style={{ width: '100%' }}><Typography.Text>{t('music.inspector.semitone')}</Typography.Text><Space.Compact><Tooltip title={t('music.inspector.lowerSemitone')}><Button aria-label={t('music.inspector.lowerSemitone')} style={{ width: 40 }} disabled={(noteSelection.minNote ?? noteSelection.note) <= 1} onClick={() => transposeNote(-1)}>-</Button></Tooltip><Tooltip title={t('music.inspector.raiseSemitone')}><Button aria-label={t('music.inspector.raiseSemitone')} style={{ width: 40 }} disabled={(noteSelection.maxNote ?? noteSelection.note) >= 96} onClick={() => transposeNote(1)}>+</Button></Tooltip></Space.Compact></Flex>
              <Flex vertical align="center" gap={4} style={{ width: '100%' }}><Typography.Text>{t('music.inspector.octave')}</Typography.Text><Space.Compact><Tooltip title={t('music.inspector.lowerOctave')}><Button aria-label={t('music.inspector.lowerOctave')} style={{ width: 40 }} disabled={(noteSelection.minNote ?? noteSelection.note) <= 12} onClick={() => transposeNote(-12)}>-</Button></Tooltip><Tooltip title={t('music.inspector.raiseOctave')}><Button aria-label={t('music.inspector.raiseOctave')} style={{ width: 40 }} disabled={(noteSelection.maxNote ?? noteSelection.note) >= 85} onClick={() => transposeNote(12)}>+</Button></Tooltip></Space.Compact></Flex>
            </Flex>
          </Flex>
          {noteSelection.count === 1 && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><Flex justify="space-between" align="center"><Typography.Text>{t('music.inspector.length')}</Typography.Text><Typography.Text type="secondary">{noteLengthDraft}</Typography.Text></Flex><Slider className="gba-music-fader gba-sample-volume-fader" aria-label={t('music.inspector.length')} min={1} max={Math.max(1, editorInfo.patternRows - noteSelection.row)} step={1} value={Math.min(noteLengthDraft, Math.max(1, editorInfo.patternRows - noteSelection.row))} onChange={value => { const length = Number(value); setNoteLengthDraft(length); window.dispatchEvent(new CustomEvent('gba-studio:music-editor-preview-note-length', { detail: { length } })); }} onChangeComplete={value => { const length = Number(value); setNoteLengthDraft(length); editNote({ length }); window.dispatchEvent(new CustomEvent('gba-studio:music-editor-preview-note-length', { detail: { clear: true } })); }} style={{ width: '100%', margin: 0, '--music-accent': token.colorPrimary } as React.CSSProperties} /></div>}
          <Divider orientation="left" plain style={{ margin: '8px 0' }}>{t('music.inspector.sound')}</Divider>
          <Flex gap={24} justify="center">
            <Flex vertical align="center" gap={8} style={{ flex: 1 }}>
              <Typography.Text>{t('music.inspector.volume')}</Typography.Text>
              <Tooltip title={noteSelection.volumeEditable === false ? t('music.inspector.readOnlyFormat', { format: editorInfo.format }) : ''}>
                <Flex align="center" justify="center" style={{ height: 80 }}><MusicDial label={t('music.inspector.noteVolumeAria')} min={0} max={100} step={1} value={noteVolumeDraft} valueText={`${noteVolumeDraft}%`} disabled={noteSelection.volumeEditable === false} onChange={setNoteVolumeDraft} onChangeComplete={volume => editNote({ volume })} /></Flex>
              </Tooltip>
              <Typography.Text type="secondary">{noteVolumeDraft}%</Typography.Text>
            </Flex>
            <Flex vertical align="center" gap={8} style={{ flex: 1 }}>
              <Typography.Text>{t("events.sound.pan")}</Typography.Text>
              <Tooltip title={noteSelection.panEditable === false ? t('music.inspector.panConflict') : t('music.inspector.panSnap')}>
                <span><MusicDial panScale label={t('music.inspector.panAria')} min={-1} max={1} step={0.25} value={notePanDraft} disabled={noteSelection.panEditable === false} onChange={value => setNotePanDraft(quantizeTrackerNotePan(value))} onChangeComplete={value => editNote({ pan: quantizeTrackerNotePan(value) })} /></span>
              </Tooltip>
              <Typography.Text type="secondary">{notePanDraft === 0 ? t('music.inspector.center') : `${notePanDraft < 0 ? 'L' : 'R'} ${Math.abs(Math.round(notePanDraft * 100))}%`}</Typography.Text>
            </Flex>
          </Flex>
        </Flex>
      </section>}
      {selectionKind === 'channel' && <section style={{ borderTop: `1px solid ${token.colorBorderSecondary}`, paddingTop: 10 }}>
        <Space direction="vertical" style={{ display: 'flex', marginBottom: 10 }}>
          <label>{t('music.channels.name')}<Input aria-label={t('music.channels.name')} value={channelNameDraft} maxLength={64} placeholder={t('music.channels.defaultName', { number: editorInfo.selectedChannel + 1 })} onChange={event => setChannelNameDraft(event.target.value)} onBlur={() => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-set-channel-settings', { detail: { channel: editorInfo.selectedChannel, name: channelNameDraft } }))} onPressEnter={event => event.currentTarget.blur()} /></label>
          <label>{t('music.channels.allowedType')}<Select aria-label={t('music.channels.allowedType')} value={editorInfo.channelSettings?.[String(editorInfo.selectedChannel)]?.instrumentType ?? 'Any'} options={['Any', 'Duty', 'Wave', 'Noise', 'Other'].map(value => ({ value, label: value === 'Any' ? t('music.channels.anyType') : value === 'Other' ? t('music.instruments.other') : value }))} onChange={instrumentType => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-set-channel-settings', { detail: { channel: editorInfo.selectedChannel, instrumentType } }))} style={{ width: '100%' }} /></label>
        </Space>
        <Typography.Text type="secondary">{t("world.properties.channel")} {editorInfo.selectedChannel + 1}  {t("world.properties.mixer")}</Typography.Text>
        <Space direction="vertical" style={{ display: 'flex', marginTop: 8 }}>
          <Flex gap={12} align="center" justify="center">
            <Flex vertical align="center" gap={8} style={{ flex: 1 }}>
              <Typography.Text>{t('music.inspector.volume')}</Typography.Text>
              <Flex align="center" justify="center" style={{ height: 80 }}><MusicDial label={t("world.properties.musicChannelVolumeDial")} min={0} max={100} step={1} value={Math.round(editorInfo.channelVolume * 100)} valueText={`${Math.round(editorInfo.channelVolume * 100)}%`} onChange={value => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-set-channel', { detail: { kind: 'volume', value: Number(value) / 100 } }))} /></Flex>
              <Typography.Text type="secondary">{Math.round(editorInfo.channelVolume * 100)}%</Typography.Text>
            </Flex>
            <Tooltip title={t(editorInfo.channelMuted ? 'music.channels.unmute' : 'music.channels.mute')}><Button type="default" danger={editorInfo.channelMuted} aria-label={t(editorInfo.channelMuted ? 'music.channels.unmute' : 'music.channels.mute')} aria-pressed={editorInfo.channelMuted} icon={editorInfo.channelMuted ? <AudioMutedOutlined /> : <SoundOutlined />} onClick={() => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-set-channel', { detail: { kind: 'toggle-mute' } }))} /></Tooltip>
            <Flex vertical align="center" gap={8} style={{ flex: 1 }}>
              <Typography.Text>{t("events.sound.pan")}</Typography.Text>
              <MusicDial panScale step={0.25} label={t("world.properties.musicChannelPanDial")} value={editorInfo.channelPan} valueText={`${editorInfo.channelPan < 0 ? 'L' : editorInfo.channelPan > 0 ? 'R' : 'C'} ${Math.round(Math.abs(editorInfo.channelPan) * 100)}%`} onChange={value => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-set-channel', { detail: { kind: 'pan', value: quantizeTrackerNotePan(value) } }))} />
              <Typography.Text type="secondary">{editorInfo.channelPan === 0 ? t('music.inspector.center') : `${editorInfo.channelPan < 0 ? 'L' : 'R'} ${Math.round(Math.abs(editorInfo.channelPan) * 100)}%`}</Typography.Text>
            </Flex>
          </Flex>
        </Space>
      </section>}
      {selectionKind === 'instrument' && <section style={{ borderTop: `1px solid ${token.colorBorderSecondary}`, paddingTop: 10 }}>
        <Typography.Text type="secondary">{t('music.instruments.instrumentNumber', { number: String(instrumentHierarchyNumber).padStart(2, '0') })}{instrumentCategory ? ` · ${instrumentCategory}` : ''}</Typography.Text>
        {editorInfo.instrumentSample && <Space direction="vertical" size={8} style={{ display: 'flex', marginTop: 8 }}>
          <Space.Compact block>
            <ColorPicker onOpenChange={setInstrumentColorOpen} disabledAlpha rootClassName="gba-palette-color-picker" value={editorInfo.instrumentConfig?.color?.startsWith('#') ? editorInfo.instrumentConfig.color : editorInfo.instrumentPresetColors?.[String(editorInfo.selectedInstrument)] ?? ['#68c9b4', '#74a9ff', '#d995ff', '#ffbd68', '#fb8295', '#a9d275'][(editorInfo.selectedInstrument - 1) % 6]} onChange={value => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-set-instrument', { detail: { index: editorInfo.selectedInstrument - 1, type: editorInfo.instrumentCategories?.[String(editorInfo.selectedInstrument)] ?? editorInfo.channelInstrumentTypes?.[String(editorInfo.selectedChannel)] ?? 'Duty', color: value.toHexString() } }))}>
              <Button className="gba-instrument-color-trigger" aria-label={t('music.instruments.color')} data-picker-open={instrumentColorOpen} style={{ width: 32, minWidth: 32, height: 32, padding: 0, border: `1px solid ${token.colorBorder}`, '--input-focus-border': token.colorPrimary, '--input-focus-shadow': `0 0 0 ${token.controlOutlineWidth}px ${token.controlOutline}`, background: editorInfo.instrumentConfig?.color ?? editorInfo.instrumentPresetColors?.[String(editorInfo.selectedInstrument)] ?? ['#68c9b4', '#74a9ff', '#d995ff', '#ffbd68', '#fb8295', '#a9d275'][(editorInfo.selectedInstrument - 1) % 6] } as React.CSSProperties} />
            </ColorPicker>
            <Input aria-label={t('music.instruments.name')} placeholder={t('music.instruments.namePlaceholder')} value={instrumentNameDraft} maxLength={editorInfo.canonicalProject ? 64 : editorInfo.format === 'MOD' ? 22 : undefined} disabled={!editorInfo.canonicalProject && editorInfo.format !== 'MOD'} onChange={event => setInstrumentNameDraft(event.target.value)} onBlur={() => { if (editorInfo.canonicalProject && instrumentNameDraft !== editorInfo.instrumentNames?.[String(editorInfo.selectedInstrument)]) window.dispatchEvent(new CustomEvent('gba-studio:music-editor-action', { detail: { kind: 'set-instrument-name', name: instrumentNameDraft } })); else if (editorInfo.format === 'MOD' && instrumentNameDraft !== editorInfo.instrumentSample?.name) editSample({ name: instrumentNameDraft }); }} onPressEnter={event => event.currentTarget.blur()} style={{ minWidth: 0 }} />
          </Space.Compact>
          <Tabs key={editorInfo.format} size="small" activeKey={instrumentTab} onChange={setInstrumentTab} items={[
            { key: 'settings', label: t('music.instruments.settings'), children: <><Descriptions size="small" column={2}>
          <Descriptions.Item label={t("music.instruments.sample")} span={2}>{editorInfo.instrumentSample.name || 'Unnamed sample'}</Descriptions.Item>
          <Descriptions.Item>
            <Tooltip title={!editorInfo.instrumentSampleEditable ? t('music.inspector.readOnlyFormat', { format: editorInfo.format }) : editorInfo.format === 'XM' ? t('music.inspector.xmSampleVolumeGbaPreview') : ''}>
              <Flex vertical align="center" gap={6} style={{ width: '100%' }}>
                <Typography.Text>{t('music.inspector.sampleVolume')}</Typography.Text>
              <Flex align="center" justify="center" style={{ height: 80 }}><MusicDial label={t('music.inspector.sampleVolume')} min={0} max={100} step={1} value={Math.round((editorInfo.instrumentSample.volume ?? 64) / 64 * 100)} valueText={`${Math.round((editorInfo.instrumentSample.volume ?? 64) / 64 * 100)}%`} disabled={!editorInfo.instrumentSampleEditable} onChange={value => editSample({ volume: Math.round(value / 100 * 64) })} /></Flex>
              <Typography.Text type="secondary">{Math.round((editorInfo.instrumentSample.volume ?? 64) / 64 * 100)}%</Typography.Text>
              </Flex>
            </Tooltip>
          </Descriptions.Item>
          {editorInfo.instrumentSampleTuningEditable && <Descriptions.Item>
            <Flex vertical align="center" gap={6} style={{ width: '100%' }}>
              <Typography.Text>{t('music.inspector.samplePan')}</Typography.Text>
              <Tooltip title={t('music.inspector.panSnap')}>
                <span><MusicDial panScale label={t('music.inspector.samplePan')} min={-1} max={1} step={0.25} value={instrumentSamplePan} valueText={instrumentSamplePan === 0 ? t('music.inspector.center') : `${instrumentSamplePan < 0 ? 'L' : 'R'} ${Math.abs(Math.round(instrumentSamplePan * 100))}%`} onChange={value => {
                  const pan = quantizeTrackerNotePan(value);
                  editSample({ panning: pan < 0 ? Math.round(128 + pan * 128) : Math.round(128 + pan * 127) });
                }} /></span>
              </Tooltip>
              <Typography.Text type="secondary">{instrumentSamplePan === 0 ? t('music.inspector.center') : `${instrumentSamplePan < 0 ? 'L' : 'R'} ${Math.abs(Math.round(instrumentSamplePan * 100))}%`}</Typography.Text>
            </Flex>
          </Descriptions.Item>}
          {editorInfo.instrumentSampleEditable ? <>
            <Descriptions.Item label={t('music.inspector.loopStart')}>
              <InputNumber aria-label={t('music.inspector.loopStart')} min={0} max={editorInfo.instrumentSample.length} step={editorInfo.format === 'MOD' ? 2 : 1} value={editorInfo.instrumentSample.loopStart} onChange={value => value !== null && value !== undefined && editSample({ loopStart: Number(value) })} />
            </Descriptions.Item>
            <Descriptions.Item label={t('music.inspector.loopEnd')}>
              <InputNumber aria-label={t('music.inspector.loopEnd')} min={editorInfo.instrumentSample.loopStart} max={editorInfo.instrumentSample.length} step={editorInfo.format === 'MOD' ? 2 : 1} value={editorInfo.instrumentSample.loopEnd} onChange={value => value !== null && value !== undefined && editSample({ loopEnd: Number(value) })} />
            </Descriptions.Item>
          </> : <>
            <Descriptions.Item label={t('music.inspector.loopStart')}>
              <Tooltip title={t('music.inspector.readOnlyFormat', { format: editorInfo.format })}>
                <span style={{ display: 'inline-block' }}><InputNumber aria-label={t('music.inspector.loopStart')} min={0} max={editorInfo.instrumentSample.length} value={editorInfo.instrumentSample.loopStart} disabled /></span>
              </Tooltip>
            </Descriptions.Item>
            <Descriptions.Item label={t('music.inspector.loopEnd')}>
              <Tooltip title={t('music.inspector.readOnlyFormat', { format: editorInfo.format })}>
                <span style={{ display: 'inline-block' }}><InputNumber aria-label={t('music.inspector.loopEnd')} min={0} max={editorInfo.instrumentSample.length} value={editorInfo.instrumentSample.loopEnd} disabled /></span>
              </Tooltip>
            </Descriptions.Item>
          </>}
          {editorInfo.instrumentSampleTuningEditable && <>
            <Descriptions.Item label={t('music.inspector.rootNote')}>
              <InputNumber aria-label={t('music.inspector.rootNote')} min={-80} max={175} value={editorInfo.instrumentSample.rootNote} onChange={value => value !== null && value !== undefined && editSample({ rootNote: Number(value) })} />
            </Descriptions.Item>
          </>}
          <Descriptions.Item label={t(editorInfo.format === 'MOD' ? 'music.inspector.fineTuneMod' : 'music.inspector.fineTune')}>
            <Tooltip title={editorInfo.instrumentSampleFineTuneEditable ? '' : t('music.inspector.readOnlyFormat', { format: editorInfo.format })}>
              <span style={{ display: 'inline-block' }}><InputNumber aria-label={t(editorInfo.format === 'MOD' ? 'music.inspector.fineTuneMod' : 'music.inspector.fineTune')} min={editorInfo.format === 'MOD' ? -8 : -128} max={editorInfo.format === 'MOD' ? 7 : 127} step={1} value={editorInfo.instrumentSample.fineTune} disabled={!editorInfo.instrumentSampleFineTuneEditable} onChange={value => value !== null && value !== undefined && editSample({ fineTune: Number(value) })} /></span>
            </Tooltip>
          </Descriptions.Item>
          {!editorInfo.instrumentSampleTuningEditable && <Descriptions.Item label={t('music.inspector.sampleTuning')}><Typography.Text type="secondary">{t('music.inspector.sampleTuningReadOnly', { format: editorInfo.format })}</Typography.Text></Descriptions.Item>}
            </Descriptions>
            <Divider style={{ margin: '12px 0' }} />
            <Typography.Text strong>{t('music.instruments.testInstrument')}</Typography.Text>
            <Space.Compact block style={{ marginTop: 8 }}>
              {Array.from({ length: 7 }, (_, index) => index + 2).map(octave => {
                const testNote = () => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-test-instrument', { detail: { note: (octave - 1) * 12 + 1 } }));
                return <Button key={octave} size="middle" style={{ flex: 1, minWidth: 0, height: 32, minHeight: 32, maxHeight: 32, paddingInline: 4 }} aria-label={t('music.instruments.testNote', { note: `C${octave}` })} onPointerDown={event => { if (event.button === 0) testNote(); }} onClick={event => { if (event.detail === 0) testNote(); }}>{`C${octave}`}</Button>;
              })}
            </Space.Compact></> },
            { key: 'sample', label: t('music.instruments.sample'), children: <Space direction="vertical" size={8} style={{ display: 'flex' }}>
              {editorInfo.capabilities.importWavSample && <Flex gap={6} wrap="wrap">
                <Button size="small" onClick={() => sampleAudioInputRef.current?.click()}>{t('music.instruments.replaceSampleAudio')}</Button>
                <Button size="small" icon={<AudioOutlined />} onClick={() => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-action', { detail: { kind: 'record-microphone' } }))}>{t('music.instruments.recordMicrophone')}</Button>
                <input ref={sampleAudioInputRef} type="file" accept="audio/*,.wav" aria-label={t("world.properties.musicSampleAudioFile")} hidden onChange={event => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (file) window.dispatchEvent(new CustomEvent('gba-studio:music-editor-action', { detail: { kind: 'import-sample', file, replaceSelected: true } }));
                }} />
              </Flex>}
              {editorInfo.instrumentSample.pcmEditable && <Button size="small" onClick={() => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-action', { detail: { kind: 'open-sample-editor' } }))}>{t('music.sample.editorOpen')}</Button>}
              {editorInfo.instrumentSample.waveform && <button type="button" aria-label={t('music.sample.editorOpen')} disabled={!editorInfo.instrumentSample.pcmEditable} onClick={() => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-action', { detail: { kind: 'open-sample-editor' } }))} style={{ display: 'block', width: '100%', padding: 0, border: 0, borderRadius: 5, background: 'transparent', cursor: editorInfo.instrumentSample.pcmEditable ? 'pointer' : 'default' }}><svg role="img" aria-label={t('music.sample.editorWaveform')} viewBox="0 0 640 64" preserveAspectRatio="none" style={{ display: 'block', width: '100%', height: 56, background: token.colorFillTertiary, borderRadius: 5 }}>
                <line x1="0" y1="32" x2="640" y2="32" stroke={token.colorBorderSecondary} strokeWidth="1" />
                <polyline points={editorInfo.instrumentSample.waveform.map((value, index) => `${index * 5},${32 - value * 28}`).join(' ')} fill="none" stroke={token.colorPrimary} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
              </svg></button>}
              {editorInfo.instrumentSample.pcmEditable && <>
                <Typography.Text type="secondary">{t('music.sample.edit.warning')}</Typography.Text>
                <Flex gap={4} wrap="wrap">
                  {(['normalize', 'remove-dc', 'reverse', 'fade-out'] as const).map(operation => <Button key={operation} size="small" onClick={() => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-edit-sample-pcm', { detail: { operation } }))}>{t(`music.sample.edit.${operation === 'remove-dc' ? 'removeDc' : operation === 'fade-out' ? 'fadeOut' : operation}`)}</Button>)}
                </Flex>
              </>}
              <Descriptions size="small" column={1}>
              <Descriptions.Item label={t('music.instruments.sampleLength')}>{editorInfo.instrumentSample.length}  {t("world.properties.bytes")}</Descriptions.Item>
              <Descriptions.Item label={t('music.instruments.sampleFormat')}>{editorInfo.format}{editorInfo.format === 'MOD' ? t("world.properties.8BitSignedPcm") : ''}</Descriptions.Item>
              <Descriptions.Item label={t('music.instruments.sampleLoop')}>{editorInfo.instrumentSample.loopEnd > editorInfo.instrumentSample.loopStart ? `${editorInfo.instrumentSample.loopStart}–${editorInfo.instrumentSample.loopEnd}` : t('music.inspector.noEffect')}</Descriptions.Item>
              </Descriptions>
            </Space> },
            { key: 'envelopes', label: t('music.envelope.title'), disabled: !editorInfo.canonicalProject, children: <MusicInstrumentEnvelopeEditor
              volume={editorInfo.instrumentEnvelopes?.volume ?? { points: [{ tick: 0, value: 1 }], sustainStart: 0, sustainEnd: 0, loopStart: 0, loopEnd: 0, enabled: false, sustainEnabled: false, loopEnabled: false }}
              panning={editorInfo.instrumentEnvelopes?.panning ?? { points: [{ tick: 0, value: 0.5 }], sustainStart: 0, sustainEnd: 0, loopStart: 0, loopEnd: 0, enabled: false, sustainEnabled: false, loopEnabled: false }}
              fadeout={editorInfo.instrumentEnvelopes?.fadeout ?? 0}
              enabled={editorInfo.canonicalProject}
              editable={editorInfo.canonicalProject && editorInfo.format === 'XM'}
              onChange={(envelopeType, envelope, nextFadeout) => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-action', { detail: { kind: 'set-instrument-envelope', envelopeType, envelope, fadeout: nextFadeout } }))}
            /> },
            { key: 'zones', label: t('music.zones.title'), disabled: !editorInfo.canonicalProject, children: <MusicInstrumentZoneEditor
              zones={editorInfo.instrumentZones?.zones ?? []}
              samples={editorInfo.instrumentZones?.samples ?? []}
              editable={editorInfo.canonicalProject}
              onChange={zones => window.dispatchEvent(new CustomEvent('gba-studio:music-editor-action', { detail: { kind: 'set-instrument-zones', zones } }))}
            /> },
          ]} />
        </Space>}
        {!editorInfo.instrumentSample && <Typography.Text type="secondary" style={{ display: 'block', marginTop: 6 }}>{t("world.properties.noSampleDataAvailable")}</Typography.Text>}
        {editorInfo.instrumentSample?.zones.map(zone => <Typography.Text key={zone} type="secondary" style={{ display: 'block', fontSize: 11 }}>{zone}</Typography.Text>)}
      </section>}
    </div> : selectedAsset ? <Space direction="vertical" style={{ width: '100%' }}>
      <Tag>{selectedAsset.extension}</Tag>
      <Typography.Text type="secondary">{t('music.inspector.fileInfo')}</Typography.Text>
    </Space> : <Typography.Text type="secondary">{t('music.inspector.selectFile')}</Typography.Text>}
  </div>;
}

const RightPanel: React.FC<IRightPanelProps & { musicEditorMode?: boolean }> = ({ musicEditorMode = false, ...props }) =>
  musicEditorMode ? <MusicEditorRightPanel /> : <SceneRightPanel {...props} />;

export default RightPanel;
