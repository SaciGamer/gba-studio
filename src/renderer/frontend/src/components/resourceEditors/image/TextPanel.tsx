import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Flex, Input, Segmented, Select, Typography } from 'antd';
import { useI18n } from '@/i18n/I18n';
import useAppContexts from '@/providers/contexts/AppContexts';
import PaletteColorPicker from '../../PaletteColorPicker';
import { FONT_PROFILES, editLayer, layerPosition, newId, paintLayer, type GlyphSource, type LayerText } from '../../../../../../shared/pixelImage/model';
import { insertLayer, resizePlane } from '../../../../../../shared/pixelImage/layers';
import { hexColor, indexedColor, parseColor } from '../../../../../../shared/pixelImage/palette';
import { profileFields } from '../../../../../../shared/pixelImage/requirements';
import { withAlpha } from '../../../../../../shared/pixelImage/surface';
import { renderText } from './renderText';
import { NumberField, usePixelText } from './controls';
import type { DrawingTools } from './useDrawing';

export function TextPanel({ drawing: d, rendering }: { drawing: DrawingTools; rendering: boolean }) {
  const { settings } = useAppContexts();
  const { t } = useI18n(), p = usePixelText();
  const { session, doc, view, layer, paint } = d;
  const existing = d.textAt!.layer === layer.id && layer.kind === 'pixels' ? layer : undefined;
  const [id] = useState(() => existing?.id ?? newId());
  const [x, setX] = useState(d.textAt!.x);
  const [y, setY] = useState(d.textAt!.y);
  const [text, setText] = useState<LayerText>(() => existing?.text ?? {
    value: '', align: 'left', font: { kind: 'project', profile: 'fixed8x16' },
    color: doc.mode === 'rgba' ? paint.primary : indexedColor(doc.palette, paint.primary), size: 1, smooth: false,
  });
  const [preferred, setPreferred] = useState(doc.mode === 'rgba' ? paint.primaryBinding : paint.primary);
  const [families, setFamilies] = useState<string[]>();
  const [busy, setBusy] = useState(true);
  const [missing, setMissing] = useState<string[]>([]);
  const [warning, setWarning] = useState('');
  const [accepted, setAccepted] = useState(false);
  const latest = useRef(d);
  latest.current = d;
  const { font } = text;
  const project = font.kind === 'project';
  const reference = project ? settings[profileFields[font.profile] as keyof typeof settings] : undefined;
  const patch = (updates: Partial<LayerText>) => setText(previous => ({ ...previous, ...updates }));
  const chooseFont = (font: GlyphSource, size = text.size) => { setAccepted(false); patch({ font, size }); };
  const signature = existing?.text?.signature;
  useEffect(() => {
    let live = true;
    void session.request('fonts', undefined).then(result => {
      if (live) setFamilies(result);
    }).catch(() => { if (live) setFamilies([]); });
    return () => { live = false; };
  }, [session]);
  useEffect(() => {
    let live = true;
    setBusy(true); setWarning(''); setMissing([]);
    const handle = setTimeout(async () => {
      try {
        if (!text.value) { latest.current.clearPreview(); return; }
        if (text.font.kind === 'system' && !families?.includes(text.font.family)) {
          if (families) throw new Error('pixelImage.fontMissing');
          return;
        }
        const result = await renderText(doc, text, typeof reference === 'string' ? reference : undefined, preferred);
        if (!live) return;
        setMissing(result.missing);
        if (signature && result.text.signature !== signature && !accepted) {
          setWarning('pixelImage.fontChanged');
          latest.current.clearPreview(); return;
        }
        const parent = layerPosition(doc.layers, layer.id);
        const offset = layer.kind === 'group' ? parent : { x: parent.x - layer.x, y: parent.y - layer.y };
        const next = {
          ...(existing ?? paintLayer(text.value.trim().slice(0, 40) || p('tool.text'), result.pixels)),
          id, text: result.text, pixels: result.pixels, bindings: result.bindings,
          mask: existing?.mask && resizePlane(existing.mask, result.pixels.width, result.pixels.height, false, 0, 0, 255),
          x: x - (existing ? 0 : offset.x), y: y - (existing ? 0 : offset.y),
        };
        const changed = existing ? editLayer(doc, id, () => next) : insertLayer(doc, next, view.active);
        latest.current.provisional(changed, 'tool.text', { active: id });
      } catch (error) {
        if (live) {
          latest.current.clearPreview();
          setWarning(error instanceof Error && error.message.startsWith('pixelImage.') ? error.message : 'pixelImage.fontMissing');
        }
      } finally { if (live) setBusy(false); }
    }, 75);
    return () => { live = false; clearTimeout(handle); };
  }, [text, x, y, doc, existing, layer, id, preferred, reference, families, signature, accepted, view.active]);

  return <div className="pixel-form pixel-text">
    <Typography.Text strong>{p('tool.text')}</Typography.Text>
    <Input.TextArea autoFocus aria-label={p('tool.text')} autoSize={{ minRows: 3, maxRows: 8 }} maxLength={65536}
      value={text.value} onChange={e => patch({ value: e.target.value })} placeholder={p('textPlaceholder')} />
    <Segmented block value={font.kind} options={[
      { value: 'project', label: p('projectFonts') }, { value: 'system', label: p('systemFonts'), disabled: !families?.length },
    ]} onChange={kind => kind === 'project' ? chooseFont({ kind: 'project', profile: 'fixed8x16' }, 1)
      : chooseFont({ kind: 'system', family: families![0], style: 'normal' }, 16)} />
    {project ? <Select aria-label={p('fontProfile')} value={font.profile}
      options={FONT_PROFILES.map(value => ({ value, label: p('font.' + value) }))}
      onChange={profile => chooseFont({ kind: 'project', profile })} /> : <>
      <Select aria-label={p('family')} value={font.family} showSearch loading={!families} optionFilterProp="value"
        options={families?.map(value => ({ value, label: <span style={{ fontFamily: JSON.stringify(value) }}>{value}</span> }))}
        onChange={family => chooseFont({ ...font, family })} />
      <Select aria-label={p('style')} value={font.style}
        options={['normal', 'bold', 'italic', 'bold italic'].map(value => ({ value, label: p(value.replace(' ', '')) }))}
        onChange={style => chooseFont({ ...font, style })} />
      <Checkbox checked={text.smooth} onChange={e => patch({ smooth: e.target.checked })}>{p('smooth')}</Checkbox>
    </>}
    <div className="pixel-grid-fields">
      <NumberField label="X" value={x} min={-32767} onChange={setX} />
      <NumberField label="Y" value={y} min={-32767} onChange={setY} />
      <NumberField label={p(project ? 'scale' : 'size')} value={text.size} max={project ? 64 : 1024} onChange={size => patch({ size })} />
      <label className="pixel-field">{p('align')}
        <Select value={text.align} aria-label={p('align')} options={['left', 'center', 'right'].map(value => ({ value, label: p(value) }))}
          onChange={align => patch({ align })} />
      </label>
    </div>
    <Flex gap={8} align="center">
      <PaletteColorPicker color={hexColor(text.color)} label={p('editColor')} width={50}
        onChange={color => { setPreferred(undefined); patch({ color: withAlpha(parseColor(color)) }); }} />
      <Select style={{ flex: 1 }} value={preferred} aria-label={p('palette')} placeholder={hexColor(text.color)}
        options={doc.palette.map((color, i) => ({ value: i, label: i + ' · ' + hexColor(color), disabled: i === 0 }))}
        onChange={i => { setPreferred(i); patch({ color: indexedColor(doc.palette, i) }); }} />
    </Flex>
    {!!missing.length && <Alert type="warning" message={p('missingGlyphs', { chars: missing.join(' ') })} />}
    {warning && <Alert showIcon type="warning" message={t(warning)} />}
    {warning === 'pixelImage.fontChanged' && <Button onClick={() => setAccepted(true)}>{p('useFont')}</Button>}
    <Flex wrap gap={4}>
      <Button type="primary" disabled={!!warning || !text.value || !d.staged || busy || rendering} onClick={d.commit}>
        {p('confirm')}
      </Button>
      <Button onClick={d.cancel}>{t('common.cancel')}</Button>
    </Flex>
  </div>;
}
