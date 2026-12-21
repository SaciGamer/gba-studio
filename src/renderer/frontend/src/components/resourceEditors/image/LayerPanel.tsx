import React, { useLayoutEffect, useRef, useState } from 'react';
import { Alert, Button, Dropdown, Flex, Select, Slider, Typography } from 'antd';
import {
  ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, Eye, EyeOff, Folder, FolderPlus, ImagePlus,
  Link2, Lock, LockOpen, MoreHorizontal, Plus, Trash2, Type,
} from 'lucide-react';
import {
  BLENDS, editLayer, findLayer, layerPosition, paintLayer, walkLayers,
  type Layer, type PaintLayer, type PixelDocument,
} from '../../../../../../shared/pixelImage/model';
import {
  blankLayer, duplicateLayer, groupLayer, insertLayer, maskAction, mergeDown, mergeVisible,
  moveLayer, positionLayer, rasterizeLayer, removeLayer, reorderLayer, resizePlane, ungroupLayer,
} from '../../../../../../shared/pixelImage/layers';
import { adaptRaster, indexedColor, type ColorMapping } from '../../../../../../shared/pixelImage/palette';
import { putRgba, readPixel, withAlpha, type Plane } from '../../../../../../shared/pixelImage/surface';
import type { ImportedPicture } from '../../../../../../shared/pixelImage/contracts';
import { IconButton, NameField, NumberField, usePixelText } from './controls';
import { putPixels } from './Preview';
import type { DrawingTools } from './useDrawing';

const Thumbnail = React.memo(({ plane, palette, mask }: { plane: Plane; palette: number[]; mask?: boolean }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!canvas.current) return;
    const width = 28, size = Math.max(plane.width, plane.height) / width;
    const data = new Uint8Array(width * width * 4);
    for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
      const u = Math.floor((x + .5 - width / 2) * size + plane.width / 2);
      const v = Math.floor((y + .5 - width / 2) * size + plane.height / 2);
      if (u < 0 || v < 0 || u >= plane.width || v >= plane.height) continue;
      const value = readPixel(plane, u, v);
      const color = mask ? withAlpha(value * 0x010101) : plane.channels === 4 ? value : indexedColor(palette, value);
      putRgba(data, (y * width + x) * 4, color);
    }
    putPixels(canvas.current, data, width, width);
  }, [plane, palette, mask]);
  return <canvas width={28} height={28} ref={canvas} className="pixel-checker" />;
});

