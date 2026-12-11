// Lissajous: stereo vectorscope — left vs right plotted as X/Y, glowing with trails.

import { WAVE_LEN } from '../../eqBus';
import type { AudioFrame } from '../audioFrame';
import type { VisMode, VisPalette } from '../palette';

export class LissajousMode implements VisMode {
  readonly id = 'lissajous' as const;
  readonly context = '2d' as const;
  private ctx!: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private spin = 0;

  start(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, w, h);
  }

  render(f: AudioFrame, _t: number, dt: number, pal: VisPalette) {
    const { ctx, w, h } = this;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(0, 0, w, h);

    this.spin += dt * (0.15 + f.mid * 0.8);
    const size = Math.min(w, h) * (0.42 + f.beat * 0.08);
    // Rotate 45° so mono content is a vertical line, as on a real vectorscope.
    const rot = Math.PI / 4 + this.spin;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const cx = w / 2;
    const cy = h / 2;
    const dot = Math.max(1, Math.min(w, h) / 260);

    ctx.globalCompositeOperation = 'lighter';
    const colors = [pal.lcd, pal.accent, pal.stops[2]];
    for (let i = 0; i < WAVE_LEN; i += 2) {
      const l = (f.waveL[i] - 128) / 128;
      const r = (f.waveR[i] - 128) / 128;
      // Stretch quiet signals so the figure stays visible.
      const k = 1.6;
      const x = cx + (l * cos - r * sin) * size * k;
      const y = cy + (l * sin + r * cos) * size * k;
      ctx.fillStyle = colors[i % 3];
      ctx.globalAlpha = 0.55;
      ctx.fillRect(x, y, dot * 1.6, dot * 1.6);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  stop() {}
}
