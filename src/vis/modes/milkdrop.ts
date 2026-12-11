// MilkDrop presets via butterchurn (WebGL2). Loaded lazily — this module and the
// library land in their own chunk.

import butterchurn, { type ButterchurnVisualizer } from 'butterchurn';
import presetPack from 'butterchurn-presets';
import { persist } from '../../state';
import type { AudioFrame } from '../audioFrame';
import type { VisMode, VisPalette } from '../palette';

interface MilkdropOptions {
  id: 'milkdrop' | 'milkdrop2';
  /** Only presets with MilkDrop 2 warp/composite shaders. */
  md2Only: boolean;
  /** Seconds between automatic preset changes. */
  cycleS: number;
  /** Seconds to blend between presets. */
  blendS: number;
  /** Cut instantly to a new preset on big beats, like MilkDrop's "hard cuts". */
  hardCuts: boolean;
  /** Per-vertex warp mesh resolution (higher = smoother warps). */
  mesh: [number, number];
}

const CLASSIC: MilkdropOptions = { id: 'milkdrop', md2Only: false, cycleS: 25, blendS: 2.7, hardCuts: false, mesh: [48, 36] };
/** The intense MilkDrop 2.0 experience: shader presets only, fast cycling, hard cuts. */
export const MILKDROP2: MilkdropOptions = { id: 'milkdrop2', md2Only: true, cycleS: 12, blendS: 1.2, hardCuts: true, mesh: [64, 48] };
const HARD_CUT_MIN_S = 5;

/** A preset uses MilkDrop 2 per-pixel shaders. */
const isMd2 = (p: object) => {
  const { warp, comp } = p as { warp?: string; comp?: string };
  return (warp?.trim().length ?? 0) > 40 || (comp?.trim().length ?? 0) > 40;
};

// Some CJS/UMD interop setups wrap the default export once more.
const unwrap = <T>(m: T): T => ((m as { default?: T }).default ?? m);

type Pack = { getPresets(): Record<string, object> };
/** Dig the preset pack out of a (possibly doubly wrapped) CJS/UMD module namespace. */
function findPack(mod: unknown): Pack {
  let m = mod as { default?: unknown; getPresets?: unknown };
  for (let i = 0; i < 3 && typeof m.getPresets !== 'function' && m.default; i++) m = m.default as typeof m;
  return m as Pack;
}

export interface MilkdropControls {
  next(): void;
  prev(): void;
  random(): void;
  setLocked(locked: boolean): void;
  /** Called with the preset name whenever it changes. */
  onPreset: ((name: string) => void) | null;
}

export class MilkdropMode implements VisMode, MilkdropControls {
  readonly id: MilkdropOptions['id'];
  private opts: MilkdropOptions;

  constructor(opts: MilkdropOptions = CLASSIC) {
    this.opts = opts;
    this.id = opts.id;
  }

  /** Sorted names of the presets this mode uses. */
  private pick() {
    return Object.keys(this.presets)
      .filter((n) => !this.opts.md2Only || isMd2(this.presets[n]))
      .sort((a, b) => a.localeCompare(b));
  }
  readonly context = 'webgl2' as const;
  onPreset: ((name: string) => void) | null = null;

  private viz: ButterchurnVisualizer | null = null;
  private audioCtx: AudioContext | null = null;
  private names: string[] = [];
  private presets: Record<string, object> = {};
  private index = 0;
  private history: number[] = [];
  private lastSwitch = 0;
  private locked = false;
  private now = 0;
  private skinId = '';

  start(canvas: HTMLCanvasElement) {
    this.presets = unwrap(presetPack).getPresets();
    this.names = this.pick();
    this.loadExtraPacks();
    // Only used for its sample rate; we feed audio data ourselves.
    this.audioCtx = new AudioContext();
    this.viz = unwrap(butterchurn).createVisualizer(this.audioCtx, canvas, {
      width: canvas.width,
      height: canvas.height,
      pixelRatio: 1,
      textureRatio: 1,
      meshWidth: this.opts.mesh[0],
      meshHeight: this.opts.mesh[1],
    });
  }

  /** ~355 more presets, fetched in the background so the first one shows quickly. */
  private async loadExtraPacks() {
    try {
      const packs = await Promise.all([
        import('butterchurn-presets/lib/butterchurnPresetsExtra.min.js'),
        import('butterchurn-presets/lib/butterchurnPresetsExtra2.min.js'),
        import('butterchurn-presets/lib/butterchurnPresetsMD1.min.js'),
      ]);
      if (!this.viz) return;
      const current = this.names[this.index];
      for (const p of packs) Object.assign(this.presets, findPack(p).getPresets());
      this.names = this.pick();
      this.index = Math.max(0, this.names.indexOf(current));
      this.history = [this.index];
      this.onCount?.(this.names.length);
      const restore = this.pendingSaved ? this.names.indexOf(this.pendingSaved) : -1;
      this.pendingSaved = null;
      if (restore >= 0) this.load(restore);
    } catch (err) {
      console.warn('Extra MilkDrop presets failed to load', err);
    }
  }

  /** Called when the number of available presets changes. */
  onCount: ((n: number) => void) | null = null;

  resize(w: number, h: number) {
    this.viz?.setRendererSize(w, h);
  }

  private load(i: number, blend = this.opts.blendS, remember = true) {
    if (!this.viz || !this.names.length) return;
    this.index = ((i % this.names.length) + this.names.length) % this.names.length;
    if (remember) this.history.push(this.index);
    if (this.history.length > 50) this.history.shift();
    const name = this.names[this.index];
    this.viz.loadPreset(this.presets[name], blend);
    this.lastSwitch = this.now;
    if (this.skinId) persist(`wa.${this.id}.${this.skinId}`, name);
    this.onPreset?.(name);
  }

  next() {
    this.load(this.index + 1);
  }
  prev() {
    this.history.pop();
    const back = this.history.pop();
    this.load(back ?? this.index - 1);
  }
  random() {
    this.load(Math.floor(Math.random() * this.names.length));
  }
  setLocked(locked: boolean) {
    this.locked = locked;
    this.lastSwitch = this.now;
  }

  private ensurePresetFor(skinId: string) {
    if (skinId === this.skinId) return;
    this.skinId = skinId;
    let saved: string | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(`wa.${this.id}.${skinId}`) ?? 'null');
    } catch {
      /* ignore */
    }
    const i = saved ? this.names.indexOf(saved) : -1;
    // A saved preset from an extra pack may not be loaded yet; restore it when it is.
    this.pendingSaved = i < 0 ? saved : null;
    this.load(i >= 0 ? i : Math.floor(Math.random() * this.names.length), 0);
  }
  private pendingSaved: string | null = null;

  render(f: AudioFrame, t: number, _dt: number, pal: VisPalette) {
    if (!this.viz) return;
    this.now = t;
    this.ensurePresetFor(pal.skinId);
    if (!this.locked) {
      if (this.opts.hardCuts && f.beat > 0.99 && f.bass > 0.5 && t - this.lastSwitch > HARD_CUT_MIN_S) {
        this.load(Math.floor(Math.random() * this.names.length), 0);
      } else if (t - this.lastSwitch > this.opts.cycleS) {
        this.random();
      }
    }
    this.viz.render({ audioLevels: { timeByteArray: f.waveL, timeByteArrayL: f.waveL, timeByteArrayR: f.waveR } });
  }

  stop() {
    this.viz = null;
    this.audioCtx?.close();
    this.audioCtx = null;
  }
}
