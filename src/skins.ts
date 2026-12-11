// Skin definitions. Every skin is pure data: a set of CSS custom properties for the
// chrome, plus the colours the canvas-drawn parts (LCD digits, visualizer) need.
// All original colour schemes; no third-party skin assets.

export type VisModeId =
  | 'milkdrop'
  | 'waves'
  | 'spectrum'
  | 'tunnel'
  | 'plasma'
  | 'scope'
  | 'lissajous'
  | 'radial'
  | 'fire'
  | 'ridges'
  | 'spectrogram'
  | 'milkdrop2'
  | 'hyperspace'
  | 'fractal';

export interface Skin {
  id: string;
  /** Default style for the big visualization window ("AUTO"). */
  visualizer: VisModeId;
  name: string;
  /** Colours shown in the selector swatch (gradient, left to right). */
  swatch: string[];
  /** CSS custom properties applied to :root. */
  vars: Record<string, string>;
  /** Canvas colours. */
  lcd: { on: string; ghost: string };
  vis: {
    /** Bar colour stops from bottom to top; interpolated over the bar height. */
    bars: [string, string, string];
    peak: string;
    grid: string;
    /** Visualizer background (classic skins: viscolor.txt colour 0). Defaults to black. */
    bg?: string;
    /** Oscilloscope colours from centre outwards (4 steps). */
    scope: [string, string, string, string];
  };
}

export interface Palette {
  pageBg: string; pageGlow: string;
  chrome: string; chromeTop: string; chromeBot: string; chromeHi: string; chromeLo: string; chromeDark: string;
  btn: string; btnHi: string; btnLo: string; btnInk: string; tbtnTop: string; tbtnBot: string;
  titleOn: string; titleOnLo: string; titleText: string;
  lcdOn: string; lcdWarn: string; lcdBg?: string;
  plSelect: string; plCurrent?: string;
  label: string; clutter: string; clutterDis: string;
  toggleOn: string; ledOff: string;
  balEdge: string; balMid: string;
  logoFill: string; logoStroke: string;
}

function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export function vars(p: Palette): Record<string, string> {
  return {
    '--page-bg': p.pageBg,
    '--page-glow': p.pageGlow,
    '--chrome': p.chrome,
    '--chrome-top': p.chromeTop,
    '--chrome-bot': p.chromeBot,
    '--chrome-hi': p.chromeHi,
    '--chrome-lo': p.chromeLo,
    '--chrome-dark': p.chromeDark,
    '--btn': p.btn,
    '--btn-hi': p.btnHi,
    '--btn-lo': p.btnLo,
    '--btn-ink': p.btnInk,
    '--tbtn-top': p.tbtnTop,
    '--tbtn-bot': p.tbtnBot,
    '--title-on': p.titleOn,
    '--title-on-lo': p.titleOnLo,
    '--title-text': p.titleText,
    '--lcd-bg': p.lcdBg ?? '#000',
    '--lcd-on': p.lcdOn,
    '--lcd-glow': rgba(p.lcdOn, 0.6),
    '--lcd-warn': p.lcdWarn,
    '--pl-bg': p.lcdBg ?? '#000',
    '--pl-text': p.lcdOn,
    '--pl-current': p.plCurrent ?? '#fff',
    '--pl-select': p.plSelect,
    '--label': p.label,
    '--clutter': p.clutter,
    '--clutter-dis': p.clutterDis,
    '--toggle-on': p.toggleOn,
    '--led-off': p.ledOff,
    '--bal-edge': p.balEdge,
    '--bal-mid': p.balMid,
    '--logo-fill': p.logoFill,
    '--logo-stroke': p.logoStroke,
  };
}

