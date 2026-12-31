import React, { useMemo, useState } from 'react';
import { Alert, App, Button, Checkbox, Flex, Input, Modal, Radio, Select, Typography } from 'antd';
import { Copy, Download, FileImage, FolderOpen, Save } from 'lucide-react';
import { useI18n } from '@/i18n/I18n';
import useAppContexts from '@/providers/contexts/AppContexts';
import PaletteColorPicker from '../../PaletteColorPicker';
import { IMAGE_PALETTE_FOLDERS, IMAGE_PALETTE_LIMITS } from '../../../../../../shared/imagePaletteTreatment';
import { imageAssetStem } from '../../../../../../shared/imageAssetIdentity';
import {
  MODES, layerPosition, mapLayers, newId, walkLayers, type PixelDocument, type PixelMode,
} from '../../../../../../shared/pixelImage/model';
import { hexColor, parseColor, switchMode } from '../../../../../../shared/pixelImage/palette';
import { profilesFor } from '../../../../../../shared/pixelImage/requirements';
import { resizeDocument } from '../../../../../../shared/pixelImage/layers';
import { plane } from '../../../../../../shared/pixelImage/surface';
import { fontSheet } from './fontSheet';
import { type Resize, resizeLayout, remapConsumers, type Usage } from './imageUses';
import { IconButton, NumberField, usePixelText } from './controls';
import type { DrawingTools } from './useDrawing';
import { OutputSummary, Preview, useRenderedImage } from './Preview';
import type { PixelFrame } from './renderImage';
import { GbaImageNotice } from './NewImageDialog';

function ResizeDialog({ drawing: d, uses, close }: { drawing: DrawingTools; uses: Usage; close: () => void }) {
  const { t } = useI18n(), p = usePixelText();
  const data = useAppContexts();
  const { doc, session, image } = d;
  const [value, set] = useState<Resize>({ width: doc.width, height: doc.height, scale: false, anchorX: 0, anchorY: 0 });
  const result = useMemo(() => {
    try {
      const layout = resizeLayout(image, value);
      const after = { ...image, layout, document: { ...doc, width: value.width, height: value.height } };
      if (d.item.applied) remapConsumers(d.item.applied, after, uses, data);
      return { layout };
    }
    catch (e) { return { error: e instanceof Error ? e.message : 'pixelImage.resizeConflict' }; }
  }, [value, uses, data.scenes, data.backgrounds, data.spriteResources, data.settings, image]);
  const apply = () => d.run(() => {
    if (!result.layout || session.focused?.current !== image) return;
    const { width, height, scale, anchorX, anchorY } = value;
    const next = resizeDocument(doc, width, height, scale, anchorX, anchorY);
    session.change(next, { layout: result.layout });
    close();
  });
  return <Modal open title={p('resize')} okText={p(uses.count ? 'remapAndResize' : 'resize')} cancelText={t('common.cancel')}
    okButtonProps={{ disabled: !!result.error || doc.width === value.width && doc.height === value.height }} onCancel={close} onOk={apply}>
    <div className="pixel-form">
      <Radio.Group value={value.scale} onChange={event => set({ ...value, scale: event.target.value })}>
        <Radio value={false}>{p('resizeCanvas')}</Radio><Radio value={true}>{p('scaleArt')}</Radio>
      </Radio.Group>
      <div className="pixel-grid-fields">
        <NumberField label={p('width')} value={value.width} onChange={width => set({ ...value, width })} />
        <NumberField label={p('height')} value={value.height} onChange={height => set({ ...value, height })} />
      </div>
      {!value.scale && <Flex align="center" gap={12}>
        {p('anchor')}
        <div className="pixel-anchor" dir="ltr">
          {Array.from({ length: 9 }, (_, i) => {
            const anchorX = i % 3 / 2, anchorY = Math.floor(i / 3) / 2;
            return <button key={i} type="button" aria-pressed={value.anchorX === anchorX && value.anchorY === anchorY}
              aria-label={p('anchor') + ' ' + (i + 1)} onClick={() => set({ ...value, anchorX, anchorY })} />;
          })}
        </div>
      </Flex>}
      {!!uses.count && <Typography.Text>{p('uses', { count: uses.count })} · {uses.names.join(', ')}</Typography.Text>}
      {result.error && <Alert type="warning" message={t(result.error)} action={
        <Button onClick={() => { close(); session.copyImage(image); }}>{p('saveCopy')}</Button>} />}
    </div>
  </Modal>;
}

interface ModePreview {
  original: DrawingTools['image'];
  frame: PixelFrame;
  next: PixelDocument;
}

