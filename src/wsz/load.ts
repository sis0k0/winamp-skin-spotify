// Load a classic Winamp 2.x skin (.wsz = a zip of bitmaps + a few text files).

import { unzipSync } from 'fflate';
import type { LoadedWsz, WszSprite } from './active';
import SPRITES from './sprites';

export class WszError extends Error {
  override name = 'WszError';
}

/**
 * Find files regardless of case or sub-folder (skins are zipped every which way).
 * If a name appears more than once, the copy nearest the top level wins; among equals the
 * *last* one wins, like extracting the zip on Windows (case-insensitive, later files overwrite).
 */
function indexFiles(files: Record<string, Uint8Array>) {
  const byName = new Map<string, { data: Uint8Array; depth: number }>();
  for (const [path, data] of Object.entries(files)) {
    if (!data.length || path.endsWith('/') || /(^|\/)__MACOSX\//.test(path)) continue;
    const parts = path.split('/');
    const base = parts.pop()!.toLowerCase();
    const prev = byName.get(base);
    if (!prev || parts.length <= prev.depth) byName.set(base, { data, depth: parts.length });
  }
  return new Map([...byName].map(([k, v]) => [k, v.data]));
}

const decodeText = (data?: Uint8Array) => (data ? new TextDecoder('latin1').decode(data) : null);

/** viscolor.txt: lines like "24,33,41, // comment". */
function parseViscolor(text: string | null): string[] | null {
  if (!text) return null;
  const colors: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/.exec(line);
    if (m) colors.push(`rgb(${m[1]}, ${m[2]}, ${m[3]})`);
    if (colors.length === 24) break;
  }
  return colors.length >= 18 ? colors : null;
}

/** Simple INI parser: { section: { key: value } } with lower-cased names. */
function parseIni(text: string | null) {
  const out: Record<string, Record<string, string>> = {};
  if (!text) return out;
  let section = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('//')) continue;
    const sec = /^\[(.+)\]$/.exec(line);
    if (sec) {
      section = sec[1].trim().toLowerCase();
      out[section] ??= {};
      continue;
    }
    const eq = line.indexOf('=');
    if (eq > 0 && section) out[section][line.slice(0, eq).trim().toLowerCase()] = line.slice(eq + 1).trim();
  }
  return out;
}

const cssColor = (v?: string) => {
  const m = v && /#?([0-9a-f]{6})/i.exec(v);
  return m ? `#${m[1].toLowerCase()}` : undefined;
};

function parsePledit(text: string | null): LoadedWsz['pledit'] {
  const t = parseIni(text).text ?? {};
  return {
    normal: cssColor(t.normal),
    current: cssColor(t.current),
    normalBg: cssColor(t.normalbg),
    selectedBg: cssColor(t.selectedbg),
    font: t.font?.replace(/["';{}]/g, ''),
  };
}

/** region.txt: NumPoints=4,6  PointList=x,y, x,y ... (several polygons in a row). */
function parseRegion(text: string | null): [number, number][][] | null {
  const normal = parseIni(text).normal;
  if (!normal?.numpoints || !normal.pointlist) return null;
  const counts = normal.numpoints.split(/[\s,]+/).filter(Boolean).map(Number);
  const nums = normal.pointlist.split(/[\s,]+/).filter(Boolean).map(Number);
  const polys: [number, number][][] = [];
  let i = 0;
  for (const n of counts) {
    if (!(n > 2)) continue;
    const poly: [number, number][] = [];
    for (let k = 0; k < n && i + 1 < nums.length; k++, i += 2) poly.push([nums[i], nums[i + 1]]);
    if (poly.length > 2) polys.push(poly);
  }
  return polys.length ? polys : null;
}

/** Decode a .bmp/.png. Browsers decode BMP natively, including the 8-bit paletted ones skins use. */
async function decodeImage(data: Uint8Array, name: string): Promise<ImageBitmap | null> {
  const type = name.endsWith('.png') ? 'image/png' : 'image/bmp';
  try {
    return await createImageBitmap(new Blob([data as BlobPart], { type }));
  } catch {
    return null;
  }
}

/**
 * Cut a sprite out of its bitmap into a standalone data: URL.
 * Old skins often ship bitmaps a pixel or two smaller than the spec. Like Winamp, draw
 * whatever part of the sprite exists (the rest stays transparent); only a sprite that's
 * entirely outside the bitmap is treated as missing.
 */
function cut(img: ImageBitmap, x: number, y: number, w: number, h: number): WszSprite | null {
  const sw = Math.min(w, img.width - x);
  const sh = Math.min(h, img.height - y);
  // Mostly missing: let the element keep its normal (visible) look instead.
  if (sw <= 0 || sh <= 0 || sw * sh < w * h * 0.5) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(img, x, y, sw, sh, 0, 0, sw, sh);
  return { url: c.toDataURL('image/png'), width: w, height: h };
}

export async function loadWsz(buf: ArrayBuffer, id: string, name: string): Promise<LoadedWsz> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(buf));
  } catch {
    throw new WszError('Not a valid skin file (expected a .wsz/.zip archive).');
  }
  const byName = indexFiles(files);
  if (!byName.has('main.bmp') && !byName.has('main.png')) {
    throw new WszError('This isn’t a classic Winamp skin (no main.bmp). Modern .wal skins aren’t supported.');
  }

  const images = new Map<string, ImageBitmap>();
  const sprites = new Map<string, WszSprite>();
  await Promise.all(
    Object.keys(SPRITES).map(async (bmp) => {
      const lower = bmp.toLowerCase();
      const file = byName.has(`${lower}.bmp`) ? `${lower}.bmp` : byName.has(`${lower}.png`) ? `${lower}.png` : null;
      if (!file) return;
      const img = await decodeImage(byName.get(file)!, file);
      if (!img) return;
      images.set(bmp, img);
      // The pixel font is drawn straight from the TEXT bitmap; no need to cut each glyph.
      if (bmp === 'TEXT') return;
      for (const s of SPRITES[bmp]) {
        const sprite = cut(img, s.x, s.y, s.width, s.height);
        if (sprite) sprites.set(s.name, sprite);
      }
    }),
  );
  if (!sprites.has('MAIN_WINDOW_BACKGROUND')) throw new WszError('This skin’s main.bmp couldn’t be read.');

  return {
    id,
    name,
    images,
    sprites,
    viscolor: parseViscolor(decodeText(byName.get('viscolor.txt'))),
    pledit: parsePledit(decodeText(byName.get('pledit.txt'))),
    region: parseRegion(decodeText(byName.get('region.txt'))),
  };
}
