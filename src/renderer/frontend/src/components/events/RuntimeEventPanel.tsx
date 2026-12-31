import { joinLocalAssetPath } from '@/utils/localAssetUrl';
import { collectReferenceLocations } from '@/utils/referenceLocations';
import PaletteColorPicker from '../PaletteColorPicker';
import { initialPlayerSpriteId } from '../../../../../shared/playerSprite';
import ActorCopyPropertiesFields from './ActorCopyPropertiesFields';
import { resolveTextTemplate } from '../../../../../shared/textTemplate';
import { imageAssetFiles, imageAssetFilenameFromResponse } from '../../../../../shared/imageAssetIdentity';
import { authoredSpriteCanvasSize } from '../../../../../shared/spriteIdentity';
import VariableTextArea from './VariableTextArea';
import DebouncedTextField from './DebouncedTextField';
import FacingTargetPreview from './FacingTargetPreview';
import SoundPlaybackControls from './SoundPlaybackControls';
import SoundGroupSelect from './SoundGroupSelect';
import SoundGroupInput from './SoundGroupInput';
import useEventPreviewArea from './useEventPreviewArea';
import useEventScene from './useEventScene';
import useTriggerSelf from './useTriggerSelf';
import { isActiveProjectEntry } from '../../../../../shared/projectCollectionEntries';
import CoordinateInputs from './CoordinateInputs';
import { coordinatePixels, coordinateScale } from '../../../../../shared/events/coordinateUnits';
import { withDefaultInputMap } from '../../../../../shared/inputMap';
import { WarningField } from '../WarningIndicator';
import { loadMusicAssets, loadSoundAssets, loadTrackerMusicProjects, musicAssetStem, fetchCachedProjectImages, projectImageUrl } from '@/utils/projectAssetCache';
import { getMenuLayout, getMenuLayoutIssues, menuOptionCell, MENU_MAX_OPTIONS, MENU_MAX_PROMPT_CHARACTERS } from '../../../../../shared/menuLayout';
import { dialogueSpriteCount, LONG_DIALOGUE_MAX_BYTES, menuSpriteCount } from '../../../../../shared/dialogueSpriteBudget';
import { spotlightEdgeExpansion, spotlightGeometry, spotlightSpriteBudget } from '../../../../../shared/spotlightSpriteBudget';
import useEventPreviewPosition from './useEventPreviewPosition';
import { useI18n } from '@/i18n/I18n';
import useActorSelf from './useActorSelf';
import RumbleEvent from './RumbleEvent';
import BackgroundColorInput from '../BackgroundColorInput';
import { previewBackgroundColor } from '../../../../../shared/backgroundColor';
import CameraShakeEvent from './CameraShakeEvent';
import CameraFollowPreview from './CameraFollowPreview';
import useAppContexts from '@/providers/contexts/AppContexts';
import { useScriptParameterVariables } from './ScriptParameterContext';
import { variableOptions } from './variableOptions';
import { ETypeScene, IArgs, ISceneTrigger, IScriptsElement } from '@/providers/contexts/interfaces/ISceneElement';
import { App, Button, Checkbox, ColorPicker, Dropdown, Flex, Form, Input, Modal, Radio, Segmented, Select, Space, Switch, Tabs, Tag, Tooltip, Typography } from 'antd';
import { AlignCenterOutlined, AlignLeftOutlined, AlignRightOutlined, CaretLeftFilled, CaretUpFilled, CaretDownFilled, CaretRightFilled, PlayCircleOutlined, StopOutlined, VerticalAlignBottomOutlined, VerticalAlignMiddleOutlined, VerticalAlignTopOutlined } from '@/components/common/EditorIcons';
import DirectionRadioGroup from '../DirectionRadioGroup';
import StepInputNumber, { InputNumber } from '../StepInputNumber';
import NumericEventInput from '../NumericEventInput';
import { NUMERIC_EVENT_FIELDS } from '../../../../../shared/numericEventFields';
import { normalizeNumericValue, NUMERIC_CONSTANTS } from '../../../../../shared/numericValues';
import ActorMotionSpeedControl from './ActorMotionSpeedControl';
import React, { startTransition, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SceneEventActivity } from './SceneEventActivity';
import { createPortal } from 'react-dom';
import { EEvents } from './interfaces/IEvents';
import { CurrentBackgroundThumbnail } from './BackgroundEvents';
import SceneLayersThumbnail from '../SceneLayersThumbnail';
import BackgroundTransformPreview from './BackgroundTransformPreview';
import frameImage from '@/img/frame.png';
import cursorImage from '@/img/cursor.png';
import { DEFAULT_DIALOGUE_PAUSE_ICON, DIALOGUE_MAX_BYTES, truncateUtf8, utf8ByteLength } from '@/utils/dialogueText';
import { fontCharacterWidth as metricCharacterWidth, fontGlyphIndex as metricGlyphIndex, measureFontText, PREVIEW_FONTS, type PreviewFontId } from '@/utils/fontMetrics';
import { getPaletteIndexZeroColor, loadPaletteTransparentImage } from '@/utils/paletteTransparency';
import { projectFontPreview } from '@/utils/projectFontPreview';
import { sanitizeMappedFontText, unsupportedMappedFontCharacters } from '../../../../../shared/mappedFontGlyphs';
import { mergeEventArgs } from '../../../../../shared/events/sceneReferenceCleanup';
import { generateEventSoundSamples, GENERATED_SOUND_SAMPLE_RATE } from '../../../../../shared/events/generatedEventSound';
import SfxGenerator from '../resourceEditors/SfxGenerator';
import { defaultSfxParameters, generateSfx } from '../../../../../shared/events/sfxGenerator';
import { renderGlyphPreview, type GlyphPreviewRun } from './glyphPreviewRenderer';
import { publishLivePreviewDraft, useLivePreviewDraft } from './livePreviewDraft';
import UiImageClipPreview, { directionalImageClip, spriteClipFrameCount, spriteClipFrameDelay, uiImageIdle, uiImageStates, type UiImageClipPreviewProps } from './UiImageClipPreview';
import type { ISpriteSettings } from '@/providers/contexts/interfaces/ISpriteElement';
import { ANIMATION_SPEED_OPTIONS } from '@/utils/movementSpeedOptions';
import { EventScriptContext } from './ActorSpriteContext';

type Props = { event: IScriptsElement; customTitle?: (newTitle: string) => void; onValueChange: (id: string, args: IArgs) => void };

const dialogueLineWidth = 224;

function wrapDialogueText(value: string, font: PreviewFontId, maxWidth = dialogueLineWidth, firstLineMaxWidth = maxWidth, rowWidths?: number[]): string[] {
  const lines: string[] = [];
  value.split('\n').forEach(paragraph => {
    if (!paragraph) {
      lines.push('');
      return;
    }
    let remaining = Array.from(paragraph);
    while (remaining.length > 0) {
      const line: string[] = [];
      let width = 0;
      let index = 0;
      while (index < remaining.length) {
        const characterWidth = metricCharacterWidth(font, remaining[index]);
        const rowWidth = rowWidths?.[lines.length] ?? (lines.length === 0 ? firstLineMaxWidth : maxWidth);
        if (width + characterWidth > rowWidth) break;
        line.push(remaining[index]);
        width += characterWidth;
        index += 1;
      }

      if (index === remaining.length) {
        lines.push(line.join(''));
        break;
      }

      let splitAt = line.length - 1;
      while (splitAt >= 0 && line[splitAt] !== ' ') splitAt -= 1;
      if (splitAt >= 0) {
        lines.push(line.slice(0, splitAt).join(''));
        remaining = [...line.slice(splitAt + 1), ...remaining.slice(index)];
        while (remaining[0] === ' ') remaining.shift();
      } else {
        // Match the runtime's hard-wrap behavior: keep the last complete
        // glyph for the next line when there is no space to break on.
        const keep = line.length > 0 ? line.length - 1 : 1;
        lines.push(line.slice(0, keep).join(''));
        remaining = [...line.slice(keep), ...remaining.slice(index)];
      }
    }
  });
  return lines.length ? lines : [''];
}

const dialogueCount = ({ value }: { value: string }) => `${utf8ByteLength(value)}/${DIALOGUE_MAX_BYTES} bytes`;

function sanitizeEmoteId(filename: string): string {
  let value = filename.replace(/\.[^/.]+$/, '').normalize('NFD').replace(/\p{Diacritic}/gu, '');
  value = value.replace(/[^A-Za-z0-9_]/g, '_').toLowerCase();
  if (!/^[a-z]/.test(value)) value = `a_${value}`;
  return value.replace(/_+/g, '_');
}

const selectedFontCharacterWidth = (font: PreviewFontId, character: string) => metricCharacterWidth(font, character);
const selectedFontGlyphIndex = (character: string) => metricGlyphIndex(character);

