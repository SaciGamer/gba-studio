/** Fit each HUD inside the center viewport, reserving the bottom resource cards. */
export function getWorldHudLayout(width: number, height: number, selectedScene: boolean) {
  const stacked = width < 410;
  const usageVisible = width >= 220 && height >= (stacked && selectedScene ? 190 : selectedScene ? 130 : 86);
  const usageWidth = selectedScene && !stacked ? 382 : 192;
  const infoWidth = Math.max(0, width - 24 - (usageVisible ? usageWidth + 12 : 0));
  // In a horizontal resource row, the minimap sits above the ROM card on the
  // right. The taller Scene VRAM card is to its left and must not lift it.
  const minimapBottom = usageVisible ? (selectedScene && stacked ? 170 : 62) : 0;
  const minimapWidth = Math.min(192, Math.max(0, width - 98));
  const minimapHeight = Math.min(94, Math.max(0, height - 24 - minimapBottom - 52));
  return {
    usageVisible,
    infoVisible: infoWidth >= 120 && height >= 48,
    infoWidth,
    minimapVisible: minimapWidth >= 128 && minimapHeight >= 48,
    minimapWidth,
    minimapHeight,
    minimapBottom,
  };
}