export const SKINS: Skin[] = [
  {
    id: 'classic',
    visualizer: 'milkdrop',
    name: 'Classic',
    swatch: ['#3a3a4c', '#00e000', '#e8c050'],
    vars: vars({
      pageBg: '#15151c', pageGlow: '#22222e',
      chrome: '#3a3a4c', chromeTop: '#44445a', chromeBot: '#30303f',
      chromeHi: '#5a5a72', chromeLo: '#20202c', chromeDark: '#101018',
      btn: '#b8b8c4', btnHi: '#e8e8f0', btnLo: '#6c6c7c', btnInk: '#2a2a36',
      tbtnTop: '#d0d0da', tbtnBot: '#a0a0ae',
      titleOn: '#e8c050', titleOnLo: '#7a5a10', titleText: '#fff8d8',
      lcdOn: '#00e000', lcdWarn: '#ff5040', plSelect: '#1a2a9a',
      label: '#a8a8bc', clutter: '#8a8aa0', clutterDis: '#4a4a5a',
      toggleOn: '#0a5a0a', ledOff: '#3a4a3a',
      balEdge: '#a03020', balMid: '#2a8a20',
      logoFill: '#f0c020', logoStroke: '#5a3a00',
    }),
    lcd: { on: '#00e000', ghost: '#0b2a0b' },
    vis: {
      bars: ['#18a018', '#e0c000', '#e01818'],
      peak: '#c8c8d8', grid: '#18181f',
      scope: ['#ffe070', '#f0c040', '#e09830', '#c86820'],
    },
  },
  {
    id: 'ocean',
    visualizer: 'waves',
    name: 'Ocean',
    swatch: ['#1c3a5e', '#00d8ff', '#e8f4ff'],
    vars: vars({
      pageBg: '#08121e', pageGlow: '#10263c',
      chrome: '#1c3a5e', chromeTop: '#2a4c78', chromeBot: '#162e4c',
      chromeHi: '#4a78a8', chromeLo: '#0e2036', chromeDark: '#06101c',
      btn: '#aac4de', btnHi: '#e4f2ff', btnLo: '#5a7898', btnInk: '#0e2036',
      tbtnTop: '#c4dcf2', tbtnBot: '#88a8c8',
      titleOn: '#38c8f0', titleOnLo: '#0c5878', titleText: '#e8faff',
      lcdOn: '#00d8ff', lcdWarn: '#ff6a58', plSelect: '#0c5a8a',
      label: '#8cb0d4', clutter: '#7aa0c8', clutterDis: '#34506e',
      toggleOn: '#00506a', ledOff: '#2a4258',
      balEdge: '#2a5aa8', balMid: '#20a8b8',
      logoFill: '#38d0ff', logoStroke: '#06324a',
    }),
    lcd: { on: '#00d8ff', ghost: '#022a36' },
    vis: {
      bars: ['#0a5ac8', '#00d8ff', '#e8faff'],
      peak: '#ffffff', grid: '#0a1a28',
      scope: ['#e8faff', '#70e4ff', '#20b0e8', '#1070c0'],
    },
  },
  {
    id: 'sunset',
    visualizer: 'plasma',
    name: 'Sunset',
    swatch: ['#5a2a6e', '#ff5a9a', '#ffb040'],
    vars: vars({
      pageBg: '#1a0c24', pageGlow: '#341846',
      chrome: '#5a2a6e', chromeTop: '#6e3886', chromeBot: '#48205a',
      chromeHi: '#9a5cb4', chromeLo: '#321442', chromeDark: '#1a0824',
      btn: '#dcb4d8', btnHi: '#fff0fa', btnLo: '#8a5c88', btnInk: '#3a1448',
      tbtnTop: '#efc8e4', tbtnBot: '#b88cb4',
      titleOn: '#ff9a40', titleOnLo: '#8a3a18', titleText: '#fff0e0',
      lcdOn: '#ffa030', lcdWarn: '#ff4a6a', plSelect: '#a02a6a',
      label: '#d4a4d0', clutter: '#c490c4', clutterDis: '#6a3e78',
      toggleOn: '#8a3a00', ledOff: '#5a3a5a',
      balEdge: '#d0306a', balMid: '#e89a28',
      logoFill: '#ff7ab0', logoStroke: '#5a1448',
    }),
    lcd: { on: '#ffa030', ghost: '#341a06' },
    vis: {
      bars: ['#8a2ad0', '#ff4a9a', '#ffd040'],
      peak: '#fff0d8', grid: '#241030',
      scope: ['#fff0a0', '#ffc050', '#ff7a50', '#d03a8a'],
    },
  },
  {
    id: 'amber',
    visualizer: 'spectrum',
    name: 'Amber CRT',
    swatch: ['#3a2a1a', '#ffb000', '#ffe8a0'],
    vars: vars({
      pageBg: '#120c06', pageGlow: '#2a1c0e',
      chrome: '#3a2a1a', chromeTop: '#4a3822', chromeBot: '#2e2014',
      chromeHi: '#6e5434', chromeLo: '#221608', chromeDark: '#100a04',
      btn: '#c4aa80', btnHi: '#f2e2bc', btnLo: '#7a6038', btnInk: '#2a1c0a',
      tbtnTop: '#d8c094', tbtnBot: '#a88c5c',
      titleOn: '#ffb000', titleOnLo: '#6a4600', titleText: '#fff0c0',
      lcdOn: '#ffb000', lcdWarn: '#ff4a2a', plSelect: '#6a3a0a',
      label: '#b89c6c', clutter: '#a88c5c', clutterDis: '#5a4628',
      toggleOn: '#6a4200', ledOff: '#4a3a22',
      balEdge: '#a03a18', balMid: '#b88a18',
      logoFill: '#ffb000', logoStroke: '#4a2a00',
    }),
    lcd: { on: '#ffb000', ghost: '#2e1e00' },
    vis: {
      bars: ['#a86000', '#ffb000', '#fff0b0'],
      peak: '#ffe8a0', grid: '#1a1206',
      scope: ['#fff0b0', '#ffc840', '#e89000', '#a85c00'],
    },
  },
  {
    id: 'arctic',
    visualizer: 'tunnel',
    name: 'Arctic',
    swatch: ['#dce4ee', '#3a6ee8', '#10a088'],
    vars: vars({
      pageBg: '#a8b4c4', pageGlow: '#d4dce8',
      chrome: '#c4ceda', chromeTop: '#e0e8f2', chromeBot: '#b0bccb',
      chromeHi: '#fbfdff', chromeLo: '#98a6b8', chromeDark: '#6c7a8e',
      btn: '#e8eef6', btnHi: '#ffffff', btnLo: '#8896aa', btnInk: '#22304a',
      tbtnTop: '#f4f8fc', tbtnBot: '#c4d0de',
      titleOn: '#3a6ee8', titleOnLo: '#1a3a98', titleText: '#ffffff',
      lcdOn: '#58f0c8', lcdWarn: '#ff6a58', lcdBg: '#08141c', plSelect: '#1a4aa8',
      label: '#44546e', clutter: '#44546e', clutterDis: '#98a6b8',
      toggleOn: '#0a6a58', ledOff: '#9aa8b8',
      balEdge: '#d04a38', balMid: '#10a088',
      logoFill: '#3a6ee8', logoStroke: '#0e2468',
    }),
    lcd: { on: '#58f0c8', ghost: '#0c2c2a' },
    vis: {
      bars: ['#1a6ae8', '#38e0c0', '#f0fff8'],
      peak: '#ffffff', grid: '#0e1c26',
      scope: ['#f0fff8', '#78f0d8', '#38b0e8', '#2a6ae0'],
    },
  },
];

