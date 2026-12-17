import { LIKED_ID, store, type PlaylistSummary, type PlaylistTrack } from '../state';
import { ApiError, getLikedTracks, getPlaylistTracks, isLiked, isRateLimited } from './api';

/**
 * Cache of playlist tracks, used to find which of the user's playlists contains a song picked
 * from search and to avoid re-downloading playlists. Entries are reused while the playlist's
 * `snapshot_id` is unchanged (Liked Songs: count + newest add time, see `getLikedSummary`) and
 * are kept in IndexedDB, so after the first visit only changed playlists are fetched again.
 */
interface Entry {
  id: string;
  snapshotId?: string;
  tracks: PlaylistTrack[];
}

/** Playlists a lookup waits on at once (requests are still paced one at a time by `api()`). */
const CONCURRENCY = 2;
const DB_NAME = 'wa-playlists';
const STORE = 'tracks';

const cache = new Map<string, Entry>();
/** Playlists we may not read (Dev Mode only allows the user's own). */
const denied = new Set<string>();
const inflight = new Map<string, Promise<PlaylistTrack[] | null>>();

// ---- IndexedDB persistence (best effort: failures just mean no persistence) ----

let dbPromise: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  dbPromise ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

let restored: Promise<void> | null = null;
/** Load persisted entries into memory once. */
function restore(): Promise<void> {
  restored ??= db().then(
    (d) =>
      new Promise<void>((resolve) => {
        if (!d) return resolve();
        const req = d.transaction(STORE).objectStore(STORE).getAll();
        req.onsuccess = () => {
          for (const e of req.result as Entry[]) if (!cache.has(e.id)) cache.set(e.id, e);
          resolve();
        };
        req.onerror = () => resolve();
      }),
  );
  return restored;
}

function save(e: Entry) {
  if (!e.snapshotId) return;
  db().then((d) => {
    try {
      d?.transaction(STORE, 'readwrite').objectStore(STORE).put(e);
    } catch {
      /* quota or closed: ignore */
    }
  });
}

/** Drop persisted playlists that no longer exist. */
function prune(keep: Set<string>) {
  keep.add(LIKED_ID);
  for (const id of cache.keys()) if (!keep.has(id)) cache.delete(id);
  db().then((d) => {
    if (!d) return;
    const req = d.transaction(STORE, 'readwrite').objectStore(STORE).getAllKeys();
    req.onsuccess = () => {
      const stale = (req.result as string[]).filter((id) => !keep.has(id));
      if (!stale.length) return;
      const os = d.transaction(STORE, 'readwrite').objectStore(STORE);
      for (const id of stale) os.delete(id);
    };
  });
}

// ---- Lookup ----

const fresh = (p: PlaylistSummary, e: Entry | undefined) => !!e && !!p.snapshotId && e.snapshotId === p.snapshotId;

/** Cached tracks for a playlist, if still current. */
export function cachedTracks(p: PlaylistSummary): PlaylistTrack[] | null {
  const e = cache.get(p.id);
  return fresh(p, e) ? e!.tracks : null;
}

/**
 * Tracks of a playlist (cached), or null if Spotify won't let us read it. `background`
 * requests are paced and give up on a rate limit (see `api()`).
 */