export default function LayerPanel({ drawing: d }: { drawing: DrawingTools }) {
  const p = usePixelText();
  const { image, session, view, doc, layer, change, run } = d;
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [mapping, setMapping] = useState<ColorMapping>('match');
  const active = layer.id;
  const position = layerPosition(doc.layers, active);
  const locked = position.locked;
  const count = [...walkLayers(doc.layers)].length;
  const current = findLayer(d.preview.document, active) ?? layer;
  const opacity = Math.round(current.opacity * 100 / 255);
  const setOpacity = (value: number, finish: boolean) => {
    const next = editLayer(doc, active, l => Math.round(l.opacity * 100 / 255) === value ? l :
      { ...l, opacity: Math.round(value * 255 / 100) });
    if (finish) { d.cancel(); change(next); }
    else d.provisional(next, 'opacity');
  };
  const select = (id: string, mask = false) => session.setView({ active: id, mask });
  const add = () => run(() => {
    const next = blankLayer(doc, p('layer') + ' ' + (count + 1));
    change(insertLayer(doc, next, active), next.id);
    setCollapsed(collapsed.filter(id => id !== active));
  });
  const newSelection = (next: PixelDocument) => {
    const created = [...walkLayers(next.layers)].find(entry => !findLayer(doc, entry.id));
    change(next, created?.id);
  };
  const mask = (action: 'add' | 'invert' | 'toggle' | 'remove') => {
    change(maskAction(doc, active, action));
    select(active, action !== 'remove');
  };

  const importLayer = async (link: boolean, replace?: PaintLayer) => {
    const source: ImportedPicture | null = replace?.link ? await session.request('locate', { path: replace.link.path ?? '' })
      : await session.request('import', { link });
    if (!source || session.focused?.current !== image) return;
    if (source.assetId === doc.assetId && link) throw new Error('pixelImage.linkCycle');
    const palette = doc.palette.slice();
    const { pixels, bindings } = adaptRaster(source.raster, doc.mode, palette, mapping);
    const next = replace ? { ...replace, pixels, bindings, mask: replace.mask &&
      resizePlane(replace.mask, pixels.width, pixels.height, false, 0, 0, 255) } : paintLayer(source.name, pixels, bindings);
    if (link) next.link = { name: source.name, fingerprint: source.fingerprint, mapping,
      ...(source.assetId ? { assetId: source.assetId } : { path: source.path }) };
    const result = { ...(replace ? editLayer(doc, active, () => next) : insertLayer(doc, next, active)), palette };
    await session.request('check', { ...image, document: result });
    d.provisional(result, source.converted ? 'converted' : link ? 'linkFile' : 'embed', { active: next.id });
  };

  const actions: Record<string, () => void | Promise<void>> = {
    duplicate: () => newSelection(duplicateLayer(doc, active, layer.name + ' 2')),
    delete: () => change(removeLayer(doc, active)),
    group: () => newSelection(groupLayer(doc, active, p('group') + ' ' + (count + 1))),
    ungroup: () => change(ungroupLayer(doc, active)),
    up: () => change(reorderLayer(doc, active, 1)),
    down: () => change(reorderLayer(doc, active, -1)),
    mergeDown: () => newSelection(mergeDown(doc, active)),
    mergeVisible: () => newSelection(mergeVisible(doc, p('merged'))),
    addMask: () => mask('add'), invertMask: () => mask('invert'), removeMask: () => mask('remove'),
    toggleMask: () => mask('toggle'),
    alphaLock: () => change(editLayer(doc, active, l => l.kind === 'pixels' ? { ...l, alphaLocked: !l.alphaLocked } : l)),
    importLayer: () => importLayer(false), linkFile: () => importLayer(true),
    locate: () => layer.kind === 'pixels' ? importLayer(true, layer) : undefined,
    rasterize: () => change(rasterizeLayer(doc, active)),
    embed: () => change(rasterizeLayer(doc, active)),
    editOriginal: () => { if (layer.kind === 'pixels') d.editOriginal(image, layer); },
    editText: () => d.setTextAt({ x: layer.x, y: layer.y, layer: active }),
  };

  const execute = (key: string) => run(actions[key]);
  const menu = ['duplicate', layer.kind === 'group' ? 'ungroup' : 'group', 'mergeDown', 'mergeVisible',
    ...(layer.mask ? ['invertMask', 'toggleMask', 'removeMask'] : ['addMask']),
    ...(layer.kind === 'pixels' && layer.link ? ['editOriginal', 'locate', 'embed'] : []),
    ...(layer.kind === 'pixels' && layer.text ? ['editText', 'rasterize'] : []),
    'delete',
  ].map(key => ({ key, label: p(key === 'toggleMask' ? layer.maskDisabled ? 'enableMask' : 'disableMask' : key),
    danger: key === 'delete' || key === 'removeMask',
    disabled: locked && key !== 'duplicate' && key !== 'editOriginal' }));
  const renderTree = (layers: Layer[], depth = 0): React.ReactNode => [...layers].reverse().map(entry => {
    const { id, name } = entry, current = id === active, folded = collapsed.includes(id);
    const group = entry.kind === 'group';
    const toggle = (key: 'visible' | 'locked') => change(editLayer(doc, id, current => ({ ...current, [key]: !current[key] })));
    return <React.Fragment key={id}>
      <div className="pixel-layer" draggable data-active={current} data-layer={id}
        style={{ paddingInlineStart: Math.min(depth, 4) * 10 }}
        onDragStart={e => { e.dataTransfer.setData('application/x-gba-layer', id); e.dataTransfer.effectAllowed = 'move'; }}
        onDragOver={e => { if (e.dataTransfer.types.includes('application/x-gba-layer')) e.preventDefault(); }}
        onDrop={e => {
          const dragged = e.dataTransfer.getData('application/x-gba-layer');
          if (!dragged) return;
          e.preventDefault(); e.stopPropagation();
          run(() => change(moveLayer(doc, dragged, id, group), dragged));
        }}>
        <IconButton size="small" label={p(entry.visible ? 'hide' : 'show')} icon={entry.visible ? Eye : EyeOff}
          onClick={() => toggle('visible')} />
        {group && <IconButton icon={folded ? ChevronRight : ChevronDown} label={p(folded ? 'expand' : 'collapse')} size="small"
          onClick={() => setCollapsed(folded ? collapsed.filter(k => k !== id) : [...collapsed, id])} />}
        <button type="button" className="pixel-mini" aria-label={name} aria-pressed={current && !view.mask}
          onClick={() => select(id)}>
          {group ? <Folder size={16} /> : <Thumbnail plane={entry.pixels} palette={doc.palette} />}
        </button>
        {entry.mask && <button type="button" className="pixel-mini" aria-label={p('mask') + ' ' + name}
          data-disabled={entry.maskDisabled} aria-pressed={current && view.mask} onClick={() => select(id, true)}>
          <Thumbnail plane={entry.mask} palette={doc.palette} mask />
        </button>}
        {!group && entry.link && <Link2 aria-label={p('linked')} size={14} />}
        {!group && entry.text && <Type aria-label={p('tool.text')} size={14} />}
        {current && !locked ?
          <NameField value={name} label={p('rename')} onRename={name => change(editLayer(doc, id, l => ({ ...l, name })))} /> :
          <button className="pixel-layer-label" onClick={() => select(id)}>{name}</button>}
        <IconButton size="small" icon={entry.locked ? Lock : LockOpen} label={p(entry.locked ? 'unlock' : 'lock')}
          onClick={() => toggle('locked')} />
      </div>
      {group && !folded && renderTree(entry.children, depth + 1)}
    </React.Fragment>;
  });
  return <div className="pixel-form">
    <div className="pixel-bar">
      <IconButton label={p('addLayer')} icon={Plus} type="primary" onClick={add} />
      <IconButton label={p('group')} icon={FolderPlus} disabled={locked} onClick={() => execute('group')} />
      <IconButton label={p('duplicate')} icon={Copy} onClick={() => execute('duplicate')} />
      <IconButton label={p('up')} icon={ArrowUp} disabled={locked} onClick={() => execute('up')} />
      <IconButton label={p('down')} icon={ArrowDown} disabled={locked} onClick={() => execute('down')} />
      <IconButton label={p('delete')} icon={Trash2} disabled={locked} onClick={() => execute('delete')} />
      <Dropdown trigger={['click']} menu={{ items: menu, onClick: ({ key }) => execute(key) }}>
        <Button type="text" aria-label={p('layerOptions')} icon={<MoreHorizontal size={16} />} />
      </Dropdown>
    </div>
    <div className="pixel-tree">{renderTree(doc.layers)}</div>
    {view.mask && <Alert type="info" showIcon message={p('editingMask')} />}
    <Flex align="center" gap={6}>
      <Select aria-label={p('blend')} style={{ flex: 1 }} value={layer.blend} disabled={locked}
        options={BLENDS.map(value => ({ value, label: p(value) }))}
        onChange={blend => change(editLayer(doc, active, l => ({ ...l, blend })))} />
      {layer.kind === 'pixels' && <Button size="small" disabled={locked} type={layer.alphaLocked ? 'primary' : 'default'}
        aria-pressed={!!layer.alphaLocked} onClick={() => execute('alphaLock')}>{p('alphaLock')}</Button>}
    </Flex>
    <Flex align="center" gap={8}>
      <span>{p('opacity')}</span>
      <Slider style={{ flex: 1 }} value={opacity} disabled={locked} aria-label={p('opacity')}
        onChange={value => setOpacity(value, false)} onChangeComplete={value => setOpacity(value, true)} />
      <bdi>{opacity}%</bdi>
    </Flex>
    <div className="pixel-grid-fields" dir="ltr">
      <NumberField label="X" value={layer.x} min={-32767} disabled={locked}
        onChange={x => run(() => change(positionLayer(doc, active, x, layer.y)))} />
      <NumberField label="Y" value={layer.y} min={-32767} disabled={locked}
        onChange={y => run(() => change(positionLayer(doc, active, layer.x, y)))} />
    </div>
    {layer.kind === 'pixels' && layer.text && <Button size="small" onClick={() => execute('editText')}>{p('editText')}</Button>}
    {layer.kind === 'pixels' && layer.link && <Flex vertical gap={4}>
      <Typography.Text type="secondary" ellipsis>{layer.link.path ?? layer.link.name}</Typography.Text>
      <Flex wrap gap={4}>{['editOriginal', 'locate', 'embed'].map(key =>
        <Button size="small" key={key} onClick={() => execute(key)}>{p(key)}</Button>)}</Flex>
    </Flex>}

    <Flex wrap gap={4} align="center">
      <Button size="small" icon={<ImagePlus size={13} />} onClick={() => execute('importLayer')}>{p('importLayer')}</Button>
      <Button size="small" icon={<Link2 size={13} />} onClick={() => execute('linkFile')}>{p('linkFile')}</Button>
      {doc.mode !== 'rgba' && <Select size="small" value={mapping} aria-label={p('mapping')}
        options={['match','indices','insert'].map(value => ({ value, label: p(value) }))} onChange={setMapping} />}
    </Flex>
  </div>;
}
