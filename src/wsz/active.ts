// The currently active classic (.wsz) skin. Tiny and dependency-free, so the player
// UI can check it synchronously without pulling in the loader.

export interface WszSprite {
  /** data: URL of just this sprite (for CSS backgrounds/tiling). */
  url: string;
  width: number;
  height: number;
}

export interface LoadedWsz {
  id: string;
  name: string;
  /** Whole bitmaps by upper-case name without extension, e.g. 'NUMBERS', 'TEXT'. */
  images: Map<string, ImageBitmap>;
  /** Individual sprites by sprite name, e.g. 'MAIN_PLAY_BUTTON'. */
  sprites: Map<string, WszSprite>;
  /** viscolor.txt: 24 colours (0 bg, 1 dots, 2–17 spectrum top→bottom, 18–22 scope, 23 peaks). */
  viscolor: string[] | null;
  /** pledit.txt [Text] section. */
  pledit: { normal?: string; current?: string; normalBg?: string; selectedBg?: string; font?: string };
  /** region.txt [Normal] polygons, in main-window pixels. */
  region: [number, number][][] | null;
}

let active: LoadedWsz | null = null;
const listeners = new Set<() => void>();

export const activeWsz = () => active;

export function setActiveWsz(skin: LoadedWsz | null) {
  active = skin;
  for (const l of listeners) l();
}

export function onWszChange(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
