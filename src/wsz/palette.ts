// Derive a full colour palette (the built-in Skin shape) from a classic skin's
// bitmaps and config, so everything not drawn with sprites still matches: the setup
// and visualization windows, dropdowns, the LCD/big visualizers and the EQ curve.

import { vars, type Skin } from '../skins';
import type { LoadedWsz } from './active';

type RGB = [number, number, number];

const parse = (c: string): RGB => {
  const hex = /^#([0-9a-f]{6})$/i.exec(c);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(c);
  return m ? [+m[1], +m[2], +m[3]] : [0, 0, 0];
};
const hex = ([r, g, b]: RGB) => `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lum = ([r, g, b]: RGB) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];

/** Average colour of (a region of) a bitmap. */
function average(img: ImageBitmap | undefined, sx = 0, sy = 0, sw?: number, sh?: number): RGB | null {
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, sx, sy, sw ?? img.width, sh ?? img.height, 0, 0, 8, 8);
  const d = ctx.getImageData(0, 0, 8, 8).data;
  const sum: RGB = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k];
  return sum.map((v) => v / 64) as RGB;
}

export function paletteFromWsz(w: LoadedWsz): Skin {
  const chrome = average(w.images.get('MAIN')) ?? [58, 58, 76];
  const btn = average(w.images.get('CBUTTONS'), 0, 0, 114, 18) ?? mix(chrome, WHITE, 0.5);
  const title = average(w.images.get('TITLEBAR'), 27, 0, 275, 14) ?? mix(chrome, WHITE, 0.3);
  const dark = lum(chrome) < 0.5;

  const vc = w.viscolor?.map(parse);
  const lcdOn = parse(w.pledit.normal ?? (vc ? hex(vc[2]) : '#00e000'));
  const lcdBg = parse(w.pledit.normalBg ?? '#000000');
  const plSelect = parse(w.pledit.selectedBg ?? '#0000c6');
  const plCurrent = parse(w.pledit.current ?? '#ffffff');
  const accent = lum(title) > 0.25 ? title : mix(title, WHITE, 0.45);

  const bars: [string, string, string] = vc
    ? [hex(vc[17]), hex(vc[9]), hex(vc[2])]
    : [hex(lcdOn), hex(mix(lcdOn, [255, 200, 0], 0.6)), hex([224, 24, 24])];

  return {
    id: w.id,
    name: w.name,
    visualizer: 'milkdrop',
    swatch: [hex(chrome), hex(lcdOn), hex(title)],
    vars: vars({
      pageBg: hex(mix(chrome, BLACK, 0.75)),
      pageGlow: hex(mix(chrome, BLACK, 0.55)),
      chrome: hex(chrome),
      chromeTop: hex(mix(chrome, WHITE, 0.08)),
      chromeBot: hex(mix(chrome, BLACK, 0.12)),
      chromeHi: hex(mix(chrome, WHITE, 0.3)),
      chromeLo: hex(mix(chrome, BLACK, 0.4)),
      chromeDark: hex(mix(chrome, BLACK, 0.7)),
      btn: hex(btn),
      btnHi: hex(mix(btn, WHITE, 0.45)),
      btnLo: hex(mix(btn, BLACK, 0.4)),
      btnInk: lum(btn) > 0.5 ? '#1a1a22' : '#f0f0f4',
      tbtnTop: hex(mix(btn, WHITE, 0.15)),
      tbtnBot: hex(mix(btn, BLACK, 0.15)),
      titleOn: hex(accent),
      titleOnLo: hex(mix(accent, BLACK, 0.55)),
      titleText: dark ? '#f4f4f8' : '#16161c',
      lcdOn: hex(lcdOn),
      lcdWarn: '#ff5040',
      lcdBg: hex(lcdBg),
      plSelect: hex(plSelect),
      plCurrent: hex(plCurrent),
      label: dark ? hex(mix(chrome, WHITE, 0.6)) : hex(mix(chrome, BLACK, 0.6)),
      clutter: hex(mix(chrome, WHITE, 0.4)),
      clutterDis: hex(mix(chrome, BLACK, 0.2)),
      toggleOn: hex(lcdOn),
      ledOff: hex(mix(chrome, BLACK, 0.3)),
      balEdge: hex(mix(lcdOn, [255, 0, 0], 0.7)),
      balMid: hex(lcdOn),
      logoFill: hex(accent),
      logoStroke: hex(mix(accent, BLACK, 0.6)),
    }),
    lcd: { on: hex(lcdOn), ghost: hex(mix(lcdOn, lcdBg, 0.82)) },
    vis: {
      bars,
      bg: vc?.[0] ? hex(vc[0]) : undefined,
      peak: vc?.[23] ? hex(vc[23]) : '#c8c8d8',
      grid: vc?.[1] ? hex(vc[1]) : '#18181f',
      scope: vc && vc.length >= 23 ? [hex(vc[18]), hex(vc[19]), hex(vc[20]), hex(vc[21])] : [bars[2], bars[1], bars[1], bars[0]],
    },
  };
}
