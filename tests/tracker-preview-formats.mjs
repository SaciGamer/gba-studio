import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';

const bundle = await build({
  entryPoints: [path.resolve('src/renderer/frontend/src/utils/trackerPreviewPlayer.ts')],
  bundle: true, write: false, platform: 'node', format: 'esm',
  plugins: [{ name: 'worklet-url', setup(builder) {
    builder.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'worklet-url' }));
    builder.onLoad({ filter: /.*/, namespace: 'worklet-url' }, () => ({ contents: 'export default "mock-worklet-url";' }));
  } }],
});
const { TrackerPreviewPlayer, audioChannelSamples } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

for (const Storage of [ArrayBuffer, SharedArrayBuffer]) {
  const source = new Float32Array(new Storage(16));
  source.set([1, 0, -0.5, 1]);
  const result = audioChannelSamples(source.subarray(1, 3));
  assert.deepEqual([...result], [0, -0.5]);
  assert.ok(result.buffer instanceof ArrayBuffer);
  assert.equal(result.buffer === source.buffer, Storage === ArrayBuffer);
}

const helperModules = await Promise.all([
  'trackerMaxmodGbaSample.ts',
  'trackerMaxmodSamplePcm.ts',
  'trackerModMaxmodPitch.ts',
].map(async file => {
  const helperBundle = await build({ entryPoints: [path.resolve(`src/renderer/frontend/src/utils/${file}`)], bundle: true, write: false, platform: 'node', format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(helperBundle.outputFiles[0].text).toString('base64')}`);
}));
const [{ createTrackerMaxmodGbaSample }, { convertTrackerSampleToMaxmodGbaPcm }, { trackerModMaxmodMixerStepQ12 }] = helperModules;

class Param {
  value = 0;
  scheduledValues = [];
  setValueAtTime(value) { this.value = value; this.scheduledValues.push(value); }
  linearRampToValueAtTime(value) { this.setValueAtTime(value); }
  exponentialRampToValueAtTime(value) { this.setValueAtTime(value); }
  setTargetAtTime(value) { this.setValueAtTime(value); }
  cancelScheduledValues() {}
}
class Node {
  connections = [];
  connect(target) { assert.ok(target, 'every audio connection needs a destination'); this.connections.push(target); return target; }
  disconnect() {}
  addEventListener() {}
}
class Gain extends Node { gain = Object.assign(new Param(), { value: 1 }); }
class Panner extends Node { pan = new Param(); }
class Source extends Node {
  playbackRate = new Param();
  started = false;
  start(when = 0) { this.started = true; this.startTime = when; }
  stop() {}
}
class Context {
  currentTime = 0;
  sampleRate = 48_000;
  state = 'running';
  destination = new Node();
  sources = [];
  gains = [];
  audioWorklet = { async addModule() {} };
  constructor() { Context.latest = this; }
  async suspend() { this.state = 'suspended'; }
  async resume() { this.state = 'running'; }
  async close() { this.state = 'closed'; }
  createGain() { const gain = new Gain(); this.gains.push(gain); return gain; }
  createStereoPanner() { return new Panner(); }
  createBuffer(channels, length, sampleRate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { length, sampleRate, duration: length / sampleRate, getChannelData: channel => data[channel], copyToChannel: (values, channel) => data[channel].set(values) };
  }
  createBufferSource() { const source = new Source(); this.sources.push(source); return source; }
}
globalThis.AudioWorkletNode = class extends Node { port = { postMessage() {} }; };
globalThis.window = { AudioContext: Context, setTimeout, clearTimeout };

const pcm = Float32Array.from({ length: 256 }, (_, index) => Math.sin(index * Math.PI / 16) * 0.5);
const samples = new Map([[1, { samples: pcm, sampleRate: 8363, rootNote: 49, volume: 64, loopStart: 0, loopEnd: 256, loopType: 1 }]]);
const stereoPeakGain = source => {
  const result = [1, 1];
  for (let node = source; node; node = node.connections[0]) {
    if (node instanceof Gain) {
      const peak = node.gain.scheduledValues.length ? Math.max(...node.gain.scheduledValues) : node.gain.value;
      result[0] *= peak; result[1] *= peak;
    }
    if (node instanceof Panner) {
      const angle = (node.pan.value + 1) * Math.PI / 4;
      result[0] *= Math.cos(angle); result[1] *= Math.sin(angle);
    }
  }
  return result;
};
for (const format of ['MOD', 'XM', 'S3M', 'IT']) {
  const note = channel => ({
    note: format === 'S3M' ? 0x40 + channel * 4 : format === 'IT' ? 48 + channel * 4 : 49 + channel * 4,
    instrument: 1, volume: 0, effect: 0, parameter: 0, notePresent: true, instrumentPresent: true,
  });
  const release = { note: format === 'XM' ? 97 : format === 'S3M' ? 254 : format === 'IT' ? 255 : 0,
    instrument: 0, volume: 0, effect: format === 'MOD' ? 14 : 0, parameter: format === 'MOD' ? 0xc0 : 0, notePresent: true };
  const player = new TrackerPreviewPlayer();
  const duration = await player.play([[note(0), note(1)], [release, release]], 2, 6, 125, [false, true], samples, format);
  assert.ok(duration > 0, `${format} preview must start`);
  assert.equal(Context.latest.state, 'running', `${format} audio clock must resume`);
  assert.ok(Context.latest.sources.filter(source => source.started).length >= 2, `${format} must schedule both channels, including the muted channel`);
  assert.equal(player.channelMuteGains[0].gain.value, 1);
  assert.equal(player.channelMuteGains[1].gain.value, 0);
  player.setChannelMuted(1, false);
  assert.equal(player.channelMuteGains[1].gain.value, 1, `${format} must support live unmute`);
  player.stop();
  assert.equal(Context.latest.state, 'closed');
  await player.auditionNote(49, 1, samples, format, 0.12);
  const auditionVoice = Context.latest.sources[0];
  const instrumentGain = stereoPeakGain(auditionVoice);
  player.stop();
  await player.play([[note(0)], [release]], 1, 6, 125, [], samples, format, [], [], undefined, false, undefined, false, false, [], true);
  const clickedNoteGain = stereoPeakGain(Context.latest.sources[0]);
  const clickedVoice = Context.latest.sources[0];
  assert.ok(Math.abs(auditionVoice.playbackRate.value - clickedVoice.playbackRate.scheduledValues[0]) < 1e-9,
    `${format} insertion and clicked note must have the same pitch`);
  assert.deepEqual(auditionVoice.buffer.getChannelData(0), clickedVoice.buffer.getChannelData(0), `${format} must audition the same converted PCM`);
  assert.equal(auditionVoice.buffer.sampleRate, clickedVoice.buffer.sampleRate);
  assert.equal(auditionVoice.loopStart, clickedVoice.loopStart);
  assert.equal(auditionVoice.loopEnd, clickedVoice.loopEnd);
  clickedNoteGain.forEach((gain, side) => assert.ok(Math.abs(gain - instrumentGain[side]) < 1e-9,
    `${format} clicked note gain ${gain} must match instrument audition ${instrumentGain[side]}`));
  player.stop();
  const halfVolume = { ...note(0), ...(format === 'MOD' ? { effect: 12, parameter: 32 }
    : format === 'XM' ? { volume: 0x30 } : { volume: 32, volumePresent: true }) };
  await player.play([[halfVolume], [release]], 1, 6, 125, [], samples, format, [], [], undefined, false, undefined, false, false, [], true);
  stereoPeakGain(Context.latest.sources[0]).forEach((gain, side) => assert.ok(gain > 0 && gain < clickedNoteGain[side] * 0.6,
    `${format} isolated audition must retain the note's reduced volume`));
  player.stop();
  console.log(`${format}: sample playback, live unmute and equal audition pitch/PCM/loops/levels passed.`);
}

const modVibratoSlideRows = Array.from({ length: 8 }, () => []);
modVibratoSlideRows[0][0] = { note: 49, instrument: 1, volume: 0, effect: 12, parameter: 32 };
modVibratoSlideRows[2][0] = { note: 0, instrument: 0, volume: 0, effect: 4, parameter: 0x4f };
modVibratoSlideRows[3][0] = { note: 0, instrument: 0, volume: 0, effect: 6, parameter: 0x40 };
const modVibratoSlidePlayer = new TrackerPreviewPlayer();
await modVibratoSlidePlayer.play(modVibratoSlideRows, 4, 6, 125, [], samples, 'MOD');
const modVibratoSlideContext = Context.latest;
assert.equal(modVibratoSlideContext.sources.length, 1, 'MOD 6xy continues the existing sample voice');
const modVibratoSlideSource = modVibratoSlideContext.sources[0];
const modVoiceGain = modVibratoSlideContext.gains.find(gain => modVibratoSlideSource.connections.includes(gain));
assert.ok(modVoiceGain, 'MOD sample voice connects to its own gain stage');
const modVibratoRates = modVibratoSlideSource.playbackRate.scheduledValues;
const modVolumeLevels = modVoiceGain.gain.scheduledValues;
console.log(`MOD 6xy scheduled contract: ${JSON.stringify({ modVibratoRates, modVolumeLevels })}.`);
assert.ok(Math.max(...modVibratoRates) - Math.min(...modVibratoRates) > 0.005,
  'MOD 6xy reuses the 4xy vibrato speed/depth memory on the active voice');
assert.ok(modVolumeLevels.at(-1) > modVolumeLevels[0] * 1.1,
  'MOD 6xy applies its volume slide to the sustained voice without retriggering it');
modVibratoSlidePlayer.stop();
console.log('MOD 6xy reuses vibrato memory and schedules the sustained voice volume slide.');

const modPreviewPcm = Float32Array.from({ length: 8_363 }, (_, index) => Math.sin((2 * Math.PI * 220 * index) / 8_363) * 0.25);
const modPreviewSample = { samples: modPreviewPcm, sampleRate: 8_363, rootNote: 49, volume: 64, loopStart: 0, loopEnd: 0, loopType: 0 };
const modPreviewRows = Array.from({ length: 4 }, () => []);
modPreviewRows[0][0] = { note: 49, instrument: 1, volume: 0, effect: 0, parameter: 0, notePresent: true, instrumentPresent: true };
const modPreviewPlayer = new TrackerPreviewPlayer();
await modPreviewPlayer.play(modPreviewRows, 1, 6, 125, [], new Map([[1, modPreviewSample]]), 'MOD');
const modPreviewSource = Context.latest.sources[0];
const modPreviewExpectedPcm = convertTrackerSampleToMaxmodGbaPcm(modPreviewPcm, false);
const modPreviewStepQ12 = trackerModMaxmodMixerStepQ12(modPreviewSample.sampleRate, 49, 0);
const modPreviewExpected = createTrackerMaxmodGbaSample(modPreviewExpectedPcm, modPreviewStepQ12);
assert.ok(modPreviewSource?.started, 'MOD structural preview schedules the selected sample');
assert.equal(modPreviewSource.buffer.sampleRate, modPreviewExpected.sampleRate, 'MOD preview uses the Maxmod GBA mix rate');
assert.equal(modPreviewSource.buffer.length, modPreviewExpected.samples.length, 'MOD preview renders the Maxmod Q12 sample frame count');
assert.deepEqual(Array.from(modPreviewSource.buffer.getChannelData(0)), Array.from(modPreviewExpected.samples), 'MOD preview uses Maxmod PCM conversion and nearest-neighbor Q12 reads');
modPreviewPlayer.stop();
console.log('MOD structural preview PCM matches Maxmod conversion and Q12 rendering.');

const s3mChannelVolumeRows = Array.from({ length: 3 }, () => []);
s3mChannelVolumeRows[0][0] = { note: 0x40, instrument: 1, volume: 0, effect: 0, parameter: 0 };
s3mChannelVolumeRows[2][0] = { note: 0, instrument: 0, volume: 0, effect: 13, parameter: 32 };
const s3mChannelVolumePlayer = new TrackerPreviewPlayer();
await s3mChannelVolumePlayer.play(s3mChannelVolumeRows, 1, 6, 125, [], samples, 'S3M');
const s3mChannelVolumeContext = Context.latest;
assert.equal(s3mChannelVolumeContext.sources.length, 1, 'S3M Mxx applies to the active sustained voice');
assert.ok(s3mChannelVolumeContext.gains.some(gain => gain.gain.scheduledValues.includes(0.5)),
  'S3M M32 schedules the Maxmod one-half channel-volume gain on a later row');
s3mChannelVolumePlayer.stop();
console.log('S3M M32 schedules one-half channel gain on an active voice.');

const s3mPatternDelayRows = Array.from({ length: 8 }, () => []);
s3mPatternDelayRows[0][0] = { note: 0x40, instrument: 1, volume: 0, effect: 19, parameter: 0xe2 };
s3mPatternDelayRows[1][0] = { note: 0x50, instrument: 0, volume: 0, effect: 0, parameter: 0 };
const s3mPatternDelayPlayer = new TrackerPreviewPlayer();
await s3mPatternDelayPlayer.play(s3mPatternDelayRows, 4, 6, 500, [], samples, 'S3M');
const s3mPatternDelaySources = Context.latest.sources;
assert.equal(s3mPatternDelaySources.length, 2, 'S3M SE2 delays the next row without retriggering its held note');
const s3mPatternDelayInterval = s3mPatternDelaySources[1].startTime - s3mPatternDelaySources[0].startTime;
assert.ok(s3mPatternDelayInterval > 0.17 && s3mPatternDelayInterval < 0.18,
  `S3M SE2 uses 18 Maxmod ticks at its clamped 255 BPM (${s3mPatternDelayInterval} seconds)`);
s3mPatternDelayPlayer.stop();
console.log('S3M SE2 schedules the next note after the clamped 18-tick row without retriggering.');

const xmCombinedVibratoRows = Array.from({ length: 10 }, () => []);
xmCombinedVibratoRows[0][0] = { note: 49, instrument: 1, volume: 0, effect: 4, parameter: 0x4f };
xmCombinedVibratoRows[2][0] = { note: 0, instrument: 0, volume: 0, effect: 6, parameter: 0x0f };
const xmCombinedVibratoPlayer = new TrackerPreviewPlayer();
await xmCombinedVibratoPlayer.play(xmCombinedVibratoRows, 4, 6, 125, [], samples, 'XM');
const xmCombinedVibratoContext = Context.latest;
assert.equal(xmCombinedVibratoContext.sources.length, 1, 'XM Kxy keeps the active voice instead of retriggering it');
const xmChannelFaderLevels = xmCombinedVibratoContext.gains.map(gain => gain.gain.scheduledValues);
assert.ok(xmChannelFaderLevels.some(levels => levels.includes(1) && levels.some(level => level > 0 && level < 0.05)),
  'XM Kxy carries the note-less volume-slide memory to near silence on the active channel fader');
xmCombinedVibratoPlayer.stop();
console.log('XM Kxy keeps one voice and applies its note-less volume slide to the channel fader.');

Context.prototype.resume = async function () { this.state = 'running'; this.currentTime = 10_000; };
const xmFadeoutSample = { ...samples.get(1), panning: 128 };
const xmFadeoutInstrument = {
  ...xmFadeoutSample,
  variants: [xmFadeoutSample],
  noteMap: Array(96).fill(0),
  fadeout: 4096,
  volumeEnvelope: {
    points: [{ tick: 0, value: 64 }, { tick: 64, value: 64 }],
    sustain: 0, loopStart: 0, loopEnd: 1, enabled: true, sustainEnabled: true, loopEnabled: false,
  },
  panningEnvelope: { points: [], sustain: 0, loopStart: 0, loopEnd: 0, enabled: false, sustainEnabled: false, loopEnabled: false },
};
const xmFadeoutRows = Array.from({ length: 24 }, () => []);
xmFadeoutRows[0][0] = { note: 49, instrument: 1, volume: 0, effect: 0, parameter: 0 };
xmFadeoutRows[4][0] = { note: 97, instrument: 0, volume: 0, effect: 0, parameter: 0 };
const xmFadeoutPlayer = new TrackerPreviewPlayer();
await xmFadeoutPlayer.play(xmFadeoutRows, 1, 6, 125, [], new Map([[1, xmFadeoutInstrument]]), 'XM');
const xmFadeoutContext = Context.latest;
assert.equal(xmFadeoutContext.sources.length, 1, 'XM key-off fades the active voice instead of starting another');
assert.ok(xmFadeoutContext.gains.some(gain => {
  const levels = gain.gain.scheduledValues;
  const initialLevel = Math.max(...levels);
  return levels.length > 1 && levels.some(level => level > 0 && level < initialLevel * 0.1);
}), 'XM Maxmod instrument fadeout schedules a strong gain reduction after key-off');
xmFadeoutPlayer.stop();
console.log('XM key-off schedules instrument fadeout on the active voice.');

const itReleaseInstrument = {
  ...samples.get(1),
  rootNote: 60,
  fadeout: 128,
  fadeoutMaximum: 1024,
  volumeEnvelope: {
    points: [{ tick: 0, value: 64 }, { tick: 1, value: 64 }, { tick: 2, value: 64 }],
    sustain: 1, sustainStart: 0, sustainEnd: 1, loopStart: 0, loopEnd: 2,
    enabled: true, sustainEnabled: true, loopEnabled: true,
  },
  panningEnvelope: { points: [], sustain: 0, loopStart: 0, loopEnd: 0, enabled: false },
};
const itReleaseRows = Array.from({ length: 24 }, () => []);
itReleaseRows[0][0] = { note: 60, instrument: 1, volume: 0, effect: 0, parameter: 0 };
itReleaseRows[4][0] = { note: 255, instrument: 0, volume: 0, effect: 0, parameter: 0 };
const itReleasePlayer = new TrackerPreviewPlayer();
await itReleasePlayer.play(itReleaseRows, 1, 6, 125, [], new Map([[1, itReleaseInstrument]]), 'IT');
const itReleaseContext = Context.latest;
assert.equal(itReleaseContext.sources.length, 1, 'IT key-off releases its sustained voice without retriggering');
assert.ok(itReleaseContext.gains.some(gain => {
  const levels = gain.gain.scheduledValues;
  const initialLevel = Math.max(...levels);
  return levels.length > 1 && levels.some(level => level > 0 && level < initialLevel * 0.05);
}), 'IT sustain-loop release and instrument fadeout schedule the voice down to silence');
itReleasePlayer.stop();
console.log('IT sustain-loop release and instrument fadeout schedule silence on the active voice.');

const itEnvelopeTailInstrument = {
  ...samples.get(1),
  rootNote: 60,
  fadeout: 0,
  volumeEnvelope: {
    points: [{ tick: 0, value: 64 }, { tick: 1, value: 64 }, { tick: 15, value: 0 }],
    sustain: 1, sustainStart: 0, sustainEnd: 1, loopStart: 0, loopEnd: 2,
    enabled: true, sustainEnabled: true, loopEnabled: false,
  },
  panningEnvelope: { points: [], sustain: 0, loopStart: 0, loopEnd: 0, enabled: false },
};
const itEnvelopeTailRows = Array.from({ length: 24 }, () => []);
itEnvelopeTailRows[0][0] = { note: 60, instrument: 1, volume: 0, effect: 0, parameter: 0 };
itEnvelopeTailRows[4][0] = { note: 255, instrument: 0, volume: 0, effect: 0, parameter: 0 };
const itEnvelopeTailPlayer = new TrackerPreviewPlayer();
await itEnvelopeTailPlayer.play(itEnvelopeTailRows, 1, 6, 125, [], new Map([[1, itEnvelopeTailInstrument]]), 'IT');
const itEnvelopeTailContext = Context.latest;
assert.equal(itEnvelopeTailContext.sources.length, 1, 'IT sustain-loop release keeps the same voice while it plays its envelope tail');
assert.ok(itEnvelopeTailContext.gains.some(gain => {
  const levels = gain.gain.scheduledValues;
  const initialLevel = Math.max(...levels);
  return levels.some(level => level > initialLevel * 0.35 && level < initialLevel * 0.9)
    && levels.some(level => level > 0 && level < initialLevel * 0.05);
}), 'IT sustain release traverses a visible envelope tail before reaching silence without fadeout');
itEnvelopeTailPlayer.stop();
console.log('IT sustain-loop release follows its envelope tail to silence without instrument fadeout.');
