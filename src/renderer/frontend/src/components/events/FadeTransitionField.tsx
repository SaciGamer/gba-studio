import { Alert, Flex, Form, Select, Switch, Typography } from 'antd';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '@/i18n/I18n';
import useAppContexts from '@/providers/contexts/AppContexts';
import { projectAssetRevision, type ProjectAssetFile } from '@/utils/projectAssetCache';
import { findTransitionAsset, loadTransitionAssetFiles, loadTransitionMask } from '@/utils/transitionAssets';
import { normalizeNumericValue } from '../../../../../shared/numericValues';
import { TRANSITION_HEIGHT, TRANSITION_WIDTH, TRANSITION_SPRITE_COUNT, type TransitionMask } from '../../../../../shared/transitionMask';
import { GBA_FRAME_MS, PREVIEW_PAUSE_MS, standardFadeKeyframes } from './transitionPreviewTiming';
import type { TransitionPreviewRequest } from './transitionPreview.worker';
import useEventPreviewArea from './useEventPreviewArea';
import useEventPreviewPosition from './useEventPreviewPosition';

type Props = {
  eventId: string;
  expanded?: boolean;
  previewArea: RefObject<HTMLElement | null>;
  filename?: string;
  inverted?: boolean;
  speed: unknown;
  reveal: boolean;
  onChange: (filename: string, inverted: boolean) => void;
};

