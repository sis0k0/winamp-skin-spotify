import { AuthError, getAccessToken, hasClientId, isLoggedIn, login } from '../auth';
import { clearMessage, LIKED_ID, persist, showMessage, store, type EqState, type PlaylistTrack, type Repeat, type State } from '../state';
import { cachedTracks, findPlaylistFor, findTrack, loadTracks, warmIndex } from './playlistIndex';
import { ApiError, formatWait, isRateLimited, searchTracks, SEARCH_PAGE, setRepeat, setShuffle, startPlayback, transferPlayback } from './api';

const SDK_URL = 'https://sdk.scdn.co/spotify-player.js';
const PLAYER_NAME = 'Winamp';
const REPEAT_MODES: Repeat[] = ['off', 'context', 'track'];

let player: Spotify.Player | null = null;
let activated = false;
/** Bumped on every search pick so a slow playlist lookup can't act on an older pick. */
let searchPick = 0;

/** Resolves true once the current track satisfies `ok`, false after 10 s or a newer pick. */
function waitForTrack(ok: (t: State['track']) => boolean, pick: number): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    let unsub: (() => void) | null = null;
    const timer = window.setTimeout(() => done(false), 10_000);
    function done(v: boolean) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsub?.();
      resolve(v);
    }
    // subscribe() calls back immediately, possibly before `unsub` is assigned.
    unsub = store.subscribe((s) => {
      if (pick !== searchPick) done(false);
      else if (ok(s.track)) done(true);
    });
    if (settled) unsub();
  });
}

/**
 * What the SDK plays at: just the volume slider. The EQ (preamp included) only applies
 * through the EQ engine, which does its own gain, so it never touches SDK volume.
 */
export function outputVolume(s: Pick<State, 'volume'>): number {
  return Math.max(0, Math.min(1, s.volume));
}

// Throttle SDK volume calls while sliders are being dragged.
let volumeTimer: number | undefined;
let volumeDirty = false;
function pushVolume() {
  if (!player) return;
  if (volumeTimer !== undefined) {
    volumeDirty = true;
    return;
  }
  guard(() => player!.setVolume(outputVolume(store.get())));
  volumeTimer = window.setTimeout(() => {
    volumeTimer = undefined;
    if (volumeDirty) {
      volumeDirty = false;
      pushVolume();
    }
  }, 100);
}

// Smooth local clock: last known position from the SDK + time elapsed since.
let basePosition = 0;
let baseAt = performance.now();

function setBase(positionMs: number) {
  basePosition = positionMs;
  baseAt = performance.now();
}

function loadSdk(): Promise<void> {
  if (window.Spotify) return Promise.resolve();
  return new Promise((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
    script.onerror = () => reject(new Error('Could not load the Spotify player'));
    document.head.appendChild(script);
  });
}

/** Map any thrown error to an LCD message. */
export function reportError(err: unknown) {
  console.error(err);
  if (err instanceof AuthError) {
    showMessage('Session expired - click here to log in', 'error', { action: 'login' });
  } else if (err instanceof ApiError) {
    if (err.status === 403 && /registered|developer\.spotify\.com|dashboard/i.test(err.message)) {
      // Development Mode apps only allow allowlisted users.
      showMessage("Your account isn't on this app's user list - click to use your own Spotify app", 'error', { action: 'setup' });
      store.set({ setupOpen: true });
    } else if (err.status === 429) {
      const wait = err.retryAfter ?? 5;
      showMessage(`Spotify rate limit - try again in ${formatWait(wait)}`, wait > 30 ? 'error' : 'info', { ms: wait > 30 ? 0 : 5000 });
    } else if (err.status === 404 && (err.reason === 'NO_ACTIVE_DEVICE' || /device/i.test(err.message))) {
      showMessage('No active device - reconnecting...', 'info');
      reconnect();
    } else if (err.status === 403 && err.reason === 'PREMIUM_REQUIRED') {
      showMessage('Spotify Premium is required for playback', 'error');
    } else {
      showMessage(`Error: ${err.message}`, 'info', { ms: 5000 });
    }
  } else {
    showMessage(`Error: ${(err as Error)?.message ?? err}`, 'info', { ms: 5000 });
  }
}

async function reconnect() {
  const { deviceId } = store.get();
  if (deviceId) {
    await transferPlayback(deviceId, false).catch(() => undefined);
  } else {
    await player?.connect();
  }
}

