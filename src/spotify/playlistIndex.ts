import { LIKED_ID, store, type PlaylistSummary, type PlaylistTrack } from '../state';
import { ApiError, getLikedTracks, getPlaylistTracks, isLiked } from './api';

/**
 * In-memory cache of playlist tracks, used to find which of the user's playlists contains a
 * song picked from search. Entries are reused while the playlist's `snapshot_id` is unchanged
 * (Liked Songs has none; its entry lives until RELOAD calls `forgetLiked()`).
 */
interface Entry {
  snapshotId?: string;
  tracks: PlaylistTrack[];
}

const cache = new Map<string, Entry>();
/** Playlists we may not read (Dev Mode only allows the user's own). */
const denied = new Set<string>();
const inflight = new Map<string, Promise<PlaylistTrack[] | null>>();

const fresh = (p: PlaylistSummary, e: Entry | undefined) =>
  !!e && (p.id === LIKED_ID || (!!p.snapshotId && e.snapshotId === p.snapshotId));

/** Cached tracks for a playlist, if still current. */
export function cachedTracks(p: PlaylistSummary): PlaylistTrack[] | null {
  const e = cache.get(p.id);
  return fresh(p, e) ? e!.tracks : null;
}

export function forgetLiked() {
  cache.delete(LIKED_ID);
}

/** Tracks of a playlist (cached), or null if Spotify won't let us read it. */
export function loadTracks(p: PlaylistSummary): Promise<PlaylistTrack[] | null> {
  const hit = cachedTracks(p);
  if (hit) return Promise.resolve(hit);
  if (denied.has(p.id)) return Promise.resolve(null);
  const pending = inflight.get(p.id);
  if (pending) return pending;

  const job = (p.id === LIKED_ID ? getLikedTracks() : getPlaylistTracks(p.id))
    .then((tracks) => {
      cache.set(p.id, { snapshotId: p.snapshotId, tracks });
      return tracks;
    })
    .catch((err) => {
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
        denied.add(p.id);
        return null;
      }
      throw err;
    })
    .finally(() => inflight.delete(p.id));
  inflight.set(p.id, job);
  return job;
}

const contains = (tracks: PlaylistTrack[] | null, uri: string) => !!tracks?.some((t) => t.uri === uri);

/**
 * The first of the user's playlists containing `uri`: the selected playlist, then Liked
 * Songs, then the rest in picker order. Returns its id, or null.
 */
export async function findPlaylistFor(uri: string): Promise<string | null> {
  const s = store.get();
  if (s.selectedPlaylistId && contains(s.tracks, uri)) return s.selectedPlaylistId;

  const liked = s.playlists.find((p) => p.id === LIKED_ID);
  if (liked) {
    const cached = cachedTracks(liked);
    let inLiked = contains(cached, uri);
    if (!cached) {
      try {
        inLiked = await isLiked(uri);
      } catch {
        // Endpoint unavailable: fall back to scanning the list itself.
        inLiked = contains(await loadTracks(liked), uri);
      }
    }
    if (inLiked) return LIKED_ID;
  }

  for (const p of s.playlists) {
    if (p.id === LIKED_ID || p.id === s.selectedPlaylistId) continue;
    if (contains(await loadTracks(p), uri)) return p.id;
  }
  return null;
}

let warming: Promise<void> | null = null;

/** Load uncached playlists one at a time in the background so lookups are instant later. */
export function warmIndex() {
  warming ??= (async () => {
    try {
      for (const p of store.get().playlists) {
        if (p.id !== LIKED_ID) await loadTracks(p);
      }
    } catch {
      // Rate limited or offline: stop warming; lookups load what they need on demand.
    } finally {
      warming = null;
    }
  })();
}