export async function loadTracks(p: PlaylistSummary, background = false): Promise<PlaylistTrack[] | null> {
  await restore();
  const hit = cachedTracks(p);
  if (hit) return hit;
  if (denied.has(p.id)) return null;
  const pending = inflight.get(p.id);
  if (pending) return pending;

  const job = (p.id === LIKED_ID ? getLikedTracks(background) : getPlaylistTracks(p.id, background))
    .then((tracks) => {
      const e = { id: p.id, snapshotId: p.snapshotId, tracks };
      cache.set(p.id, e);
      save(e);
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

/**
 * "Same song" key: title without version suffixes like "(Remastered 2011)" or " - Single
 * Version", plus the first artist. Lets a search pick match a different release of the song.
 */
export function songKey(t: Pick<PlaylistTrack, 'name' | 'artists'>): string {
  const name = t.name
    .toLowerCase()
    .replace(/\s*[([].*?[)\]]/g, '')
    .replace(/\s+-\s+.*$/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const artist = t.artists.split(',')[0].toLowerCase().trim();
  return `${name}|${artist}`;
}

/** Index in `tracks` of `track`: the exact URI, else the same song from another release. */
export function findTrack(tracks: PlaylistTrack[] | null, track: PlaylistTrack): number {
  if (!tracks) return -1;
  const exact = tracks.findIndex((t) => t.uri === track.uri);
  if (exact >= 0) return exact;
  const key = songKey(track);
  return tracks.findIndex((t) => t.playable && songKey(t) === key);
}

const containsUri = (tracks: PlaylistTrack[] | null, uri: string) => !!tracks?.some((t) => t.uri === uri);

/**
 * The first of the user's playlists containing `track` (exact URI first, then the same song
 * from another release): the selected playlist, then Liked Songs, then the rest in picker
 * order. Returns its id, or null.
 */
export async function findPlaylistFor(track: PlaylistTrack): Promise<string | null> {
  const exact = await findExact(track.uri);
  if (exact) return exact;
  // Every readable playlist is loaded by now, so this pass makes no requests.
  const s = store.get();
  const ordered = [
    ...s.playlists.filter((p) => p.id === s.selectedPlaylistId),
    ...s.playlists.filter((p) => p.id !== s.selectedPlaylistId),
  ];
  for (const p of ordered) {
    const tracks = p.id === s.selectedPlaylistId && s.tracks.length ? s.tracks : cachedTracks(p);
    if (findTrack(tracks, track) >= 0) return p.id;
  }
  return null;
}

async function findExact(uri: string): Promise<string | null> {
  await restore();
  const contains = containsUri;
  const s = store.get();
  if (s.selectedPlaylistId && contains(s.tracks, uri)) return s.selectedPlaylistId;

  const others = s.playlists.filter((p) => p.id !== LIKED_ID && p.id !== s.selectedPlaylistId);
  // Already-cached playlists answer instantly; only check Liked Songs (one request) if they miss.
  const cachedHit = others.find((p) => contains(cachedTracks(p), uri));

  const liked = s.playlists.find((p) => p.id === LIKED_ID);
  if (liked) {
    const cached = cachedTracks(liked);
    let inLiked = contains(cached, uri);
    if (!cached && !cachedHit) {
      try {
        inLiked = await isLiked(uri);
      } catch (err) {
        if (err instanceof ApiError && err.status === 429) throw err;
        // Endpoint unavailable: fall back to scanning the list itself (paced).
        inLiked = contains(await loadTracks(liked, true), uri);
      }
    }
    if (inLiked) return LIKED_ID;
  }
  if (cachedHit) return cachedHit.id;

  // Fetch the rest as paced background requests (the song is already playing, so there's no
  // rush); the first match in picker order wins.
  const todo = others.filter((p) => !cachedTracks(p) && !denied.has(p.id));
  for (let i = 0; i < todo.length && !isRateLimited(); i += CONCURRENCY) {
    const batch = todo.slice(i, i + CONCURRENCY);
    const lists = await Promise.all(batch.map((p) => loadTracks(p, true)));
    const hit = batch.find((_, j) => contains(lists[j], uri));
    if (hit) return hit.id;
  }
  return null;
}

let warming: Promise<void> | null = null;

/**
 * Bring the cache up to date in the background (called when a search runs), so picking a
 * result usually finds its playlist instantly. Only new or changed playlists are fetched,
 * one paced request at a time; it stops at the first rate limit.
 */
export function warmIndex() {
  warming ??= (async () => {
    try {
      await restore();
      const playlists = store.get().playlists.filter((p) => p.id !== LIKED_ID);
      prune(new Set(playlists.map((p) => p.id)));
      const todo = playlists.filter((p) => !cachedTracks(p) && !denied.has(p.id));
      for (const p of todo) {
        if (isRateLimited()) break;
        await loadTracks(p, true);
      }
    } catch {
      // Rate limited or offline: stop warming; lookups load what they need on demand.
    } finally {
      warming = null;
    }
  })();
}
