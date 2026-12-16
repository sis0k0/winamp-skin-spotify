import './customSkins'; // registers saved custom skins before the initial skin is resolved
import { DEFAULT_SKIN, getSkin, type VisModeId } from './skins';

export type Repeat = 'off' | 'context' | 'track';

export interface TrackInfo {
  uri: string;
  linkedUri?: string;
  name: string;
  artists: string;
  album: string;
  durationMs: number;
}

export interface PlaylistSummary {
  id: string;
  uri: string;
  name: string;
  total: number;
  /** Changes whenever the playlist changes; used to reuse cached tracks. */
  snapshotId?: string;
}

/** Pseudo-playlist id for the user's Liked Songs. */
export const LIKED_ID = 'liked';

export interface PlaylistTrack {
  uri: string;
  name: string;
  artists: string;
  durationMs: number;
  playable: boolean;
}

export const EQ_BANDS = 10;
/** Slider range of every EQ control, in dB. */
export const EQ_MAX_DB = 12;

export interface EqState {
  on: boolean;
  /** dB, -12..+12. Applied to playback as a volume multiplier. */
  preamp: number;
  /** dB per band, -12..+12. Visual only (see equalizer.ts). */
  bands: number[];
}

export interface LcdMessage {
  text: string;
  kind: 'info' | 'error';
  /** What clicking the LCD does while this message is shown. */
  action?: 'login' | 'setup';
}

export interface State {
  authed: boolean;
  ready: boolean;
  deviceId: string | null;

  track: TrackInfo | null;
  contextUri: string | null;
  positionMs: number;
  durationMs: number;
  paused: boolean;
  stopped: boolean;
  volume: number;
  shuffle: boolean;
  repeat: Repeat;

  message: LcdMessage | null;
  /** Transient text shown in the marquee while dragging sliders. */
  hint: string | null;

  playlists: PlaylistSummary[];
  selectedPlaylistId: string | null;
  tracks: PlaylistTrack[];
  tracksLoading: boolean;

  /** Text in the playlist search box: filters the playlist, Enter searches Spotify. */
  searchQuery: string;
  /** 'playlist' = the (filtered) selected playlist; 'results' = Spotify catalog results. */
  searchView: 'playlist' | 'results';
  /** The query the current catalog results belong to. */
  searchResultsQuery: string;
  searchResults: PlaylistTrack[];
  searchLoading: boolean;
  searchHasMore: boolean;

  scale: 1 | 2;
  shaded: boolean;
  playlistOpen: boolean;
  timeMode: 'elapsed' | 'remaining';
  visMode: 'bars' | 'scope';
  skin: string;

  eq: EqState;
  eqOpen: boolean;
  /**
   * EQ engine window (real EQ via tab capture): 'off' = not open, 'waiting' = open but
   * not capturing, 'live' = capturing and filtering, 'error' = open with a problem.
   */
  eqEngine: 'off' | 'waiting' | 'live' | 'error';

  /** Big visualization window. */
  bigVis: BigVisState;
  /** SPOTIFY SETUP window (choose your own Spotify app / Client ID). */
  setupOpen: boolean;
  /** CUSTOM SKIN BUILDER window. */
  builderOpen: boolean;
  /** INVITE FRIENDS window. */
  inviteOpen: boolean;
}

export interface BigVisState {
  open: boolean;
  /** 'auto' follows the skin's default style. */
  mode: 'auto' | VisModeId;
  /** Logical size of the drawing area. */
  w: number;
  h: number;
  /** MilkDrop: stop auto-cycling presets. */
  locked: boolean;
}

const saved = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
};

export const persist = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: ignore */
  }
};

let state: State = {
  authed: false,
  ready: false,
  deviceId: null,
  track: null,
  contextUri: null,
  positionMs: 0,
  durationMs: 0,
  paused: true,
  stopped: true,
  volume: saved('wa.volume', 0.5),
  shuffle: false,
  repeat: 'off',
  message: null,
  hint: null,
  playlists: [],
  selectedPlaylistId: saved<string | null>('wa.playlist', null),
  tracks: [],
  tracksLoading: false,
  searchQuery: '',
  searchView: 'playlist',
  searchResultsQuery: '',
  searchResults: [],
  searchLoading: false,
  searchHasMore: false,
  scale: saved<1 | 2>('wa.scale', 2),
  shaded: false,
  playlistOpen: saved('wa.playlistOpen', true),
  timeMode: saved<'elapsed' | 'remaining'>('wa.timeMode', 'elapsed'),
  visMode: saved<'bars' | 'scope'>('wa.visMode', 'bars'),
  skin: initialSkin(),
  eq: loadEq(),
  eqOpen: saved('wa.eqOpen', false),
  eqEngine: 'off',
  setupOpen: false,
  builderOpen: false,
  inviteOpen: false,
  bigVis: { open: false, mode: 'auto', w: 400, h: 300, locked: false, ...saved<Partial<BigVisState>>('wa.bigVis', {}) },
};

/** Built-in skins resolve now; classic (.wsz) skins load later from IndexedDB. */
function initialSkin(): string {
  const id = saved<string>('wa.skin', DEFAULT_SKIN);
  return id.startsWith('wsz:') ? id : getSkin(id).id;
}

function loadEq(): EqState {
  const raw = saved<Partial<EqState>>('wa.eq', {});
  const clamp = (v: unknown) => (typeof v === 'number' && isFinite(v) ? Math.max(-EQ_MAX_DB, Math.min(EQ_MAX_DB, v)) : 0);
  const bands = Array.from({ length: EQ_BANDS }, (_, i) => clamp(raw.bands?.[i]));
  return { on: raw.on ?? true, preamp: clamp(raw.preamp), bands };
}

type Listener = (s: State, prev: State) => void;
const listeners = new Set<Listener>();

export const store = {
  get: (): State => state,
  set(patch: Partial<State>) {
    const prev = state;
    state = { ...state, ...patch };
    for (const l of listeners) l(state, prev);
  },
  subscribe(l: Listener): () => void {
    listeners.add(l);
    l(state, state);
    return () => listeners.delete(l);
  },
};

let flashTimer: number | undefined;

/** Show a message in the LCD. Info messages auto-clear; errors stay until replaced. */
export function showMessage(text: string, kind: LcdMessage['kind'] = 'info', opts: { action?: LcdMessage['action']; ms?: number } = {}) {
  const message: LcdMessage = { text: text.toUpperCase(), kind, action: opts.action };
  store.set({ message });
  clearTimeout(flashTimer);
  const ms = opts.ms ?? (kind === 'info' ? 3000 : 0);
  if (ms > 0) {
    flashTimer = window.setTimeout(() => {
      if (store.get().message === message) store.set({ message: null });
    }, ms);
  }
}

export function clearMessage() {
  clearTimeout(flashTimer);
  store.set({ message: null });
}

export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
