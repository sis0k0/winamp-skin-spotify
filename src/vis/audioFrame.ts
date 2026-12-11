// One frame of audio data for the big visualizers: real (from the EQ engine) when
// it's live, otherwise synthesised so the styles still move with the music.

import { SPEC_BINS, WAVE_LEN } from '../eqBus';
import { getEngineFrame } from '../eqEngineLink';
import { store } from '../state';

export interface AudioFrame {
  /** 64 log-spaced bins, 0..1. */
  spec: Float32Array;
  /** Time-domain bytes, 128 = silence. */
  waveL: Uint8Array;
  waveR: Uint8Array;
  bass: number;
  mid: number;
  treb: number;
  /** 1 on a detected beat, decaying towards 0. */
  beat: number;
  /** True when this is real captured audio. */
  real: boolean;
  /** False when stopped / nothing loaded (visuals should rest). */
  active: boolean;
}

const frame: AudioFrame = {
  spec: new Float32Array(SPEC_BINS),
  waveL: new Uint8Array(WAVE_LEN).fill(128),
  waveR: new Uint8Array(WAVE_LEN).fill(128),
  bass: 0,
  mid: 0,
  treb: 0,
  beat: 0,
  real: false,
  active: false,
};

// Synthetic state.
const targets = new Float32Array(SPEC_BINS);
let synthT = 0;
let lastT = 0;
// Beat detection state.
let bassAvg = 0;
let lastBeatAt = 0;

const avg = (a: Float32Array, from: number, to: number) => {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i];
  return s / (to - from);
};

function synthesise(dt: number) {
  synthT += dt;
  const beatPhase = (synthT * 2.1) % 1; // ~126 bpm
  const kick = Math.max(0, 1 - beatPhase * 5);
  for (let i = 0; i < SPEC_BINS; i++) {
    const bias = 1 - (i / SPEC_BINS) * 0.6;
    if (Math.random() < 0.12) targets[i] = Math.random() ** 1.3 * bias;
    const k = i < 10 ? kick * (1 - i / 12) : kick * 0.12;
    const goal = Math.min(1, targets[i] * 0.8 + k);
    frame.spec[i] += (goal - frame.spec[i]) * (goal > frame.spec[i] ? 0.5 : 0.18);
  }
  const energy = 0.25 + avg(frame.spec, 0, 16) * 0.75;
  for (let i = 0; i < WAVE_LEN; i++) {
    const x = i / WAVE_LEN;
    const v =
      Math.sin(x * 12.6 + synthT * 7) * 0.45 +
      Math.sin(x * 37 - synthT * 11) * 0.25 * (0.5 + kick) +
      Math.sin(x * 113 + synthT * 29) * 0.12 +
      (Math.random() - 0.5) * 0.08;
    frame.waveL[i] = 128 + Math.max(-127, Math.min(127, v * energy * 110));
    // Right channel: related but phase-shifted, so stereo views (Lissajous) draw loops.
    const w =
      Math.sin(x * 12.6 + synthT * 7 + 1.4 + Math.sin(synthT * 0.6) * 1.2) * 0.45 +
      Math.sin(x * 37 - synthT * 11 + 0.8) * 0.25 * (0.5 + kick) +
      Math.sin(x * 89 + synthT * 23) * 0.12 +
      (Math.random() - 0.5) * 0.08;
    frame.waveR[i] = 128 + Math.max(-127, Math.min(127, w * energy * 110));
  }
}

/** Get the current frame. `t` in seconds (performance.now() / 1000). */
export function getFrame(t: number): AudioFrame {
  const dt = Math.min(0.1, Math.max(0, t - lastT));
  lastT = t;
  const s = store.get();
  const playing = !!s.track && !s.paused;
  frame.active = !!s.track && !s.stopped;

  const real = getEngineFrame();
  frame.real = !!real;
  if (real) {
    for (let i = 0; i < SPEC_BINS; i++) frame.spec[i] = real.spec[i] ?? 0;
    frame.waveL.set(real.waveL.subarray(0, WAVE_LEN));
    frame.waveR.set(real.waveR.subarray(0, WAVE_LEN));
  } else if (!frame.active) {
    // Stopped: let everything settle to silence.
    for (let i = 0; i < SPEC_BINS; i++) frame.spec[i] *= 0.85;
    frame.waveL.fill(128);
    frame.waveR.fill(128);
  } else if (playing) {
    synthesise(dt);
  } // paused: keep the last frame (frozen)

  frame.bass = avg(frame.spec, 0, 10);
  frame.mid = avg(frame.spec, 10, 40);
  frame.treb = avg(frame.spec, 40, SPEC_BINS);

  // Simple onset detection on bass energy.
  bassAvg += (frame.bass - bassAvg) * 0.05;
  if (frame.bass > 0.25 && frame.bass > bassAvg * 1.3 && t - lastBeatAt > 0.25) {
    frame.beat = 1;
    lastBeatAt = t;
  } else {
    frame.beat = Math.max(0, frame.beat - dt * 4);
  }
  return frame;
}
