// Draw text and time digits with the active classic skin's bitmap fonts.
// (Only the small font table is imported, so this stays in the main bundle cheaply.)

import { activeWsz } from './active';
import { FONT_LOOKUP } from './font';

const CHAR_W = 5;
const CHAR_H = 6;
const DIGIT_W = 9;
const DIGIT_H = 13;

/** TEXT.BMP glyph position for a character (Winamp's font has no lower case). */
function glyph(ch: string): [number, number] {
  const c = ch.toLowerCase();
  return FONT_LOOKUP[c] ?? FONT_LOOKUP[ch] ?? FONT_LOOKUP[' '];
}

/** A canvas with `text` drawn in the skin's TEXT.BMP font, or null if the skin has none. */
export function textCanvas(text: string): HTMLCanvasElement | null {
  const font = activeWsz()?.images.get('TEXT');
  if (!font) return null;
  const c = document.createElement('canvas');
  c.width = Math.max(1, text.length * CHAR_W);
  c.height = CHAR_H;
  c.style.width = `${c.width}px`;
  c.style.height = `${CHAR_H}px`;
  c.style.imageRendering = 'pixelated';
  const ctx = c.getContext('2d')!;
  // Fill with the font's own background (the space glyph) so gaps match the skin.
  [...text].forEach((ch, i) => {
    const [row, col] = glyph(ch);
    ctx.drawImage(font, col * CHAR_W, row * CHAR_H, CHAR_W, CHAR_H, i * CHAR_W, 0, CHAR_W, CHAR_H);
  });
  return c;
}

/** Replace an element's content with skin-font text (keeps plain text as a fallback). */
export function setSkinText(el: HTMLElement, text: string) {
  const c = textCanvas(text);
  if (c) el.replaceChildren(c);
  else el.textContent = text;
}

/** Whether the active skin can draw the time display. */
export const hasSkinDigits = () => {
  const w = activeWsz();
  return !!w && (w.images.has('NUMS_EX') || w.images.has('NUMBERS'));
};

/**
 * Draw "-MM:SS" with NUMS_EX/NUMBERS into a 63×13 canvas (Winamp's layout:
 * sign at 0, digits at 12/24/42/54 relative to x=36 of the main window).
 */
export function drawSkinTime(ctx: CanvasRenderingContext2D, ms: number, negative: boolean, blank: boolean) {
  const w = activeWsz();
  const ex = w?.images.get('NUMS_EX');
  const nums = ex ?? w?.images.get('NUMBERS');
  if (!nums) return;
  ctx.clearRect(0, 0, 63, 13);
  let total = Math.max(0, Math.floor(ms / 1000));
  if (total > 99 * 60 + 59) total = 99 * 60 + 59;
  const digits = `${String(Math.floor(total / 60)).padStart(2, '0')}${String(total % 60).padStart(2, '0')}`;
  const xs = [12, 24, 42, 54];
  for (let i = 0; i < 4; i++) {
    if (blank) continue;
    const d = +digits[i];
    if (d * DIGIT_W + DIGIT_W <= nums.width) ctx.drawImage(nums, d * DIGIT_W, 0, DIGIT_W, DIGIT_H, xs[i], 0, DIGIT_W, DIGIT_H);
  }
  if (negative) {
    // NUMS_EX has a full-size minus glyph; NUMBERS has a 5×1 dash.
    if (ex && ex.width >= 108) ctx.drawImage(ex, 99, 0, DIGIT_W, DIGIT_H, 0, 0, DIGIT_W, DIGIT_H);
    else ctx.drawImage(nums, 20, 6, 5, 1, 3, 6, 5, 1);
  }
}

/** EQ graph: background sprite + per-row line colours (EQ_GRAPH_LINE_COLORS), if present. */
export function eqGraphArt(): { bg: ImageBitmap; lineColors: string[] } | null {
  const img = activeWsz()?.images.get('EQMAIN');
  if (!img || img.height < 313) return null;
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 19;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 115, 294, 1, 19, 0, 0, 1, 19);
  const d = ctx.getImageData(0, 0, 1, 19).data;
  const lineColors = Array.from({ length: 19 }, (_, i) => `rgb(${d[i * 4]}, ${d[i * 4 + 1]}, ${d[i * 4 + 2]})`);
  return { bg: img, lineColors };
}