export const DEFAULT_SKIN = SKINS[0].id;

/** Skins added at runtime (classic .wsz skins get a palette derived from their bitmaps). */
const dynamicSkins = new Map<string, Skin>();
export function registerSkin(skin: Skin) {
  dynamicSkins.set(skin.id, skin);
}

export const isBuiltinSkin = (id: string) => SKINS.some((s) => s.id === id);
/** Classic Winamp skins are stored as `wsz:<id>`. */
export const isWszSkin = (id: string) => id.startsWith('wsz:');

export const getSkin = (id: string): Skin => dynamicSkins.get(id) ?? SKINS.find((s) => s.id === id) ?? SKINS[0];

/** CSS gradient string for a skin's selector swatch. */
export const swatchGradient = (s: Skin) => `linear-gradient(135deg, ${s.swatch.join(', ')})`;

/** Push a skin's CSS variables onto :root. */
export function applySkin(skin: Skin) {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(skin.vars)) root.style.setProperty(k, v);
}

const hexToRgb = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};

/** Expand three colour stops into `rows` per-row bar colours (bottom → top). */
export function barGradient(stops: [string, string, string], rows: number): string[] {
  const [a, b, c] = stops.map(hexToRgb);
  return Array.from({ length: rows }, (_, i) => {
    const t = rows > 1 ? i / (rows - 1) : 0;
    const [from, to, k] = t < 0.5 ? [a, b, t * 2] : [b, c, (t - 0.5) * 2];
    const px = from.map((v, j) => Math.round(v + (to[j] - v) * k));
    return `rgb(${px[0]}, ${px[1]}, ${px[2]})`;
  });
}
