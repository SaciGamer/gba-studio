import { useEffect, useMemo, useRef, useState } from 'react';
import { App } from 'antd';
import { useHistory } from '@/providers/HistoryProvider';
import { useI18n } from '@/i18n/I18n';
import { isModalOpen } from '@/utils/isModalOpen';
import { isTextEditingTarget } from '@/utils/isTextEditingTarget';
import type { ImageRevision } from '../../../../../../shared/pixelImage/contracts';
import { checkDocumentSize, findLayer, type PixelDocument } from '../../../../../../shared/pixelImage/model';
import { type ColorMapping } from '../../../../../../shared/pixelImage/palette';
import { type Point, bounds } from '../../../../../../shared/pixelImage/surface';
import { positionLayer } from '../../../../../../shared/pixelImage/layers';
import { replaceColors, Stroke, type PixelTool } from '../../../../../../shared/pixelImage/paint';
import {
  clearPixels, copyPixels, pastePixels, invertSelection, transformClip,
  type PixelClip, type Selection, type Transform,
} from '../../../../../../shared/pixelImage/selection';
import { useImageSession } from './ImageContext';
import { usePixelText } from './controls';
import { useEditOriginal } from './useEditOriginal';
import { readPixelClipboard, writePixelClipboard } from './pixelClipboard';

export const shortcuts: Partial<Record<PixelTool, string>> = {
  pencil: 'B', eraser: 'E', fill: 'G', eyedropper: 'I', select: 'M', line: 'L', text: 'T',
};

export interface CanvasApi {
  pastePosition(clip: PixelClip, selection?: Selection): Point;
  cancel(): boolean;
  keyboard(key: string, secondary: boolean, fine: boolean): void;
  zoom(by: number): void;
  hand(pressed: boolean): void;
}

type Floating = {
  clip: PixelClip;
  position: Point;
  mapping: ColorMapping;
  source: PixelDocument;
  paste: 'internal' | 'external' | false;
};
type Pending = {
  original: ImageRevision;
  document: PixelDocument;
  title: string;
  floating?: Floating;
  active?: string;
  selection?: Selection;
  skipped?: string[];
  commit?: () => void;
};

