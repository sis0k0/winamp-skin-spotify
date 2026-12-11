// Real EQ: captured tab audio → preamp → 10 filters → limiter → analyser → speakers.

import { EQ_FREQS, SPECTRUM_BARS } from '../eqBus';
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

    // Log-spaced bars from 40 Hz to 16 kHz.
    const nyquist = this.ctx.sampleRate / 2;
    const bin = (hz: number) => Math.min(this.freqData.length - 1, Math.max(1, Math.round((hz / nyquist) * this.freqData.length)));
    this.barBins = Array.from({ length: SPECTRUM_BARS }, (_, i) => {
      const lo = 40 * (16000 / 40) ** (i / SPECTRUM_BARS);
      const hi = 40 * (16000 / 40) ** ((i + 1) / SPECTRUM_BARS);
      const a = bin(lo);
      return [a, Math.max(a, bin(hi))];
    });
  }

  apply(eq: EqState) {
    const t = this.ctx.currentTime;
    const preampDb = eq.on ? eq.preamp : 0;
    this.preamp.gain.setTargetAtTime(10 ** (preampDb / 20), t, SMOOTH);
    this.filters.forEach((f, i) => f.gain.setTargetAtTime(eq.on ? eq.bands[i] ?? 0 : 0, t, SMOOTH));
  }

  /** 19 bar levels in 0..1 (post-EQ, so the visualizer shows what you hear). */
  spectrum(): number[] {
    this.analyser.getByteFrequencyData(this.freqData);
    return this.barBins.map(([a, b]) => {
      let max = 0;
      for (let i = a; i <= b; i++) max = Math.max(max, this.freqData[i]);
      return Math.round((max / 255) * 1000) / 1000;
    });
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
