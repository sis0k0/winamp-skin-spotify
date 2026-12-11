// SKIN MARKETPLACE: browse the Winamp Skin Museum (skins.webamp.org) and your
// installed skins. Everything is free; skins are fetched on demand, never hosted here.

import { SKINS, swatchGradient } from '../skins';
import { store } from '../state';
import {
  featured,
  installFile,
  installMuseumSkin,
  isInstalled,
  listInstalled,
  removeInstalled,
  search,
  skinName,
  tryMuseumSkin,
  useSkin,
  type InstalledSkin,
  type MuseumSkin,
} from '../wsz/library';

type Tab = 'featured' | 'search' | 'random' | 'mine';
const PAGE = 24;
const MUSEUM = 'https://skins.webamp.org/';
const BASE = import.meta.env.BASE_URL;

/** Original classic skins shipped with the app (see tools/skins/). Shown after the built-ins. */
const BUNDLED: MuseumSkin[] = [
  {
    md5: 'leafamp',
    filename: 'LeafAmp.wsz',
    nsfw: false,
    screenshot_url: `${BASE}skins/leafamp.png`,
    download_url: `${BASE}skins/LeafAmp.wsz`,
    museum_url: '',
  },
];

let overlay: HTMLElement | null = null;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const persistedSkin = () => {
  try {
    return JSON.parse(localStorage.getItem('wa.skin') ?? '"classic"') as string;
  } catch {
    return 'classic';
  }
};

