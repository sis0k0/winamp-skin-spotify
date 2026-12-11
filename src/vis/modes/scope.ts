// Scope: the classic oscilloscope, big — a dotted line coloured by amplitude, with trails.

import { WAVE_LEN } from '../../eqBus';
import type { AudioFrame } from '../audioFrame';
import type { VisMode, VisPalette } from '../palette';

export class ScopeMode implements VisMode {
  readonly id = 'scope' as const;
  readonly context = '2d' as const;
  private ctx!: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;

  start(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, w, h);
  }

  render(f: AudioFrame, _t: number, _dt: number, pal: VisPalette) {
    const { ctx, w, h } = this;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(0, 0, w, h);

    // Chunky "pixels", like the tiny original scaled up.
    const px = Math.max(2, Math.round(Math.min(w, h) / 120));
    const cols = Math.floor(w / px);
    const mid = h / 2;
    const amp = h * 0.45;
    let prevY = -1;
    for (let c = 0; c < cols; c++) {
      const i = Math.floor((c / cols) * (WAVE_LEN - 1));
      const v = (f.waveL[i] - 128) / 128;
      const y = Math.round((mid + v * amp) / px) * px;
      const dist = Math.min(3, Math.floor(Math.abs(v) * 6));
      ctx.fillStyle = pal.scope[dist];
      const from = prevY < 0 ? y : prevY;
      const top = Math.min(from, y);
      ctx.fillRect(c * px, top, px, Math.max(px, Math.abs(from - y)));
      prevY = y;
    }
  }

  stop() {}
}
