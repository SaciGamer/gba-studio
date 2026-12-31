import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Collapse, Flex, Select, Splitter, Tooltip, Typography, theme } from 'antd';
import {
  ArrowLeft, Check, CheckCheck, FileImage, Layers, Paintbrush, Palette, PanelLeftClose,
  PanelLeftOpen, PanelRightClose, PanelRightOpen, Redo2, Trash2, Undo2,
} from 'lucide-react';
import { useI18n } from '@/i18n/I18n';
import useAppContexts from '@/providers/contexts/AppContexts';
import { parseColor } from '../../../../../../shared/pixelImage/palette';
import { imageAssetStem } from '../../../../../../shared/imageAssetIdentity';
import { defaultPalettes, getPaletteSlotOptions } from '../paletteLibrary';
import ResourceEditorShell from '../ResourceEditorShell';
import { isDirty } from './ImageSession';
import { useImageSession } from './ImageContext';
import { IconButton, usePixelText } from './controls';
import { ImagePreview, Preview, useRenderedImage } from './Preview';
import type { PixelFrame } from './renderImage';
import PixelCanvas from './PixelCanvas';
import { FloatingActions, ToolRail, Navigation, PendingBar, ToolPanel } from './ToolPanel';
import { TextPanel } from './TextPanel';
import LayerPanel from './LayerPanel';
import PalettePanel from './PalettePanel';
import OutputPanel from './OutputPanel';
import { ImageLibrary } from './ImageLibrary';
import { fontSheet } from './fontSheet';
import { imageUses } from './imageUses';
import { useDrawing, type DrawingTools } from './useDrawing';

function Conflict({ drawing: d }: { drawing: DrawingTools }) {
  const { modal } = App.useApp(), { t } = useI18n(), p = usePixelText();
  const { image, item, session } = d;
  const compare = async () => {
    const remote = await session.request('open', { id: item.id });
    modal.info({
      title: p('compare'), width: 660,
      content: <div className="pixel-grid-fields">
        <section>{p('working')}<ImagePreview image={image} /></section>
        <section>{p('onDisk')}<ImagePreview image={remote.image} /></section>
      </div>,
    });
  };
  const confirm = (overwrite: boolean) => {
    modal.confirm({ title: p(overwrite ? 'overwrite' : 'reload'), content: p(overwrite ? 'replaceFile' : 'reloadWarning'),
      okButtonProps: { danger: true }, okText: p('confirm'), cancelText: t('common.cancel'),
      onOk: async () => {
        if (item.current !== image) return;
        if (!overwrite) return session.reload(item).catch(session.error);
        item.overwrite = true; item.conflict = false; session.update();
      },
    });
  };
  return <Alert type="warning" showIcon message={p('conflict')} action={<Flex wrap gap={4}>
    <Button size="small" onClick={() => d.run(compare)}>{p('compare')}</Button>
    <Button size="small" onClick={() => confirm(false)}>{p('reload')}</Button>
    <Button size="small" onClick={() => session.copyImage(image, 'conflict')}>{p('saveCopy')}</Button>
    <Button size="small" danger onClick={() => confirm(true)}>{p('overwrite')}</Button>
  </Flex>} />;
}

function InspectorPreview({ drawing, frame, canvasRef }: {
  drawing: DrawingTools; frame?: PixelFrame; canvasRef: React.RefObject<HTMLCanvasElement>;
}) {
  const { token } = theme.useToken(), p = usePixelText();
  const { width, height } = drawing.preview.document;
  const zoom = drawing.view.previewZoom;
  const next = zoom === 1 ? 2 : zoom === 2 ? 5 : 1;
  const label = p('previewZoom', { zoom, next });
  const scroller = useRef<HTMLDivElement>(null);
  const center = useRef<{ x: number; y: number }>();
  const cycleZoom = () => {
    const box = scroller.current;
    // Keep the same pixel in the middle, even when only one axis scrolls.
    if (box) center.current = {
      x: (box.scrollLeft - (box.scrollWidth - box.clientWidth) / 2) / zoom,
      y: (box.scrollTop - (box.scrollHeight - box.clientHeight) / 2) / zoom,
    };
    drawing.session.setView({ previewZoom: next });
  };
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box || !center.current) return;
    box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2 + center.current.x * zoom;
    box.scrollTop = (box.scrollHeight - box.clientHeight) / 2 + center.current.y * zoom;
    center.current = undefined;
  }, [zoom]);
  return <>
    <Flex align="center" justify="space-between" gap={6}>
      <strong>{p('flatPreview')}</strong>
      <Flex align="center" gap={6}>
        <Tooltip title={label} color={token.colorBorder} mouseEnterDelay={0.35}>
          <Button type="text" size="small" style={{ borderColor: token.colorBorder }} aria-label={label} onClick={cycleZoom}>
            <bdi dir="ltr">{zoom}×</bdi>
          </Button>
        </Tooltip>
        <bdi dir="ltr">{width} × {height}</bdi>
      </Flex>
    </Flex>
    <div className="pixel-scroller" dir="ltr" ref={scroller}>
      <Preview frame={frame} label={p('flatPreview')} canvasRef={canvasRef} zoom={zoom} />
    </div>
  </>;
}