export function openMarketplace() {
  if (overlay) return;
  overlay = document.createElement('div');
  overlay.className = 'market-overlay';
  overlay.innerHTML = /* html */ `
    <div class="market" role="dialog" aria-label="Skin marketplace">
      <header class="market-head">
        <div class="market-title">SKIN MARKETPLACE <span>· ALL FREE</span></div>
        <nav class="market-tabs">
          <button data-tab="featured" class="on">Featured</button>
          <button data-tab="search">Search</button>
          <button data-tab="random">Random</button>
          <button data-tab="mine">My skins</button>
        </nav>
        <input class="market-search" type="search" placeholder="Search 100,000+ classic skins…" spellcheck="false" hidden />
        <button class="market-shuffle" hidden>SHUFFLE</button>
        <button class="market-close" title="Close (Esc)">✕</button>
      </header>
      <div class="market-note"></div>
      <div class="market-grid"></div>
      <div class="market-more"><button hidden>LOAD MORE</button><span></span></div>
      <footer class="market-foot">
        Classic Winamp 2.x skins from the <a href="${MUSEUM}" target="_blank" rel="noopener">Winamp Skin Museum</a>
        by the Webamp project. Each skin © its author. Drop a <b>.wsz</b> file anywhere to install your own.
        <span class="market-tip">TRY previews a skin; GET keeps it.</span>
      </footer>
    </div>
  `;
  document.body.appendChild(overlay);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => overlay!.querySelector<T>(sel)!;
  const grid = $('.market-grid');
  const note = $('.market-note');
  const moreBtn = $<HTMLButtonElement>('.market-more button');
  const moreInfo = $('.market-more span');
  const searchInput = $<HTMLInputElement>('.market-search');

  let tab: Tab = 'featured';
  let offset = 0;
  let total = 0;
  let query = '';
  let token = 0;
  let loading = false;

  // ---- Closing: a skin that was only tried is undone ----
  const close = () => {
    if (!overlay) return;
    const kept = persistedSkin();
    if (store.get().skin !== kept) useSkin(kept);
    overlay.remove();
    overlay = null;
    document.removeEventListener('keydown', onKey, true);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
    // Keep player shortcuts (z/x/c/v/b…) from firing while browsing.
    if (overlay?.contains(e.target as Node) || e.target === document.body) e.stopPropagation();
  };
  document.addEventListener('keydown', onKey, true);
  $('.market-close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => e.target === overlay && close());

  // ---- Cards ----
  function museumCard(s: MuseumSkin, original = false) {
    const id = `wsz:${s.md5}`;
    const card = document.createElement('article');
    card.className = 'market-card';
    card.dataset.id = id;
    card.innerHTML = /* html */ `
      <div class="market-shot"><img loading="lazy" alt="" src="${esc(s.screenshot_url)}" />${original ? '<span class="market-badge">ORIGINAL</span>' : ''}</div>
      <div class="market-name" title="${esc(s.filename)}">${esc(skinName(s.filename))}</div>
      <div class="market-actions">
        <button class="try">TRY</button>
        <button class="get">GET · FREE</button>
        ${s.museum_url ? `<a class="museum" href="${esc(s.museum_url)}" target="_blank" rel="noopener" title="Open in the Skin Museum">↗</a>` : ''}
      </div>
      <div class="market-err"></div>
    `;
    const err = card.querySelector<HTMLElement>('.market-err')!;
    const run = async (btn: HTMLButtonElement, fn: () => Promise<void>) => {
      const label = btn.textContent;
      btn.textContent = '…';
      btn.disabled = true;
      err.textContent = '';
      try {
        await fn();
        markCurrent();
      } catch (e) {
        err.textContent = (e as Error).message || 'This skin can’t be used.';
      } finally {
        btn.textContent = label;
        btn.disabled = false;
      }
    };
    card.querySelector<HTMLButtonElement>('.try')!.addEventListener('click', (e) => run(e.currentTarget as HTMLButtonElement, () => tryMuseumSkin(s)));
    const get = card.querySelector<HTMLButtonElement>('.get')!;
    get.addEventListener('click', () =>
      run(get, async () => {
        await installMuseumSkin(s);
        get.textContent = 'INSTALLED ✓';
      }),
    );
    isInstalled(id).then((yes) => yes && (get.textContent = 'INSTALLED ✓'));
    return card;
  }

  function builtinCard(id: string, name: string, swatch: string) {
    const card = document.createElement('article');
    card.className = 'market-card builtin';
    card.dataset.id = id;
    card.innerHTML = /* html */ `
      <div class="market-shot" style="background:${swatch}">
        <img loading="lazy" alt="" src="${import.meta.env.BASE_URL}skins/${id}.png" />
        <span class="market-badge">ORIGINAL</span>
      </div>
      <div class="market-name">${esc(name)}</div>
      <div class="market-actions"><button class="apply">APPLY</button></div>
    `;
    card.querySelector('.apply')!.addEventListener('click', () => {
      useSkin(id);
      markCurrent();
    });
    return card;
  }

  function installedCard(s: InstalledSkin) {
    const card = document.createElement('article');
    card.className = 'market-card';
    card.dataset.id = s.id;
    card.innerHTML = /* html */ `
      <div class="market-shot">${s.screenshotUrl ? `<img loading="lazy" alt="" src="${esc(s.screenshotUrl)}" />` : '<span class="nofile">YOUR FILE</span>'}</div>
      <div class="market-name" title="${esc(s.name)}">${esc(s.name)}</div>
      <div class="market-actions">
        <button class="apply">APPLY</button>
        <button class="remove">REMOVE</button>
        ${s.museumUrl ? `<a class="museum" href="${esc(s.museumUrl)}" target="_blank" rel="noopener">↗</a>` : ''}
      </div>
    `;
    card.querySelector('.apply')!.addEventListener('click', () => {
      useSkin(s.id);
      markCurrent();
    });
    card.querySelector('.remove')!.addEventListener('click', async () => {
      await removeInstalled(s.id);
      if (store.get().skin === s.id) useSkin('classic');
      card.remove();
    });
    return card;
  }

  function markCurrent() {
    const cur = store.get().skin;
    grid.querySelectorAll<HTMLElement>('.market-card').forEach((c) => c.classList.toggle('current', c.dataset.id === cur));
  }

  // ---- Loading pages ----
  async function loadPage(reset: boolean) {
    if (loading && !reset) return;
    const my = ++token;
    loading = true;
    if (reset) {
      grid.replaceChildren();
      offset = 0;
      // The 5 original built-in skins always lead the Featured tab.
      // The original skins always lead the Featured tab: the built-ins, then our classic skins.
      if (tab === 'featured') {
        for (const k of SKINS) grid.appendChild(builtinCard(k.id, k.name, swatchGradient(k)));
        for (const b of BUNDLED) grid.appendChild(museumCard(b, true));
      }
    }
    note.textContent = '';
    moreBtn.hidden = true;
    moreInfo.textContent = 'Loading…';
    try {
      let skins: MuseumSkin[] = [];
      if (tab === 'featured') {
        const r = await featured(offset, PAGE);
        total = r.count;
        skins = r.skins;
      } else if (tab === 'random') {
        if (!total) total = (await featured(0, 1)).count;
        skins = (await featured(Math.floor(Math.random() * Math.max(1, total - PAGE)), PAGE)).skins;
      } else if (tab === 'search') {
        if (!query) {
          moreInfo.textContent = 'Type to search, e.g. “chrome”, “anime”, “matrix”, “pink”, “car”.';
          return;
        }
        skins = await search(query, offset, PAGE);
      }
      if (my !== token) return;
      for (const s of skins) grid.appendChild(museumCard(s));
      offset += PAGE;
      const more = tab === 'featured' ? offset < total : tab === 'search' && skins.length > 0;
      moreBtn.hidden = !more;
      moreInfo.textContent = grid.childElementCount ? '' : 'No skins found.';
      markCurrent();
    } catch (e) {
      if (my !== token) return;
      moreInfo.textContent = '';
      note.textContent = `Couldn’t reach the Skin Museum (${(e as Error).message}). Your installed skins still work.`;
    } finally {
      if (my === token) loading = false;
    }
  }

  async function showMine() {
    ++token;
    grid.replaceChildren();
    moreBtn.hidden = true;
    moreInfo.textContent = '';
    const upload = document.createElement('label');
    upload.className = 'market-card upload';
    upload.innerHTML = '<input type="file" accept=".wsz,.zip" hidden /><div class="market-shot"><span>＋ UPLOAD .WSZ</span></div><div class="market-name">Install a skin file</div>';
    upload.querySelector('input')!.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      try {
        await installFile(file);
        showMine();
      } catch (err) {
        note.textContent = (err as Error).message;
      }
    });
    grid.appendChild(upload);
    for (const k of SKINS) grid.appendChild(builtinCard(k.id, k.name, swatchGradient(k)));
    for (const s of await listInstalled()) grid.appendChild(installedCard(s));
    markCurrent();
  }

  function switchTab(next: Tab) {
    tab = next;
    overlay!.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === next));
    searchInput.hidden = next !== 'search';
    $('.market-shuffle').hidden = next !== 'random';
    if (next === 'mine') return void showMine();
    if (next === 'search') searchInput.focus();
    loadPage(true);
  }

  overlay.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab as Tab)));
  $('.market-shuffle').addEventListener('click', () => loadPage(true));
  moreBtn.addEventListener('click', () => loadPage(false));
  let debounce: number | undefined;
  searchInput.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = window.setTimeout(() => {
      query = searchInput.value.trim();
      loadPage(true);
    }, 400);
  });

  // Infinite scroll: load the next page when "LOAD MORE" scrolls into view.
  new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && !moreBtn.hidden) loadPage(false);
  }).observe(moreBtn);

  loadPage(true);
}

