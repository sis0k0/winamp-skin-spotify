// Procedural visualizer. Spotify's audio is DRM-protected and its audio-analysis
// API is deprecated, so this is a convincing fake: smoothed noise with a
// pseudo-beat, animated only while music is actually playing.

import { getSpectrum } from '../eqEngineLink';
import { toggleBigVis } from '../vis/visWindow';
import { EQ_BANDS, persist, store } from '../state';
import { barGradient, getSkin , type Skin } from '../skins';

export const VIS_W = 76;
export const VIS_H = 16;
const BARS = 19; // 3px bar + 1px gap
const FPS = 30;

let cachedFor: Skin | null = null;
let barColors: string[] = [];

/** Current skin's visualizer colours (bar gradient cached per skin). */
function colors() {
  const skin = getSkin(store.get().skin);
  // Keyed on the skin object: a classic skin's palette registers after its id is set.
  if (skin !== cachedFor) {
    cachedFor = skin;
    barColors = barGradient(skin.vis.bars, VIS_H);
  }
  return { ...skin.vis, barColors };
}

export function mountVisualizer(canvas: HTMLCanvasElement) {
  canvas.width = VIS_W;
  canvas.height = VIS_H;
  const ctx = canvas.getContext('2d')!;

  const levels = new Float32Array(BARS);
  const targets = new Float32Array(BARS);
  const peaks = new Float32Array(BARS);
  const peakHold = new Float32Array(BARS);
  let t = 0;
  let last = 0;

  function grid() {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, VIS_W, VIS_H);
    ctx.fillStyle = colors().grid;
    for (let y = 1; y < VIS_H; y += 2) for (let x = 1; x < VIS_W; x += 2) ctx.fillRect(x, y, 1, 1);
  }

  function stepBars() {
    const { eq } = store.get();
    const real = getSpectrum();
    const beatPhase = (t * 2.1) % 1; // ~126 bpm
    const beat = Math.max(0, 1 - beatPhase * 4); // short decay after each beat
    for (let i = 0; i < BARS; i++) {
      const bias = 1 - (i / BARS) * 0.55; // lows are louder
      if (Math.random() < 0.18 || Math.abs(targets[i] - levels[i]) < 0.04) {
        targets[i] = Math.random() ** 1.4 * bias;
      }
      const kick = i < 6 ? beat * (0.9 - i * 0.12) : beat * 0.15;
      let goal: number;
      if (real) {
        // EQ engine live: real post-EQ spectrum.
        goal = real[i] ?? 0;
      } else {
        goal = targets[i] * 0.85 + kick;
        // Without the engine the bands can't touch the audio, but they do shape the bars.
        if (eq.on) goal *= 1 + 0.033 * (eq.bands[Math.round((i / (BARS - 1)) * (EQ_BANDS - 1))] ?? 0);
      }
      goal = Math.max(0, Math.min(1, goal));
      // Fast attack, slower release.
      levels[i] += (goal - levels[i]) * (goal > levels[i] ? 0.55 : 0.22);

      if (levels[i] >= peaks[i]) {
        peaks[i] = levels[i];
        peakHold[i] = 8;
      } else if (peakHold[i] > 0) {
        peakHold[i]--;
      } else {
        peaks[i] = Math.max(0, peaks[i] - 0.045);
      }
    }
  }

  function drawBars() {
    const c = colors();
    grid();
    for (let i = 0; i < BARS; i++) {
      const x = i * 4;
      const h = Math.round(levels[i] * VIS_H);
      for (let row = 0; row < h; row++) {
        ctx.fillStyle = c.barColors[row];
        ctx.fillRect(x, VIS_H - 1 - row, 3, 1);
      }
      const py = VIS_H - 1 - Math.min(VIS_H - 1, Math.round(peaks[i] * VIS_H));
      if (peaks[i] > 0.02) {
        ctx.fillStyle = c.peak;
        ctx.fillRect(x, py, 3, 1);
      }
    }
  }

  function drawScope() {
    const c = colors();
    grid();
    const amp = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.3)) * (0.6 + 0.4 * Math.random());
    let prevY = -1;
    for (let x = 0; x < VIS_W; x++) {
      const v =
        Math.sin(x * 0.21 + t * 9) * 0.5 +
        Math.sin(x * 0.53 - t * 13) * 0.3 +
        Math.sin(x * 1.7 + t * 31) * 0.15 +
        (Math.random() - 0.5) * 0.12;
      const y = Math.max(0, Math.min(VIS_H - 1, Math.round(VIS_H / 2 + v * amp * (VIS_H / 2))));
      ctx.fillStyle = c.scope[Math.min(3, Math.abs(y - VIS_H / 2) >> 1)];
      // Connect to the previous sample so it reads as a line.
      const from = prevY < 0 ? y : prevY;
      const top = Math.min(from, y);
      const bottom = Math.max(from, y);
      ctx.fillRect(x, top, 1, Math.max(1, bottom - top));
      prevY = y;
    }
  }

  function frame(now: number) {
    requestAnimationFrame(frame);
    if (now - last < 1000 / FPS) return;
    last = now;
    const st = store.get();
    if (!st.track || st.stopped) {
      // Stopped: blank display.
      levels.fill(0);
      peaks.fill(0);
      grid();
      return;
    }
    if (st.paused) return; // Paused: freeze the last frame.
    t += 1 / FPS;
    if (st.visMode === 'bars') {
      stepBars();
      drawBars();
    } else {
      drawScope();
    }
  }

  grid();
  requestAnimationFrame(frame);

  canvas.addEventListener('dblclick', () => toggleBigVis(true));
  canvas.addEventListener('click', () => {
    const visMode = store.get().visMode === 'bars' ? 'scope' : 'bars';
    store.set({ visMode });
    persist('wa.visMode', visMode);
  });
}
