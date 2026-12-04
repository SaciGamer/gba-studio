type BackgroundFile = { name: string; filename?: string; hd?: boolean; _deleted?: boolean; _saved?: boolean };

/** null means the folder has not loaded; an empty array is authoritative. */
export function reconcileBackgroundFiles<T extends BackgroundFile>(backgrounds: T[], normal: string[] | null | undefined, hd: string[] | null | undefined): T[] {
  return backgrounds.map(background => {
    const files = background.hd ? hd : normal;
    if (!Array.isArray(files)) return background;
    const exists = background.filename
      ? files.some(file => file.toLowerCase() === background.filename!.toLowerCase())
      : files.some(file => file.replace(/\.[^/.]+$/, '').toLowerCase() === background.name.toLowerCase());
    return exists === !background._deleted ? background : { ...background, _deleted: !exists, _saved: false };
  });
}
