// Plasma: classic demoscene sine plasma at low resolution, upscaled pixelated,
// with a palette built from the skin's colours.

import type { AudioFrame } from '../audioFrame';
import type { VisMode, VisPalette } from '../palette';

const MAX_W = 200;

export class PlasmaMode implements VisMode {
  readonly id = 'plasma' as const;
  readonly context = '2d' as const;
  private ctx!: CanvasRenderingContext2D;
  private buf = document.createElement('canvas');
  private bctx = this.buf.getContext('2d')!;
  private img: ImageData | null = null;
  private w = 0;
  private h = 0;
  private lut = new Uint8ClampedArray(256 * 3);
  private lutKey = '';
  private phase = 0;
  private shift = 0;

  start(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    const bw = Math.min(MAX_W, Math.max(40, Math.round(w / 4)));
    const bh = Math.max(30, Math.round((bw * h) / w));
    this.buf.width = bw;
    this.buf.height = bh;
    this.img = this.bctx.createImageData(bw, bh);
  }

  private buildLut(pal: VisPalette) {
    if (this.lutKey === pal.skinId) return;
    this.lutKey = pal.skinId;
    // Loop through the skin colours with black dips for contrast.
    const stops = [[0, 0, 0], ...pal.rgb, [0, 0, 0]];
    for (let i = 0; i < 256; i++) {
      const p = (i / 256) * (stops.length - 1);
      const a = stops[Math.floor(p)];
      const b = stops[Math.min(stops.length - 1, Math.floor(p) + 1)];
      const k = p - Math.floor(p);
      const s = k * k * (3 - 2 * k);
      for (let c = 0; c < 3; c++) this.lut[i * 3 + c] = a[c] + (b[c] - a[c]) * s;
    }
  }

  render(f: AudioFrame, _t: number, dt: number, pal: VisPalette) {
    if (!this.img) return;
    this.buildLut(pal);
    const { width: bw, height: bh, data } = this.img;
    const speed = f.active ? 0.6 + f.mid * 2.5 : 0.15;
    this.phase += dt * speed;
    this.shift += dt * (20 + f.treb * 160 + f.beat * 120);
    const t = this.phase;
    const zoom = 0.06 + f.bass * 0.03;
    const bright = 0.55 + Math.min(0.6, f.bass * 0.9 + f.beat * 0.3);

    let o = 0;
    for (let y = 0; y < bh; y++) {
      const yy = y - bh / 2;
      for (let x = 0; x < bw; x++) {
        const xx = x - bw / 2;
        const v =
          Math.sin(x * zoom + t) +
          Math.sin(y * zoom * 1.3 + t * 1.3) +
          Math.sin((x + y) * zoom * 0.7 + t * 0.7) +
          Math.sin(Math.sqrt(xx * xx + yy * yy) * zoom * 1.6 - t * 1.9);
        const idx = (((v + 4) * 32 + this.shift) & 255) * 3;
        data[o++] = this.lut[idx] * bright;
        data[o++] = this.lut[idx + 1] * bright;
        data[o++] = this.lut[idx + 2] * bright;
        data[o++] = 255;
      }
    }
    this.bctx.putImageData(this.img, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(this.buf, 0, 0, this.w, this.h);
  }

  stop() {}
}
