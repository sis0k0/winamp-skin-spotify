// Spectrum: big bars with falling peak caps and a mirrored reflection.

import { SPEC_BINS } from '../../eqBus';
import type { AudioFrame } from '../audioFrame';
import type { VisMode, VisPalette } from '../palette';

const BARS = 48;

export class SpectrumMode implements VisMode {
  readonly id = 'spectrum' as const;
  readonly context = '2d' as const;
  private ctx!: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private levels = new Float32Array(BARS);
  private peaks = new Float32Array(BARS);
  private hold = new Float32Array(BARS);
  private grad: CanvasGradient | null = null;
  private gradKey = '';

  start(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.gradKey = '';
  }

  render(f: AudioFrame, _t: number, dt: number, pal: VisPalette) {
    const { ctx, w, h } = this;
    const base = Math.round(h * 0.7);
    const maxH = base - h * 0.06;

    const key = `${pal.skinId}|${w}|${h}`;
    if (key !== this.gradKey) {
      this.gradKey = key;
      this.grad = ctx.createLinearGradient(0, base, 0, base - maxH);
      this.grad.addColorStop(0, pal.stops[0]);
      this.grad.addColorStop(0.55, pal.stops[1]);
      this.grad.addColorStop(1, pal.stops[2]);
    }

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    // Faint grid.
    ctx.fillStyle = pal.grid;
    for (let y = base; y > base - maxH; y -= Math.max(4, h / 40)) ctx.fillRect(0, y, w, 1);

    const slot = w / BARS;
    const barW = Math.max(1, slot * 0.72);
    const fall = dt * 0.9;
    for (let i = 0; i < BARS; i++) {
      // Resample 64 bins → 48 bars.
      const v = f.spec[Math.min(SPEC_BINS - 1, Math.floor((i / BARS) * SPEC_BINS))];
      this.levels[i] += (v - this.levels[i]) * (v > this.levels[i] ? 0.6 : 0.2);
      if (this.levels[i] >= this.peaks[i]) {
        this.peaks[i] = this.levels[i];
        this.hold[i] = 0.35;
      } else if (this.hold[i] > 0) {
        this.hold[i] -= dt;
      } else {
        this.peaks[i] = Math.max(0, this.peaks[i] - fall);
      }

      const x = i * slot + (slot - barW) / 2;
      const bh = this.levels[i] * maxH;
      ctx.fillStyle = this.grad!;
      ctx.fillRect(x, base - bh, barW, bh);

      // Reflection.
      ctx.globalAlpha = 0.22;
      ctx.fillRect(x, base + 2, barW, bh * 0.45);
      ctx.globalAlpha = 1;

      const py = base - this.peaks[i] * maxH - 3;
      ctx.fillStyle = pal.peak;
      ctx.fillRect(x, py, barW, Math.max(2, h / 150));
    }

    // Fade the reflection into the floor.
    const fade = ctx.createLinearGradient(0, base, 0, h);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(0.6, 'rgba(0,0,0,0.85)');
    fade.addColorStop(1, '#000');
    ctx.fillStyle = fade;
    ctx.fillRect(0, base + 1, w, h - base);
  }

  stop() {}
}
