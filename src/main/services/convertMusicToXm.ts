import { createMusicCompositionDocument } from '../../renderer/frontend/src/utils/trackerComposition';
import { exportMusicCompositionToXm } from '../../renderer/frontend/src/utils/trackerCompositionExport';
import { createTrackerUuid } from '../../renderer/frontend/src/utils/trackerIdentity';

const sampleRate = 16726;
const rowsPerPattern = 128;
const framesPerRow = sampleRate * 6 * 2.5 / 125;

export function convertMusicToXm(title: string, pcm: Uint8Array): Uint8Array {
  if (!pcm.length || pcm.length > 16 * 1024 * 1024) throw new Error('Invalid music sample length');
  const project = createMusicCompositionDocument(title, 1, 'XM');
  const instrumentTemplate = project.instruments[0];
  project.instruments = [];
  project.patterns = [];
  project.order = [];
  for (let index = 0; ; index++) {
    const start = Math.round(index * rowsPerPattern * framesPerRow);
    if (start >= pcm.length) break;
    const end = Math.min(pcm.length, Math.round((index + 1) * rowsPerPattern * framesPerRow));
    const rows = Math.ceil((end - start) / framesPerRow);
    const name = `Track ${index + 1}`;
    const sampleId = createTrackerUuid();
    const instrumentId = createTrackerUuid();
    const patternId = createTrackerUuid();
    project.samples.push({
      id: sampleId, name, sampleRate, channels: 1, bitDepth: 8,
      pcmData: Buffer.from(pcm.subarray(start, end)).toString('base64'),
      volume: 1, panning: 0, rootNote: 48, tuningFormat: 'XM', fineTune: 0,
      loopStart: 0, loopEnd: 0, loopType: 'none',
    });
    project.instruments.push({ ...instrumentTemplate, id: instrumentId, index, name, sampleIds: [sampleId], noteMap: [] });
    project.patterns.push({
      id: patternId, index, name, rows: Math.min(rows, rowsPerPattern), commands: [],
      notes: [{ id: createTrackerUuid(), row: 0, channelId: project.channels[0].id, pitch: 48,
        durationRows: Math.min(rows, rowsPerPattern), instrumentId, volume: 1, volumePresent: false, pan: 0 }],
    });
    project.order.push({ id: createTrackerUuid(), index, patternId });
  }
  return new Uint8Array(exportMusicCompositionToXm(project).moduleData);
}
