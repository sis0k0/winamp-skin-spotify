// Colours for the big visualizers, taken from the current skin.

import { barGradient, getSkin, type VisModeId } from '../skins';
import type { AudioFrame } from './audioFrame';

export interface VisPalette {
  skinId: string;
  /** Changes whenever the colours change (use for caches; skinId can keep its value). */
  key: string;
  /** Bar colours bottom → top (3 stops). */
  stops: [string, string, string];
  peak: string;
  grid: string;
  /** Oscilloscope colours centre → edge. */
  scope: [string, string, string, string];
  lcd: string;
  accent: string;
  /** Expand the bar stops into n colours. */
  ramp(n: number): string[];
  /** RGB triples of the stops + accent, for pixel effects. */
  rgb: [number, number, number][];
}

const hex = (h: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  const n = m ? parseInt(m[1], 16) : 0xffffff;
  return [n >> 16, (n >> 8) & 255, n & 255];
};

let cached: VisPalette | null = null;
let cachedSkin: unknown = null;
let version = 0;

export function paletteFor(skinId: string): VisPalette {
  const skin = getSkin(skinId);
  // Keyed on the skin object: a classic skin's palette registers after its id is set.
  if (cached && cachedSkin === skin) return cached;
  cachedSkin = skin;
  const ramps = new Map<number, string[]>();
  const accent = skin.vars['--title-on'] ?? skin.lcd.on;
  cached = {
    skinId,
    key: `${skinId}#${++version}`,
    stops: skin.vis.bars,
    peak: skin.vis.peak,
    grid: skin.vis.grid,
    scope: skin.vis.scope,
    lcd: skin.lcd.on,
    accent,
    ramp(n) {
      if (!ramps.has(n)) ramps.set(n, barGradient(skin.vis.bars, n));
      return ramps.get(n)!;
    },
    rgb: [...skin.vis.bars.map(hex), hex(accent), hex(skin.lcd.on)],
  };
  return cached;
}

/** A visualization style. Canvas size is in device pixels. */
export interface VisMode {
  readonly id: VisModeId;
  readonly context: '2d' | 'webgl2';
  start(canvas: HTMLCanvasElement): Promise<void> | void;
  resize(w: number, h: number): void;
  render(f: AudioFrame, t: number, dt: number, pal: VisPalette): void;
  stop(): void;
}
