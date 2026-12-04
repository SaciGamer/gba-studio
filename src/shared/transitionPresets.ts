export const TRANSITION_PRESETS = [
  'persiana-horizontal-larga.png',
  'persiana-horizontal-de-cima.png',
  'persiana-horizontal-do-centro.png',
  'persiana-vertical-do-centro.png',
  'persiana-horizontal-das-bordas.png',
  'persiana-vertical-das-bordas.png',
  'persiana-horizontal-suave.png',
  'persiana-vertical-suave.png',
  'dissolucao-granulada.png',
  'dissolucao-fina.png',
  'dissolucao-de-cima.png',
  'dissolucao-radial.png',
  'grade-diagonal.png',
  'grade-das-bordas.png',
  'trama-diagonal.png',
  'trama-horizontal.png',
  'xadrez-diagonal.png',
  'xadrez-horizontal.png',
  'xadrez-em-blocos.png',
  'iris-radial.png',
] as const;

export function transitionPresetFilename(filename: string): string {
  const legacy = /^(\d{1,2})\.png$/i.exec(filename);
  return legacy ? TRANSITION_PRESETS[Number(legacy[1]) - 1] ?? filename : filename;
}
