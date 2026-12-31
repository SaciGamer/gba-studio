import { normalizeCursorAnimation } from '../../../../shared/cursorAnimation';
import { fetchCachedProjectImages, projectAssetRevision, projectImageUrl } from '@/utils/projectAssetCache';
import { localizeEditorOptions } from '@/i18n/editorUi';
import EditImageButton from './EditImageButton';
import { ImageContext, requestImage } from './resourceEditors/image/ImageContext';
import type { ImageOrigin } from './resourceEditors/image/ImageSession';
import { Plus } from 'lucide-react';
import { imageAssetFilename, imageAssetStem, type ImageAssetIdentity } from '../../../../shared/imageAssetIdentity';
import PointerSlider from './PointerSlider';
import { ScissorOutlined, SnippetsOutlined } from '@/components/common/EditorIcons';
import { useMemo as useEditorOptionsMemo } from 'react';
import { createSpriteResource } from '../../../../shared/spriteIdentity';
import { isModalOpen } from '@/utils/isModalOpen';
import useAppContexts from '@/providers/contexts/AppContexts';
import { getPaletteSlotOptions, loadPaletteLibrary } from './resourceEditors/paletteLibrary';
import { PaletteSwatch } from './PaletteSwatch';
import ActorColliderOverlay from './ActorColliderOverlay';
import ActorOriginOverlay from './ActorOriginOverlay';
import { getLanguageDirection, useI18n } from '@/i18n/I18n';
import { IMainSettings, ISpriteAnimation, ISpriteAnimationState, ISpriteCanvasFrame, ISpriteFramePiece } from '@/providers/contexts/interfaces/ISettingElement';
import { ISpriteSettings } from '@/providers/contexts/interfaces/ISpriteElement';
import { AimOutlined, ArrowDownOutlined, ArrowUpOutlined, BorderInnerOutlined, CaretRightOutlined, CopyOutlined, DeleteOutlined, PlusOutlined, TableOutlined, VerticalAlignBottomOutlined, VerticalAlignTopOutlined, ZoomInOutlined, ZoomOutOutlined } from '@/components/common/EditorIcons';
import PanelSearchButton, { usePanelActionTooltip } from '@/components/common/PanelSearchButton';
import { App, Button, Checkbox, Tree, Divider, Empty, Flex, Input, List, Popconfirm, Select, Space, Spin, Splitter, Tag, theme, Tooltip, Typography } from 'antd';
import StepInputNumber, { InputNumber } from './StepInputNumber';
import { PauseOutlined, PlaySquareOutlined, StepBackwardOutlined, StepForwardOutlined } from '@/components/common/EditorIcons';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { loadPaletteTransparentImage, clearPaletteTransparentImageCache, getPaletteIndexZeroColor } from '@/utils/paletteTransparency';
import { composeAnimationCanvas, getAnimationCanvasFrameSize } from '@/utils/spriteAnimationCanvas';
import { getNextZoomStep } from '@/utils/zoom';
import { NAVIGATION_HEADER_HEIGHT } from '@/utils/workspaceLayout';
import type { SpriteCenterLayout, IUserSettings } from '@/providers/contexts/interfaces/IUserSettings';
import ResourceDropSurface from './resourceEditors/ResourceDropSurface';
import ResourceEditorShell from './resourceEditors/ResourceEditorShell';
import NameInput from './NameHover';
import { v4 as uuidv4 } from 'uuid';

const ANIMATION_SPEED_OPTIONS = [
  { value: 0, label: 'None', labelKey: "events.motion.none", fps: 0 },
  { value: 1, label: 'Speed 1', labelKey: "world.properties.speed1", fps: 0.47 },
  { value: 2, label: 'Speed 2', labelKey: "world.properties.speed2", fps: 0.94 },
  { value: 3, label: 'Speed 3', labelKey: "world.properties.speed3", fps: 1.88 },
  { value: 4, label: 'Speed 4', labelKey: "world.properties.speed4", fps: 3.75 },
  { value: 5, label: 'Speed 5', labelKey: "world.properties.speed5", fps: 7.5 },
  { value: 6, label: 'Speed 6', labelKey: "world.properties.speed6", fps: 15 },
  { value: 7, label: 'Speed 7', labelKey: "world.properties.speed7", fps: 30 },
  { value: 8, label: 'Speed 8', labelKey: "sprites.interface.speed8", fps: 60 },
] as const;

const SPRITE_LIBRARY_GROUPS = [
  { folder: 'sprites', label: 'editor.sprites' },
  { folder: 'avatars', label: 'backgrounds.library.avatars' },
  { folder: 'emotes', label: 'backgrounds.library.emotes' },
  { folder: 'ui', label: 'settings.interface.uiElements' },
] as const;

interface SpriteAsset {
  layeredId?: string;
  folder: typeof SPRITE_LIBRARY_GROUPS[number]['folder'];
  resourceName?: string;
  id: string;
  name: string;
  path: string;
}

interface SpriteSourceSelection {
  x: number;
  y: number;
  width: number;
  height: number;
}


const emptyCanvasFrames: ISpriteCanvasFrame[] = [];

const animationsByType: Record<string, Array<{ key: string; name: string; type: string }>> = {
  'fixed-direction': [
    { key: 'idle', name: 'Idle', type: 'idle' },
  ],
  'fixed-direction-movement': [
    { key: 'idle', name: 'Idle', type: 'idle' },
    { key: 'moving', name: 'Moving', type: 'movement' },
  ],
  'horizontal-directions': [
    { key: 'idle-right', name: 'Idle Right', type: 'idle' },
  ],
  'horizontal-directions-movement': [
    { key: 'idle-right', name: 'Idle Right', type: 'idle' },
    { key: 'moving-right', name: 'Moving Right', type: 'movement' },
  ],
  'four-directions': [
    { key: 'idle-right', name: 'Idle Right', type: 'idle' },
    { key: 'idle-up', name: 'Idle Up', type: 'idle' },
    { key: 'idle-down', name: 'Idle Down', type: 'idle' },
  ],
  'four-directions-movement': [
    { key: 'idle-right', name: 'Idle Right', type: 'idle' },
    { key: 'idle-up', name: 'Idle Up', type: 'idle' },
    { key: 'idle-down', name: 'Idle Down', type: 'idle' },
    { key: 'moving-right', name: 'Moving Right', type: 'movement' },
    { key: 'moving-up', name: 'Moving Up', type: 'movement' },
    { key: 'moving-down', name: 'Moving Down', type: 'movement' },
  ],
  'eight-directions': ['right', 'up', 'down', 'up-right', 'down-right'].map(direction => ({ key: `idle-${direction}`, name: `Idle ${direction}`, type: 'idle' })),
  'eight-directions-movement': ['idle', 'moving'].flatMap(family => ['right', 'up', 'down', 'up-right', 'down-right'].map(direction => ({ key: `${family}-${direction}`, name: `${family === 'idle' ? 'Idle' : 'Moving'} ${direction}`, type: family === 'idle' ? 'idle' : 'movement' }))),
  'platformer-player': [
    { key: 'idle', name: 'Idle', type: 'idle' },
    { key: 'running', name: 'Running', type: 'movement' },
    { key: 'jumping', name: 'Jumping', type: 'jump' },
    { key: 'climbing', name: 'Climbing', type: 'climb' },
  ],
  cursor: [
    { key: 'static', name: 'Static', type: 'static' },
    { key: 'hover', name: 'Hover', type: 'hover' },
  ],
};

const animationsForType = (type: string, existing: ISpriteAnimation[] = [], flipRightToCreateLeftFacingFrames = true, width = 16, height = 16): ISpriteAnimation[] => {
  const definitions = (animationsByType[type] ?? animationsByType['four-directions-movement']).flatMap(definition => [
    definition,
    ...(!flipRightToCreateLeftFacingFrames && definition.key.endsWith('-right')
      ? [{
        key: definition.key.replace('-right', '-left'),
        name: definition.name.replace('Right', 'Left'),
        type: definition.type,
      }]
      : []),
  ]);
  const equivalentKeys = [
    ['idle', 'idle-right', 'static'],
    ['moving', 'moving-right', 'running'],
  ];
  const keyOf = (animation: ISpriteAnimation) => normalizeCursorAnimation(type, animation).key ?? animation.id;
  return definitions.map(definition => {
    const aliases = equivalentKeys.find(keys => keys.includes(definition.key));
    const current = existing.find(animation => keyOf(animation) === definition.key)
      ?? existing.find(animation => aliases?.includes(keyOf(animation))
        && !definitions.some(target => target.key === keyOf(animation)));
    return current
      ? { ...current, key: definition.key, name: definition.name, type: definition.type }
      // Every generated animation starts with one editable frame slot. This
      // keeps a newly created state usable immediately, including after
      // changing its animation preset.
      : { ...definition, id: uuidv4(), frames: [], canvasFrames: [{ id: uuidv4(), width: Math.max(8, width), height: Math.max(8, height), pieces: [] }] };
  });
};