export function FontOptionPreview({ font, fontSources, paletteColors }: { font: PreviewFontId; fontSources: Record<string, string>; paletteColors: Record<string, string> }) {
  const metrics = PREVIEW_FONTS[font];
  const text = font === 'fixed8x8' ? '8x8' : '8x16';
  const width = Array.from(text).reduce((total, character) => total + selectedFontCharacterWidth(font, character), 0);
  const scale = Math.max(1, Math.min(2, 56 / Math.max(1, width), 24 / metrics.glyphHeight));
  return <span dir="ltr" style={{ width: 56, height: 28, flex: '0 0 56px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: paletteColors[metrics.image] ?? 'transparent', borderRadius: 4, overflow: 'hidden' }}>
    <span style={{ display: 'flex', alignItems: 'center', height: Math.min(24, metrics.glyphHeight * scale) }}>
      {Array.from(text).map((character, index) => <span key={`${character}-${index}`} style={{ width: selectedFontCharacterWidth(font, character) * scale, height: metrics.glyphHeight * scale, flex: `0 0 ${selectedFontCharacterWidth(font, character) * scale}px`, backgroundImage: fontSources[metrics.image] ? `url(${fontSources[metrics.image]})` : undefined, backgroundRepeat: 'no-repeat', backgroundSize: `${metrics.glyphWidth * scale}px auto`, backgroundPosition: `0 -${selectedFontGlyphIndex(character) * metrics.glyphHeight * scale}px`, imageRendering: 'pixelated' }} />)}
    </span>
  </span>;
}

type DialogueLineLayout = { left: number; width: number; rightLeft?: number; rightWidth?: number };

function samePreviewRect(left: DOMRect, right: DOMRect): boolean {
  return left.left === right.left && left.top === right.top && left.width === right.width && left.height === right.height;
}

function reverseDialogueLine(text: string): string {
  const characters: string[] = [];
  for (const character of Array.from(text)) {
    if (/\p{Mark}/u.test(character) && characters.length) characters[characters.length - 1] += character;
    else characters.push(character);
  }
  return characters.reverse().join('');
}

function DialogueGlyphText({ lines, horizontalAlign, font, fontSources, firstLineWidth, firstLineRightWidth, lineLayouts }: { lines: string[]; horizontalAlign: 'left' | 'center' | 'right'; font: PreviewFontId; fontSources: Record<string, string>; firstLineWidth?: number; firstLineRightWidth?: number; lineLayouts?: DialogueLineLayout[] }) {
  const metrics = PREVIEW_FONTS[font];
  const runs: GlyphPreviewRun[] = [];
  lines.forEach((line, lineIndex) => {
    const lineLayout = lineLayouts?.[lineIndex];
    const opacity = lineIndex >= 3 ? 0.45 : 1;
    if (lineLayout?.rightWidth && lineLayout.rightLeft !== undefined) {
      const lineWidth = measureFontText(font, line).width;
      let splitAt = -1;
      if (lineWidth > lineLayout.width) {
        for (let index = 0; index < line.length; index += 1) {
          if (line[index] === ' ' && measureFontText(font, line.slice(0, index)).width <= lineLayout.width) splitAt = index;
        }
      }
      const leftText = splitAt >= 0 ? line.slice(0, splitAt) : lineWidth <= lineLayout.width ? line : '';
      const rightText = splitAt >= 0 ? line.slice(splitAt + 1) : lineWidth <= lineLayout.width ? '' : line;
      runs.push({ text: leftText, x: lineLayout.left - 8, y: lineIndex * metrics.glyphHeight, width: lineLayout.width, align: horizontalAlign, opacity });
      runs.push({ text: rightText, x: lineLayout.rightLeft - 8, y: lineIndex * metrics.glyphHeight, width: lineLayout.rightWidth, align: 'left', opacity });
    } else if (lineIndex === 0 && firstLineWidth && firstLineRightWidth) {
      const lineWidth = measureFontText(font, line).width;
      let splitAt = -1;
      if (lineWidth > firstLineWidth) {
        for (let index = 0; index < line.length; index += 1) {
          if (line[index] === ' ' && measureFontText(font, line.slice(0, index)).width <= firstLineWidth) splitAt = index;
        }
      }
      const leftText = splitAt >= 0 ? line.slice(0, splitAt) : lineWidth <= firstLineWidth ? line : '';
      const rightText = splitAt >= 0 ? line.slice(splitAt + 1) : lineWidth <= firstLineWidth ? '' : line;
      runs.push({ text: leftText, x: 0, y: 0, width: firstLineWidth, align: horizontalAlign, opacity });
      runs.push({ text: rightText, x: firstLineWidth, y: 0, width: firstLineRightWidth, align: 'left', opacity });
    } else if (lineLayout) {
      runs.push({ text: line, x: lineLayout.left - 8, y: lineIndex * metrics.glyphHeight, width: lineLayout.width, align: horizontalAlign, opacity });
    } else {
      runs.push({ text: line, x: 0, y: lineIndex * metrics.glyphHeight, width: dialogueLineWidth, align: horizontalAlign, opacity });
    }
  });
  return <GlyphPreviewCanvas font={font} fontSources={fontSources} runs={runs} width={dialogueLineWidth} height={Math.max(metrics.glyphHeight, lines.length * metrics.glyphHeight)} />;
}

function GlyphPreviewCanvas({ font, fontSources, runs, width, height }: { font: PreviewFontId; fontSources: Record<string, string>; runs: GlyphPreviewRun[]; width: number; height: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewKey = useId();
  const metrics = PREVIEW_FONTS[font];
  const source = fontSources[metrics.image];
  const signature = JSON.stringify([font, source, width, height, runs]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!source) {
      canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    // Assigning canvas dimensions clears its bitmap even when the size is
    // unchanged. Preserve the previous frame while the worker draws the next.
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    let cancelled = false;
    let cancelRender: () => void = () => {};
    void renderGlyphPreview(canvas, previewKey, font, source, width, height, runs).then(cancel => {
      if (cancelled) cancel();
      else cancelRender = cancel;
    });
    return () => { cancelled = true; cancelRender(); };
  // signature captures the render payload while avoiding a new effect for an equivalent run list.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, previewKey]);
  return <canvas ref={canvasRef} aria-hidden="true" style={{ display: 'block', width, height, imageRendering: 'pixelated' }} />;
}

type DialoguePreviewTarget = { eventId: string; anchor: DOMRect };
type DialoguePreviewProps = DialoguePreviewTarget & { text: string; resolveText: (text: string) => string; showFrame: boolean; rtl: boolean; horizontalAlign: 'left' | 'center' | 'right'; verticalAlign: 'top' | 'center' | 'bottom'; font: PreviewFontId; avatarSource: string; avatarSize: number; avatarPlacement: 'inside' | 'frame-top' | 'above' | 'free'; avatarAnchor: string; avatarX: number; avatarY: number };

function DialoguePreview({ eventId, text, resolveText, anchor, frameSource, showFrame, rtl, horizontalAlign, verticalAlign, font, fontSources, avatarSource, avatarClip, pauseIndicator, avatarSize, avatarPlacement, avatarAnchor, avatarX, avatarY, choicePrompt, cursorSource, backgroundColor = '#fff' }: DialoguePreviewProps & { frameSource: string; fontSources: Record<string, string>; avatarClip?: UiImageClipPreviewProps; pauseIndicator?: { source: string; clip?: UiImageClipPreviewProps }; choicePrompt?: string; cursorSource?: string; backgroundColor?: string }) {
  const { t } = useI18n();
  const liveDraft = useLivePreviewDraft(eventId, 'dialogue');
  const shownText = resolveText(liveDraft ?? text);
  const height = 160;
  const placement = useEventPreviewPosition(anchor, 240, height);
  const frameTop = verticalAlign === 'top' ? 0 : verticalAlign === 'center' ? 48 : 96;
  const textTop = verticalAlign === 'top' ? 8 : verticalAlign === 'center' ? 56 : 104;
  const portraitLeft = avatarPlacement === 'free' ? avatarX
    : avatarAnchor === 'right' || avatarAnchor === 'top-right' || avatarAnchor === 'bottom-right'
      ? 240 - 8 - avatarSize
      : avatarAnchor === 'left' || avatarAnchor === 'top-left' || avatarAnchor === 'bottom-left'
        ? 8 : (240 - avatarSize) / 2;
  const portraitTop = avatarPlacement === 'free' ? avatarY
    : avatarPlacement === 'inside' ? frameTop + (avatarAnchor === 'bottom-left' || avatarAnchor === 'bottom-right' ? 64 - 8 - avatarSize : 8)
      : avatarPlacement === 'above' ? frameTop - avatarSize - 4 : frameTop + 4 - avatarSize / 2;
  const portraitOverText = Boolean(avatarSource || avatarClip) && (avatarPlacement === 'inside' || avatarPlacement === 'frame-top');
  const centeredTopPortrait = portraitOverText && avatarPlacement === 'frame-top' && avatarAnchor === 'center';
  const hasPortrait = Boolean(avatarSource || avatarClip);
  const pauseOnLeft = hasPortrait && portraitLeft + avatarSize > 216 ? true : hasPortrait && portraitLeft < 24 ? false : rtl;
  const contentLeft = 8 + (pauseIndicator && pauseOnLeft ? 16 : 0);
  const contentRight = 232 - (pauseIndicator && !pauseOnLeft ? 16 : 0);
  const textArea = { left: 8, width: contentRight - contentLeft };
  const firstLineWidth = centeredTopPortrait
    ? Math.max(8, portraitLeft - 4 - contentLeft)
    : undefined;
  const firstLineRightWidth = centeredTopPortrait ? Math.max(8, contentRight - portraitLeft - avatarSize - 4) : undefined;
  const lineLayouts = useMemo<DialogueLineLayout[] | undefined>(() => {
    if (!portraitOverText && !pauseIndicator) return undefined;
    const useLeftTextArea = avatarAnchor === 'right' || avatarAnchor === 'top-right' || avatarAnchor === 'bottom-right'
      || (avatarAnchor === 'center' && horizontalAlign === 'right');
    return Array.from({ length: 3 }, (_, row) => {
      const rowTop = textTop + row * 16;
      const overlapsPortrait = portraitTop < rowTop + 16 && portraitTop + avatarSize > rowTop;
      if (!portraitOverText || !overlapsPortrait) return { left: contentLeft, width: contentRight - contentLeft };
      if (avatarPlacement === 'frame-top' && avatarAnchor === 'center') {
        const rightLeft = portraitLeft + avatarSize + 4;
        return {
          left: contentLeft,
          width: Math.max(8, portraitLeft - 4 - contentLeft),
          rightLeft,
          rightWidth: Math.max(8, contentRight - rightLeft),
        };
      }
      return useLeftTextArea
        ? { left: contentLeft, width: Math.max(8, portraitLeft - 4 - contentLeft) }
        : { left: portraitLeft + avatarSize + 4, width: Math.max(8, contentRight - (portraitLeft + avatarSize + 4)) };
    });
  }, [portraitOverText, pauseIndicator, avatarPlacement, avatarAnchor, horizontalAlign, textTop, portraitTop, avatarSize, portraitLeft, contentLeft, contentRight]);
  const firstRowFlowWidth = centeredTopPortrait
    ? (firstLineWidth ?? 0) + (firstLineRightWidth ?? 0)
    : textArea.width;
  const rowWidths = lineLayouts?.map(layout => layout.width + (layout.rightWidth ?? 0));
  const lines = useMemo(() => wrapDialogueText(shownText, font, textArea.width, firstRowFlowWidth, rowWidths), [shownText, font, textArea.width, firstRowFlowWidth, rowWidths]);
  const pageLines = pauseIndicator ? lines.slice(0, 3) : lines;
  const visualLines = rtl ? pageLines.map(reverseDialogueLine) : pageLines;
  const cursorLine = choicePrompt === undefined ? -1 : wrapDialogueText(choicePrompt, font, textArea.width, firstRowFlowWidth, rowWidths).length;
  // The engine canvas is immediately to the left of the RightPanel. Keep the
  // preview there, aligned with the hovered dialogue field instead of covering
  // the event editor itself.
  if (!placement) return null;
  return createPortal(
    <div dir="ltr" aria-label={t("dialogue.events.dialoguePreview")} style={{
      position: 'fixed', left: placement.left, top: placement.top, width: 240, height, zIndex: 2000,
      boxSizing: 'border-box', color: '#111',
      background: backgroundColor, imageRendering: 'pixelated', pointerEvents: 'none', isolation: 'isolate',
      overflow: 'visible', fontFamily: 'monospace', fontSize: 8, lineHeight: '16px',
      whiteSpace: 'pre-wrap', wordBreak: 'break-word', textAlign: horizontalAlign,
    }}>
      <div aria-hidden="true" style={{ position: 'absolute', left: 0, top: frameTop, width: '100%', height: 64, boxSizing: 'border-box', border: '8px solid transparent', borderImage: `url(${frameSource}) 8 fill / 8px / 0 stretch`, filter: showFrame ? 'none' : 'grayscale(1)', opacity: showFrame ? 1 : 0.5, zIndex: 0 }} />
      <div style={{ position: 'absolute', left: textArea.left, top: textTop, width: textArea.width, boxSizing: 'border-box', zIndex: 1 }}><DialogueGlyphText lines={visualLines} horizontalAlign={horizontalAlign} font={font} fontSources={fontSources} firstLineWidth={firstLineWidth} firstLineRightWidth={firstLineRightWidth} lineLayouts={lineLayouts} /></div>
      {avatarClip
        ? <div style={{ position: 'absolute', left: portraitLeft, top: portraitTop, zIndex: 2 }}><UiImageClipPreview {...avatarClip} /></div>
        : avatarSource && <img src={avatarSource} alt="" style={{ position: 'absolute', left: portraitLeft, top: portraitTop, width: avatarSize, height: avatarSize, imageRendering: 'pixelated', objectFit: 'contain', zIndex: 2 }} />}
      {cursorSource && cursorLine >= 0 && <img src={cursorSource} alt="" data-testid="dialogue-choice-cursor" style={{ position: 'absolute', left: 16, top: textTop + cursorLine * 16 + 8, transform: 'translate(-50%, -50%)', imageRendering: 'pixelated', zIndex: 3 }} />}
      {pauseIndicator && lines.length > 3 && <div data-testid="dialogue-pause-preview" style={{ position: 'absolute', left: pauseOnLeft ? 8 : 216, top: textTop + 36, zIndex: 3 }}>
        {pauseIndicator.clip ? <UiImageClipPreview {...pauseIndicator.clip} /> : <img src={pauseIndicator.source} alt="" width={16} height={16} />}
      </div>}
    </div>,
    document.body,
  );
}

function clipMenuOption(option: string, font: PreviewFontId, width: number): string {
  let clipped = '';
  for (const character of Array.from(option)) {
    const next = clipped + character;
    if (measureFontText(font, next).width > width) break;
    clipped = next;
  }
  return clipped;
}

type ChoiceMenuArgs = {
  dialogueFont?: string;
  prompt?: string;
  optionA?: string;
  optionB?: string;
  options?: string[];
  verticalAlign?: 'top' | 'center' | 'bottom';
  horizontalAlign?: 'left' | 'center' | 'right';
  showFrame?: boolean;
  rtl?: boolean;
  showTitle?: boolean;
  columns?: number;
  position?: import('../../../../../shared/menuLayout').MenuPosition;
  optionOrder?: string;
};

export function ChoiceMenuPreview({ eventId = '', args, anchor, frameSource, fontSources, cursorSource, selectedIndex, supportsColumns = true, backgroundColor = '#fff' }: { eventId?: string; args: ChoiceMenuArgs; anchor: DOMRect; frameSource: string; fontSources: Record<string, string>; cursorSource: string; selectedIndex: number; supportsColumns?: boolean; backgroundColor?: string }) {
  const { t } = useI18n();
  const promptDraft = useLivePreviewDraft(eventId, 'prompt');
  const optionADraft = useLivePreviewDraft(eventId, 'optionA');
  const optionBDraft = useLivePreviewDraft(eventId, 'optionB');
  const liveArgs: ChoiceMenuArgs = { ...args, prompt: promptDraft ?? args.prompt, optionA: optionADraft ?? args.optionA, optionB: optionBDraft ?? args.optionB };
  const placement = useEventPreviewPosition(anchor, 240, 160);
  const layout = getMenuLayout(liveArgs, supportsColumns);
  const selected = Math.min(selectedIndex, Math.max(0, layout.options.length - 1));
  const page = Math.floor(selected / layout.capacity);
  const frameTop = liveArgs.verticalAlign === 'top' ? 0 : liveArgs.verticalAlign === 'center' ? 48 : 96;
  const frameOffset = layout.position === 'dialogue' ? frameTop + 8 : 0;
  const promptX = layout.position === 'right' ? 240 - layout.areaWidth + 8 : layout.position === 'left' ? 8 : 8;
  const promptWidth = layout.promptWidth;
  const font = args.dialogueFont === 'fixed8x8' ? 'fixed8x8' : 'fixed8x16';
  const optionTextOffset = Math.max(0, (16 - PREVIEW_FONTS[font].glyphHeight) / 2);
  const align = liveArgs.horizontalAlign ?? 'left';
  if (!placement) return null;
  return createPortal(<div dir="ltr" aria-label={t('events.menu.preview')} data-testid="menu-preview" style={{ position: 'fixed', left: placement.left, top: placement.top, width: 240, height: 160, zIndex: 2000, background: backgroundColor, pointerEvents: 'none', imageRendering: 'pixelated', boxShadow: '0 4px 18px #0006' }}>
    {layout.position !== 'full-screen' && <div data-testid="menu-frame" style={{ position: 'absolute', left: layout.position === 'right' ? 240 - layout.areaWidth : layout.position === 'left' ? 0 : 0, top: layout.position === 'dialogue' ? frameTop : 0, width: layout.position === 'dialogue' ? 240 : layout.areaWidth, height: layout.position === 'dialogue' ? 64 : 160, boxSizing: 'border-box', border: '8px solid transparent', borderImage: `url(${frameSource}) 8 fill / 8px / 0 stretch`, filter: liveArgs.showFrame === false ? 'grayscale(1)' : 'none', opacity: liveArgs.showFrame === false ? 0.5 : 1 }} />}
    <div style={{ position: 'absolute', left: promptX, top: frameOffset + (layout.position === 'dialogue' ? 0 : 8), width: promptWidth }}><DialogueGlyphText lines={liveArgs.rtl === true ? layout.promptLines.slice(0, 2).map(reverseDialogueLine) : layout.promptLines.slice(0, 2)} horizontalAlign={align} font={font} fontSources={fontSources} /></div>
    {layout.options.map((option, index) => {
      const cell = menuOptionCell(index, layout);
      if (cell.page !== page) return null;
      const visibleOption = clipMenuOption(option, font, layout.optionWidth);
      const width = measureFontText(font, visibleOption).width;
      const offset = align === 'right' ? layout.optionWidth - width : align === 'center' ? (layout.optionWidth - width) / 2 : 0;
      const visualOption = liveArgs.rtl === true ? reverseDialogueLine(visibleOption) : visibleOption;
      return <React.Fragment key={index}><div data-menu-option={index} style={{ position: 'absolute', left: cell.x + (liveArgs.rtl === true ? 0 : 16), top: frameOffset + cell.y + optionTextOffset, width: layout.optionWidth, overflow: 'hidden' }}><DialogueGlyphText lines={[visualOption]} horizontalAlign={align} font={font} fontSources={fontSources} /></div>
        {index === selected && (cursorSource ? <img src={cursorSource} alt="" data-testid="menu-cursor" style={{ position: 'absolute', left: liveArgs.rtl === true ? cell.x + offset + width + 8 : cell.x + 8 + offset, top: frameOffset + 8 + cell.y, transform: `translate(-50%, -50%) scaleX(${liveArgs.rtl === true ? -1 : 1})`, imageRendering: 'pixelated' }} /> : <div style={{ position: 'absolute', left: liveArgs.rtl === true ? cell.x + offset + width + 8 : cell.x + offset, top: frameOffset + cell.y + optionTextOffset }}><DialogueGlyphText lines={[liveArgs.rtl === true ? '<' : '>']} horizontalAlign="left" font={font} fontSources={fontSources} /></div>)}</React.Fragment>;
    })}
  </div>, document.body);
}

function groupImageOptionsBySize<T extends { size?: number }>(options: T[], sizes: number[]) {
  const groups = sizes.flatMap(size => {
    const matches = options.filter(option => option.size === size);
    return matches.length ? [{ label: `${size}×${size}`, options: matches }] : [];
  });
  return [...groups, ...options.filter(option => !sizes.some(size => option.size === size))];
}

function EmotePreview({ anchor, source, clip, actor, originX, originY, size, distance, duration, move, fadeIn, fadeOut, background }: {
  anchor: DOMRect; source: string; clip?: UiImageClipPreviewProps; actor?: string; originX: number; originY: number; size: number; distance: number;
  duration: number; move: boolean; fadeIn: boolean; fadeOut: boolean; background: string;
}) {
  const { t } = useI18n();
  const sprite = useRef<HTMLElement | null>(null);
  const [clipFrame, setClipFrame] = useState(0);
  const placement = useEventPreviewPosition(anchor, 240, 160);
  const scale = Math.min(2, 112 / Math.max(1, distance + size / 2 + (move ? 8 : 0)));
  const visible = Boolean(placement);
  useEffect(() => {
    const image = sprite.current;
    if (!image) return;
    let request = 0;
    let lastFrame = -1;
    let lastClipFrame = -1;
    const start = performance.now();
    const delay = spriteClipFrameDelay(clip?.speed ?? 0);
    const frames = spriteClipFrameCount(clip?.clip);
    const fadeFrames = Math.max(1, Math.min(8, Math.floor(duration / (fadeIn && fadeOut ? 2 : 1))));
    const animate = (now: number) => {
      const frame = Math.floor(Math.max(0, now - start) * 60 / 1000) % (duration + 36);
      if (frame !== lastFrame) {
        lastFrame = frame;
        const enter = fadeIn ? Math.floor(frame * 16 / fadeFrames) : 16;
        const exit = fadeOut ? Math.floor((duration - 1 - frame) * 16 / fadeFrames) : 16;
        image.style.opacity = String(frame < duration ? Math.max(0, Math.min(16, enter, exit)) / 16 : 0);
        image.style.transform = `translateY(${-(move ? Math.min(frame, 8) : 0)}px)`;
        if (clip && frame < duration) {
          const elapsed = delay ? Math.floor(frame / delay) : 0;
          const index = frames ? clip.mode === 'once' ? Math.min(elapsed, frames - 1) : elapsed % frames : 0;
          const frameIndex = clip.reverse && frames ? frames - 1 - index : index;
          if (frameIndex !== lastClipFrame) {
            lastClipFrame = frameIndex;
            setClipFrame(frameIndex);
          }
        }
      }
      request = requestAnimationFrame(animate);
    };
    animate(start);
    return () => cancelAnimationFrame(request);
  }, [visible, source, actor, originX, originY, size, distance, duration, move, fadeIn, fadeOut, clip?.source, clip?.clip, clip?.speed, clip?.mode, clip?.reverse]);
  if (!placement) return null;
  return createPortal(
    <div data-testid="emote-preview" aria-label={t('dialogue.events.emote')} style={{ position: 'fixed', ...placement, width: 240, height: 160, zIndex: 2000, overflow: 'hidden', pointerEvents: 'none', background, boxShadow: '0 4px 18px #0006' }}>
      <div style={{ position: 'absolute', left: 120, top: 124, transform: `scale(${scale})`, transformOrigin: '0 0', imageRendering: 'pixelated' }}>
        {actor && <img src={actor} alt="" style={{ position: 'absolute', left: -originX, top: -originY }} />}
        <span style={{ position: 'absolute', left: -2, top: -2, width: 5, height: 5, border: '1px solid white', boxShadow: '0 0 0 1px #0009' }} />
        {clip
          ? <div ref={node => { sprite.current = node; }} style={{ position: 'absolute', left: -size / 2, top: -distance - size / 2, opacity: 0 }}>
            <UiImageClipPreview {...clip} mode="frame" frame={clipFrame} />
          </div>
          : <img ref={node => { sprite.current = node; }} src={source} alt="" width={size} height={size} style={{ position: 'absolute', left: -size / 2, top: -distance - size / 2, opacity: 0 }} />}
      </div>
    </div>, document.body);
}

function UiElementPreview({ eventId = '', text, anchor, x, y, font, fontSources, image, spriteClip, backgroundColor = '#000', effect }: { eventId?: string; text: string; anchor: DOMRect; x: number; y: number; font: PreviewFontId; fontSources: Record<string, string>; image?: string; spriteClip?: UiImageClipPreviewProps; backgroundColor?: string; effect?: { id: string; animation: 'move' | 'blink' | 'wave' | 'fade'; targetX: number; targetY: number; speed: number; durationFrames?: number } }) {
  const { t } = useI18n();
  const liveDraft = useLivePreviewDraft(eventId, 'uiText');
  const [waveFrame, setWaveFrame] = useState(0);
  useEffect(() => {
    setWaveFrame(0);
    if (effect?.animation !== 'wave') return;
    let frame: number;
    const started = performance.now();
    const tick = (now: number) => {
      const elapsed = Math.floor((now - started) * 60 / 1000);
      if (effect.durationFrames && elapsed >= effect.durationFrames) { setWaveFrame(0); return; }
      setWaveFrame(elapsed);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [effect?.id, effect?.animation, effect?.speed, effect?.durationFrames]);
  const width = 240;
  const height = 160;
  const placement = useEventPreviewPosition(anchor, width, height);
  if (!placement) return null;
  const metrics = PREVIEW_FONTS[font];
  const rows = (liveDraft ?? text).split('\n');
  const waveOffsets = [0, 1, 2, 2, 3, 3, 4, 4, 4, 4, 4, 3, 3, 2, 2, 1, 0, -1, -2, -2, -3, -3, -4, -4, -4, -4, -4, -3, -3, -2, -2, -1];
  let glyph = 0;
  const phase = (waveFrame * Math.max(1, Math.round((effect?.speed ?? 1) * 16))) % 1920;
  const runs = effect?.animation === 'wave' ? rows.flatMap((row, rowIndex) => {
    let cursor = 0;
    return Array.from(row).map(character => {
      const advance = metricCharacterWidth(font, character);
      const offset = waveFrame ? waveOffsets[(Math.floor(phase * 32 / 1920) + glyph * 4) % 32] : 0;
      if (character.trim()) ++glyph;
      const run = { text: character, x: cursor, y: rowIndex * metrics.glyphHeight + offset, width: advance, align: 'left' as const };
      cursor += advance;
      return run;
    });
  }) : rows.map((row, rowIndex) => ({ text: row, x: 0, y: rowIndex * metrics.glyphHeight, width, align: 'left' as const }));
  const animationName = `ui-preview-${effect?.id.replace(/[^a-zA-Z0-9_-]/g, '') || 'event'}`;
  const speed = Math.max(0.0625, effect?.speed ?? 1);
  const moveDuration = Math.max(0.05, Math.hypot(effect ? effect.targetX - x : 0, effect ? effect.targetY - y : 0) / speed / 60);
  const effectCss = effect?.animation === 'move'
    ? `@keyframes ${animationName}{to{transform:translate(${effect.targetX - x}px,${effect.targetY - y}px)}}`
    : effect?.animation === 'blink'
      ? `@keyframes ${animationName}{0%,49%{opacity:1}50%,100%{opacity:0}}`
      : effect?.animation === 'fade'
        ? `@keyframes ${animationName}{0%,100%{opacity:1}50%{opacity:0}}`
        : '';
  const effectDuration = effect?.animation === 'move' ? `${moveDuration}s` : `${Math.max(0.05, 2 / speed)}s`;
  const iterationCount = effect && effect.animation !== 'move' && effect.durationFrames ? effect.durationFrames / 60 * speed / 2 : 'infinite';
  const isImage = Boolean(image || spriteClip);

  return createPortal(
    <div dir="ltr" aria-label={t(isImage ? "events.ui.imagePreview" : "world.scene.uiTextPreview")} style={{ position: 'fixed', left: placement.left, top: placement.top, width, height, zIndex: 2000, overflow: 'hidden', background: backgroundColor, color: '#fff', pointerEvents: 'none', imageRendering: 'pixelated', boxShadow: '0 4px 18px rgba(0,0,0,.35)' }}>
      {effectCss && <style>{effectCss}</style>}
      <div style={{ position: 'absolute', left: x, top: isImage ? y : y - 4, fontSize: 0, lineHeight: 0, animation: effectCss ? `${animationName} ${effectDuration} ${effect?.animation === 'move' ? 'linear forwards' : effect?.animation === 'fade' ? 'linear' : 'steps(1,end)'} ${iterationCount}` : undefined }}>
      {spriteClip
        ? <div style={{ transform: effect?.animation === 'wave' ? `translateY(${waveOffsets[Math.floor(phase * 32 / 1920)]}px)` : undefined }}><UiImageClipPreview {...spriteClip} /></div>
        : image
        ? <img src={image} alt="" style={{ display: 'block', imageRendering: 'pixelated', transform: effect?.animation === 'wave' ? `translateY(${waveOffsets[Math.floor(phase * 32 / 1920)]}px)` : undefined }} />
        : <GlyphPreviewCanvas font={font} fontSources={fontSources} runs={runs.map(run => ({ ...run, y: run.y + 4 }))} width={240} height={168} />}
      </div>
    </div>,
    document.body,
  );
}

type HBlankOptions = {
  colorStart?: string; colorEnd?: string;
  edgeSoftness?: unknown;
  followActor?: boolean; deadZoneWidth?: unknown; deadZoneHeight?: unknown;
  startLine?: unknown; endLine?: unknown;
  amplitude?: unknown; wavelength?: unknown; phase?: unknown; phaseSpeed?: unknown;
  durationFrames?: unknown; waveform?: string; axis?: string;
  target?: string; actorPreviewSrc?: string;
} & Partial<Record<typeof spotlightGeometry[number]['field'], unknown>>;

const hblankLineRange = [
  { field: 'startLine', min: 0, max: 159, initial: 0 },
  { field: 'endLine', min: 0, max: 159, initial: 159 },
] as const;

const hblankWaveFields = [
  { field: 'amplitude', min: 0, max: 48, initial: 8 },
  { field: 'wavelength', min: 2, max: 160, initial: 32 },
  { field: 'phase', min: 0, max: 255, initial: 0 },
  { field: 'phaseSpeed', min: -32, max: 32, initial: 4 },
  { field: 'durationFrames', min: 0, max: 3600, initial: 0 },
] as const;

const hblankWaveforms = ['sine', 'triangle', 'saw', 'square'] as const;

function previewNumericLiteral(raw: unknown, fallback: number, min: number, max: number): number {
  const value = normalizeNumericValue(raw ?? fallback);
  return value.kind === 'number' ? Math.max(min, Math.min(max, value.value)) : fallback;
}

function HBlankWavePreview({ options, source }: { options: HBlankOptions; source: React.RefObject<HTMLDivElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [start, configuredEnd] = hblankLineRange.map(({ field, min, max, initial }) =>
    previewNumericLiteral(options[field], initial, min, max));
  const end = Math.max(start, configuredEnd);
  const [amplitude, wavelength, initialPhase, speed, duration] = hblankWaveFields.map(({ field, min, max, initial }) =>
    previewNumericLiteral(options[field], initial, min, max));
  const { waveform } = options;
  const actor = options.target === 'actor';
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    let animation: number;
    let firstFrame: number | undefined;
    let previousFrame = -1;
    const draw = (timestamp: number) => {
      firstFrame ??= timestamp;
      const elapsed = Math.floor((timestamp - firstFrame) * 60 / 1000);
      const frame = duration ? elapsed % (duration + 30) : elapsed & 255;
      if (frame !== previousFrame) {
        previousFrame = frame;
        const image = source.current?.querySelector('img');
        const imageReady = image?.complete && image.naturalWidth && image.naturalHeight;
        const strength = duration ? amplitude * Math.max(0, 1 - frame / duration) : amplitude;
        const sampleAt = (y: number) => {
          if (y < start || y > end) return 0;
          const phase = (Math.floor((y - start) * 256 / wavelength) + initialPhase + speed * frame) & 255;
          switch (waveform) {
            case 'triangle': return (phase < 128 ? phase * 2 - 128 : 384 - phase * 2) / 128;
            case 'saw': return (phase - 128) / 128;
            case 'square': return phase < 128 ? 1 : -1;
            default: return Math.sin(phase * Math.PI / 128);
          }
        };
        context.clearRect(0, 0, 240, 160);
        context.imageSmoothingEnabled = false;
        context.fillStyle = '#ffffff';
        for (let y = 0; y < 160; y += 1) {
          const offset = Math.round(sampleAt(y) * strength);
          if (!imageReady) {
            context.fillRect(120 + offset, y, 1, 1);
            continue;
          }
          const scale = actor ? Math.min(2, 200 / image.naturalWidth, 140 / image.naturalHeight) :
            Math.max(240 / image.naturalWidth, 160 / image.naturalHeight);
          const drawWidth = actor ? Math.round(image.naturalWidth * scale) : 240;
          const drawHeight = actor ? Math.round(image.naturalHeight * scale) : 160;
          const sw = drawWidth / scale;
          const sh = drawHeight / scale;
          const x = (image.naturalWidth - sw) / 2;
          const row = (options.axis === 'y' ? y - offset : y) - (160 - drawHeight) / 2;
          if (row < 0 || row >= drawHeight) continue;
          const sy = (image.naturalHeight - sh) / 2 + row / scale;
          const dx = options.axis === 'y' ? 0 : offset;
          context.drawImage(image, x, sy, sw, 1 / scale, (240 - drawWidth) / 2 + dx, y, drawWidth, 1);
          if (!actor && dx) context.drawImage(image, x, sy, sw, 1 / scale, dx > 0 ? dx - 240 : dx + 240, y, 240, 1);
        }
      }
      animation = requestAnimationFrame(draw);
    };
    animation = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animation);
  }, [start, end, amplitude, wavelength, initialPhase, speed, duration, waveform, options.axis, actor, source]);
  return <canvas ref={canvas} aria-hidden="true" width={240} height={160}
    style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />;
}

function SpotlightSpriteCost({ intensity, centerX, centerY, radiusX, radiusY, edgeSoftness, followActor }: Parameters<typeof spotlightSpriteBudget>[0]) {
  const { t } = useI18n();
  const { count, upperBound } = useMemo(
    () => spotlightSpriteBudget({ intensity, centerX, centerY, radiusX, radiusY, edgeSoftness, followActor }),
    [intensity, centerX, centerY, radiusX, radiusY, edgeSoftness, followActor],
  );
  return <Typography.Text type="secondary" aria-live="polite" style={{ display: 'block' }}>
    {t(upperBound ? 'events.spriteCost.spotlightUpTo' : 'events.spriteCost.spotlight', { count })}
  </Typography.Text>;
}

function SpotlightPreviewMask({ options, strength }: { options: HBlankOptions; strength: number }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [cx, cy, rx, ry] = spotlightGeometry.map(({ field, min, max, initial }) =>
    Math.trunc(previewNumericLiteral(options[field], initial, min, max)));
  const softness = Math.trunc(previewNumericLiteral(options.edgeSoftness, 0, 0, 32));
  const zoneWidth = Math.trunc(previewNumericLiteral(options.deadZoneWidth, 0, 0, 240));
  const zoneHeight = Math.trunc(previewNumericLiteral(options.deadZoneHeight, 0, 0, 160));
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const mask = context.createImageData(240, 160);
    for (let y = 0; y < mask.height; y += 1) {
      for (let x = 0; x < mask.width; x += 1) {
        const expansion = spotlightEdgeExpansion(softness, x, y);
        const a = rx + expansion;
        const b = ry + expansion;
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx * b * b > a * a * (b * b - dy * dy)) {
          mask.data[(y * mask.width + x) * 4 + 3] = Math.round(255 * strength);
        }
      }
    }
    context.putImageData(mask, 0, 0);
  }, [cx, cy, rx, ry, softness, strength]);
  return <>
    <canvas ref={canvas} aria-hidden="true" width={240} height={160}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
    {options.followActor && (zoneWidth > 0 || zoneHeight > 0) && <div role="img" aria-label={t('events.hblank.spotlightDeadZone')}
      style={{ position: 'absolute', left: cx - Math.ceil(zoneWidth / 2), top: cy - Math.ceil(zoneHeight / 2),
        width: Math.max(1, zoneWidth), height: Math.max(1, zoneHeight), outline: '1px solid #73d13d',
        outlineOffset: -1, background: '#73d13d30' }} />}
  </>;
}

function HBlankEffectPreview({ eventId, layerId, preset, intensity, anchor, options }: { eventId: string; layerId: number; preset: string; intensity: number; anchor: DOMRect; options: HBlankOptions }) {
  const { t } = useI18n();
  const { scene } = useEventScene();
  const source = useRef<HTMLDivElement>(null);
  const strength = Math.max(0, Math.min(16, intensity)) / 16;
  const width = 240;
  const height = 160;
  const placement = useEventPreviewPosition(anchor, width, height);
  if (!placement) return null;
  const startLine = previewNumericLiteral(options.startLine, 0, 0, 159);
  const endLine = previewNumericLiteral(options.endLine, 159, startLine, 159);
  const colorStart = options.colorStart ?? '#0000ff';
  const backdrop = preset === 'backdrop_gradient'
    ? `linear-gradient(to bottom, ${colorStart} ${startLine}px, color-mix(in srgb, ${colorStart}, ${options.colorEnd ?? '#ff0000'} ${strength * 100}%) ${endLine}px)`
    : '#000';
  const overlayStyle: React.CSSProperties = preset === 'backdrop_gradient' ? {}
    : preset === 'palette_wave'
      ? { background: `linear-gradient(to bottom, transparent 35%, rgba(80,255,80,${strength}) 48%, rgba(80,255,80,${strength}) 58%, transparent 72%)` }
      : preset === 'green_swap'
        ? { background: 'transparent' }
        : { background: `repeating-linear-gradient(to bottom, transparent 0 3px, rgba(0,0,0,${strength * 0.5}) 3px 6px)` };

  return createPortal(
    <div aria-label={t(preset === 'spotlight' ? 'events.hblank.spotlightPreview' : "dialogue.events.hBlankEffectPreview")} style={{ position: 'fixed', left: placement.left, top: placement.top, width, height, zIndex: 2000, overflow: 'hidden', background: backdrop, pointerEvents: 'none', imageRendering: 'pixelated', boxShadow: '0 4px 18px rgba(0,0,0,.35)' }}>
      {preset === 'spotlight' && scene && <SceneLayersThumbnail scene={scene} alt={scene.name || scene.id} width={width} height={height} />}
      {preset !== 'spotlight' && preset !== 'backdrop_gradient' && <div ref={source} style={{ visibility: preset === 'position_wave' ? 'hidden' : 'visible' }}>
        {preset === 'position_wave' && options.target === 'actor'
          ? options.actorPreviewSrc && <img src={options.actorPreviewSrc} alt="" />
          : <CurrentBackgroundThumbnail eventId={eventId} layerId={layerId} width={width} height={height} greenSwap={preset === 'green_swap'} />}
      </div>}
      {preset === 'spotlight' ? <SpotlightPreviewMask options={options} strength={strength} />
        : preset === 'position_wave' ? <HBlankWavePreview options={options} source={source} />
        : <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...overlayStyle }} />}
    </div>,
    document.body,
  );
}

function HBlankPreviewArea({ eventId, layerId, preset, intensity, options, children }: { eventId: string; layerId: number; preset: string; intensity: number; options: HBlankOptions; children: React.ReactNode }) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const showPreview = () => {
    const rect = fieldRef.current?.getBoundingClientRect();
    if (rect) {
      window.dispatchEvent(new CustomEvent('gba-studio:event-preview-open', { detail: { eventId } }));
      setAnchor(rect);
    }
  };
  useEventPreviewArea(fieldRef, eventId, showPreview, () => setAnchor(null));
  useEffect(() => {
    if (!anchor) return undefined;
    const updatePosition = () => {
      const rect = fieldRef.current?.getBoundingClientRect();
      if (rect) setAnchor(current => current ? rect : null);
      else setAnchor(null);
    };
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [Boolean(anchor)]);

  return <div ref={fieldRef}>
    {children}
    {anchor && <HBlankEffectPreview eventId={eventId} layerId={layerId} preset={preset} intensity={intensity} anchor={anchor} options={options} />}
  </div>;
}

