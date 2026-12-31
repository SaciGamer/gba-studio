import React, { useEffect, useState } from 'react';
import { Button, Checkbox, Flex, Grid, Popover, Segmented, Select, Typography } from 'antd';
import {
  Check, Circle, Clipboard, Copy, Eraser, FlipHorizontal2, FlipVertical2, Grid2X2, Grid3X3, Hand,
  Lasso, Maximize2, Move, PaintBucket, Pencil, Pipette, Replace, RotateCcw, RotateCw, Scan, Scissors,
  Slash, Square, SquareDashed, Stamp, Trash2, Type, WandSparkles, X, ZoomIn, ZoomOut, type LucideIcon,
} from 'lucide-react';
import { useI18n } from '@/i18n/I18n';
import { TOOLS, type PixelTool } from '../../../../../../shared/pixelImage/paint';
import { bounds } from '../../../../../../shared/pixelImage/surface';
import type { Transform } from '../../../../../../shared/pixelImage/selection';
import { IconButton, NumberField, usePixelText } from './controls';
import type { FontSheet } from './fontSheet';
import { shortcuts, type DrawingTools } from './useDrawing';

const icons: Record<PixelTool, LucideIcon> = {
  pencil: Pencil, eraser: Eraser, fill: PaintBucket, eyedropper: Pipette, line: Slash,
  rectangle: Square, ellipse: Circle, select: SquareDashed, lasso: Lasso, wand: WandSparkles,
  move: Move, text: Type, hand: Hand,
};

// Ant Design replaces buttons when their type changes. Keep spacing tied to the tool.
const toolGroupStarts = new Set<PixelTool>(['line', 'select', 'move']);

export function ToolRail({ drawing: d }: { drawing: DrawingTools }) {
  const p = usePixelText();
  return <div className="pixel-rail" role="toolbar" aria-orientation="vertical" aria-label={p('tools')}>
    {TOOLS.map(tool => <IconButton key={tool} label={p('tool.' + tool)} icon={icons[tool]} shortcut={shortcuts[tool]}
      className={toolGroupStarts.has(tool) ? 'pixel-tool-group-start' : undefined}
      active={(d.floating ? 'move' : d.view.tool) === tool} disabled={!!d.staged || !!d.textAt} onClick={() => d.chooseTool(tool)} />)}
  </div>;
}

export function Navigation({ drawing: d, sheet }: { drawing: DrawingTools; sheet?: FontSheet }) {
  const { view, session, command, doc } = d;
  const p = usePixelText();
  const grid = doc.grid ?? { width: 8, height: 8, x: 0, y: 0 };
  const settings = <div className="pixel-grid-fields" style={{ width: 245 }}>
    {(['width', 'height', 'x', 'y'] as const).map(key => <NumberField key={key}
      label={p(({ width: 'cellWidth', height: 'cellHeight', x: 'originX', y: 'originY' })[key])}
      value={grid[key]} min={key === 'x' || key === 'y' ? -32767 : 1}
      onChange={value => d.change({ ...doc, grid: { ...grid, [key]: value } })} />)}
  </div>;
  return <div className="pixel-bar pixel-navigation">
    <IconButton icon={ZoomOut} label={p('zoomOut')} shortcut="−" onClick={() => command('zoomOut')} />
    <IconButton icon={ZoomIn} label={p('zoomIn')} shortcut="+" onClick={() => command('zoomIn')} />
    <Button type="text" size="small" onClick={() => command('actual')}>1×</Button>
    <IconButton icon={Maximize2} label={p('fit')} onClick={() => command('fit')} />
    <i className="pixel-divider" />
    <IconButton icon={Grid3X3} label={p('pixelGrid')} active={view.pixelGrid} onClick={() => session.setView({ pixelGrid: !view.pixelGrid })} />
    <IconButton icon={Grid2X2} label={p('cellGrid')} active={view.grid} onClick={() => session.setView({ grid: !view.grid })} />
    <Popover content={settings} trigger="click" placement="bottom">
      <Button type="text" size="small" disabled={!!d.staged} aria-label={p('gridSettings')}><bdi>{grid.width}×{grid.height}</bdi></Button>
    </Popover>
    <IconButton icon={Scan} label={p('guides')} active={view.guides} onClick={() => session.setView({ guides: !view.guides })} />
    {sheet && <Select<number> aria-label={p('goToGlyph')} size="small" placeholder={p('goToGlyph')}
      value={null} showSearch optionFilterProp="label" style={{ minWidth: 102 }} popupMatchSelectWidth={170}
      options={sheet.rows.map(row => ({ value: row.index, label: row.character + ' · ' + row.index + ' · ' + row.advance + 'px' }))}
      onChange={index => {
        const zoom = Math.max(8, view.zoom);
        session.setView({ zoom, x: 0, y: (doc.height / 2 - (index + .5) * sheet.glyphHeight) * zoom, guides: true });
      }} />}
    <Segmented size="small" value={view.mode} options={[
      { value: 'edit', label: p('edit') }, { value: 'flat', label: p('flat') }, { value: 'gba', label: 'GBA' },
    ]} onChange={mode => session.setView({ mode: mode as typeof view.mode })} />
  </div>;
}