const SpriteEditor: React.FC = () => {
  const imageSession = React.useContext(ImageContext);
  const { message, modal } = App.useApp();
  const { t, language } = useI18n();
  const headerActionTooltip = usePanelActionTooltip();
  const animationDisplayName = (animation: ISpriteAnimation) => {
    const animationKey = animation.key ?? animation.name.trim().toLowerCase().replace(/\s+/g, '-');
    const key = `sprites.animation.${animationKey}`;
    const translated = t(key);
    return translated === key ? animation.name : translated;
  };
  const localizedANIMATION_SPEED_OPTIONS = useEditorOptionsMemo(() => localizeEditorOptions(ANIMATION_SPEED_OPTIONS, t), [t]);
  const { settings, setSettings, spriteResources, setSpriteResources, userSettingsRef, setUserSettings, settingUtils, palettes } = useAppContexts();
  const paletteSlots = React.useMemo(() => getPaletteSlotOptions(
    palettes?.palettes?.length ? palettes.palettes : loadPaletteLibrary(), settings?.colorPaletteIds,
  ), [palettes?.palettes, settings?.colorPaletteIds]);
  const discoveredSpriteIds = useRef(new Map<string, string>());
  const assetReloadOrigin = useRef(uuidv4());
  const currentSpriteResources = useRef<ISpriteSettings[]>(spriteResources);
  currentSpriteResources.current = spriteResources;
  const [sprites, setSprites] = useState<SpriteAsset[]>([]);
  const assetRequest = useRef(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const sourceFolder = sprites.find(sprite => sprite.id === selectedId)?.folder ?? 'sprites';
  const explicitSelectionProject = useRef<string | null>(null);
  const pendingSpriteSelection = useRef<string | null>(null);
  const [tilePreviews, setTilePreviews] = useState<string[]>([]);
  const minimumSelectionHeight = sourceFolder === 'emotes' ? 8 : 16;
  const [sourceSelection, setSourceSelection] = useState<SpriteSourceSelection | null>(null);
  const [selectionStart, setSelectionStart] = useState<{ x: number; y: number } | null>(null);
  const [isPlacingPiece, setIsPlacingPiece] = useState(false);
  const [canvasFramePreviews, setCanvasFramePreviews] = useState<Record<string, string>>({});
  const [selectedCanvasFrameId, setSelectedCanvasFrameId] = useState<string | null>(null);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [selectedPieceIds, setSelectedPieceIds] = useState<string[]>([]);
  const [pieceClipboard, setPieceClipboard] = useState<{ spriteId: string; project: string | null; pieces: ISpriteFramePiece[] } | null>(null);
  const [selectionMarquee, setSelectionMarquee] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [isReplacingPiece, setIsReplacingPiece] = useState(false);
  const [draggedCanvasFrameId, setDraggedCanvasFrameId] = useState<string | null>(null);
  const [canvasDragOrder, setCanvasDragOrder] = useState<string[] | null>(null);
  const canvasDragSlots = useRef<{ sourceId: string; ids: string[]; centers: Array<{ x: number; y: number }>; container: HTMLElement; scrollLeft: number; scrollTop: number } | null>(null);
  const [hoveredFrameKey, setHoveredFrameKey] = useState<string | null>(null);
  const isDraggingFrame = draggedCanvasFrameId !== null;
  const [animationCanvasBackground, setAnimationCanvasBackground] = useState<string | null>(null);
  const [animationCanvasPreview, setAnimationCanvasPreview] = useState<Awaited<ReturnType<typeof composeAnimationCanvas>>>(null);
  const [sourceSelectionPreview, setSourceSelectionPreview] = useState<string | null>(null);
  const [canvasHoverPosition, setCanvasHoverPosition] = useState<{ x: number; y: number } | null>(null);
  const [expandedStateIds, setExpandedStateIds] = useState<string[]>([]);
  const stateTreeContainerRef = useRef<HTMLDivElement>(null);
  const [stateTreeHeight, setStateTreeHeight] = useState(0);
  const savedCenter = userSettingsRef?.current.spriteCenterLayout;
  const centerLayoutRef = useRef<SpriteCenterLayout | undefined>(savedCenter);
  const [tilesPanelExpanded, setTilesPanelExpanded] = useState(savedCenter?.sections.tiles ?? true);
  const [framesPanelExpanded, setFramesPanelExpanded] = useState(savedCenter?.sections.frames ?? true);
  const [spriteCenterResizing, setSpriteCenterResizing] = useState(false);
  const [spriteCenterHeight, setSpriteCenterHeight] = useState(0);
  const [tilesPanelSize, setTilesPanelSize] = useState<number | string>(savedCenter?.sizes[0] ?? 190);
  const [framesPanelSize, setFramesPanelSize] = useState<number | string>(savedCenter?.sizes[1] ?? 170);
  const tilesPanelHeightRef = useRef(savedCenter?.expandedSizes[0] ?? 190);
  const framesPanelHeightRef = useRef(savedCenter?.expandedSizes[1] ?? 170);
  const spriteCenterRef = useRef<HTMLDivElement>(null);
  const tilesPanelRef = useRef<HTMLDivElement>(null);
  const framesPanelRef = useRef<HTMLDivElement>(null);

  const savedSidebar = userSettingsRef?.current.spriteSidebarLayout;
  const [sidebarSections, setSidebarSections] = useState(savedSidebar?.sections ?? { sprites: true, states: true });
  const [sidebarSizes, setSidebarSizes] = useState<Array<number | string>>(savedSidebar?.sizes ?? ['48%', '52%']);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const spriteNavigationProjectId = encodeURIComponent((settingUtils?.projectId || settingUtils?.projectPathFile || 'unsaved-project').replace(/\\/g, '/').toLowerCase());
  type SpriteNavigation = {
    layout?: IUserSettings['spriteSidebarLayout'];
    expandedStates?: IUserSettings['spriteStateExpandedKeys'];
    centerLayout?: SpriteCenterLayout;
    selectedSpriteId?: string | null;
  };
  const persistSpriteNavigation = (patch: { layout?: { sizes: [number, number]; sections: typeof sidebarSections }; expandedStates?: Record<string, string[]>; centerLayout?: SpriteCenterLayout }) => {
    window.electronAPI?.saveLastPositionSplitters?.({ projectId: spriteNavigationProjectId, spriteNavigation: {
      layout: patch.layout ?? userSettingsRef?.current.spriteSidebarLayout,
      expandedStates: patch.expandedStates ?? userSettingsRef?.current.spriteStateExpandedKeys ?? {},
      centerLayout: patch.centerLayout ?? centerLayoutRef.current,
    } });
  };
  useEffect(() => {
    let cancelled = false;
    setSelectedId(null);
    explicitSelectionProject.current = null;
    pendingSpriteSelection.current = null;
    window.electronAPI?.loadLastPositionSplitters?.(spriteNavigationProjectId).then((saved: { spriteNavigation?: SpriteNavigation | null } | null) => {
      if (cancelled || !saved?.spriteNavigation) return;
      const { layout, expandedStates, centerLayout, selectedSpriteId } = saved.spriteNavigation;
      if (explicitSelectionProject.current !== spriteNavigationProjectId && typeof selectedSpriteId === 'string') {
        setSelectedId(selectedSpriteId);
        if (expandedStates?.[selectedSpriteId]) setExpandedStateIds(expandedStates[selectedSpriteId]);
      }
      if (layout) { setSidebarSizes(layout.sizes); setSidebarSections(layout.sections); }
      if (centerLayout?.sizes?.length === 2 && centerLayout.sizes.every((size: number) => Number.isFinite(size) && size >= NAVIGATION_HEADER_HEIGHT)
        && centerLayout.expandedSizes?.length === 2 && centerLayout.expandedSizes.every((size: number) => Number.isFinite(size) && size > NAVIGATION_HEADER_HEIGHT)
        && typeof centerLayout.sections?.tiles === 'boolean' && typeof centerLayout.sections?.frames === 'boolean') {
        centerLayoutRef.current = centerLayout;
        setTilesPanelSize(centerLayout.sizes[0]); setFramesPanelSize(centerLayout.sizes[1]);
        setTilesPanelExpanded(centerLayout.sections.tiles); setFramesPanelExpanded(centerLayout.sections.frames);
        tilesPanelHeightRef.current = centerLayout.expandedSizes[0]; framesPanelHeightRef.current = centerLayout.expandedSizes[1];
      }
      if (setUserSettings) setUserSettings(previous => ({ ...previous, ...(layout ? { spriteSidebarLayout: layout } : {}), ...(expandedStates ? { spriteStateExpandedKeys: expandedStates } : {}), ...(centerLayoutRef.current ? { spriteCenterLayout: centerLayoutRef.current } : {}) }));
    }).catch((error: unknown) => console.error('Failed to load sprite navigation:', error));
    return () => { cancelled = true; };
  }, [spriteNavigationProjectId]);
  const saveSpriteCenter = (sizes: [number, number], sections: SpriteCenterLayout['sections']) => {
    const centerLayout: SpriteCenterLayout = {
      sizes: sizes.map(Math.round) as [number, number], sections,
      expandedSizes: [Math.round(tilesPanelHeightRef.current), Math.round(framesPanelHeightRef.current)],
    };
    centerLayoutRef.current = centerLayout;
    setUserSettings?.(previous => ({ ...previous, spriteCenterLayout: centerLayout, _saved: false }));
    persistSpriteNavigation({ centerLayout });
  };
  const saveSidebar = (sizes: number[], sections: typeof sidebarSections) => {
    if (!setUserSettings) return;
    setUserSettings(previous => ({ ...previous, spriteSidebarLayout: { sizes: sizes.map(Math.round) as [number, number], sections }, _saved: false }));
    persistSpriteNavigation({ layout: { sizes: sizes.map(Math.round) as [number, number], sections } });
  };
  const resizeSidebar = (sizes: number[]) => {
    if (sizes.length !== 2) return;
    const next = sizes.map(size => Math.max(40, size));
    const sections = { sprites: next[0] > 40, states: next[1] > 40 };
    setSidebarSizes(next); setSidebarSections(sections); saveSidebar(next, sections);
  };
  const toggleSidebar = (section: 'sprites' | 'states') => {
    const sections = { ...sidebarSections, [section]: !sidebarSections[section] };
    if (!sections.sprites && !sections.states) sections[section === 'sprites' ? 'states' : 'sprites'] = true;
    const height = sidebarRef.current?.clientHeight ?? 400;
    const sizes = sections.sprites && sections.states ? [height / 2, height / 2] : sections.sprites ? [height - 40, 40] : [40, height - 40];
    setSidebarSizes(sizes); setSidebarSections(sections); saveSidebar(sizes, sections);
  };
  const [stateSearchOpen, setStateSearchOpen] = useState(false);
  const [stateSearch, setStateSearch] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [previewAnimationSpeed, setPreviewAnimationSpeed] = useState(6);
  const [selectedStateId, setSelectedStateId] = useState('player');
  useEffect(() => {
    const saved = selectedId ? userSettingsRef?.current.spriteStateExpandedKeys?.[selectedId] : undefined;
    setExpandedStateIds(saved ?? (selectedStateId ? [JSON.stringify([selectedStateId])] : []));
  }, [selectedId, selectedStateId, userSettingsRef]);
  const [selectedAnimationId, setSelectedAnimationId] = useState('');
  const [animationPreset, setAnimationPreset] = useState('four-directions-movement');
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [sourceZoom, setSourceZoom] = useState(200);
  const [previewZoom, setPreviewZoom] = useState(800);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [previewPanOffset, setPreviewPanOffset] = useState({ x: 0, y: 0 });
  const [tilesPanOffset, setTilesPanOffset] = useState({ x: 0, y: 0 });
  const previewViewportRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLDivElement | null>(null);
  const sourceSelectionRef = useRef<HTMLDivElement | null>(null);
  const sourcePointerId = useRef<number | null>(null);
  const pieceDrag = useRef<{ ids: string[]; startX: number; startY: number; positions: Map<string, { x: number; y: number }>; offsetX: number; offsetY: number } | null>(null);
  const marqueeStart = useRef<{ x: number; y: number } | null>(null);
  const marqueeDidMove = useRef(false);
  const tilesViewportRef = useRef<HTMLDivElement | null>(null);
  const viewportPan = useRef(new Map<HTMLElement, {
    pointerId: number;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
  }>());
  const [showGrid, setShowGrid] = useState(true);
  const [spriteSearch, setSpriteSearch] = useState('');
  const [spriteSearchOpen, setSpriteSearchOpen] = useState(false);
  const [spriteNameInput, setSpriteNameInput] = useState('');
  const [isSpriteNameEditing, setIsSpriteNameEditing] = useState(false);
  const [isStateNameEditing, setIsStateNameEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  useLayoutEffect(() => {
    const container = stateTreeContainerRef.current;
    if (!container) return;
    setStateTreeHeight(Math.max(0, container.clientHeight - 8));
    const observer = new ResizeObserver(entries => setStateTreeHeight(Math.max(0, Math.floor(entries[0].contentRect.height))));
    observer.observe(container);
    return () => observer.disconnect();
  }, [loading, selectedId]);
  const [isCollisionSettingsHovered, setIsCollisionSettingsHovered] = useState(false);
  const { token } = theme.useToken();

  useEffect(() => {
    if (!selectedPieceId) return;
    const clearSelectionOutsideCanvas = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('[data-preview-viewport="true"], [data-sprite-edit-controls="true"], [data-sprite-source="true"], .sprite-tile-palette-popup')) return;
      setSelectedPieceId(null); setSelectedPieceIds([]);
      setIsReplacingPiece(false);
    };
    document.addEventListener('pointerdown', clearSelectionOutsideCanvas, true);
    return () => document.removeEventListener('pointerdown', clearSelectionOutsideCanvas, true);
  }, [selectedPieceId]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (isPlaying) setIsPlaying(false);
      if (!isPlacingPiece && !selectionStart && !isReplacingPiece) return;
      event.preventDefault();
      setIsPlacingPiece(false);
      setSelectionStart(null);
      setIsReplacingPiece(false);
      setCanvasHoverPosition(null);
      const element = sourceSelectionRef.current;
      if (element && sourcePointerId.current !== null && element.hasPointerCapture(sourcePointerId.current)) {
        element.releasePointerCapture(sourcePointerId.current);
      }
      sourcePointerId.current = null;
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isPlaying, isPlacingPiece, selectionStart, isReplacingPiece]);

  const selectedSpriteResource = spriteResources.find(sprite => sprite.id === selectedId && !sprite._deleted) ?? null;
  const stripOrientation = selectedSpriteResource?.playerAnimationStripOrientation ?? 'horizontal';
  const defaultFrameSize = sourceFolder === 'emotes' ? 8 : 16;
  const frameWidth = selectedSpriteResource?.playerFrameWidth ?? (sourceFolder === 'sprites' ? settings?.playerFrameWidth : undefined) ?? defaultFrameSize;
  const frameHeight = selectedSpriteResource?.playerFrameHeight ?? (sourceFolder === 'sprites' ? settings?.playerFrameHeight : undefined) ?? defaultFrameSize;
  const canvasOriginX = selectedSpriteResource?.playerCanvasOriginX ?? settings?.playerCanvasOriginX ?? 0;
  const canvasOriginY = selectedSpriteResource?.playerCanvasOriginY ?? settings?.playerCanvasOriginY ?? Math.floor(frameHeight / 2);
  const collisionX = selectedSpriteResource?.playerCollisionX ?? settings?.playerCollisionX ?? 0;
  const collisionY = selectedSpriteResource?.playerCollisionY ?? settings?.playerCollisionY ?? 0;
  const collisionWidth = selectedSpriteResource?.playerCollisionWidth ?? settings?.playerCollisionWidth ?? frameWidth;
  const collisionHeight = selectedSpriteResource?.playerCollisionHeight ?? settings?.playerCollisionHeight ?? Math.max(1, Math.floor(frameHeight / 2));
  const defaultStates = useMemo<ISpriteAnimationState[]>(() => {
    const type = sourceFolder === 'sprites' ? 'four-directions-movement' : 'fixed-direction';
    const flip = sourceFolder !== 'ui';
    return [{ id: uuidv4(), name: 'Default', type, flipRightToCreateLeftFacingFrames: flip,
      animations: animationsForType(type, [], flip, frameWidth, frameHeight) }];
  }, [selectedId, frameWidth, frameHeight, sourceFolder]);
  const animationStates = useMemo<ISpriteAnimationState[]>(() => {
    const savedStates = selectedSpriteResource?.playerAnimationStates;
    const legacyAnimations = sourceFolder !== 'sprites' ? selectedSpriteResource?.playerAnimations : undefined;
    const states = savedStates?.length ? savedStates : legacyAnimations?.length
      ? [{ ...defaultStates[0], animations: legacyAnimations }]
      : defaultStates;
    const sourceWidth = selectedSpriteResource?.imageWidth ?? 0;
    const columns = Math.max(1, Math.floor(sourceWidth / frameWidth));
    return states.map(state => ({ ...state, animations: state.animations.map(animation => {
      const usesIndexedFrames = sourceFolder !== 'sprites' || state.type === 'cursor';
      if (usesIndexedFrames && !sourceWidth && animation.frames?.length) return animation;
      const indexedFrames = usesIndexedFrames ? (animation.frames ?? []).map(index => ({
        id: uuidv4(), width: frameWidth, height: frameHeight,
        pieces: [{
          id: uuidv4(), x: 0, y: 0, width: frameWidth, height: frameHeight,
          sourceX: (index % columns) * frameWidth, sourceY: Math.floor(index / columns) * frameHeight,
        }],
      })) : [];
      const canvasFrames = [...indexedFrames, ...(animation.canvasFrames ?? [])];
      return {
        ...normalizeCursorAnimation(state.type, animation),
        frames: [],
        canvasFrames: canvasFrames.length ? canvasFrames : [{
          id: uuidv4(), width: Math.max(8, frameWidth), height: Math.max(minimumSelectionHeight, frameHeight), pieces: [],
        }],
      };
    }) }));
  }, [selectedSpriteResource?.playerAnimationStates, selectedSpriteResource?.playerAnimations, selectedSpriteResource?.imageWidth, defaultStates, frameWidth, frameHeight, minimumSelectionHeight, sourceFolder]);
  useEffect(() => {
    if (!selectedSpriteResource || animationStates.some(state => state.animations.some(animation => animation.frames?.length))) return;
    const states = selectedSpriteResource.playerAnimationStates;
    if (states?.length && states.every(state => state.animations.every(animation =>
      normalizeCursorAnimation(state.type, animation) === animation && !animation.frames?.length && animation.canvasFrames?.length))
      && !selectedSpriteResource.playerAnimations?.some(animation => animation.frames?.length)) return;
    setSpriteResources(previous => previous.map(sprite => sprite.id === selectedId ? {
      ...sprite, playerAnimationStates: animationStates, playerAnimations: animationStates[0]?.animations ?? [], _saved: false,
    } : sprite));
  }, [selectedSpriteResource, selectedId, animationStates, setSpriteResources]);
  const selectedState = animationStates.find(state => state.id === selectedStateId) ?? animationStates[0];
  const flipRightToCreateLeftFacingFrames = sourceFolder !== 'ui' && (selectedState?.flipRightToCreateLeftFacingFrames ?? true);
  const animations = selectedState?.animations ?? [];
  const selectedAnimation = animations.find(animation => animation.id === selectedAnimationId) ?? animations[0];
  const canvasFrames = selectedAnimation?.canvasFrames ?? emptyCanvasFrames;
  const frameCount = canvasFrames.length;
  const editableAnimationFramesSignature = canvasFrames.map(frame => frame.id).join(',');
  const animationPreviewFrames = useMemo(() => canvasFrames.map(frame => ({ frameId: frame.id })),
    [selectedAnimation?.id, editableAnimationFramesSignature]);
  const selectedCanvasFrame = canvasFrames.find(frame => frame.id === selectedCanvasFrameId) ?? null;
  const selectedPiece = selectedCanvasFrame?.pieces.find(piece => piece.id === selectedPieceId) ?? null;
  const selectedPieces = selectedCanvasFrame?.pieces.filter(piece => selectedPieceIds.includes(piece.id)) ?? [];
  const selectedGroupBounds = selectedPieces.length > 1 ? {
    x: Math.min(...selectedPieces.map(piece => piece.x)),
    y: Math.min(...selectedPieces.map(piece => piece.y)),
    right: Math.max(...selectedPieces.map(piece => piece.x + piece.width)),
    bottom: Math.max(...selectedPieces.map(piece => piece.y + piece.height)),
  } : null;

  const changeSelectedPieceLayer = (action: 'back' | 'front' | 'down' | 'up') => {
    if (!selectedCanvasFrame || selectedPieces.length === 0) return;
    const pieces = [...selectedCanvasFrame.pieces];
    const selectedIds = new Set(selectedPieces.map(piece => piece.id));
    if (action === 'back' || action === 'front') {
      const selected = pieces.filter(piece => selectedIds.has(piece.id));
      const remaining = pieces.filter(piece => !selectedIds.has(piece.id));
      pieces.splice(0, pieces.length, ...(action === 'back' ? [...selected, ...remaining] : [...remaining, ...selected]));
    } else if (action === 'up') {
      for (let index = pieces.length - 2; index >= 0; index--) {
        if (selectedIds.has(pieces[index].id) && !selectedIds.has(pieces[index + 1].id)) [pieces[index], pieces[index + 1]] = [pieces[index + 1], pieces[index]];
      }
    } else {
      for (let index = 1; index < pieces.length; index++) {
        if (selectedIds.has(pieces[index].id) && !selectedIds.has(pieces[index - 1].id)) [pieces[index], pieces[index - 1]] = [pieces[index - 1], pieces[index]];
      }
    }
    updateCanvasFrames(canvasFrames.map(frame => frame.id === selectedCanvasFrame.id ? { ...frame, pieces } : frame));
  };

  useEffect(() => {
    if (!selectedPieceId) return;
    const deleteSelectedPiece = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' || event.defaultPrevented || isModalOpen()) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, [contenteditable="true"]'))) return;
      const frame = canvasFrames.find(item => item.id === selectedCanvasFrameId);
      if (!frame || !frame.pieces.some(piece => selectedPieceIds.includes(piece.id))) return;
      event.preventDefault();
      updateCanvasFrames(canvasFrames.map(item => item.id === frame.id
        ? { ...item, pieces: item.pieces.filter(piece => !selectedPieceIds.includes(piece.id)) }
        : item));
      setSelectedPieceId(null);
      setSelectedPieceIds([]);
      setIsReplacingPiece(false);
    };
    document.addEventListener('keydown', deleteSelectedPiece);
    return () => document.removeEventListener('keydown', deleteSelectedPiece);
  }, [selectedPieceId, selectedPieceIds, selectedCanvasFrameId, canvasFrames]);

  const selectedSprite = useMemo(
    () => sprites.find(sprite => sprite.id === selectedId) ?? null,
    [selectedId, sprites]
  );
  useEffect(() => {
    if (loading) return;
    // A watcher can supersede the first load after applying a new sheet.
    // Select only when the committed catalog actually contains its sprite.
    const pending = pendingSpriteSelection.current;
    if (pending && sprites.some(sprite => sprite.id === pending)) {
      selectSprite(pending);
    } else if (selectedId && !sprites.some(sprite => sprite.id === selectedId)) {
      setSelectedId(null);
    }
  }, [loading, selectedId, sprites]);
  useEffect(() => {
    setPreviewPanOffset({ x: 0, y: 0 });
    setTilesPanOffset({ x: 0, y: 0 });
  }, [selectedSprite?.id]);
  const filteredSprites = useMemo(
    () => sprites.filter(sprite => [sprite.layeredId ? imageAssetStem(sprite.name) + '.gbaimage' : sprite.name, sprite.resourceName].some(value =>
      value?.toLowerCase().includes(spriteSearch.trim().toLowerCase()))),
    [spriteSearch, sprites],
  );
  const displayedPreview = selectedCanvasFrame
    ? canvasFramePreviews[selectedCanvasFrame.id] ?? null
    : null;
  const displayedFrameWidth = selectedCanvasFrame?.width ?? frameWidth;
  const displayedFrameHeight = selectedCanvasFrame?.height ?? frameHeight;

  // Resource files can use any stable state id. Always open the first real
  // state after selecting a sprite instead of retaining the legacy `player`
  // id from the global settings, and select its first animation/frame.
  useEffect(() => {
    const firstState = animationStates[0];
    if (!firstState) return;
    const stateIsValid = animationStates.some(state => state.id === selectedStateId);
    const nextState = stateIsValid ? animationStates.find(state => state.id === selectedStateId)! : firstState;
    if (!stateIsValid) setSelectedStateId(nextState.id);
    const firstAnimation = nextState.animations?.[0];
    const animationIsValid = nextState.animations?.some(animation => animation.id === selectedAnimationId) ?? false;
    const activeAnimation = animationIsValid
      ? nextState.animations.find(animation => animation.id === selectedAnimationId)
      : firstAnimation;
    if (firstAnimation && !animationIsValid) {
      setSelectedAnimationId(firstAnimation.id);
      setSelectedCanvasFrameId(firstAnimation.canvasFrames?.[0]?.id ?? null);
    } else if (activeAnimation?.canvasFrames?.length
      && !activeAnimation.canvasFrames.some(frame => frame.id === selectedCanvasFrameId)) {
      setSelectedCanvasFrameId(activeAnimation.canvasFrames[0].id);
    } else if (activeAnimation && !activeAnimation.canvasFrames?.length && selectedCanvasFrameId !== null) {
      setSelectedCanvasFrameId(null);
    }
  }, [selectedId, selectedSpriteResource?.playerAnimationStates, animationStates, selectedStateId, selectedAnimationId, selectedCanvasFrameId]);

  useEffect(() => {
    if (!selectedSprite || selectedSpriteResource) return;
    const resource: ISpriteSettings = {
      _resourceType: 'sprite',
      ...(sourceFolder !== 'sprites' && { sourceFolder }),
      _saved: false,
      _deleted: false,
      id: selectedSprite.id,
      name: selectedSprite.name.replace(/\.[^/.]+$/, ''),
      filename: selectedSprite.name,
      imageWidth: imageSize.width,
      imageHeight: imageSize.height,
      playerFrameWidth: frameWidth,
      playerFrameHeight: frameHeight,
      playerFramesPerDirection: settings?.playerFramesPerDirection ?? 4,
      playerAnimSpeed: settings?.playerAnimSpeed ?? 6,
      playerIdleFrame: settings?.playerIdleFrame ?? 0,
      playerCanvasOriginX: settings?.playerCanvasOriginX ?? 0,
      playerCanvasOriginY: settings?.playerCanvasOriginY ?? 8,
      playerCollisionX: settings?.playerCollisionX ?? 0,
      playerCollisionY: settings?.playerCollisionY ?? 0,
      playerCollisionWidth: settings?.playerCollisionWidth ?? 16,
      playerCollisionHeight: settings?.playerCollisionHeight ?? 8,
      playerAnimations: defaultStates[0].animations,
      playerAnimationStates: defaultStates,
    };
    setSpriteResources(previous => previous.some(sprite => sprite.id === resource.id)
      ? previous
      : [...previous, resource]);
  }, [selectedSprite, selectedSpriteResource, setSpriteResources, sourceFolder, frameWidth, frameHeight]);

  const loadSprites = useCallback(async (showLoading = false) => {
      const request = ++assetRequest.current;
      if (showLoading) setLoading(true);
      try {
        const scope = settingUtils.projectPathFile ?? settingUtils.localImagePath ?? '';
        const results = await Promise.allSettled(SPRITE_LIBRARY_GROUPS.map(({ folder }) => fetchCachedProjectImages(folder, scope)));
        if (request !== assetRequest.current) return;

        const previewRevision = projectAssetRevision();
        setSprites(results.flatMap((result, index) => {
          if (result.status !== 'fulfilled' || result.value.status !== 'success' || !Array.isArray(result.value.fileImages)) return [];
          const response = result.value;
          const { folder } = SPRITE_LIBRARY_GROUPS[index];
          const layered = new Map((response.assets as ImageAssetIdentity[] | undefined)
            ?.filter(asset => asset.sourceKind === 'gbaimage').map(asset => [imageAssetFilename(asset), asset.id] as const));
          return response.fileImages
          .filter((filename: string) => /\.(png|jpg|jpeg|gif|bmp)$/i.test(filename))
          .flatMap((filename: string) => {
            const matches = currentSpriteResources.current.filter(resource => resource.filename === filename &&
              (resource.sourceFolder ?? 'sprites') === folder && !resource._deleted);
            const key = [settingUtils.projectPathFile, folder, filename].join(':');
            if (!matches.length && !discoveredSpriteIds.current.has(key))
              discoveredSpriteIds.current.set(key, createSpriteResource(filename).id);
            const ids = matches.length ? matches.map(sprite => sprite.id) : [discoveredSpriteIds.current.get(key)!];
            return ids.map(id => ({
              id, folder, name: filename, layeredId: layered.get(filename),
              resourceName: matches.length > 1 ? matches.find(s => s.id === id)?.name : undefined,
              path: projectImageUrl(response, filename, previewRevision, id),
            }));
          });
        }));
      } catch (error) {
        console.error('Error loading sprites:', error);
        if (request === assetRequest.current) setSprites([]);
      } finally {
        if (request === assetRequest.current) setLoading(false);
      }
  }, [settingUtils.projectPathFile, settingUtils.localImagePath]);

  useEffect(() => { void loadSprites(true); }, [loadSprites]);
  useEffect(() => {
    const reload = (event: Event) => {
      // Rename already updated this editor in place. Other consumers still
      // receive the notification and refresh their sprite references.
      if ((event as CustomEvent).detail?.origin === assetReloadOrigin.current) return;
      clearPaletteTransparentImageCache(); void loadSprites();
    };
    const rename_reload = (event: Event) => {
      const folder = (event as CustomEvent).detail?.asset?.folder;
      if (SPRITE_LIBRARY_GROUPS.some(group => group.folder === folder)) void loadSprites();
    };
    window.addEventListener('gba-studio:image-renamed', rename_reload);
    window.addEventListener('gba-studio:assets-reloaded', reload);
    return () => { window.removeEventListener('gba-studio:image-renamed', rename_reload); window.removeEventListener('gba-studio:assets-reloaded', reload); };
  }, [loadSprites]);

  const handleDroppedSprites = async (filePaths: string[]) => {
    const compatible = filePaths.filter(filePath => /\.(png|jpg|jpeg|gif|bmp)$/i.test(filePath));
    if (compatible.length === 0) {
      message.warning(t("sprites.interface.noCompatibleSpriteImagesWereDropped"));
      return;
    }
    const response = await window.electronAPI.importDroppedAssets(sourceFolder, compatible);
    if (response?.status === 'success' && response.files?.length > 0) {
      message.success(t("sprites.interface.spriteSImported", { value0: String(response.files.length) }));
      window.dispatchEvent(new CustomEvent('gba-studio:assets-reloaded'));
      await loadSprites();
    } else if (response?.status === 'success') message.error(t("sprites.interface.noSpriteFilesWereImportedCheckThat"));
    else if (response?.status === 'error') message.error(response.message);
  };

  useEffect(() => {
    setSpriteNameInput(selectedSprite?.name.replace(/\.[^/.]+$/, '') ?? '');
  }, [selectedSprite?.id, selectedSprite?.name]);

  useEffect(() => {
    if (!isPlaying || animationPreviewFrames.length === 0) return;
    const previewFps = localizedANIMATION_SPEED_OPTIONS[previewAnimationSpeed]?.fps ?? 0;
    if (previewFps <= 0) return;
    const timer = window.setInterval(() => {
      const currentIndex = animationPreviewFrames.findIndex(frame => frame.frameId === selectedCanvasFrameId);
      const nextFrame = animationPreviewFrames[(currentIndex + 1 + animationPreviewFrames.length) % animationPreviewFrames.length];
      setSelectedCanvasFrameId(nextFrame.frameId);
    }, Math.max(16, Math.round(1000 / previewFps)));
    return () => window.clearInterval(timer);
  }, [animationPreviewFrames, isPlaying, previewAnimationSpeed, selectedCanvasFrameId]);

  useEffect(() => {
    if (!isPlaying) return;
    setSelectedPieceId(null);
    setSelectedPieceIds([]);
    setIsReplacingPiece(false);
  }, [isPlaying]);

  useEffect(() => {
    if (!selectedSprite) {
      setSourceSelection(null);
      setImageSize({ width: 0, height: 0 });
      return;
    }

    let cancelled = false;
    const image = new window.Image();
    image.onload = () => {
      if (cancelled) return;
      setImageSize({ width: image.naturalWidth, height: image.naturalHeight });
      setSpriteResources(previous => previous.map(sprite => sprite.id === selectedSprite.id && (
        sprite.imageWidth !== image.naturalWidth || sprite.imageHeight !== image.naturalHeight
      ) ? {
        ...sprite,
        imageWidth: image.naturalWidth,
        imageHeight: image.naturalHeight,
        _saved: false,
      } : sprite));
      const columns = Math.max(1, Math.floor(image.naturalWidth / frameWidth));
      const rows = Math.max(1, Math.floor(image.naturalHeight / frameHeight));
      const tiles = Array.from({ length: columns * rows }, (_, tileIndex) => {
        const canvas = document.createElement('canvas');
        canvas.width = frameWidth;
        canvas.height = frameHeight;
        const context = canvas.getContext('2d');
        if (!context) return '';
        context.imageSmoothingEnabled = false;
        const tileX = tileIndex % columns;
        const tileY = Math.floor(tileIndex / columns);
        context.drawImage(image, tileX * frameWidth, tileY * frameHeight, frameWidth, frameHeight, 0, 0, frameWidth, frameHeight);
        return canvas.toDataURL('image/png');
      });
      setTilePreviews(tiles);

    };
    image.onerror = () => { if (!cancelled) setTilePreviews([]); };
    void loadPaletteTransparentImage(selectedSprite.path).then(source => {
      if (!cancelled) image.src = source?.toDataURL() ?? selectedSprite.path;
    });
    return () => { cancelled = true; };
  }, [frameHeight, frameWidth, selectedSprite]);

  useEffect(() => {
    let cancelled = false;
    setAnimationCanvasBackground(null);
    if (selectedSprite) void getPaletteIndexZeroColor(selectedSprite.path).then(color => {
      if (!cancelled) setAnimationCanvasBackground(color);
    });
    return () => { cancelled = true; };
  }, [selectedSprite]);

  const exportFrameSize = getAnimationCanvasFrameSize(frameWidth, frameHeight, animationStates.flatMap(state => state.animations));
  const animationCanvasSources = [
    ...(selectedAnimation?.canvasFrames ?? []).map(frame => canvasFramePreviews[frame.id] ?? ''),
  ];
  const animationCanvasSourceSignature = animationCanvasSources.join('|');
  useEffect(() => {
    let cancelled = false;
    if (!exportFrameSize || !selectedSprite) {
      setAnimationCanvasPreview(null);
      return;
    }
    void composeAnimationCanvas(animationCanvasSources, exportFrameSize.width, exportFrameSize.height, stripOrientation).then(strip => {
      if (!cancelled) setAnimationCanvasPreview(strip);
    });
    return () => { cancelled = true; };
  }, [selectedSprite?.id, exportFrameSize?.width, exportFrameSize?.height, animationCanvasSourceSignature, stripOrientation]);

  useEffect(() => {
    if (!selectedSprite || canvasFrames.length === 0) {
      setCanvasFramePreviews({});
      return;
    }

    let cancelled = false;
    const image = new window.Image();
    image.onload = async () => {
      const usedSlots = new Set(canvasFrames.flatMap(frame => frame.pieces.map(piece => piece.paletteSlot)));
      const recolored = new Map(await Promise.all(paletteSlots
        .filter(slot => usedSlots.has(Number(slot.id.slice(9))))
        .map(async slot => [Number(slot.id.slice(9)), await loadPaletteTransparentImage(selectedSprite.path, slot.colors)] as const)));
      if (cancelled) return;
      const previews = canvasFrames.reduce<Record<string, string>>((result, frame) => {
        const canvas = document.createElement('canvas');
        canvas.width = frame.width;
        canvas.height = frame.height;
        const context = canvas.getContext('2d');
        if (!context) return result;
        context.imageSmoothingEnabled = false;
        frame.pieces.forEach(piece => {
          context.save();
          if (piece.flipX || piece.flipY) {
            context.translate(piece.x + (piece.flipX ? piece.width : 0), piece.y + (piece.flipY ? piece.height : 0));
            context.scale(piece.flipX ? -1 : 1, piece.flipY ? -1 : 1);
          }
          context.drawImage(
            (piece.paletteSlot === undefined ? undefined : recolored.get(piece.paletteSlot)) ?? image,
            piece.sourceX,
            piece.sourceY,
            piece.width,
            piece.height,
            piece.flipX || piece.flipY ? 0 : piece.x,
            piece.flipX || piece.flipY ? 0 : piece.y,
            piece.width,
            piece.height,
          );
          context.restore();
        });
        result[frame.id] = canvas.toDataURL('image/png');
        return result;
      }, {});
      if (!cancelled) setCanvasFramePreviews(previews);
    };
    void loadPaletteTransparentImage(selectedSprite.path).then(source => {
      image.src = source?.toDataURL() ?? selectedSprite.path;
    });
    return () => { cancelled = true; };
  }, [canvasFrames, selectedSprite, paletteSlots]);

  useEffect(() => {
    if (!selectedSprite || !sourceSelection) {
      setSourceSelectionPreview(null);
      return;
    }
    let cancelled = false;
    const image = new window.Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = sourceSelection.width;
      canvas.height = sourceSelection.height;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.imageSmoothingEnabled = false;
      context.drawImage(
        image,
        sourceSelection.x,
        sourceSelection.y,
        sourceSelection.width,
        sourceSelection.height,
        0,
        0,
        sourceSelection.width,
        sourceSelection.height,
      );
      if (!cancelled) setSourceSelectionPreview(canvas.toDataURL('image/png'));
    };
    void loadPaletteTransparentImage(selectedSprite.path).then(source => {
      image.src = source?.toDataURL() ?? selectedSprite.path;
    });
    return () => { cancelled = true; };
  }, [selectedSprite, sourceSelection]);

  const updateSettings = (changes: Partial<ISpriteSettings>) => {
    if (!selectedId) return;
    setSpriteResources(previous => previous.map(sprite => sprite.id === selectedId
      ? { ...sprite, ...changes, _saved: false }
      : sprite));
  };

  const updateAnimations = (nextAnimations: ISpriteAnimation[]) => {
    const nextStates = animationStates.map(state => state.id === selectedState?.id
      ? { ...state, animations: nextAnimations }
      : state);
    updateSettings({ playerAnimationStates: nextStates, playerAnimations: nextAnimations });
  };

  // Selecting a state must also reset the preview selection. Without this,
  // the frame index from the previously selected state remains highlighted,
  // which can point at a different animation (or an empty slot).
  const selectState = (state: ISpriteAnimationState | undefined) => {
    if (!state) return;
    const firstAnimation = state.animations[0];
    setSelectedStateId(state.id);
    setSelectedPieceId(null);
    setSelectedPieceIds([]);
    setSelectedAnimationId(firstAnimation?.id ?? '');
    setSelectedCanvasFrameId(firstAnimation?.canvasFrames?.[0]?.id ?? null);
  };

  const addState = () => {
    const id = uuidv4();
    const type = sourceFolder === 'sprites' ? 'four-directions-movement' : 'fixed-direction';
    const stateFlipRightToCreateLeftFacingFrames = flipRightToCreateLeftFacingFrames;
    const stateAnimations = animationsForType(type, [], stateFlipRightToCreateLeftFacingFrames, frameWidth, frameHeight);
    const nextState: ISpriteAnimationState = {
      id,
      name: 'Default',
      type,
      flipRightToCreateLeftFacingFrames: stateFlipRightToCreateLeftFacingFrames,
      animations: stateAnimations,
    };
    updateSettings({ playerAnimationStates: [...animationStates, nextState] });
    setSelectedStateId(id);
    setSelectedAnimationId(stateAnimations[0].id);
  };

  const changeAnimationType = (type: string) => {
    if (!selectedState || type === selectedState.type || isModalOpen()) return;
    const nextAnimations = animationsForType(type, selectedState.animations, flipRightToCreateLeftFacingFrames, frameWidth, frameHeight);
    const applyChange = () => {
      updateSettings({
        playerAnimationStates: animationStates.map(state => state.id === selectedState.id
          ? { ...state, type, animations: nextAnimations }
          : state),
        playerAnimations: nextAnimations,
      });
      setAnimationPreset(type);
      const nextAnimation = nextAnimations.find(animation => animation.id === selectedAnimation?.id) ?? nextAnimations[0];
      setSelectedAnimationId(nextAnimation?.id ?? '');
      setSelectedCanvasFrameId(nextAnimation?.canvasFrames?.some(frame => frame.id === selectedCanvasFrameId)
        ? selectedCanvasFrameId : nextAnimation?.canvasFrames?.[0]?.id ?? null);
    };
    const removed = selectedState.animations.filter(animation =>
      !nextAnimations.some(next => next.id === animation.id)
      && (animation.frames?.length || (animation.canvasFrames?.length ?? 0) > 1
        || animation.canvasFrames?.some(frame => frame.pieces.length)));
    if (removed.length) {
      modal.confirm({
        title: t('sprites.interface.animationType'),
        content: t('sprites.animationTypeRemoveClips', { names: removed.map(animationDisplayName).join(', ') }),
        cancelText: t('common.cancel'),
        onOk: applyChange,
      });
    } else {
      applyChange();
    }
  };

  const changeFlipRightToCreateLeftFacingFrames = (checked: boolean) => {
    if (!selectedState) return;
    const nextAnimations = animationsForType(selectedState.type, selectedState.animations, checked, frameWidth, frameHeight);
    const nextStates = animationStates.map(state => state.id === selectedState.id
      ? { ...state, flipRightToCreateLeftFacingFrames: checked, animations: nextAnimations }
      : state);
    updateSettings({
      playerAnimationStates: nextStates,
      playerAnimations: nextAnimations,
    });
  };

  const deleteState = (stateId: string) => {
    const nextStates = animationStates.filter(state => state.id !== stateId);
    updateSettings({ playerAnimationStates: nextStates });
    if (selectedStateId === stateId) {
      const nextState = nextStates[0];
      setSelectedStateId(nextState?.id ?? '');
      setSelectedAnimationId(nextState?.animations[0]?.id ?? '');
      setSelectedCanvasFrameId(null);
    }
  };

  const updateCanvasFrames = (nextCanvasFrames: ISpriteCanvasFrame[]) => {
    if (!selectedAnimation) return;
    updateAnimations(animations.map(animation => animation.id === selectedAnimation.id
      ? { ...animation, canvasFrames: nextCanvasFrames }
      : animation));
  };

  const updateCanvasDimension = (dimension: 'width' | 'height', value: number) => {
    const normalizedValue = Math.max(dimension === 'height' ? minimumSelectionHeight : 8, Math.ceil(value / 8) * 8);
    updateSettings(dimension === 'width'
      ? { playerFrameWidth: normalizedValue }
      : { playerFrameHeight: normalizedValue });
    if (canvasFrames.length > 0) {
      updateCanvasFrames(canvasFrames.map(frame => ({ ...frame, [dimension]: normalizedValue })));
    }
  };

  const addBlankFrame = () => {
    if (!selectedAnimation) return;
    const id = uuidv4();
    const sizeReference = selectedCanvasFrame ?? canvasFrames[canvasFrames.length - 1];
    const frame: ISpriteCanvasFrame = {
      id,
      width: Math.max(8, sizeReference?.width ?? frameWidth),
      height: Math.max(minimumSelectionHeight, sizeReference?.height ?? frameHeight),
      pieces: [],
    };
    updateCanvasFrames([...canvasFrames, frame]);
    setSelectedCanvasFrameId(id);
    setIsPlaying(false);
  };

  useEffect(() => {
    const addFrameOnPlus = (event: KeyboardEvent) => {
      if (!(event.key === '+' || event.code === 'NumpadAdd')) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, [role="textbox"]'))) return;
      if (!selectedSpriteResource || !selectedState || !selectedAnimation) return;
      event.preventDefault();
      event.stopPropagation();
      addBlankFrame();
    };
    document.addEventListener('keydown', addFrameOnPlus);
    return () => document.removeEventListener('keydown', addFrameOnPlus);
  }, [selectedSpriteResource, selectedState, selectedAnimation, addBlankFrame]);

  const removeCanvasFrame = (frameId: string) => {
    if (frameCount <= 1) return;
    const nextFrames = canvasFrames.filter(frame => frame.id !== frameId);
    updateCanvasFrames(nextFrames);
    if (selectedCanvasFrameId === frameId) setSelectedCanvasFrameId(nextFrames[0]?.id ?? null);
  };

  const cloneCanvasFrame = (frame: ISpriteCanvasFrame) => {
    const id = uuidv4();
    const clone: ISpriteCanvasFrame = {
      ...frame,
      id,
      pieces: frame.pieces.map(piece => ({ ...piece, id: uuidv4() })),
    };
    const index = canvasFrames.findIndex(item => item.id === frame.id);
    const nextFrames = [...canvasFrames];
    nextFrames.splice(index + 1, 0, clone);
    updateCanvasFrames(nextFrames);
    setSelectedCanvasFrameId(id);
    setIsPlaying(false);
  };

  const canvasOrderAtPointer = (event: React.DragEvent<HTMLDivElement>) => {
    const drag = canvasDragSlots.current;
    if (!drag) return null;
    const x = event.clientX + drag.container.scrollLeft - drag.scrollLeft;
    const y = event.clientY + drag.container.scrollTop - drag.scrollTop;
    let target = 0, distance = Infinity;
    drag.centers.forEach((center, index) => {
      const next = (center.x - x) ** 2 + (center.y - y) ** 2;
      if (next < distance) { target = index; distance = next; }
    });
    const order = drag.ids.filter(id => id !== drag.sourceId);
    order.splice(target, 0, drag.sourceId);
    return order;
  };
  const previewCanvasFrameOrder = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const order = canvasOrderAtPointer(event);
    if (order) setCanvasDragOrder(previous => previous?.every((id, index) => id === order[index]) ? previous : order);
  };
  const endCanvasFrameDrag = () => {
    canvasDragSlots.current = null;
    setDraggedCanvasFrameId(null);
    setCanvasDragOrder(null);
  };
  const commitCanvasFrameOrder = (event: React.DragEvent<HTMLDivElement>) => {
    const order = canvasOrderAtPointer(event);
    if (order) updateCanvasFrames(order.map(id => canvasFrames.find(frame => frame.id === id)!));
    endCanvasFrameDrag();
  };

  const setFrameDragImage = (event: React.DragEvent<HTMLDivElement>) => {
    // Use a detached copy of the complete card so the browser doesn't use
    // only the inner image/button as the drag preview.
    const dragImage = event.currentTarget.cloneNode(true) as HTMLDivElement;
    dragImage.style.position = 'fixed';
    dragImage.style.left = '-1000px';
    dragImage.style.top = '-1000px';
    dragImage.style.opacity = '1';
    dragImage.style.pointerEvents = 'none';
    dragImage.querySelectorAll<HTMLElement>('[aria-label]').forEach(element => {
      const label = element.getAttribute('aria-label') || '';
      if (label.startsWith('Clone ') || label.startsWith('Remove ') || label.startsWith('Frame ')) {
        element.style.display = 'none';
      }
    });
    document.body.appendChild(dragImage);
    event.dataTransfer.setDragImage(dragImage, 36, 36);
    window.setTimeout(() => dragImage.remove(), 0);
  };

  const placeSelection = (anchorX = 0, anchorY = 0) => {
    if (!selectedCanvasFrame || !sourceSelection) return;
    const pieces: ISpriteFramePiece[] = [];
    for (let dy = 0; dy < sourceSelection.height; dy += 16) for (let dx = 0; dx < sourceSelection.width; dx += 8) {
      const width = Math.min(8, sourceSelection.width - dx);
      const height = Math.min(16, sourceSelection.height - dy);
      const x = anchorX + dx;
      const y = anchorY + dy;
      if (x + width <= 0 || y + height <= 0 || x >= selectedCanvasFrame.width || y >= selectedCanvasFrame.height) continue;
      pieces.push({ id: uuidv4(),
        sourceX: sourceSelection.x + dx, sourceY: sourceSelection.y + dy, width, height,
        x, y });
    }
    updateCanvasFrames(canvasFrames.map(frame => frame.id === selectedCanvasFrame.id
      ? { ...frame, pieces: [...frame.pieces, ...pieces] }
      : frame));
    setSelectedPieceId(pieces[0]?.id ?? null);
    setSelectedPieceIds(pieces.map(piece => piece.id));
    setIsPlacingPiece(false);
    setCanvasHoverPosition(null);
  };

  const updateSelectedPiece = (changes: Partial<ISpriteFramePiece>) => {
    if (!selectedCanvasFrame || !selectedPiece) return;
    const selectedIds = new Set(selectedPieceIds.length ? selectedPieceIds : [selectedPiece.id]);
    updateCanvasFrames(canvasFrames.map(frame => frame.id === selectedCanvasFrame.id
      ? { ...frame, pieces: frame.pieces.map(piece => {
          if (!selectedIds.has(piece.id)) return piece;
          const updated = { ...piece, ...changes };
          if (changes.x !== undefined) updated.x = Math.max(0, Math.min(frame.width - piece.width, snapCanvasCoordinate(changes.x)));
          if (changes.y !== undefined) updated.y = Math.max(0, Math.min(frame.height - piece.height, snapCanvasCoordinate(changes.y)));
          if (updated.paletteSlot === undefined) delete updated.paletteSlot;
          return updated;
        }) }
      : frame));
  };

  const canPastePieces = Boolean(!isPlaying && selectedCanvasFrame && pieceClipboard?.pieces.length
    && pieceClipboard.spriteId === selectedId && pieceClipboard.project === settingUtils.projectPathFile);
  const editPreviewClipboard = (command: string) => {
    if (isPlaying || isModalOpen() || !selectedCanvasFrame || !selectedId) return;
    if (command === 'copy' || command === 'cut') {
      if (!selectedPieces.length) return;
      setPieceClipboard({ spriteId: selectedId, project: settingUtils.projectPathFile, pieces: selectedPieces.map(piece => ({ ...piece })) });
      if (command === 'cut') {
        const ids = new Set(selectedPieces.map(piece => piece.id));
        updateCanvasFrames(canvasFrames.map(frame => frame.id === selectedCanvasFrame.id
          ? { ...frame, pieces: frame.pieces.filter(piece => !ids.has(piece.id)) } : frame));
        setSelectedPieceId(null); setSelectedPieceIds([]);
        setIsPlacingPiece(false); setIsReplacingPiece(false); setCanvasHoverPosition(null);
      }
    } else if (command === 'paste' && canPastePieces && pieceClipboard) {
      const pieces = pieceClipboard.pieces.map(piece => ({ ...piece, id: uuidv4() }));
      updateCanvasFrames(canvasFrames.map(frame => frame.id === selectedCanvasFrame.id
        ? { ...frame, pieces: [...frame.pieces, ...pieces] } : frame));
      setSelectedPieceId(pieces[0].id); setSelectedPieceIds(pieces.map(piece => piece.id));
      setIsPlacingPiece(false); setIsReplacingPiece(false); setCanvasHoverPosition(null);
    }
  };
  useEffect(() => {
    const editingText = () => document.activeElement instanceof HTMLElement
      && Boolean(document.activeElement.closest('input, textarea, [contenteditable="true"], [role="combobox"]'));
    const onCommand = (event: Event) => {
      if (!editingText()) editPreviewClipboard((event as CustomEvent<{ command: string }>).detail.command);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || editingText() || isModalOpen()) return;
      const command = ({ c: 'copy', x: 'cut', v: 'paste' } as Record<string, string>)[event.key.toLowerCase()];
      if (!command) return;
      event.preventDefault(); event.stopImmediatePropagation();
      editPreviewClipboard(command);
    };
    window.addEventListener('gba-studio:sprite-edit-command', onCommand);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('gba-studio:sprite-edit-command', onCommand);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  });

  const flipSelectedPieces = (axis: 'horizontal' | 'vertical') => {
    if (!selectedCanvasFrame || selectedPieces.length === 0) return;
    const minX = Math.min(...selectedPieces.map(piece => piece.x));
    const minY = Math.min(...selectedPieces.map(piece => piece.y));
    const maxX = Math.max(...selectedPieces.map(piece => piece.x + piece.width));
    const maxY = Math.max(...selectedPieces.map(piece => piece.y + piece.height));
    const ids = new Set(selectedPieces.map(piece => piece.id));
    updateCanvasFrames(canvasFrames.map(frame => frame.id === selectedCanvasFrame.id ? {
      ...frame,
      pieces: frame.pieces.map(piece => !ids.has(piece.id) ? piece : axis === 'horizontal'
        ? { ...piece, x: minX + maxX - piece.x - piece.width, flipX: !piece.flipX }
        : { ...piece, y: minY + maxY - piece.y - piece.height, flipY: !piece.flipY }),
    } : frame));
  };

  const replaceSelectedPieceSource = (selection: SpriteSourceSelection) => {
    if (!selectedCanvasFrame || !selectedPiece) return;
    updateCanvasFrames(canvasFrames.map(frame => frame.id === selectedCanvasFrame.id
      ? { ...frame, pieces: frame.pieces.map(piece => piece.id === selectedPiece.id
        ? { ...piece, sourceX: selection.x, sourceY: selection.y, width: selection.width, height: selection.height,
          x: Math.min(piece.x, Math.max(0, frame.width - selection.width)),
          y: Math.min(piece.y, Math.max(0, frame.height - selection.height)) }
        : piece) }
      : frame));
    setIsReplacingPiece(false);
  };

  const beginPieceDrag = (event: React.MouseEvent<HTMLDivElement>, piece: ISpriteFramePiece) => {
    if (isPlaying || isPlacingPiece || !selectedCanvasFrame || !previewCanvasRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey) return;
    const bounds = previewCanvasRef.current.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * 100 / previewZoom;
    const y = (event.clientY - bounds.top) * 100 / previewZoom;
    const ids = selectedPieceIds.includes(piece.id) ? selectedPieceIds : [piece.id];
    const moving = selectedCanvasFrame.pieces.filter(item => ids.includes(item.id));
    pieceDrag.current = { ids, startX: x, startY: y, positions: new Map(moving.map(item => [item.id, { x: item.x, y: item.y }])), offsetX: x - piece.x, offsetY: y - piece.y };
    setSelectedPieceId(piece.id);
    setSelectedPieceIds(ids);
    const finishPieceDrag = (upEvent: MouseEvent) => {
      const drag = pieceDrag.current;
      const canvas = previewCanvasRef.current;
      pieceDrag.current = null;
      if (!drag || !canvas || !selectedCanvasFrame) return;
      const bounds = canvas.getBoundingClientRect();
      const rawDx = ((upEvent.clientX - bounds.left) * 100 / previewZoom) - drag.startX;
      const rawDy = ((upEvent.clientY - bounds.top) * 100 / previewZoom) - drag.startY;
      const movedPieces = selectedCanvasFrame.pieces.filter(item => drag.positions.has(item.id));
      const initialPositions = movedPieces.map(item => ({ ...item, ...drag.positions.get(item.id)! }));
      let dx = Math.round(rawDx), dy = Math.round(rawDy);
      if (snapToGrid && initialPositions.length) {
        const minX = Math.min(...initialPositions.map(item => item.x));
        const minY = Math.min(...initialPositions.map(item => item.y));
        dx = Math.round((minX + rawDx) / 8) * 8 - minX;
        dy = Math.round((minY + rawDy) / 8) * 8 - minY;
      }
      const moved = selectedCanvasFrame.pieces.map(item => {
        const origin = drag.positions.get(item.id);
        return origin ? { ...item, x: origin.x + dx, y: origin.y + dy } : item;
      });
      const keptIds = new Set(drag.ids.filter(id => {
        const piece = moved.find(item => item.id === id);
        return piece && piece.x + piece.width > 0 && piece.y + piece.height > 0 && piece.x < selectedCanvasFrame.width && piece.y < selectedCanvasFrame.height;
      }));
      const remainingIds = drag.ids.filter(id => keptIds.has(id));
      updateCanvasFrames(canvasFrames.map(frame => frame.id === selectedCanvasFrame.id
        ? { ...frame, pieces: moved.filter(piece => !drag.ids.includes(piece.id) || keptIds.has(piece.id)) }
        : frame));
      setSelectedPieceIds(remainingIds);
      if (!remainingIds.includes(selectedPieceId ?? '')) setSelectedPieceId(remainingIds[0] ?? null);
    };
    window.addEventListener('mouseup', finishPieceDrag, { once: true, capture: true });
  };

  const placeSelectionAtCanvasPosition = (event: React.MouseEvent<HTMLElement>) => {
    if (isPlaying || !isPlacingPiece || !selectedCanvasFrame || !sourceSelection || !previewCanvasRef.current) return;
    const bounds = previewCanvasRef.current.getBoundingClientRect();
    const x = snapCanvasCoordinate((event.clientX - bounds.left) * 100 / previewZoom);
    const y = snapCanvasCoordinate((event.clientY - bounds.top) * 100 / previewZoom);
    placeSelection(x, y);
  };

  const updateCanvasHoverPosition = (event: React.MouseEvent<HTMLElement>) => {
    if (pieceDrag.current && selectedCanvasFrame && previewCanvasRef.current) {
      const bounds = previewCanvasRef.current.getBoundingClientRect();
      const rawDx = ((event.clientX - bounds.left) * 100 / previewZoom) - pieceDrag.current.startX;
      const rawDy = ((event.clientY - bounds.top) * 100 / previewZoom) - pieceDrag.current.startY;
      const drag = pieceDrag.current;
      const moving = selectedCanvasFrame.pieces.filter(item => drag.positions.has(item.id));
      const initialPositions = moving.map(item => ({ ...item, ...drag.positions.get(item.id)! }));
      let dx = Math.round(rawDx);
      let dy = Math.round(rawDy);
      if (moving.length) {
        if (snapToGrid) {
          const minX = Math.min(...initialPositions.map(item => item.x));
          const minY = Math.min(...initialPositions.map(item => item.y));
          dx = Math.round((minX + rawDx) / 8) * 8 - minX;
          dy = Math.round((minY + rawDy) / 8) * 8 - minY;
        }
      }
      updateCanvasFrames(canvasFrames.map(frame => frame.id === selectedCanvasFrame.id ? { ...frame, pieces: frame.pieces.map(item => {
        const origin = drag.positions.get(item.id); if (!origin) return item;
        return { ...item, x: origin.x + dx, y: origin.y + dy };
      }) } : frame));
      return;
    }
    if (!isPlacingPiece || !selectedCanvasFrame || !sourceSelection) {
    setCanvasHoverPosition(null);
      return;
    }
    const bounds = previewCanvasRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const rawX = snapCanvasCoordinate((event.clientX - bounds.left) * 100 / previewZoom);
    const rawY = snapCanvasCoordinate((event.clientY - bounds.top) * 100 / previewZoom);
    setCanvasHoverPosition({
      x: rawX,
      y: rawY,
    });
  };

  const beginPieceMarquee = (event: React.MouseEvent<HTMLDivElement>) => {
    if (isPlaying || !selectedCanvasFrame || !previewCanvasRef.current || isPlacingPiece || (event.target as HTMLElement).closest('[data-canvas-piece="true"]')) return;
    const bounds = previewCanvasRef.current.getBoundingClientRect();
    const point = { x: (event.clientX - bounds.left) * 100 / previewZoom, y: (event.clientY - bounds.top) * 100 / previewZoom };
    marqueeStart.current = point;
    marqueeDidMove.current = false;
    setSelectionMarquee({ x: point.x, y: point.y, width: 0, height: 0 });
    setSelectedPieceId(null); setSelectedPieceIds([]);
  };

  const finishPieceMarquee = () => { marqueeStart.current = null; setSelectionMarquee(null); };

  const updatePieceMarquee = (event: React.MouseEvent<HTMLElement>) => {
    if (!marqueeStart.current || !selectedCanvasFrame || !previewCanvasRef.current) return;
    const bounds = previewCanvasRef.current.getBoundingClientRect();
    const point = { x: (event.clientX - bounds.left) * 100 / previewZoom, y: (event.clientY - bounds.top) * 100 / previewZoom };
    const x = Math.min(marqueeStart.current.x, point.x), y = Math.min(marqueeStart.current.y, point.y);
    const width = Math.abs(point.x - marqueeStart.current.x), height = Math.abs(point.y - marqueeStart.current.y);
    if (width > 0 || height > 0) marqueeDidMove.current = true;
    setSelectionMarquee({ x, y, width, height });
    const edgeTolerance = 1;
    const ids = selectedCanvasFrame.pieces.filter(piece =>
      piece.x < x + width + edgeTolerance && piece.x + piece.width > x - edgeTolerance &&
      piece.y < y + height + edgeTolerance && piece.y + piece.height > y - edgeTolerance
    ).map(piece => piece.id);
    setSelectedPieceIds(ids); setSelectedPieceId(ids[0] ?? null);
  };

  const decreaseTilesZoom = () => {
    setSourceZoom(value => getNextZoomStep(value, -1));
  };

  const increaseTilesZoom = () => {
    setSourceZoom(value => getNextZoomStep(value, 1));
  };

  const changePreviewZoom = (change: number) => {
    setPreviewZoom(value => getNextZoomStep(value, change));
  };

  const snapCanvasCoordinate = (value: number) => snapToGrid ? Math.floor(value / 8) * 8 : Math.round(value);

  const beginViewportPan = (event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 1) return;
    event.preventDefault();
    event.stopPropagation();
    const viewport = event.currentTarget;
    const offset = viewport === previewViewportRef.current ? previewPanOffset : tilesPanOffset;
    viewport.setPointerCapture(event.pointerId);
    viewportPan.current.set(viewport, {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      offsetX: offset.x,
      offsetY: offset.y,
    });
    viewport.style.cursor = 'grabbing';
  };

  const moveViewportPan = (event: React.PointerEvent<HTMLElement>) => {
    const viewport = event.currentTarget;
    const pan = viewportPan.current.get(viewport);
    if (!pan || pan.pointerId !== event.pointerId) return;
    event.preventDefault();
    const offset = {
      x: pan.offsetX + event.clientX - pan.x,
      y: pan.offsetY + event.clientY - pan.y,
    };
    if (viewport === previewViewportRef.current) setPreviewPanOffset(offset);
    else setTilesPanOffset(offset);
  };

  const endViewportPan = (event: React.PointerEvent<HTMLElement>) => {
    const viewport = event.currentTarget;
    const pan = viewportPan.current.get(viewport);
    if (!pan || pan.pointerId !== event.pointerId) return;
    viewportPan.current.delete(viewport);
    if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
    viewport.style.cursor = '';
  };

  const sourcePointFromEvent = (event: React.PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(Math.max(0, imageSize.width - 8), Math.floor(((event.clientX - bounds.left) / bounds.width * imageSize.width) / 8) * 8),
      y: Math.min(Math.max(0, Math.floor((imageSize.height - minimumSelectionHeight) / minimumSelectionHeight) * minimumSelectionHeight), Math.floor(((event.clientY - bounds.top) / bounds.height * imageSize.height) / minimumSelectionHeight) * minimumSelectionHeight),
    };
  };

  const beginSourceSelection = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !selectedSprite || imageSize.width === 0 || imageSize.height === 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    sourcePointerId.current = event.pointerId;
    setIsPlacingPiece(false);
    const point = sourcePointFromEvent(event);
    const height = Math.min(minimumSelectionHeight, imageSize.height - point.y);
    setSelectionStart(point);
    setSourceSelection({ x: point.x, y: point.y, width: Math.min(8, imageSize.width - point.x), height });
  };

  const resizeSourceSelection = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!selectionStart) return;
    const point = sourcePointFromEvent(event);
    const x = Math.min(selectionStart.x, point.x);
    const y = Math.min(selectionStart.y, point.y);
    const width = Math.min(imageSize.width - x, Math.max(8, Math.abs(point.x - selectionStart.x) + 8));
    const height = Math.min(imageSize.height - y, Math.max(minimumSelectionHeight, Math.ceil((Math.abs(point.y - selectionStart.y) + minimumSelectionHeight) / minimumSelectionHeight) * minimumSelectionHeight));
    setSourceSelection({ x, y, width, height });
  };

  const selectSprite = (id: string | null) => {
    pendingSpriteSelection.current = null;
    explicitSelectionProject.current = spriteNavigationProjectId;
    setSelectedId(id);
    window.electronAPI?.saveLastPositionSplitters?.({
      projectId: spriteNavigationProjectId, spriteNavigation: { selectedSpriteId: id },
    }).catch((error: unknown) => console.error('Failed to save sprite selection:', error));
  };

  const imageOrigin = (target = selectedSpriteResource): ImageOrigin => ({
    view: 'sprite', spriteId: target?.id, sourceFolder: target?.sourceFolder ?? 'sprites',
    previewPalette: target && selectedPiece?.paletteSlot !== undefined ? '__slot__:' + selectedPiece.paletteSlot : undefined,
    frame: target && selectedPiece ? {
      x: selectedPiece.sourceX, y: selectedPiece.sourceY, width: selectedPiece.width, height: selectedPiece.height,
    } : { x: 0, y: 0, width: target ? frameWidth : 16, height: target ? frameHeight : 16 },
    validate(image) {
      if (!target) return;
      const sprite = currentSpriteResources.current.find(s => s.id === target.id && !s._deleted);
      if (!sprite || sprite.filename !== target.filename) throw new Error('pixelImage.staleTarget');
      const { width, height } = image.document;
      const animations = [...(sprite.playerAnimations ?? []), ...(sprite.playerAnimationStates ?? []).flatMap(s => s.animations)];
      if (animations.some(clip => clip.canvasFrames?.some(frame => frame.pieces.some(piece =>
        piece.sourceX + piece.width > width || piece.sourceY + piece.height > height)) ||
        clip.frames?.some(index => index >= Math.floor(width / frameWidth) * Math.floor(height / frameHeight))))
        throw new Error('pixelImage.resizeConflict');
    },
    attach(image) {
      const { width, height, grid } = image.document;
      const folder = image.folder as SpriteAsset['folder'];
      const cellWidth = grid?.width ?? frameWidth, cellHeight = grid?.height ?? frameHeight;
      const base = target ?? createSpriteResource(image.filename);
      const animations = target ? [] : animationsForType('four-directions-movement', [], true, cellWidth, cellHeight);
      const next: ISpriteSettings = {
        ...base, filename: image.filename, imageWidth: width, imageHeight: height, _saved: false,
        ...(folder !== 'sprites' ? { sourceFolder: folder } : {}),
        ...(!target && {
          playerFrameWidth: cellWidth, playerFrameHeight: cellHeight,
          playerAnimations: animations, playerAnimationStates: [{ id: uuidv4(), name: 'Default',
            type: 'four-directions-movement', flipRightToCreateLeftFacingFrames: true, animations }],
        }),
      };
      currentSpriteResources.current = target
        ? currentSpriteResources.current.map(s => s.id === target.id ? { ...s, filename: next.filename,
          imageWidth: width, imageHeight: height, _saved: false } : s)
        : [...currentSpriteResources.current, next];
      setSpriteResources(currentSpriteResources.current);
      if (!target) pendingSpriteSelection.current = next.id;
      void loadSprites();
    },
  });

  const requestDeleteSprite = (sprite: SpriteAsset) => {
    if (isModalOpen()) return;
    modal.confirm({
      title: t('sprites.deleteTitle', { name: sprite.name }),
      content: t('sprites.deleteConfirm'),
      okText: t('common.delete'), cancelText: t('common.cancel'), okButtonProps: { danger: true },
      onOk: async () => {
        try {
          const { folder } = sprite;
          const response = folder === 'sprites'
            ? await window.electronAPI.deleteProjectSpriteAsset(sprite.name)
            : await window.electronAPI.deleteProjectImageAsset(folder, sprite.name);
          if (response?.status !== 'success') { message.error(t('sprites.deleteError')); return; }
          discoveredSpriteIds.current.delete(`${settingUtils.projectPathFile}:${folder}:${sprite.name}`);
          setSprites(previous => previous.filter(item => item.id !== sprite.id));
          const deletedIds = new Set<string>(response.deletedResourceIds ?? []);
          setSpriteResources(previous => previous.map(resource => deletedIds.has(resource.id) || resource.id === sprite.id
            || (resource.sourceFolder ?? 'sprites') === folder && resource.filename === sprite.name
            ? { ...resource, _deleted: true, _saved: false } : resource));
          selectSprite(null);
          setSelectedStateId('');
          setSelectedAnimationId('');
          setSelectedCanvasFrameId(null);
          setSelectedPieceId(null);
          setSelectedPieceIds([]);
          clearPaletteTransparentImageCache();
          window.dispatchEvent(new CustomEvent('gba-studio:assets-reloaded'));
        } catch (error) {
          console.error('Unable to delete sprite:', error);
          message.error(t('sprites.deleteError'));
        }
      },
    });
  };

  const renameSelectedSprite = async () => {
    if (!selectedSprite) return;
    const nextBaseName = selectedSprite.layeredId
      ? spriteNameInput.trim().replace(/\.gbaimage$/i, '').trim() : spriteNameInput.trim();
    const extension = selectedSprite.name.match(/\.[^/.]+$/)?.[0] ?? '';
    const currentBaseName = selectedSprite.name.slice(0, selectedSprite.name.length - extension.length);
    if (!nextBaseName || nextBaseName === currentBaseName) {
      setSpriteNameInput(currentBaseName);
      return;
    }

    const nextFilename = `${nextBaseName}${extension}`;
    if (selectedSprite.layeredId && imageSession) {
      try {
        await imageSession.renameLayered(selectedSprite.layeredId, selectedSprite.name, nextFilename);
        discoveredSpriteIds.current.set(`${settingUtils.projectPathFile}:${sourceFolder}:${nextFilename}`, selectedSprite.id);
        await loadSprites();
      } catch (error) {
        setSpriteNameInput(currentBaseName);
        imageSession.error(error);
      }
      return;
    }
    const response = await window.electronAPI.renameAsset(sourceFolder, selectedSprite.name, nextFilename);
    if (response?.status !== 'success') {
      console.error('Unable to rename sprite:', response?.message);
      setSpriteNameInput(currentBaseName);
      return;
    }

    const previousId = selectedSprite.id;
    const nextPath = `${selectedSprite.path.slice(0, selectedSprite.path.lastIndexOf('/') + 1)}${encodeURIComponent(nextFilename)}?sprite=${previousId}&revision=${uuidv4()}`;
    discoveredSpriteIds.current.delete(`${settingUtils.projectPathFile}:${sourceFolder}:${selectedSprite.name}`);
    discoveredSpriteIds.current.set(`${settingUtils.projectPathFile}:${sourceFolder}:${nextFilename}`, previousId);
    const renamed = (sprite: ISpriteSettings) => sprite.id === previousId
      ? { ...sprite, name: nextBaseName, filename: nextFilename, _saved: false } : sprite;
    currentSpriteResources.current = currentSpriteResources.current.map(renamed);
    clearPaletteTransparentImageCache();
    setSprites(previous => previous.map(sprite => sprite.id === previousId
      ? { ...sprite, name: nextFilename, path: nextPath }
      : sprite));
    setSpriteResources(previous => previous.map(renamed));
    window.dispatchEvent(new CustomEvent('gba-studio:assets-reloaded', { detail: { origin: assetReloadOrigin.current } }));
  };

  const defaultStateName = selectedState
    ? (selectedState.name?.trim() || `State ${Math.max(1, animationStates.indexOf(selectedState) + 1)}`)
    : 'State';

  const commitStateName = (value: string) => {
    if (!selectedState) return;
    const name = value.trim() || defaultStateName;
    updateSettings({
      playerAnimationStates: animationStates.map(state => state.id === selectedState.id ? { ...state, name } : state),
    });
  };

  const autoGenerateAnimationFrames = () => {
    if (!selectedAnimation) {
      message.warning(t("sprites.interface.selectAnimationBeforeGenerating"));
      return;
    }
    if (!selectedSprite || imageSize.width <= 0 || imageSize.height <= 0) {
      message.warning(t("sprites.interface.sheetDimensionsFailed"));
      return;
    }
    const generatedFrameWidth = Math.max(1, Math.floor(frameWidth));
    const generatedFrameHeight = Math.max(1, Math.floor(frameHeight));
    const columns = Math.floor(imageSize.width / generatedFrameWidth);
    const rows = Math.floor(imageSize.height / generatedFrameHeight);
    if (columns <= 0 || rows <= 0) {
      message.warning(t("sprites.interface.oSpritesheetMenorQueOTamanhoDe"));
      return;
    }
    if (imageSize.width % generatedFrameWidth !== 0 || imageSize.height % generatedFrameHeight !== 0) {
      message.warning(t("sprites.interface.incompleteSheetEdges"));
    }
    const generatedCanvasFrames = Array.from({ length: columns * rows }, (_, frameIndex) => {
      const row = Math.floor(frameIndex / columns);
      const column = frameIndex % columns;
      const sourceX = column * generatedFrameWidth;
      const sourceY = row * generatedFrameHeight;
      const pieces: ISpriteFramePiece[] = [];
      for (let y = 0; y < generatedFrameHeight; y += 16) for (let x = 0; x < generatedFrameWidth; x += 8) {
        const width = Math.min(8, generatedFrameWidth - x);
        const height = Math.min(16, generatedFrameHeight - y);
        pieces.push({ id: uuidv4(), sourceX: sourceX + x, sourceY: sourceY + y,
          width, height, x, y });
      }
      return {
        id: uuidv4(),
        width: generatedFrameWidth,
        height: generatedFrameHeight,
        pieces,
      };
    });
    if (!generatedCanvasFrames.length) {
      message.warning(t("sprites.interface.frameGenerationFailed"));
      return;
    }
    const nextAnimations = animations.map(animation => ({
      ...animation,
      ...(animation.id === selectedAnimation.id ? { frames: [], canvasFrames: generatedCanvasFrames } : {}),
    }));
    const nextStates = animationStates.map(state => state.id === selectedState?.id
      ? { ...state, animations: nextAnimations }
      : state);
    updateSettings({ playerFrameWidth: generatedFrameWidth, playerFrameHeight: generatedFrameHeight, playerAnimationStates: nextStates, playerAnimations: nextAnimations });
    setSelectedCanvasFrameId(generatedCanvasFrames[0].id);
    setSelectedPieceId(null);
    setSelectedPieceIds([]);
    setIsPlaying(false);
  };

  const stepFrame = (offset: -1 | 1) => {
    if (!animationPreviewFrames.length) return;
    const currentIndex = animationPreviewFrames.findIndex(frame => frame.frameId === selectedCanvasFrameId);
    const nextIndex = (Math.max(0, currentIndex) + offset + animationPreviewFrames.length) % animationPreviewFrames.length;
    setSelectedCanvasFrameId(animationPreviewFrames[nextIndex].frameId);
  };

  const toggleSpritePanel = (panel: 'tiles' | 'frames') => {
    const expanded = panel === 'tiles' ? tilesPanelExpanded : framesPanelExpanded;
    const setExpanded = panel === 'tiles' ? setTilesPanelExpanded : setFramesPanelExpanded;
    const heightRef = panel === 'tiles' ? tilesPanelHeightRef : framesPanelHeightRef;
    if (expanded) {
      const panelElement = panel === 'tiles' ? tilesPanelRef.current : framesPanelRef.current;
      if (panelElement && panelElement.clientHeight > NAVIGATION_HEADER_HEIGHT) heightRef.current = panelElement.clientHeight;
    }
    const remembered = panel === 'tiles' ? tilesPanelHeightRef : framesPanelHeightRef;
    const setter = panel === 'tiles' ? setTilesPanelSize : setFramesPanelSize;
    const availableHeight = spriteCenterRef.current?.clientHeight;
    const nextSize = expanded ? NAVIGATION_HEADER_HEIGHT : Math.min(availableHeight ? availableHeight / 2 : remembered.current, remembered.current);
    setter(nextSize);
    setExpanded(!expanded);
    saveSpriteCenter([
      panel === 'tiles' ? nextSize : tilesPanelExpanded ? Number(tilesPanelSize) : NAVIGATION_HEADER_HEIGHT,
      panel === 'frames' ? nextSize : framesPanelExpanded ? Number(framesPanelSize) : NAVIGATION_HEADER_HEIGHT,
    ], { tiles: panel === 'tiles' ? !expanded : tilesPanelExpanded, frames: panel === 'frames' ? !expanded : framesPanelExpanded });
  };
  const resizeSpriteCenter = (sizes: number[], save = false) => {
    if (sizes.length < 3) return;
    const updatePanel = (size: number, expanded: boolean, setExpanded: (value: boolean) => void,
      setSize: (value: number) => void, remembered: React.MutableRefObject<number>) => {
      if (size <= NAVIGATION_HEADER_HEIGHT + 8) {
        if (expanded) setExpanded(false);
        setSize(NAVIGATION_HEADER_HEIGHT);
        return;
      }
      if (!expanded) setExpanded(true);
      remembered.current = size;
      setSize(size);
    };
    updatePanel(sizes[1], tilesPanelExpanded, setTilesPanelExpanded, setTilesPanelSize, tilesPanelHeightRef);
    updatePanel(sizes[2], framesPanelExpanded, setFramesPanelExpanded, setFramesPanelSize, framesPanelHeightRef);
    if (save) {
      const sections = { tiles: sizes[1] > NAVIGATION_HEADER_HEIGHT + 8, frames: sizes[2] > NAVIGATION_HEADER_HEIGHT + 8 };
      saveSpriteCenter([sections.tiles ? sizes[1] : NAVIGATION_HEADER_HEIGHT, sections.frames ? sizes[2] : NAVIGATION_HEADER_HEIGHT], sections);
    }
  };

  useLayoutEffect(() => {
    const center = spriteCenterRef.current;
    if (!center) return;
    const measure = () => setSpriteCenterHeight(center.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(center);
    return () => observer.disconnect();
  }, [loading, selectedSprite?.id]);

  if (loading) {
    return <Flex align="center" justify="center" style={{ height: '100%' }}><Spin size="large" /></Flex>;
  }

  return (
    <ResourceEditorShell assetKind="sprites" title={t("monitor.sprites")} library={null} customPanels>
      <Splitter.Panel defaultSize={260} min={220} collapsible={false}>
      <Flex ref={sidebarRef} data-testid="sprite-sidebar" vertical style={{ width: '100%', height: '100%', borderRight: `1px solid ${token.colorBorderSecondary}`, background: token.colorBgBase, overflow: 'hidden' }}>
        <Splitter layout="vertical" onResize={resizeSidebar} onResizeEnd={resizeSidebar}>
          <Splitter.Panel size={selectedSprite ? sidebarSizes[0] : '100%'} min={40} style={{ overflow: 'hidden' }}>
          <Flex vertical style={{ height: '100%', minHeight: 0, overflow: 'hidden' }}>
        <Flex align="center" justify="space-between" style={{ height: 40, flex: '0 0 40px', padding: '0 12px', background: token.colorBorder, color: '#fff' }}>
          <Flex align="center" role="button" tabIndex={0} aria-label={t('sprites.toggleSprites')} aria-expanded={sidebarSections.sprites} onClick={() => toggleSidebar('sprites')} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleSidebar('sprites'); } }} style={{ cursor: 'pointer' }}>
          <CaretRightOutlined rotate={sidebarSections.sprites ? 90 : 0} style={{ marginRight: 8 }} />
          <Typography.Text strong style={{ color: '#fff' }}>{t("sprites.interface.sprites")}</Typography.Text>
          </Flex>
          <Flex align="center" gap={2}>
            <Tooltip {...headerActionTooltip} title={t('pixelImage.new')}>
              <Button type="text" size="small" aria-label={t('pixelImage.new')} icon={<Plus size="1em" aria-hidden />}
                onClick={() => requestImage({ create: 'sprites', origin: imageOrigin(null) })} />
            </Tooltip>
            <PanelSearchButton open={spriteSearchOpen} onToggle={() => { setSpriteSearchOpen(previous => !previous); if (spriteSearchOpen) setSpriteSearch(''); }} />
          </Flex>
        </Flex>
        {sidebarSections.sprites && spriteSearchOpen && <Input
          allowClear
          placeholder={t("sprites.search")}
          value={spriteSearch}
          onChange={event => setSpriteSearch(event.target.value)}
          style={{ margin: '8px 16px', width: 'calc(100% - 32px)', background: token.colorBgBase, border: `1px solid ${token.colorBorder}` }}
        />}
        {sidebarSections.sprites && <div onClick={event => {
          const target = event.target as HTMLElement;
          if (target.closest('.ant-list-item, input, button, [role="button"], .ant-input-affix-wrapper')) return;
          selectSprite(null);
          setSelectedStateId('');
          setSelectedAnimationId('');
        }} style={{ flex: 1, minHeight: 0, overflow: 'auto', paddingInline: 16, paddingTop: 8, boxSizing: 'border-box' }}>{sprites.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('resources.emptyHint')} />
        ) : (
          <List
            size="small"
            split={false}
            dataSource={filteredSprites}
            rowKey="id"
            renderItem={(sprite, index) => (
              <React.Fragment key={sprite.id}>
              {(index === 0 || filteredSprites[index - 1].folder !== sprite.folder) && (
                <Divider orientation={getLanguageDirection(language) === 'rtl' ? 'right' : 'left'} plain style={{ margin: '8px 0' }}>
                  {t(SPRITE_LIBRARY_GROUPS.find(group => group.folder === sprite.folder)!.label)}
                </Divider>
              )}
              <List.Item
                data-sprite-folder={sprite.folder}
                data-sprite-id={sprite.id}
                aria-current={sprite.id === selectedId}
                tabIndex={0}
                onClick={event => { event.currentTarget.focus(); selectSprite(sprite.id); }}
                onKeyDown={event => {
                  if (event.key === 'Delete') { event.preventDefault(); event.stopPropagation(); requestDeleteSprite(sprite); }
                  else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectSprite(sprite.id); }
                }}
                style={{
                  cursor: 'pointer',
                  padding: '4px 8px',
                  borderRadius: token.borderRadius,
                  background: sprite.id === selectedId ? token.colorPrimaryBg : undefined,
                }}
              >
                <Flex vertical style={{ minWidth: 0, flex: 1 }}>
                  {sprite.resourceName && <Typography.Text ellipsis strong>{sprite.resourceName}</Typography.Text>}
                  <Typography.Text ellipsis type={sprite.resourceName ? 'secondary' : undefined}>
                    {sprite.layeredId ? imageAssetStem(sprite.name) : sprite.name}
                  </Typography.Text>
                </Flex>
                {sprite.layeredId && <Tag color="blue" dir="ltr" style={{ margin: 0, flexShrink: 0 }}>.gbaimage</Tag>}
              </List.Item>
              </React.Fragment>
            )}
          />
        )}</div>}
          </Flex>
          </Splitter.Panel>
          {selectedSprite && (
          <Splitter.Panel size={sidebarSizes[1]} min={40} style={{ overflow: 'hidden' }}>
          <Flex vertical style={{ height: '100%', minHeight: 0, overflow: 'hidden' }}>
        <Flex align="center" justify="space-between" style={{ height: 40, flex: '0 0 40px', padding: '0 8px', background: token.colorBorder }}>
          <Flex align="center" role="button" tabIndex={0} aria-label={t('sprites.toggleStates')} aria-expanded={sidebarSections.states} onClick={() => toggleSidebar('states')} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleSidebar('states'); } }} style={{ cursor: 'pointer' }}>
            <CaretRightOutlined rotate={sidebarSections.states ? 90 : 0} style={{ marginRight: 8, color: '#fff' }} />
            <Typography.Text strong style={{ color: '#fff' }}>{t("sprites.interface.animationStates")}</Typography.Text>
          </Flex>
          <Flex gap={4}>
            <Tooltip {...headerActionTooltip} title={t('sprites.addState')}>
              <Button type="text" size="small" aria-label={t('sprites.addState')} icon={<Plus size="1em" aria-hidden />} onClick={addState} />
            </Tooltip>
            <PanelSearchButton label={t('sprites.searchStates')} open={stateSearchOpen} onToggle={() => { setStateSearchOpen(value => !value); setStateSearch(''); }} />
          </Flex>
        </Flex>
        {sidebarSections.states && stateSearchOpen && <Input autoFocus aria-label={t('sprites.searchStates')} placeholder={t('sprites.searchStates')} value={stateSearch} allowClear onChange={event => setStateSearch(event.target.value)} style={{ margin: '4px 8px', width: 'calc(100% - 16px)', background: token.colorBgBase, border: `1px solid ${token.colorBorder}` }} />}
        <div ref={stateTreeContainerRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden', padding: '8px 16px 0', boxSizing: 'border-box', display: sidebarSections.states ? undefined : 'none' }}><Tree
          className="custom-tree"
          height={stateTreeHeight}
          style={{ background: token.colorBgBase }}
          showLine={{ showLeafIcon: false }}
          switcherIcon={({ expanded }) => <CaretRightOutlined className="left-panel-switcher" rotate={expanded ? 90 : 0} />}
          blockNode
          expandedKeys={stateSearch.trim() ? animationStates.map(state => JSON.stringify([state.id])) : expandedStateIds}
          selectedKeys={[JSON.stringify(selectedAnimationId ? [selectedStateId, selectedAnimationId] : [selectedStateId])]}
          onExpand={keys => {
            if (stateSearch.trim()) return;
            const expanded = keys.map(String);
            setExpandedStateIds(expanded);
            if (selectedId) {
              const expandedStates = { ...userSettingsRef?.current.spriteStateExpandedKeys, [selectedId]: expanded };
              setUserSettings(previous => ({ ...previous, spriteStateExpandedKeys: expandedStates, _saved: false }));
              persistSpriteNavigation({ expandedStates });
            }
          }}
          onSelect={(_, info) => {
            const [stateId, animationId] = JSON.parse(String(info.node.key));
            const state = animationStates.find(state => state.id === stateId);
            if (!state) return;
            if (!animationId) { selectState(state); return; }
            const animation = state.animations.find(animation => animation.id === animationId);
            if (!animation) return;
            setSelectedStateId(state.id); setSelectedAnimationId(animation.id);
            setSelectedPieceId(null); setSelectedPieceIds([]);
          }}
          treeData={animationStates.filter(state => !stateSearch.trim() || `${state.name} ${state.animations.map(animation => `${animation.name} ${animationDisplayName(animation)}`).join(' ')}`.toLowerCase().includes(stateSearch.trim().toLowerCase())).map(state => ({
            key: JSON.stringify([state.id]),
            title: (
              <Flex align="center" justify="space-between" gap={6}>
      <Typography.Text ellipsis>{state.name}</Typography.Text>
                <Popconfirm
                  title={t('dialogs.deleteAnimationState')}
                  description={t('dialogs.deleteAnimationDetail')}
                  okText={t('common.delete')}
                  cancelText={t('common.cancel')}
                  okButtonProps={{ danger: true }}
                  onConfirm={() => deleteState(state.id)}
                >
                  <Button
                    aria-label={t('dialogs.deleteStateAction', { name: state.name })}
                    danger
                    type="text"
                    size="small"
                    icon={<DeleteOutlined />}
                    onClick={event => event.stopPropagation()}
                  />
                </Popconfirm>
              </Flex>
            ),
            children: state.animations.filter(animation => !stateSearch.trim() || state.name.toLowerCase().includes(stateSearch.trim().toLowerCase()) || animation.name.toLowerCase().includes(stateSearch.trim().toLowerCase()) || animationDisplayName(animation).toLowerCase().includes(stateSearch.trim().toLowerCase())).map(animation => ({
              key: JSON.stringify([state.id, animation.id]),
              title: <Typography.Text>{animationDisplayName(animation)}</Typography.Text>,
            })),
          }))}
        /></div>
          </Flex>
          </Splitter.Panel>
          )}
        </Splitter>
      </Flex>
      </Splitter.Panel>

      {selectedSprite && (
      <Splitter.Panel min={360}>
      <ResourceDropSurface onFiles={handleDroppedSprites} onAssetPath={path => handleDroppedSprites([path])} hint="Drop a sprite image here">
      <Flex data-testid="sprite-center-view" vertical style={{ width: '100%', height: '100%', minWidth: 0, background: token.colorBgBase, overflow: 'hidden' }}>
        <Flex gap={8} align="center" justify="space-between" wrap="wrap" style={{ padding: 8, background: token.colorBorder, borderBottom: `1px solid ${token.colorBorderSecondary}` }}>
          <Flex gap={4} align="center" style={{ flex: 1, minWidth: 300 }}>
            <Typography.Text strong style={{ color: '#fff', whiteSpace: 'nowrap' }}>{t("sprites.interface.preview")}</Typography.Text>
            <Tooltip color={token.colorBorder} title={t("sprites.previousFrame")}><Button type="text" size="small" aria-label={t("sprites.previousFrame")} icon={<StepBackwardOutlined />} onClick={() => stepFrame(-1)} /></Tooltip>
            <Tooltip color={token.colorBorder} title={isPlaying ? t("sprites.pause") : t("topbar.play")}><Button type="text" size="small" aria-label={isPlaying ? t("sprites.pause") : t("topbar.play")} icon={isPlaying ? <PauseOutlined /> : <PlaySquareOutlined />} onClick={() => {
              if (!isPlaying) {
                setSelectedPieceId(null);
                setSelectedPieceIds([]);
                setIsReplacingPiece(false);
                setIsPlacingPiece(false);
                setSelectionStart(null);
                setCanvasHoverPosition(null);
              }
              setIsPlaying(value => !value);
            }} /></Tooltip>
            <Tooltip color={token.colorBorder} title={t("sprites.nextFrame")}><Button type="text" size="small" aria-label={t("sprites.nextFrame")} icon={<StepForwardOutlined />} onClick={() => stepFrame(1)} /></Tooltip>
            <Flex data-sprite-edit-controls="true" gap={4}>
              {(['copy', 'cut', 'paste'] as const).map(command => <Tooltip key={command} color={token.colorBorder} title={`${t(`sprites.clipboard.${command}`)} (Ctrl+${command === 'copy' ? 'C' : command === 'cut' ? 'X' : 'V'})`}>
                <span style={{ display: 'inline-flex' }}><Button type="text" size="small" aria-label={t(`sprites.clipboard.${command}`)} disabled={command === 'paste' ? !canPastePieces : isPlaying || !selectedPieces.length} icon={command === 'copy' ? <CopyOutlined /> : command === 'cut' ? <ScissorOutlined /> : <SnippetsOutlined />} onClick={() => editPreviewClipboard(command)} /></span>
              </Tooltip>)}
            </Flex>
            <Typography.Text style={{ color: '#fff', whiteSpace: 'nowrap' }}>{t("sprites.interface.speed")}</Typography.Text>
            <Tooltip title={t("sprites.interface.previewSpeedUsesTheSameAnimationSpeed")}>
              <div style={{ flex: 1, minWidth: 160, maxWidth: 260, margin: '0 8px' }}>
              <PointerSlider
                ariaLabelForHandle={t('sprites.interface.speed')}
                min={0}
                max={localizedANIMATION_SPEED_OPTIONS.length - 1}
                step={1}
                value={previewAnimationSpeed}
                onChange={setPreviewAnimationSpeed}
                style={{ width: '100%', margin: 0 }}
              />
              </div>
            </Tooltip>
            <Typography.Text style={{ color: '#fff', width: 108, whiteSpace: 'nowrap' }}>
              {localizedANIMATION_SPEED_OPTIONS[previewAnimationSpeed]?.label} · {localizedANIMATION_SPEED_OPTIONS[previewAnimationSpeed]?.fps || 0}  {t("sprites.interface.fps")}
            </Typography.Text>
          </Flex>
          <Flex gap={4} align="center">

            <Typography.Text style={{ color: '#fff' }}>{t("images.tiles")} {tilePreviews.length}  {t("sprites.interface.unique")} {new Set(tilePreviews).size}</Typography.Text>
            <Tooltip color={token.colorBorder} title={t("sprites.toggleGrid")}>
              <Button type="text" size="small" aria-label={t("sprites.toggleGrid")} aria-pressed={showGrid} icon={<TableOutlined />}
                style={{ backgroundColor: showGrid ? token.colorPrimary : undefined }} onClick={() => setShowGrid(value => !value)} />
            </Tooltip>
          </Flex>
        </Flex>

        <div ref={spriteCenterRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <Splitter layout="vertical" style={{ height: '100%', minHeight: 0 }} onResizeStart={() => setSpriteCenterResizing(true)} onResize={resizeSpriteCenter} onResizeEnd={sizes => { resizeSpriteCenter(sizes, true); setSpriteCenterResizing(false); }}>
        <Splitter.Panel size={spriteCenterHeight > 0 ? Math.max(180, spriteCenterHeight - (tilesPanelExpanded ? Number(tilesPanelSize) : NAVIGATION_HEADER_HEIGHT) - (framesPanelExpanded ? Number(framesPanelSize) : NAVIGATION_HEADER_HEIGHT)) : undefined} min={180}>
        <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: 180, overflow: 'hidden' }}>
        <Flex
          dir="ltr" data-preview-viewport="true"
          align="center"
          justify="center"
          onClick={event => {
            if (isPlacingPiece) { marqueeDidMove.current = false; placeSelectionAtCanvasPosition(event); return; }
            if (marqueeDidMove.current) { marqueeDidMove.current = false; event.preventDefault(); return; }
            const target = event.target as HTMLElement;
            if (!target.closest('[data-canvas-piece="true"]') && !target.closest('[data-canvas-preview="true"]')) {
              setSelectedPieceId(null); setSelectedPieceIds([]);
              setIsReplacingPiece(false);
            }
          }}
          onWheel={event => {
            if (!event.ctrlKey) return;
            event.preventDefault();
            changePreviewZoom(event.deltaY < 0 ? 1 : -1);
          }}
          onMouseDown={beginPieceMarquee}
          onMouseMove={event => { updatePieceMarquee(event); updateCanvasHoverPosition(event); }}
          onMouseUp={finishPieceMarquee}
          onMouseLeave={() => { finishPieceMarquee(); setCanvasHoverPosition(null); }}
          ref={previewViewportRef}
          onPointerDown={beginViewportPan}
          onPointerMove={moveViewportPan}
          onPointerUp={endViewportPan}
          onPointerCancel={endViewportPan}
          style={{ position: 'absolute', inset: 0, overflow: 'hidden', cursor: isPlaying ? 'not-allowed' : isPlacingPiece ? 'crosshair' : 'default', touchAction: 'none' }}
        >
          {displayedPreview ? (
            <div style={{ position: 'relative', flex: 'none', width: '100%', height: '100%' }}>
            <Flex vertical align="center" justify="center" style={{ position: 'absolute', inset: 0, transform: `translate(${previewPanOffset.x}px, ${previewPanOffset.y}px)` }}>
            <Flex vertical={stripOrientation === 'horizontal'} align="center" gap={12}>
              <div style={{ position: 'relative', display: 'inline-block', lineHeight: 0, overflow: 'visible', background: 'repeating-conic-gradient(#d9d9d9 0% 25%, #fff 0% 50%) 50% / 16px 16px' }}>
                <div
                  data-canvas-preview="true"
                  ref={previewCanvasRef}
                  draggable={false}
                  onDragStart={event => event.preventDefault()}
                  onClick={event => {
                    if (isPlacingPiece) return;
                    if (marqueeDidMove.current) { marqueeDidMove.current = false; event.preventDefault(); event.stopPropagation(); return; }
                    if ((event.target as HTMLElement).closest('[data-canvas-piece="true"]')) return;
                    if (selectedPieceId) {
                      setSelectedPieceId(null); setSelectedPieceIds([]);
                      setIsReplacingPiece(false);
                      return;
                    }
                    placeSelectionAtCanvasPosition(event);
                  }}
                  onMouseUp={() => { pieceDrag.current = null; }}
                  title={selectedCanvasFrame && sourceSelection && isPlacingPiece ? t("sprites.interface.clickToPlaceTheSelectedSourceRegion") : undefined}
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    width: displayedFrameWidth * previewZoom / 100,
                    height: displayedFrameHeight * previewZoom / 100,
                    cursor: isPlaying ? 'not-allowed' : selectedCanvasFrame && sourceSelection && isPlacingPiece ? 'crosshair' : 'default',
                    overflow: 'visible',
                  }}
                >
                  <img src={displayedPreview} alt={t("sprites.interface.selectedSpriteFrame")} width={displayedFrameWidth * previewZoom / 100} height={displayedFrameHeight * previewZoom / 100} style={{ imageRendering: 'pixelated', display: 'block' }} />
                  {selectedCanvasFrame?.pieces.map(piece => (
                    <div
                      key={piece.id}
                      data-canvas-piece="true"
                      aria-label={t("sprites.interface.tileAt", { value0: String(piece.x), value1: String(piece.y) })}
                      onMouseDown={event => beginPieceDrag(event, piece)}
                      data-selected={selectedPieceIds.includes(piece.id)}
                      onClick={event => {
                        event.preventDefault(); event.stopPropagation();
                        if (isPlaying) return;
                        if (event.ctrlKey || event.metaKey) {
                          const ids = selectedPieceIds.includes(piece.id) ? selectedPieceIds.filter(id => id !== piece.id) : [...selectedPieceIds, piece.id];
                          setSelectedPieceIds(ids);
                          setSelectedPieceId(ids.includes(selectedPieceId ?? '') ? selectedPieceId : ids[ids.length - 1] ?? null);
                        } else if (!selectedPieceIds.includes(piece.id)) { setSelectedPieceId(piece.id); setSelectedPieceIds([piece.id]); }
                      }}
                      style={{ position: 'absolute', left: piece.x * previewZoom / 100, top: piece.y * previewZoom / 100,
                        width: piece.width * previewZoom / 100, height: piece.height * previewZoom / 100,
                        boxSizing: 'border-box', border: selectedPieceIds.includes(piece.id) ? `2px solid ${token.colorPrimary}` : 'none',
                        background: selectedPieceIds.includes(piece.id) ? 'rgba(22,119,255,.12)' : 'transparent', cursor: isPlaying ? 'not-allowed' : 'move', pointerEvents: isPlacingPiece ? 'none' : undefined, zIndex: 5 }}
                    />
                  ))}
                  {selectedGroupBounds && <div
                    aria-label={t("sprites.interface.tilesSelected", { value0: String(selectedPieces.length) })}
                    style={{ position: 'absolute', left: selectedGroupBounds.x * previewZoom / 100, top: selectedGroupBounds.y * previewZoom / 100,
                      width: (selectedGroupBounds.right - selectedGroupBounds.x) * previewZoom / 100, height: (selectedGroupBounds.bottom - selectedGroupBounds.y) * previewZoom / 100,
                      border: `2px solid ${token.colorPrimary}`, boxSizing: 'border-box', background: 'rgba(22,119,255,.06)', pointerEvents: 'none', zIndex: 6 }}
                  />}
                  {selectionMarquee && <div style={{ position: 'absolute', left: selectionMarquee.x * previewZoom / 100, top: selectionMarquee.y * previewZoom / 100, width: selectionMarquee.width * previewZoom / 100, height: selectionMarquee.height * previewZoom / 100, border: `1px solid ${token.colorPrimary}`, background: 'rgba(22,119,255,.15)', pointerEvents: 'none', zIndex: 7 }} />}
                  {selectedCanvasFrame && sourceSelection && sourceSelectionPreview && canvasHoverPosition && isPlacingPiece && (
                    <img
                      data-sprite-placement-ghost="true"
                      src={sourceSelectionPreview}
                      alt={t("sprites.interface.selectedRegionPlacementPreview")}
                      width={sourceSelection.width * previewZoom / 100}
                      height={sourceSelection.height * previewZoom / 100}
                      style={{
                        position: 'absolute',
                        left: canvasHoverPosition.x * previewZoom / 100,
                        top: canvasHoverPosition.y * previewZoom / 100,
                        imageRendering: 'pixelated',
                        opacity: 0.58,
                        pointerEvents: 'none',
                        zIndex: 2,
                      }}
                    />
                  )}
                  {showGrid && (
                    <span style={{
                      position: 'absolute',
                      inset: 0,
                      pointerEvents: 'none',
                      zIndex: 3,
                      backgroundImage: 'linear-gradient(to right, rgba(0,0,0,.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,.4) 1px, transparent 1px)',
                      backgroundSize: `${8 * previewZoom / 100}px ${8 * previewZoom / 100}px`,
                    }} />
                  )}
                </div>
                {isCollisionSettingsHovered && (
                  <ActorColliderOverlay left={(canvasOriginX + collisionX) * previewZoom / 100} top={(canvasOriginY + collisionY) * previewZoom / 100} width={collisionWidth * previewZoom / 100} height={collisionHeight * previewZoom / 100} />
                )}
                <ActorOriginOverlay testId="sprite-origin-canvas" left={(canvasOriginX - 8) * previewZoom / 100} top={(canvasOriginY - 4) * previewZoom / 100} width={16 * previewZoom / 100} height={8 * previewZoom / 100} />
                <span style={{ position: 'absolute', pointerEvents: 'none', zIndex: 7, left: canvasOriginX * previewZoom / 100 - 5, top: canvasOriginY * previewZoom / 100 - 1, width: 10, height: 2, background: token.colorError }} />
                <span style={{ position: 'absolute', pointerEvents: 'none', zIndex: 7, left: canvasOriginX * previewZoom / 100 - 1, top: canvasOriginY * previewZoom / 100 - 5, width: 2, height: 10, background: token.colorError }} />
              </div>
              {animationCanvasPreview && (
                <Flex vertical align="center" gap={4}>
                  <Typography.Text type="secondary">{t('sprites.animationCanvas')}</Typography.Text>
                  <img src={animationCanvasPreview.source} alt={t('sprites.animationCanvas')} data-animation-canvas-preview="true" style={{ imageRendering: 'pixelated', width: animationCanvasPreview.width * 2, height: animationCanvasPreview.height * 2, backgroundColor: animationCanvasBackground ?? token.colorBgBase }} />
                  <Typography.Text type="secondary" dir="ltr" data-testid="animation-graphic-sequence">
                    {animationCanvasPreview.indices.map(index => index + 1).join(' → ')}
                  </Typography.Text>
                </Flex>
              )}
            </Flex>
            </Flex>
            </div>
          ) : (
            <Empty description={selectedSprite ? t("sprites.noFrame") : t('resources.emptyHint')} />
          )}
        </Flex>
          <Flex gap={4} align="center" style={{ position: 'absolute', zIndex: 10, top: 8, right: 8, padding: 4, borderRadius: token.borderRadius, background: token.colorBgElevated, boxShadow: token.boxShadow }}>
          <Tooltip title={t("sprites.interface.recenterPreview")}><Button size="small" aria-label={t("sprites.interface.recenterPreview")} icon={<AimOutlined />} onClick={() => setPreviewPanOffset({ x: 0, y: 0 })} /></Tooltip>
          <Tooltip title={t("sprites.interface.zoomOutPreview")}><Button size="small" aria-label={t("sprites.interface.zoomOutPreview")} icon={<ZoomOutOutlined />} onClick={() => changePreviewZoom(-1)} /></Tooltip>
          <Typography.Text onClick={() => setPreviewZoom(100)} title={t("sprites.interface.resetPreviewZoomTo100")} style={{ width: 44, textAlign: 'center', cursor: 'pointer' }}>{previewZoom}%</Typography.Text>
          <Tooltip title={t("sprites.interface.zoomInPreview")}><Button size="small" aria-label={t("sprites.interface.zoomInPreview")} icon={<ZoomInOutlined />} onClick={() => changePreviewZoom(1)} /></Tooltip>
          <Tooltip title={snapToGrid ? t('sprites.snapOn') : t('sprites.snapOff')}>
            <Button size="small" aria-label={snapToGrid ? t('sprites.snapOn') : t('sprites.snapOff')} aria-pressed={snapToGrid}
              type={snapToGrid ? 'primary' : 'default'} icon={<BorderInnerOutlined />} onClick={() => setSnapToGrid(value => !value)} />
          </Tooltip>
        </Flex>
        {displayedPreview && selectedCanvasFrame && <Typography.Text
          type="secondary"
          ellipsis
          style={{ position: 'absolute', zIndex: 10, left: '50%', bottom: 8, maxWidth: 'calc(100% - 24px)', transform: 'translateX(-50%)', padding: '4px 8px', borderRadius: token.borderRadius, background: token.colorBgElevated, pointerEvents: 'none', textAlign: 'center' }}
        >
          {t("sprites.interface.editableFrameTiles", { value0: String(selectedCanvasFrame.width), value1: String(selectedCanvasFrame.height), value2: String(selectedCanvasFrame.pieces.length) })}
        </Typography.Text>}
        </div>
        </Splitter.Panel>

        <Splitter.Panel size={tilesPanelExpanded ? tilesPanelSize : NAVIGATION_HEADER_HEIGHT} defaultSize={190} min={NAVIGATION_HEADER_HEIGHT} max={tilesPanelExpanded || spriteCenterResizing ? '50%' : NAVIGATION_HEADER_HEIGHT} style={{ minHeight: 0, overflow: 'hidden' }}>
        <Flex ref={tilesPanelRef} vertical style={{ height: '100%', background: token.colorBgBase, overflow: 'hidden' }}>
          <Flex align="center" justify="space-between" style={{ height: 40, flex: '0 0 40px', padding: '0 12px', background: token.colorBorder, color: '#fff' }}>
            <Flex align="center" role="button" tabIndex={0} aria-label={t("images.tiles")} aria-expanded={tilesPanelExpanded}
              onClick={() => toggleSpritePanel('tiles')}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleSpritePanel('tiles'); } }}
              style={{ minWidth: 0, cursor: 'pointer' }}>
              <CaretRightOutlined rotate={tilesPanelExpanded ? 90 : 0} style={{ marginRight: 8, color: '#fff' }} />
              <Typography.Text strong style={{ color: '#fff', whiteSpace: 'nowrap' }}>{t("sprites.interface.tiles")}</Typography.Text>
            </Flex>
            {tilesPanelExpanded && <Space size={4} style={{ flex: 'none' }}>
              <Tooltip color={token.colorBorder} title={t("sprites.interface.recenterTiles")}><Button type="text" size="small" aria-label={t("sprites.interface.recenterTiles")} icon={<AimOutlined />} onClick={() => setTilesPanOffset({ x: 0, y: 0 })} /></Tooltip>
              <Tooltip color={token.colorBorder} title={t("sprites.interface.zoomOutTiles")}>
                <Button type="text" size="small" aria-label={t("sprites.interface.zoomOutTiles")} icon={<ZoomOutOutlined />} onClick={decreaseTilesZoom} />
              </Tooltip>
              <Tooltip color={token.colorBorder} title={t("sprites.interface.resetTilesZoomTo100")}>
                <Button type="text" size="small" aria-label={t("sprites.interface.resetTilesZoomTo100")} onClick={() => setSourceZoom(100)}
                  style={{ width: 52, paddingInline: 0, fontVariantNumeric: 'tabular-nums' }}>{sourceZoom}%</Button>
              </Tooltip>
              <Tooltip color={token.colorBorder} title={t("sprites.interface.zoomInTiles")}>
                <Button type="text" size="small" aria-label={t("sprites.interface.zoomInTiles")} icon={<ZoomInOutlined />} onClick={increaseTilesZoom} />
              </Tooltip>
              <Button type="text" size="small" onClick={() => placeSelection()} disabled={!selectedCanvasFrame || !sourceSelection}>{t("sprites.place")}</Button>
            </Space>}
          </Flex>
          {tilesPanelExpanded && <>
          <Typography.Text type="secondary" style={{ padding: '0 12px 8px' }}>

            {t("sprites.interface.dragABoxOverTheOriginalImage")}
          </Typography.Text>
          <div
            onWheel={event => {
              if (!event.ctrlKey) return;
              event.preventDefault();
              setSourceZoom(value => getNextZoomStep(value, event.deltaY < 0 ? 1 : -1));
            }}
            dir="ltr" ref={tilesViewportRef}
            onPointerDown={beginViewportPan}
            onPointerMove={moveViewportPan}
            onPointerUp={endViewportPan}
            onPointerCancel={endViewportPan}
            style={{ flex: 1, minHeight: 0, overflow: 'hidden', touchAction: 'none' }}
          >
            <div style={{ position: 'relative', flex: 'none', width: '100%', height: '100%' }}>
            <Flex vertical align="center" justify="center" style={{ position: 'absolute', inset: 0, transform: `translate(${tilesPanOffset.x}px, ${tilesPanOffset.y}px)` }}>
            <Flex vertical align="center" style={{ minWidth: '100%', width: 'max-content' }}>
            {selectedSprite && imageSize.width > 0 ? (
              <div
                role="application"
                data-sprite-source="true"
                aria-label={t("sprites.interface.spriteSourceSelection")}
                ref={sourceSelectionRef}
                onPointerDown={beginSourceSelection}
                onPointerMove={resizeSourceSelection}
                onPointerUp={() => {
                  setSelectionStart(null);
                  sourcePointerId.current = null;
                  if (isReplacingPiece && sourceSelection) replaceSelectedPieceSource(sourceSelection);
                  else if (sourceSelection) setIsPlacingPiece(true);
                }}
                onPointerCancel={() => { setSelectionStart(null); sourcePointerId.current = null; }}
                style={{
                  position: 'relative',
                  width: imageSize.width * sourceZoom / 100,
                  height: imageSize.height * sourceZoom / 100,
                  cursor: 'crosshair',
                  touchAction: 'none',
                  userSelect: 'none',
                }}
              >
                <img
                  src={selectedSprite.path}
                  alt={t("sprites.interface.originalSpriteSheet")}
                  draggable={false}
                  width={imageSize.width * sourceZoom / 100}
                  height={imageSize.height * sourceZoom / 100}
                  style={{ imageRendering: 'pixelated', display: 'block', pointerEvents: 'none' }}
                />
                {showGrid && (
                  <span style={{
                    position: 'absolute',
                    inset: 0,
                    pointerEvents: 'none',
                    backgroundImage: 'linear-gradient(to right, rgba(255,255,255,.24) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,.24) 1px, transparent 1px)',
                    backgroundSize: `${8 * sourceZoom / 100}px ${8 * sourceZoom / 100}px`,
                  }} />
                )}
                {sourceSelection && (
                  <span style={{
                    position: 'absolute',
                    left: sourceSelection.x * sourceZoom / 100,
                    top: sourceSelection.y * sourceZoom / 100,
                    width: sourceSelection.width * sourceZoom / 100,
                    height: sourceSelection.height * sourceZoom / 100,
                    border: `2px solid ${token.colorPrimary}`,
                    background: token.colorPrimaryBg,
                    opacity: 0.55,
                    pointerEvents: 'none',
                    boxSizing: 'border-box',
                  }} />
                )}
              </div>
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('resources.emptyHint')} />
            )}
            </Flex>
            </Flex>
            </div>
          </div>
          <Flex align="center" justify="space-between" gap={8} style={{ flex: 'none', padding: '6px 12px', borderTop: `1px solid ${token.colorBorderSecondary}` }}>
            <Typography.Text type="secondary" ellipsis>
              {sourceSelection ? t("sprites.interface.sourceXYWH", { value0: String(sourceSelection.x), value1: String(sourceSelection.y), value2: String(sourceSelection.width), value3: String(sourceSelection.height) }) : t("sprites.interface.sourceNone")}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ whiteSpace: 'nowrap' }}>

              {t("sprites.interface.sheet")} {imageSize.width} × {imageSize.height}
            </Typography.Text>
          </Flex>
          </>}
        </Flex>
        </Splitter.Panel>

        <Splitter.Panel size={framesPanelExpanded ? framesPanelSize : NAVIGATION_HEADER_HEIGHT} defaultSize={170} min={NAVIGATION_HEADER_HEIGHT} max={framesPanelExpanded || spriteCenterResizing ? '50%' : NAVIGATION_HEADER_HEIGHT} style={{ minHeight: 0, overflow: 'hidden' }}>
        <Flex ref={framesPanelRef} vertical style={{ height: '100%', minHeight: 0, background: token.colorBgBase, overflow: 'hidden' }}>
          <Flex align="center" justify="space-between" style={{ height: 40, flex: '0 0 40px', padding: '0 12px', background: token.colorBorder, color: '#fff' }}>
            <Flex align="center" role="button" tabIndex={0} aria-label={t("sprites.interface.frames")} aria-expanded={framesPanelExpanded}
              onClick={() => toggleSpritePanel('frames')}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleSpritePanel('frames'); } }}
              style={{ minWidth: 0, cursor: 'pointer' }}>
              <CaretRightOutlined rotate={framesPanelExpanded ? 90 : 0} style={{ marginRight: 8, color: '#fff' }} />
        <Typography.Text strong ellipsis style={{ color: '#fff', whiteSpace: 'nowrap' }}>{t("sprites.interface.frames2")} {selectedAnimation ? animationDisplayName(selectedAnimation) : t("events.switch.default")}</Typography.Text>
            </Flex>
            {framesPanelExpanded && <Tooltip color={token.colorBorder} title={t("sprites.interface.autoGenerateAnimationFramesFromTheSprite")}>
              <Button
                type="text"
                size="small"
                aria-label={t("sprites.interface.autoGenerateAnimationFrames")}
                icon={<Plus size="1em" aria-hidden />}
                onClick={autoGenerateAnimationFrames}
              />
            </Tooltip>}
          </Flex>
          {framesPanelExpanded && <>
          <Flex dir="ltr" gap={8} wrap="wrap" style={{ flex: 1, minHeight: 0, overflow: 'auto', alignContent: 'flex-start', padding: '12px 12px 12px' }}>
            {canvasFrames.map((frame, index) => (
              <div
                key={frame.id}
                data-canvas-frame-id={frame.id}
                draggable
                onMouseEnter={() => { if (!isDraggingFrame) setHoveredFrameKey(`canvas-${frame.id}`); }}
                onMouseLeave={() => setHoveredFrameKey(null)}
                onDragStart={(event) => {
                  const container = event.currentTarget.parentElement!;
                  const cards = [...container.querySelectorAll<HTMLElement>('[data-canvas-frame-id]')];
                  canvasDragSlots.current = { sourceId: frame.id, ids: canvasFrames.map(frame => frame.id), centers: cards.map(card => { const rect = card.getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }; }), container, scrollLeft: container.scrollLeft, scrollTop: container.scrollTop };
                  event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('application/x-gba-studio-frame', 'canvas'); setFrameDragImage(event); setHoveredFrameKey(null); setDraggedCanvasFrameId(frame.id); setCanvasDragOrder(canvasFrames.map(frame => frame.id));
                }}
                onDragEnd={endCanvasFrameDrag}
                onDragOver={previewCanvasFrameOrder}
                onDrop={(event) => { event.preventDefault(); event.stopPropagation(); commitCanvasFrameOrder(event); }}
                style={{ position: 'relative', order: canvasDragOrder?.indexOf(frame.id) ?? index, cursor: 'grab', opacity: draggedCanvasFrameId === frame.id ? 0 : 1 }}
              >
                <Button
                  aria-pressed={frame.id === selectedCanvasFrameId}
                  type={frame.id === selectedCanvasFrameId ? 'primary' : 'default'}
                  onClick={() => { setSelectedCanvasFrameId(frame.id); setSelectedPieceId(null); setSelectedPieceIds([]); }}
                  style={{ width: 72, height: 72, minWidth: 72, maxWidth: 72, boxSizing: 'border-box', padding: 4, background: '#fff', borderWidth: 3, borderColor: frame.id === selectedCanvasFrameId ? token.colorPrimary : 'transparent', pointerEvents: isDraggingFrame ? 'none' : undefined }}
                >
                  {canvasFramePreviews[frame.id] && (
                    <img
                      src={canvasFramePreviews[frame.id]}
                      draggable={false}
                      alt={t("sprites.interface.editableFrame", { value0: String(index + 1) })}
                      style={{ display: 'block', width: 64, height: 64, objectFit: 'contain', imageRendering: 'pixelated' }}
                    />
                  )}
                </Button>
                <Button aria-label={t("sprites.interface.cloneEditableFrame", { value0: String(index + 1) })} shape="circle" size="small" icon={<CopyOutlined />} onClick={() => cloneCanvasFrame(frame)} style={{ position: 'absolute', left: -6, top: -6, opacity: hoveredFrameKey === `canvas-${frame.id}` ? 1 : 0, pointerEvents: hoveredFrameKey === `canvas-${frame.id}` ? 'auto' : 'none', transition: 'opacity 120ms' }} />
                <Button aria-label={t("sprites.interface.removeEditableFrame", { value0: String(index + 1) })} danger disabled={frameCount <= 1} shape="circle" size="small" icon={<DeleteOutlined />} onClick={() => removeCanvasFrame(frame.id)} style={{ position: 'absolute', right: -6, top: -6, opacity: hoveredFrameKey === `canvas-${frame.id}` ? 1 : 0, pointerEvents: hoveredFrameKey === `canvas-${frame.id}` ? 'auto' : 'none', transition: 'opacity 120ms' }} />
                <Typography.Text aria-label={t("sprites.interface.frame", { value0: String((selectedAnimation?.frames.length ?? 0) + index) })} style={{ position: 'absolute', right: -6, bottom: -6, minWidth: 20, height: 20, padding: '0 4px', borderRadius: 10, background: token.colorBgElevated, border: `1px solid ${token.colorBorder}`, color: token.colorText, fontSize: 11, lineHeight: '18px', textAlign: 'center', pointerEvents: 'none' }}>
                  {(selectedAnimation?.frames.length ?? 0) + index}
                </Typography.Text>
              </div>
            ))}
            <Tooltip title={t("sprites.createFrame")}>
              <Button
                aria-label={t("sprites.createFrame")}
                type="text"
                icon={<PlusOutlined />}
                onClick={addBlankFrame}
                style={{ order: frameCount, width: 72, height: 72, border: 'none', fontSize: 24, fontWeight: 700 }}
              />
            </Tooltip>
          </Flex>
          </>}
        </Flex>
        </Splitter.Panel>
        </Splitter>
        </div>
      </Flex>
      </ResourceDropSurface>
      </Splitter.Panel>
      )}
      {!selectedSprite && (
        <Splitter.Panel min={360}>
          <ResourceDropSurface onFiles={handleDroppedSprites} onAssetPath={path => handleDroppedSprites([path])} hint="Drop a sprite image here">
          <Flex data-testid="sprite-center-view" align="center" justify="center" style={{ width: '100%', height: '100%', background: token.colorBgContainer }}>
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('common.noItems')} />
          </Flex>
          </ResourceDropSurface>
        </Splitter.Panel>
      )}

      {selectedSprite && (
      <Splitter.Panel defaultSize={330} min={260} collapsible={false}>
        <Flex data-sprite-edit-controls="true" vertical gap={12} style={{ width: '100%', height: '100%', padding: 12, background: token.colorBgBase, overflow: 'auto' }}>
        {selectedCanvasFrame && selectedPiece ? <>
          <Typography.Text strong>{selectedPieces.length > 1 ? t("sprites.interface.editTiles", { value0: String(selectedPieces.length) }) : t("sprites.interface.editTile")}</Typography.Text>
          <Typography.Text type="secondary">{t("sprites.interface.canvas")} {selectedCanvasFrame.width} × {selectedCanvasFrame.height}</Typography.Text>
          <Typography.Text type="secondary">{t("sprites.interface.originX")} {canvasOriginX} · Y {canvasOriginY}</Typography.Text>
          <Divider style={{ margin: '2px 0' }} />
          {selectedPieces.length <= 1 && <>
          <Typography.Text type="secondary">{t("sprites.interface.tilePosition")}</Typography.Text>
          <Flex gap={8} style={{ width: '100%' }}>
            <InputNumber<number> precision={0} addonBefore="X" min={0} max={Math.max(0, selectedCanvasFrame.width - selectedPiece.width)} step={snapToGrid ? 8 : 1} value={selectedPiece.x} onChange={value => updateSelectedPiece({ x: value ?? 0 })} style={{ flex: 1, minWidth: 0 }} />
            <InputNumber<number> precision={0} addonBefore="Y" min={0} max={Math.max(0, selectedCanvasFrame.height - selectedPiece.height)} step={snapToGrid ? 8 : 1} value={selectedPiece.y} onChange={value => updateSelectedPiece({ y: value ?? 0 })} style={{ flex: 1, minWidth: 0 }} />
          </Flex>
          <Typography.Text type="secondary">{t("sprites.interface.sourceRegion")} {selectedPiece.width} × {selectedPiece.height}</Typography.Text>
          </>}
          <Flex vertical gap={4}>
          <Typography.Text type="secondary">{t('world.properties.colorize')}</Typography.Text>
          <Select
            aria-label={t('sprites.tilePalette.label')}
            popupClassName="sprite-tile-palette-popup"
            placeholder={t('sprites.tilePalette.mixed')}
            disabled={isPlaying}
            value={selectedPieces.every(piece => piece.paletteSlot === selectedPiece.paletteSlot) ? selectedPiece.paletteSlot ?? -1 : undefined}
            status={selectedPieces.some(piece => piece.paletteSlot !== undefined && !paletteSlots.some(slot => Number(slot.id.slice(9)) === piece.paletteSlot)) ? 'warning' : undefined}
            options={[{ value: -1, label: t('sprites.tilePalette.original'), colors: undefined }, ...paletteSlots.map(slot => ({ value: Number(slot.id.slice(9)), label: slot.name, colors: slot.colors }))]}
            optionRender={option => <Space>{option.data.colors && <PaletteSwatch colors={option.data.colors} transparentIndex={0} />}{option.label}</Space>}
            onChange={slot => updateSelectedPiece({ paletteSlot: slot === -1 ? undefined : slot })}
            style={{ width: '100%' }}
          />
          </Flex>
          <Typography.Text type="secondary">{t('sprites.layers')}</Typography.Text>
          <Flex style={{ width: '100%', alignSelf: 'stretch' }}>
          <Space.Compact block style={{ width: '100%', display: 'flex' }}>
            {([
              ['back', <VerticalAlignBottomOutlined />, t('sprites.layerSendToBack')],
              ['down', <ArrowDownOutlined />, t('sprites.layerDown')],
              ['up', <ArrowUpOutlined />, t('sprites.layerUp')],
              ['front', <VerticalAlignTopOutlined />, t('sprites.layerBringToFront')],
            ] as const).map(([action, icon, label]) => <Tooltip key={action} title={label}><span style={{ display: 'flex', flex: 1, minWidth: 0 }}><Button aria-label={label} icon={icon} onClick={() => changeSelectedPieceLayer(action)} style={{ width: '100%', flex: 1 }} /></span></Tooltip>)}
          </Space.Compact>
          </Flex>
          {selectedPieces.length <= 1 && <>
          <Button block type={isReplacingPiece ? 'primary' : 'default'} onClick={() => setIsReplacingPiece(value => !value)}>
            {isReplacingPiece ? t("sprites.interface.chooseReplacementInTiles") : t("sprites.interface.replaceTile")}
          </Button>
          {isReplacingPiece && <Typography.Text type="secondary">{t("sprites.interface.selectARegionInTheSourceImage")}</Typography.Text>}
          </>}
          <Flex gap={8}>
            <Button disabled={sourceFolder === 'ui'} block type={selectedPieces.every(piece => piece.flipX) ? 'primary' : 'default'} onClick={() => flipSelectedPieces('horizontal')}>{t("sprites.interface.flipH")}</Button>
            <Button disabled={sourceFolder === 'ui'} block type={selectedPieces.every(piece => piece.flipY) ? 'primary' : 'default'} onClick={() => flipSelectedPieces('vertical')}>{t("sprites.interface.flipV")}</Button>
          </Flex>
          <Typography.Text type="secondary">{t("sprites.interface.pressDelToRemove")} {selectedPieces.length > 1 ? t("sprites.interface.theseTiles") : t("sprites.interface.thisTile")}.</Typography.Text>
        </> : <>
        <Flex vertical gap={4}>
          <NameInput
            aria-label={t('sprites.tileName')}
            value={spriteNameInput}
            placeholder={selectedSprite.name.replace(/\.[^/.]+$/, '')}
            onChange={event => setSpriteNameInput(event.target.value)}
            onFocus={() => setIsSpriteNameEditing(true)}
            onBlur={() => {
              setIsSpriteNameEditing(false);
              renameSelectedSprite();
            }}
            onPressEnter={event => event.currentTarget.blur()}
            style={{ border: `1px solid ${isSpriteNameEditing ? token.colorPrimary : 'transparent'}`, background: isSpriteNameEditing ? token.colorBgContainer : 'transparent', boxShadow: 'none', marginBottom: 6, fontWeight: 600 }}
          />
          <NameInput
            aria-label={t('sprites.stateName')}
            value={selectedState?.name ?? ''}
            placeholder={defaultStateName}
            onFocus={() => setIsStateNameEditing(true)}
            onBlur={event => { commitStateName(event.target.value); setIsStateNameEditing(false); }}
            onPressEnter={event => event.currentTarget.blur()}
            onChange={event => updateSettings({
              playerAnimationStates: animationStates.map(state => state.id === selectedState?.id ? { ...state, name: event.target.value } : state),
            })}
            style={{ border: `1px solid ${isStateNameEditing ? token.colorPrimary : 'transparent'}`, background: isStateNameEditing ? token.colorBgContainer : 'transparent', boxShadow: 'none', marginBottom: 6, fontWeight: 600 }}
          />
        </Flex>
        <Divider style={{ margin: '0' }} />
        <Typography.Text strong>{t("sprites.interface.spriteSettings")}</Typography.Text>
        <Typography.Text type="secondary">{t('sprites.stripOrientation')}</Typography.Text>
            <Tooltip title={t('sprites.stripOrientationHint')}>
              <Checkbox.Group aria-label={t('sprites.stripOrientation')} value={[stripOrientation]} options={[{ value: 'horizontal', label: t('sprites.horizontalStrip') }, { value: 'vertical', label: t('sprites.verticalStrip') }]} onChange={values => {
                const next = values.find(value => value !== stripOrientation);
                if (next === 'horizontal' || next === 'vertical') updateSettings({ playerAnimationStripOrientation: next });
              }} />
            </Tooltip>
        <Typography.Text type="secondary">{t("sprites.interface.canvasFrameSize")}</Typography.Text>
        <Flex gap={8} style={{ width: '100%' }}>
          <InputNumber<number> precision={0} addonBefore="W" min={8} step={8} value={displayedFrameWidth} onChange={value => value && updateCanvasDimension('width', value)} style={{ flex: 1, minWidth: 0 }} />
          <InputNumber<number> precision={0} addonBefore="H" min={minimumSelectionHeight} step={8} value={displayedFrameHeight} onChange={value => value && updateCanvasDimension('height', value)} style={{ flex: 1, minWidth: 0 }} />
        </Flex>
        <Typography.Text type="secondary">{t("sprites.interface.canvasOrigin")}</Typography.Text>
        <Flex gap={8} style={{ width: '100%' }}>
          <InputNumber<number> precision={0} addonBefore="X" value={canvasOriginX} onChange={value => updateSettings({ playerCanvasOriginX: value ?? 0 })} style={{ flex: 1, minWidth: 0 }} />
          <InputNumber<number> precision={0} addonBefore="Y" value={canvasOriginY} onChange={value => updateSettings({ playerCanvasOriginY: value ?? 0 })} style={{ flex: 1, minWidth: 0 }} />
        </Flex>
        <Divider style={{ margin: '2px 0' }} />
        <Flex
          vertical
          gap={8}
          onMouseEnter={() => setIsCollisionSettingsHovered(true)}
          onMouseLeave={() => setIsCollisionSettingsHovered(false)}
        >
          <Typography.Text type="secondary">{t("sprites.interface.collisionBoundingBox")}</Typography.Text>
          <Flex gap={8} style={{ width: '100%' }}>
            <InputNumber<number> precision={0} addonBefore="X" value={collisionX} onChange={value => updateSettings({ playerCollisionX: value ?? 0 })} style={{ flex: 1, minWidth: 0 }} />
            <InputNumber<number> precision={0} addonBefore="Y" value={collisionY} onChange={value => updateSettings({ playerCollisionY: value ?? 0 })} style={{ flex: 1, minWidth: 0 }} />
          </Flex>
          <Flex gap={8} style={{ width: '100%' }}>
            <InputNumber<number> precision={0} addonBefore="W" min={1} value={collisionWidth} onChange={value => updateSettings({ playerCollisionWidth: value ?? 1 })} style={{ flex: 1, minWidth: 0 }} />
            <InputNumber<number> precision={0} addonBefore="H" min={1} value={collisionHeight} onChange={value => updateSettings({ playerCollisionHeight: value ?? 1 })} style={{ flex: 1, minWidth: 0 }} />
          </Flex>
        </Flex>
        <Divider style={{ margin: '2px 0' }} />
        <Typography.Text strong>{t("sprites.interface.animationSettings")}</Typography.Text>
        <Checkbox
          checked={flipRightToCreateLeftFacingFrames}
          disabled={sourceFolder === 'ui'}
          onChange={event => changeFlipRightToCreateLeftFacingFrames(event.target.checked)}
        >

          {t("sprites.interface.flipRightToCreateLeftFacingFrames")}
        </Checkbox>
        <Typography.Text type="secondary">{t("sprites.interface.animationType")}</Typography.Text>
        <Select
          value={selectedState?.type ?? animationPreset}
          aria-label={t('sprites.interface.animationType')}
          options={[
            { value: 'fixed-direction', label: t("sprites.interface.fixedDirection") },
            { value: 'fixed-direction-movement', label: t("sprites.interface.fixedDirectionMovement") },
            { value: 'horizontal-directions', label: t("sprites.interface.horizontalDirections") },
            { value: 'horizontal-directions-movement', label: t("sprites.interface.horizontalDirectionsMovement") },
            { value: 'four-directions', label: t("sprites.interface.fourDirections") },
            { value: 'four-directions-movement', label: t("sprites.interface.fourDirectionsMovement") },
            { value: 'eight-directions', label: t('sprites.interface.eightDirections') },
            { value: 'eight-directions-movement', label: t('sprites.interface.eightDirectionsMovement') },
            { value: 'platformer-player', label: t("sprites.interface.platformerPlayer") },
            { value: 'cursor', label: t("sprites.interface.cursor") },
          ].filter(option => sourceFolder === 'ui' ? option.value === 'fixed-direction'
            : sourceFolder === 'sprites' || !option.value.endsWith('-movement'))}
          onChange={changeAnimationType}
        />
        <Divider style={{ margin: '2px 0' }} />
        <EditImageButton source={selectedSprite.path} origin={imageOrigin()} />
        {imageSize.width > 0 && (imageSize.width % frameWidth !== 0 || imageSize.height % frameHeight !== 0) && (
          <Typography.Text type="danger">{t('sprites.invalidGrid')}</Typography.Text>
        )}
        </>}
      </Flex>
      </Splitter.Panel>
      )}
    </ResourceEditorShell>
  );
};

export default SpriteEditor;