/** Inspector for runtime events that previously appeared as unconfigurable nodes. */
export default function RuntimeEventPanel({ event, customTitle, onValueChange }: Props) {
  const { t } = useI18n();
  const sceneEventActive = useContext(SceneEventActivity);
  const eventScript = useContext(EventScriptContext);
  const self = useActorSelf();
  const { elementSelected: selectedResource, scenes: allScenes, scripts: reusableScripts, variables: globalVariables, settings, settingUtils, spriteResources, prefabs } = useAppContexts();
  const elementSelected = selectedResource?._resourceType === 'scene' ? selectedResource : null;
  const parameters = useScriptParameterVariables();
  const variables = { variables: [...parameters, ...globalVariables.variables.filter(isActiveProjectEntry)] };
  const { scene: eventScene } = useEventScene();
  const triggerSelf = useTriggerSelf();
  const singleLayerScene = eventScene?.sceneType === ETypeScene.LOGO || eventScene?.sceneType === ETypeScene.POINTNCLICK;
  const { notification } = App.useApp();
  const [musicAssets, setMusicAssets] = useState<Awaited<ReturnType<typeof loadMusicAssets>>>();
  const [trackerMusicProjects, setTrackerMusicProjects] = useState<Awaited<ReturnType<typeof loadTrackerMusicProjects>>>();
  const [musicLoading, setMusicLoading] = useState(false);
  const [sfxModalOpen, setSfxModalOpen] = useState(false);
  const [sfxDraft, setSfxDraft] = useState<any>();
  const [soundAssetPath, setSoundAssetPath] = useState('');
  const [soundFiles, setSoundFiles] = useState<Awaited<ReturnType<typeof loadSoundAssets>>>([]);
  const [sfxProjectFiles, setSfxProjectFiles] = useState<string[]>([]);
  const [emoteFiles, setEmoteFiles] = useState<string[]>([]);
  const [emoteSizes, setEmoteSizes] = useState<Record<string, number>>({});
  const [emotePreviews, setEmotePreviews] = useState<Record<string, string>>({});
  const [emoteIdsByName, setEmoteIdsByName] = useState<Record<string, string>>({});
  const [avatarIdsByName, setAvatarIdsByName] = useState<Record<string, string>>({});
  const [emoteImagePath, setEmoteImagePath] = useState('');
  const [avatarFiles, setAvatarFiles] = useState<string[]>([]);
  const [dialogueUiLocalPath, setDialogueUiLocalPath] = useState('');
  const [dialogueUiAssets, setDialogueUiAssets] = useState<Array<{ id: string; name: string; path: string }>>([]);
  const [avatarImagePath, setAvatarImagePath] = useState('');
  const [avatarPreviewSources, setAvatarPreviewSources] = useState<Record<string, string>>({});
  const [avatarDimensions, setAvatarDimensions] = useState<Record<string, { width: number; height: number }>>({});
  const [spriteImagePaths, setSpriteImagePaths] = useState<Record<string, string>>({});
  const [actorFrameThumbnails, setActorFrameThumbnails] = useState<Record<string, string>>({});
  const [dialoguePreviewTarget, setDialoguePreview] = useState<DialoguePreviewTarget | null>(null);
  const [uiElementPreviewAnchor, setUiElementPreviewAnchor] = useState<DOMRect | null>(null);
  const [uiAnimationPreviewAnchor, setUiAnimationPreviewAnchor] = useState<DOMRect | null>(null);
  useLayoutEffect(() => {
    if (sceneEventActive) return;
    setDialoguePreview(null);
    setUiElementPreviewAnchor(null);
    setUiAnimationPreviewAnchor(null);
    setSfxModalOpen(false);
  }, [sceneEventActive]);
  useEffect(() => {
    if (event.args?.__collapse) return;
    setDialoguePreview(null);
    setUiElementPreviewAnchor(null);
    setUiAnimationPreviewAnchor(null);
  }, [event.args?.__collapse]);
  const [dialogueFrameSource, setDialogueFrameSource] = useState(frameImage);
  const [dialogueCursorSource, setDialogueCursorSource] = useState('');
  const [assetReloadVersion, setAssetReloadVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void fetchCachedProjectImages('ui', settingUtils.projectPathFile ?? '').then((response: any) => {
      if (!cancelled) {
        setDialogueUiLocalPath(response?.status === 'success' ? response.localPath ?? '' : '');
        setDialogueUiAssets(imageAssetFiles(response));
      }
    }).catch(() => { if (!cancelled) { setDialogueUiLocalPath(''); setDialogueUiAssets([]); } });
    return () => { cancelled = true; };
  }, [settingUtils.projectPathFile, assetReloadVersion]);
  useEffect(() => {
    let cancelled = false;
    setDialogueCursorSource('');
    const loadCursor = async () => {
      const response = await fetchCachedProjectImages('ui', settingUtils.projectPathFile ?? '').catch(() => null);
      const filename = imageAssetFilenameFromResponse(response, settings?.uiCursorImage || 'cursor.png');
      const projectSource = response?.status === 'success' && response.localPath && response.fileImages?.includes(filename)
        ? projectImageUrl(response, filename ?? '') : '';
      const source = projectSource || (settings?.uiCursorImage ? '' : cursorImage);
      if (!source) return;
      const canvas = await loadPaletteTransparentImage(source);
      if (!cancelled) setDialogueCursorSource(canvas?.toDataURL('image/png') ?? source);
    };
    void loadCursor().catch(() => undefined);
    return () => { cancelled = true; };
  }, [settings?.uiCursorImage, settingUtils.projectPathFile, assetReloadVersion]);
  const [fontSources, setFontSources] = useState<Record<string, string>>({});
  const [fontPaletteColors, setFontPaletteColors] = useState<Record<string, string>>({});
  useEffect(() => {
    const reload = () => setAssetReloadVersion(version => version + 1);
    const rename_reload = (event: Event) => { const detail = (event as CustomEvent).detail; if (['fonts', 'ui', 'avatars', 'emotes'].includes(detail.asset.folder)) reload(); };
    window.addEventListener('gba-studio:image-renamed', rename_reload);
    window.addEventListener('gba-studio:assets-reloaded', reload);
    return () => { window.removeEventListener('gba-studio:image-renamed', rename_reload); window.removeEventListener('gba-studio:assets-reloaded', reload); };
  }, []);
  useEffect(() => {
    const closeWhenAnotherEventOpens = (previewEvent: Event) => {
      const openedEventId = (previewEvent as CustomEvent<{ eventId?: string }>).detail?.eventId;
      if (openedEventId === event.id) return;
      setDialoguePreview(null);
      setUiElementPreviewAnchor(null);
      setUiAnimationPreviewAnchor(null);
    };
    window.addEventListener('gba-studio:event-preview-open', closeWhenAnotherEventOpens);
    return () => window.removeEventListener('gba-studio:event-preview-open', closeWhenAnotherEventOpens);
  }, [event.id]);
  const dialogueBodyRef = useRef<HTMLDivElement>(null);
  const dialogueFieldRef = useRef<HTMLDivElement>(null);
  const choiceFieldRef = useRef<HTMLDivElement>(null);
  const uiElementFieldRef = useRef<HTMLDivElement>(null);
  const uiAnimationFieldRef = useRef<HTMLDivElement>(null);
  const soundPreviewContextRef = useRef<AudioContext | null>(null);
  const soundPreviewSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const [soundPreviewPlaying, setSoundPreviewPlaying] = useState(false);
  const [soundPreviewLoading, setSoundPreviewLoading] = useState(false);
  const stopSoundPreview = () => {
    soundPreviewSourceRef.current?.stop();
    soundPreviewSourceRef.current = null;
    setSoundPreviewPlaying(false);
  };
  useEffect(() => { stopSoundPreview(); }, [event.id, event.args?.soundId, event.args?.soundSource, event.args?.sfxParameters]);
  useEffect(() => () => {
    const context = soundPreviewContextRef.current;
    soundPreviewContextRef.current = null;
    if (context && context.state !== 'closed') void context.close();
  }, []);
  useEffect(() => {
    const selectedFrame = settings?.uiFrameImage;
    if (!selectedFrame) {
      setDialogueFrameSource(frameImage);
      return;
    }
    let cancelled = false;
    void fetchCachedProjectImages('ui', settingUtils.projectPathFile ?? '').then((response: any) => {
      if (cancelled || response?.status !== 'success') return;
      const filename = imageAssetFilenameFromResponse(response, selectedFrame);
      if (filename && response.localPath) setDialogueFrameSource(projectImageUrl(response, filename ?? ''));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [settings?.uiFrameImage, assetReloadVersion]);
  useEffect(() => {
    if (!['EVENT_PLAY_MUSIC', 'EVENT_MUSIC_PLAY_JINGLE', 'EVENT_SHOOTER_LOAD_STAGE'].includes(event.command)) return;
    let cancelled = false;
    const scope = settingUtils.projectPathFile ?? '';
    setMusicLoading(true);
    setMusicAssets(undefined);
    setTrackerMusicProjects(undefined);
    const assets = loadMusicAssets(scope).then(files => { if (!cancelled) setMusicAssets(files); });
    const projects = loadTrackerMusicProjects(scope).then(files => { if (!cancelled) setTrackerMusicProjects(files); });
    void Promise.allSettled([assets, projects]).then(() => { if (!cancelled) setMusicLoading(false); });
    return () => { cancelled = true; };
  }, [event.command, settingUtils.projectPathFile, assetReloadVersion]);
  useEffect(() => {
    if (event.command !== 'EVENT_PLAY_SOUND') return;
    let cancelled = false;
    void Promise.all([window.electronAPI.fetchImages('sounds'), window.electronAPI.listProjectSfx(), loadSoundAssets(settingUtils.projectPathFile ?? '')])
      .then(([sound, sfxProjects, files]) => {
        if (cancelled) return;
        setSoundAssetPath(sound?.localPath ?? '');
        setSoundFiles(files);
        setSfxProjectFiles(sfxProjects?.status === 'success' ? sfxProjects.files ?? [] : []);
      }).catch(() => { if (!cancelled) { setSoundFiles([]); setSfxProjectFiles([]); } });
    return () => { cancelled = true; };
  }, [event.command, settingUtils.projectPathFile, assetReloadVersion]);
  useEffect(() => {
    let cancelled = false;
    const renderFirstFrames = async () => {
      const thumbnails: Record<string, string> = {};
      await Promise.all((spriteResources ?? []).map(async (sprite: any) => {
        const filename = String(sprite.filename ?? `${sprite.name ?? sprite.id}.png`).toLowerCase();
        const source = spriteImagePaths[filename] ?? spriteImagePaths[`${sprite.id}.png`.toLowerCase()];
        if (!source || !sprite.id) return;
        const sourceImage = await new Promise<HTMLImageElement | null>(resolve => {
          const image = new window.Image();
          image.onload = () => resolve(image);
          image.onerror = () => resolve(null);
          image.src = source;
        });
        if (!sourceImage) return;
        const animations = sprite.playerAnimationStates?.[0]?.animations ?? [];
        const downIdle = animations.find((clip: { key?: string }) => clip.key === 'idle-down');
        const variants = [{ key: sprite.id, animation: animations[0] }];
        if (event.command === EEvents.SHOW_EMOTE && downIdle) variants.push({ key: sprite.id + ':down', animation: downIdle });
        for (const { key, animation } of variants) {
          const canvasFrame = animation?.canvasFrames?.[0];
          const frameIndex = animation?.frames?.[0] ?? (canvasFrame ? undefined : sprite.playerIdleFrame ?? 0);
          const frameWidth = Math.max(1, Number(sprite.playerFrameWidth) || 16);
          const frameHeight = Math.max(1, Number(sprite.playerFrameHeight) || 16);
          const frame = Number.isInteger(frameIndex)
            ? { width: frameWidth, height: frameHeight, pieces: [{ sourceX: (frameIndex % Math.max(1, Math.floor((Number(sprite.imageWidth) || frameWidth) / frameWidth))) * frameWidth, sourceY: Math.floor(frameIndex / Math.max(1, Math.floor((Number(sprite.imageWidth) || frameWidth) / frameWidth))) * frameHeight, width: frameWidth, height: frameHeight, x: 0, y: 0 }] }
            : canvasFrame;
          if (!frame || frame.width <= 0 || frame.height <= 0) continue;
          const canvas = document.createElement('canvas');
          canvas.width = frame.width;
          canvas.height = frame.height;
          const context = canvas.getContext('2d');
          if (!context) continue;
          context.imageSmoothingEnabled = false;
          for (const piece of frame.pieces ?? []) {
            context.save();
            if (piece.flipX || piece.flipY) {
              context.translate(piece.x + (piece.flipX ? piece.width : 0), piece.y + (piece.flipY ? piece.height : 0));
              context.scale(piece.flipX ? -1 : 1, piece.flipY ? -1 : 1);
            }
            context.drawImage(sourceImage, piece.sourceX, piece.sourceY, piece.width, piece.height,
              piece.flipX || piece.flipY ? 0 : piece.x, piece.flipX || piece.flipY ? 0 : piece.y, piece.width, piece.height);
            context.restore();
          }
          thumbnails[key] = canvas.toDataURL('image/png');
        }
      }));
      if (!cancelled) setActorFrameThumbnails(thumbnails);
    };
    void renderFirstFrames().catch(() => { if (!cancelled) setActorFrameThumbnails({}); });
    return () => { cancelled = true; };
  }, [spriteResources, spriteImagePaths, event.command]);
  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetchCachedProjectImages('emotes', settingUtils.projectPathFile ?? ''), fetchCachedProjectImages('sprites', settingUtils.projectPathFile ?? ''), fetchCachedProjectImages('avatars', settingUtils.projectPathFile ?? '')]).then(async ([emotes, sprites, avatars]: [any, any, any]) => {
      setEmoteFiles(emotes?.status === 'success' ? emotes.fileImages ?? [] : []);
      setEmoteIdsByName(Object.fromEntries(imageAssetFiles(emotes).map(asset => [asset.name, emotes.assets ? asset.id : sanitizeEmoteId(asset.name)])));
      const avatarIds = Object.fromEntries(imageAssetFiles(avatars).map(asset => [asset.name, asset.id]));
      setAvatarIdsByName(avatarIds);
      setEmoteImagePath(emotes?.status === 'success' ? emotes.localPath ?? '' : '');
      if ([EEvents.SHOW_EMOTE, EEvents.EMOTE_ANIMATION].includes(event.command as EEvents) && emotes?.localPath) {
        const entries = await Promise.all(imageAssetFiles(emotes).map(async ({ name, path }) => {
          const image = await loadPaletteTransparentImage(path);
          return { name, size: image && image.width === image.height ? image.width : 0, source: image?.toDataURL('image/png') ?? '' };
        }));
        if (!cancelled) {
          setEmoteSizes(Object.fromEntries(entries.map(({ name, size }) => [name, size])));
          setEmotePreviews(Object.fromEntries(entries.map(({ name, source }) => [name, source])));
        }
      }
      const files: string[] = avatars?.status === 'success' ? avatars.fileImages ?? [] : [];
      const avatarPath = avatars?.status === 'success' ? avatars.localPath ?? '' : '';
      setAvatarFiles(files);
      setAvatarImagePath(avatarPath);
      setAvatarDimensions({});
      const dimensions: Record<string, { width: number; height: number }> = {};
      const processedAvatars = await Promise.all(files.map(async filename => {
        const source = avatarPath ? projectImageUrl(avatars, filename) : '';
        if (!source) return [filename, ''] as const;
        const processed = await loadPaletteTransparentImage(source);
        if (processed) dimensions[filename] = dimensions[avatarIds[filename] ?? filename] = { width: processed.width, height: processed.height };
        return [avatarIds[filename] ?? filename, processed?.toDataURL('image/png') ?? ''] as const;
      }));
      if (!cancelled) {
        setAvatarPreviewSources(Object.fromEntries(processedAvatars));
        setAvatarDimensions(dimensions);
      }
      const paths: Record<string, string> = {};
      if (sprites?.status === 'success' && sprites.localPath) {
        for (const file of sprites.fileImages ?? []) paths[file.toLowerCase()] = projectImageUrl(sprites, file);
      }
      setSpriteImagePaths(paths);
    }).catch(() => { if (!cancelled) { setEmoteFiles([]); setEmoteImagePath(''); setAvatarFiles([]); setAvatarImagePath(''); setAvatarPreviewSources({}); setSpriteImagePaths({}); } });
    return () => { cancelled = true; };
  }, [assetReloadVersion, event.command]);
  useEffect(() => {
    let mounted = true;
    void projectFontPreview(settings, settingUtils.projectPathFile ?? '').then(async ({ sources, previews }) => {
      if (!mounted) return;
      setFontSources(previews);
      const colors = await Promise.all(Object.entries(sources).map(async ([name, source]) => [name, await getPaletteIndexZeroColor(source)] as const));
      if (mounted) setFontPaletteColors(Object.fromEntries(colors.filter(([, color]) => Boolean(color)) as Array<[string, string]>));
    }).catch(() => undefined);
    return () => { mounted = false; };
  }, [settings?.font8x8Image, settings?.font8x16Image, settings?.font8x8VariablesImage, settings?.font8x16VariablesImage, settings?.font16x16VariablesImage, assetReloadVersion, settingUtils.projectPathFile]);
  const args: any = event.args ?? {};
  const latestArgsRef = useRef<Record<string, unknown>>(args);
  latestArgsRef.current = args;
  const avatarSourceFor = (filename: string | undefined) => filename && avatarImagePath
    ? avatarPreviewSources[filename] ?? '' : '';
  const supportsDialoguePortrait = event.command === EEvents.DISPLAY_DIALOGUE || event.command === EEvents.DIALOGUE_SHOW;
  const hblankLayerId = singleLayerScene ? 2 : Math.max(0, Math.min(3, Number(args.layerId ?? 0)));
  const update = (patch: Record<string, unknown>) => {
    const next = mergeEventArgs(latestArgsRef.current, patch);
    if (event.command === EEvents.UI_SET_TEXT) {
      const font = (PREVIEW_FONTS[next.font as PreviewFontId] ? next.font : 'fixed8x16') as PreviewFontId;
      const bounds = measureFontText(font, resolveVariablePreview(String(next.text ?? '')));
      if (typeof next.x !== 'object') next.x = Math.max(0, Math.min(Math.floor(Math.max(0, 240 - bounds.width) / coordinateScale(next, 'x')), Math.trunc(Number(next.x) || 0)));
      if (typeof next.y !== 'object') next.y = Math.max(0, Math.min(Math.floor(Math.max(0, 160 - bounds.height) / coordinateScale(next, 'y')), Math.trunc(Number(next.y) || 0)));
    }
    // Persist before clearing the live draft or changing the selected owner.
    // Only the visual preview may be deferred by React.
    latestArgsRef.current = next;
    onValueChange(event.id, next);
    startTransition(() => {
      if (actorPositionHovered.current) dispatchActorPositionPreview(next);
    });
  };
  const actorPositionHovered = useRef(false);
  const dispatchActorPositionPreview = (next: any) => {
    const coordinate = (axis: 'x' | 'y') => {
      const raw = next[axis] ?? 0;
      const literal = typeof raw === 'number' ? raw : raw?.kind === 'number' || raw?.kind === 'literal' || raw?.type === 'number' ? raw.value : null;
      return Number.isFinite(literal) ? Math.trunc(literal) * coordinateScale(next, axis) : null;
    };
    const x = coordinate('x'), y = coordinate('y');
    window.dispatchEvent(new CustomEvent('gba-studio:actor-position-preview', { detail: x === null || y === null || !next.actorId ? null : { eventId: event.id, sceneId: elementSelected?.id, actorId: self.resolveId(next.actorId), x, y } }));
  };
  useEffect(() => () => { window.dispatchEvent(new CustomEvent('gba-studio:actor-position-preview', { detail: null })); actorPositionHovered.current = false; }, [event.id]);
  const resolveVariablePreview = (value: string) => resolveTextTemplate(value, variables.variables);
  const dialoguePreview: DialoguePreviewProps | null = dialoguePreviewTarget?.eventId === event.id ? {
    ...dialoguePreviewTarget,
    text: String(args.text ?? ''),
    resolveText: resolveVariablePreview,
    showFrame: args.showFrame !== false,
    rtl: args.rtl === true,
    horizontalAlign: args.horizontalAlign ?? 'center',
    verticalAlign: args.verticalAlign ?? 'bottom',
    font: args.dialogueFont === 'fixed8x8' ? 'fixed8x8' : 'fixed8x16',
    avatarSource: args.portraitEnabled === true ? avatarSourceFor(args.avatarImage) : '',
    avatarSize: Number(args.avatarSize) === 32 ? 32 : 16,
    avatarPlacement: args.avatarPlacement ?? 'inside',
    avatarAnchor: args.avatarAnchor ?? 'top-left',
    avatarX: coordinatePixels(args, 'avatarX', 112),
    avatarY: coordinatePixels(args, 'avatarY', 16),
  } : null;
  const sanitizeWithNotice = (value: string): string => {
    const normalized = value.normalize('NFC');
    const unsupported = unsupportedMappedFontCharacters(normalized);
    if (unsupported.length > 0) {
      notification.warning({
        message: 'Caractere não suportado',
        description: t("dialogue.events.invalidCharacter", { value0: String(unsupported.map(character => JSON.stringify(character)).join(', ')) }),
        placement: 'topRight',
        duration: 3,
        showProgress: true,
        pauseOnHover: true,
      });
    }
    return sanitizeMappedFontText(normalized);
  };
  const openDialoguePreview = (area: HTMLElement) => {
    window.dispatchEvent(new CustomEvent('gba-studio:event-preview-open', { detail: { eventId: event.id } }));
    setDialoguePreview({ eventId: event.id, anchor: area.getBoundingClientRect() });
  };
  const updateUiElementPreview = () => {
    const anchor = uiElementFieldRef.current?.getBoundingClientRect();
    if (anchor) {
      window.dispatchEvent(new CustomEvent('gba-studio:event-preview-open', { detail: { eventId: event.id } }));
      setUiElementPreviewAnchor(anchor);
    }
  };
  const updateUiAnimationPreview = () => {
    const anchor = uiAnimationFieldRef.current?.getBoundingClientRect();
    if (anchor) {
      window.dispatchEvent(new CustomEvent('gba-studio:event-preview-open', { detail: { eventId: event.id } }));
      setUiAnimationPreviewAnchor(anchor);
    }
  };
  useEventPreviewArea(dialogueBodyRef, event.id, openDialoguePreview, () => setDialoguePreview(null), args.__collapse, event.command);
  useEventPreviewArea(choiceFieldRef, event.id, openDialoguePreview, () => setDialoguePreview(null), args.__collapse, event.command);
  useEventPreviewArea(uiElementFieldRef, event.id, updateUiElementPreview, () => setUiElementPreviewAnchor(null), args.__collapse, event.command);
  useEventPreviewArea(uiAnimationFieldRef, event.id, updateUiAnimationPreview, () => setUiAnimationPreviewAnchor(null), args.__collapse, event.command);
  useEffect(() => {
    if (!dialoguePreview) return undefined;
    const anchorElement = dialogueBodyRef.current ?? choiceFieldRef.current ?? dialogueFieldRef.current;
    const updatePreviewPosition = () => {
      const anchor = anchorElement?.getBoundingClientRect();
      if (!anchorElement?.isConnected || !anchor || anchor.width <= 0 || anchor.height <= 0) {
        setDialoguePreview(null);
        return;
      }
      setDialoguePreview(current => current && !samePreviewRect(current.anchor, anchor) ? { ...current, anchor } : current);
    };
    // Collapsing an ancestor can hide the field without a window resize or blur.
    const observer = new ResizeObserver(updatePreviewPosition);
    if (anchorElement) observer.observe(anchorElement);
    window.addEventListener('scroll', updatePreviewPosition, true);
    window.addEventListener('resize', updatePreviewPosition);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', updatePreviewPosition, true);
      window.removeEventListener('resize', updatePreviewPosition);
    };
  }, [dialoguePreview?.eventId, event.command]);
  useEffect(() => {
    if (!uiElementPreviewAnchor) return undefined;
    const updatePosition = () => {
      const anchor = uiElementFieldRef.current?.getBoundingClientRect();
      if (anchor) setUiElementPreviewAnchor(current => current && !samePreviewRect(current, anchor) ? anchor : current);
      else setUiElementPreviewAnchor(null);
    };
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [Boolean(uiElementPreviewAnchor)]);
  useEffect(() => {
    if (!uiAnimationPreviewAnchor) return undefined;
    const updatePosition = () => {
      const anchor = uiAnimationFieldRef.current?.getBoundingClientRect();
      if (anchor) setUiAnimationPreviewAnchor(current => current && !samePreviewRect(current, anchor) ? anchor : current);
      else setUiAnimationPreviewAnchor(null);
    };
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [Boolean(uiAnimationPreviewAnchor)]);
  const choiceOptions = Array.isArray(args.options) && args.options.length > 0 ? args.options.map(String) : [String(args.optionA ?? ''), String(args.optionB ?? '')].filter(Boolean);
  const isMenuEvent = event.command === EEvents.MENU_OPEN;
  const dialogueSpriteUsage = (count: number) => <Typography.Paragraph type="secondary">
    {t('events.spriteCost.dialogue', { count })}
  </Typography.Paragraph>;
  const menuLayout = getMenuLayout(args, isMenuEvent);
  const maxMenuTitleCharacters = menuLayout.position === 'left' || menuLayout.position === 'right' ? Math.floor(menuLayout.promptWidth / 8) * 2 : MENU_MAX_PROMPT_CHARACTERS;
  const menuWarning = (field: 'prompt' | 'options' | 'optionA' | 'optionB') => getMenuLayoutIssues(args, isMenuEvent).filter(issue =>
    field === 'prompt' ? issue.code === 'promptRows' : issue.code !== 'promptRows' && (field === 'options' || issue.index === (field === 'optionA' ? 1 : 2) || issue.code === 'emptyOptions')
  ).map(issue => t(`events.menu.${issue.code}`, { index: issue.index ?? '', max: issue.max ?? '' })).join(' ');
  const uiTextFont = (PREVIEW_FONTS[args.font as PreviewFontId] ? args.font : 'fixed8x16') as PreviewFontId;
  const uiTextBounds = measureFontText(uiTextFont, resolveVariablePreview(String(args.text ?? '')));
  const uiTextMaxX = Math.max(0, 240 - uiTextBounds.width);
  const uiTextMaxY = Math.max(0, 160 - uiTextBounds.height);
  const dialogueWaitAction = args.confirmEveryThreeLines === true
    || (args.waitAction ?? (event.command !== EEvents.DIALOGUE_SHOW));
  const dialogueTextField = [EEvents.DISPLAY_DIALOGUE, EEvents.DIALOGUE_SHOW].includes(event.command as EEvents) ? (
    <Form.Item label={t("scripts.type.string")}>
      <div ref={dialogueFieldRef}>
        <VariableTextArea
          key={event.id}
          maxBytes={args.confirmEveryThreeLines === true ? LONG_DIALOGUE_MAX_BYTES : DIALOGUE_MAX_BYTES}
          rows={5} dir={args.rtl === true ? 'rtl' : 'auto'} value={args.text ?? ''} variables={variables.variables}
          onDraftChange={value => publishLivePreviewDraft(event.id, 'dialogue', value)}
          onChange={value => { const text = sanitizeWithNotice(value); update({ text }); return text; }}
        />
      </div>
    </Form.Item>
  ) : null;
  const physicalButtonOptions = ['A', 'B', 'L', 'R', 'START', 'SELECT', 'UP', 'DOWN', 'LEFT', 'RIGHT'].map(button => ({ value: button, label: button }));
  const actionOptions = Object.keys(withDefaultInputMap(settings?.inputMap)).map(action => ({ value: action, label: t("dialogue.events.action", { value0: String(action) }) }));
  const buttonOptions = [...physicalButtonOptions, ...actionOptions];
  useEffect(() => {
    if (event.command === EEvents.WAIT_FOR_BUTTON) {
      const buttons = Array.isArray(args.buttons) && args.buttons.length > 0 ? args.buttons : [args.button ?? 'A'];
      customTitle?.(`Attach Script to ${buttons.join(', ')} Button`);
    }
    if (event.command === EEvents.REMOVE_BUTTON_SCRIPT) {
      const buttons = Array.isArray(args.buttons) && args.buttons.length > 0 ? args.buttons : [args.button ?? 'A'];
      customTitle?.(`Remove ${buttons.join(', ')} Button Script`);
    }
    if (event.command === EEvents.PAUSE_UNTIL_BUTTON_PRESSED) {
      const buttons = Array.isArray(args.buttons) && args.buttons.length > 0 ? args.buttons : [args.button ?? 'A'];
      customTitle?.(`Pause Script Until ${buttons.join(', ')} Pressed`);
    }
    if (event.command === EEvents.SHOW_EMOTE) {
      const activeObject = settingUtils.activeSceneObject;
      const owner = activeObject?.type === 'actor' && activeObject.sceneId === elementSelected?.id
        ? elementSelected?.actors?.find(actor => actor.id === activeObject.id)
        : undefined;
      const actorName = args.actorId === '__PLAYER__' ? 'Player'
        : args.actorId === '__SELF__' ? (owner?.name || owner?.actorId || 'Self')
          : elementSelected?.actors?.find(actor => actor.id === args.actorId)?.name || args.actorId || 'Actor';
      const emoteName = emoteFiles.find(file => (emoteIdsByName[file] ?? sanitizeEmoteId(file)) === args.emoteId)?.replace(/\.[^/.]+$/, '') || args.emoteId || 'Emote';
      customTitle?.(`${actorName} Emote ${emoteName}`);
    }
  }, [event.command, event.id, args.button, args.buttons, args.actorId, args.emoteId, customTitle, emoteFiles, emoteIdsByName, elementSelected, settingUtils.activeSceneObject]);
  const actorEntries = [
    ['__PLAYER__', { value: '__PLAYER__', label: t("values.player") }] as const,
    ...(elementSelected?.actors ?? [])
      .filter((actor): actor is typeof actor & { id: string } => Boolean(actor.id))
      .map(actor => [actor.id, { value: actor.id, label: actor.name ?? actor.actorId ?? actor.id }] as const),
  ];
  const actors = Array.from(new Map(actorEntries).values());
  const spriteImageForActor = (actorId: string) => {
    const spriteId = actorId === '__PLAYER__'
      ? initialPlayerSpriteId(elementSelected ?? undefined, settings)
      : elementSelected?.actors?.find(actor => actor.id === actorId)?.spriteId;
    if (!spriteId) return undefined;
    const spriteResource = (spriteResources ?? []).find((sprite: any) => sprite.id === spriteId);
    if (actorFrameThumbnails[spriteId]) return actorFrameThumbnails[spriteId];
    if (spriteResource) return undefined;
    const filename = `${spriteId}.png`.toLowerCase();
    return spriteImagePaths[filename]
      ?? Object.entries(spriteImagePaths).find(([file]) => file.replace(/\.[^/.]+$/, '') === String(spriteId).toLowerCase())?.[1];
  };
  const pickerOption = (image: React.ReactNode, label: React.ReactNode, cropSprite = false) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0, minHeight: 32 }}>
      <span aria-hidden="true" style={{ width: 28, height: 28, overflow: 'hidden', flex: '0 0 28px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(127,127,127,.12)', borderRadius: 3 }}>
        {typeof image === 'string' ? <img src={image} alt="" style={cropSprite
          ? { display: 'block', flex: '0 0 auto', imageRendering: 'pixelated' }
          : { display: 'block', maxWidth: 28, maxHeight: 28, objectFit: 'contain', imageRendering: 'pixelated' }} /> : image}
      </span>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
    </span>
  );
  const activeSceneObject = settingUtils.activeSceneObject;
  const activeActor = activeSceneObject?.type === 'actor' && activeSceneObject.sceneId === elementSelected?.id
    ? elementSelected?.actors?.find(actor => actor.id === activeSceneObject.id)
    : undefined;
  const emoteActorOptions = [
    ...self.options.map(option => ({ ...option, image: activeActor?.id ? spriteImageForActor(activeActor.id) : undefined })),
    ...actors.map(actor => ({ ...actor, image: spriteImageForActor(actor.value) })),
  ];
  const renderActorOption = (value: string, label: React.ReactNode) => {
    const option = emoteActorOptions.find(item => item.value === value);
    return pickerOption(option?.image, label ?? option?.label ?? value, true);
  };
  const actorSelect = <Select showSearch allowClear style={{ width: '100%' }} value={args.actorId || undefined}
    options={[...self.options, ...actors]} optionFilterProp="label" placeholder={t("events.state.selectActor")} onChange={actorId => update({ actorId })} />;
  const emoteActorSelect = <Select showSearch allowClear optionFilterProp="label" optionRender={option => renderActorOption(String(option.value), option.label)} labelRender={({ value, label }) => renderActorOption(String(value), label)} style={{ width: '100%' }} value={args.actorId || '__SELF__'}
    options={emoteActorOptions} placeholder={t("events.state.selectActor")} onChange={actorId => update({ actorId })} />;
  const selectedEmoteFile = emoteFiles.find(file => (emoteIdsByName[file] ?? sanitizeEmoteId(file)) === args.emoteId);
  const animatedAsset = (folder: 'emotes' | 'avatars' | 'ui', filename: string) =>
    (spriteResources ?? []).find(sprite => sprite.sourceFolder === folder && sprite.filename === filename && !sprite._deleted
      && authoredSpriteCanvasSize(sprite));
  const animatedAssetIdle = (folder: 'emotes' | 'avatars', file?: string): UiImageClipPreviewProps | undefined => {
    const folderPath = folder === 'emotes' ? emoteImagePath : avatarImagePath;
    if (!file || !folderPath) return undefined;
    const sprite = animatedAsset(folder, file);
    const states = uiImageStates(sprite);
    const idle = uiImageIdle(states);
    const initialState = args.animateOnShow === true ? states.find(item => item.id === args.initialStateId) : undefined;
    const initialClip = initialState?.animations.find(item => item.id === args.initialAnimationId);
    const state = initialClip ? initialState : idle?.state ?? states[0];
    const clip = initialClip ?? idle?.clip ?? state?.animations[0];
    if (!sprite || !state || !clip) return undefined;
    const direction = args.overrideDirection === true ? args.direction ?? 'down' : 'down';
    return { sprite, ...directionalImageClip(state, clip, direction), source: joinLocalAssetPath(folderPath, file),
      speed: initialClip ? args.initialAnimationSpeed ?? sprite.playerAnimSpeed ?? 6 : sprite.playerAnimSpeed ?? 6,
      mode: initialClip && args.initialAnimationMode === 'once' ? 'once' : 'loop',
      reverse: Boolean(initialClip && args.initialAnimationReverse) };
  };
  const number = (label: string, key: string, min = 0, max?: number, defaultValue = min, help?: string) => <Form.Item label={label} extra={help ? <span style={{ whiteSpace: 'pre-line' }}>{help}</span> : undefined}>
    {NUMERIC_EVENT_FIELDS[event.command]?.[key]
      ? <NumericEventInput value={args[key] ?? defaultValue} min={min} max={max} onChange={value => update({ [key]: value })} />
      : <InputNumber addonBefore={key === 'x' ? 'X' : key === 'y' ? 'Y' : undefined} style={{ width: '100%' }} min={min} max={max} precision={0} value={Number(args[key] ?? defaultValue)} onChange={value => update({ [key]: value ?? defaultValue })} />}
  </Form.Item>;
  const initialImageAnimationControls = (folder: 'emotes' | 'avatars', file?: string) => {
    const sprite = file ? animatedAsset(folder, file) : undefined;
    const states = uiImageStates(sprite);
    if (!sprite || !states.length) return null;
    const label = t('events.imageAnimation.initial');
    const field = (name: string) => t(`events.actorAnimation.${name}`);
    const state = states.find(candidate => candidate.id === args.initialStateId);
    return <>
      <Form.Item label={label}>
        <Switch aria-label={label} checked={args.animateOnShow === true} onChange={animateOnShow => {
          const preferred = state ?? uiImageIdle(states)?.state ?? states[0];
          update({ animateOnShow, initialStateId: preferred.id,
            initialAnimationId: preferred.animations.find(clip => clip.id === args.initialAnimationId)?.id ?? preferred.animations[0]?.id,
            initialAnimationSpeed: args.initialAnimationSpeed ?? sprite.playerAnimSpeed ?? 6 });
        }} />
      </Form.Item>
      {args.animateOnShow === true && <>
        <Form.Item label={field('state')}><Select aria-label={field('state')} value={state?.id}
          options={states.map(candidate => ({ value: candidate.id, label: candidate.name || candidate.id }))}
          onChange={initialStateId => update({ initialStateId,
            initialAnimationId: states.find(item => item.id === initialStateId)?.animations[0]?.id })} /></Form.Item>
        <Form.Item label={field('animation')}><Select aria-label={field('animation')} value={args.initialAnimationId}
          options={state?.animations.map(clip => ({ value: clip.id, label: clip.name || clip.id }))}
          onChange={initialAnimationId => update({ initialAnimationId })} /></Form.Item>
        <Form.Item label={field('action')}><Select aria-label={field('action')} value={args.initialAnimationMode ?? 'loop'}
          options={['loop', 'once'].map(value => ({ value, label: field(value) }))}
          onChange={initialAnimationMode => update({ initialAnimationMode })} /></Form.Item>
        {number(t('settings.animationSpeed'), 'initialAnimationSpeed', 0, 60, sprite.playerAnimSpeed ?? 6)}
        <Form.Item label={field('reverse')}><Switch aria-label={field('reverse')} checked={args.initialAnimationReverse === true}
          onChange={initialAnimationReverse => update({ initialAnimationReverse })} /></Form.Item>
      </>}
    </>;
  };
  const animatedDirectionControl = (folder: 'emotes' | 'avatars', file?: string) => {
    const sprite = file && animatedAsset(folder, file);
    if (!sprite || !uiImageStates(sprite).some(state => state.animations.some(clip => (clip.key ?? clip.id).startsWith('idle-')))) return null;
    const overrideLabel = t('events.imageDirection.override');
    const directionLabel = t('values.direction');
    return <>
      <Form.Item label={overrideLabel}>
        <Switch aria-label={overrideLabel} checked={args.overrideDirection === true}
          onChange={overrideDirection => update({ overrideDirection, direction: args.direction ?? 'down' })} />
      </Form.Item>
      {args.overrideDirection === true && <Form.Item label={directionLabel}>
        <Select aria-label={directionLabel} value={args.direction ?? 'down'} onChange={direction => update({ direction })}
          options={['up', 'down', 'left', 'right', 'up-left', 'up-right', 'down-left', 'down-right'].map(value => ({
            value, label: value.split('-').map(part => t(`values.direction.${part}`)).join(' + '),
          }))} />
      </Form.Item>}
    </>;
  };
  const pauseAsset = args.confirmEveryThreeLines === true && settings?.uiDialoguePauseImage
    ? dialogueUiAssets.find(asset => asset.id === settings.uiDialoguePauseImage || asset.name === settings.uiDialoguePauseImage) : undefined;
  const pauseSprite = pauseAsset ? animatedAsset('ui', pauseAsset.name) : undefined;
  const pauseClip = uiImageIdle(uiImageStates(pauseSprite))?.clip;
  const pauseIndicatorPreview = args.confirmEveryThreeLines === true ? {
    source: pauseAsset?.path ?? DEFAULT_DIALOGUE_PAUSE_ICON,
    clip: pauseAsset && pauseSprite && pauseClip ? { source: pauseAsset.path, sprite: pauseSprite, clip: pauseClip, speed: pauseSprite.playerAnimSpeed ?? 6 } : undefined,
  } : undefined;
  const emoteFileSize = (file: string) => {
    const canvas = authoredSpriteCanvasSize(animatedAsset('emotes', file));
    return canvas ? canvas.width === canvas.height ? canvas.width : undefined : emoteSizes[file];
  };
  const emoteSize = Number(args.size ?? (selectedEmoteFile && emoteFileSize(selectedEmoteFile) || 16));
  const emoteOptions = emoteFiles.map(file => ({
    file, size: emoteFileSize(file),
    value: emoteIdsByName[file] ?? sanitizeEmoteId(file), label: file.replace(/\.[^/.]+$/, ''),
    image: emotePreviews[file] || (emoteImagePath ? joinLocalAssetPath(emoteImagePath, file) : undefined),
    disabled: emoteFileSize(file) !== emoteSize,
  }));
  const renderEmoteOption = (value: string, label: React.ReactNode) => {
    const option = emoteOptions.find(item => item.value === value);
    return pickerOption(option?.image, label ?? option?.label ?? value);
  };
  const emoteSelect = <Select aria-label={t('dialogue.events.emote')} showSearch allowClear optionFilterProp="label"
    optionRender={option => <span style={{ opacity: 'disabled' in option.data && option.data.disabled ? 0.5 : 1 }}>{renderEmoteOption(String(option.value), option.label)}</span>}
    labelRender={({ value, label }) => renderEmoteOption(String(value), label)} style={{ width: '100%' }} value={args.emoteId || undefined}
    options={groupImageOptionsBySize(emoteOptions, [8, 16, 32])}
    placeholder={emoteFiles.length ? t("dialogue.events.selectEmote") : t("dialogue.events.noImagesInAssetsEmotes")} onChange={emoteId => update({ emoteId: emoteId ?? '', size: String(emoteSize), animateOnShow: false, initialStateId: '', initialAnimationId: '' })} />;
  const avatarOptions = avatarFiles.map(file => {
    const dimensions = authoredSpriteCanvasSize(animatedAsset('avatars', file)) ?? avatarDimensions[file];
    const size = dimensions?.width === dimensions?.height ? dimensions?.width : undefined;
    return {
      file, size,
      value: avatarIdsByName[file] ?? file,
      label: file.replace(/\.[^/.]+$/, ''),
      image: avatarImagePath ? joinLocalAssetPath(avatarImagePath, file) : undefined,
      disabled: size !== (Number(args.avatarSize) === 32 ? 32 : 16),
    };
  });
  const renderAvatarOption = (value: string, label: React.ReactNode) => {
    const option = avatarOptions.find(item => item.value === value);
    const sprite = option && animatedAsset('avatars', option.file);
    const clip = uiImageStates(sprite)[0]?.animations[0];
    const image = sprite && clip && avatarImagePath && option
      ? <UiImageClipPreview sprite={sprite} clip={clip} source={joinLocalAssetPath(avatarImagePath, option.file)} mode="frame" speed={0} maxSize={28} />
      : option?.image;
    return <span style={{ display: 'inline-flex', filter: option?.disabled ? 'grayscale(1)' : undefined, opacity: option?.disabled ? .45 : 1 }}>{pickerOption(image, label ?? option?.label ?? value)}</span>;
  };
  const dialogueAvatarControls = supportsDialoguePortrait ? <>
    <Form.Item label={t('events.dialogue.portrait')}>
      <Switch checked={args.portraitEnabled === true} onChange={portraitEnabled => update({ portraitEnabled })} />
    </Form.Item>
    {args.portraitEnabled === true && <>
    <Form.Item label={t('events.dialogue.avatarSize')}><Segmented block value={Number(args.avatarSize) === 32 ? 32 : 16} options={[{ value: 16, label: '16×16' }, { value: 32, label: '32×32' }]} onChange={avatarSize => {
      const selected = avatarOptions.find(option => option.value === args.avatarImage);
      update({ avatarSize, ...(args.avatarImage && selected?.size !== Number(avatarSize) ? { avatarImage: '' } : {}) });
    }} /></Form.Item>
    <Form.Item label={t('events.dialogue.avatarImage')}>
      <Select aria-label={t('events.dialogue.avatarImage')} showSearch allowClear optionFilterProp="label" value={args.avatarImage || undefined}
        options={groupImageOptionsBySize(avatarOptions, [16, 32])} optionRender={option => renderAvatarOption(String(option.value), option.label)}
        labelRender={({ value, label }) => renderAvatarOption(String(value), label)}
        placeholder={avatarFiles.length ? t('events.dialogue.selectAvatar') : t('events.dialogue.noAvatars')}
        onChange={avatarImage => update({ avatarImage: avatarImage ?? '', animateOnShow: false, initialStateId: '', initialAnimationId: '' })} />
    </Form.Item>
    {args.avatarImage && <>
      {animatedDirectionControl('avatars', avatarOptions.find(option => option.value === args.avatarImage)?.file)}
      {initialImageAnimationControls('avatars', avatarOptions.find(option => option.value === args.avatarImage)?.file)}
      <Form.Item label={t('events.dialogue.avatarPlacement')}><Select value={args.avatarPlacement ?? 'inside'} options={[
        { value: 'inside', label: t('events.dialogue.inside') }, { value: 'frame-top', label: t('events.dialogue.frameTop') },
        { value: 'above', label: t('events.dialogue.aboveFrame') }, { value: 'free', label: t('events.dialogue.free') },
      ]} onChange={avatarPlacement => update({ avatarPlacement, avatarAnchor: avatarPlacement === 'inside' ? 'top-left' : 'center' })} /></Form.Item>
      {args.avatarPlacement !== 'free' && <Form.Item label={t(args.avatarPlacement === 'inside' ? 'events.dialogue.corner' : 'events.dialogue.alignment')}>
        {args.avatarPlacement === 'inside'
          ? <Segmented block aria-label={t('events.dialogue.corner')} value={args.avatarAnchor ?? 'top-left'} options={[
            { value: 'top-left', label: t('events.dialogue.topLeft') },
            { value: 'top-right', label: t('events.dialogue.topRight') },
            { value: 'bottom-left', label: t('events.dialogue.bottomLeft') },
            { value: 'bottom-right', label: t('events.dialogue.bottomRight') },
          ]} onChange={avatarAnchor => update({ avatarAnchor })} />
          : <Segmented block aria-label={t('events.dialogue.alignment')} value={args.avatarAnchor ?? 'center'} options={[
            { value: 'left', label: t('events.dialogue.left') }, { value: 'center', label: t('events.dialogue.center') }, { value: 'right', label: t('events.dialogue.right') },
          ]} onChange={avatarAnchor => update({ avatarAnchor })} />}
      </Form.Item>}
      {args.avatarPlacement === 'free' && <CoordinateInputs args={args} onChange={update} fields={['avatarX', 'avatarY']} defaults={[112, 16]} min={[0, 0]} max={[240 - (Number(args.avatarSize) === 32 ? 32 : 16), 160 - (Number(args.avatarSize) === 32 ? 32 : 16)]} />}
    </>}
    </>}
  </> : null;
  const legacyMusicOptions = musicAssets?.filter(file => file.compatible && musicAssetStem(file.filename) === args.musicId) ?? [];
  const musicRequired = ['EVENT_PLAY_MUSIC', 'EVENT_MUSIC_PLAY_JINGLE'].includes(event.command)
    && args.__comment !== true && !String(args.musicId ?? '').trim();
  const musicSelect = <WarningField warning={musicRequired} message={t('events.pendingInputs')}><Select showSearch allowClear
    aria-label={t('events.sound.selectMusic')} style={{ width: '100%' }} value={args.musicId || undefined}
    labelRender={({ label, value }) => legacyMusicOptions.length === 1 && value === args.musicId ? legacyMusicOptions[0].filename : label}
    loading={musicLoading} status={musicRequired ? 'warning' : undefined} optionFilterProp="label" options={[
      { label: t('music.library.original'), options: (musicAssets ?? []).map(file => ({ value: file.id ?? file.filename, label: file.filename, disabled: !file.compatible })) },
      { label: t('music.library.project'), options: (trackerMusicProjects ?? []).map(project => ({ value: project.id, label: `${project.filename} (${project.format})` })) },
    ]} placeholder={t('events.sound.selectMusic')} onChange={musicId => update({ musicId: musicId ?? '' })} /></WarningField>;
  const soundSelect = <Select showSearch allowClear optionFilterProp="label" style={{ width: '100%' }}
    value={args.soundId ? `${args.soundSource ?? 'asset'}:${args.soundId}` : undefined}
    options={[
      { label: t('music.library.original'), options: soundFiles.map(file => ({ value: `asset:${file.id}`, label: file.filename, disabled: !file.compatible })) },
      { label: t('sfx.projectGroup'), options: sfxProjectFiles.map(file => ({ value: `project:${file.replace(/\.gbasfx$/i, '')}`, label: file })) },
      ...(args.soundSource === 'generated' ? [{ label: t('events.sound.sourceGenerated'), options: [{ value: `generated:${args.soundId}`, label: t('events.sound.sourceGenerated') }] }] : []),
    ]} placeholder={t('events.sound.selectAsset')} onChange={value => {
      if (!value) { update({ soundId: undefined, soundSource: 'asset' }); return; }
      const separator = value.indexOf(':');
      update({ soundSource: value.slice(0, separator), soundId: value.slice(separator + 1) });
    }} />;
  const openSfxGenerator = () => {
    stopSoundPreview();
    let parameters = defaultSfxParameters;
    if (args.sfxParameters) {
      try { parameters = JSON.parse(args.sfxParameters); } catch { /* Use defaults for malformed authoring data. */ }
    }
    setSfxDraft({ parameters });
    setSfxModalOpen(true);
  };
  const previewGeneratedSound = async () => {
    stopSoundPreview();
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) return;
    const context = soundPreviewContextRef.current ?? new AudioContextConstructor();
    soundPreviewContextRef.current = context;
    if (context.state === 'suspended') await context.resume();
    let buffer: AudioBuffer;
    if (args.soundSource === 'generated') {
      const samples = generateEventSoundSamples(args);
      buffer = context.createBuffer(1, samples.length, args.sfxParameters !== undefined ? 22050 : GENERATED_SOUND_SAMPLE_RATE);
      buffer.copyToChannel(new Float32Array(samples), 0);
    } else if (args.soundSource === 'project') {
      const result = await window.electronAPI.loadProjectSfx(`${args.soundId}.gbasfx`);
      if (result?.status !== 'success') throw new Error(t('sfx.openFailed'));
      const generated = generateSfx({ ...defaultSfxParameters, ...result.document.parameters });
      buffer = context.createBuffer(1, generated.pcm.length, generated.parameters.sampleRate);
      buffer.copyToChannel(new Float32Array(generated.pcm), 0);
    } else {
      const filename = soundFiles.find(file => file.id === args.soundId)?.filename;
      if (!filename) return;
      const bytes = await window.electronAPI.readImageBytes(`${soundAssetPath.replace(/[\\/]+$/, '')}/${encodeURIComponent(filename)}`);
      buffer = await context.decodeAudioData(new Uint8Array(bytes).buffer);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = Math.max(0.25, Math.min(4, Number(args.speed ?? 100) / 100));
    const gain = context.createGain();
    gain.gain.value = Math.max(0, Math.min(1, Number(args.volume ?? 100) / 100));
    const panner = typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = Math.max(-1, Math.min(1, Number(args.panning ?? 0) / 100));
      source.connect(gain).connect(panner).connect(context.destination);
    } else source.connect(gain).connect(context.destination);
    source.onended = () => {
      if (soundPreviewSourceRef.current === source) {
        soundPreviewSourceRef.current = null;
        setSoundPreviewPlaying(false);
      }
    };
    soundPreviewSourceRef.current = source;
    setSoundPreviewPlaying(true);
    source.start();
  };
  const variableSelect = <Select showSearch allowClear style={{ width: '100%' }} value={args.resultVariable || undefined}
    options={variableOptions(variables.variables, t)} placeholder={t("dialogue.events.selectResultVariable")} onChange={resultVariable => update({ resultVariable })} />;
  const saveVariableSelect = <Select showSearch mode="multiple" allowClear style={{ width: '100%' }} value={args.variableIds ?? (args.variableId ? [args.variableId] : [])}
    options={variables.variables.map(variable => ({ value: variable.id, label: `${variable.name || variable.symbol} (${variable.type})` }))} placeholder={t("dialogue.events.selectVariableS")} onChange={(variableIds: string[]) => update({ variableIds, variableId: variableIds[0] ?? '' })} />;
  const dialogueFontOptions = (['fixed8x8', 'fixed8x16'] as PreviewFontId[]).map(font => {
    return {
      value: font,
      label: font === 'fixed8x8' ? t("settings.interface.fontS") : t("settings.interface.fontM"),
    };
  });
  const renderDialogueFontChoice = (value: unknown, label: string) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 32, textAlign: 'start' }}>
      <FontOptionPreview font={value === 'fixed8x8' ? 'fixed8x8' : 'fixed8x16'} fontSources={fontSources} paletteColors={fontPaletteColors} />
      {label}
    </span>
  );
  const dialogueFontSelect = <Select aria-label={t("dialogue.events.font")} size="large" showSearch optionFilterProp="label"
    optionRender={option => renderDialogueFontChoice(option.value, String(option.label ?? ''))}
    labelRender={({ value, label }) => renderDialogueFontChoice(value, typeof label === 'string' ? label : (value === 'fixed8x8' ? t("settings.interface.fontS") : t("settings.interface.fontM")))}
    value={args.dialogueFont === 'fixed8x8' ? 'fixed8x8' : 'fixed8x16'} options={dialogueFontOptions}
    onChange={dialogueFont => update({ dialogueFont })} />;
  const previewBackground = previewBackgroundColor(settings);
  const uiValueText = (source: { label?: string; value?: unknown }) => {
    const operand = normalizeNumericValue(source.value);
    const stored = operand.kind === 'variable' ? variables.variables.find(variable => variable.id === operand.variableId)?.initialValue : undefined;
    const value = operand.kind === 'number' ? operand.value
      : operand.kind === 'constant' ? NUMERIC_CONSTANTS[operand.constant]
      : Number(stored) || 0;
    const displayed = Math.max(-99999999, Math.min(99999999, Math.trunc(value)));
    return source.label ? `${source.label}: ${displayed}` : String(displayed);
  };
  const uiImageOptions = (spriteResources ?? []).filter(sprite => !sprite._deleted)
    .map(sprite => ({ value: sprite.id, label: sprite.name || sprite.id }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base', numeric: true }));
  const selectedUiImage = actorFrameThumbnails[args.spriteId];
  const findUiSprite = (id?: string): ISpriteSettings | undefined => spriteResources?.find(sprite => !sprite._deleted && sprite.id === id);
  const uiSpriteSource = (sprite: ISpriteSettings) => {
    if (sprite.sourceFolder === 'ui') return dialogueUiAssets.find(asset => asset.name === sprite.filename)?.path;
    const filename = String(sprite.filename ?? `${sprite.name ?? sprite.id}.png`).toLowerCase();
    return spriteImagePaths[filename] ?? spriteImagePaths[`${sprite.id}.png`.toLowerCase()];
  };
  const idlePreview = (sprite?: ISpriteSettings): UiImageClipPreviewProps | undefined => {
    if (!sprite) return;
    const clip = uiImageIdle(uiImageStates(sprite))?.clip;
    const source = uiSpriteSource(sprite);
    if (source && clip) return { sprite, source, clip, speed: previewNumericLiteral(sprite.playerAnimSpeed, 6, 0, 60) };
  };
  type UiSourceOwner = { sceneName?: string; type?: 'actor' | 'trigger'; name?: string; scriptName?: string };
  const showUiSourceOwner = event.command === EEvents.UI_DESTROY;
  const uiSources: Array<{ value: string; label: string; text: string; image?: string; spriteId?: string; x: number; y: number; font: string }> = [];
  const sourceLabel = (label: string, owner?: UiSourceOwner) => {
    if (!showUiSourceOwner || !owner) return label;
    const ownerType = owner.type
      ? t(owner.type === 'actor' ? 'world.tools.actor' : 'world.tools.trigger')
      : undefined;
    return [
      owner.sceneName,
      ownerType && `(${ownerType}) ${owner.name ?? ''}`.trim(),
      owner.scriptName && t('world.references.script', { name: owner.scriptName }),
      label,
    ].filter(Boolean).join(' → ');
  };
  const collectUiEvents = (items: any[], imagesOnly = false, owner?: UiSourceOwner) => {
    items.forEach(item => {
      if (!item || typeof item !== 'object') return;
      const sourceArgs = item.args ?? {};
      const alias = typeof sourceArgs.__uiAlias === 'string' ? sourceArgs.__uiAlias.trim() : '';
      if (item.command === EEvents.UI_SET_IMAGE && item.args?.__comment !== true) {
        const imageName = uiImageOptions.find(option => option.value === sourceArgs.spriteId)?.label ?? t('events.EVENT_UI_SET_IMAGE');
        uiSources.push({ value: item.id, label: sourceLabel(alias || imageName, owner),
          text: '', spriteId: sourceArgs.spriteId ?? '', image: actorFrameThumbnails[sourceArgs.spriteId], x: coordinatePixels(sourceArgs, 'x'), y: coordinatePixels(sourceArgs, 'y'), font: 'fixed8x16' });
      }
      if (!imagesOnly && (item.command === EEvents.UI_SET_TEXT || item.command === EEvents.UI_SET_VALUE)) {
        const truncateLabel = (value: unknown) => {
          const text = String(value ?? '');
          return text.length > 24 ? `${text.slice(0, 23)}…` : text;
        };
        const label = item.command === EEvents.UI_SET_TEXT
          ? `UI: ${truncateLabel(sourceArgs.text)}`
          : alias || `UI-Var: ${truncateLabel(sourceArgs.label)}`;
        uiSources.push({ value: item.id, label: sourceLabel(label.trim(), owner), text: item.command === EEvents.UI_SET_TEXT ? String(sourceArgs.text ?? '') : uiValueText(sourceArgs), x: coordinatePixels(sourceArgs, 'x'), y: coordinatePixels(sourceArgs, 'y'), font: sourceArgs.font ?? 'fixed8x16' });
      }
      if (item.children?.then) collectUiEvents(item.children.then, imagesOnly, owner);
      if (item.children?.else) collectUiEvents(item.children.else, imagesOnly, owner);
    });
  };
  const collectOwnedUiEvents = (entry: any, owner: UiSourceOwner, imagesOnly: boolean) => {
    for (const key of ['script', 'onEnterScript', 'onLeaveScript', 'onInteractScript', 'onInitScript', 'onUpdateScript']) {
      collectUiEvents(entry[key] ?? [], imagesOnly, owner);
    }
  };
  const collectSceneUiEvents = (scene: any, imagesOnly: boolean) => {
    const sceneName = scene.name || scene.id;
    collectUiEvents(scene.script ?? [], imagesOnly, { sceneName });
    Object.values(scene.eventGraphs ?? {}).forEach((graph: any) => collectUiEvents(graph.nodes ?? [], imagesOnly, { sceneName }));
    scene.triggers?.forEach((trigger: any) => collectOwnedUiEvents(trigger, { sceneName, type: 'trigger', name: trigger.name }, imagesOnly));
    scene.actors?.forEach((actor: any) => collectOwnedUiEvents(actor, { sceneName, type: 'actor', name: actor.name }, imagesOnly));
  };
  if (elementSelected) collectSceneUiEvents(elementSelected, false);
  if ([EEvents.UI_IMAGE_ANIMATION, EEvents.UI_ANIMATE, EEvents.UI_ANIMATION_STOP, EEvents.UI_HIDE, EEvents.UI_SHOW, EEvents.UI_DESTROY].includes(event.command as EEvents)) {
    allScenes?.filter(scene => !scene._deleted && scene.id !== elementSelected?.id).forEach(scene => collectSceneUiEvents(scene, true));
    const scripts = reusableScripts?.scripts?.filter(script => !script._deleted) ?? [];
    scripts.forEach(script => {
      const firstSource = uiSources.length;
      collectUiEvents(script.events ?? [], !showUiSourceOwner);
      Object.values(script.eventGraphs ?? {}).forEach(graph => collectUiEvents(graph.nodes ?? [], !showUiSourceOwner));
      if (!showUiSourceOwner || uiSources.length === firstSource) return;

      const locations = collectReferenceLocations(allScenes ?? [], scripts, script.id, 'script');
      const callers = new Map(locations.map(location => [
        JSON.stringify([location.sceneId, location.sceneObject?.type, location.sceneObject?.id, location.scriptId]),
        location,
      ]));
      // A reusable script can create the same UI from multiple owners.
      const caller = callers.size === 1 ? locations[0] : undefined;
      const callerScene = allScenes?.find(scene => scene.id === caller?.sceneId);
      const callerObject = caller?.sceneObject;
      const objects = callerObject?.type === 'actor' ? callerScene?.actors : callerScene?.triggers;
      const owner = {
        sceneName: caller?.scene,
        type: callerObject?.type,
        name: objects?.find(object => object.id === callerObject?.id)?.name,
        scriptName: script.name || script.id,
      };
      for (let index = firstSource; index < uiSources.length; index += 1) {
        uiSources[index].label = sourceLabel(uiSources[index].label, owner);
      }
    });
  }
  if (showUiSourceOwner && selectedResource?._resourceType === 'prefab') {
    const source = selectedResource.type === 'actor' ? selectedResource.actor : selectedResource.trigger;
    if (source) collectOwnedUiEvents(source, { type: selectedResource.type, name: selectedResource.name }, false);
  }
  if (event.command === EEvents.UI_IMAGE_ANIMATION && eventScript) collectUiEvents(eventScript, true);
  const uniqueUiSources = Array.from(new Map(uiSources.map(source => [source.value, source])).values());
  const selectedUiSource = uniqueUiSources.find(source => source.value === args.uiId);
  const uiSpeedOptions = [
    { value: 0.25, label: t("world.properties.speedSlower"), ppf: '0.25 PPF' },
    { value: 0.5, label: t("world.properties.speed"), ppf: '0.5 PPF' },
    { value: 1, label: t("world.properties.speed1"), ppf: '1 PPF' },
    { value: 2, label: t("world.properties.speed2"), ppf: '2 PPF' },
    { value: 3, label: t("world.properties.speed3"), ppf: '3 PPF' },
    { value: 4, label: t("world.properties.speed4Faster"), ppf: '4 PPF' },
  ];
  const uiSpeed = Number(args.speed ?? settings?.startMoveSpeed ?? 2);
  const customUiSpeed = args.customSpeed === true || !uiSpeedOptions.some(option => option.value === uiSpeed);
  const uiSpeedControl = <>
    <Form.Item label={t("sprites.interface.speed")}>
      <Select showSearch optionFilterProp="label" value={customUiSpeed ? 'custom' : uiSpeed} onChange={value => {
        if (value === 'custom') {
          const configuredSpeed = Number(settings?.startMoveSpeed);
          const customSpeed = configuredSpeed > 0 && configuredSpeed <= 10 && !uiSpeedOptions.some(option => option.value === configuredSpeed) ? configuredSpeed : 1.25;
          update({ customSpeed: true, speed: customSpeed });
        } else update({ customSpeed: false, speed: Number(value) });
      }}>
        {uiSpeedOptions.map(option => <Select.Option key={option.value} value={option.value} label={`${option.label} ${option.ppf}`}>
          <span style={{ display: 'flex', justifyContent: 'space-between' }}>{option.label}<span style={{ opacity: 0.6, marginLeft: 8 }}>{option.ppf}</span></span>
        </Select.Option>)}
        <Select.Option value="custom" label={t("world.defaults.customSpeed")}>{t("world.defaults.customSpeed")}</Select.Option>
      </Select>
    </Form.Item>
    {customUiSpeed && <Form.Item label={t("dialogue.events.customSpeedPixelsPerFrame")}>
      <InputNumber min={0.0625} max={10} step={0.0625} precision={4} value={uiSpeed} onChange={value => update({ customSpeed: true, speed: value ?? 1.25 })} style={{ width: '100%' }} />
    </Form.Item>}
  </>;

  const actorMoveEnabled = args.animated ?? event.command === EEvents.ACTOR_MOVE_TO;
  const [actorMoveTab, setActorMoveTab] = useState('movement');
  useEffect(() => {
    if (!actorMoveEnabled) setActorMoveTab('movement');
  }, [actorMoveEnabled]);
  const actorPositionHover = {
    onMouseEnter: () => { actorPositionHovered.current = true; dispatchActorPositionPreview(args); },
    onMouseLeave: () => { actorPositionHovered.current = false; window.dispatchEvent(new CustomEvent('gba-studio:actor-position-preview', { detail: null })); },
  };
  const actorPositionControl = <Form.Item>
    <Flex gap={8} style={{ width: '100%' }}>
      {(['x', 'y'] as const).map(axis => <Flex key={axis} vertical gap={4} style={{ flex: 1, minWidth: 0 }}>
        <Flex align="center" gap={4}><Typography.Text style={{ fontSize: 12 }}>{axis.toUpperCase()}</Typography.Text>
          {<Button type="text" size="small" aria-label={t('events.actor.coordinateUnit', { axis: axis.toUpperCase() })} title={t('events.actor.tileUnitHint')} style={{ height: 20, paddingInline: 4, fontSize: 11 }} onClick={() => { const unit = args[axis + 'Unit'] === 'tiles' ? 'pixels' : 'tiles'; update({ [axis + 'Unit']: unit }); }}>{args[axis + 'Unit'] === 'tiles' ? t('events.actor.tiles') : 'px'}</Button>}
        </Flex>
        <NumericEventInput min={0} value={args[axis] ?? 0} onChange={value => update({ [axis]: value })} />
      </Flex>)}
    </Flex>
  </Form.Item>;

  const followDeadZoneInputs = () => <Flex gap={8}>
    <NumericEventInput label={t('events.cameraFollow.width')} min={0} max={240} value={args.deadZoneWidth ?? 0}
      onChange={deadZoneWidth => update({ deadZoneWidth })} style={{ flex: 1, minWidth: 0 }} />
    <NumericEventInput label={t('events.cameraFollow.height')} min={0} max={160} value={args.deadZoneHeight ?? 0}
      onChange={deadZoneHeight => update({ deadZoneHeight })} style={{ flex: 1, minWidth: 0 }} />
  </Flex>;

  const uiAliasField = () => <Form.Item label={t('events.ui.alias')}>
    <DebouncedTextField aria-label={t('events.ui.alias')} dir="auto"
      value={typeof args.__uiAlias === 'string' ? args.__uiAlias : ''}
      onCommit={__uiAlias => update({ __uiAlias })} />
  </Form.Item>;

  switch (event.command) {
    case EEvents.CAMERA_STOP_FOLLOW:
      return <Typography.Paragraph type="secondary">{t('events.description.EVENT_CAMERA_STOP_FOLLOW')}</Typography.Paragraph>;
    case EEvents.CAMERA_FOLLOW:
      return <CameraFollowPreview event={event}><Form layout="vertical">
        <Form.Item label={t('events.cameraFollow.actor')}><WarningField warning={!String(args.actorId ?? '').trim()} message={t('events.pendingInputs')}>{React.cloneElement(actorSelect, { 'aria-label': t('events.cameraFollow.actor'), status: !String(args.actorId ?? '').trim() ? 'warning' : undefined })}</WarningField></Form.Item>
        <Form.Item label={t('events.cameraFollow.persist')} extra={t('events.cameraFollow.persistHelp')}><Switch aria-label={t('events.cameraFollow.persist')} checked={args.persistAcrossScenes === true} onChange={persistAcrossScenes => update({ persistAcrossScenes })} /></Form.Item>
        <Form.Item label={t('events.cameraFollow.clamp')}><Switch checked={args.clampToScene === true} onChange={clampToScene => update({ clampToScene })} /></Form.Item>
        <Flex gap={16} wrap style={{ marginBottom: 8 }}>
          <Checkbox checked={args.lockX === true} onChange={event => update({ lockX: event.target.checked })}>{t('events.cameraFollow.lockX')}</Checkbox>
          <Checkbox checked={args.lockY === true} onChange={event => update({ lockY: event.target.checked })}>{t('events.cameraFollow.lockY')}</Checkbox>
        </Flex>
        <Typography.Paragraph type="secondary">{t('events.cameraFollow.lockHelp')}</Typography.Paragraph>
        <Typography.Paragraph type="secondary">{t('events.cameraFollow.help')}</Typography.Paragraph>
        {followDeadZoneInputs()}
      </Form></CameraFollowPreview>;
    case EEvents.CAMERA_SHAKE:
      return <CameraShakeEvent args={args} onChange={update} />;
    case EEvents.SPAWN_ACTOR:
    case EEvents.ACTOR_SPAWN:
      return <div {...(args.source === 'prefab' ? {} : actorPositionHover)}><Form layout="vertical">
        <Form.Item label={t('events.spawn.source')}><Select aria-label={t('events.spawn.source')} value={args.source ?? 'actor'} options={[
          { value: 'actor', label: t('events.spawn.actor') }, { value: 'prefab', label: t('events.spawn.prefab') },
        ]} onChange={source => update({ source, actorId: '', prefabId: '' })} /></Form.Item>
        {args.source === 'prefab' ? <>
          <Form.Item label={t('events.spawn.prefab')} validateStatus={args.prefabId && !(prefabs?.prefabs ?? []).some(prefab => prefab.id === args.prefabId && prefab.type === 'actor' && !(prefab as any)._deleted) ? 'error' : undefined} help={args.prefabId && !(prefabs?.prefabs ?? []).some(prefab => prefab.id === args.prefabId && prefab.type === 'actor' && !(prefab as any)._deleted) ? t('events.spawn.missingPrefab') : undefined}><Select showSearch allowClear optionFilterProp="label" aria-label={t('events.spawn.prefab')} value={args.prefabId || undefined}
            options={(prefabs?.prefabs ?? []).filter(prefab => prefab.type === 'actor' && !(prefab as any)._deleted).map(prefab => ({ value: prefab.id, label: prefab.name }))}
            onChange={prefabId => update({ prefabId: prefabId ?? '' })} /></Form.Item>
          <Typography.Paragraph type="secondary">{t('events.spawn.prefabHint')}</Typography.Paragraph>
        </> : <Form.Item label={t('events.state.actor')}>{actorSelect}</Form.Item>}
        {actorPositionControl}</Form></div>;
    case EEvents.MOVE_ACTOR:
    case EEvents.ACTOR_MOVE_TO:
      return <div {...actorPositionHover}><Tabs size="small" activeKey={actorMoveEnabled ? actorMoveTab : 'movement'} onChange={setActorMoveTab} items={[
        { key: 'movement', label: t('events.actor.movement'), children: <Form layout="vertical"><Form.Item label={t('events.state.actor')}>{actorSelect}</Form.Item>{actorPositionControl}<ActorMotionSpeedControl enabled={args.animated ?? event.command === EEvents.ACTOR_MOVE_TO} speed={args.speed ?? settings?.startMoveSpeed ?? 1} animationSpeed={args.animationSpeed ?? settings?.startAnimSpeed ?? 6} onChange={update} /></Form> },
        { key: 'options', label: t('events.actor.options'), disabled: !actorMoveEnabled, children: <Form layout="vertical">
          <Form.Item label={t('events.actor.collideWith')}><Space wrap>
            <Checkbox checked={args.collideWalls !== false} onChange={e => update({ collideWalls: e.target.checked })}>{t('events.actor.walls')}</Checkbox>
            <Checkbox checked={args.collideActors === true} onChange={e => update({ collideActors: e.target.checked })}>{t('events.actor.actors')}</Checkbox>
          </Space></Form.Item>
          <Form.Item label={t('events.actor.lockDirection')}><Select aria-label={t('events.actor.lockDirection')} value={args.lockDirection ?? 'none'} options={['none', 'horizontal', 'vertical'].map(value => ({ value, label: t(`events.actor.lock.${value}`) }))} onChange={lockDirection => update({ lockDirection })} /></Form.Item>
        </Form> },
        { key: 'movement-type', label: t('events.actor.movementType'), disabled: !actorMoveEnabled, children: <Form layout="vertical"><Form.Item label={t('events.actor.movementType')}><Select aria-label={t('events.actor.movementType')} value={args.movementType ?? 'horizontal-first'} options={['horizontal-first', 'vertical-first', 'diagonal'].map(value => ({ value, label: t(`events.actor.type.${value}`) }))} onChange={movementType => update({ movementType })} /></Form.Item></Form> },
      ]} /></div>;
    case EEvents.ACTOR_SET_POSITION:
      return <div {...actorPositionHover}><Form layout="vertical"><Form.Item label={t('events.state.actor')}>{actorSelect}</Form.Item>{actorPositionControl}</Form></div>;
    case EEvents.REMOVE_ACTOR:
    case EEvents.ACTOR_DESPAWN:
      return <Form layout="vertical">
        <Form.Item label={t('events.spawn.source')}><Select aria-label={t('events.spawn.source')} value={args.source ?? 'actor'} options={[
          { value: 'actor', label: t('events.spawn.actor') }, { value: 'prefab', label: t('events.spawn.prefab') },
        ]} onChange={source => update({ source, actorId: '', prefabId: '' })} /></Form.Item>
        {args.source === 'prefab' ? <>
          <Form.Item label={t('events.spawn.prefab')} validateStatus={args.prefabId && !(prefabs?.prefabs ?? []).some(prefab => prefab.id === args.prefabId && prefab.type === 'actor' && !(prefab as any)._deleted) ? 'error' : undefined} help={args.prefabId && !(prefabs?.prefabs ?? []).some(prefab => prefab.id === args.prefabId && prefab.type === 'actor' && !(prefab as any)._deleted) ? t('events.spawn.missingPrefab') : undefined}><Select showSearch allowClear optionFilterProp="label" aria-label={t('events.spawn.prefab')} value={args.prefabId || undefined}
            options={(prefabs?.prefabs ?? []).filter(prefab => prefab.type === 'actor' && !(prefab as any)._deleted).map(prefab => ({ value: prefab.id, label: prefab.name }))}
            onChange={prefabId => update({ prefabId: prefabId ?? '' })} /></Form.Item>
          <Typography.Paragraph type="secondary">{t('events.spawn.removePrefabHint')}</Typography.Paragraph>
        </> : <Form.Item label={t('events.state.actor')}>{actorSelect}</Form.Item>}
      </Form>;
    case EEvents.SHOW_EMOTE: {
      const actorId = !args.actorId || args.actorId === '__SELF__' ? activeActor?.id : args.actorId;
      const actorSpriteId = actorId === '__PLAYER__' ? initialPlayerSpriteId(elementSelected ?? undefined, settings)
        : elementSelected?.actors?.find(actor => actor.id === actorId)?.spriteId;
      const actor = (spriteResources ?? []).find(sprite => sprite.id === actorSpriteId);
      const source = selectedEmoteFile && emotePreviews[selectedEmoteFile];
      return <div ref={uiElementFieldRef}><Form layout="vertical">
        <Form.Item label={t('events.actorPriority.actor')}>{emoteActorSelect}</Form.Item>
        <Form.Item label={t('events.emote.size')}>
          <Segmented block value={emoteSize} options={[8, 16, 32].map(value => ({ value, label: `${value}×${value}` }))}
            onChange={size => update({ size: String(size), ...(size === emoteSize ? {} : { emoteId: '' }) })} />
        </Form.Item>
        <Form.Item label={t('dialogue.events.emote')}>{emoteSelect}</Form.Item>
        {animatedDirectionControl('emotes', selectedEmoteFile)}
        {initialImageAnimationControls('emotes', selectedEmoteFile)}
        <Form.Item label={t('events.emote.move')}><Switch aria-label={t('events.emote.move')} checked={args.move !== false} onChange={move => update({ move })} /></Form.Item>
        {number(t('events.emote.originDistance'), 'distance', 0, 256, 12)}
        {number(t('events.emote.duration'), 'durationFrames', 1, 3600, 36)}
        <Flex gap={24} wrap="wrap">
          <Form.Item label={t('events.emote.fadeIn')}><Switch aria-label={t('events.emote.fadeIn')} checked={args.fadeIn === true} onChange={fadeIn => update({ fadeIn })} /></Form.Item>
          <Form.Item label={t('events.emote.fadeOut')}><Switch aria-label={t('events.emote.fadeOut')} checked={args.fadeOut === true} onChange={fadeOut => update({ fadeOut })} /></Form.Item>
        </Flex>
      </Form>
        {uiElementPreviewAnchor && source && <EmotePreview anchor={uiElementPreviewAnchor} source={source} clip={animatedAssetIdle('emotes', selectedEmoteFile)}
          actor={actorFrameThumbnails[actorSpriteId + ':down'] ?? (actorId && spriteImageForActor(actorId))} originX={actor?.playerCanvasOriginX ?? 0} originY={actor?.playerCanvasOriginY ?? 8}
          size={emoteSize} distance={previewNumericLiteral(args.distance, 12, 0, 256)} duration={previewNumericLiteral(args.durationFrames, 36, 1, 3600)}
          move={args.move !== false} fadeIn={args.fadeIn === true} fadeOut={args.fadeOut === true} background={previewBackground} />}
      </div>;
    }
    case EEvents.VISIBLE_ACTOR:
    case EEvents.ACTOR_SET_VISIBLE:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.actorId")}>{actorSelect}</Form.Item><Form.Item label={t("dialogue.events.visible")}><Switch checked={args.visible !== false} onChange={visible => update({ visible })} /></Form.Item></Form>;
    case EEvents.SET_ACTOR_PRIORITY:
      return <Form layout="vertical"><Form.Item label={t('events.actorPriority.actor')}>{actorSelect}</Form.Item>{number(t('events.actorPriority.priority'), 'priority', 0, 3, 2, t('events.actorPriority.help'))}</Form>;
    case EEvents.HIDE_ACTOR:
    case EEvents.SHOW_ACTOR:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.actorId")}>{actorSelect}</Form.Item></Form>;
    case EEvents.HIDE_ALL_SPRITES:
      return <Space><Typography.Text type="secondary">{t("dialogue.events.hidesAllSpritesInTheCurrentScene")}</Typography.Text></Space>;
    case EEvents.SHOW_ALL_SPRITES:
      return <Space><Typography.Text type="secondary">{t("dialogue.events.showsAllSpritesInTheCurrentScene")}</Typography.Text></Space>;
    case EEvents.PLAY_MUSIC:
      return <Form layout="vertical"><Form.Item label={t("editor.music")}>{musicSelect}</Form.Item>{number(t("music.effects.group.volume"), 'volume', 0, 100)}<Form.Item label={t('events.music.loop')}><Switch aria-label={t('events.music.loop')} checked={args.loop !== false} onChange={loop => update({ loop })} /></Form.Item></Form>;
    case EEvents.MUSIC_PLAY_JINGLE:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.jingle")}>{musicSelect}</Form.Item>{number(t("music.effects.group.volume"), 'volume', 0, 100)}</Form>;
    case EEvents.PLAY_SOUND:
      return <Form layout="vertical">
        <Form.Item label={t('events.sound.assetLabel')}>{soundSelect}</Form.Item>
        <Space wrap style={{ marginBottom: 16 }}>
          <Button onClick={openSfxGenerator}>{t(args.soundSource === 'generated' ? 'events.sound.edit' : 'events.sound.create')}</Button>
          <Button disabled={!args.soundId} icon={soundPreviewPlaying ? <StopOutlined /> : <PlayCircleOutlined />} loading={soundPreviewLoading} onClick={() => {
            if (soundPreviewPlaying) { stopSoundPreview(); return; }
            setSoundPreviewLoading(true);
            void previewGeneratedSound()
              .catch(() => notification.error({ message: t('sfx.previewUnavailable') }))
              .finally(() => setSoundPreviewLoading(false));
          }}>{t(soundPreviewPlaying ? 'sfx.stop' : 'sfx.preview')}</Button>
        </Space>
        <Modal open={sfxModalOpen} title={t('sfx.title')} footer={null} width={1100} destroyOnHidden onCancel={() => setSfxModalOpen(false)}>
          {sfxModalOpen && <SfxGenerator sourceDocument={sfxDraft} onSaved={() => {}} onApply={parameters => {
            update({ soundSource: 'generated', soundId: 'generated', sfxParameters: JSON.stringify(parameters) });
            setSfxModalOpen(false);
          }} />}
        </Modal>
        <Form.Item label={t('events.sound.group')}><SoundGroupInput eventId={event.id} value={args.group} onCommit={group => update({ group })} /></Form.Item>
        <SoundPlaybackControls args={args} onChange={update} />
        <Form.Item label={t('events.sound.priority')} extra={t('events.sound.priorityHelp', { count: 4 })}>
          <NumericEventInput value={args.priority ?? 0} min={-32767} max={32767} onChange={priority => update({ priority })} />
        </Form.Item>
      </Form>;
    case EEvents.RUMBLE:
      return <RumbleEvent args={args} onChange={update} />;
    case EEvents.SET_MUSIC_VOLUME:
      return <Form layout="vertical">{number(t("music.effects.group.volume"), 'volume', 0, 100)}</Form>;
    case EEvents.SOUND_STOP:
      return <Form layout="vertical"><Form.Item label={t('events.sound.group')}><SoundGroupSelect value={args.group} onChange={group => update({ group })} /></Form.Item></Form>;
    case EEvents.WINDOW_EFFECT_ENABLE:
    case EEvents.HBE_EFFECT_ENABLE: {
      const windowEffect = event.command === EEvents.WINDOW_EFFECT_ENABLE;
      const followActor = windowEffect && args.followActor === true;
      const preset = windowEffect ? 'spotlight' : args.preset ?? 'mosaic_wave';
      const positionWave = preset === 'position_wave';
      const actorWave = positionWave && args.target === 'actor';
      const showLayer = preset !== 'spotlight' && preset !== 'backdrop_gradient' && !actorWave;
      const previewOptions = actorWave ? { ...args, actorPreviewSrc: spriteImageForActor(
        args.actorId === '__SELF__' ? activeActor?.id ?? '' : args.actorId || '__PLAYER__') } : args;
      return <HBlankPreviewArea eventId={event.id} layerId={hblankLayerId} preset={preset} intensity={previewNumericLiteral(args.intensity, 8, 0, 16)} options={previewOptions}><Form layout="vertical">
        {!windowEffect && <Form.Item label={t("dialogue.events.preset")}><Select aria-label={t("dialogue.events.preset")} value={preset} options={[{ value: 'position_wave', label: t('events.hblank.positionWave') }, { value: 'mosaic_wave', label: t("dialogue.events.mosaicWave") }, { value: 'mosaic_in', label: t("dialogue.events.mosaicIn") }, { value: 'backdrop_gradient', label: t("dialogue.events.backdropGradient") }, { value: 'palette_wave', label: t("dialogue.events.paletteWave") }, { value: 'green_swap', label: t("dialogue.events.greenSwap") }, ...(preset === 'spotlight' ? [{ value: 'spotlight', label: t('events.hblank.spotlight') }] : [])]} onChange={preset => update({ preset })} /></Form.Item>}
        {preset === 'green_swap'
          ? <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>{t("dialogue.events.greenSwapIsAnOnOffHardware")}</Typography.Text>
          : !positionWave && number(t("dialogue.events.intensity"), 'intensity', 0, 16, 8)}
        {positionWave && <>
          <Form.Item label={t('events.hblank.target')}>
            <Select aria-label={t('events.hblank.target')} value={args.target ?? 'background'}
              options={[{ value: 'background', label: t('events.hblank.background') }, { value: 'actor', label: t('events.state.actor') }]}
              onChange={target => update({ target })} />
          </Form.Item>
          <Form.Item label={t('events.flip.axis')}>
            <Select aria-label={t('events.flip.axis')} value={args.axis ?? 'x'}
              options={[{ value: 'x', label: t('events.flip.horizontal') }, { value: 'y', label: t('events.flip.vertical') }]}
              onChange={axis => update({ axis })} />
          </Form.Item>
          <Form.Item label={t('events.hblank.waveform')}>
            <Select aria-label={t('events.hblank.waveform')} value={args.waveform ?? 'sine'}
              options={hblankWaveforms.map(value => ({ value, label: t(`events.hblank.${value}`) }))}
              onChange={waveform => update({ waveform })} />
          </Form.Item>
          {hblankWaveFields.map(({ field, min, max, initial }) =>
            <React.Fragment key={field}>{number(t(`events.hblank.${field}`), field, min, max, initial,
              field === 'phaseSpeed' || field === 'durationFrames' ? t(`events.hblank.${field}Help`) : undefined)}</React.Fragment>
          )}
        </>}
        {(positionWave || preset === 'backdrop_gradient') && hblankLineRange.map(({ field, min, max, initial }) =>
          <React.Fragment key={field}>{number(t(`events.hblank.${field}`), field, min, max, initial)}</React.Fragment>
        )}
        {preset === 'backdrop_gradient' && <Flex gap={12}>
          <Form.Item label={t('events.hblank.colorStart')}><PaletteColorPicker width={48} color={args.colorStart ?? '#0000ff'} label={t('events.hblank.colorStart')} onChange={colorStart => update({ colorStart })} /></Form.Item>
          <Form.Item label={t('events.hblank.colorEnd')}><PaletteColorPicker width={48} color={args.colorEnd ?? '#ff0000'} label={t('events.hblank.colorEnd')} onChange={colorEnd => update({ colorEnd })} /></Form.Item>
        </Flex>}
        {windowEffect && <Form.Item label={t('events.hblank.followActor')}>
          <Switch aria-label={t('events.hblank.followActor')} checked={followActor}
            onChange={enabled => update({ followActor: enabled, actorId: args.actorId || '__PLAYER__' })} />
        </Form.Item>}
        {(followActor || actorWave) && <Form.Item label={t('events.state.actor')}>
          {React.cloneElement(actorSelect, { 'aria-label': t('events.state.actor'), allowClear: false, value: args.actorId || '__PLAYER__' })}
        </Form.Item>}
        {followActor && <Form.Item label={t('events.hblank.spotlightDeadZone')} extra={t('events.hblank.spotlightDeadZoneHelp')}>
          {followDeadZoneInputs()}
        </Form.Item>}
        {preset === 'spotlight' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 12 }}>
          {spotlightGeometry.slice(followActor ? 2 : 0).map(({ field, min, max, initial }) =>
            <NumericEventInput key={field} label={t(`events.hblank.${field}`)} min={min} max={max}
              value={args[field] ?? initial} onChange={value => update({ [field]: value })} />
          )}
        </div>}
        {windowEffect && number(t('events.hblank.edgeSoftness'), 'edgeSoftness', 0, 32, 0)}
        {preset === 'spotlight' && <SpotlightSpriteCost intensity={args.intensity}
          centerX={args.centerX} centerY={args.centerY} radiusX={args.radiusX} radiusY={args.radiusY}
          edgeSoftness={windowEffect ? args.edgeSoftness : 0} followActor={followActor} />}
        {showLayer && <Form.Item label={t("dialogue.events.layer")}>
          <Segmented block value={hblankLayerId} options={(singleLayerScene ? [2] : [0, 1, 2, 3]).map(layerId => ({ value: layerId, label: t("dialogue.events.layer2", { value0: String(layerId) }) }))} onChange={value => update({ layerId: value as number })} />
        </Form.Item>}
        {showLayer && <Form.Item label={t("dialogue.events.currentBackground")} style={{ marginBottom: 0 }}>
          <CurrentBackgroundThumbnail eventId={event.id} layerId={hblankLayerId} />
        </Form.Item>}
      </Form></HBlankPreviewArea>;
    }
    case EEvents.WINDOW_EFFECT_DISABLE:
      return <Typography.Text type="secondary">{t('events.description.EVENT_WINDOW_EFFECT_DISABLE')}</Typography.Text>;
    case EEvents.HBE_EFFECT_DISABLE:
      return <Space><Typography.Text type="secondary">{t("dialogue.events.disablesTheActiveHBlankPreset")}</Typography.Text></Space>;
    case EEvents.BLEND_ALPHA:
      return <Form layout="vertical">{number(t('events.blend.topWeight'), 'alpha', 0, 100, 100)}{number(t('events.blend.bottomWeight'), 'bottomAlpha', 0, 100, typeof args.alpha === 'number' ? 100 - args.alpha : 0)}<Typography.Paragraph type="secondary">{t('events.blend.help')}</Typography.Paragraph></Form>;
    case EEvents.ACTOR_SET_FLIP:
      return <Form layout="vertical">
        <Form.Item label={t('events.visual.actor')}><Select aria-label={t('events.visual.actor')} showSearch optionFilterProp="label" value={args.actorId ?? '__PLAYER__'} options={emoteActorOptions} onChange={actorId => update({ actorId })} /></Form.Item>
        <Form.Item label={t('events.flip.axis')}><Select aria-label={t('events.flip.axis')} value={args.axis ?? 'horizontal'} options={['horizontal', 'vertical', 'both'].map(value => ({ value, label: t('events.flip.' + value) }))} onChange={axis => update({ axis })} /></Form.Item>
        <Form.Item label={t('events.flip.operation')}><Select aria-label={t('events.flip.operation')} value={args.operation ?? 'enable'} options={['enable', 'disable', 'toggle'].map(value => ({ value, label: t('events.flip.' + value) }))} onChange={operation => update({ operation })} /></Form.Item>
        <Typography.Paragraph type="secondary">{t('events.flip.help')}</Typography.Paragraph>
      </Form>;
    case EEvents.ACTOR_COPY_PROPERTIES:
      return <Form layout="vertical">
        <Form.Item label={t('events.copyActor.source')}><Select aria-label={t('events.copyActor.source')} showSearch optionFilterProp="label" value={args.sourceActorId ?? '__PLAYER__'} options={emoteActorOptions} onChange={sourceActorId => update({ sourceActorId })} /></Form.Item>
        <Form.Item label={t('events.copyActor.destination')}><Select aria-label={t('events.copyActor.destination')} showSearch optionFilterProp="label" value={args.actorId || undefined} placeholder={t('events.state.selectActor')} options={emoteActorOptions} onChange={actorId => update({ actorId })} /></Form.Item>
        <ActorCopyPropertiesFields key={event.id} args={args} update={update} />
        <Typography.Paragraph type="secondary">{t('events.copyActor.help')}</Typography.Paragraph>
      </Form>;
    case EEvents.ACTOR_SET_BLEND:
      return <Form layout="vertical"><Form.Item label={t('events.visual.actor')}><Select aria-label={t('events.visual.actor')} showSearch optionFilterProp="label" value={args.actorId ?? '__PLAYER__'} options={emoteActorOptions} onChange={actorId => update({ actorId })} /></Form.Item><Form.Item label={t('events.blend.enabled')}><Switch aria-label={t('events.blend.enabled')} checked={args.enabled !== false} onChange={enabled => update({ enabled })} /></Form.Item><Typography.Paragraph type="secondary">{t('events.blend.help')}</Typography.Paragraph></Form>;
    case EEvents.BACKGROUND_FADE_IN:
    case EEvents.BACKGROUND_FADE_OUT: {
      const layerId = singleLayerScene ? 2 : args.layerId ?? 0;
      return <Form layout="vertical">
        <Form.Item label={t('dialogue.events.layer')}>
          <Segmented aria-label={t('dialogue.events.layer')} value={layerId}
            options={(singleLayerScene ? [2] : [0, 1, 2, 3]).map(value => ({ value, label: t('dialogue.events.layer2', { value0: String(value) }) }))}
            onChange={layerId => update({ layerId })} />
        </Form.Item>
        <CurrentBackgroundThumbnail eventId={event.id} layerId={layerId} />
        <NumericEventInput label={t('dialogue.events.durationFrames')} min={1} max={600}
          value={args.durationFrames ?? 60} onChange={durationFrames => update({ durationFrames })} />
        <Typography.Paragraph type="secondary">{t('events.backgroundFade.help')}</Typography.Paragraph>
      </Form>;
    }
    case EEvents.BACKGROUND_SET_BLEND:
      return <Form layout="vertical"><Form.Item label={t('dialogue.events.layer')}><Segmented aria-label={t('dialogue.events.layer')} value={singleLayerScene ? 2 : args.layerId ?? 0} options={(singleLayerScene ? [2] : [0, 1, 2, 3]).map(value => ({ value, label: t('dialogue.events.layer2', { value0: String(value) }) }))} onChange={layerId => update({ layerId })} /></Form.Item><Form.Item label={t('events.blend.top')}><Switch aria-label={t('events.blend.top')} checked={args.top === true} onChange={top => update({ top })} /></Form.Item><Form.Item label={t('events.blend.bottom')}><Switch aria-label={t('events.blend.bottom')} checked={args.bottom !== false} onChange={bottom => update({ bottom })} /></Form.Item><CurrentBackgroundThumbnail eventId={event.id} layerId={singleLayerScene ? 2 : args.layerId ?? 0} /><Typography.Paragraph type="secondary">{t('events.blend.help')}</Typography.Paragraph></Form>;
    case EEvents.SET_BACKGROUND_COLOR:
      return <Form layout="vertical"><Form.Item label={t('backgroundColor.label')}>
        <BackgroundColorInput mode={args.mode ?? 'black'} color={args.color ?? '#000000'} onChange={value => update(value)} />
      </Form.Item><Typography.Paragraph type="secondary">{t('backgroundColor.eventHelp')}</Typography.Paragraph></Form>;
    case EEvents.SHOOTER_START:
    case EEvents.SHOOTER_SPAWN_WAVE:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.waveId")}><Input value={args.waveId ?? ''} placeholder={t("world.defaults.defaultWave")} onChange={event => update({ waveId: event.target.value })} /></Form.Item></Form>;
    case EEvents.SHOOTER_LOAD_STAGE:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.waveId")}><Input value={args.waveId ?? ''} placeholder={t("world.defaults.defaultWave")} onChange={event => update({ waveId: event.target.value })} /></Form.Item><Form.Item label={t("dialogue.events.musicId")}>{musicSelect}</Form.Item>{number(t("dialogue.events.musicVolume"), 'musicVolume', 0, 100, 100)}<Form.Item label={t("dialogue.events.backgroundId")}><Input value={args.backgroundId ?? ''} placeholder={t("dialogue.events.keepCurrentBackground")} onChange={event => update({ backgroundId: event.target.value })} /></Form.Item>{number(t("dialogue.events.backgroundLayer"), 'backgroundLayer', 0, 3, 0)}</Form>;
    case EEvents.SHOOTER_SET_BACKGROUND_MODE:
      return <Form layout="vertical">{number(t("dialogue.events.layer"), 'layerId', 0, 3, 0)}<Form.Item label={t("dialogue.events.visible")}><Switch checked={args.visible !== false} onChange={visible => update({ visible })} /></Form.Item>{number(t("dialogue.events.scrollX"), 'x', -2048, 2048, 0)}{number(t("dialogue.events.scrollY"), 'y', -2048, 2048, 0)}{number(t("dialogue.events.parallaxX"), 'x', -200, 200, 100)}{number(t("dialogue.events.parallaxY"), 'y', -200, 200, 100)}</Form>;
    case EEvents.SHOOTER_SPAWN_BOSS:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.bossArchetype")}><Input value={args.archetypeId ?? ''} onChange={event => update({ archetypeId: event.target.value })} /></Form.Item><CoordinateInputs args={args} onChange={update} defaults={[120, 32]} min={[-512, -512]} max={[512, 512]} /><Form.Item label={t("dialogue.events.dropId")}><Input value={args.dropId ?? ''} onChange={event => update({ dropId: event.target.value })} /></Form.Item></Form>;
    case EEvents.SHOOTER_SET_BOSS_PHASE:
      return <Form layout="vertical">{number(t("dialogue.events.bossPhase"), 'phase', 0, 7, 0)}</Form>;
    case EEvents.SHOOTER_WAIT_SIGNAL:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.signal")}><Select value={args.signal ?? 'wave_cleared'} options={[{ value: 'wave_cleared', label: t("dialogue.events.waveCleared") }, { value: 'boss_defeated', label: t("dialogue.events.bossDefeated") }, { value: 'player_dead', label: t("dialogue.events.playerDead") }, { value: 'stage_cleared', label: t("dialogue.events.stageCleared") }]} onChange={signal => update({ signal })} /></Form.Item>{number(t("dialogue.events.timeoutFrames0Infinite"), 'timeoutFrames', 0, 65535, 0)}</Form>;
    case EEvents.SHOOTER_GRANT:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.grant")}><Select value={args.grant ?? 'score'} options={[{ value: 'weapon', label: t("dialogue.events.weaponLevel") }, { value: 'bombs', label: t("dialogue.events.bombs") }, { value: 'shield', label: t("dialogue.events.shield") }, { value: 'experience', label: t("dialogue.events.experience") }, { value: 'score', label: t("dialogue.events.score") }]} onChange={grant => update({ grant })} /></Form.Item>{number(t("dialogue.events.amount"), 'value', 0, 9999, 1)}</Form>;
    case EEvents.SHOOTER_SET_STAT:
    case EEvents.SHOOTER_ADD_STAT:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.stat")}><Select value={args.stat ?? 'player_hit_points'} options={[{ value: 'player_hit_points', label: t("dialogue.events.playerHitPoints") }, { value: 'default_damage', label: t("dialogue.events.defaultDamage") }, { value: 'score', label: t("dialogue.events.score") }, { value: 'level', label: t("dialogue.events.level") }, { value: 'bombs', label: t("dialogue.events.bombs") }, { value: 'shield', label: t("dialogue.events.shield") }, { value: 'experience', label: t("dialogue.events.experience") }, { value: 'mode_flags', label: t("dialogue.events.modeFlags") }]} onChange={stat => update({ stat })} /></Form.Item>{number(t("music.envelope.value"), 'value', event.command === EEvents.SHOOTER_ADD_STAT ? -9999 : 0, 9999, event.command === EEvents.SHOOTER_ADD_STAT ? 1 : 3)}</Form>;
    case EEvents.SHOOTER_PAUSE:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.paused")}><Switch checked={args.paused === true} onChange={paused => update({ paused })} /></Form.Item></Form>;
    case EEvents.SHOOTER_SET_PLAYER_ENABLED:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.playerEnabled")}><Switch checked={args.enabled !== false} onChange={enabled => update({ enabled })} /></Form.Item></Form>;
    case EEvents.ACTOR_SET_DIRECTION:
      return <Form layout="vertical"><Form.Item label={t('events.visual.actor')}><Select aria-label={t('events.visual.actor')} showSearch optionFilterProp="label" value={args.actorId ?? '__PLAYER__'} options={emoteActorOptions} onChange={actorId => update({ actorId })} /></Form.Item>
        <Form.Item label={t('values.direction')}>
          <DirectionRadioGroup aria-label={t('values.direction')} buttonStyle="solid" style={{ width: '100%' }} value={args.direction ?? 'down'} onChange={event => update({ direction: event.target.value })}>
            {([['left', CaretLeftFilled], ['up', CaretUpFilled], ['down', CaretDownFilled], ['right', CaretRightFilled]] as const).map(([direction, Icon]) =>
              <Radio.Button key={direction} value={direction} aria-label={t(`values.direction.${direction}`)} style={{ flex: 1, minWidth: 0, textAlign: 'center' }}><Icon /></Radio.Button>
            )}
          </DirectionRadioGroup>
        </Form.Item>
      </Form>;
    case EEvents.ACTOR_SET_ROTATION:
    case EEvents.ACTOR_SET_SCALE: {
      const rotation = event.command === EEvents.ACTOR_SET_ROTATION;
      return <Form layout="vertical"><Form.Item label={t('events.visual.actor')}>{actorSelect}</Form.Item>
        {rotation
          ? <NumericEventInput label={t('events.transform.rotation')} min={-180} max={180} value={args.angle ?? 0} onChange={angle => update({ angle })} />
          : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
            <NumericEventInput label={t('events.transform.scaleX')} min={10} max={400} value={args.scaleX ?? args.scale ?? 100} onChange={scaleX => update({ scaleX })} />
            <NumericEventInput label={t('events.transform.scaleY')} min={10} max={400} value={args.scaleY ?? args.scale ?? 100} onChange={scaleY => update({ scaleY })} />
          </div>}
        <NumericEventInput label={t('events.transform.duration')} min={1} max={600} value={args.durationFrames ?? 1} onChange={durationFrames => update({ durationFrames })} />
        <Typography.Paragraph type="secondary">{t('events.transform.hint')}</Typography.Paragraph>
      </Form>;
    }
    case EEvents.ACTOR_FADE_IN:
    case EEvents.ACTOR_FADE_OUT:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.actorId")}>{actorSelect}</Form.Item>
        <Form.Item label={t("dialogue.events.durationFrames")}><NumericEventInput min={1} max={600} value={args.durationFrames ?? 60} onChange={durationFrames => update({ durationFrames })} /></Form.Item>
        <Typography.Paragraph type="secondary">{t('events.actorFade.help')}</Typography.Paragraph>
      </Form>;
    case EEvents.SPRITE_EFFECT:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.actorId")}>{actorSelect}</Form.Item>{number(t("dialogue.events.rotationDegrees"), 'rotation', -180, 180, 0)}{number(t("dialogue.events.scale"), 'scale', 10, 400, 100)}<Form.Item label={t("dialogue.events.visible")}><Switch checked={args.visible !== false} onChange={visible => update({ visible })} /></Form.Item><Form.Item label={t("settings.interface.fadeColor")}><Select value={args.fadeColor ?? 'none'} options={[{ value: 'none', label: t("events.motion.none") }, { value: 'black', label: t("backgroundColor.black") }, { value: 'white', label: t("backgroundColor.white") }]} onChange={fadeColor => update({ fadeColor })} /></Form.Item>{number(t("dialogue.events.fadeIntensity"), 'fadeIntensity', 0, 100, 0)}{number(t("dialogue.events.durationFrames"), 'durationFrames', 1, 600, 1)}</Form>;
    case EEvents.ACTOR_SET_TINT:
    case EEvents.ACTOR_SET_SATURATION:
    case EEvents.ACTOR_SET_BRIGHTNESS:
    case EEvents.ACTOR_SET_OPACITY: {
      const tint = event.command === EEvents.ACTOR_SET_TINT;
      const saturation = event.command === EEvents.ACTOR_SET_SATURATION;
      const brightness = event.command === EEvents.ACTOR_SET_BRIGHTNESS;
      const field = tint ? 'strength' : saturation ? 'saturation' : brightness ? 'brightness' : 'opacity';
      return <Form layout="vertical"><Form.Item label={t('events.visual.actor')}>{actorSelect}</Form.Item>
        {tint && <Form.Item label={t('events.visual.color')}>
          <ColorPicker disabledAlpha rootClassName="gba-palette-color-picker" value={args.color ?? '#ffffff'} onChange={color => update({ color: color.toHexString() })}>
            <button type="button" aria-label={t('events.visual.color')} style={{ display: 'block', width: 48, height: 48, padding: 0, overflow: 'hidden', cursor: 'pointer', borderRadius: 4, border: '1px solid rgba(127,127,127,.45)' }}>
              <span style={{ display: 'block', width: '100%', height: '100%', background: args.color ?? '#ffffff' }} />
            </button>
          </ColorPicker>
        </Form.Item>}
        <NumericEventInput label={t('events.visual.' + field)} min={brightness ? -100 : 0} max={100} value={args.value ?? (saturation || !tint && !brightness ? 100 : 0)} onChange={value => update({ value })} />
        {tint && <NumericEventInput label={t('events.transform.duration')} min={1} max={600} value={args.durationFrames ?? 1} onChange={durationFrames => update({ durationFrames })} />}
        <Typography.Paragraph type="secondary">{t(event.command === EEvents.ACTOR_SET_OPACITY ? 'events.visual.opacityHint' : 'events.visual.paletteHint')}</Typography.Paragraph>
      </Form>;
    }
    case EEvents.UI_SET_IMAGE: {
      const spriteClip = uiElementPreviewAnchor ? idlePreview(findUiSprite(args.spriteId)) : undefined;
      return <>
        <div ref={uiElementFieldRef}>
          <Form layout="vertical">
            <Form.Item label={t('events.changeSprite.sprite')}>
              <Select aria-label={t('events.changeSprite.sprite')} size="large" showSearch optionFilterProp="label"
                value={args.spriteId || undefined} options={uiImageOptions}
                status={args.spriteId && !uiImageOptions.some(option => option.value === args.spriteId) ? 'error' : undefined}
                optionRender={option => pickerOption(actorFrameThumbnails[String(option.value)], option.label)}
                labelRender={({ value, label }) => pickerOption(actorFrameThumbnails[String(value)], label)}
                onChange={spriteId => update({ spriteId })} />
            </Form.Item>
            {uiAliasField()}
            <Form.Item label={t('music.inspector.position')}>
              <CoordinateInputs args={args} onChange={update} min={[0, 0]} max={[240, 160]} />
            </Form.Item>
          </Form>
        </div>
        {uiElementPreviewAnchor && (selectedUiImage || spriteClip) && <UiElementPreview eventId={event.id}
          text="" image={selectedUiImage} spriteClip={spriteClip} anchor={uiElementPreviewAnchor} x={coordinatePixels(args, 'x')} y={coordinatePixels(args, 'y')}
          font="fixed8x16" fontSources={fontSources} backgroundColor={previewBackground} />}
      </>;
    }
    case EEvents.EMOTE_ANIMATION:
    case EEvents.AVATAR_ANIMATION: {
      const emote = event.command === EEvents.EMOTE_ANIMATION;
      const folder = emote ? 'emotes' : 'avatars';
      const assetKey = emote ? 'emoteId' : 'avatarImage';
      const options = (emote ? emoteOptions : avatarOptions).flatMap(option => {
        const sprite = animatedAsset(folder, option.file);
        return sprite ? [{ ...option, disabled: false, sprite }] : [];
      });
      const selected = options.find(option => option.value === args[assetKey]);
      const states = uiImageStates(selected?.sprite);
      const state = states.find(item => item.id === args.stateId);
      const clip = state?.animations.find(item => item.id === args.animationId);
      const action = args.action ?? 'loop';
      const plays = action === 'loop' || action === 'once';
      const field = (name: string) => t(`events.actorAnimation.${name}`);
      const previewSource = selected && (emote ? emoteImagePath : avatarImagePath);
      return <div ref={uiElementFieldRef}><Form layout="vertical">
        {emote && <Form.Item label={t('events.actorPriority.actor')}>{emoteActorSelect}</Form.Item>}
        <Form.Item label={t(emote ? 'dialogue.events.emote' : 'events.dialogue.avatarImage')}>
          <Select aria-label={t(emote ? 'dialogue.events.emote' : 'events.dialogue.avatarImage')} value={args[assetKey] || undefined} showSearch optionFilterProp="label" options={options}
            optionRender={option => emote ? pickerOption(option.data.image, option.label) : renderAvatarOption(String(option.value), option.label)}
            labelRender={emote ? undefined : ({ value, label }) => renderAvatarOption(String(value), label)}
            onChange={value => {
              const sprite = options.find(option => option.value === value)?.sprite;
              const states = uiImageStates(sprite);
              const idle = uiImageIdle(states);
              update({ [assetKey]: value, stateId: idle?.state.id ?? states[0]?.id ?? '', animationId: idle?.clip.id ?? states[0]?.animations[0]?.id ?? '', speed: sprite?.playerAnimSpeed ?? 6, frame: 0 });
            }} />
        </Form.Item>
        <Form.Item label={field('action')}>
          <Select aria-label={field('action')} value={action} onChange={action => update({ action })} options={['loop', 'once', 'speed', 'stop', 'frame'].map(value => ({ value, label: field(value) }))} />
        </Form.Item>
        {(plays || action === 'frame') && <>
          <Form.Item label={field('state')}>
            <Select aria-label={field('state')} value={args.stateId || undefined} options={states.map(item => ({ value: item.id, label: item.name || item.id }))}
              onChange={stateId => update({ stateId, animationId: states.find(item => item.id === stateId)?.animations[0]?.id ?? '', frame: 0 })} />
          </Form.Item>
          <Form.Item label={field('animation')}>
            <Select aria-label={field('animation')} value={args.animationId || undefined} options={state?.animations.map(item => ({ value: item.id, label: item.name || item.id }))}
              onChange={animationId => update({ animationId, frame: 0 })} />
          </Form.Item>
        </>}
        {(plays || action === 'speed') && number(t('settings.animationSpeed'), 'speed', 0, 60, 6)}
        {plays && <Form.Item label={field('reverse')}><Switch aria-label={field('reverse')} checked={args.reverse === true} onChange={reverse => update({ reverse })} /></Form.Item>}
        {action === 'frame' && number(field('frame'), 'frame', 0, Math.max(0, Math.min(255, spriteClipFrameCount(clip) - 1)), 0)}
      </Form>
        {uiElementPreviewAnchor && selected && previewSource && clip && (plays || action === 'frame') && <UiElementPreview
          eventId={event.id} anchor={uiElementPreviewAnchor} text="" x={120 - (selected.size ?? 16) / 2} y={80 - (selected.size ?? 16) / 2}
          font="fixed8x16" fontSources={fontSources} backgroundColor={previewBackground}
          spriteClip={{ sprite: selected.sprite, source: joinLocalAssetPath(previewSource, selected.file), clip,
            speed: previewNumericLiteral(args.speed, 6, 0, 60), mode: action === 'frame' ? 'frame' : action === 'once' ? 'once' : 'loop',
            frame: args.frame, reverse: plays && args.reverse === true }} />}
      </div>;
    }
    case EEvents.UI_IMAGE_ANIMATION: {
      const targets = uniqueUiSources.filter(source => source.spriteId !== undefined);
      const sprite = findUiSprite(selectedUiSource?.spriteId);
      const states = uiImageStates(sprite);
      const state = states.find(item => item.id === args.stateId);
      const clip = state?.animations.find(item => item.id === args.animationId);
      const action = args.action ?? 'loop';
      const plays = action === 'loop' || action === 'once';
      const choosesClip = plays || action === 'frame';
      const source = sprite && uiSpriteSource(sprite);
      const spriteClip = !uiElementPreviewAnchor ? undefined : action === 'idle' ? idlePreview(sprite)
        : sprite && source && clip && choosesClip ? { sprite, source, clip,
          mode: action as UiImageClipPreviewProps['mode'], speed: previewNumericLiteral(args.speed, 6, 0, 60),
          frame: args.frame, reverse: plays && args.reverse === true } : undefined;
      const field = (name: string) => t(`events.actorAnimation.${name}`);
      return <>
        <div ref={uiElementFieldRef}><Form layout="vertical">
          <Form.Item label={t('events.ui.target')}>
            <Select aria-label={t('events.ui.target')} showSearch optionFilterProp="label" placeholder={t('events.ui.selectTarget')}
              status={args.uiId && !sprite ? 'error' : undefined} value={args.uiId || undefined} options={targets}
              optionRender={option => pickerOption(option.data.image, option.label)} onChange={uiId => {
                const resource = findUiSprite(targets.find(item => item.value === uiId)?.spriteId);
                const states = uiImageStates(resource);
                const idle = uiImageIdle(states);
                const firstState = idle?.state ?? states[0];
                update({ uiId, stateId: firstState?.id ?? '', animationId: idle?.clip.id ?? firstState?.animations[0]?.id ?? '',
                  speed: resource?.playerAnimSpeed ?? 6, frame: 0 });
              }} />
          </Form.Item>
          <Form.Item label={field('action')}>
            <Select aria-label={field('action')} value={action} onChange={action => update({ action })}
              labelRender={option => option.value === 'idle' ? t('events.ui.imageIdle') : option.label}
              options={['loop', 'once', 'speed', 'stop', 'frame'].map(value => ({ value, label: field(value) }))} />
          </Form.Item>
          {choosesClip && <>
            <Form.Item label={field('state')}>
              <Select aria-label={field('state')} showSearch optionFilterProp="label" placeholder={field('selectState')}
                value={args.stateId || undefined} status={!state && sprite ? 'error' : undefined} disabled={!sprite}
                options={states.map(item => ({ value: item.id, label: item.name || item.id }))}
                onChange={stateId => update({ stateId, animationId: states.find(item => item.id === stateId)?.animations[0]?.id ?? '', frame: 0 })} />
            </Form.Item>
            <Form.Item label={field('animation')}>
              <Select aria-label={field('animation')} showSearch optionFilterProp="label" placeholder={field('selectAnimation')}
                value={args.animationId || undefined} status={state && !clip ? 'error' : undefined} disabled={!state}
                options={state?.animations.map(item => ({ value: item.id, label: item.name || item.id }))}
                onChange={animationId => update({ animationId, frame: 0 })} />
            </Form.Item>
          </>}
          {(plays || action === 'speed') && <Form.Item label={t('settings.animationSpeed')}>
            <NumericEventInput label={t('settings.animationSpeed')} value={args.speed ?? 6} min={0} max={60} onChange={speed => update({ speed })}
              renderNumber={(speed, onChange) => <Select aria-label={t('settings.animationSpeed')} value={speed} onChange={onChange} style={{ flex: 1, minWidth: 0 }}
                options={ANIMATION_SPEED_OPTIONS.map(option => ({ value: option.value, label: `${t(option.labelKey)} · ${option.fps}` }))} />} />
          </Form.Item>}
          {plays && <Form.Item label={field('reverse')}><Switch aria-label={field('reverse')} checked={args.reverse === true} onChange={reverse => update({ reverse })} /></Form.Item>}
          {action === 'frame' && <Form.Item label={field('frame')}>
            <InputNumber aria-label={field('frame')} min={0} max={Math.max(0, Math.min(255, spriteClipFrameCount(clip) - 1))}
              precision={0} value={args.frame ?? 0} disabled={!clip} onChange={frame => update({ frame: frame ?? 0 })} style={{ width: '100%' }} />
          </Form.Item>}
        </Form></div>
        {uiElementPreviewAnchor && selectedUiSource && (spriteClip || action === 'idle' && selectedUiSource.image) && <UiElementPreview
          eventId={event.id} text="" image={selectedUiSource.image} spriteClip={spriteClip} anchor={uiElementPreviewAnchor}
          x={selectedUiSource.x} y={selectedUiSource.y} font="fixed8x16" fontSources={fontSources} backgroundColor={previewBackground} />}
      </>;
    }
    case EEvents.UI_SET_TEXT:
    case EEvents.UI_SET_VALUE: {
      const isValue = event.command === EEvents.UI_SET_VALUE;
      return <>
        <div ref={uiElementFieldRef}>
          <Form layout="vertical">
            {isValue ? <>
              <Form.Item label={t("dialogue.events.label")}>
                <Input value={args.label ?? ''} placeholder={t("dialogue.events.score")} onChange={event => update({ label: event.target.value })} />
              </Form.Item>
              {number(t("music.envelope.value"), 'value', -99999999, 99999999, 0)}
              {uiAliasField()}
            </> : <Form.Item label={t("scripts.type.string")}>
              <VariableTextArea rows={3} value={args.text ?? ''} variables={variables.variables}
                onDraftChange={value => publishLivePreviewDraft(event.id, 'uiText', value === undefined ? undefined : resolveVariablePreview(value))}
                onChange={value => update({ text: sanitizeWithNotice(value) })} />
            </Form.Item>}
            <Form.Item label={t("music.inspector.position")}>
                <CoordinateInputs args={args} onChange={update} min={isValue ? [-240, -160] : [0, 0]} max={isValue ? [240, 160] : [uiTextMaxX, uiTextMaxY]} />
            </Form.Item>
            <Form.Item label={t("dialogue.events.font")}>
              <Select
                aria-label={t("dialogue.events.font")}
                size="large"
                showSearch
                optionFilterProp="label"
                optionRender={option => renderDialogueFontChoice(option.value as PreviewFontId, String(option.label ?? ''))}
                labelRender={({ value, label }) => renderDialogueFontChoice(value as PreviewFontId, String(label ?? ''))}
                value={args.font ?? 'fixed8x16'}
                options={[{ value: 'fixed8x8', label: t("dialogue.events.fixed8x8") }, { value: 'fixed8x16', label: t("dialogue.events.fixed8x16") }, { value: 'variable8x8', label: t("dialogue.events.variable8x8") }, { value: 'variable8x16', label: t("dialogue.events.variable8x16") }, { value: 'variable16x16', label: t("dialogue.events.variable16x16") }]}
                onChange={font => update({ font })}
              />
            </Form.Item>
          </Form>
        </div>
        {uiElementPreviewAnchor && <UiElementPreview eventId={event.id} text={isValue ? uiValueText(args) : resolveVariablePreview(String(args.text ?? ''))} anchor={uiElementPreviewAnchor} x={coordinatePixels(args, 'x')} y={coordinatePixels(args, 'y')} font={(PREVIEW_FONTS[args.font as PreviewFontId] ? args.font : 'fixed8x16') as PreviewFontId} fontSources={fontSources} backgroundColor={previewBackground} />}
      </>;
    }
    case EEvents.DIALOGUE_SET_UI_IMAGES: {
      const defaultImageKey = '__DEFAULT__';
      const selectedImage = (kind: 'cursor' | 'frame') => {
        const field = kind === 'cursor' ? 'cursorImage' : 'frameImage';
        const source = kind === 'cursor' ? args.cursorSource : args.frameSource;
        const configuredReference = kind === 'cursor' ? settings?.uiCursorImage : settings?.uiFrameImage;
        const configured = dialogueUiAssets.find(asset => asset.id === configuredReference || asset.name === configuredReference)?.name;
        const value = args[field];
        if (value === defaultImageKey || source === 'original') return defaultImageKey;
        if (typeof value === 'string' && value && value !== '__CONFIGURED__') return value;
        if (source === 'custom' && typeof value === 'string' && value) return value;
        return configured ?? defaultImageKey;
      };
      const imageSource = (kind: 'cursor' | 'frame', value: string) => {
        if (value === defaultImageKey) return kind === 'cursor' ? cursorImage : frameImage;
        return dialogueUiAssets.find(asset => asset.name === value)?.path
          ?? (dialogueUiLocalPath ? joinLocalAssetPath(dialogueUiLocalPath, value) : '');
      };
      const renderImagePicker = (kind: 'cursor' | 'frame', label: string) => {
        const value = selectedImage(kind);
        const preview = imageSource(kind, value);
        const updateField = kind === 'cursor' ? 'cursorImage' : 'frameImage';
        const items = [
          { key: defaultImageKey, label: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><img src={kind === 'cursor' ? cursorImage : frameImage} alt="" style={{ width: 48, height: 48, objectFit: 'contain', imageRendering: 'pixelated', opacity: 0.45 }} />{t('settings.interface.useDefaultImage')}</span> },
          ...dialogueUiAssets.map(asset => ({ key: asset.name, label: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><img src={asset.path} alt="" style={{ width: 48, height: 48, objectFit: 'contain', imageRendering: 'pixelated' }} />{asset.name}</span> })),
        ];
        return <Form.Item label={label}><Dropdown trigger={['click']} menu={{ items, onClick: ({ key }) => update({ [updateField]: String(key) }) }}>
          <Button aria-label={label} style={{ width: 64, height: 64, minWidth: 64, padding: 0, background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <img src={preview} alt={value === defaultImageKey ? t('settings.interface.defaultAsset', { name: label }) : value} style={{ display: 'block', width: 64, height: 64, objectFit: 'contain', imageRendering: 'pixelated', opacity: value === defaultImageKey ? 0.45 : 1 }} />
          </Button>
        </Dropdown></Form.Item>;
      };
      return <Form layout="vertical">
        <Space direction="vertical" size={4} style={{ width: '100%' }}>
          <Space size={8}><Switch aria-label={t('events.dialogueSkin.changeCursor')} checked={args.changeCursor === true} onChange={changeCursor => update({ changeCursor })} /><Typography.Text>{t('events.dialogueSkin.changeCursor')}</Typography.Text></Space>
          {args.changeCursor === true && <>
            {renderImagePicker('cursor', t('events.dialogueSkin.cursorImage'))}
          </>}
          <Space size={8}><Switch aria-label={t('events.dialogueSkin.changeFrame')} checked={args.changeFrame === true} onChange={changeFrame => update({ changeFrame })} /><Typography.Text>{t('events.dialogueSkin.changeFrame')}</Typography.Text></Space>
          {args.changeFrame === true && <>
            {renderImagePicker('frame', t('events.dialogueSkin.frameImage'))}
          </>}
        </Space>
      </Form>;
    }
    case EEvents.UI_ANIMATE:
      return <>
        <div ref={uiAnimationFieldRef}>
          <Form layout="vertical">
            <Form.Item label="UI"><Select showSearch optionFilterProp="label" value={args.uiId || undefined} options={uniqueUiSources} placeholder={t("events.ui.selectTarget")} onChange={uiId => update({ uiId })} /></Form.Item>
            <Form.Item label={t("events.actorAnimation.animation")}><Select value={args.animation ?? 'move'} options={[{ value: 'move', label: t("backgrounds.interface.move") }, { value: 'blink', label: t("dialogue.events.blink") }, { value: 'wave', label: t("events.ui.animation.wave") }, { value: 'fade', label: t("events.ui.animation.fade") }]} onChange={animation => update({ animation })} /></Form.Item>
            <div style={{ borderTop: '1px solid var(--color-border-secondary, #ddd)', margin: '8px 0' }} />
            {['blink', 'wave', 'fade'].includes(args.animation) ? <>{uiSpeedControl}<Form.Item label={t("events.ui.animation.duration")}><NumericEventInput renderNumber={(value, onChange) => <InputNumber aria-label={t("events.ui.animation.duration")} min={0} max={600} precision={0} value={value} onChange={next => onChange(Number(next ?? 0))} style={{ width: '100%' }} />} min={0} max={600} value={args.durationFrames ?? 0} onChange={durationFrames => update({ durationFrames: durationFrames ?? 0 })} style={{ width: '100%' }} /></Form.Item></> : <><Form.Item label={t("dialogue.events.targetPosition")}><CoordinateInputs args={args} onChange={update} min={[0, 0]} max={[240, 160]} /></Form.Item>{uiSpeedControl}</>}
          </Form>
        </div>
        {uiAnimationPreviewAnchor && selectedUiSource && <UiElementPreview eventId={event.id}
          text={selectedUiSource.text} image={selectedUiSource.image} spriteClip={idlePreview(findUiSprite(selectedUiSource.spriteId))} anchor={uiAnimationPreviewAnchor} x={selectedUiSource.x} y={selectedUiSource.y}
          font={(PREVIEW_FONTS[selectedUiSource.font as PreviewFontId] ? selectedUiSource.font : 'fixed8x16') as PreviewFontId} fontSources={fontSources} backgroundColor={previewBackground}
          effect={{ id: event.id, animation: ['blink', 'wave', 'fade'].includes(args.animation) ? args.animation : 'move', targetX: args.x == null ? selectedUiSource.x : coordinatePixels(args, 'x'), targetY: args.y == null ? selectedUiSource.y : coordinatePixels(args, 'y'), speed: uiSpeed, durationFrames: args.durationFrames }}
        />}
      </>;
    case EEvents.UI_DESTROY:
    case EEvents.UI_HIDE:
    case EEvents.UI_SHOW:
      return <Form layout="vertical">
        <Typography.Paragraph type="secondary">{t(`events.ui.${event.command === EEvents.UI_DESTROY ? 'destroyHint' : event.command === EEvents.UI_HIDE ? 'hideHint' : 'showHint'}`)}</Typography.Paragraph>
        <Form.Item label={t('events.ui.target')}><Select aria-label={t('events.ui.target')} showSearch optionFilterProp="label" value={args.uiId || undefined} options={uniqueUiSources} placeholder={t('events.ui.selectTarget')} onChange={uiId => update({ uiId })} /></Form.Item>
      </Form>;
    case EEvents.UI_ANIMATION_STOP:
      return <Form layout="vertical"><Form.Item label="UI"><Select showSearch optionFilterProp="label" value={args.uiId || undefined} options={uniqueUiSources} placeholder={t("events.ui.selectTarget")} onChange={uiId => update({ uiId })} /></Form.Item></Form>;
    case EEvents.DISPLAY_DIALOGUE:
    case EEvents.DIALOGUE_SHOW:
      return <div ref={dialogueBodyRef}><Form layout="vertical">{dialogueTextField}{dialogueSpriteUsage(dialogueSpriteCount(args, variables.variables))}<Form.Item label={t("dialogue.events.font")}>{dialogueFontSelect}</Form.Item><Flex align="center" gap={20} wrap="wrap" style={{ marginBlockEnd: 16 }}><Space size={8}><Typography.Text>{t("dialogue.events.showFrame")}</Typography.Text><Switch aria-label={t("dialogue.events.showFrame")} checked={args.showFrame !== false} onChange={showFrame => update({ showFrame })} /></Space><Tooltip title={t('dialogue.events.rtlTooltip')}><Space size={8}><Typography.Text>RTL</Typography.Text><Switch aria-label={t("dialogue.events.rtl")} checked={args.rtl === true} onChange={rtl => update({ rtl })} /></Space></Tooltip></Flex>
        <Flex align="center" gap={20} wrap="wrap" style={{ marginBlockEnd: 16 }}>
          <Space size={8}>
            <Typography.Text>{t("dialogue.events.waitAction")}</Typography.Text>
            <Switch
              aria-label={t("dialogue.events.waitAction")}
              checked={dialogueWaitAction}
              onChange={waitAction => update(waitAction ? { waitAction } : { waitAction, confirmEveryThreeLines: false })}
            />
          </Space>
          {dialogueWaitAction && <Space size={8}>
            <Typography.Text>{t("events.dialogue.confirmEveryThreeLines")}</Typography.Text>
            <Switch
              aria-label={t("events.dialogue.confirmEveryThreeLines")}
              checked={args.confirmEveryThreeLines === true}
              onChange={confirmEveryThreeLines => update({ confirmEveryThreeLines })}
            />
          </Space>}
        </Flex>
        <Form.Item label={t("events.dialogue.alignment")}><Segmented block value={args.horizontalAlign ?? 'center'} options={[{ value: 'left', label: t("events.dialogue.left") }, { value: 'center', label: t("dialogue.events.centered") }, { value: 'right', label: t("events.dialogue.right") }]} onChange={horizontalAlign => update({ horizontalAlign })} /></Form.Item>{(!isMenuEvent || menuLayout.position === 'dialogue') && <Form.Item label={t("dialogue.events.verticalPosition")}><Segmented block value={args.verticalAlign ?? 'bottom'} options={[{ value: 'top', label: t("dialogue.events.top") }, { value: 'center', label: t("music.effects.center") }, { value: 'bottom', label: t("dialogue.events.bottom") }]} onChange={verticalAlign => update({ verticalAlign })} /></Form.Item>}<Form.Item label={t("values.property.animationSpeed")} style={{ marginBottom: 4 }}><Switch checked={args.animate !== false} onChange={animate => update({ animate })} /></Form.Item><Form.Item style={{ marginBottom: 0 }}><Segmented block value={args.animationSpeed ?? 'medium'} options={[{ value: 'slow', label: t("dialogue.events.slow") }, { value: 'medium', label: t("dialogue.events.medium") }, { value: 'fast', label: t("dialogue.events.fast") }]} onChange={animationSpeed => update({ animationSpeed })} /></Form.Item></Form>{dialogueAvatarControls}{dialoguePreview && <DialoguePreview {...dialoguePreview} pauseIndicator={pauseIndicatorPreview} avatarClip={args.portraitEnabled === true ? animatedAssetIdle('avatars', avatarOptions.find(option => option.value === args.avatarImage)?.file) : undefined} backgroundColor={previewBackground} frameSource={dialogueFrameSource} fontSources={fontSources} />}</div>;
    case EEvents.VARIABLES_SAVE:
    case EEvents.VARIABLES_LOAD:
      return <Form layout="vertical">
        <Form.Item label={t('events.save.slot')}><Select aria-label={t('events.save.slot')} value={args.slot ?? 7} options={Array.from({ length: 8 }, (_, slot) => ({ value: slot, label: t('events.save.slotNumber', { slot: slot + 1 }) }))} onChange={slot => update({ slot })} /></Form.Item>
        <Form.Item label={t('events.save.allVariables')}><Switch aria-label={t('events.save.allVariables')} checked={args.allVariables === true} onChange={allVariables => update({ allVariables })} /></Form.Item>
        {args.allVariables !== true && <Form.Item label={t('events.save.variables')}><Select aria-label={t('events.save.variables')} mode="multiple" showSearch optionFilterProp="label" value={args.variableIds ?? []} options={globalVariables.variables.filter(isActiveProjectEntry).map(variable => ({ value: variable.id, label: variable.name || variable.symbol }))} onChange={variableIds => update({ variableIds })} /></Form.Item>}
        <Typography.Paragraph type="secondary">{t('events.save.variablesHelp')}</Typography.Paragraph>
      </Form>;
    case EEvents.SAVE_WRITE:
    case EEvents.SAVE_LOAD:
    case EEvents.SAVE_REMOVE:
      return <Form layout="vertical"><Form.Item label={t('events.save.slot')}><Select aria-label={t('events.save.slot')} value={Math.max(0, Math.min(7, Number(args.slot ?? 0)))} options={Array.from({ length: 8 }, (_, slot) => ({ value: slot, label: t('events.save.slotNumber', { slot: slot + 1 }) }))} onChange={slot => update({ slot })} /></Form.Item></Form>;
    case EEvents.SAVE_ON_LOAD:
      return <Typography.Text type="secondary">{t('events.save.onLoadHelp')}</Typography.Text>;
    case EEvents.DIALOGUE_CHOICE:
    case EEvents.MENU_OPEN:
      return <><div ref={choiceFieldRef}><Form layout="vertical">
      {dialogueSpriteUsage(menuSpriteCount(args, variables.variables, isMenuEvent))}
      {isMenuEvent && <><Form.Item label={t('events.menu.position')}><Select aria-label={t('events.menu.position')} value={menuLayout.position} options={['dialogue', 'full-screen', 'left', 'right'].map(value => ({ value, label: t(`events.menu.position.${value}`) }))} onChange={position => { const columns = position === 'left' || position === 'right' ? Math.min(2, Number(args.columns) || 1) : Math.max(1, Number(args.columns) || 1); const max = position === 'left' || position === 'right' ? Math.floor((columns * 60 - 16) / 8) * 2 : MENU_MAX_PROMPT_CHARACTERS; update({ position, columns, prompt: Array.from(String(args.prompt ?? '')).slice(0, max).join(''), ...(position === 'full-screen' ? { showFrame: false } : {}) }); }} /></Form.Item><Form.Item label={t('events.menu.columns')}><Segmented aria-label={t('events.menu.columns')} block value={menuLayout.columns} options={menuLayout.position === 'left' || menuLayout.position === 'right' ? [1, 2] : [1, 2, 3, 4]} onChange={columns => update({ columns })} /></Form.Item>{menuLayout.columns > 1 && <Form.Item label={t('events.menu.order')}><Select aria-label={t('events.menu.order')} value={args.optionOrder ?? 'rows'} options={['rows', 'columns'].map(value => ({ value, label: t(`events.menu.order.${value}`) }))} onChange={optionOrder => update({ optionOrder })} /></Form.Item>}</>}
        <Form.Item label={t('events.menu.showTitle')}><Switch aria-label={t('events.menu.showTitle')} checked={args.showTitle !== false} onChange={showTitle => update({ showTitle })} /></Form.Item>
        <Typography.Paragraph type="secondary">{t('events.menu.capacity', { rows: menuLayout.rows, capacity: menuLayout.capacity, pages: menuLayout.pages, max: MENU_MAX_OPTIONS, characters: menuLayout.optionCharacters })}</Typography.Paragraph>
        <Form.Item label={t('events.menu.prompt', { max: maxMenuTitleCharacters })}><WarningField warning={!!menuWarning('prompt')} message={menuWarning('prompt')}><DebouncedTextField multiline dir={args.rtl === true ? 'rtl' : 'auto'} aria-label={t('events.menu.prompt', { max: maxMenuTitleCharacters })} disabled={args.showTitle === false} rows={2} maxLength={maxMenuTitleCharacters} showCount={{ formatter: ({ value }: { value: string }) => `${Array.from(value).length}/${maxMenuTitleCharacters}` }} value={args.prompt ?? ''} onDraftChange={value => publishLivePreviewDraft(event.id, 'prompt', value)} onCommit={value => { const prompt = Array.from(truncateUtf8(sanitizeWithNotice(value))).slice(0, maxMenuTitleCharacters).join(''); update({ prompt }); return prompt; }} /></WarningField></Form.Item>{event.command === EEvents.MENU_OPEN ? <Form.Item label={t('events.menu.options')}><WarningField warning={!!menuWarning('options')} message={menuWarning('options')}><div dir={args.rtl === true ? 'rtl' : 'auto'}><Select<string[]> style={{ width: '100%' }} aria-label={t('events.menu.options')} mode="tags" maxCount={MENU_MAX_OPTIONS} value={Array.isArray(args.options) && args.options.length > 0 ? args.options : choiceOptions} tokenSeparators={[',']} onChange={(options: string[]) => update({ options: options.map(option => truncateUtf8(sanitizeWithNotice(option))), optionA: options[0] ?? '', optionB: options[1] ?? '' })} placeholder={t("dialogue.events.menuOptions")} /></div></WarningField></Form.Item> : <><Form.Item label={t('events.menu.optionA')}><WarningField warning={!!menuWarning('optionA')} message={menuWarning('optionA')}><DebouncedTextField dir={args.rtl === true ? 'rtl' : 'auto'} aria-label={t('events.menu.optionA')} showCount maxLength={DIALOGUE_MAX_BYTES} value={args.optionA ?? ''} onDraftChange={value => publishLivePreviewDraft(event.id, 'optionA', value)} onCommit={value => { const optionA = truncateUtf8(sanitizeWithNotice(value)); update({ optionA }); return optionA; }} /></WarningField></Form.Item><Form.Item label={t('events.menu.optionB')}><WarningField warning={!!menuWarning('optionB')} message={menuWarning('optionB')}><DebouncedTextField dir={args.rtl === true ? 'rtl' : 'auto'} aria-label={t('events.menu.optionB')} showCount maxLength={DIALOGUE_MAX_BYTES} value={args.optionB ?? ''} onDraftChange={value => publishLivePreviewDraft(event.id, 'optionB', value)} onCommit={value => { const optionB = truncateUtf8(sanitizeWithNotice(value)); update({ optionB }); return optionB; }} /></WarningField></Form.Item></>}<Form.Item label={t('events.menu.initialSelection')}><Select showSearch optionFilterProp="label" aria-label={t('events.menu.initialSelection')} value={Math.min(Number(args.initialSelection ?? 0), Math.max(0, menuLayout.options.length - 1))} options={menuLayout.options.map((label, value) => ({ label: `${value}: ${label}`, value }))} onChange={initialSelection => update({ initialSelection })} /></Form.Item><Form.Item label={t("dialogue.events.resultVariable")}>{variableSelect}</Form.Item><Form.Item label={t("dialogue.events.font")}>{dialogueFontSelect}</Form.Item>{isMenuEvent ? <Flex align="end" gap={16} wrap="wrap"><>{menuLayout.position !== 'full-screen' && <Form.Item label={t("dialogue.events.showFrame")} style={{ marginBottom: 0 }}><Switch aria-label={t("dialogue.events.showFrame")} checked={args.showFrame !== false} onChange={showFrame => update({ showFrame })} /></Form.Item>}<Form.Item label="RTL" style={{ marginBottom: 0 }}><Tooltip title={t('dialogue.events.rtlTooltip')}><Switch aria-label={t("dialogue.events.rtl")} checked={args.rtl === true} onChange={rtl => update({ rtl })} /></Tooltip></Form.Item></></Flex> : <Form.Item label={t("dialogue.events.showFrame")}><Switch checked={args.showFrame !== false} onChange={showFrame => update({ showFrame })} /></Form.Item>}<Form.Item label={t("events.dialogue.alignment")}><Segmented block value={args.horizontalAlign ?? 'left'} options={[{ value: 'left', label: t("events.dialogue.left") }, { value: 'center', label: t("dialogue.events.centered") }, { value: 'right', label: t("events.dialogue.right") }]} onChange={horizontalAlign => update({ horizontalAlign })} /></Form.Item>{(!isMenuEvent || menuLayout.position === 'dialogue') && <Form.Item label={t("dialogue.events.verticalPosition")}><Segmented block value={args.verticalAlign ?? 'bottom'} options={[{ value: 'top', label: t("dialogue.events.top") }, { value: 'center', label: t("music.effects.center") }, { value: 'bottom', label: t("dialogue.events.bottom") }]} onChange={verticalAlign => update({ verticalAlign })} /></Form.Item>}<Form.Item label={t('events.menu.animateChoices')}><Switch checked={args.animate !== false} onChange={animate => update({ animate })} /></Form.Item><Form.Item label={t("values.property.animationSpeed")}><Segmented block value={args.animationSpeed ?? 'medium'} options={[{ value: 'slow', label: t("dialogue.events.slow") }, { value: 'medium', label: t("dialogue.events.medium") }, { value: 'fast', label: t("dialogue.events.fast") }]} onChange={animationSpeed => update({ animationSpeed })} /></Form.Item><Form.Item label={t("dialogue.events.allowCancelWithBOffChoiceRequired")}><Switch checked={args.allowCancel !== false} onChange={allowCancel => update({ allowCancel })} /></Form.Item></Form></div>{dialoguePreview && <ChoiceMenuPreview eventId={event.id} backgroundColor={previewBackground} args={args} anchor={dialoguePreview.anchor} frameSource={dialogueFrameSource} fontSources={fontSources} cursorSource={dialogueCursorSource} selectedIndex={Math.min(Number(args.initialSelection ?? 0), Math.max(0, menuLayout.options.length - 1))} supportsColumns={isMenuEvent} />}</>;
    case EEvents.FOR:
      return <Form layout="vertical">
        <Form.Item label={t("values.variable")}><Select showSearch allowClear style={{ width: '100%' }} value={args.variableId || undefined} options={variableOptions(variables.variables.filter(variable => variable.type === 'number'), t)} placeholder={t("dialogue.events.selectNumericVariable")} onChange={variableId => update({ variableId })} /></Form.Item>
        {number(t("controls.action.start"), 'start')}
        {number(t("dialogue.events.end"), 'end')}
        {number(t("dialogue.events.stepNegativeDecrements"), 'step', -999999)}
      </Form>;
    case EEvents.RUN_BUTTON_ACTION:
      return <Form layout="vertical"><Form.Item label={t('events.buttonAction.button')}><Select aria-label={t('events.buttonAction.button')} value={args.button ?? 'B'} options={physicalButtonOptions} onChange={button => update({ button })} /></Form.Item>
        <Form.Item label={t('events.buttonAction.mode')}><Select aria-label={t('events.buttonAction.mode')} value={args.mode ?? 'default'} options={['default', 'custom'].map(mode => ({ value: mode, label: t('events.buttonAction.' + mode) }))} onChange={mode => update({ mode })} /></Form.Item>
        <Typography.Paragraph type="secondary">{t('events.buttonAction.hint')}</Typography.Paragraph></Form>;
    case EEvents.WAIT_FOR_BUTTON:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.buttons")}><Select mode="multiple" value={args.buttons ?? (args.button ? [args.button] : ['A'])} options={buttonOptions} onChange={buttons => update({ buttons, button: buttons[0] ?? 'A' })} /></Form.Item><Form.Item><Space><Tooltip title={t("dialogue.events.setIfTheScriptShouldReplaceThe")}><Switch checked={args.overrideButton === true} onChange={overrideButton => update({ overrideButton })} /></Tooltip><Typography.Text>{t("dialogue.events.overrideDefaultButtonAction")}</Typography.Text></Space></Form.Item></Form>;
    case EEvents.PAUSE_EXECUTION:
      return <Space direction="vertical">
        <Checkbox checked={args.actors !== false} onChange={e => update({ actors: e.target.checked })}>{t('events.executionPause.actors')}</Checkbox>
        <Checkbox checked={args.triggers !== false} onChange={e => update({ triggers: e.target.checked })}>{t('events.executionPause.triggers')}</Checkbox>
        <Checkbox checked={args.world === true} onChange={e => update({ world: e.target.checked })}>{t('events.executionPause.world')}</Checkbox>
        <Typography.Text type="secondary">{t('events.executionPause.hint')}</Typography.Text>
      </Space>;
    case EEvents.RESUME_EXECUTION:
      return <Typography.Text type="secondary">{t('events.description.EVENT_RESUME_EXECUTION')}</Typography.Text>;
    case EEvents.REMOVE_BUTTON_SCRIPT:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.buttons")}><Select mode="multiple" value={args.buttons ?? (args.button ? [args.button] : ['A'])} options={buttonOptions} onChange={buttons => update({ buttons, button: buttons[0] ?? 'A' })} /></Form.Item></Form>;
    case EEvents.PAUSE_UNTIL_BUTTON_PRESSED:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.buttons")}><Select mode="multiple" value={args.buttons ?? (args.button ? [args.button] : ['A'])} options={buttonOptions} onChange={buttons => update({ buttons, button: buttons[0] ?? 'A' })} /></Form.Item></Form>;
    case EEvents.WAIT_INPUT:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.inputAction")}><Select showSearch value={args.action ?? 'confirm'} options={actionOptions} placeholder={t("dialogue.events.selectLogicalAction")} onChange={action => update({ action })} /></Form.Item>{number(t("dialogue.events.timeoutFrames0Infinite"), 'timeoutFrames', 0)}</Form>;
    case EEvents.TRIGGER_SET_ENABLED:
      return <Form layout="vertical"><Form.Item label={t('events.triggerState.target')}><Select aria-label={t('events.triggerState.target')} showSearch optionFilterProp="label" value={args.triggerId || undefined} options={[...(triggerSelf ? [{ value: '__SELF__', label: t('events.actor.self', { name: triggerSelf.name || triggerSelf.id }) }] : []), ...(eventScene?.triggers ?? []).map((trigger: ISceneTrigger) => ({ value: trigger.id, label: trigger.name || trigger.id }))]} onChange={triggerId => update({ triggerId })} /></Form.Item>
        <Form.Item label={t('events.triggerState.enabled')}><Switch aria-label={t('events.triggerState.enabled')} checked={args.enabled !== false} onChange={enabled => update({ enabled })} /></Form.Item>
        <Typography.Paragraph type="secondary">{t('events.triggerState.hint')}</Typography.Paragraph>
      </Form>;
    case EEvents.IF_ACTOR_FACING:
      return <FacingTargetPreview event={event}><Form layout="vertical"><Form.Item label={t('events.facing.source')}><Select aria-label={t('events.facing.source')} showSearch optionFilterProp="label" value={args.actorId ?? '__SELF__'} options={emoteActorOptions} onChange={actorId => update({ actorId })} /></Form.Item><Form.Item label={t('events.facing.target')}><Select aria-label={t('events.facing.target')} showSearch optionFilterProp="label" value={args.targetActorId ?? '__PLAYER__'} options={emoteActorOptions} onChange={targetActorId => update({ targetActorId })} /></Form.Item><Flex gap={8}>
        {(['X', 'Y'] as const).map(axis => <Form.Item key={axis} label={t('events.facing.look' + axis)} style={{ flex: 1 }}>
          <Switch aria-label={t('events.facing.look' + axis)} checked={args['look' + axis] !== false} onChange={enabled => update({ ['look' + axis]: enabled })} />
        </Form.Item>)}
      </Flex>
      <Form.Item label={t('events.facing.distance')}><CoordinateInputs args={args} onChange={update} fields={['distanceX', 'distanceY']} min={[0, 0]} max={[32767, 32767]} enabled={[args.lookX !== false, args.lookY !== false]} /></Form.Item>
      <Typography.Paragraph type="secondary">{t('events.facing.hint')}</Typography.Paragraph></Form></FacingTargetPreview>;
    case EEvents.IF_BUTTON_HELD:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.buttons")}><Select mode="multiple" value={args.buttons ?? (args.button ? [args.button] : ['A'])} options={buttonOptions} onChange={buttons => update({ buttons, button: buttons[0] ?? 'A' })} /></Form.Item></Form>;
    case EEvents.INPUT_ENABLE:
    case EEvents.INPUT_DISABLE:
      return <Form layout="vertical"><Form.Item label={t("dialogue.events.inputGroup")}><Select value={args.group ?? 'gameplay'} options={[{ value: 'gameplay', label: t("controls.groups.gameplay") }, { value: 'menu', label: t("controls.groups.menu") }, { value: 'interaction', label: t("controls.groups.interaction") }, { value: 'all', label: t("dialogue.events.allInput") }]} onChange={group => update({ group })} /></Form.Item></Form>;
    case EEvents.BACKGROUND_SCROLL:
      return <BackgroundTransformPreview event={event} layerId={singleLayerScene ? 2 : Number(args.layerId ?? 0)}><Form layout="vertical">
        <Form.Item label={t("dialogue.events.currentBackground")}>
          <Segmented block value={singleLayerScene ? 2 : Number(args.layerId ?? 0)} options={(singleLayerScene ? [2] : [0, 1, 2, 3]).map(layerId => ({ value: layerId, label: t("dialogue.events.layer2", { value0: String(layerId) }) }))} onChange={value => update({ layerId: Number(value) })} />
        </Form.Item>
        <div style={{ marginBottom: 12 }}><CurrentBackgroundThumbnail eventId={event.id} layerId={singleLayerScene ? 2 : Number(args.layerId ?? 0)} /></div>
        <CoordinateInputs args={args} onChange={update} min={[-32768, -32768]} max={[32767, 32767]} />
      </Form></BackgroundTransformPreview>;
    case EEvents.BACKGROUND_SET_SCALE:
    case EEvents.BACKGROUND_SET_ROTATION:
    case EEvents.BACKGROUND_SET_SHEAR: {
      const scale = event.command === EEvents.BACKGROUND_SET_SCALE;
      const rotation = event.command === EEvents.BACKGROUND_SET_ROTATION;
      return <BackgroundTransformPreview event={event} layerId={singleLayerScene ? 2 : Number(args.layerId ?? 0)}><Form layout="vertical">
        <Form.Item label={t('events.bgTransform.layer')}><Segmented block value={singleLayerScene ? 2 : Number(args.layerId ?? 0)} options={(singleLayerScene ? [2] : [0, 1, 2, 3]).map(layerId => ({ value: layerId, label: `${t('events.bgTransform.layer')} ${layerId}` }))} onChange={value => update({ layerId: Number(value) })} /></Form.Item>
        <div style={{ marginBottom: 12 }}><CurrentBackgroundThumbnail eventId={event.id} layerId={singleLayerScene ? 2 : Number(args.layerId ?? 0)} /></div>
        {rotation ? <NumericEventInput label={t('events.bgTransform.angle')} min={-360} max={360} value={args.angle ?? 0} onChange={angle => update({ angle })} /> : <Flex gap={8}>
          <NumericEventInput label={t(scale ? 'events.bgTransform.scaleX' : 'events.bgTransform.shearX')} min={scale ? 10 : -200} max={scale ? 800 : 200} value={args.x ?? (scale ? 100 : 0)} onChange={x => update({ x })} style={{ flex: 1, minWidth: 0 }} />
          <NumericEventInput label={t(scale ? 'events.bgTransform.scaleY' : 'events.bgTransform.shearY')} min={scale ? 10 : -200} max={scale ? 800 : 200} value={args.y ?? (scale ? 100 : 0)} onChange={y => update({ y })} style={{ flex: 1, minWidth: 0 }} />
        </Flex>}
      </Form></BackgroundTransformPreview>;
    }
    case EEvents.BACKGROUND_SET_PARALLAX:
      return <Form layout="vertical"><Form.Item label={t('events.bgTransform.layer')}><Segmented block value={singleLayerScene ? 2 : Number(args.layerId ?? 0)} options={(singleLayerScene ? [2] : [0, 1, 2, 3]).map(layerId => ({ value: layerId, label: 'Layer ' + layerId}))} onChange={value => update({ layerId: Number(value) })} /></Form.Item>{number(t("dialogue.events.factorX"), 'x', -200, 200, 100)}{number(t("dialogue.events.factorY"), 'y', -200, 200, 100)}</Form>;
    case EEvents.BREAK:
      return <Space><Typography.Text type="secondary">{t("dialogue.events.breakHint")}</Typography.Text></Space>;
    case EEvents.CONTINUE:
      return <Space><Typography.Text type="secondary">{t("dialogue.events.continueHint")}</Typography.Text></Space>;
    case EEvents.STOP_MUSIC:
    case EEvents.MUSIC_STOP:
    case EEvents.MUSIC_RESUME:
    case EEvents.MUSIC_PAUSE:
    case EEvents.SHOOTER_STOP:
    case EEvents.SHOOTER_CLEAR_ENEMIES:
    case EEvents.HIDE_DIALOGUE:
    case EEvents.DIALOGUE_CLOSE:
      return <Space><Typography.Text type="secondary">{t("dialogue.events.noParameters")}</Typography.Text></Space>;
    default:
      return null;
  }
}
