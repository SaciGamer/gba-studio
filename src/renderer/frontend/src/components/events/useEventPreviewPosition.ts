import { useLayoutEffect, useState } from 'react';
import { eventPreviewLeft, floatingPreviewTop } from '@/utils/floatingPreviewPosition';

type PreviewPosition = { left: number; top: number };

/** Keep previews hidden until the Center View has a real, stable placement box. */
export default function useEventPreviewPosition(anchor: DOMRect | null, width: number, height: number, anchorElement?: HTMLElement | null): PreviewPosition | null {
  const [position, setPosition] = useState<PreviewPosition | null>(null);

  useLayoutEffect(() => {
    if (!anchor) {
      setPosition(null);
      return;
    }
    const centerView = document.querySelector<HTMLElement>('[data-event-preview-center-view]');
    if (!centerView) {
      setPosition(null);
      return;
    }

    let frame = 0;
    const update = () => {
      const bounds = centerView.getBoundingClientRect();
      const currentAnchor = anchorElement?.getBoundingClientRect() ?? anchor;
      if (!centerView.isConnected || bounds.width <= 0 || bounds.height <= 0
        || (anchorElement && (!anchorElement.isConnected || currentAnchor.height <= 0))) {
        setPosition(null);
        return;
      }
      const next = { left: eventPreviewLeft(currentAnchor, width), top: floatingPreviewTop(currentAnchor.top, height) };
      setPosition(previous => previous?.left === next.left && previous.top === next.top ? previous : next);
    };
    const scheduleUpdate = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };

    update();
    const observer = new ResizeObserver(scheduleUpdate);
    observer.observe(centerView);
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('scroll', scheduleUpdate, true);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('scroll', scheduleUpdate, true);
    };
  }, [anchor, width, height, anchorElement]);

  return position;
}
