import { fetchCachedProjectImages, loadCachedProjectResource } from '@/utils/projectAssetCache';
import { getSettingsSectionAttention } from '@/utils/editorAttention';
import { imageAssetFiles } from '../../../../../../shared/imageAssetIdentity';
import { authoredSpriteCanvasSize } from '../../../../../../shared/spriteIdentity';
import PointerSlider from '../../PointerSlider';
import { loadPaletteLibrary } from '../../resourceEditors/paletteLibrary';
import { WarningField } from '../../WarningIndicator';
import React, { useEffect, useRef, useState } from 'react';
import { Dropdown, Empty, Layout, Menu, Switch, Radio, Select, Typography, Button, Space, Input, message, Divider, Row, Col, Tooltip, Flex } from 'antd';
import { LoadingOutlined, PictureOutlined, SearchOutlined } from '@/components/common/EditorIcons';
import useAppContexts from '@/providers/contexts/AppContexts';
import { AntdToken } from '../../common/AntDToken';
import { getPaletteIndexZeroColor, loadPaletteTransparentImage } from '@/utils/paletteTransparency';
import { loadMappedFontPreview } from '@/utils/mappedFontPreview';
import { fontCharacterWidth, fontGlyphIndex, PREVIEW_FONTS, type PreviewFontId } from '@/utils/fontMetrics';
import { InputMapEditor } from '../../RightPanelGWSettings';
import cartridgeShell from '@/img/CartuchoGBASemFundo.png';
import cursorImage from '@/img/cursor.png';
import frameImage from '@/img/frame.png';
import { useI18n } from '@/i18n/I18n';
import BackgroundColorInput from '../../BackgroundColorInput';
import { PaletteSwatch, EmptyPaletteSlot } from '../../PaletteSwatch';
import DemoControlsEditor from './DemoControlsEditor';
import InputGroupsTable from './InputGroupsTable';
import TilesetAutoTileView from '../../TilesetAutoTileView';
import { loadAutoTileAssets } from '@/utils/autoTileAssets';
import { DEFAULT_DIALOGUE_PAUSE_ICON } from '@/utils/dialogueText';
import type { ISpriteSettings } from '@/providers/contexts/interfaces/ISpriteElement';

const { Sider, Content } = Layout;
const { Title, Paragraph } = Typography;

const demoFilterOptions = [
  { value: "", labelKey: "flow.disabled" },
  { value: "2xScaleHQ.glslp", labelKey: "settings.interface.doublesResolutionWithSmoothEdges" },
  { value: "4xScaleHQ.glslp", labelKey: "settings.interface.quadruplesResolutionWithSmoothEdges" },
  { value: "crt-aperture.glslp", labelKey: "settings.interface.crtLookWithApertureMaskEffect" },
  { value: "crt-beam", labelKey: "settings.interface.classicCrtBeamSimulation" },
  { value: "crt-caligari", labelKey: "settings.interface.stylizedCrtWithStrongContrast" },
  { value: "crt-easymode.glslp", labelKey: "settings.interface.lightweightCrtEffectFastPerformance" },
  { value: "crt-geom.glslp", labelKey: "settings.interface.crtWithCurvedScreenGeometry" },
  { value: "crt-lottes", labelKey: "settings.interface.accurateCrtScanlinesAndMask" },
  { value: "crt-mattias.glslp", labelKey: "settings.interface.softCrtEffectWithBalancedFidelity" },
  { value: "crt-yeetron", labelKey: "settings.interface.experimentalCrtWithVividColors" },
  { value: "crt-zfast", labelKey: "settings.interface.fastCrtShaderOptimizedForSpeed" },
  { value: "sabr", labelKey: "settings.interface.pixelSmoothingUsingSabrAlgorithm" },
  { value: "bicubic", labelKey: "settings.interface.bicubicScalingForGeneralSmoothing" },
  { value: "mix-frames", labelKey: "settings.interface.frameBlendingForSmootherMotion" }
];

const demoFilterPreviewStyles: Record<string, { filter?: string; overlay?: string; ghost?: boolean }> = {
  "2xScaleHQ.glslp": { filter: 'contrast(1.12) saturate(1.12)' },
  "4xScaleHQ.glslp": { filter: 'contrast(1.08) saturate(1.08) blur(.2px)' },
  "crt-aperture.glslp": { filter: 'contrast(1.2) saturate(1.2)', overlay: 'repeating-linear-gradient(90deg, #0005 0 1px, transparent 1px 3px), repeating-linear-gradient(0deg, #0005 0 1px, transparent 1px 3px)' },
  "crt-beam": { filter: 'contrast(1.35) brightness(.88) saturate(1.15)', overlay: 'repeating-linear-gradient(0deg, #06102099 0 1px, transparent 1px 3px)' },
  "crt-caligari": { filter: 'contrast(1.65) saturate(1.4) brightness(.9)', overlay: 'radial-gradient(ellipse, transparent 45%, #050714bb 100%), repeating-linear-gradient(0deg, #0005 0 1px, transparent 1px 3px)' },
  "crt-easymode.glslp": { filter: 'contrast(1.15) saturate(1.15)', overlay: 'repeating-linear-gradient(0deg, #0003 0 1px, transparent 1px 3px)' },
  "crt-geom.glslp": { filter: 'contrast(1.25) saturate(1.15)', overlay: 'radial-gradient(ellipse, transparent 58%, #050714cc 100%), repeating-linear-gradient(0deg, #0004 0 1px, transparent 1px 3px)' },
  "crt-lottes": { filter: 'contrast(1.35) saturate(1.25)', overlay: 'repeating-linear-gradient(0deg, #0007 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, #00102266 0 1px, transparent 1px 4px)' },
  "crt-mattias.glslp": { filter: 'contrast(1.12) saturate(1.1) blur(.25px)', overlay: 'repeating-linear-gradient(0deg, #0004 0 1px, transparent 1px 4px)' },
  "crt-yeetron": { filter: 'contrast(1.35) saturate(1.8) hue-rotate(-8deg)', overlay: 'repeating-linear-gradient(0deg, #0005 0 1px, transparent 1px 3px)' },
  "crt-zfast": { filter: 'contrast(1.2) saturate(1.15)', overlay: 'repeating-linear-gradient(0deg, #0005 0 1px, transparent 1px 4px)' },
  sabr: { filter: 'contrast(1.2) saturate(1.1)' },
  bicubic: { filter: 'blur(.35px) saturate(1.05)' },
  "mix-frames": { ghost: true },
};

