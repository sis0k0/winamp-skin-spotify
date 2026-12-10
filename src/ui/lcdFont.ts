// Pixel-art LCD digits drawn on a tiny canvas at native resolution.
// The canvas is upscaled by CSS with `image-rendering: pixelated`, so every
// logical pixel stays a crisp block at any zoom level.

export const DIGIT_W = 8;
export const DIGIT_H = 12;

type Seg = [x: number, y: number, w: number, h: number];

// Segments: a (top), b (top-right), c (bottom-right), d (bottom), e (bottom-left), f (top-left), g (middle)
const SEGMENTS: Record<string, Seg> = {
  a: [0, 0, 8, 2],
  b: [6, 0, 2, 7],
  c: [6, 5, 2, 7],
  d: [0, 10, 8, 2],
  e: [0, 5, 2, 7],
  f: [0, 0, 2, 7],
  g: [0, 5, 8, 2],
};

const GLYPHS: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '-': 'g',
  ' ': '',
};

export interface LcdColors {
  on: string;
  ghost: string;
}

/** Draw one 7-segment glyph with its unlit segments faintly visible, like a real LCD. */
export function drawDigit(ctx: CanvasRenderingContext2D, ch: string, x: number, y: number, colors: LcdColors, ghost = true) {
  if (ghost) {
    ctx.fillStyle = colors.ghost;
    for (const [sx, sy, w, h] of Object.values(SEGMENTS)) ctx.fillRect(x + sx, y + sy, w, h);
  }
  ctx.fillStyle = colors.on;
  for (const s of GLYPHS[ch] ?? '') {
    const [sx, sy, w, h] = SEGMENTS[s];
    ctx.fillRect(x + sx, y + sy, w, h);
  }
}

/** Width of the "-MM:SS" time readout. */
export const TIME_W = 62;
export const TIME_H = DIGIT_H;

/**
 * Draw "-MM:SS" (sign optional). Minutes above 99 clamp to 99:59.
 * Layout (x): sign 0, digits 8/20, colon 31, digits 38/50.
 */
export function drawTime(ctx: CanvasRenderingContext2D, ms: number, negative: boolean, colors: LcdColors, blankDigits = false) {
  ctx.clearRect(0, 0, TIME_W, TIME_H);
  let total = Math.max(0, Math.floor(ms / 1000));
  if (total > 99 * 60 + 59) total = 99 * 60 + 59;
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');

  // Sign: a short dash, only lit in "remaining" mode.
  ctx.fillStyle = negative ? colors.on : colors.ghost;
  ctx.fillRect(0, 5, 5, 2);

  const chars = blankDigits ? '    ' : mm + ss;
  const xs = [8, 20, 38, 50];
  for (let i = 0; i < 4; i++) drawDigit(ctx, chars[i], xs[i], 0, colors);

  ctx.fillStyle = colors.on;
  ctx.fillRect(31, 3, 2, 2);
  ctx.fillRect(31, 8, 2, 2);
}
