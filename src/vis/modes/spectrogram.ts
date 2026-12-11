// Spectrogram: a scrolling waterfall — time runs right to left, low frequencies at the
// bottom, loudness mapped to the skin's colours.

import { SPEC_BINS } from '../../eqBus';
import type { AudioFrame } from '../audioFrame';
import type { VisMode, VisPalette } from '../palette';

const COL_PX = 2;

export class SpectrogramMode implements VisMode {
  readonly id = 'spectrogram' as const;
  readonly context = '2d' as const;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private colors: string[] = [];
  private colorsKey = '';

  start(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, w, h);
  }

  render(f: AudioFrame, _t: number, _dt: number, pal: VisPalette) {
    if (!f.active) return;
    const { ctx, w, h } = this;
    if (this.colorsKey !== pal.skinId) {
      this.colorsKey = pal.skinId;
      // Black → skin ramp → white.
      this.colors = ['#000', ...pal.ramp(30), pal.peak];
    }
    const step = Math.max(COL_PX, Math.round(w / 300));
    // Scroll everything left.
    ctx.drawImage(this.canvas, step, 0, w - step, h, 0, 0, w - step, h);
    const cellH = h / SPEC_BINS;
    const n = this.colors.length - 1;
    for (let b = 0; b < SPEC_BINS; b++) {
      const v = f.spec[b];
      ctx.fillStyle = this.colors[Math.min(n, Math.floor(v * v * n * 1.2))];
      ctx.fillRect(w - step, h - (b + 1) * cellH, step, Math.ceil(cellH));
    }
  }

  stop() {}
}