const transforms: [Transform, LucideIcon][] = [
  ['flipX', FlipHorizontal2], ['flipY', FlipVertical2], ['rotateCCW', RotateCcw], ['rotateCW', RotateCw],
];

function TransformButtons({ drawing: d }: { drawing: DrawingTools }) {
  const p = usePixelText();
  const size = d.floating?.clip ?? d.view.selection ?? bounds(d.doc);
  const [width, setWidth] = useState(size.width), [height, setHeight] = useState(size.height);
  useEffect(() => { setWidth(size.width); setHeight(size.height); }, [size.width, size.height]);
  return <>
    {transforms.map(([name, icon]) => <IconButton key={name} icon={icon} label={p(name)} onClick={() => d.transform(name)} />)}
    <Popover trigger="click" title={p('scaleSelection')} content={<div className="pixel-form" style={{ width: 210 }}>
      <NumberField label={p('width')} value={width} onChange={setWidth} />
      <NumberField label={p('height')} value={height} onChange={setHeight} />
      <Button onClick={() => d.transform('scale', width, height)}>{p('preview')}</Button>
    </div>}><Button size="small">{p('scale')}</Button></Popover>
  </>;
}

function ConfirmTransform({ drawing: d, rendering }: { drawing: DrawingTools; rendering: boolean }) {
  const { t } = useI18n(), p = usePixelText();
  return <>
    <IconButton icon={Check} disabled={rendering} type="primary" label={p('confirm')} shortcut="Enter" onClick={d.commit} />
    <IconButton icon={X} label={t('common.cancel')} shortcut="Esc" onClick={d.cancel} />
  </>;
}

function PasteMapping({ drawing: d }: { drawing: DrawingTools }) {
  const p = usePixelText(), floating = d.floating;
  if (!floating?.paste || d.doc.mode === 'rgba' || d.view.mask) return null;
  return <Select size="small" aria-label={p('mapping')} value={floating.mapping} style={{ minWidth: 130 }}
    options={['indices', 'match', 'insert'].map(value => ({ value, label: p(value), disabled: value === 'indices' && floating.clip.mode === 'rgba' }))}
    onChange={mapping => d.run(() => d.float({ ...floating, mapping }))} />;
}

function ExternalPasteOptions({ drawing: d }: { drawing: DrawingTools }) {
  const p = usePixelText();
  const { xl } = Grid.useBreakpoint();
  const floating = d.staged?.floating;
  if (!floating) return null;
  const options = <>
    <TransformButtons drawing={d} />
    <PasteMapping drawing={d} />
    <bdi dir="ltr">{floating.clip.width} × {floating.clip.height}</bdi>
  </>;
  return xl ? <><strong>{p('paste')}</strong>{options}</> :
    <Popover trigger="click" content={<Flex wrap align="center" gap={6} style={{ maxWidth: 300 }}>{options}</Flex>}>
      <Button size="small">{p('paste')}</Button>
    </Popover>;
}

export function FloatingActions({ drawing, rendering }: { drawing: DrawingTools; rendering: boolean }) {
  const floating = drawing.staged?.floating;
  if (!floating) return null;
  return <>
    {floating.paste === 'external' && <div className="pixel-paste">
      <ExternalPasteOptions drawing={drawing} />
    </div>}
    <ConfirmTransform drawing={drawing} rendering={rendering} />
  </>;
}

export function PendingBar({ drawing: d, rendering }: { drawing: DrawingTools; rendering: boolean }) {
  const p = usePixelText();
  const { staged } = d;
  if (!staged || staged.floating || d.textAt || staged.title === 'opacity') return null;
  return <div className="pixel-bar pixel-pending">
    <Typography.Text strong>{p(staged.title)}</Typography.Text>
    {!!staged.skipped?.length && <Typography.Text type="warning">{p('skipped', { names: staged.skipped.join(', ') })}</Typography.Text>}
    <ConfirmTransform drawing={d} rendering={rendering} />
  </div>;
}

