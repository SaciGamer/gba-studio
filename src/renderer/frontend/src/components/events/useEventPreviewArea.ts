import { useEffect, useRef, type RefObject } from 'react';

const previewRoots = new Map<HTMLElement, number>();
const recheckEvent = 'gba-studio:event-preview-recheck';
function nearestPreviewRoot(target: Element | null): HTMLElement | null {
  for (let element = target; element; element = element.parentElement) {
    if (previewRoots.has(element as HTMLElement)) return element as HTMLElement;
  }
  return null;
}

/** Preview only while the pointer is over this event's expanded settings. */
export default function useEventPreviewArea(body: RefObject<HTMLElement | null>, eventId: string, open: (area: HTMLElement) => void, close: () => void, expanded?: boolean, kind?: string, includeEventCard = false) {
  const area = useRef<HTMLElement | null>(null);
  const callbacks = useRef({ open, close });
  callbacks.current = { open, close };
  useEffect(() => {
    const bodyElement = body.current;
    if (!bodyElement) return;
    const card = bodyElement.closest<HTMLElement>('.ant-collapse-item');
    const root = includeEventCard ? card ?? bodyElement : bodyElement;
    area.current = root;
    if (card && expanded === false) {
      callbacks.current.close();
      return;
    }
    previewRoots.set(root, (previewRoots.get(root) ?? 0) + 1);
    let leaveTimer: ReturnType<typeof setTimeout> | undefined;
    let hoveredTooltip: Element | null = null;
    let active = false;
    let pointer = { x: -1, y: -1 };
    const owns = (target: Element | null) => nearestPreviewRoot(target) === root &&
      !Array.from(previewRoots.keys()).some(child => child !== root && root.contains(child) && child.matches(':hover'));
    const containsPointer = (element: Element | null | undefined) => {
      const rect = element?.getBoundingClientRect();
      return !!rect && rect.width > 0 && rect.height > 0 && pointer.x >= rect.left && pointer.x <= rect.right && pointer.y >= rect.top && pointer.y <= rect.bottom;
    };
    const activate = () => {
      if (active) return;
      active = true;
      clearTimeout(leaveTimer);
      callbacks.current.open(root);
    };
    const enter = (event: MouseEvent) => {
      const target = document.elementFromPoint(event.clientX, event.clientY);
      pointer = { x: event.clientX, y: event.clientY };
      if (owns(target)) activate();
    };
    const overOwnTooltip = () => Array.from(root.querySelectorAll('[aria-describedby]')).filter(trigger => nearestPreviewRoot(trigger) === root).some(trigger =>
      trigger.getAttribute('aria-describedby')?.split(/\s+/).some(id => containsPointer(document.getElementById(id)?.closest('.ant-tooltip'))));
    const ownsPointer = () => containsPointer(root) && owns(document.elementFromPoint(pointer.x, pointer.y));
    const leave = (event?: MouseEvent) => {
      if (event) pointer = { x: event.clientX, y: event.clientY };
      if (active && event?.relatedTarget instanceof Element) hoveredTooltip = event.relatedTarget.closest('.ant-tooltip');
      clearTimeout(leaveTimer);
      leaveTimer = setTimeout(() => {
        if (ownsPointer() || containsPointer(hoveredTooltip) || overOwnTooltip()) return;
        active = false;
        callbacks.current.close();
      }, 100);
    };
    const tooltipLeave = (event: MouseEvent) => {
      if (active && (event.target as Element)?.closest?.('.ant-tooltip')) leave(event);
    };
    const move = (event: MouseEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      if (ownsPointer()) activate();
      else if (active) leave();
    };
    const opened = (event: Event) => {
      if ((event as CustomEvent).detail?.eventId === eventId) return;
      active = false;
      hoveredTooltip = null;
      clearTimeout(leaveTimer);
      callbacks.current.close();
    };
    const recheck = () => {
      if (pointer.x < 0 && root.matches(':hover')) return;
      const owner = nearestPreviewRoot(document.elementFromPoint(pointer.x, pointer.y));
      // Scrolling can change the event under a stationary pointer.
      if (owner) {
        if (owner === root) activate();
        else if (active) {
          active = false;
          clearTimeout(leaveTimer);
          callbacks.current.close();
        }
      } else if (containsPointer(hoveredTooltip) || overOwnTooltip()) return;
      else if (active) leave();
    };
    let layoutFrame: number | undefined;
    const layoutChanged = () => {
      recheck();
      if (layoutFrame !== undefined) cancelAnimationFrame(layoutFrame);
      layoutFrame = requestAnimationFrame(() => { layoutFrame = undefined; recheck(); });
    };
    root.addEventListener('mouseenter', enter);
    root.addEventListener('mouseleave', leave);
    document.addEventListener('mouseout', tooltipLeave);
    document.addEventListener('mousemove', move);
    window.addEventListener('gba-studio:event-preview-open', opened);
    window.addEventListener(recheckEvent, recheck);
    window.addEventListener('scroll', layoutChanged, true);
    window.addEventListener('resize', layoutChanged);
    const observer = new ResizeObserver(layoutChanged);
    observer.observe(root);
    if (root.matches(':hover') && !Array.from(previewRoots.keys()).some(child => child !== root && root.contains(child) && child.matches(':hover'))) activate();
    window.dispatchEvent(new Event(recheckEvent));
    return () => {
      root.removeEventListener('mouseenter', enter);
      root.removeEventListener('mouseleave', leave);
      document.removeEventListener('mouseout', tooltipLeave);
      document.removeEventListener('mousemove', move);
      window.removeEventListener('gba-studio:event-preview-open', opened);
      window.removeEventListener(recheckEvent, recheck);
      window.removeEventListener('scroll', layoutChanged, true);
      window.removeEventListener('resize', layoutChanged);
      observer.disconnect();
      if (layoutFrame !== undefined) cancelAnimationFrame(layoutFrame);
      clearTimeout(leaveTimer);
      const remaining = (previewRoots.get(root) ?? 1) - 1;
      if (remaining) previewRoots.set(root, remaining); else previewRoots.delete(root);
      callbacks.current.close();
      area.current = null;
      window.dispatchEvent(new Event(recheckEvent));
    };
  }, [body, eventId, expanded, kind, includeEventCard]);
  return area;
}
