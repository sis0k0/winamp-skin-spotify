// Radial: a circular spectrum — bars radiate from a pulsing ring, mirrored all the way
// round, with the waveform drawn inside.

import { SPEC_BINS, WAVE_LEN } from '../../eqBus';
import type { AudioFrame } from '../audioFrame';
import type { VisMode, VisPalette } from '../palette';

const SPOKES = 128;

export class RadialMode implements VisMode {
  readonly id = 'radial' as const;
  readonly context = '2d' as const;
  private ctx!: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private levels = new Float32Array(SPOKES);
  private angle = 0;

  start(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  render(f: AudioFrame, _t: number, dt: number, pal: VisPalette) {
    const { ctx, w, h } = this;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const m = Math.min(w, h);
    const base = m * (0.2 + f.bass * 0.06 + f.beat * 0.03);
    const len = m * 0.28;
    this.angle += dt * (0.2 + f.mid * 0.6);
    const ramp = pal.ramp(32);

    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.5, ((Math.PI * 2 * base) / SPOKES) * 0.6);
    for (let s = 0; s < SPOKES; s++) {
      // Mirror: low frequencies at top and bottom, highs at the sides.
      const half = s < SPOKES / 2 ? s : SPOKES - 1 - s;
      const bin = Math.floor((half / (SPOKES / 2)) * SPEC_BINS * 0.85);
      const v = f.spec[bin];
      this.levels[s] += (v - this.levels[s]) * (v > this.levels[s] ? 0.6 : 0.2);
      const a = this.angle + (s / SPOKES) * Math.PI * 2;
      const r0 = base;
      const r1 = base + this.levels[s] * len + 1;
      ctx.strokeStyle = ramp[Math.min(31, Math.floor(this.levels[s] * 31))];
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }

    // Waveform ring inside.
    ctx.strokeStyle = pal.lcd;
    ctx.lineWidth = Math.max(1, m / 300);
    ctx.beginPath();
    for (let k = 0; k <= 128; k++) {
      const a = -this.angle * 1.5 + (k / 128) * Math.PI * 2;
      const v = (f.waveL[Math.floor((k / 128) * (WAVE_LEN - 1))] - 128) / 128;
      const r = base * (0.75 + v * 0.35);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Beat glow in the middle.
    if (f.beat > 0.05) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, base * 0.9);
      g.addColorStop(0, pal.accent);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = f.beat * 0.35;
      ctx.fillStyle = g;
      ctx.fillRect(cx - base, cy - base, base * 2, base * 2);
      ctx.globalAlpha = 1;
    }
  }

  stop() {}
}
