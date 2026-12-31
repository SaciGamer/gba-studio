export const EVENT_ROOT_DEPTH = -1;
export const EVENT_BORDER_WIDTH = 1;
export const getChildEventDepth = (depth: number): number => Math.max(0, depth) + 1;

export const getEventDepthColor = (depth: number): string => {
  if (depth < 0) return 'inherit';
  const hue = (42 + depth * 137.508) % 360;
  return `hsl(${hue} 72% 68%)`;
};

// The Collapse groups items; each item owns its single visible outline.
export const EVENT_LIST_STYLE = { border: 0, borderRadius: 0, background: 'transparent' };
export const getEventBorderStyle = (depth: number, commented = false, defaultBorderColor = 'var(--ant-color-border, #d9d9d9)') => ({
  border: `${EVENT_BORDER_WIDTH}px solid ${depth < 0 ? defaultBorderColor : getEventDepthColor(depth)}`,
  borderRadius: 0,
  backgroundColor: commented ? '#74b54c' : 'transparent',
});
