// Installed classic skins (IndexedDB), the Skin Museum API, and switching skins.

import { getSkin, registerSkin } from '../skins';
import { persist, showMessage, store } from '../state';
import { activeWsz, setActiveWsz, type LoadedWsz } from './active';
import { applyWsz, removeWsz } from './apply';
import { loadWsz, WszError } from './load';
import { paletteFromWsz } from './palette';
import { applySkin } from '../skins';

const API = 'https://api.webamp.org/graphql';
const DB_NAME = 'wa-skins';
const STORE = 'skins';

export interface MuseumSkin {
  md5: string;
  filename: string;
  nsfw: boolean;
  screenshot_url: string;
  download_url: string;
  museum_url: string;
}

export interface InstalledSkin {
  id: string; // 'wsz:<md5 or file hash>'
  name: string;
  source: 'museum' | 'file';
  museumUrl?: string;
  screenshotUrl?: string;
  blob: Blob;
  addedAt: number;
}

/** Tidy a museum filename into a display name. */
export const skinName = (filename: string) =>
  filename
    .replace(/\.(wsz|zip)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Untitled skin';

// ---- IndexedDB ----

let dbPromise: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const listInstalled = () =>
  tx<InstalledSkin[]>('readonly', (s) => s.getAll()).then((all) => all.sort((a, b) => b.addedAt - a.addedAt)).catch(() => []);
const getInstalled = (id: string) => tx<InstalledSkin | undefined>('readonly', (s) => s.get(id)).catch(() => undefined);
export const removeInstalled = (id: string) => tx('readwrite', (s) => s.delete(id)).catch(() => undefined);
async function saveInstalled(skin: InstalledSkin) {
  try {
    await tx('readwrite', (s) => s.put(skin));
    return true;
  } catch {
    return false; // e.g. private mode: still usable for this session
  }
}

// ---- Museum API ----

const cache = new Map<string, unknown>();
async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const key = query + JSON.stringify(variables);
  if (cache.has(key)) return cache.get(key) as T;
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(json.errors?.[0]?.message ?? `Skin Museum error ${res.status}`);
  cache.set(key, json.data);
  return json.data as T;
}

const FIELDS = 'md5 filename nsfw screenshot_url download_url museum_url';

/** The museum's curated order (its front page). NSFW skins are dropped. */
export async function featured(offset: number, first = 24) {
  const data = await gql<{ skins: { count: number; nodes: MuseumSkin[] } }>(
    `query($first:Int,$offset:Int){ skins(first:$first, offset:$offset, sort: MUSEUM){ count nodes { ${FIELDS} } } }`,
    { first, offset },
  );
  return { count: data.skins.count, skins: data.skins.nodes.filter((s) => !s.nsfw) };
}

export async function search(query: string, offset: number, first = 24) {
  const data = await gql<{ search_classic_skins: MuseumSkin[] }>(
    `query($q:String!,$first:Int,$offset:Int){ search_classic_skins(query:$q, first:$first, offset:$offset, nsfw:false){ ${FIELDS} } }`,
    { q: query, first, offset },
  );
  return data.search_classic_skins.filter((s) => !s.nsfw);
}

// ---- Activating skins ----

const loaded = new Map<string, LoadedWsz>();
/** Skins tried (not installed) this session, kept in memory only. */
const tried = new Map<string, Blob>();

async function load(id: string, name: string, blob: Blob): Promise<LoadedWsz> {
  const hit = loaded.get(id);
  if (hit) return hit;
  const skin = await loadWsz(await blob.arrayBuffer(), id, name);
  loaded.set(id, skin);
  registerSkin(paletteFromWsz(skin));
  return skin;
}

function activate(skin: LoadedWsz) {
  setActiveWsz(skin);
  applyWsz(skin);
  applySkin(getSkin(skin.id));
  // Classic skins hide the SKINS… button, so say how to get back to the marketplace.
  showMessage(`Skin: ${skin.name} - press M for more skins`, 'info', { ms: 4000 });
}

/** Called whenever store.skin changes: apply a built-in palette or a classic skin. */
export async function showSkin(id: string) {
  if (!id.startsWith('wsz:')) {
    if (activeWsz()) {
      setActiveWsz(null);
      removeWsz();
    }
    applySkin(getSkin(id));
    return;
  }
  if (activeWsz()?.id === id) return;
  try {
    const installed = await getInstalled(id);
    const blob = installed?.blob ?? tried.get(id);
    if (!blob) throw new WszError('That skin isn’t installed any more.');
    const skin = await load(id, installed?.name ?? 'Skin', blob);
    if (store.get().skin === id) activate(skin);
  } catch (err) {
    console.error(err);
    showMessage((err as Error).message || 'Could not load the skin', 'info', { ms: 5000 });
    // Fall back to the default built-in skin.
    store.set({ skin: 'classic' });
    persist('wa.skin', 'classic');
  }
}

export function useSkin(id: string) {
  store.set({ skin: id });
  persist('wa.skin', id);
}

async function download(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  return res.blob();
}

/** Apply a museum skin without installing it. Throws on bad skins (state unchanged). */
export async function tryMuseumSkin(s: MuseumSkin) {
  const id = `wsz:${s.md5}`;
  if (!tried.has(id) && !(await getInstalled(id))) tried.set(id, await download(s.download_url));
  await load(id, skinName(s.filename), tried.get(id) ?? (await getInstalled(id))!.blob);
  store.set({ skin: id }); // not persisted: a "try"
}

/** Download, install and apply a museum skin. */
export async function installMuseumSkin(s: MuseumSkin) {
  const id = `wsz:${s.md5}`;
  const blob = tried.get(id) ?? (await getInstalled(id))?.blob ?? (await download(s.download_url));
  await load(id, skinName(s.filename), blob); // validates before saving
  await saveInstalled({
    id,
    name: skinName(s.filename),
    source: 'museum',
    museumUrl: s.museum_url,
    screenshotUrl: s.screenshot_url,
    blob,
    addedAt: Date.now(),
  });
  tried.set(id, blob);
  useSkin(id);
}

/** Install a dropped/uploaded .wsz file and apply it. */
export async function installFile(file: File) {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-1', buf);
  const hash = [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
  const id = `wsz:f${hash}`;
  const blob = new Blob([buf]);
  await load(id, skinName(file.name), blob);
  await saveInstalled({ id, name: skinName(file.name), source: 'file', blob, addedAt: Date.now() });
  tried.set(id, blob);
  useSkin(id);
}

export const isInstalled = async (id: string) => !!(await getInstalled(id));