export default function ImageWorkspace({ inline }: { inline: boolean }) {
  const session = useImageSession();
  const image = session.focused!.current!;
  const d = useDrawing(image);
  const { item, view, doc, history, staged } = d;
  const { token } = theme.useToken(), { t } = useI18n(), p = usePixelText();
  const app = useAppContexts();
  const { modal } = App.useApp();
  const root = useRef<HTMLDivElement>(null);
  const flatPreview = useRef<HTMLCanvasElement>(null);
  const [loading, setLoading] = useState(false);
  const [hideLibrary, hide] = useState(window.innerWidth < 980 || session.browsing.hide);
  const [hideInspector, collapse] = useState(false);
  // Splitter keeps uncontrolled widths by column index. Track the side panels by
  // role so removing either one gives its space to the canvas, including in RTL.
  const [libraryWidth, setLibraryWidth] = useState(218);
  const [inspectorWidth, setInspectorWidth] = useState(315);
  const resizePanels = (sizes: number[]) => {
    if (!hideLibrary) setLibraryWidth(sizes[0]);
    if (!hideInspector) setInspectorWidth(sizes[sizes.length - 1]);
  };
  const library = app.palettes.palettes.length ? app.palettes.palettes : defaultPalettes;
  const slots = useMemo(() => getPaletteSlotOptions(library, app.settings.colorPaletteIds), [library, app.settings.colorPaletteIds]);
  // A legacy background may refer to a palette directly. Keep slot IDs
  // distinct even when several of them share the same palette.
  const legacy = library.find(entry => entry.id === view.previewPalette);
  const selected = slots.find(slot => slot.id === view.previewPalette) ?? legacy;
  const palette = useMemo(() => selected?.colors.map(parseColor), [selected]);
  const { frame, rendering } = useRenderedImage(d.preview, view.mode === 'gba', palette);
  useLayoutEffect(() => {
    d.previewReady.current = !!frame && !rendering;
  }, [d.previewReady, frame, rendering]);
  const original = session.catalog.find(row => row.id === item.id);
  const uses = useMemo(() => imageUses(image, original, app),
    [image, original, app.spriteResources, app.scenes, app.backgrounds, app.settings, app.project]);

  const sheet = useMemo(() => fontSheet(image, uses.settings), [image, uses]);

  useLayoutEffect(() => {
    const parent = root.current?.previousElementSibling as HTMLElement | null;
    const underlay = inline ? parent?.querySelector<HTMLElement>('.ant-layout-content') : parent;
    if (!underlay) return;
    const previous = underlay.inert;
    underlay.inert = true;
    return () => { underlay.inert = previous; };
  }, [inline]);
  useEffect(() => {
    if (!frame || rendering || staged) return;
    const preview = flatPreview.current;
    if (!preview) return;
    const icon = document.createElement('canvas');
    const scale = Math.min(48 / frame.width, 48 / frame.height);
    icon.width = Math.max(1, Math.round(scale * frame.width)); icon.height = Math.max(1, Math.round(scale * frame.height));
    const ctx = icon.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(preview, 0, 0, icon.width, icon.height);
    const thumbnail = icon.toDataURL('image/png');
    if (session.thumbnails.get(item.id) === thumbnail) return;
    session.thumbnails.set(item.id, thumbnail);
    session.update();
  }, [item.id, frame, session, staged, rendering]);

  useEffect(() => { if (d.textAt) collapse(false); }, [d.textAt]);
  const apply = async (back: boolean) => {
    if (loading || staged || d.textAt) return;
    setLoading(true);
    try { await session.apply(back); }
    catch (error) { d.error(error); }
    finally { setLoading(false); }
  };
  const discard = () => modal.confirm({
    title: p('discard'), content: p('discardWarning', { name: image.filename }), okButtonProps: { danger: true },
    okText: p('discard'), cancelText: t('common.cancel'), onOk: () => { if (item.current === image) session.discard(item); },
  });
  const pending = !!staged || !!d.textAt || session.processing;
  const canApply = !pending && !item.conflict && !loading;
  const inspector = <div className="pixel-inspector">
    <section className="pixel-pinned">
      <InspectorPreview key={item.id} drawing={d} frame={frame} canvasRef={flatPreview} />
      {view.mode === 'gba' && <Flex vertical gap={4}>
        <Select size="small" aria-label={p('slot')} value={selected?.id ?? ''}
          onChange={value => session.setView({ previewPalette: value || undefined })}
          options={[{ value: '', label: p('noSlot') }, ...(legacy ? [legacy, ...slots] : slots)
            .map(slot => ({ value: slot.id, label: slot.name }))]} />
        <Typography.Text type="secondary">{p('estimate')}</Typography.Text>
      </Flex>}
    </section>
    <div className="pixel-scroll">
      {d.textAt ? <TextPanel drawing={d} rendering={rendering} /> :
        <Collapse key={item.id} size="small" ghost defaultActiveKey={['palette', 'layers']}
          items={[
            { key: 'tools', label: p('tools'), extra: <Paintbrush size={15} />, children: <ToolPanel drawing={d} /> },
            { key: 'palette', label: p('palette'), extra: <Palette size={15} />, children: <PalettePanel drawing={d} shared={uses.count > 0} /> },
            { key: 'layers', label: p('layers'), extra: <Layers size={15} />, children: <LayerPanel drawing={d} /> },
            { key: 'output', label: p('output'), extra: <FileImage size={15} />,
              children: <OutputPanel drawing={d} uses={uses} frame={frame} rendering={rendering || pending} /> },
          ]} />}
    </div>
  </div>;
  return <div className="pixel-workspace" ref={root} role="dialog" data-image-overlay data-pixel-workspace
    aria-modal={!inline} aria-label={t('imageEditor.title')} data-inline={inline}
    style={{
      '--pixel-bg': token.colorBgContainer, '--pixel-layout': token.colorBgLayout, '--pixel-text': token.colorText,
      '--pixel-muted': token.colorTextSecondary, '--pixel-border': token.colorBorderSecondary,
      '--pixel-fill': token.colorFillTertiary, '--pixel-hover': token.colorFillSecondary,
      '--pixel-primary': token.colorPrimary, '--pixel-selection': token.colorPrimaryBg,
    } as React.CSSProperties}>
    <header className="pixel-bar pixel-top">
      <IconButton icon={ArrowLeft} label={p('back')} disabled={loading || session.processing} onClick={() => session.back()} />
      <IconButton icon={hideLibrary ? PanelLeftOpen : PanelLeftClose} label={p('library')} active={!hideLibrary}
        onClick={() => { session.browsing.hide = !hideLibrary; hide(!hideLibrary); }} />
      <strong className="pixel-title">{imageAssetStem(image.filename)}{isDirty(item) && ' ●'}</strong>
      <small dir="ltr">{doc.width} × {doc.height}</small>
      <FloatingActions drawing={d} rendering={rendering} />
      <i className="pixel-divider" />
      <IconButton icon={Undo2} label={p('undo')} shortcut="Ctrl+Z" disabled={!history.canUndo || pending} onClick={() => d.command('undo')} />
      <IconButton icon={Redo2} label={p('redo')} shortcut="Ctrl+Shift+Z" disabled={!history.canRedo || pending} onClick={() => d.command('redo')} />
      <IconButton icon={Trash2} label={p('discard')} disabled={pending || image === item.applied} onClick={discard} />
      <Button icon={<Check size={15} />} disabled={!canApply || item.applied === image} loading={loading}
        onClick={() => void apply(false)}>{p('apply')}</Button>
      <Button type="primary" icon={<CheckCheck size={15} />} disabled={!canApply} onClick={() => void apply(true)}>
        {p('applyBack')}
      </Button>
      <IconButton icon={hideInspector ? PanelRightOpen : PanelRightClose} label={p('inspector')} active={!hideInspector}
        onClick={() => collapse(!hideInspector)} />
    </header>
    {item.conflict && <Conflict drawing={d} />}
    {item.convertedInput && <Alert type="info" showIcon closable message={p('converted')} />}
    {!!item.missing.length && <Alert type="warning" showIcon message={p('missingLinks', { names: item.missing.join(', ') })}
      action={<Button size="small" onClick={() => d.run(() => session.reloadLinks(item))}>{p('refresh')}</Button>} />}
    <div className="pixel-workspace-body">
      <ResourceEditorShell title={t('imageEditor.title')} library={null} customPanels assetKind="pixel" onPanelResize={resizePanels}>
        {!hideLibrary && <Splitter.Panel key="library" size={libraryWidth} min={154} max="38%">
          <ImageLibrary />
        </Splitter.Panel>}
        <Splitter.Panel key="canvas" size={hideLibrary && hideInspector ? '100%' : undefined} min={180}>
          <main className="pixel-center">
            <Navigation drawing={d} sheet={sheet} />
            <PendingBar drawing={d} rendering={rendering} />
            <div className="pixel-surface">
              <ToolRail drawing={d} />
              <PixelCanvas key={item.id} drawing={d} flatPreview={flatPreview} sheet={sheet} frame={frame} rendering={rendering} />
            </div>
          </main>
        </Splitter.Panel>
        {!hideInspector && <Splitter.Panel key="inspector" size={inspectorWidth} min={260} max="55%">
          {inspector}
        </Splitter.Panel>}
      </ResourceEditorShell>
    </div>
  </div>;
}
