import { TRANSITION_STEPS } from '../../../../../shared/transitionMask';

// One GBA refresh takes 280896 cycles at 2²⁴ Hz. A fade speed unit is 60 refreshes.
export const GBA_FRAME_MS = 280896 * 1000 / 2 ** 24;
export const PREVIEW_PAUSE_MS = 700;

// Match advance_mask in event_fade.cpp. The final refresh is the fully covered or revealed endpoint.
export function transitionMaskLevel(frame: number, frameCount: number) {
  return Math.floor(frame * TRANSITION_STEPS / frameCount);
}

export function standardFadeKeyframes(frameCount: number, reveal: boolean): Keyframe[] {
  const duration = frameCount * GBA_FRAME_MS + PREVIEW_PAUSE_MS;
  const keyframes: Keyframe[] = [];
  let previous = -1;
  for (let frame = 0; frame < frameCount; ++frame) {
    // Butano computes the fade in fixed_t<12> and writes the level as fixed_t<4> to BLDY.
    const progress = Math.floor((frame + 1) * 4096 / frameCount);
    const level = Math.floor((reveal ? 4096 - progress : progress) / 256);
    if (level === previous) continue;
    keyframes.push({ offset: frame * GBA_FRAME_MS / duration, opacity: level / 16, easing: 'step-end' });
    previous = level;
  }
  keyframes.push({ offset: 1, opacity: (reveal ? 0 : 1) });
  return keyframes;
}