function ModeDialog({ drawing: d, frame, original, next, close }: ModePreview & {
  drawing: DrawingTools; close: () => void;
}) {
  const { t } = useI18n(), p = usePixelText();
  const candidate = useMemo(() => ({ ...original, document: next }), [original, next]);
  const after = useRenderedImage(candidate);
  const stale = original !== d.image;
  const waiting = after.rendering || !after.frame || stale;
  return <Modal open width={660} title={p('mode')} okText={p('confirm')} cancelText={t('common.cancel')}
    okButtonProps={{ disabled: waiting }} onCancel={close} onOk={() => {
      if (waiting || d.session.focused?.current !== original) return;
      d.change(next); close();
    }}>
    <div className="pixel-form">
      <div className="pixel-grid-fields">
        <section>
          <strong>{p('before')} · {p(original.document.mode)}</strong>
          <Preview frame={frame} label={p('before')} fitted />
          <OutputSummary frame={frame} />
        </section>
        <section>
          <strong>{p('after')} · {p(next.mode)}</strong>
          <Preview frame={after.frame} label={p('after')} fitted />
          {after.frame && <OutputSummary frame={after.frame} />}
        </section>
      </div>
      <Alert showIcon type="warning" message={p(stale ? 'staleTarget' : 'modeInfo')} />
    </div>
  </Modal>;
}

