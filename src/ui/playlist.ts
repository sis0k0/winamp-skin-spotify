import { hasScope } from '../auth';
import { ApiError, getLikedSummary, getMe, getMyPlaylists } from '../spotify/api';
import { controls, reportError } from '../spotify/player';
import { formatTime, LIKED_ID, showMessage, store, type PlaylistSummary, type PlaylistTrack, type State } from '../state';
import { togglePlaylist } from './mainWindow';

const ROW_H = 13;

/** A row in the list: the track plus its index in the source list (playlist or results). */
interface Row {
  track: PlaylistTrack;
  index: number;
}

let searchInput: HTMLInputElement | null = null;

/** Focus the search box (J shortcut). */
export function focusSearch() {
  searchInput?.focus();
  searchInput?.select();
}

/** Case-insensitive match where every word of the query must appear in "artists - name". */
function matches(t: PlaylistTrack, words: string[]) {
  const hay = `${t.artists} - ${t.name}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

function visibleRows(s: State): Row[] {
  if (s.searchView === 'results') return s.searchResults.map((track, index) => ({ track, index }));
  const rows = s.tracks.map((track, index) => ({ track, index }));
  const words = s.searchQuery.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? rows.filter((r) => matches(r.track, words)) : rows;
}

export function mountPlaylist(root: HTMLElement) {
  const win = document.createElement('div');
  win.className = 'window playlist-window';
  win.innerHTML = /* html */ `
    <div class="titlebar">
      <div class="tb-stripes"></div>
      <div class="tb-title">PLAYLIST EDITOR</div>
      <div class="tb-stripes"></div>
      <button class="tb-btn tb-close" title="Close playlist">x</button>
    </div>
    <div class="pl-picker">
      <select class="pl-select" title="Your playlists"></select>
    </div>
    <div class="pl-search">
      <input type="search" class="pl-search-input" placeholder="Filter playlist · Enter = search Spotify"
        spellcheck="false" autocomplete="off" title="Type to filter, Enter to search Spotify (J)" />
      <button class="toggle pl-search-clear" title="Clear search (Esc)">x</button>
      <button class="toggle pl-search-go" title="Search Spotify for tracks">SPOTIFY</button>
    </div>
    <div class="pl-list" tabindex="0"></div>
    <div class="pl-footer">
      <span class="pl-count"></span>
      <span class="pl-total lcd-box"></span>
      <button class="toggle pl-refresh" title="Reload playlists">RELOAD</button>
    </div>
  `;
  root.appendChild(win);

  const title = win.querySelector<HTMLElement>('.tb-title')!;
  const select = win.querySelector<HTMLSelectElement>('.pl-select')!;
  const input = win.querySelector<HTMLInputElement>('.pl-search-input')!;
  const list = win.querySelector<HTMLElement>('.pl-list')!;
  const count = win.querySelector<HTMLElement>('.pl-count')!;
  const total = win.querySelector<HTMLElement>('.pl-total')!;
  searchInput = input;

  let rows: Row[] = [];
  /** Position in `rows` of the selected row, or -1. */
  let selected = -1;

  win.querySelector('.tb-close')!.addEventListener('click', () => togglePlaylist(false));
  win.querySelector('.pl-refresh')!.addEventListener('click', () => reloadPlaylists());
  // Debounced: arrowing through the picker fires a change per step, and each would download
  // a whole playlist.
  let selectTimer: number | undefined;
  select.addEventListener('change', () => {
    clearTimeout(selectTimer);
    selectTimer = window.setTimeout(() => controls.selectPlaylist(select.value || null), 400);
  });

  // ---- Search box ----
  const runSearch = () => controls.search(input.value);
  win.querySelector('.pl-search-go')!.addEventListener('click', runSearch);
  win.querySelector('.pl-search-clear')!.addEventListener('click', () => {
    controls.clearSearch();
    input.focus();
  });
  input.addEventListener('input', () => {
    // Editing the query after a catalog search goes back to filtering the playlist.
    store.set({ searchQuery: input.value, searchView: 'playlist' });
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runSearch();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      controls.clearSearch();
      input.blur();
    } else if (e.key === 'ArrowDown' && rows.length) {
      e.preventDefault();
      list.focus();
      selectRow(Math.max(0, selected));
    }
  });

  // ---- List ----
  const rowAt = (e: Event) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.pl-row, .pl-more');
    if (!el) return -1;
    return el.classList.contains('pl-more') ? -2 : Number(el.dataset.pos);
  };

  function play(pos: number) {
    const row = rows[pos];
    if (!row?.track.playable) return;
    const s = store.get();
    if (s.searchView === 'results') {
      // Jumps to one of the user's playlists containing the song, else plays the results.
      controls.playSearchResult(row.track, s.searchResults);
    } else {
      controls.playFromPlaylist(row.index);
    }
  }

  list.addEventListener('click', (e) => {
    const pos = rowAt(e);
    if (pos === -2) controls.searchMore();
    else if (pos >= 0) selectRow(pos);
  });
  list.addEventListener('dblclick', (e) => {
    const pos = rowAt(e);
    if (pos >= 0) play(pos);
  });
  list.addEventListener('keydown', (e) => {
    if (!rows.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'ArrowUp' && selected <= 0) {
        input.focus();
        return;
      }
      selectRow(Math.max(0, Math.min(rows.length - 1, selected + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      play(selected);
    }
  });

  function selectRow(pos: number) {
    list.querySelector('.pl-row.selected')?.classList.remove('selected');
    selected = pos;
    const el = list.querySelector(`.pl-row[data-pos="${pos}"]`);
    el?.classList.add('selected');
    el?.scrollIntoView({ block: 'nearest' });
  }

  function renderPicker(s: State) {
    const opts = [
      `<option value="">${s.playlists.length ? '— choose a playlist —' : s.authed ? 'loading playlists…' : 'log in to see playlists'}</option>`,
      ...s.playlists.map(
        (p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}${p.total ? ` (${p.total})` : ''}</option>`,
      ),
    ];
    select.innerHTML = opts.join('');
    select.value = s.selectedPlaylistId ?? '';
  }

  function renderRows(s: State) {
    rows = visibleRows(s);
    selected = -1;
    const inResults = s.searchView === 'results';

    if (!rows.length) {
      const loading = inResults ? s.searchLoading : s.tracksLoading;
      const empty = loading
        ? 'Loading…'
        : inResults
          ? 'No results.'
          : s.searchQuery.trim() && s.tracks.length
            ? 'No matches. Press Enter to search Spotify.'
            : s.selectedPlaylistId
              ? 'No tracks.'
              : '';
      list.innerHTML = empty ? `<div class="pl-empty">${empty}</div>` : '';
      return;
    }

    const html = rows.map(
      ({ track: t, index }, pos) => `
        <div class="pl-row${t.playable ? '' : ' unplayable'}" data-pos="${pos}" data-uri="${escapeHtml(t.uri)}" style="height:${ROW_H}px">
          <span class="pl-title">${index + 1}. ${escapeHtml(t.artists ? `${t.artists} - ${t.name}` : t.name)}</span>
          <span class="pl-dur">${t.durationMs ? formatTime(t.durationMs) : ''}</span>
        </div>`,
    );
    if (inResults && (s.searchHasMore || s.searchLoading)) {
      html.push(`<div class="pl-more">${s.searchLoading ? 'Loading…' : '▼ MORE RESULTS'}</div>`);
    }
    list.innerHTML = html.join('');
  }

  function renderCurrent(s: State, reveal: boolean) {
    list.querySelector('.pl-row.current')?.classList.remove('current');
    const t = s.track;
    if (!t) return;
    const row = [...list.querySelectorAll<HTMLElement>('.pl-row')].find(
      (r) => r.dataset.uri === t.uri || (!!t.linkedUri && r.dataset.uri === t.linkedUri),
    );
    row?.classList.add('current');
    if (row && reveal) {
      // Show (and select) the playing song, e.g. after jumping here from a search pick.
      selectRow(Number(row.dataset.pos));
      row.scrollIntoView({ block: 'center' });
    }
  }

  function renderChrome(s: State) {
    const inResults = s.searchView === 'results';
    title.textContent = inResults ? `SEARCH: ${s.searchResultsQuery.toUpperCase()}` : 'PLAYLIST EDITOR';
    if (input.value !== s.searchQuery) input.value = s.searchQuery;
    win.classList.toggle('searching', inResults);

    const filtering = !inResults && s.searchQuery.trim() !== '';
    if (inResults) {
      count.textContent = `${s.searchResults.length} results`;
    } else if (filtering) {
      count.textContent = `${rows.length} of ${s.tracks.length} tracks`;
    } else {
      count.textContent = s.tracks.length ? `${s.tracks.length} tracks` : '';
    }
    const ms = rows.reduce((a, r) => a + r.track.durationMs, 0);
    total.textContent = s.track ? `${formatTime(s.positionMs)}/${formatTime(ms)}` : formatTime(ms);
  }

  store.subscribe((s, prev) => {
    win.hidden = !s.playlistOpen;
    if (s.playlists !== prev.playlists || s.authed !== prev.authed || s.playlists.length === 0) renderPicker(s);
    else if (select.value !== (s.selectedPlaylistId ?? '')) select.value = s.selectedPlaylistId ?? '';

    const rowsChanged =
      s === prev ||
      s.tracks !== prev.tracks ||
      s.tracksLoading !== prev.tracksLoading ||
      s.searchQuery !== prev.searchQuery ||
      s.searchView !== prev.searchView ||
      s.searchResults !== prev.searchResults ||
      s.searchLoading !== prev.searchLoading ||
      s.searchHasMore !== prev.searchHasMore;
    if (rowsChanged) renderRows(s);
    const trackChanged = s.track?.uri !== prev.track?.uri;
    if (rowsChanged || trackChanged) renderCurrent(s, trackChanged || s.tracks !== prev.tracks);
    renderChrome(s);
  });
}

/** Liked Songs as a pseudo-playlist, or null if this session can't read the library. */
async function likedSongs(): Promise<PlaylistSummary | null> {
  if (!hasScope('user-library-read')) {
    showMessage('Log in again to see Liked Songs', 'info', { action: 'login', ms: 8000 });
    return null;
  }
  try {
    const userId = (await getMe())?.id;
    if (!userId) return null;
    const { total, snapshotId } = await getLikedSummary();
    return { id: LIKED_ID, uri: `spotify:user:${userId}:collection`, name: '\u2665 Liked Songs', total, snapshotId };
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) {
      showMessage('Log in again to see Liked Songs', 'info', { action: 'login', ms: 8000 });
      return null;
    }
    throw err;
  }
}

export async function reloadPlaylists() {
  try {
    const [liked, mine] = await Promise.all([likedSongs(), getMyPlaylists()]);
    const playlists = liked ? [liked, ...mine] : mine;
    store.set({ playlists });
    const sel = store.get().selectedPlaylistId;
    if (sel && playlists.some((p) => p.id === sel)) await controls.selectPlaylist(sel);
    else if (sel) await controls.selectPlaylist(null);
  } catch (err) {
    reportError(err);
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
