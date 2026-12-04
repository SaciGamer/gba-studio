import React, { useContext, useRef, useState } from 'react';
import { ConfigProvider, Slider } from 'antd';
import type { SliderSingleProps } from 'antd/es/slider';

type Props = Omit<SliderSingleProps, 'value' | 'defaultValue' | 'range' | 'step'> & { value: number; step?: number };

/** Keep Ant Design rendering and keyboard behavior; use pointer capture for
 * dragging instead of rc-slider's blocking mouse/touch listener pair.
 */
export default function PointerSlider({ value, min = 0, max = 100, step = 1, disabled, vertical, reverse, onChange, onChangeComplete, tooltip, ...props }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const { direction } = useContext(ConfigProvider.ConfigContext);
  const drag = useRef<{ pointerId: number; offset: number; value: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const ratio = (event: React.PointerEvent<HTMLDivElement>) => {
    const slider = root.current?.querySelector<HTMLElement>('.ant-slider');
    if (!slider) return null;
    const bounds = slider.getBoundingClientRect();
    if (!(vertical ? bounds.height : bounds.width)) return null;
    let position = vertical ? (bounds.bottom - event.clientY) / bounds.height : (event.clientX - bounds.left) / bounds.width;
    if (!vertical && direction === 'rtl') position = 1 - position;
    return reverse ? 1 - position : position;
  };
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId || disabled) return;
    const position = ratio(event);
    if (position === null) return;
    const raw = min + Math.max(0, Math.min(1, position + active.offset)) * (max - min);
    const next = Math.max(min, Math.min(max, Number((min + Math.round((raw - min) / step) * step).toFixed(12))));
    if (next !== active.value) { active.value = next; onChange?.(next); }
  };
  const finish = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    const last = drag.current.value;
    drag.current = null; setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    onChangeComplete?.(last);
  };
  return <div ref={root} style={{ width: '100%', touchAction: disabled ? 'auto' : 'none' }}
    onPointerDownCapture={event => {
      if (disabled || event.button !== 0 || !event.isPrimary || drag.current || max <= min || step <= 0) return;
      const position = ratio(event);
      if (position === null) return;
      event.preventDefault();
      const handle = root.current?.querySelector<HTMLElement>('[role="slider"]');
      const onHandle = event.target instanceof Element && Boolean(event.target.closest('[role="slider"]'));
      drag.current = { pointerId: event.pointerId, offset: onHandle ? (value - min) / (max - min) - position : 0, value };
      event.currentTarget.setPointerCapture(event.pointerId);
      handle?.focus({ preventScroll: true }); setDragging(true); move(event);
    }}
    onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
    // Block only rc-slider's local drag entry points, never global listeners.
    onMouseDownCapture={event => event.stopPropagation()}
    onTouchStartCapture={event => event.stopPropagation()}
  >
    <Slider {...props} value={value} min={min} max={max} step={step} disabled={disabled} vertical={vertical} reverse={reverse}
      onChange={onChange} onChangeComplete={onChangeComplete}
      tooltip={tooltip?.open === false ? tooltip : { ...tooltip, open: dragging ? true : tooltip?.open }} />
  </div>;
}