export function useDrawing(image: ImageRevision) {
  const session = useImageSession(), item = session.focused!, { view } = item;
  const { t } = useI18n(), p = usePixelText();
  const history = useHistory(), { modal, message } = App.useApp();
  const { document: doc } = image, { active, mask, selection } = view;
  const paint = mask ? { ...view.paint, primary: view.maskColor ?? 255, secondary: view.maskSecondary ?? 0,
    primaryBinding: undefined, secondaryBinding: undefined } : view.paint;
  const target = { id: active, mask }, layer = findLayer(doc, active)!;
  const [pending, setPending] = useState<Pending>();
  // Keep the pixels underneath a committed paste so moving a copy does not
  // cut its original or carry pixels from the destination along with it.
  const [placed, setPlaced] = useState<{
    floating: Floating; document: PixelDocument; selection: Selection; active: string; mask: typeof mask;
  }>();
  const placement = placed && placed.document === doc && placed.selection === selection &&
    placed.active === active && placed.mask === mask ? placed.floating : undefined;
  useEffect(() => { if (placed && !placement) setPlaced(undefined); }, [placed, placement]);
  const [textAt, setTextAt] = useState<(Point & { layer?: string })>();
  const canvas = useRef<CanvasApi>(null);
  const previewReady = useRef(false);
  const editOriginal = useEditOriginal();
  const staged = pending?.original === image ? pending : undefined;
  const floating = staged ? staged.floating : placement;
  const preview = useMemo(() => staged ? { ...image, document: staged.document } : image, [image, staged]);
  const provisional = (document: PixelDocument, title: string, extra?: Partial<Pending>) => {
    checkDocumentSize(document);
    if (session.focused?.current === image) setPending({ document, title, original: image, ...extra });
  };
  const cancel = () => { setPending(undefined); setTextAt(undefined); };
  const commit = () => {
    if (!previewReady.current || !staged || session.focused?.current !== staged.original) return;
    if (staged.commit) staged.commit();
    else session.change(staged.document, undefined, staged.selection);
    if (staged.active) session.setView({ active: staged.active, mask: false });
    cancel();
  };
  const change = (result: PixelDocument, active?: string) => {
    checkDocumentSize(result);
    if (session.focused?.current !== image) return;
    session.change(result);
    if (active) session.setView({ active, mask: false });
  };
  const error = (reason: unknown) => {
    if (reason instanceof Error && (reason.message === 'pixelImage.linkedLayer' || reason.message === 'pixelImage.textLayer')
      && layer.kind === 'pixels') editOriginal(image, layer);
    else session.error(reason, item);
  };
  const run = (action: () => void | Promise<void>) => {
    try {
      const result = action();
      if (result) void result.catch(error);
    } catch (reason) { error(reason); }
  };
  const float = (floating: Floating, immediate = floating.paste === 'internal') => {
    const { clip, position, mapping, source } = floating;
    const next = pastePixels(source, target, clip, position, mapping);
    const area = { ...position, width: clip.width, height: clip.height, mask: clip.mask };
    if (immediate) {
      if (session.focused?.current !== image) return;
      checkDocumentSize(next);
      session.change(next, undefined, area);
      setPlaced({ floating, document: next, selection: area, active, mask });
    } else provisional(next, floating.paste ? 'paste' : 'transform', { floating, selection: area });
  };
  const originalSelection = (): Floating => {
    const { x, y } = selection ?? bounds(doc);
    return { source: clearPixels(doc, target, selection), clip: copyPixels(doc, target, selection),
      position: { x, y }, mapping: 'indices', paste: false };
  };
  const transform = (action: Transform, width?: number, height?: number) => run(() => {
    const current = floating ?? originalSelection();
    float({ ...current, clip: transformClip(current.clip, action, width, height) });
  });
  const shift = (x: number, y: number, source = floating) => {
    if (source || selection) return float({ ...(source ?? originalSelection()), position: { x, y } }, !staged);
    change(positionLayer(doc, active, x, y));
  };
  const paste = (clip: PixelClip, origin: 'internal' | 'external') => {
    if (session.focused?.current !== image) return;
    const same = clip.mode === doc.mode && clip.palette.every((c, i) => doc.palette[i] === c);
    const position = canvas.current?.pastePosition(clip, selection) ?? { x: 0, y: 0 };
    float({ clip, mapping: same ? 'indices' : 'match', paste: origin, source: doc, position });
    if (view.mode !== 'edit') session.setView({ mode: 'edit' });
  };
  const pasteClipboard = async (system: boolean) => {
    const contents = await readPixelClipboard(system ? undefined : session.clipboard);
    if (!(contents instanceof Blob)) return paste(contents, 'internal');
    const data = new Uint8Array(await contents.arrayBuffer());
    paste(await session.request('decode', { data }), 'external');
  };

  const command = (key: string) => run(() => {
    if (key === 'escape') {
      if (canvas.current?.cancel()) return;
      if (staged || textAt) return cancel();
      if (selection) return session.setView({ selection: undefined });
      modal.confirm({ title: p('leave'), content: p('keepDrafts'), okText: p('back'),
        cancelText: t('common.cancel'), onOk: () => session.back() });
      return;
    }
    if (key === 'confirm') { commit(); return; }
    if (key === 'zoomIn' || key === 'zoomOut') return canvas.current?.zoom(key === 'zoomIn' ? 1 : -1);
    if (key === 'fit' || key === 'actual') return session.setView({ zoom: key === 'fit' ? 0 : 1, x: 0, y: 0 });
    if (staged || textAt) return;
    if (key === 'undo' || key === 'redo') {
      canvas.current?.cancel();
      history[key](); return;
    }
    if (key === 'swap') return session.paint({ primary: paint.secondary, secondary: paint.primary,
      primaryBinding: paint.secondaryBinding, secondaryBinding: paint.primaryBinding });
    if (key === 'smaller' || key === 'larger') {
      session.paint({ size: Math.min(256, Math.max(1, paint.size + (key === 'larger' ? 1 : -1))) }); return;
    }
    if (key === 'selectAll') return session.setView({ selection: bounds(doc) });
    if (key === 'invert') return session.setView({ selection: invertSelection(doc, selection) });
    if (key === 'deselect') return session.setView({ selection: undefined });
    if (key === 'pasteSystem' || key === 'paste') return pasteClipboard(key === 'pasteSystem');
    if (key === 'stamp') {
      if (!selection || mask) throw new Error('pixelImage.noSelection');
      const stamp = copyPixels(doc, target, selection);
      session.setView({ paint: { ...paint, stamp, shape: 'stamp' }, selection: undefined, tool: 'pencil' });
      return;
    }
    if (key === 'copy' || key === 'cut' || key === 'duplicate') {
      const clip = copyPixels(doc, target, selection);
      if (key === 'duplicate') return paste(clip, 'internal');
      session.clipboard = { clip, marker: writePixelClipboard(clip) };
      if (key === 'copy') { void message.success(p('copied'), 1); return; }
    }
    if (key === 'delete' || key === 'cut') return change(clearPixels(doc, target, selection));
    if (key === 'outline') {
      const stroke = new Stroke(doc, target, { ...paint, dither: 0 }, selection);
      stroke.outline();
      return provisional(stroke.finish(), key);
    }
    if (key.startsWith('replace-')) {
      const scope = key.slice(8) as 'selection' | 'layer' | 'image';
      const result = replaceColors(doc, target, paint, scope, selection);
      provisional(result.doc, 'replace', { skipped: result.skipped });
    }
  });

  const chooseTool = (tool: PixelTool) => {
    if (staged || textAt) return;
    canvas.current?.cancel();
    if (tool !== 'move') setPlaced(undefined);
    session.setView({ tool, mode: tool === 'hand' ? view.mode : 'edit' });
  };
  useEffect(() => { cancel(); }, [image.revision]);
  useEffect(() => {
    const blocked = () => isTextEditingTarget(document.activeElement) || isModalOpen(true)
      || !!document.activeElement?.closest('[role="slider"], [role="menu"], [role="listbox"]')
      || !!document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden), .ant-select-dropdown:not(.ant-select-dropdown-hidden)');
    const menu = (event: Event) => { if (!blocked()) command((event as CustomEvent<string>).detail); };
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || blocked()) return;
      const ctrl = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const tool = !ctrl && !event.altKey &&
        (Object.keys(shortcuts) as PixelTool[]).find(name => shortcuts[name] === key.toUpperCase());
      const common: Record<string, string> = {
        z: event.shiftKey ? 'redo' : 'undo', y: 'redo', c: 'copy', x: 'cut', v: 'paste',
        a: 'selectAll', d: 'deselect', i: 'invert', '+': 'zoomIn', '=': 'zoomIn', '-': 'zoomOut',
      };
      const local: Record<string, string> = {
        escape: 'escape', delete: 'delete', backspace: 'delete', x: 'swap', '[': 'smaller', ']': 'larger',
        '+': 'zoomIn', '=': 'zoomIn', '-': 'zoomOut',
      };
      const action = (ctrl ? common : local)[key];
      const button = document.activeElement?.closest('button, a, [role="button"]');
      if (tool) chooseTool(tool);
      else if (action) command(action);
      else if (key === 'enter' && !button && staged) commit();
      else if (!ctrl && !button && key === ' ') canvas.current?.hand(true);
      else if (!ctrl && !button && (key === 'enter' || key.startsWith('arrow'))) {
        const movable = floating?.position ?? (view.tool === 'move' ? selection : undefined);
        if (movable && key.startsWith('arrow')) {
          const { x, y } = movable;
          run(() => shift(x + Number(key === 'arrowright') - Number(key === 'arrowleft'),
            y + Number(key === 'arrowdown') - Number(key === 'arrowup')));
        } else canvas.current?.keyboard(key, event.altKey, event.shiftKey);
      } else return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const release = () => canvas.current?.hand(false);
    const onKeyUp = (event: KeyboardEvent) => { if (event.key === ' ') release(); };
    window.addEventListener('gba-studio:pixel-command', menu);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('gba-studio:pixel-command', menu);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', release);
    };
  });
  return { item, view, image, paint, session, preview, previewReady, doc, history, layer, target, staged, floating, provisional,
    textAt, setTextAt, clearPreview: () => setPending(undefined), commit, cancel, change, command, transform, shift, float, originalSelection, chooseTool, canvas,
    error, run, editOriginal };
}

export type DrawingTools = ReturnType<typeof useDrawing>;