const renderDemoFilterPreview = (value: string) => {
  const style = demoFilterPreviewStyles[value] ?? {};
  return <span aria-hidden="true" style={{ position: 'relative', display: 'inline-flex', flex: '0 0 72px', width: 72, height: 40, overflow: 'hidden', borderRadius: 4, border: '1px solid #ffffff35', background: '#18233a' }}>
    {style.ghost && <span style={{ position: 'absolute', inset: 0, transform: 'translateX(-3px)', opacity: .38, background: 'linear-gradient(90deg, transparent 35%, #ff6480 35% 61%, transparent 61%)' }} />}
    <span style={{ position: 'absolute', inset: 0, filter: style.filter, background: 'linear-gradient(#4bb8e8 0 58%, #466eb3 58% 100%)' }}>
      <span style={{ position: 'absolute', width: 13, height: 13, borderRadius: '50%', left: 9, top: 6, background: '#ffe57a' }} />
      <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 17, background: 'linear-gradient(135deg, transparent 0 18%, #52a76a 18% 51%, transparent 51%), linear-gradient(45deg, #347b58 0 43%, transparent 43%)' }} />
      <span style={{ position: 'absolute', left: 43, bottom: 7, width: 15, height: 18, background: '#bd5b67', boxShadow: 'inset 3px 0 #e9a56a, inset -3px 0 #813e63' }} />
      <span style={{ position: 'absolute', left: 47, bottom: 11, width: 3, height: 3, background: '#f5e6a4', boxShadow: '6px 0 #f5e6a4' }} />
    </span>
    {style.overlay && <span style={{ position: 'absolute', inset: 0, background: style.overlay }} />}
  </span>;
};

const contentStyle: React.CSSProperties = {
  height: 'calc(100vh - 42px)',
  paddingTop: 20, 
  paddingInline: 20,
  overflowY: 'auto',
  scrollbarWidth: 'thin', 
  scrollbarGutter: 'stable',  
};

const siderStyle: React.CSSProperties = {
  // overflow: 'auto',
  // height: 'calc(100vh - 70px)',
  padding: 20,
  position: 'sticky',
  insetInlineStart: 0,
  top: 0,
  scrollbarWidth: 'thin',
  scrollbarGutter: 'stable',
};

