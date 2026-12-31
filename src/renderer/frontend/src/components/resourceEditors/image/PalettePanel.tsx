import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, Dropdown, Flex, Input, Modal, Radio, Select, Slider, Tooltip, Typography } from 'antd';
import { ArrowUp, Ellipsis, Link2, Link2Off, Pencil } from 'lucide-react';
import { useI18n } from '@/i18n/I18n';
import useAppContexts from '@/providers/contexts/AppContexts';
import PaletteColorPicker from '../../PaletteColorPicker';
import { PaletteSwatch } from '../../PaletteSwatch';
import { defaultPalettes } from '../paletteLibrary';
import { compose } from '../../../../../../shared/pixelImage/compose';
import { newId, type PixelDocument } from '../../../../../../shared/pixelImage/model';
import {
  applyPalette, capacity, colorUsage, extractPalette, gradient, hexColor, indexedColor, isLinked,
  moveColor, nativeColor, parseColor, removeUnused, setPaletteBlock, switchMode, toRgba,
} from '../../../../../../shared/pixelImage/palette';
import type { ImagePaletteLimit } from '../../../../../../shared/imagePaletteTreatment';
import { withAlpha } from '../../../../../../shared/pixelImage/surface';
import type { DrawingTools } from './useDrawing';
import { IconButton, usePixelText } from './controls';

