// User-made skins. A custom skin is a small spec (a handful of colours plus a couple of
// style choices) that is expanded into a full built-in-style Skin palette, so every
// element (chrome, buttons, LCD, playlist, visualizers) follows it. Saved in localStorage.

import { registerSkin, vars, type Skin, type VisModeId } from './skins';

export type Finish = 'flat' | 'metal' | 'glossy';

export interface CustomSpec {
  id: string;
  name: string;
  chrome: string;
  buttons: string;
  accent: string;
  lcd: string;
  lcdBg: string;
  select: string;
  bar1: string;
  bar2: string;
  bar3: string;
  finish: Finish;
  visualizer: VisModeId;
}

export const PREVIEW_ID = 'custom:preview';
export const isCustomSkin = (id: string) => id.startsWith('custom:') && id !== PREVIEW_ID;
const KEY = 'wa.customSkins';

type RGB = [number, number, number];
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];

/** Normalise "#abc" / "#aabbcc" to "#aabbcc" (colour inputs need the long form). */
export function hex6(c: string, fallback = '#000000'): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return fallback;
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1];
  return `#${h.toLowerCase()}`;
}
const parse = (c: string): RGB => {
  const n = parseInt(hex6(c).slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const toHex = (c: RGB) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lum = ([r, g, b]: RGB) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

const FINISH = {
  // [chrome top, chrome bottom, highlight edge]: how far to push the body colour.
  flat: [0, 0, 0.18],
  metal: [0.08, 0.12, 0.3],
  glossy: [0.22, 0.22, 0.5],
} as const;

export function skinFromSpec(spec: CustomSpec): Skin {
  const chrome = parse(spec.chrome);
  const btn = parse(spec.buttons);
  const accent = parse(spec.accent);
  const lcd = parse(spec.lcd);
  const lcdBg = parse(spec.lcdBg);
  const dark = lum(chrome) < 0.5;
  const [top, bot, hi] = FINISH[spec.finish];
  const bars: [string, string, string] = [hex6(spec.bar1), hex6(spec.bar2), hex6(spec.bar3)];

  return {
    id: spec.id,
    name: spec.name || 'Custom',
    visualizer: spec.visualizer,
    swatch: [hex6(spec.chrome), hex6(spec.lcd), hex6(spec.accent)],
    vars: vars({
      pageBg: toHex(mix(chrome, BLACK, 0.75)),
      pageGlow: toHex(mix(chrome, BLACK, 0.55)),
      chrome: hex6(spec.chrome),
      chromeTop: toHex(mix(chrome, WHITE, top)),
      chromeBot: toHex(mix(chrome, BLACK, bot)),
      chromeHi: toHex(mix(chrome, WHITE, hi)),
      chromeLo: toHex(mix(chrome, BLACK, 0.4)),
      chromeDark: toHex(mix(chrome, BLACK, 0.7)),
      btn: hex6(spec.buttons),
      btnHi: toHex(mix(btn, WHITE, 0.45)),
      btnLo: toHex(mix(btn, BLACK, 0.4)),
      btnInk: lum(btn) > 0.5 ? '#1a1a22' : '#f0f0f4',
      tbtnTop: toHex(mix(btn, WHITE, spec.finish === 'flat' ? 0 : 0.15)),
      tbtnBot: toHex(mix(btn, BLACK, spec.finish === 'flat' ? 0 : 0.15)),
      titleOn: hex6(spec.accent),
      titleOnLo: toHex(mix(accent, BLACK, 0.55)),
      titleText: dark ? '#f4f4f8' : '#16161c',
      lcdOn: hex6(spec.lcd),
      lcdWarn: '#ff5040',
      lcdBg: hex6(spec.lcdBg),
      plSelect: hex6(spec.select),
      label: toHex(dark ? mix(chrome, WHITE, 0.6) : mix(chrome, BLACK, 0.6)),
      clutter: toHex(mix(chrome, WHITE, 0.4)),
      clutterDis: toHex(mix(chrome, BLACK, 0.2)),
      toggleOn: toHex(lum(lcd) > 0.6 ? mix(lcd, BLACK, 0.55) : lcd),
      ledOff: toHex(mix(chrome, BLACK, 0.3)),
      balEdge: toHex(mix(lcd, [255, 0, 0], 0.7)),
      balMid: hex6(spec.lcd),
      logoFill: hex6(spec.accent),
      logoStroke: toHex(mix(accent, BLACK, 0.6)),
    }),
    lcd: { on: hex6(spec.lcd), ghost: toHex(mix(lcd, lcdBg, 0.82)) },
    vis: {
      bars,
      bg: hex6(spec.lcdBg),
      peak: toHex(mix(parse(bars[2]), WHITE, 0.6)),
      grid: toHex(mix(lcdBg, WHITE, 0.09)),
      scope: [bars[2], bars[1], bars[1], bars[0]],
    },
  };
}

// ---- Storage ----

let specs: CustomSpec[] = [];
const listeners = new Set<() => void>();

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    specs = Array.isArray(raw) ? raw.filter((s) => s && typeof s.id === 'string' && s.id.startsWith('custom:')) : [];
  } catch {
    specs = [];
  }
  specs.forEach((s) => registerSkin(skinFromSpec(s)));
}
load();

function commit() {
  try {
    localStorage.setItem(KEY, JSON.stringify(specs));
  } catch {
    /* storage unavailable: skins last for this session only */
  }
  listeners.forEach((fn) => fn());
}

export const customSpecs = () => specs;
export const getSpec = (id: string) => specs.find((s) => s.id === id);
export const onCustomChange = (fn: () => void) => void listeners.add(fn);

export function saveSpec(spec: CustomSpec) {
  const i = specs.findIndex((s) => s.id === spec.id);
  if (i >= 0) specs[i] = spec;
  else specs.push(spec);
  registerSkin(skinFromSpec(spec));
  commit();
}

export function deleteSpec(id: string) {
  specs = specs.filter((s) => s.id !== id);
  commit();
}

export const newCustomId = () => `custom:${Date.now().toString(36)}`;
