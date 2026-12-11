// Waves: layered glowing oscilloscope ribbons with trails.

import { WAVE_LEN } from '../../eqBus';
import type { AudioFrame } from '../audioFrame';
import type { VisMode, VisPalette } from '../palette';

const POINTS = 192;

export class WavesMode implements VisMode {
  readonly id = 'waves' as const;
  readonly context = '2d' as const;
  private ctx!: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private ripples: { r: number; a: number }[] = [];

  start(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, w, h);
  }

  render(f: AudioFrame, t: number, dt: number, pal: VisPalette) {
    const { ctx, w, h } = this;
    const unit = Math.max(1, h / 300);

    // Trails: fade the previous frame instead of clearing it.
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    ctx.fillStyle = `rgba(0, 0, 0, ${0.16 + f.treb * 0.1})`;
    ctx.fillRect(0, 0, w, h);

    if (f.beat > 0.95) this.ripples.push({ r: 0, a: 0.6 });
    ctx.globalCompositeOperation = 'lighter';
    for (const rp of this.ripples) {
      rp.r += dt * Math.max(w, h) * 0.9;
      rp.a -= dt * 0.8;
      ctx.strokeStyle = pal.accent;
      ctx.globalAlpha = Math.max(0, rp.a) * 0.5;
      ctx.lineWidth = 2 * unit;
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2, rp.r, rp.r * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    this.ripples = this.ripples.filter((r) => r.a > 0);
    ctx.globalAlpha = 1;

    const layers = [
      { data: f.waveL, color: pal.lcd, shift: 0, amp: 1 },
      { data: f.waveR, color: pal.accent, shift: 90, amp: 0.85 },
      { data: f.waveL, color: pal.stops[2], shift: 260, amp: 0.6 },
      { data: f.waveR, color: pal.peak, shift: 520, amp: 0.4 },
    ];
    const amp = h * 0.32 * (0.55 + f.bass * 0.9);
    layers.forEach((layer, li) => {
      const yMid = h / 2 + Math.sin(t * 0.7 + li * 1.7) * h * 0.08 * (li ? 1 : 0.3);
      ctx.strokeStyle = layer.color;
      ctx.shadowColor = layer.color;
      ctx.shadowBlur = (10 + f.bass * 20) * unit;
      ctx.lineWidth = (1.2 + f.bass * 3.5 - li * 0.3) * unit;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      let prevX = 0;
      let prevY = yMid;
      for (let p = 0; p <= POINTS; p++) {
        const i = Math.floor((p / POINTS) * (WAVE_LEN - 1) + layer.shift) % WAVE_LEN;
        // Light smoothing over neighbouring samples.
        const s = (layer.data[i] + layer.data[(i + 1) % WAVE_LEN] + layer.data[(i + 2) % WAVE_LEN]) / 3;
        const x = (p / POINTS) * w;
        // Taper the ends so ribbons float rather than hit the edges.
        const taper = Math.sin((p / POINTS) * Math.PI);
        const y = yMid + ((s - 128) / 128) * amp * layer.amp * taper;
        if (p === 0) ctx.moveTo(x, y);
        else ctx.quadraticCurveTo(prevX, prevY, (prevX + x) / 2, (prevY + y) / 2);
        prevX = x;
        prevY = y;
      }
      ctx.stroke();
    });
    ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'source-over';
  }

  stop() {}
}
