// Real EQ: captured tab audio → preamp → 10 filters → limiter → analyser → speakers.

import { EQ_FREQS, SPEC_BINS, SPECTRUM_BARS, WAVE_LEN } from '../eqBus';
import type { EqState } from '../state';

const SMOOTH = 0.02; // seconds; parameter ramps avoid zipper noise/clicks
const PEAK_Q = 1.2;

export class AudioGraph {
  readonly ctx: AudioContext;
  private source: MediaStreamAudioSourceNode;
  private preamp: GainNode;
  private filters: BiquadFilterNode[];
  private limiter: DynamicsCompressorNode;
  private analyser: AnalyserNode;
  private freqData: Uint8Array<ArrayBuffer>;
  private timeData: Float32Array<ArrayBuffer>;
  /** Analyser bin ranges for each visualizer bar (log-spaced). */
  private barBins: [number, number][];
  private specBins: [number, number][];
  private waveL: AnalyserNode;
  private waveR: AnalyserNode;

  constructor(track: MediaStreamTrack) {
    this.ctx = new AudioContext({ latencyHint: 'playback' });
    this.source = this.ctx.createMediaStreamSource(new MediaStream([track]));
    this.preamp = this.ctx.createGain();

    this.filters = EQ_FREQS.map((freq, i) => {
      const f = this.ctx.createBiquadFilter();
      f.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
      f.frequency.value = freq;
      if (f.type === 'peaking') f.Q.value = PEAK_Q;
      f.gain.value = 0;
      return f;
    });

    // Brick-wall-ish limiter so preamp/band boosts don't clip.
    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -1;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.15;

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.6;
    this.analyser.minDecibels = -85;
    this.analyser.maxDecibels = -20;
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.timeData = new Float32Array(this.analyser.fftSize);

    let node: AudioNode = this.source.connect(this.preamp);
    for (const f of this.filters) node = node.connect(f);
    node.connect(this.limiter).connect(this.analyser).connect(this.ctx.destination);

    // Per-channel waveforms for the big visualizer (taps only; not connected to output).
    const splitter = this.ctx.createChannelSplitter(2);
    this.limiter.connect(splitter);
    this.waveL = this.ctx.createAnalyser();
    this.waveR = this.ctx.createAnalyser();
    this.waveL.fftSize = this.waveR.fftSize = WAVE_LEN;
    splitter.connect(this.waveL, 0);
    splitter.connect(this.waveR, 1);

    // Log-spaced bars from 40 Hz to 16 kHz.
    const nyquist = this.ctx.sampleRate / 2;
    const bin = (hz: number) => Math.min(this.freqData.length - 1, Math.max(1, Math.round((hz / nyquist) * this.freqData.length)));
    const logBins = (n: number): [number, number][] =>
      Array.from({ length: n }, (_, i) => {
        const lo = 40 * (16000 / 40) ** (i / n);
        const hi = 40 * (16000 / 40) ** ((i + 1) / n);
        const a = bin(lo);
        return [a, Math.max(a, bin(hi))];
      });
    this.barBins = logBins(SPECTRUM_BARS);
    this.specBins = logBins(SPEC_BINS);
  }

  /** Everything the player's visualizers need for one frame. */
  frame() {
    this.analyser.getByteFrequencyData(this.freqData);
    const reduce = (bins: [number, number][]) =>
      bins.map(([a, b]) => {
        let max = 0;
        for (let i = a; i <= b; i++) max = Math.max(max, this.freqData[i]);
        return Math.round((max / 255) * 1000) / 1000;
      });
    const waveL = new Uint8Array(WAVE_LEN);
    const waveR = new Uint8Array(WAVE_LEN);
    this.waveL.getByteTimeDomainData(waveL);
    this.waveR.getByteTimeDomainData(waveR);
    return { bars: reduce(this.barBins), spec: reduce(this.specBins), waveL, waveR };
  }

  apply(eq: EqState) {
    const t = this.ctx.currentTime;
    const preampDb = eq.on ? eq.preamp : 0;
    this.preamp.gain.setTargetAtTime(10 ** (preampDb / 20), t, SMOOTH);
    this.filters.forEach((f, i) => f.gain.setTargetAtTime(eq.on ? eq.bands[i] ?? 0 : 0, t, SMOOTH));
  }

  /** Output level in dBFS. */
  levelDb(): number {
    this.analyser.getFloatTimeDomainData(this.timeData);
    let sum = 0;
    for (const v of this.timeData) sum += v * v;
    return 10 * Math.log10(sum / this.timeData.length || 1e-12);
  }

  close() {
    this.source.disconnect();
    this.ctx.close();
  }
}
