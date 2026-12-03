import { useEffect, useRef } from 'react';
import type { ISpriteAnimation, ISpriteAnimationState } from '@/providers/contexts/interfaces/ISettingElement';
import type { ISpriteSettings } from '@/providers/contexts/interfaces/ISpriteElement';
import useAppContexts from '@/providers/contexts/AppContexts';
import { loadPaletteTransparentImage } from '@/utils/paletteTransparency';
import { loadPaletteLibrary, normalizePalette } from '../resourceEditors/paletteLibrary';

export function spriteClipFrameCount(clip?: ISpriteAnimation) {
  return (clip?.frames?.length ?? 0) + (clip?.canvasFrames?.length ?? 0);
}

export function spriteClipFrameDelay(speed: number) {
  return speed <= 0 ? 0 : speed <= 8 ? 2 ** (8 - speed) : Math.max(1, Math.floor(60 / speed));
}

export function uiImageStates(sprite?: ISpriteSettings): ISpriteAnimationState[] {
  const states = sprite?.playerAnimationStates?.length ? sprite.playerAnimationStates
    : [{ id: 'default', name: 'Default', type: 'fixed-direction', animations: sprite?.playerAnimations ?? [] }];
  return states.map(state => ({ ...state, animations: (state.animations ?? []).filter(clip => spriteClipFrameCount(clip) > 0) }))
    .filter(state => state.animations.length > 0);
}

export function uiImageIdle(states: readonly ISpriteAnimationState[]) {
  let best: { state: ISpriteAnimationState; clip: ISpriteAnimation } | undefined;
  let bestRank = -1;
  for (const state of states) for (const clip of state.animations) {
    const key = clip.key ?? clip.id;
    if (clip.type !== 'idle' && !['idle', 'idle-right', 'idle-left', 'idle-up', 'idle-down'].includes(key)) continue;
    const rank = (state === states[0] ? 3 : 0) + (key === 'idle' ? 2 : key === 'idle-right' ? 1 : 0);
    if (rank > bestRank) { best = { state, clip }; bestRank = rank; }
  }
  return best;
}

export function directionalImageClip(state: ISpriteAnimationState, clip: ISpriteAnimation, direction: string) {
  if (!(clip.key ?? clip.id).startsWith('idle-')) return { clip, mirror: false };
  const [vertical, horizontal] = direction.split('-');
  const left = direction === 'left' || horizontal === 'left';
  const opposite = left ? horizontal ? `${vertical}-right` : 'right' : undefined;
  let best = { clip, mirror: false };
  let bestRank = 0;
  for (const candidate of state.animations) {
    const key = candidate.key ?? candidate.id;
    if (!key.startsWith('idle-')) continue;
    const suffix = key.slice(5);
    const canMirror = left && state.flipRightToCreateLeftFacingFrames !== false;
    const rank = suffix === direction ? 5 : canMirror && suffix === opposite ? 4
      : horizontal && suffix === vertical ? 3 : left && suffix === 'left' ? 2 : suffix === 'right' ? 1 : 0;
    if (rank > bestRank) {
      bestRank = rank;
      best = { clip: candidate, mirror: canMirror && (rank === 4 || rank === 1) };
    }
  }
  return best;
}

export type UiImageClipPreviewProps = {
  sprite: ISpriteSettings;
  source: string;
  clip: ISpriteAnimation;
  speed: number;
  mode?: 'loop' | 'once' | 'frame';
  frame?: number;
  reverse?: boolean;
  mirror?: boolean;
  maxSize?: number;
};

export default function UiImageClipPreview({ sprite, source, clip, speed, mode = 'loop', frame = 0, reverse = false, mirror = false, maxSize }: UiImageClipPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { palettes, settings } = useAppContexts();
  const projectPalettes = palettes?.palettes;
  const paletteIds = settings?.colorPaletteIds;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const frames = clip.frames ?? [];
    const canvasFrames = clip.canvasFrames ?? [];
    const count = frames.length + canvasFrames.length;
    if (!count) return;
    const firstIndex = mode === 'frame' ? Math.max(0, Math.min(frame, count - 1)) : reverse ? count - 1 : 0;
    let stopped = false;
    let request = 0;
    canvas.width = 1;
    canvas.height = 1;
    const draw = async () => {
      const defaultImage = await loadPaletteTransparentImage(source);
      if (!defaultImage || stopped) return;
      const composed = canvasFrames[firstIndex - frames.length];
      const paletteFrames = mode === 'frame' ? composed ? [composed] : [] : canvasFrames;
      const slots = new Set(paletteFrames.flatMap(frame => frame.pieces.flatMap(piece => piece.paletteSlot === undefined ? [] : [piece.paletteSlot])));
      const available = projectPalettes?.length ? projectPalettes : loadPaletteLibrary();
      const images = new Map(await Promise.all([...slots].map(async slot => {
        const palette = normalizePalette(available.find(item => item.id === paletteIds?.[slot]) ?? {});
        const image = palette && await loadPaletteTransparentImage(source, palette.colors);
        return [slot, image || defaultImage] as const;
      })));
      if (stopped) return;
      const width = Math.max(1, Number(sprite.playerFrameWidth) || 16);
      const height = Math.max(1, Number(sprite.playerFrameHeight) || 16);
      const columns = Math.max(1, Math.floor(defaultImage.width / width));
      const paint = (index: number) => {
        const composed = canvasFrames[index - frames.length];
        canvas.width = composed?.width ?? width;
        canvas.height = composed?.height ?? height;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.imageSmoothingEnabled = false;
        if (!composed) {
          const cell = frames[index];
          context.drawImage(defaultImage, cell % columns * width, Math.floor(cell / columns) * height, width, height, 0, 0, width, height);
          return;
        }
        for (const piece of composed.pieces) {
          context.save();
          context.translate(piece.x + (piece.flipX ? piece.width : 0), piece.y + (piece.flipY ? piece.height : 0));
          context.scale(piece.flipX ? -1 : 1, piece.flipY ? -1 : 1);
          const image = piece.paletteSlot === undefined ? defaultImage : images.get(piece.paletteSlot) ?? defaultImage;
          context.drawImage(image, piece.sourceX, piece.sourceY, piece.width, piece.height, 0, 0, piece.width, piece.height);
          context.restore();
        }
      };
      let previous = firstIndex;
      paint(previous);
      if (mode === 'frame' || speed <= 0 || count === 1) return;
      const updates = spriteClipFrameDelay(speed);
      const started = performance.now();
      const tick = (now: number) => {
        const elapsed = Math.max(0, Math.floor((now - started) * 60 / (1000 * updates)));
        const next = mode === 'once' ? Math.min(elapsed, count - 1) : elapsed % count;
        const index = reverse ? count - 1 - next : next;
        if (index !== previous) { previous = index; paint(index); }
        if (mode !== 'once' || elapsed < count - 1) request = requestAnimationFrame(tick);
      };
      request = requestAnimationFrame(tick);
    };
    void draw().catch(() => undefined);
    return () => { stopped = true; cancelAnimationFrame(request); };
  }, [sprite, source, clip, speed, mode, frame, reverse, projectPalettes, paletteIds]);

  return <canvas ref={canvasRef} aria-hidden="true" style={{ display: 'block', maxWidth: maxSize, maxHeight: maxSize, objectFit: 'contain', imageRendering: 'pixelated', transform: mirror ? 'scaleX(-1)' : undefined }} />;
}
