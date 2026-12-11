// Tunnel: a starfield flying into rings whose outline follows the waveform.

import { WAVE_LEN } from '../../eqBus';
import type { AudioFrame } from '../audioFrame';
import type { VisMode, VisPalette } from '../palette';

const STARS = 320;
const RING_GAP = 0.35;
const RING_SEGMENTS = 96;
const NEAR = 0.05;
const FAR = 4;

interface Star {
  x: number;
  y: number;
  z: number;
  pz: number;
}

export class TunnelMode implements VisMode {
  readonly id = 'tunnel' as const;
  readonly context = '2d' as const;
  private ctx!: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private stars: Star[] = [];
  private rings: { z: number; hue: number }[] = [];
  private travel = 0;
  private colorIdx = 0;

  start(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    for (let i = 0; i < STARS; i++) this.stars.push(this.spawn(Math.random() * FAR));
    for (let z = RING_GAP; z < FAR; z += RING_GAP) this.rings.push({ z, hue: this.colorIdx++ });
  }

  private spawn(z = FAR): Star {
    const a = Math.random() * Math.PI * 2;
    const r = 0.15 + Math.random() * 1.2;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, z, pz: z };
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, w, h);
  }

  render(f: AudioFrame, t: number, dt: number, pal: VisPalette) {
    const { ctx, w, h } = this;
    const cx = w / 2 + Math.sin(t * 0.5) * w * 0.04;
    const cy = h / 2 + Math.cos(t * 0.37) * h * 0.04;
    const scale = Math.min(w, h) * 0.5;
    const speed = (f.active ? 0.35 + f.bass * 2.6 : 0.05) * dt;
    this.travel += speed;

    ctx.fillStyle = `rgba(0, 0, 0, ${0.28 - f.bass * 0.12})`;
    ctx.fillRect(0, 0, w, h);

    // Stars as streaks.
    ctx.lineCap = 'round';
    for (const s of this.stars) {
      s.pz = s.z;
      s.z -= speed * 1.6;
      if (s.z <= NEAR) {
        Object.assign(s, this.spawn());
        continue;
      }
      const x = cx + (s.x / s.z) * scale;
      const y = cy + (s.y / s.z) * scale;
      const px = cx + (s.x / s.pz) * scale;
      const py = cy + (s.y / s.pz) * scale;
      const near = 1 - s.z / FAR;
      ctx.strokeStyle = pal.peak;
      ctx.globalAlpha = Math.min(1, near * 1.2);
      ctx.lineWidth = Math.max(1, near * 2.5 * (h / 400));
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(x, y);
      ctx.stroke();
    }

    // Rings, far to near, outline distorted by the waveform.
    const colors = [pal.stops[0], pal.stops[1], pal.stops[2], pal.accent, pal.lcd];
    const pulse = 1 + f.beat * 0.18;
    for (const ring of this.rings) {
      ring.z -= speed;
      if (ring.z <= NEAR) {
        ring.z += FAR - NEAR;
        ring.hue = this.colorIdx++;
      }
    }
    this.rings.sort((a, b) => b.z - a.z);
    ctx.globalCompositeOperation = 'lighter';
    for (const ring of this.rings) {
      const r = (0.9 / ring.z) * scale * pulse;
      if (r > Math.max(w, h) * 1.5) continue;
      const near = 1 - ring.z / FAR;
      ctx.strokeStyle = colors[ring.hue % colors.length];
      ctx.globalAlpha = near * 0.85;
      ctx.lineWidth = Math.max(1, near * 3 * (h / 400));
      ctx.beginPath();
      for (let k = 0; k <= RING_SEGMENTS; k++) {
        const a = (k / RING_SEGMENTS) * Math.PI * 2 + t * 0.2;
        const sample = f.waveL[Math.floor((k / RING_SEGMENTS) * (WAVE_LEN - 1))];
        const rr = r * (1 + ((sample - 128) / 128) * 0.25 * near);
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr * 0.85;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  stop() {}
}
