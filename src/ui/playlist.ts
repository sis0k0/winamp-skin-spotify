import { getMyPlaylists } from '../spotify/api';
import { controls, reportError } from '../spotify/player';
import { formatTime, store, type State } from '../state';
import { togglePlaylist } from './mainWindow';

const ROW_H = 13;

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
    <div class="pl-list" tabindex="0"></div>
    <div class="pl-footer">
      <span class="pl-count"></span>
      <span class="pl-total lcd-box"></span>
      <button class="toggle pl-refresh" title="Reload playlists">RELOAD</button>
    </div>
  `;
  root.appendChild(win);

  const select = win.querySelector<HTMLSelectElement>('.pl-select')!;
  const list = win.querySelector<HTMLElement>('.pl-list')!;
  const count = win.querySelector<HTMLElement>('.pl-count')!;
  const total = win.querySelector<HTMLElement>('.pl-total')!;
  let selectedRow = -1;

  win.querySelector('.tb-close')!.addEventListener('click', () => togglePlaylist(false));
  win.querySelector('.pl-refresh')!.addEventListener('click', () => reloadPlaylists());
  select.addEventListener('change', () => {
    selectedRow = -1;
    controls.selectPlaylist(select.value || null);
  });

  const rowIndex = (e: Event) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.pl-row');
    return row ? Number(row.dataset.i) : -1;
  };
  const play = (i: number) => {
    if (i >= 0 && store.get().tracks[i]?.playable) controls.playFromPlaylist(i);
  };

  list.addEventListener('click', (e) => {
    const i = rowIndex(e);
    if (i >= 0) selectRow(i);
  });
  list.addEventListener('dblclick', (e) => play(rowIndex(e)));
  list.addEventListener('keydown', (e) => {
    const n = store.get().tracks.length;
    if (!n) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      selectRow(Math.max(0, Math.min(n - 1, selectedRow + (e.key === 'ArrowDown' ? 1 : -1))));
      list.children[selectedRow]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      play(selectedRow);
    }
  });

  function selectRow(i: number) {
    list.querySelector('.pl-row.selected')?.classList.remove('selected');
    selectedRow = i;
    list.children[i]?.classList.add('selected');
  }

  function renderPicker(s: State) {
    const opts = [
      `<option value="">${s.playlists.length ? '— choose a playlist —' : s.authed ? 'loading playlists…' : 'log in to see playlists'}</option>`,
      ...s.playlists.map(
        (p) => `<option value="${escapeAttr(p.id)}">${escapeHtml(p.name)}${p.total ? ` (${p.total})` : ''}</option>`,
      ),
    ];
    select.innerHTML = opts.join('');
    select.value = s.selectedPlaylistId ?? '';
  }

  function renderRows(s: State) {
    if (s.tracksLoading) {
      list.innerHTML = '<div class="pl-empty">Loading…</div>';
      return;
    }
    if (!s.tracks.length) {
      list.innerHTML = s.selectedPlaylistId ? '<div class="pl-empty">No tracks.</div>' : '';
      return;
    }
    list.innerHTML = s.tracks
      .map(
        (t, i) => `
        <div class="pl-row${t.playable ? '' : ' unplayable'}" data-i="${i}" data-uri="${escapeAttr(t.uri)}" style="height:${ROW_H}px">
          <span class="pl-title">${i + 1}. ${escapeHtml(t.artists ? `${t.artists} - ${t.name}` : t.name)}</span>
          <span class="pl-dur">${t.durationMs ? formatTime(t.durationMs) : ''}</span>
        </div>`,
      )
      .join('');
    if (selectedRow >= 0) list.children[selectedRow]?.classList.add('selected');
  }

  function renderCurrent(s: State) {
    list.querySelector('.pl-row.current')?.classList.remove('current');
    const t = s.track;
    if (!t) return;
    const row = [...list.children].find(
      (r) => (r as HTMLElement).dataset.uri === t.uri || (t.linkedUri && (r as HTMLElement).dataset.uri === t.linkedUri),
    );
    row?.classList.add('current');
  }

  function renderFooter(s: State) {
    const ms = s.tracks.reduce((a, t) => a + t.durationMs, 0);
    count.textContent = s.tracks.length ? `${s.tracks.length} tracks` : '';
    total.textContent = s.track ? `${formatTime(s.positionMs)}/${formatTime(ms)}` : formatTime(ms);
  }

  store.subscribe((s, prev) => {
    win.hidden = !s.playlistOpen;
    if (s.playlists !== prev.playlists || s.authed !== prev.authed || s.playlists.length === 0) renderPicker(s);
    else if (select.value !== (s.selectedPlaylistId ?? '')) select.value = s.selectedPlaylistId ?? '';
    const rowsChanged = s.tracks !== prev.tracks || s.tracksLoading !== prev.tracksLoading || list.childElementCount === 0;
    if (rowsChanged) renderRows(s);
    if (rowsChanged || s.track?.uri !== prev.track?.uri) renderCurrent(s);
    renderFooter(s);
  });
}

export async function reloadPlaylists() {
  try {
    const playlists = await getMyPlaylists();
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
const escapeAttr = escapeHtml;
