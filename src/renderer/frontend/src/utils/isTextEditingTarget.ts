export const isTextEditingTarget = (element: Element | null): boolean => Boolean(element?.closest(
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]',
));