/** Run an action, surfacing failures in the LCD instead of throwing. */
async function guard<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (err) {
    reportError(err);
    return undefined;
  }
}

/** Browsers block audio until a user gesture; the SDK needs this called from one. */
function activate() {
  if (activated || !player) return;
  activated = true;
  player.activateElement().catch(() => (activated = false));
}

function onState(s: Spotify.PlaybackState | null) {
  if (!s) {
    // Playback moved to another device.
    store.set({ paused: true, stopped: true, positionMs: 0 });
    showMessage('Playing on another device', 'info');
    return;
  }
  const cur = s.track_window.current_track;
  const prev = store.get();
  setBase(s.position);
  store.set({
    track: cur
      ? {
          uri: cur.uri,
          linkedUri: cur.linked_from?.uri ?? undefined,
          name: cur.name,
          artists: cur.artists.map((a) => a.name).join(', '),
          album: cur.album.name,
          durationMs: cur.duration_ms,
        }
      : null,
    contextUri: s.context?.uri ?? null,
    positionMs: s.position,
    durationMs: s.duration,
    paused: s.paused,
    // "Stopped" is our own concept (pause + rewind); any play or a new track clears it.
    stopped: s.paused && prev.stopped && s.position === 0 && prev.track?.uri === cur?.uri,
    shuffle: s.shuffle,
    repeat: REPEAT_MODES[s.repeat_mode] ?? 'off',
  });
}

export async function initPlayer(): Promise<void> {
  showMessage('Connecting to Spotify...', 'info', { ms: 0 });
  await loadSdk();

  player = new Spotify.Player({
    name: PLAYER_NAME,
    volume: outputVolume(store.get()),
    getOAuthToken: (cb) => {
      getAccessToken()
        .then(cb)
        .catch((err) => reportError(err));
    },
  });

  player.addListener('ready', ({ device_id }) => {
    store.set({ ready: true, deviceId: device_id });
    showMessage('Ready', 'info');
    transferPlayback(device_id, false).catch(reportError);
  });
  player.addListener('not_ready', () => {
    store.set({ ready: false });
    showMessage('Player offline - reconnecting...', 'info', { ms: 0 });
  });
  player.addListener('player_state_changed', onState);
  player.addListener('account_error', () =>
    showMessage('Spotify Premium is required for playback', 'error'),
  );
  player.addListener('authentication_error', ({ message }) => {
    console.error('authentication_error', message);
    showMessage('Session expired - click here to log in', 'error', { action: 'login' });
  });
  player.addListener('initialization_error', ({ message }) =>
    showMessage(`This browser can't play Spotify (${message})`, 'error'),
  );
  player.addListener('playback_error', ({ message }) => showMessage(`Playback error: ${message}`, 'info'));

  const ok = await player.connect();
  if (!ok) showMessage('Could not connect the player', 'error');

  // Smooth time display between SDK events.
  setInterval(() => {
    const st = store.get();
    if (st.paused || !st.track) return;
    const pos = Math.min(st.durationMs, basePosition + (performance.now() - baseAt));
    store.set({ positionMs: pos });
  }, 250);
}

function needReady(): Spotify.Player | null {
  if (!isLoggedIn()) {
    login().catch(reportError);
    return null;
  }
  const st = store.get();
  if (!player || !st.ready || !st.deviceId) {
    showMessage('Player not ready yet', 'info');
    return null;
  }
  activate();
  return player;
}

type PlayBody = Parameters<typeof startPlayback>[1];

/**
 * Start playback on our device; if Spotify lost the device, re-register it and retry once.
 * If Spotify rejects the request itself (400) and a `fallback` is given, play that instead.
 */
async function startWithRetry(body: PlayBody, fallback?: PlayBody) {
  const { deviceId } = store.get();
  if (!deviceId) return;
  store.set({ stopped: false });
  try {
    await startPlayback(deviceId, body);
  } catch (err) {
    const rejected = err instanceof ApiError && (err.status === 400 || (err.status === 404 && /context/i.test(err.message)));
    if (fallback && rejected) {
      await startWithRetry(fallback);
    } else if (err instanceof ApiError && err.status === 404) {
      await guard(async () => {
        await transferPlayback(deviceId, false);
        await startPlayback(deviceId, body);
      });
    } else {
      reportError(err);
    }
  }
}

