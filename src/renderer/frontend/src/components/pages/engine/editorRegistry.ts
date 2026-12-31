export interface EditorDefinition {
  id: number;
  labelKey: string;
  supportsZoom: boolean;
}

export const EDITORS: EditorDefinition[] = [
  { id: 1, labelKey: 'editor.world', supportsZoom: true },
  { id: 3, labelKey: 'editor.sprites', supportsZoom: false },
  { id: 4, labelKey: 'editor.images', supportsZoom: true },
  { id: 5, labelKey: 'editor.musicTracks', supportsZoom: false },
  { id: 6, labelKey: 'editor.sounds', supportsZoom: false },
  { id: 7, labelKey: 'editor.palettes', supportsZoom: true },
  { id: 8, labelKey: 'editor.dialogues', supportsZoom: false },
  { id: 9, labelKey: 'editor.settings', supportsZoom: false },
];

export const getEditor = (id: number) => EDITORS.find(editor => editor.id === id) ?? EDITORS[0];
