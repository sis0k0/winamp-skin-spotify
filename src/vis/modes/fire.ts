// Fire: the demoscene fire effect, fed from the bottom by the spectrum. Rendered at
// low resolution and upscaled pixelated; palette runs black → skin colours → white.

import { SPEC_BINS } from '../../eqBus';
import type { AudioFrame } from '../audioFrame';
import type { VisMode, VisPalette } from '../palette';

const MAX_W = 160;

export class FireMode implements VisMode {
  readonly id = 'fire' as const;
  readonly context = '2d' as const;
  private ctx!: CanvasRenderingContext2D;
  private buf = document.createElement('canvas');
  private bctx = this.buf.getContext('2d')!;
  private img: ImageData | null = null;
  private heat = new Uint8Array(0);
  private bw = 0;
  private bh = 0;
  private w = 0;
  private h = 0;
  private lut = new Uint8ClampedArray(256 * 3);
  private lutKey = '';

  start(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.bw = Math.min(MAX_W, Math.max(40, Math.round(w / 4)));
    this.bh = Math.max(30, Math.round((this.bw * h) / w));
    this.buf.width = this.bw;
    this.buf.height = this.bh;
    this.img = this.bctx.createImageData(this.bw, this.bh);
    this.heat = new Uint8Array(this.bw * this.bh);
  }

  private buildLut(pal: VisPalette) {
    if (this.lutKey === pal.skinId) return;
    this.lutKey = pal.skinId;
    // Low heat stays black so cooling embers vanish instead of leaving a haze.
    const stops: [number, number, number][] = [[0, 0, 0], [0, 0, 0], pal.rgb[0], pal.rgb[1], pal.rgb[2], [255, 255, 255]];
    const at = [0, 0.18, 0.4, 0.62, 0.85, 1];
    for (let i = 0; i < 256; i++) {
      const p = i / 255;
      let k = 0;
      while (k < at.length - 2 && p > at[k + 1]) k++;
      const s = (p - at[k]) / (at[k + 1] - at[k]);
      for (let c = 0; c < 3; c++) this.lut[i * 3 + c] = stops[k][c] + (stops[k + 1][c] - stops[k][c]) * s;
    }
  }

  render(f: AudioFrame, _t: number, _dt: number, pal: VisPalette) {
    if (!this.img) return;
    this.buildLut(pal);
    const { bw, bh, heat } = this;

    // Seed the bottom two rows from the spectrum (mirrored so bass is in the middle).
    for (let x = 0; x < bw; x++) {
      const d = Math.abs(x - bw / 2) / (bw / 2);
      const v = f.active ? f.spec[Math.min(SPEC_BINS - 1, Math.floor(d * SPEC_BINS * 0.8))] : 0;
      // Random hot/cold spots make separate, flickering tongues of flame.
      const flicker = Math.random() < 0.55 ? 1 : 0.25;
      const seed = Math.min(255, (Math.sqrt(v) * 420 + f.beat * 80) * flicker);
      heat[(bh - 1) * bw + x] = seed;
      heat[(bh - 2) * bw + x] = seed * 0.9;
    }
    // Propagate upward: average of the pixels below, minus cooling.
    // Gentle cooling so flames climb most of the way up (higher with more bass).
    const cool = 255 / (bh * (0.8 + f.bass * 0.6));
    for (let y = 0; y < bh - 2; y++) {
      for (let x = 0; x < bw; x++) {
        const below = (y + 1) * bw;
        const below2 = (y + 2) * bw;
        const sum =
          heat[below + ((x - 1 + bw) % bw)] + heat[below + x] + heat[below + ((x + 1) % bw)] + heat[below2 + x];
        heat[y * bw + x] = Math.max(0, sum / 4 - cool * Math.random() * 1.2);
      }
    }

    const data = this.img.data;
    for (let i = 0, o = 0; i < heat.length; i++) {
      const idx = heat[i] * 3;
      data[o++] = this.lut[idx];
      data[o++] = this.lut[idx + 1];
      data[o++] = this.lut[idx + 2];
      data[o++] = 255;
    }
    this.bctx.putImageData(this.img, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(this.buf, 0, 0, this.w, this.h);
  }

  stop() {}
}