const Settings: React.FC = () => {
  const { settings, setSettings, scenes, setScenes, palettes, project, setProject, settingUtils, setSettingUtils, userSettings, setUserSettings, spriteResources } = useAppContexts();
  const { t } = useI18n();

  const projectOptionsRef = useRef<HTMLDivElement | null>(null);
  const colorOptionsRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const demoRef = useRef<HTMLDivElement | null>(null);
  const autoTilesRef = useRef<HTMLDivElement | null>(null);
  const uiElementsRef = useRef<HTMLDivElement | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);

  const [contentFilter, setContentFilter] = useState<string>('');
  const [cartridgePreview, setCartridgePreview] = useState<string | null>(null);
  const [selectingCartridgeImage, setSelectingCartridgeImage] = useState(false);
  const [cartridgeHover, setCartridgeHover] = useState(false);
  const [cartridgeAssets, setCartridgeAssets] = useState<Array<{ id: string; name: string; source: string }>>([]);
  const [uiImages, setUiImages] = useState<{ id: string; name: string; path: string }[]>([]);

  const [pauseImageIds, setPauseImageIds] = useState<Set<string>>(new Set());
  const [fontImages, setFontImages] = useState<{ id: string; name: string; path: string }[]>([]);

  const [commonFontImages, setCommonFontImages] = useState<Record<string, string>>({});
  const [fontPreviewImages, setFontPreviewImages] = useState<Record<string, string>>({});
  const [fontPaletteColors, setFontPaletteColors] = useState<Record<string, string>>({});
  const [assetReloadVersion, setAssetReloadVersion] = useState(0);
  const [autoTileAssets, setAutoTileAssets] = useState<Array<{ id: string; name: string }>>([]);
  useEffect(() => {
    const reload = () => setAssetReloadVersion(version => version + 1);
    const rename_reload = (event: Event) => { const detail = (event as CustomEvent).detail; if (['ui', 'fonts', 'cartridge'].includes(detail.asset.folder)) reload(); };
    window.addEventListener('gba-studio:image-renamed', rename_reload);
    window.addEventListener('gba-studio:assets-reloaded', reload);
    return () => { window.removeEventListener('gba-studio:image-renamed', rename_reload); window.removeEventListener('gba-studio:assets-reloaded', reload); };
  }, []);
  useEffect(() => {
    let cancelled = false;
    const assetScope = settingUtils?.projectPathFile ?? settingUtils?.localImagePath ?? '';
    if (!assetScope) {
      setAutoTileAssets([]);
      return () => { cancelled = true; };
    }
    loadAutoTileAssets(assetScope).then(assets => {
      if (!cancelled) setAutoTileAssets(assets.map(asset => ({ id: asset.id, name: asset.name })));
    }).catch(error => {
      console.error('Error loading project autotiles:', error);
      if (!cancelled) setAutoTileAssets([]);
    });
    return () => { cancelled = true; };
  }, [settingUtils?.projectPathFile, settingUtils?.localImagePath, assetReloadVersion]);
  useEffect(() => {
    let mounted = true;
    if (!project?.cartridgeImage) {
      setCartridgePreview(null);
      return () => { mounted = false; };
    }
    void loadCachedProjectResource<string | null>(settingUtils.projectPathFile ?? '', `cartridge:${project.cartridgeImage}`, () => window.electronAPI.getCartridgeImage(null, project.cartridgeImage)).then((source: string | null) => {
      if (mounted) setCartridgePreview(source);
    }).catch(() => { if (mounted) setCartridgePreview(null); });
    return () => { mounted = false; };
  }, [project?.cartridgeImage, settingUtils.projectPathFile, assetReloadVersion]);
  useEffect(() => {
    let mounted = true;
    setFontImages([]);
    setFontPreviewImages({});
    void fetchCachedProjectImages('ui', settingUtils.projectPathFile ?? settingUtils.localImagePath ?? '').then((response: any) => {
      if (!mounted || response?.status !== 'success') return;
      const images = imageAssetFiles(response);
      setUiImages(images);

      void Promise.all(images.map(async image => {
        const decoded = await loadPaletteTransparentImage(image.path);
        return decoded?.width === 16 && decoded.height === 16 ? image.id : null;
      })).then(ids => { if (mounted) setPauseImageIds(new Set(ids.filter(id => id !== null))); });
    }).catch(() => { if (mounted) setUiImages([]); });
    void fetchCachedProjectImages('fonts', settingUtils.projectPathFile ?? settingUtils.localImagePath ?? '').then((response: any) => {
      if (!mounted || response?.status !== 'success') return;
      const images = imageAssetFiles(response);
      setFontImages(images);

    }).catch(() => { if (mounted) setFontImages([]); });
    void fetchCachedProjectImages('cartridge', settingUtils.projectPathFile ?? settingUtils.localImagePath ?? '').then(async (response: any) => {
      if (!mounted || response?.status !== 'success') return;
      const assets = await Promise.all(imageAssetFiles(response).map(async asset => ({
        id: asset.id, name: asset.name,
        source: await loadCachedProjectResource<string | null>(settingUtils.projectPathFile ?? '', `cartridge:${asset.id}`, () => window.electronAPI.getCartridgeImage(null, asset.id)).catch(() => null),
      })));
      if (mounted) setCartridgeAssets(assets.filter(asset => Boolean(asset.source)) as Array<{ id: string; name: string; source: string }>);
    }).catch(() => { if (mounted) setCartridgeAssets([]); });
    void loadCachedProjectResource<Record<string, string>>(settingUtils.projectPathFile ?? settingUtils.localImagePath ?? '', 'common-fonts', () => window.electronAPI.getCommonFontImages()).then(response => {
      if (mounted && response) setCommonFontImages(response);
    }).catch(() => undefined);
    return () => { mounted = false; };
  }, [assetReloadVersion, settingUtils.projectPathFile, settingUtils.localImagePath]);
  useEffect(() => {
    let mounted = true;
    const sources = [
      ...Object.entries(commonFontImages).map(([name, source]) => [name, source] as const),
      ...fontImages.map(image => [`custom:${image.name}`, image.path] as const),
    ];
    if (!sources.length) {
      setFontPreviewImages({});
      return () => { mounted = false; };
    }

    void Promise.all(sources.map(async ([key, source]) => {
      const canvas = await loadMappedFontPreview(source);
      return [key, canvas?.toDataURL('image/png')] as const;
    })).then(results => {
      if (!mounted) return;
      const previews = results.filter((entry): entry is readonly [string, string] => typeof entry[1] === 'string' && entry[1].length > 0);
      setFontPreviewImages(Object.fromEntries(previews));
    });

    return () => { mounted = false; };
  }, [commonFontImages, fontImages]);
  useEffect(() => {
    let mounted = true;
    const sources = [
      ...Object.entries(commonFontImages).map(([name, source]) => [name, source] as const),
      ...fontImages.map(image => [`custom:${image.name}`, image.path] as const),
    ];
    void Promise.all(sources.map(async ([key, source]) => [key, await getPaletteIndexZeroColor(source)] as const)).then(results => {
      if (mounted) setFontPaletteColors(Object.fromEntries(results.filter(([, color]) => Boolean(color)) as Array<[string, string]>));
    });
    return () => { mounted = false; };
  }, [commonFontImages, fontImages]);
  const sectionAttention = getSettingsSectionAttention(settings, palettes.palettes.length ? palettes.palettes : loadPaletteLibrary());
  const sections = [
    { key: 'project-options', label: t('settings.projectOptions'), searchText: [t('settings.projectTitle'), t('settings.author'), t('settings.cartridgeCover'), t('settings.webCartridgeIntro')] },
    { key: 'auto-tiles', label: t('tiles.viewAutoTiles'), searchText: [t('tiles.projectAutoTileDescription')] },
    { key: 'color-options', label: t('settings.interface.colorOptions'), searchText: [
      t('settings.interface.paletteOptions'), t('settings.interface.fadeOptions'), t('backgroundColor.options'),
      t('settings.interface.chooseAnAvailablePaletteForEachOf'), t('settings.interface.chooseTheColorUsedByTheFade'), t('backgroundColor.help'),
    ] },
    { key: 'controls', label: t('controls.title'), searchText: [t('settings.interface.controlsHelp')] },
    { key: 'ui-elements', label: t('settings.interface.uiElements'), searchText: [t('settings.interface.fonts'), t('settings.interface.uiHelp')] },
    { key: 'demo', label: t('settings.demoConfiguration'), searchText: [t('settings.interface.demoSearch')] },
  ];
  const query = contentFilter.trim().toLowerCase();
  const visibleSections = sections.filter(({ label, searchText }) => [label, ...searchText].join(' ').toLowerCase().includes(query));
  const noMatchingSections = visibleSections.length === 0;
  const visibleSectionKeys = new Set(visibleSections.map(section => section.key));
  const menuItems = visibleSections.map(({ key, label }) => ({
    key,
    style: { paddingInlineEnd: 8 },
    label: <WarningField overlay warning={Boolean(sectionAttention[key])} message={t('events.hierarchyWarning')}>{label}</WarningField>,
  }));

  const uiImageOptions = uiImages.map(image => ({
    value: image.id,
    title: image.name,
    label: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><img src={image.path} alt="" style={{ width: 48, height: 48, objectFit: 'contain', imageRendering: 'pixelated' }} />{image.name}</span>,
  }));
  const pauseImageOptions = uiImageOptions.filter(option => {
    const sprite = (spriteResources as ISpriteSettings[] | undefined)?.find(item =>
      item.sourceFolder === 'ui' && !item._deleted && item.filename === option.title);
    const canvas = authoredSpriteCanvasSize(sprite);
    return canvas ? canvas.width === 16 && canvas.height === 16 : pauseImageIds.has(option.value);
  });
  const renderUiImageValue = (value: string | null | undefined, defaultImage: string, label: string) => {
    return <img src={value ? uiImages.find(image => image.id === value || image.name === value)?.path ?? '' : defaultImage} alt={value || t('settings.interface.defaultAsset', { name: label })} style={{ display: 'block', width: 64, height: 64, objectFit: 'contain', imageRendering: 'pixelated', opacity: value ? 1 : 0.45 }} />;
  };

  const renderUiImagePicker = (value: string | null | undefined, onChange: (nextValue: string | null) => void, label: string, defaultImage: string, options = uiImageOptions) => (
    <Dropdown
      trigger={['click']}
      menu={{
        items: [
          { key: '__default', label: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><img src={defaultImage} alt="" style={{ width: 48, height: 48, objectFit: 'contain', imageRendering: 'pixelated', opacity: 0.45 }} />{t("settings.interface.useDefaultImage")}</span> },
          ...options.map(option => ({ key: String(option.value), label: option.label })),
        ],
        onClick: ({ key }) => onChange(key === '__default' ? null : key),
      }}
    >
      <Button aria-label={t('settings.interface.selectAsset', { name: label })} style={{ width: 64, height: 64, minWidth: 64, padding: 0, background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {renderUiImageValue(value, defaultImage, label)}
      </Button>
    </Dropdown>
  );

  const renderMappedFont = (image: string, font: PreviewFontId, text: string, availableWidth = 104, availableHeight = 48) => {
    if (!image) return null;
    const metrics = PREVIEW_FONTS[font];
    const textWidth = Array.from(text).reduce((total, character) => total + fontCharacterWidth(font, character), 0);
    const scale = Math.max(1, Math.min(4, availableWidth / Math.max(1, textWidth), availableHeight / metrics.glyphHeight));
    const scaledHeight = metrics.glyphHeight * scale;
    return <span dir="ltr" aria-label={text} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', overflow: 'hidden', lineHeight: 0 }}>
      <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'nowrap', width: 'max-content', maxWidth: '100%', marginInline: 'auto' }}>
      {Array.from(text).map((character, index) => {
        // Butano's mapped font sheets are vertical strips: the first glyph
        // is "!", followed by ASCII and the optional mapped accents.
        const glyph = fontGlyphIndex(character);
        const scaledGlyphWidth = fontCharacterWidth(font, character) * scale;
        const scaledCellWidth = metrics.glyphWidth * scale;
        return <span key={`${character}-${index}`} style={{ width: scaledGlyphWidth, height: scaledHeight, flex: `0 0 ${scaledGlyphWidth}px`, backgroundImage: glyph < 0 ? undefined : `url(${image})`, backgroundRepeat: 'no-repeat', backgroundSize: `${scaledCellWidth}px auto`, backgroundPosition: `0 ${-glyph * scaledHeight}px`, imageRendering: 'pixelated' }} />;
      })}
      </span>
    </span>;
  };
  const fontImageOptions = (font: PreviewFontId) => fontImages.map(image => ({
    value: image.id,
    label: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 32 }}><span style={{ width: 64, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: fontPaletteColors[`custom:${image.name}`] ?? 'transparent', borderRadius: 4, overflow: 'hidden' }}>{renderMappedFont(fontPreviewImages[`custom:${image.name}`] ?? image.path, font, 'abc', 56, 24)}</span>{image.name}</span>,
  }));
  const renderFontPicker = (value: string | null | undefined, onChange: (nextValue: string | null) => void, label: string, font: PreviewFontId, previewText: string) => {
    const selectedImage = fontImages.find(image => image.id === value || image.name === value);
    const defaultImage = PREVIEW_FONTS[font].image;
    const image = value
      ? fontPreviewImages[`custom:${selectedImage?.name}`] ?? selectedImage?.path ?? ''
      : fontPreviewImages[defaultImage] ?? '';
    return <Dropdown
      trigger={['click']}
      menu={{ items: [{ key: '__default', label: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 32 }}><span style={{ width: 64, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: fontPaletteColors[defaultImage] ?? 'transparent', borderRadius: 4, overflow: 'hidden', opacity: 0.45 }}>{renderMappedFont(fontPreviewImages[defaultImage] ?? '', font, 'abc', 56, 24)}</span>{t("settings.interface.useCommonDefault")}</span> }, ...fontImageOptions(font).map(option => ({ key: String(option.value), label: option.label }))], onClick: ({ key }) => onChange(key === '__default' ? null : key) }}
    >
      <Button aria-label={t('settings.interface.selectAsset', { name: label })} style={{ width: 118, height: 72, minWidth: 118, minHeight: 72, maxHeight: 72, boxSizing: 'border-box', padding: 2, borderRadius: 6, lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <span style={{ display: 'flex', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', opacity: value ? 1 : 0.45 }}>{renderMappedFont(image, font, previewText)}</span>
      </Button>
    </Dropdown>;
  };

  const { token } = AntdToken();
  const handleMenuClick = (e: any) => {
    const key = e.key as string;
    const map: Record<string, React.RefObject<HTMLDivElement | null>> = {
      'color-options': colorOptionsRef,
      controls: controlsRef,
      demo: demoRef,
      'ui-elements': uiElementsRef,
      'auto-tiles': autoTilesRef,
      'project-options': projectOptionsRef,
    };

    const target = map[key];
    if (target?.current && contentScrollRef.current) {
      const container = contentScrollRef.current;
      const targetTop = target.current.offsetTop;
      container.scrollTo({ top: targetTop, behavior: 'smooth' });
    }

    setContentFilter('');
  };

  const markUnsaved = (patch: any) => {
    const next = { ...(settings || {}), ...patch, _saved: false };
    setSettings(next);
  };

  const setCartridgeImage = (filename: string | null, preview: string | null) => {
    setCartridgePreview(preview);
    setProject(previous => previous ? { ...previous, cartridgeImage: filename, _saved: false } : previous);
  };

  const pickCartridgeImage = async () => {
    setSelectingCartridgeImage(true);
    try {
      const result = await window.electronAPI.selectCartridgeImage();
      if (result?.status === 'success') {
        setCartridgeImage(result.id ?? result.filename, result.dataUrl);
        setCartridgeAssets(previous => [...previous.filter(asset => asset.name !== result.filename), { id: result.id ?? result.filename, name: result.filename, source: result.dataUrl }]);
      }
    } catch {
      message.error(t('settings.cartridgeImageError'));
    } finally {
      setSelectingCartridgeImage(false);
    }
  };

  const cartridgeMenuItems = [
    { key: '__default', label: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><PictureOutlined />{t('settings.useDefaultImage')}</span> },
    { type: 'divider' as const },
    ...cartridgeAssets.map(asset => ({
      key: asset.id,
      label: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><img src={asset.source} alt="" style={{ width: 48, height: 26, objectFit: 'cover', borderRadius: 3 }} />{asset.name}</span>,
    })),
    { type: 'divider' as const },
    { key: '__add', icon: <PictureOutlined />, label: t('settings.addCartridgeImage') },
  ];

  const handleCartridgeMenuClick = ({ key }: { key: string }) => {
    if (key === '__default') {
      setCartridgeImage(null, null);
      return;
    }
    if (key === '__add') {
      void pickCartridgeImage();
      return;
    }
    const selected = cartridgeAssets.find(asset => asset.id === key);
    if (selected) setCartridgeImage(selected.id, selected.source);
  };

  const cartridgePreviewContent = (
    <>
      {cartridgePreview
        ? <img src={cartridgePreview} alt="" draggable={false} style={{ width: '100%', height: '100%', display: 'block', objectFit: 'cover', objectPosition: 'center' }} />
        : <span style={{ display: 'flex', width: '100%', height: '100%', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, lineHeight: 1.2, color: token.colorTextSecondary }}>
            {!selectingCartridgeImage && <><PictureOutlined /><span>{t('settings.cartridgePlaceholder')}</span></>}
          </span>}
      {cartridgePreview && cartridgeHover && !selectingCartridgeImage && <span style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, lineHeight: 1.2, color: '#fff', background: 'rgba(0,0,0,.58)', pointerEvents: 'none' }}><PictureOutlined style={{ fontSize: 20 }} /><span>{t('settings.replaceCartridgeImage')}</span></span>}
      {selectingCartridgeImage && <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}><LoadingOutlined spin style={{ fontSize: 24, color: token.colorPrimary }} /></span>}
    </>
  );

  const cartridgePickerButton = (
    <Button
      type="text"
      aria-label={t('settings.selectCartridgeImage')}
      onMouseEnter={() => setCartridgeHover(true)}
      onMouseLeave={() => setCartridgeHover(false)}
      onClick={cartridgeAssets.length === 0 ? () => { void pickCartridgeImage(); } : undefined}
      style={{ position: 'absolute', left: '14.41%', top: '23.91%', width: '72.03%', height: '63.04%', padding: 0, minWidth: 0, border: 0, borderRadius: 0, overflow: 'hidden', background: 'transparent', boxShadow: 'none' }}
    >
      {cartridgePreviewContent}
    </Button>
  );

  const removeAutoTileSlot = (removedIndex: number, slots: any[]) => {
    setSettings((previous: any) => ({ ...previous, autoTileSlots: slots, _saved: false }));
    setScenes((previous: any[]) => previous.map(scene => {
      if (!scene.backgrounds?.some((layer: any) => layer.autoTileMap)) return scene;
      return {
        ...scene,
        backgrounds: scene.backgrounds.map((layer: any) => layer.autoTileMap
          ? { ...layer, autoTileMap: layer.autoTileMap.map((row: number[]) => row.map(slotIndex => slotIndex === removedIndex ? -1 : slotIndex > removedIndex ? slotIndex - 1 : slotIndex)) }
          : layer),
        _saved: false,
      };
    }));
    setSettingUtils((previous: any) => {
      const selection = previous.selectedAutoTileSlot;
      if (!selection) return previous;
      if (selection.slotIndex === removedIndex) return { ...previous, selectedAutoTileSlot: null };
      return selection.slotIndex > removedIndex
        ? { ...previous, selectedAutoTileSlot: { ...selection, slotIndex: selection.slotIndex - 1 } }
        : previous;
    });
  };

  return (
    <Layout hasSider >
      <Sider style={{ ...siderStyle, backgroundColor: token.colorBgLayout }}>
        <Content style={{ borderRadius: token.borderRadius, overflowY: 'auto', maxHeight: 'calc(100vh - 96px)', boxShadow: token.boxShadow }}>
          <div style={{ backgroundColor: token.colorBgElevated, padding: 6 }}>
            <Tooltip title={t("settings.interface.filterSettingsBySectionNameOrDescription")}>
              <Input
                placeholder={t("settings.interface.filterContent")}
                aria-label={t("settings.interface.filterContent")}
                prefix={<SearchOutlined aria-hidden="true" />}
                allowClear
                value={contentFilter}
                onChange={event => setContentFilter(event.target.value)}
              />
            </Tooltip>
          </div>
          <Menu
            mode="inline"
            inlineIndent={8}
            selectable={false}
            onClick={handleMenuClick}
            items={menuItems}
            style={{ background: token.colorBgElevated, border: 0 }}
          />
        </Content>
      </Sider>

      <Content ref={contentScrollRef} style={{ ...contentStyle, paddingBottom: noMatchingSections ? contentStyle.paddingTop : undefined, scrollbarColor: token.colorBgMask + ' transparent' }}>
        <Content style={{ position: 'sticky', height: noMatchingSections ? '100%' : undefined }}>
          {noMatchingSections && (
            <Content style={{ height: '50%', display: 'grid', placeItems: 'center', padding: 16, borderRadius: token.borderRadius, background: token.colorBgElevated, boxShadow: token.boxShadow }}>
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('common.noItems')} />
            </Content>
          )}
          {visibleSectionKeys.has('project-options') && (
            <Content ref={projectOptionsRef} style={{ padding: 16, borderRadius: token.borderRadius, background: token.colorBgElevated, boxShadow: token.boxShadow, marginBottom: 16 }}>
              <Title level={4}>{t('settings.projectOptions')}</Title>
              <Paragraph>{t('settings.projectOptionsDescription')}</Paragraph>
              <Row gutter={[20, 20]} align="middle">
                <Col xs={24} md={12}>
                  <Space direction="vertical" style={{ width: '100%' }}>
                    <Typography.Text>{t('settings.projectTitle')}</Typography.Text>
                    <Input
                      aria-label={t('settings.projectTitle')}
                      value={project?.name ?? ''}
                      onChange={event => setProject(previous => previous ? { ...previous, name: event.target.value, _saved: false } : previous)}
                    />
                    <Typography.Text>{t('settings.author')}</Typography.Text>
                    <Input
                      aria-label={t('settings.author')}
                      value={project?.author ?? ''}
                      onChange={event => setProject(previous => previous ? { ...previous, author: event.target.value, _saved: false } : previous)}
                    />
                  </Space>
                </Col>
                <Col xs={24} md={12}>
                  <Space direction="vertical" size={8}>
                    <Flex align="center" gap={12} wrap>
                      <Typography.Text>{t('settings.cartridgeCover')}</Typography.Text>
                    </Flex>
                    <div style={{ position: 'relative', width: 'min(100%, 236px)', aspectRatio: '236 / 138', lineHeight: 0 }}>
                      {cartridgeAssets.length > 0
                        ? <Dropdown trigger={['click']} menu={{ items: cartridgeMenuItems, onClick: handleCartridgeMenuClick }}>{cartridgePickerButton}</Dropdown>
                        : cartridgePickerButton}
                      <img src={cartridgeShell} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
                    </div>
                    <Typography.Text type="secondary" style={{ maxWidth: 300 }}>{t('settings.cartridgeCoverHint')}</Typography.Text>
                    <Flex align="center" gap={6}>
                      <Switch size="small" aria-label={t('settings.webCartridgeIntro')} checked={project?.webCartridgeIntro !== false}
                        onChange={webCartridgeIntro => setProject(previous => previous ? { ...previous, webCartridgeIntro, _saved: false } : previous)} />
                      <Typography.Text>{t('settings.webCartridgeIntro')}</Typography.Text>
                    </Flex>
                  </Space>
                </Col>
              </Row>
            </Content>
          )}
          {visibleSectionKeys.has('auto-tiles') && (
            <Content ref={autoTilesRef} style={{ padding: 16, borderRadius: token.borderRadius, background: token.colorBgElevated, boxShadow: token.boxShadow, marginBottom: 16 }}>
              <Title level={4}>{t('tiles.viewAutoTiles')}</Title>
              <Paragraph>{t('tiles.projectAutoTileDescription')}</Paragraph>
              <TilesetAutoTileView
                inlineConfiguration
                slots={settings?.autoTileSlots ?? []}
                autoTiles={autoTileAssets}
                defaultAutoTileId={autoTileAssets[0]?.id}
                onChange={slots => setSettings((previous: any) => ({ ...previous, autoTileSlots: slots, _saved: false }))}
                onRemoveSlot={removeAutoTileSlot}
                zoom={100}
                tilesetViews={userSettings?.tilesetViews ?? {}}
                onUpdateSourceView={(id, patch) => setUserSettings((previous: any) => ({
                  ...previous,
                  _saved: false,
                  tilesetViews: {
                    ...previous.tilesetViews,
                    [id]: { ...(previous.tilesetViews?.[id] ?? { cellSize: 8, zoom: 100, showGrid: true }), ...patch },
                  },
                }))}
                assetReloadVersion={assetReloadVersion}
              />
            </Content>
          )}
          {visibleSectionKeys.has('color-options') && <Content ref={colorOptionsRef} style={{ padding: 16, borderRadius: token.borderRadius, background: token.colorBgElevated, boxShadow: token.boxShadow, marginBottom: 16 }}>
            <Title level={4}>{t("settings.interface.colorOptions")}</Title>
            <Row gutter={[32, 24]}>
            <Col xs={24} lg={8}>
              <Title level={5} style={{ marginTop: 0 }}>{t("settings.interface.fadeOptions")}</Title>
              <Paragraph>{t("settings.interface.chooseTheColorUsedByTheFade")}</Paragraph>
              <Tooltip title={(settings?.fadeDirection ?? 0) === 1 ? t("settings.interface.fadeToBlack") : t("settings.interface.fadeToWhite")}><Select
                aria-label={t("settings.interface.fadeColor")} className="palette-slot-select" suffixIcon={null}
                value={settings?.fadeDirection ?? 0}
                onChange={value => markUnsaved({ fadeDirection: value })}
                style={{ width: 48, height: 48 }} popupMatchSelectWidth={240}
                labelRender={() => <span aria-hidden="true" style={{ display: 'block', width: 26, height: 26, background: (settings?.fadeDirection ?? 0) === 1 ? '#000000' : '#ffffff' }} />}
                options={([{ value: 0, name: 'Fade to white', color: '#ffffff' }, { value: 1, name: 'Fade to black', color: '#000000' }]).map(({ value, name, color }) => ({
                  value,
                  label: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <span aria-hidden="true" style={{ display: 'block', flexShrink: 0, width: 18, height: 18, borderRadius: 3, border: '1px solid #888', background: color }} />
                    <span>{name}</span>
                  </span>,
                }))}
              /></Tooltip>
            </Col>
            <Col xs={24} lg={8}>
            <Title level={5} style={{ marginTop: 0 }}>{t('backgroundColor.options')}</Title>
            <Paragraph>{t('backgroundColor.help')}</Paragraph>
            <BackgroundColorInput square mode={settings?.backgroundColorMode ?? 'white'} color={settings?.backgroundColor ?? '#000000'}
              onChange={({ mode, color }) => markUnsaved({ backgroundColorMode: mode, backgroundColor: color })} />
            </Col>
            <Col xs={24} lg={8}>
            <Title level={5} style={{ marginTop: 0 }}>{t("settings.interface.paletteOptions")}</Title>
            <Paragraph>{t("settings.interface.chooseAnAvailablePaletteForEachOf")}</Paragraph>
            <div data-testid="settings-palette-alignment" style={{ display: 'flex', justifyContent: 'flex-start' }}>
            <div data-testid="settings-palette-slots" dir="ltr" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 48px)', gap: 8 }}>
              {Array.from({ length: 16 }, (_, index) => {
                const paletteIds = settings?.colorPaletteIds ?? Array<string | null | undefined>(16).fill(undefined);
                const availablePalettes = palettes?.palettes?.length ? palettes.palettes : loadPaletteLibrary();
                const missingPalette = Boolean(paletteIds[index] && !availablePalettes.some(palette => palette.id === paletteIds[index]));
                const selected = availablePalettes.find(palette => palette.id === paletteIds[index]);
                const label = `${t('events.defaultPalettes.slot')} ${index}`;
                return <WarningField key={index} warning={missingPalette} message={t('settings.missingPalette', { id: paletteIds[index] ?? '' })}><Tooltip title={`${label}: ${selected?.name ?? t('events.defaultPalettes.empty')}`}>
                  <Select status={missingPalette ? 'warning' : undefined} className="palette-slot-select" aria-label={label} value={paletteIds[index] ?? '__empty__'} suffixIcon={null}
                    labelRender={() => selected ? <PaletteSwatch colors={selected.colors} /> : <EmptyPaletteSlot index={index} />}
                    onChange={value => { const next = [...paletteIds]; next[index] = value === '__empty__' ? null : value; markUnsaved({ colorPaletteIds: next }); }}
                    style={{ width: 48, height: 48 }} popupMatchSelectWidth={240}
                    options={[{ value: '__empty__', label: t('events.defaultPalettes.empty'), title: '' }, ...availablePalettes.map(palette => ({ value: palette.id, label: <PaletteSwatch colors={palette.colors} />, title: palette.name }))]}
                    optionRender={option => <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{option.label}{option.data.title}</span>} />
                </Tooltip></WarningField>;
              })}
            </div>
            </div>
            </Col>
            </Row>
          </Content>}
          {visibleSectionKeys.has('controls') && (
            <Content ref={controlsRef} style={{ padding: 16, borderRadius: token.borderRadius, background: token.colorBgElevated, boxShadow: token.boxShadow, marginBottom: 16 }}>
              <Title level={4}>{t("controls.title")}</Title>
              <Paragraph>{t("settings.interface.settingOfTheValuesButtonsToMap")}</Paragraph>
              <Flex gap={32} align="start" wrap>
                <div style={{ flex: '0 1 360px', minWidth: 280, maxWidth: '100%' }}>
                  <InputMapEditor settings={settings} setSettings={setSettings} />
                </div>
                <div style={{ flex: '1 1 440px', minWidth: 0 }}>
                  <InputGroupsTable value={settings.inputGroups} onChange={inputGroups => markUnsaved({ inputGroups })} />
                </div>
              </Flex>
            </Content>
          )}
          {visibleSectionKeys.has('ui-elements') && (
            <Content ref={uiElementsRef} style={{ padding: 16, borderRadius: token.borderRadius, background: token.colorBgElevated, boxShadow: token.boxShadow, marginBottom: 16 }}>
              <Title level={4}>{t("settings.interface.uiElements")}</Title>
              <Title level={5}>UI</Title>
              <Paragraph>{t("settings.interface.selectTheImagesUsedByDialogueBoxes")}</Paragraph>
              <Flex align="flex-start" gap={16} wrap="wrap">
                <Space direction="vertical" style={{ width: 240, maxWidth: '100%' }}>
                  <Typography.Text>{t("settings.interface.cursorImage")}</Typography.Text>
                  {renderUiImagePicker(settings?.uiCursorImage, value => markUnsaved({ uiCursorImage: value }), t('settings.interface.cursorImage'), cursorImage)}
                  <Typography.Text type="secondary">{t('settings.uiCursorSize')}</Typography.Text>
                </Space>
                <Space direction="vertical" style={{ width: 300, maxWidth: '100%' }}>
                  <Typography.Text>{t("settings.interface.frameImage")}</Typography.Text>
                  {renderUiImagePicker(settings?.uiFrameImage, value => markUnsaved({ uiFrameImage: value }), t('settings.interface.frameImage'), frameImage)}
                  <Typography.Text type="secondary">{t('settings.uiFrameSize')}</Typography.Text>
                </Space>
                <Space direction="vertical" style={{ width: 240, maxWidth: '100%' }}>
                  <Typography.Text>{t('settings.dialoguePauseImage')}</Typography.Text>
                  {renderUiImagePicker(settings?.uiDialoguePauseImage, value => markUnsaved({ uiDialoguePauseImage: value }), t('settings.dialoguePauseImage'), DEFAULT_DIALOGUE_PAUSE_ICON, pauseImageOptions)}
                  <Typography.Text type="secondary">{t('settings.dialoguePauseImageSize')}</Typography.Text>
                </Space>
              </Flex>
              <Divider />
              <Title level={5}>{t("settings.interface.fonts")}</Title>
              <Paragraph>{t('settings.fontSourcesHelp')}</Paragraph>
              <Flex align="flex-start" gap={16} wrap="wrap">
                <Space direction="vertical" align="center"><Typography.Text>{t("settings.interface.fontS")}</Typography.Text>{renderFontPicker(settings?.font8x8Image, value => markUnsaved({ font8x8Image: value }), t('settings.interface.fontS'), 'fixed8x8', '8x8')}</Space>
                <Space direction="vertical" align="center"><Typography.Text>{t("settings.interface.fontM")}</Typography.Text>{renderFontPicker(settings?.font8x16Image, value => markUnsaved({ font8x16Image: value }), t('settings.interface.fontM'), 'fixed8x16', '8x16')}</Space>
                <Space direction="vertical" align="center"><Typography.Text>{t("settings.interface.fontSVariables")}</Typography.Text>{renderFontPicker(settings?.font8x8VariablesImage, value => markUnsaved({ font8x8VariablesImage: value }), t('settings.interface.fontSVariables'), 'variable8x8', '8x8v')}</Space>
                <Space direction="vertical" align="center"><Typography.Text>{t("settings.interface.fontMVariables")}</Typography.Text>{renderFontPicker(settings?.font8x16VariablesImage, value => markUnsaved({ font8x16VariablesImage: value }), t('settings.interface.fontMVariables'), 'variable8x16', '8x16v')}</Space>
                <Space direction="vertical" align="center"><Typography.Text>{t("settings.interface.fontLVariables")}</Typography.Text>{renderFontPicker(settings?.font16x16VariablesImage, value => markUnsaved({ font16x16VariablesImage: value }), t('settings.interface.fontLVariables'), 'variable16x16', '16x16v')}</Space>
              </Flex>
            </Content>
          )}
          {visibleSectionKeys.has('demo') && (
            <Content ref={demoRef} style={{ padding: 16, borderRadius: token.borderRadius, background: token.colorBgElevated, boxShadow: token.boxShadow, marginBottom: 16 }}>
              <Title level={4}>{t('settings.demoConfiguration')}</Title>
              <Paragraph>{t("settings.interface.configureDisplayAndAudioDefaultsForThe")}</Paragraph>
              <Space direction="vertical" style={{ width: '100%' }}>
                <Flex align="center" gap={12} wrap="wrap">
                  <Typography.Text>{t("settings.interface.selectFilter")}</Typography.Text>
                  <Tooltip title={t("settings.interface.chooseTheDisplayFilterUsedByThe")}>
                    <Select
                      style={{ width: 300 }}
                      popupMatchSelectWidth={420}
                      value={(settings && settings.demoFilter) || demoFilterOptions[0].value}
                      onChange={(v) => markUnsaved({ demoFilter: v })}
                      options={demoFilterOptions.map(option => ({ value: option.value, label: t(option.labelKey) }))}
                      optionRender={option => {
                        const value = String(option.value ?? '');
                        const filter = demoFilterOptions.find(item => item.value === value);
                        return <span style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44 }}>
                          {renderDemoFilterPreview(value)}
                          <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                            <Typography.Text>{value || t('flow.disabled')}</Typography.Text>
                            <Typography.Text type="secondary" style={{ fontSize: 11, lineHeight: 1.2 }}>{filter ? t(filter.labelKey) : ''}</Typography.Text>
                          </span>
                        </span>;
                      }}
                    />
                  </Tooltip>
                  <Typography.Text>{t("settings.interface.showFps")}</Typography.Text>
                  <Tooltip title={t("settings.interface.showTheCurrentFrameRateInThe")}><Switch checked={(settings && settings.demoShowFPS) || false} onChange={(v) => markUnsaved({ demoShowFPS: v })} /></Tooltip>
                  <Typography.Text>{t('settings.demoMonitorCPU')}:</Typography.Text>
                  <Tooltip title={t('settings.demoMonitorCPUHint')}><Switch checked={settings?.demoShowCPU === true} onChange={value => markUnsaved({ demoShowCPU: value })} /></Tooltip>
                  <Typography.Text>{t("settings.interface.showMenu")}</Typography.Text>
                  <Tooltip title={t("settings.interface.showEmulatorControlsInThePreview")}><Switch checked={(settings && settings.demoShowMenu) || false} onChange={(v) => markUnsaved({ demoShowMenu: v })} /></Tooltip>
                  <Typography.Text>{t('settings.interface.showStartup')}</Typography.Text>
                  <Tooltip title={t('settings.interface.showStartupAnimationInThePreview')}><Switch aria-label={t('settings.interface.showStartup')} checked={settings?.demoShowStartup !== false} onChange={value => markUnsaved({ demoShowStartup: value })} /></Tooltip>
                  {/* <Content style={{ paddingLeft: 10 }}>Show Right Click to License: </Content>
                    <Switch checked={(settings && settings.demoShowLicense) || false} onChange={(v) => markUnsaved({ demoShowLicense: v })} /> */}
                </Flex>
                <Divider style={{ margin: '8px 0' }} />
                <div style={{ display: 'inline-grid', gridTemplateColumns: 'minmax(0, max-content)', gap: 8, maxWidth: '100%' }}>
                  <Flex align="center" gap={12} style={{ width: 'max-content', maxWidth: '100%' }}>
                    <Typography.Text style={{ whiteSpace: 'nowrap' }}>{t("settings.interface.defaultVolume")}</Typography.Text>
                    <Typography.Text type="secondary" style={{ display: 'inline-grid', flexShrink: 0, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      <span aria-hidden="true" style={{ gridArea: '1 / 1', visibility: 'hidden' }}>100%</span>
                      <span style={{ gridArea: '1 / 1' }}>{Math.round((typeof settings?.demoAudioVolume === 'number' ? settings.demoAudioVolume : 1) * 100)}%</span>
                    </Typography.Text>
                  </Flex>
                  <Tooltip title={t("settings.interface.setTheInitialEmulatorVolumeDragThe")}>
                    <div style={{ width: '100%', contain: 'inline-size' }}>
                    <PointerSlider
                      ariaLabelForHandle={t('settings.interface.defaultVolume')}
                      min={0}
                      max={1}
                      step={0.01}
                      value={typeof settings?.demoAudioVolume === 'number' ? settings.demoAudioVolume : 1}
                      onChange={(value) => markUnsaved({ demoAudioVolume: value })}
                      tooltip={{ formatter: (value) => `${Math.round((value ?? 1) * 100)}%` }}
                      style={{ width: '100%', margin: 0, contain: 'inline-size' }}
                    />
                    </div>
                  </Tooltip>
                  <Flex align="center" gap={12}>
                    <Typography.Text>{t('settings.demoStartMuted')}</Typography.Text>
                    <Tooltip title={t('settings.demoStartMutedHint')}>
                      <Switch aria-label={t('settings.demoStartMuted')} checked={settings?.demoAudioMuted ?? false} onChange={(value) => markUnsaved({ demoAudioMuted: value })} />
                    </Tooltip>
                  </Flex>
                </div>
              </Space>
              <Divider style={{ margin: '12px 0' }} />
              <DemoControlsEditor controls={settings?.controls} onChange={controls => markUnsaved({ controls })} joystick={settings?.demoJoystick} onJoystickChange={demoJoystick => markUnsaved({ demoJoystick })} />
            </Content>
          )}
        </Content>
      </Content>
    </Layout>
  );
};

export default Settings;
