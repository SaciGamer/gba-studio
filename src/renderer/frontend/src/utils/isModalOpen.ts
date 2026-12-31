/** Background editor shortcuts must not handle keys belonging to a modal. */
export function isModalOpen(ignoreImageEditor = false): boolean {
  return [...document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"]')]
    .some(dialog => !(ignoreImageEditor && dialog.matches('[data-image-overlay]')) && dialog.getClientRects().length > 0 && getComputedStyle(dialog).visibility !== 'hidden');
}