async function loadSearchPage(q: string, offset: number) {
  const stale = () => store.get().searchView !== 'results' || store.get().searchResultsQuery !== q;
  try {
    const { tracks, hasMore } = await searchTracks(q, offset);
    if (stale()) return;
    const prev = store.get().searchResults.slice(0, offset);
    store.set({ searchResults: [...prev, ...tracks], searchHasMore: hasMore && tracks.length === SEARCH_PAGE, searchLoading: false });
  } catch (err) {
    if (!stale()) store.set({ searchLoading: false });
    reportError(err);
  }
}

// ---- Transport -------------------------------------------------------------

export const controls = {
  async play() {
    const p = needReady();
    if (!p) return;
    const st = store.get();
    if (!st.track) {
      // Nothing loaded: start the selected playlist, if any.
      const pl = st.playlists.find((x) => x.id === st.selectedPlaylistId);
      if (pl) return controls.playFromPlaylist(0);
      showMessage('Pick a playlist first', 'info');
      return;
    }
    if (st.paused) {
      store.set({ stopped: false });
      await guard(() => p.resume());
    } else {
      // Like the original: pressing play while playing restarts the track.
      await controls.seek(0);
    }
  },

  async pause() {
    const p = needReady();
    if (!p || !store.get().track) return;
    store.set({ stopped: false });
    await guard(() => p.togglePlay());
  },

  async stop() {
    const p = needReady();
    if (!p || !store.get().track) return;
    await guard(async () => {
      await p.pause();
      await p.seek(0);
    });
    setBase(0);
    store.set({ stopped: true, paused: true, positionMs: 0 });
  },

  async next() {
    const p = needReady();
    if (p) await guard(() => p.nextTrack());
  },

  async prev() {
    const p = needReady();
    if (p) await guard(() => p.previousTrack());
  },

  async seek(ms: number) {
    const p = needReady();
    if (!p) return;
    const pos = Math.max(0, Math.min(store.get().durationMs, Math.round(ms)));
    setBase(pos);
    store.set({ positionMs: pos });
    await guard(() => p.seek(pos));
  },

  async setVolume(v: number) {
    const volume = Math.max(0, Math.min(1, v));
    store.set({ volume });
    persist('wa.volume', volume);
    pushVolume();
  },

  /** Re-send the effective volume to the SDK (e.g. when the EQ engine starts/stops). */
  refreshVolume() {
    pushVolume();
  },

  /** Update EQ settings; the preamp is applied to playback volume. */
  setEq(patch: Partial<EqState>) {
    const eq = { ...store.get().eq, ...patch };
    store.set({ eq });
    persist('wa.eq', eq);
    if ('on' in patch || 'preamp' in patch) pushVolume();
  },

  async toggleShuffle() {
    if (!needReady()) return;
    const { shuffle, deviceId } = store.get();
    store.set({ shuffle: !shuffle });
    const ok = await guard(() => setShuffle(!shuffle, deviceId!));
    if (ok === undefined) store.set({ shuffle });
  },

  async cycleRepeat() {
    if (!needReady()) return;
    const { repeat, deviceId } = store.get();
    const next = REPEAT_MODES[(REPEAT_MODES.indexOf(repeat) + 1) % REPEAT_MODES.length];
    store.set({ repeat: next });
    showMessage(`Repeat: ${next === 'context' ? 'all' : next === 'track' ? 'one' : 'off'}`, 'info', { ms: 1500 });
    const ok = await guard(() => setRepeat(next, deviceId!));
    if (ok === undefined) store.set({ repeat });
  },

  async playFromPlaylist(index: number) {
    if (!needReady()) return;
    const st = store.get();
    const pl = st.playlists.find((x) => x.id === st.selectedPlaylistId);
    if (!pl) return;
    if (pl.id === LIKED_ID) {
      // Liked Songs as a context; if Spotify won't take it, queue the next 100 playable tracks.
      const uris = st.tracks.slice(index).filter((t) => t.playable).slice(0, 100).map((t) => t.uri);
      await startWithRetry({ context_uri: pl.uri, offset: { position: index } }, uris.length ? { uris } : undefined);
      return;
    }
    await startWithRetry({ context_uri: pl.uri, offset: { position: index } });
  },

  /**
   * Play a song picked from search right away, then look for one of the user's playlists that
   * contains it in the background. If found (and the song is still playing), switch the
   * playlist window to it and continue the song inside that playlist from the same position,
   * so next/prev walk the playlist.
   */
  async playSearchResult(track: PlaylistTrack, results: PlaylistTrack[]) {
    if (!needReady() || !track.playable) return;
    const pick = ++searchPick;
    const playable = results.filter((t) => t.playable);
    await controls.playUris(
      playable.map((t) => t.uri),
      Math.max(0, playable.findIndex((t) => t.uri === track.uri)),
    );

    const isPick = (t: State['track']) => !!t && (t.uri === track.uri || t.linkedUri === track.uri);
    // Wait until Spotify reports the pick as playing: a cached lookup is faster than that, and
    // the previous song still being "current" must not look like the user skipped.
    const [id, started] = await Promise.all([
      findPlaylistFor(track).catch((err) => {
        console.warn('Playlist lookup failed', err);
        return null;
      }),
      waitForTrack(isPick, pick),
    ]);
    if (pick !== searchPick) return; // another song was picked meanwhile
    if (!id) {
      if (isRateLimited()) showMessage('Spotify rate limit - playing from search results', 'info', { ms: 4000 });
      else showMessage('Not in your playlists', 'info', { ms: 2000 });
      return;
    }
    if (!started || !isPick(store.get().track)) return; // never started, ended, or skipped
    await controls.selectPlaylist(id);
    const st = store.get();
    const index = st.selectedPlaylistId === id ? findTrack(st.tracks, track) : -1;
    const pl = st.playlists.find((p) => p.id === id);
    if (index < 0 || !pl || pick !== searchPick || !isPick(st.track)) return;
    showMessage(`Playing from ${pl.name}`, 'info', { ms: 2500 });
    if (st.paused) return; // paused meanwhile: just show the playlist
    // Same song, same spot, but now inside the playlist.
    const body = { context_uri: pl.uri, offset: { position: index }, position_ms: Math.round(st.positionMs) };
    if (pl.id === LIKED_ID) {
      const uris = st.tracks.slice(index).filter((t) => t.playable).slice(0, 100).map((t) => t.uri);
      await startWithRetry(body, uris.length ? { uris, position_ms: body.position_ms } : undefined);
    } else {
      await startWithRetry(body);
    }
  },


  /** Play a list of tracks (e.g. search results) starting at `index`; next/prev walk the list. */
  async playUris(uris: string[], index: number) {
    if (!needReady() || !uris[index]) return;
    await startWithRetry({ uris, offset: { position: index } });
  },

  async search(query: string) {
    const q = query.trim();
    if (!q) return;
    store.set({ searchView: 'results', searchResultsQuery: q, searchResults: [], searchLoading: true, searchHasMore: false });
    await loadSearchPage(q, 0);
    // Then, slowly in the background, index playlists so picking a result can jump to its playlist.
    warmIndex();
  },

  async searchMore() {
    const st = store.get();
    if (st.searchView !== 'results' || st.searchLoading || !st.searchHasMore) return;
    store.set({ searchLoading: true });
    await loadSearchPage(st.searchResultsQuery, st.searchResults.length);
  },

  clearSearch() {
    store.set({ searchQuery: '', searchView: 'playlist', searchResultsQuery: '', searchResults: [], searchLoading: false, searchHasMore: false });
  },

  async selectPlaylist(id: string | null) {
    if (store.get().selectedPlaylistId !== id) controls.clearSearch();
    store.set({ selectedPlaylistId: id, tracks: [], tracksLoading: !!id });
    persist('wa.playlist', id);
    if (!id) return;
    const pl = store.get().playlists.find((p) => p.id === id);
    if (!pl) {
      store.set({ tracksLoading: false });
      return;
    }
    const cached = cachedTracks(pl);
    if (cached) {
      store.set({ tracks: cached, tracksLoading: false });
      return;
    }
    try {
      const tracks = await loadTracks(pl);
      if (store.get().selectedPlaylistId !== id) return;
      store.set({ tracks: tracks ?? [], tracksLoading: false });
      if (tracks) return;
      if (id === LIKED_ID) showMessage('Log in again to see Liked Songs', 'info', { action: 'login', ms: 8000 });
      else showMessage("Can't read this playlist (only your own playlists are available)", 'info', { ms: 6000 });
    } catch (err) {
      store.set({ tracksLoading: false });
      reportError(err);
    }
  },

  dismissMessage() {
    const m = store.get().message;
    if (m?.action === 'setup' || (m?.action === 'login' && !hasClientId())) store.set({ setupOpen: true });
    else if (m?.action === 'login') login().catch(reportError);
    else if (m) clearMessage();
  },
};