export function ToolPanel({ drawing: d }: { drawing: DrawingTools }) {
  const p = usePixelText();
  const { command, paint, view, session } = d;
  const [scope, setScope] = useState('layer');
  const isShape = view.tool === 'rectangle' || view.tool === 'ellipse';
  return <div className="pixel-form">
    <Flex align="center" justify="space-between">
      <strong>{p('tool.' + (d.floating ? 'move' : view.tool))}</strong>
      <Button size="small" onClick={() => command('swap')}>{p('swap')} · X</Button>
    </Flex>
    {view.tool === 'eyedropper' && <Checkbox checked={view.sampleMerged} onChange={e => session.setView({ sampleMerged: e.target.checked })}>
      {p('sampleMerged')}
    </Checkbox>}
    {view.tool === 'text' && <Typography.Text type="secondary">{p('textHint')}</Typography.Text>}
    {isShape && <Checkbox checked={paint.filled} onChange={e => session.paint({ filled: e.target.checked })}>{p('filled')}</Checkbox>}
    <div className="pixel-grid-fields">
      <label className="pixel-field">
        <span>{p('brush')}</span>
        <Select size="small" aria-label={p('brush')} value={paint.shape}
          options={['square', 'circle', 'stamp'].map(value => ({ value, label: p(value), disabled: value === 'stamp' && !paint.stamp }))}
          onChange={shape => session.paint({ shape })} />
      </label>
      <NumberField size="small" label={p('brushSizeLabel')} value={paint.size} min={1} max={256} disabled={paint.shape === 'stamp'}
        onChange={size => session.paint({ size })} />
    </div>
    <Flex wrap gap={6}>
      <Checkbox checked={paint.pixelPerfect} disabled={paint.size !== 1 || paint.shape === 'stamp'}
        onChange={event => session.paint({ pixelPerfect: event.target.checked })}>Pixel Perfect</Checkbox>
      <Checkbox checked={paint.tiled} onChange={event => session.paint({ tiled: event.target.checked })}>{p('tiled')}</Checkbox>
    </Flex>

    <Flex wrap gap={6} align="center">
      <span>{p('symmetry')}</span>
      <Checkbox checked={paint.symmetryX} onChange={e => session.paint({ symmetryX: e.target.checked })}>X</Checkbox>
      <Checkbox checked={paint.symmetryY} onChange={e => session.paint({ symmetryY: e.target.checked })}>Y</Checkbox>
    </Flex>
    <Flex wrap gap={6} align="center" justify="space-between">
      <span>{p('dither')}</span>
      <Segmented size="small" value={paint.dither} options={[0, 25, 50, 75].map(value => ({ label: value + '%', value }))}
        onChange={dither => session.paint({ dither: dither as typeof paint.dither })} />
    </Flex>
    <Flex wrap gap={2}>
      <IconButton icon={Copy} label={p('copy')} shortcut="Ctrl+C" onClick={() => command('copy')} />
      <IconButton icon={Scissors} label={p('cut')} shortcut="Ctrl+X" onClick={() => command('cut')} />
      <IconButton icon={Clipboard} label={p('paste')} shortcut="Ctrl+V" onClick={() => command('paste')} />
      <IconButton icon={Trash2} label={p('deletePixels')} shortcut="Del" onClick={() => command('delete')} />
      <IconButton icon={Stamp} disabled={!view.selection || view.mask} label={p('makeBrush')} onClick={() => command('stamp')} />
      <Button size="small" type="text" onClick={() => command('pasteSystem')}>{p('pasteSystem')}</Button>
    </Flex>
    <Flex gap={4} wrap>
      {['selectAll', 'invert', 'deselect'].map(action =>
        <Button key={action} size="small" onClick={() => command(action)}>{p(action)}</Button>)}
    </Flex>
    <Flex wrap align="center" gap={2}><TransformButtons drawing={d} /></Flex>
    {d.floating?.paste === 'internal' && <PasteMapping drawing={d} />}
    <Flex wrap gap={4}>
      <Button size="small" onClick={() => command('outline')}>{p('outline')}</Button>
      <IconButton size="small" icon={Replace} label={p('replace')} onClick={() => command('replace-' + scope)} />
      <Select size="small" aria-label={p('scope')} value={scope} onChange={setScope}
        options={['selection', 'layer', 'image'].map(value => ({ value, label: p(value), disabled: value === 'selection' && !view.selection || value === 'image' && view.mask }))} />
    </Flex>
  </div>;
}