export default function PalettePanel({ drawing: d, shared }: { drawing: DrawingTools; shared: boolean }) {
  const { modal, message } = App.useApp();
  const { t } = useI18n(), p = usePixelText();
  const { palettes, setPalettes } = useAppContexts();
  const library = palettes.palettes.length ? palettes.palettes : defaultPalettes;
  const { view, doc, image, paint, session, run } = d;
  const free = doc.mode === 'rgba';
  const max = capacity(doc.mode);
  const [expand, setExpand] = useState(false);
  const [index, setIndex] = useState(Math.min(1, doc.palette.length - 1));
  const [block, setBlock] = useState(0);
  const [id, setId] = useState(library[0]?.id);
  const [secondary, setSecondary] = useState(false);
  const [remap, setRemap] = useState(true);
  const [editing, setEditing] = useState<number>();
  const [color, setColor] = useState('#000000');
  const [editShared, setEditShared] = useState(false);
  const [limit, setLimit] = useState<ImagePaletteLimit>(16);
  const drag = useRef<number>();
  const counts = useMemo(() => colorUsage(doc), [doc]);
  const linked = doc.paletteLinks.find(link => editing !== undefined && editing >= link.start && editing < link.start + 16);
  const selected = library.find(item => item.id === id);
  const preview = d.preview.document.palette;
  const primary = free ? paint.primaryBinding : paint.primary;
  const other = free ? paint.secondaryBinding : paint.secondary;
  const at = Math.min(index, doc.palette.length - 1);
  const visible = expand || max === 16 ? max : Math.min(max, Math.max(Math.ceil(preview.length / 16) * 16, block + 16));
  const columns = visible <= 16 ? 8 : 16;
  const edit = (index: number) => {
    setEditing(index); setColor(hexColor(doc.palette[index] ?? 0)); setEditShared(isLinked(doc, index));
  };
  useEffect(() => {
    if (block >= max) setBlock(0);
    if (limit && limit > max) setLimit(16);
  }, [max, block, limit]);
  const setInk = (color: number, secondary: boolean, binding?: number) => {
    session.paint(secondary ? { secondary: color, secondaryBinding: binding } : { primary: color, primaryBinding: binding });
  };
  const pick = (index: number, secondary: boolean) => {
    if (index >= doc.palette.length) { edit(index); return; }
    setIndex(index);
    setBlock(index - index % 16);
    const value = free ? indexedColor(doc.palette, index) : index;
    setInk(value, secondary, free && isLinked(doc, index) && index || undefined);
  };

  const saveColor = () => {
    if (editing === undefined) return;
    const colors = doc.palette.slice();
    while (colors.length <= editing) colors.push(0);
    colors[editing] = parseColor(color);
    if (linked && editShared) {
      setPalettes(current => ({ ...current, _saved: false,
        palettes: (current.palettes.length ? current.palettes : defaultPalettes).map(palette =>
          palette.id !== linked.paletteId ? palette : { ...palette,
            colors: palette.colors.map((value, i) => i === editing - linked.start ? color : value) }) }));
    } else {
      const result = applyPalette(doc, colors);
      d.change(linked ? { ...result, paletteLinks: doc.paletteLinks.filter(l => l !== linked) } : result);
    }
    setIndex(editing); setEditing(undefined);
  };
  const sendBlock = () => {
    const colors = doc.palette.slice(block, block + 16).map(hexColor);
    while (colors.length < 16) colors.push('#000000');
    let name = image.filename.replace(/\.[^.]+$/, '') + ' ' + (block / 16 + 1);
    modal.confirm({ title: p('sendPalette'), okText: p('create'), cancelText: t('common.cancel'),
      content: <Flex gap={8}><PaletteSwatch colors={colors} /><Input aria-label={p('name')} maxLength={100}
        defaultValue={name} onChange={event => { name = event.target.value; }} /></Flex>,
      onOk: () => {
        if (!name.trim()) throw new Error('pixelImage.invalidName');
        const palette = { id: newId(), name: name.trim(), colors, custom: true, createdAt: Date.now() };
        setPalettes(current => ({ ...current, _saved: false,
          palettes: [...(current.palettes.length ? current.palettes : defaultPalettes), palette] }));
        setId(palette.id);
      },
    });
  };
  const stage = (next: PixelDocument, title: string) => {
    if (next === doc) { void message.info(p('unchanged')); return; }
    d.provisional(next, title);
  };
  const fillPalette = (colors: number[], quantize: boolean) => {
    if (colors.length > max || colors.length < 2) throw new Error('pixelImage.invalidPalette');
    if (doc.paletteLinks.length) throw new Error('pixelImage.linkedColor');
    const result = quantize ? switchMode(doc, doc.mode, colors) :
      applyPalette(doc, [...colors, ...doc.palette.slice(colors.length)]);
    stage(result, quantize ? 'quantize' : 'loadPalette');
  };

  const actions: Record<string, () => void | Promise<void>> = {
    gradient: () => stage(gradient(doc, primary ?? at, other ?? 0), 'gradient'),
    removeUnused: () => stage(removeUnused(doc, shared ? doc.palette.map((_, i) => i) : []), 'removeUnused'),
    generate: () => fillPalette(extractPalette(compose(doc).rgba, limit, doc.palette[0]), true),
    extract: async () => {
      const source = await session.request('import', { link: false });
      if (source) fillPalette(extractPalette(toRgba(source.raster), limit, doc.palette[0]), false);
    },
    quantize: () => {
      if (doc.paletteLinks.some(l => l.start + 16 > (limit || max))) throw new Error('pixelImage.linkedColor');
      const mode = limit === 16 ? 'indexed16' : 'indexed256';
      const reduced = switchMode(doc, mode, doc.palette.slice(0, limit || max));
      stage({ ...reduced, paletteLinks: doc.paletteLinks }, 'quantize');
    },
    loadPalette: async () => {
      const colors = await session.request('readPalette', undefined);
      if (colors) fillPalette(colors, false);
    },
    writePalette: () => {
      modal.confirm({ title: p('writePalette'), content: p('paletteExportInfo'), okText: p('export'),
        cancelText: t('common.cancel'), onOk: () => session.request('writePalette', { colors: doc.palette, name: image.filename }).catch(session.error) });
    },
  };

  if (view.mask) return <div className="pixel-form">
    <strong>{p('mask')}</strong>
    <Typography.Text>{p('maskInfo')}</Typography.Text>
    {([false, true]).map(second => <label className="pixel-field" key={String(second)}>
      {p(second ? 'secondary' : 'primary')}
      <Slider min={0} max={255} value={second ? paint.secondary : paint.primary} onChange={value => setInk(value, second)} />
    </label>)}
  </div>;

  const ink = (second: boolean) => {
    const value = second ? paint.secondary : paint.primary;
    const rgb = free ? value : indexedColor(doc.palette, value);
    const label = p(second ? 'secondary' : 'primary');
    return <button type="button" className="pixel-ink" aria-pressed={secondary === second} onClick={() => setSecondary(second)}>
      <i className="pixel-checker"><i style={{ backgroundColor: hexColor(rgb), opacity: (rgb >>> 24) / 255 }} /></i>
      <span>{label}<small dir="ltr">{free ? hexColor(value) : '[' + value + '] ' + hexColor(rgb)}</small></span>
    </button>;
  };

  const value = secondary ? paint.secondary : paint.primary;
  return <div className="pixel-form">
    <div className="pixel-grid-fields">{ink(false)}{ink(true)}</div>
    {free && <Flex gap={8} align="center">
      <PaletteColorPicker color={hexColor(value)} label={p('freeColor')} width={40}
        onChange={color => setInk(withAlpha(parseColor(color), value >>> 24 || 255), secondary)} />
      <div className="pixel-field" style={{ flex: 1 }}>
        <span>{p('alpha')} · {value >>> 24}</span>
        <Slider min={0} max={255} value={value >>> 24} onChange={alpha => setInk(withAlpha(value, alpha), secondary)} />
      </div>
    </Flex>}
    <div className="pixel-colors" dir="ltr" data-columns={columns} role="group" aria-label={p('palette')}>
      {Array.from({ length: visible }, (_, i) => {
        const color = preview[i], empty = color === undefined, rgb = empty ? '' : hexColor(color);
        const ink = empty ? 0 : ((color >> 16) * 299 + (color >> 8 & 255) * 587 + (color & 255) * 114) / 1000;
        const label = i + ' · ' + (!i ? p('transparent') + ' ' : '') + (rgb || p('addColor')) +
          (isLinked(doc, i) ? ' · ' + p('linked') : '');
        return <Tooltip key={i} title={label} mouseEnterDelay={.4}>
          <button className={'pixel-color' + (!i ? ' pixel-checker' : '')} type="button" aria-label={label}
            aria-pressed={primary === i || other === i} data-secondary={other === i}
            data-empty={empty} data-changed={color !== doc.palette[i]} draggable={!empty && !!i}
            style={{ backgroundColor: i && !empty ? rgb : undefined, color: empty ? undefined : ink > 138 || !i ? '#101018' : '#fff' }}
            onClick={event => pick(i, event.shiftKey || secondary)}
            onContextMenu={event => { event.preventDefault(); pick(i, true); }}
            onDoubleClick={() => edit(i)}
            onDragStart={event => { drag.current = i; event.dataTransfer.setData('application/x-gba-color', String(i)); }}
            onDragOver={event => { if (drag.current !== undefined && !empty) event.preventDefault(); }}
            onDragEnd={() => { drag.current = undefined; }}
            onDrop={event => {
              const from = drag.current; drag.current = undefined;
              if (from === undefined || empty) return;
              event.preventDefault(); event.stopPropagation();
              run(() => stage(moveColor(doc, from, i, remap), remap ? 'remap' : 'reorder'));
            }}>
            {empty ? '+' : i}
          </button>
        </Tooltip>;
      })}
    </div>
    {max === 256 && preview.length < max && <Flex justify="space-between" align="center">
      <bdi>{preview.length} / {max}</bdi>
      <Button type="link" size="small" aria-expanded={expand} onClick={() => setExpand(!expand)}>
        {p(expand ? 'hideEmpty' : 'allSwatches')}
      </Button>
    </Flex>}
    <Flex gap={4} align="center" justify="space-between">
      <Typography.Text type="secondary">
        <bdi>#{at} · {hexColor(doc.palette[at])} · GBA {hexColor(nativeColor(doc.palette[at]))}</bdi>
        <br />{p('count', { count: counts[at] })}
      </Typography.Text>
      <IconButton label={p('editColor')} icon={Pencil} onClick={() => edit(at)} />
      <Dropdown trigger={['click']} menu={{ items: Object.keys(actions).map(key => ({ key, label: p(key),
        disabled: key === 'gradient' && (!other || !primary || other === primary) || key === 'removeUnused' && shared })),
        onClick: ({ key }) => run(actions[key]) }}>
        <Button type="text" icon={<Ellipsis size={18} />} aria-label={p('paletteTools')} />
      </Dropdown>
    </Flex>
    <Checkbox checked={remap} onChange={e => setRemap(e.target.checked)}>{p('remapDrag')}</Checkbox>
    {shared && <Typography.Text type="secondary">{p('slotWarning')}</Typography.Text>}
    <Flex align="center" gap={6} justify="space-between">
      <span>{p('limit')}</span>
      <Select size="small" aria-label={p('limit')} value={limit} onChange={setLimit}
        options={[16,32,64,128,256].filter(n => n <= max).map(value => ({ value, label: String(value) }))} />
    </Flex>
    <div className="pixel-grid-fields">
      <label className="pixel-field">{p('projectPalette')}
        <Select aria-label={p('projectPalette')} value={id} onChange={setId} size="small"
          options={library.map(item => ({ value: item.id, label: item.name }))} />
      </label>
      <label className="pixel-field">{p('range')}
        <Select size="small" aria-label={p('range')} value={block} onChange={setBlock}
          options={Array.from({ length: max / 16 }, (_, i) => ({ value: i * 16, label: (i * 16) + '–' + (i * 16 + 15) }))} />
      </label>
    </div>
    {selected && <Flex wrap gap={4} align="center">
      <PaletteSwatch colors={selected.colors} transparentIndex={block ? undefined : 0} />
      <Button size="small" onClick={() => run(() => stage(setPaletteBlock(doc, block, selected.colors.map(parseColor)), 'copy'))}>
        {p('copy')}
      </Button>
      <IconButton icon={Link2} label={p('link')} active={doc.paletteLinks.some(link => link.start === block && link.paletteId === id)}
        onClick={() => run(() => stage(setPaletteBlock(doc, block, selected.colors.map(parseColor), id), 'link'))} />
      <IconButton icon={Link2Off} label={p('unlink')} disabled={!isLinked(doc, block)}
        onClick={() => d.change({ ...doc, paletteLinks: doc.paletteLinks.filter(link => link.start !== block) })} />
      <IconButton icon={ArrowUp} label={p('sendPalette')} onClick={sendBlock} />
    </Flex>}
    {doc.paletteLinks.filter(link => link.start === block).map(link => <small key={link.start}>
      {p('linked')} · {library.find(item => item.id === link.paletteId)?.name ?? p('missingPalette')}
    </small>)}
    <Modal open={editing !== undefined} onCancel={() => setEditing(undefined)} onOk={() => run(saveColor)}
      title={p('editColor') + ' · ' + editing} okText={p('confirm')} cancelText={t('common.cancel')}
      okButtonProps={{ disabled: !!linked && editShared && !library.some(item => item.id === linked.paletteId) }}>
      <div className="pixel-form">
        <PaletteColorPicker color={color} onChange={setColor} label={p('editColor')} />
        <Typography.Text code>{color} · GBA {hexColor(nativeColor(parseColor(color)))}</Typography.Text>
        {editing === 0 && <Alert type="info" message={p('transparentInfo')} />}
        {linked && <>
          <Alert type="warning" showIcon message={p('sharedColor', {
            name: library.find(item => item.id === linked.paletteId)?.name ?? p('missingPalette'),
          })} />
          <Radio.Group value={editShared} onChange={e => setEditShared(e.target.value)}>
            <Radio value={true}>{p('editShared')}</Radio>
            <Radio value={false}>{p('unlink')}</Radio>
          </Radio.Group>
        </>}
      </div>
    </Modal>
  </div>;
}
