// Ridges: a scrolling ridgeline of recent spectra in perspective — each line hides
// the ones behind it, like the famous pulsar-plot album cover.

import { SPEC_BINS } from '../../eqBus';
import type { AudioFrame } from '../audioFrame';
import type { VisMode, VisPalette } from '../palette';

const LINES = 36;
const POINTS = 80;
const STEP_S = 0.07;

export class RidgesMode implements VisMode {
  readonly id = 'ridges' as const;
  readonly context = '2d' as const;
  private ctx!: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private history: Float32Array[] = [];
  private acc = 0;

  start(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    for (let i = 0; i < LINES; i++) this.history.push(new Float32Array(POINTS));
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  private snapshot(f: AudioFrame): Float32Array {
    const line = new Float32Array(POINTS);
    for (let p = 0; p < POINTS; p++) {
      // Mirror around the centre, with an envelope so the edges stay flat.
      const d = Math.abs(p - POINTS / 2) / (POINTS / 2);
      const v = f.spec[Math.min(SPEC_BINS - 1, Math.floor(d * SPEC_BINS * 0.75))];
      const env = Math.sin((p / (POINTS - 1)) * Math.PI) ** 2;
      line[p] = v * env * (0.85 + Math.random() * 0.3);
    }
    return line;
  }

  render(f: AudioFrame, _t: number, dt: number, pal: VisPalette) {
    const { ctx, w, h } = this;
    this.acc += dt;
    if (this.acc >= STEP_S && f.active) {
      this.acc = 0;
      this.history.pop();
      this.history.unshift(this.snapshot(f));
    }

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    const top = h * 0.12;
    const bottom = h * 0.92;
    const gap = (bottom - top) / LINES;
    const marginX = w * 0.18;
    const lineW = Math.max(1, h / 350);

    // Draw back (oldest, top) to front (newest, bottom); each fill hides what's behind.
    for (let li = LINES - 1; li >= 0; li--) {
      const line = this.history[li];
      const yBase = bottom - li * gap;
      const amp = gap * 7 * (1 - li / LINES / 2);
      ctx.beginPath();
      ctx.moveTo(marginX, yBase);
      for (let p = 0; p < POINTS; p++) {
        const x = marginX + (p / (POINTS - 1)) * (w - marginX * 2);
        ctx.lineTo(x, yBase - line[p] * amp);
      }
      ctx.lineTo(w - marginX, yBase);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.strokeStyle = li === 0 ? pal.accent : pal.lcd;
      ctx.globalAlpha = 1 - (li / LINES) * 0.7;
      ctx.lineWidth = lineW;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  stop() {}
}
