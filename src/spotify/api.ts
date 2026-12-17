import { AuthError, getAccessToken } from '../auth';
import type { PlaylistSummary, PlaylistTrack, Repeat } from '../state';

const BASE = 'https://api.spotify.com/v1';
const MAX_RATE_LIMIT_RETRIES = 2;

export class ApiError extends Error {
  override name = 'ApiError';
  constructor(
    public status: number,
    message: string,
    public reason?: string,
    public retryAfter?: number,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

const rateLimitListeners = new Set<(seconds: number) => void>();
export const onRateLimit = (cb: (seconds: number) => void) => rateLimitListeners.add(cb);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * After a 429, no request goes out until this time (all callers share one quota). Persisted,
 * so reloading the page during a long block doesn't send requests that extend it.
 */
const KEY_BLOCKED = 'wa.rateLimitedUntil';
let blockedUntil = Number(localStorage.getItem(KEY_BLOCKED)) || 0;
export const isRateLimited = () => Date.now() < blockedUntil;
function block(seconds: number) {
  blockedUntil = Math.max(blockedUntil, Date.now() + seconds * 1000);
  try {
    localStorage.setItem(KEY_BLOCKED, String(blockedUntil));
  } catch {
    /* storage unavailable */
  }
}

/** "45s", "12m", "2h 18m". */
export function formatWait(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.ceil(s / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** Foreground pagination: pages after the first few are spaced out to avoid bursts. */
const BURST_PAGES = 4;
const PAGE_GAP_MS = 300;

/** Background requests (playlist indexing) are spaced out so they never cause a 429. */
const BACKGROUND_GAP_MS = 1500;
let nextBackgroundAt = 0;

function buildUrl(path: string, query?: Query): string {
  const url = new URL(path.startsWith('http') ? path : BASE + path);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  return url.toString();
}

/**
 * fetch wrapper: Bearer token, one forced refresh on 401, Retry-After backoff on 429.
 * Returns parsed JSON, or null for empty bodies (204 etc).
 */
export async function api<T = unknown>(
  path: string,
  opts: { method?: string; query?: Query; body?: unknown; background?: boolean } = {},
): Promise<T | null> {
  const url = buildUrl(path, opts.query);
  let forceRefresh = false;
  let rateLimitRetries = 0;

  for (;;) {
    const wait = blockedUntil - Date.now();
    if (wait > 0) {
      // Background work gives up instead of queueing behind a rate limit; user actions wait
      // if it's short.
      if (opts.background || wait > 30_000) throw new ApiError(429, 'Rate limited', undefined, Math.ceil(wait / 1000));
      await sleep(wait);
    }
    if (opts.background) {
      const now = Date.now();
      const at = Math.max(now, nextBackgroundAt);
      nextBackgroundAt = at + BACKGROUND_GAP_MS;
      if (at > now) await sleep(at - now);
      if (isRateLimited()) continue;
    }
    const token = await getAccessToken(forceRefresh);
    const res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });

    if (res.status === 401 && !forceRefresh) {
      forceRefresh = true;
      continue;
    }
    if (res.status === 401) throw new AuthError('Access token rejected');

    if (res.status === 429) {
      const seconds = Number(res.headers.get('Retry-After')) || 5;
      block(seconds);
      if (opts.background) throw new ApiError(429, 'Rate limited', undefined, seconds);
      for (const cb of rateLimitListeners) cb(seconds);
      if (rateLimitRetries++ < MAX_RATE_LIMIT_RETRIES && seconds <= 30) {
        await sleep(seconds * 1000);
        continue;
      }
      throw new ApiError(429, 'Rate limited', undefined, seconds);
    }

    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    if (!res.ok) {
      const err = json?.error;
      throw new ApiError(res.status, err?.message || res.statusText || `HTTP ${res.status}`, err?.reason);
    }
    return json as T | null;
  }
}

/** Follow `next` links of a paging object, collecting `items`. */
async function paginate<T>(path: string, query: Query, max: number, background = false): Promise<T[]> {
  const out: T[] = [];
  let next: string | null = buildUrl(path, query);
  for (let n = 0; next && out.length < max; n++) {
    if (!background && n >= BURST_PAGES) await sleep(PAGE_GAP_MS);
    const page: { items: T[]; next: string | null } | null = await api(next, { background });
    if (!page) break;
    out.push(...page.items);
    next = page.next;
  }
  return out;
}

// ---- Endpoints -------------------------------------------------------------

export async function getMyPlaylists(): Promise<PlaylistSummary[]> {
  const items = await paginate<any>('/me/playlists', { limit: 50 }, 500);
  return items
    .filter(Boolean)
    .map((p) => ({
      id: p.id,
      uri: p.uri,
      name: p.name || '(untitled)',
      // Newer API responses use `items`, older ones `tracks`.
      total: p.items?.total ?? p.tracks?.total ?? 0,
      snapshotId: p.snapshot_id,
    }));
}

export async function getPlaylistTracks(id: string, background = false): Promise<PlaylistTrack[]> {
  const entries = await paginate<any>(
    `/playlists/${encodeURIComponent(id)}/items`,
    { limit: 50, additional_types: 'track,episode' },
    5000,
    background,
  );
  // Newer responses put the track under `item` (`track` may be a boolean flag).
  return entries.map((e) => toTrack(e?.item ?? (typeof e?.track === 'object' ? e.track : null), !!e?.is_local));
}

/** The user's Liked Songs (newest first), capped like playlists. */
export async function getLikedTracks(background = false): Promise<PlaylistTrack[]> {
  const entries = await paginate<any>('/me/tracks', { limit: 50 }, 5000, background);
  return entries.map((e) => toTrack(e?.track ?? null));
}

/**
 * How many Liked Songs the user has, plus a snapshot (count + newest add time) that changes
 * whenever songs are liked or unliked, so cached Liked Songs can be reused.
 */
export async function getLikedSummary(): Promise<{ total: number; snapshotId: string }> {
  const json = await api<{ total?: number; items?: { added_at?: string }[] }>('/me/tracks', { query: { limit: 1 } });
  const total = json?.total ?? 0;
  return { total, snapshotId: `${total}:${json?.items?.[0]?.added_at ?? ''}` };
}

/** Whether a track (by URI) is in Liked Songs. */
export async function isLiked(uri: string): Promise<boolean> {
  const id = uri.split(':').pop();
  if (!uri.startsWith('spotify:track:') || !id) return false;
  const json = await api<boolean[]>('/me/tracks/contains', { query: { ids: id } });
  return !!json?.[0];
}

/** Map a Spotify track/episode object to our list row shape. */
function toTrack(t: any, isLocal = false): PlaylistTrack {
  if (!t) return { uri: '', name: '(unavailable)', artists: '', durationMs: 0, playable: false };
  return {
    uri: t.uri,
    name: t.name || '(untitled)',
    artists: t.artists?.map((a: any) => a.name).join(', ') ?? t.show?.name ?? '',
    durationMs: t.duration_ms ?? 0,
    playable: !isLocal && !t.is_local && t.is_playable !== false,
  };
}

/** Spotify caps Dev Mode search at 10 results per request. */
export const SEARCH_PAGE = 10;
const SEARCH_MAX_OFFSET = 1000;

export async function searchTracks(q: string, offset = 0): Promise<{ tracks: PlaylistTrack[]; hasMore: boolean }> {
  const json = await api<any>('/search', { query: { q, type: 'track', limit: SEARCH_PAGE, offset } });
  const page = json?.tracks;
  const tracks = (page?.items ?? []).filter(Boolean).map((t: any) => toTrack(t));
  const hasMore = !!page?.next && offset + SEARCH_PAGE < SEARCH_MAX_OFFSET && tracks.length > 0;
  return { tracks, hasMore };
}

/** The logged-in user; a cheap way to check that the account is allowed to use this app. */
let me: Promise<{ id: string; display_name?: string; product?: string } | null> | null = null;
export const getMe = () => {
  me ??= api<{ id: string; display_name?: string; product?: string }>('/me').catch((err) => {
    me = null;
    throw err;
  });
  return me;
};

export const transferPlayback = (deviceId: string, play = false) =>
  api('/me/player', { method: 'PUT', body: { device_ids: [deviceId], play } });

export const startPlayback = (deviceId: string, body: { context_uri?: string; uris?: string[]; offset?: { position: number }; position_ms?: number }) =>
  api('/me/player/play', { method: 'PUT', query: { device_id: deviceId }, body });

export const setShuffle = (on: boolean, deviceId: string) =>
  api('/me/player/shuffle', { method: 'PUT', query: { state: on, device_id: deviceId } });

export const setRepeat = (mode: Repeat, deviceId: string) =>
  api('/me/player/repeat', { method: 'PUT', query: { state: mode, device_id: deviceId } });