export default function OutputPanel({ drawing: d, uses, frame, rendering }: {
  drawing: DrawingTools; uses: Usage; frame?: PixelFrame; rendering: boolean;
}) {
  const { t } = useI18n(), p = usePixelText();
  const { modal, message } = App.useApp();
  const { image, doc, item, session, run } = d;
  const { folder, storage, filename } = image;
  const sheet = fontSheet(image, uses.settings);
  const [format, setFormat] = useState<'bmp' | 'indexedPng' | 'rgbaPng'>('bmp');
  const [modePreview, setModePreview] = useState<ModePreview>();
  const [resizing, setResizing] = useState(false);
  const native = storage === 'gbaimage';
  const treatment = image.treatment ?? { equalize: false, limit: 0 };
  const canTreat = IMAGE_PALETTE_FOLDERS.some(value => value === folder);
  const clipped = [...walkLayers(doc.layers)].some(entry => {
    if (entry.kind === 'group') return false;
    const pos = layerPosition(doc.layers, entry.id);
    return pos.visible && (pos.x < 0 || pos.y < 0 || pos.x + entry.pixels.width > doc.width || pos.y + entry.pixels.height > doc.height);
  });
  const exclusive = session.origin?.view === 'sprite' && session.entryId === item.id && !!session.origin.attach;
  const saveTemplate = () => {
    let name = imageAssetStem(filename).split('/').at(-1)!;
    let include = false;
    modal.confirm({
      title: p('saveTemplate'), okText: p('saveTemplate'), cancelText: t('common.cancel'),
      content: <Flex gap={10} vertical>
        <Input defaultValue={name} aria-label={p('name')} onChange={e => { name = e.target.value; }} maxLength={120} />
        <Checkbox onChange={e => { include = e.target.checked; }}>{p('includeArt')}</Checkbox>
      </Flex>,
      onOk: async () => {
        try {
          const source = include ? doc : { ...doc, layers: mapLayers(doc.layers, layer => {
            const mask = layer.mask && plane(layer.mask.width, layer.mask.height, 1, 255);
            return layer.kind === 'group' ? { ...layer, mask } : { ...layer, mask,
              pixels: plane(layer.pixels.width, layer.pixels.height, layer.pixels.channels),
              link: undefined, text: undefined, bindings: undefined };
          }) };
          await session.request('saveTemplate', { id: newId(), name: name.trim(), document: source,
            folder, storage: native ? 'gbaimage' : 'bmp' });
          await session.initialize();
          void message.success(p('templateSaved'));
        } catch (error) { session.error(error); throw error; }
      },
    });
  };
  const convert = (bmp: boolean) => {
    if (!frame || rendering) return;
    const key = bmp ? 'toBmp' : 'toNative';
    modal.confirm({ title: p(key), okText: p(key), cancelText: t('common.cancel'),
      okButtonProps: { danger: bmp }, width: 510,
      content: <div className="pixel-form">
        <strong>{imageAssetStem(filename)}{bmp ? '.bmp' : '.gbaimage'}</strong>
        <Preview frame={frame} label={p('flatPreview')} fitted />
        <OutputSummary frame={frame} />
        {!bmp && <GbaImageNotice />}
        <Alert showIcon type="warning" message={p(storage === 'png' ? 'keepOriginal' : bmp ? 'removeNative' : 'removeBmp')} />
        {!!uses.count && <Typography.Text>{p('uses', { count: uses.count })} · {uses.names.join(', ')}</Typography.Text>}
      </div>,
      onOk: () => {
        if (session.focused?.current !== image) { session.error(new Error('pixelImage.conflict')); return; }
        session.convert(item, bmp ? 'bmp' : 'gbaimage');
      },
    });
  };
  const exportCopy = async () => {
    if (await session.request('export', { image, format })) {
      void message.success(p('exported'));
      window.dispatchEvent(new Event('gba-studio:image-revision'));
    }
  };
  const modeChange = (mode: PixelMode) => run(() => {
    if (frame && !rendering && mode !== doc.mode)
      setModePreview({ original: image, frame, next: switchMode(doc, mode) });
  });

  return <div className="pixel-form">
    <Typography.Text type="secondary">{p('folder.' + folder)} · {native ? '.gbaimage' : storage.toUpperCase()}</Typography.Text>
    <Typography.Text copyable>{native ? 'project/image-sources/' + item.id + '.gbaimage' : 'assets/' + folder + '/' + filename}</Typography.Text>
    <Typography.Text>{p('uses', { count: uses.count })}</Typography.Text>
    {uses.names.map((name, i) => <small key={i}>{name}</small>)}
    {uses.settings.map(field => <small key={field}>{p('settings')}</small>)}
    {exclusive && <Button onClick={() => session.copyImage(image, 'exclusive')}>{p('exclusive')}</Button>}
    <div className="pixel-grid-fields">
      <label className="pixel-field">{p('mode')}
        <Select aria-label={p('mode')} value={doc.mode} onChange={modeChange} disabled={!frame || rendering}
          options={MODES.map(value => ({ value, label: p(value) }))} />
      </label>
      <label className="pixel-field">{p('profile')}
        <Select aria-label={p('profile')} value={doc.outputProfile}
          onChange={outputProfile => d.change({ ...doc, outputProfile })}
          options={profilesFor(folder).map(value => ({ value, label: p(value) }))} />
      </label>
    </div>
    {sheet && <label className="pixel-field">{p('fontProfile')}
      <Select aria-label={p('fontProfile')} value={sheet.profile}
        options={sheet.profiles.map(value => ({ value, label: p('font.' + value) }))}
        onChange={fontProfile => d.change({ ...doc, fontProfile })} />
    </label>}
    {doc.outputProfile === 'direct' && <Flex align="center" gap={8}>
      <PaletteColorPicker label={p('backdrop')} color={hexColor(doc.backdrop)} width={42}
        onChange={value => d.change({ ...doc, backdrop: parseColor(value) })} />
      {p('backdrop')}
    </Flex>}
    {canTreat && <>
      <Checkbox checked={treatment.equalize} onChange={event => session.change(doc, {
        treatment: { ...treatment, equalize: event.target.checked },
      })}>{p('equalize')}</Checkbox>
      <label className="pixel-field">{p('limit')}
        <Select value={treatment.limit} aria-label={p('limit')} options={IMAGE_PALETTE_LIMITS.map(value =>
          ({ value, label: value ? String(value) : p('noLimit') }))}
          onChange={limit => session.change(doc, { treatment: { ...treatment, limit } })} />
      </label>
    </>}

    <Flex justify="space-between" wrap align="center">
      <bdi>{doc.width} × {doc.height} px</bdi>
      <Button size="small" onClick={() => setResizing(true)}>{p('resize')}</Button>
    </Flex>
    {frame && <Typography.Text type={frame.modified ? 'warning' : 'secondary'}>
      {p('changedPixels', { count: frame.modified })} · {p(frame.mode)}
    </Typography.Text>}
    {clipped && <Alert showIcon type="warning" message={p('clipped')} />}
    <Button disabled={!frame || rendering} icon={<FileImage size={15} />} onClick={() => convert(native)}>
      {p(native ? 'toBmp' : 'toNative')}
    </Button>
    {storage === 'png' && <Button disabled={!frame || rendering} onClick={() => convert(true)}>{p('toBmp')}</Button>}
    <Flex align="center" gap={6}>
      <Select value={format} aria-label={p('format')} style={{ flex: 1 }} onChange={setFormat}
        options={['bmp','indexedPng','rgbaPng'].map(value => ({ value, label: p(value) }))} />
      <IconButton icon={Download} label={p('exportCopy')} disabled={rendering || !frame} onClick={() => run(exportCopy)} />
    </Flex>
    <Button icon={<Download size={15} />} disabled={rendering || !frame} onClick={() => run(exportCopy)}>{p('exportCopy')}</Button>
    <Flex wrap gap={4}>
      <Button size="small" icon={<Save size={13} />} onClick={saveTemplate}>{p('saveTemplate')}</Button>
      <Button size="small" icon={<Copy size={13} />} onClick={() => session.copyImage(image)}>{p('saveCopy')}</Button>
      {item.saved && <IconButton size="small" icon={FolderOpen} label={p('reveal')}
        onClick={() => run(() => session.request('reveal', { id: item.id }))} />}
    </Flex>
    {modePreview && <ModeDialog drawing={d} {...modePreview} close={() => setModePreview(undefined)} />}
    {resizing && <ResizeDialog drawing={d} uses={uses} close={() => setResizing(false)} />}
  </div>;
}