export default function FadeTransitionField({ eventId, expanded, previewArea, filename, inverted = false, speed, reveal, onChange }: Props) {
  const { t } = useI18n();
  const { settingUtils, settings } = useAppContexts();
  const scope = settingUtils?.projectPathFile ?? settingUtils?.localImagePath ?? '';
  const [files, setFiles] = useState<ProjectAssetFile[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; mask: TransitionMask | null }>();
  const previewRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLCanvasElement>(null);
  const [hoverAnchor, setHoverAnchor] = useState<DOMRect | null>(null);
  const [focusAnchor, setFocusAnchor] = useState<DOMRect | null>(null);
  const announcePreview = () => window.dispatchEvent(new CustomEvent('gba-studio:event-preview-open', { detail: { eventId } }));
  const activeArea = useEventPreviewArea(previewArea, eventId, area => {
    announcePreview();
    setHoverAnchor(area.getBoundingClientRect());
  }, () => setHoverAnchor(null), expanded, undefined, true);
  useEffect(() => {
    setFocusAnchor(null);
    const close = (event: Event) => {
      if ((event as CustomEvent).detail?.eventId !== eventId) setFocusAnchor(null);
    };
    window.addEventListener('gba-studio:event-preview-open', close);
    return () => window.removeEventListener('gba-studio:event-preview-open', close);
  }, [eventId, expanded]);
  useEffect(() => {
    setFiles(null);
    let active = true;
    const load = () => {
      if (!window.electronAPI?.fetchImages) return;
      const revision = projectAssetRevision();
      void loadTransitionAssetFiles(scope).then(projectFiles => {
        if (active && revision === projectAssetRevision()) {
          setFiles(projectFiles);
          setRevision(revision);
        }
      }).catch(() => { if (active && revision === projectAssetRevision()) setFiles([]); });
    };
    load();
    window.addEventListener('gba-studio:assets-reloaded', load);
    return () => {
      active = false;
      window.removeEventListener('gba-studio:assets-reloaded', load);
    };
  }, [scope]);

  const selected = files && filename ? findTransitionAsset(files, filename) : undefined;
  const source = selected?.path ?? '';
  const key = JSON.stringify([scope, source, inverted, revision]);
  const mask = result?.key === key ? result.mask : undefined;
  const numericSpeed = normalizeNumericValue(speed ?? 2);
  const previewSeconds = numericSpeed.kind === 'number' ? Math.max(0, Math.min(6, Math.trunc(numericSpeed.value))) : 2;
  const canPreview = previewSeconds === 0 || !filename || Boolean(mask);
  const placement = useEventPreviewPosition(canPreview ? hoverAnchor ?? focusAnchor : null, TRANSITION_WIDTH, TRANSITION_HEIGHT, activeArea.current);
  const previewVisible = canPreview && Boolean(placement);
  useEffect(() => {
    if (!source) return;
    let active = true;
    void loadTransitionMask(scope, source, inverted).then(mask => {
      if (active) setResult({ key, mask });
    }).catch(() => { if (active) setResult({ key, mask: null }); });
    return () => { active = false; };
  }, [scope, source, key, inverted]);
  const coverColor = settings?.fadeDirection === 0 ? '#fff' : '#000';
  useLayoutEffect(() => {
    const preview = previewRef.current;
    const overlay = overlayRef.current;
    if (!preview || !overlay || !previewVisible) return;
    const scene = document.querySelector<HTMLCanvasElement>('canvas[data-scene-id][data-selected="true"]');
    const sceneContext = backdropRef.current?.getContext('2d');
    if (sceneContext) sceneContext.clearRect(0, 0, TRANSITION_WIDTH, TRANSITION_HEIGHT);
    if (sceneContext && scene?.width && scene.height) {
      sceneContext.imageSmoothingEnabled = false;
      const cropWidth = Math.min(scene.width, scene.height * TRANSITION_WIDTH / TRANSITION_HEIGHT);
      const cropHeight = cropWidth * TRANSITION_HEIGHT / TRANSITION_WIDTH;
      sceneContext.drawImage(scene, 0, 0, cropWidth, cropHeight, 0, 0, TRANSITION_WIDTH, TRANSITION_HEIGHT);
    }

    const frameCount = previewSeconds * 60;
    if (!frameCount || !mask) {
      preview.style.visibility = 'visible';
      overlay.style.backgroundColor = !frameCount && reveal ? 'transparent' : coverColor;
      if (!frameCount) return;
      const animation = overlay.animate(standardFadeKeyframes(frameCount, reveal), {
        duration: frameCount * GBA_FRAME_MS + PREVIEW_PAUSE_MS,
        iterations: Infinity,
      });
      return () => animation.cancel();
    }

    preview.style.visibility = 'hidden';
    overlay.style.backgroundColor = 'transparent';
    const canvas = document.createElement('canvas');
    canvas.width = TRANSITION_WIDTH;
    canvas.height = TRANSITION_HEIGHT;
    overlay.appendChild(canvas);
    const surface = canvas.transferControlToOffscreen();
    const worker = new Worker(new URL('./transitionPreview.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data === 'ready') preview.style.visibility = 'visible';
    };
    const request: TransitionPreviewRequest = { canvas: surface, mask, frameCount, reveal, white: coverColor === '#fff' };
    worker.postMessage(request, [surface]);
    return () => {
      worker.terminate();
      canvas.remove();
    };
  }, [mask, previewVisible, previewSeconds, reveal, coverColor]);

  const renderOption = (value: string, label: React.ReactNode) => {
    const file = files?.find(option => option.name === value);
    return <Flex component="span" align="center" gap={8} style={{ minWidth: 0 }}>
      {file && <img src={`${file.path}?transition-revision=${revision}`} alt="" width={30} height={20}
        style={{ flexShrink: 0, imageRendering: 'pixelated', objectFit: 'contain' }} />}
      <Typography.Text ellipsis>{label}</Typography.Text>
    </Flex>;
  };

  const focusPreview = () => {
    if (!activeArea.current) return;
    announcePreview();
    setFocusAnchor(activeArea.current.getBoundingClientRect());
  };

  return <Form.Item layout="vertical" colon={false} label={t('events.fade.mask')} style={{ marginBlock: 12 }}>
    <Flex vertical gap={8}>
      <Select aria-label={t('events.fade.mask')} allowClear showSearch optionFilterProp="label"
        value={selected?.name ?? (filename || undefined)} onFocus={focusPreview} onBlur={() => setFocusAnchor(null)}
        onChange={value => { if (value) focusPreview(); onChange(value ?? '', inverted); }}
        optionRender={({ value, label }) => renderOption(String(value), label)}
        labelRender={({ value, label }) => renderOption(String(value), label ?? value)}
        placeholder={t('events.fade.noMask')} notFoundContent="assets/transitions"
        options={files?.map(file => ({ label: file.name, value: file.name }))} />
      {source && <Flex gap={8} align="center">
        <Switch checked={inverted} aria-label={t('events.fade.invertMask')} onChange={value => onChange(filename ?? '', value)} />
        <Typography.Text>{t('events.fade.invertMask')}</Typography.Text>
      </Flex>}
      {(!filename || mask || previewSeconds === 0) && <Typography.Text type="secondary">
        {t('events.spriteCost.transition', { count: mask?.kind === 'sprites' && previewSeconds > 0 ? TRANSITION_SPRITE_COUNT : 0 })}
      </Typography.Text>}
      {(mask === null || filename && files && !selected) && <Alert type="warning" showIcon message={t('events.fade.invalidMask')} />}
    </Flex>
    {canPreview && placement && createPortal(
      <div ref={previewRef} style={{ position: 'fixed', left: placement.left, top: placement.top, width: TRANSITION_WIDTH, height: TRANSITION_HEIGHT, zIndex: 2000, pointerEvents: 'none', imageRendering: 'pixelated', boxShadow: '0 4px 18px #0006', background: 'conic-gradient(#487f78 25%, #8ebf9e 0 50%, #487f78 0 75%, #8ebf9e 0) 0 0 / 32px 32px' }}>
        <canvas ref={backdropRef} width={TRANSITION_WIDTH} height={TRANSITION_HEIGHT} aria-hidden="true" style={{ position: 'absolute', inset: 0 }} />
        <div ref={overlayRef} aria-label={t('events.fade.previewMask')} style={{ position: 'absolute', inset: 0 }} />
      </div>,
      document.body,
    )}
  </Form.Item>;
}
