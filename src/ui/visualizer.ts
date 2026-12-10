// Procedural visualizer. Spotify's audio is DRM-protected and its audio-analysis
// API is deprecated, so this is a convincing fake: smoothed noise with a
// pseudo-beat, animated only while music is actually playing.

import { persist, store } from '../state';

export const VIS_W = 76;
export const VIS_H = 16;
const BARS = 19; // 3px bar + 1px gap
const FPS = 30;

// Bar colours from bottom (index 0) to top, green → yellow → red.
const BAR_COLORS = [
  '#18a018', '#20b020', '#30c020', '#40d020', '#58d818', '#78e010', '#98e010', '#b8e000',
  '#d0d800', '#e0c000', '#e8a800', '#f09000', '#f07000', '#f05000', '#e83018', '#e01818',
];
const PEAK_COLOR = '#c8c8d8';
const GRID_COLOR = '#18181f';
const SCOPE_COLORS = ['#ffe070', '#f0c040', '#e09830', '#c86820'];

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
    ctx.fillStyle = GRID_COLOR;
    for (let y = 1; y < VIS_H; y += 2) for (let x = 1; x < VIS_W; x += 2) ctx.fillRect(x, y, 1, 1);
  }

  function stepBars() {
    const beatPhase = (t * 2.1) % 1; // ~126 bpm
    const beat = Math.max(0, 1 - beatPhase * 4); // short decay after each beat
    for (let i = 0; i < BARS; i++) {
      const bias = 1 - (i / BARS) * 0.55; // lows are louder
      if (Math.random() < 0.18 || Math.abs(targets[i] - levels[i]) < 0.04) {
        targets[i] = Math.random() ** 1.4 * bias;
      }
      const kick = i < 6 ? beat * (0.9 - i * 0.12) : beat * 0.15;
      const goal = Math.min(1, targets[i] * 0.85 + kick);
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
    grid();
    for (let i = 0; i < BARS; i++) {
      const x = i * 4;
      const h = Math.round(levels[i] * VIS_H);
      for (let row = 0; row < h; row++) {
        ctx.fillStyle = BAR_COLORS[row];
        ctx.fillRect(x, VIS_H - 1 - row, 3, 1);
      }
      const py = VIS_H - 1 - Math.min(VIS_H - 1, Math.round(peaks[i] * VIS_H));
      if (peaks[i] > 0.02) {
        ctx.fillStyle = PEAK_COLOR;
        ctx.fillRect(x, py, 3, 1);
      }
    }
  }

  function drawScope() {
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
      ctx.fillStyle = SCOPE_COLORS[Math.min(3, Math.abs(y - VIS_H / 2) >> 1)];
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

  canvas.addEventListener('click', () => {
    const visMode = store.get().visMode === 'bars' ? 'scope' : 'bars';
    store.set({ visMode });
    persist('wa.visMode', visMode);
  });
}
