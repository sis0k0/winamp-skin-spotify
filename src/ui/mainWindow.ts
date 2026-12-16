import { logout } from '../auth';
import { controls } from '../spotify/player';
import { formatTime, persist, store, type State } from '../state';
import { drawTime, TIME_H, TIME_W } from './lcdFont';
import { slider } from './slider';
import { toggleSetup } from './setup';
import { toggleBigVis } from '../vis/visWindow';
import { openMarketplace } from '../market/open';
import { onWszChange } from '../wsz/active';
import { drawSkinTime, hasSkinDigits, setSkinText } from '../wsz/render';
import { customSpecs, onCustomChange } from '../customSkins';
import { toggleBuilder } from './skinBuilder';
import { getSkin, SKINS, swatchGradient } from '../skins';
import { mountVisualizer, VIS_H, VIS_W } from './visualizer';
import prevIcon from '../assets/prev.svg?raw';
import playIcon from '../assets/play.svg?raw';
import pauseIcon from '../assets/pause.svg?raw';
import stopIcon from '../assets/stop.svg?raw';
import nextIcon from '../assets/next.svg?raw';
import ejectIcon from '../assets/eject.svg?raw';
import repeatIcon from '../assets/repeat.svg?raw';
import logoIcon from '../assets/logo.svg?raw';

const IDLE_TEXT = 'WINAMP-STYLE PLAYER FOR SPOTIFY';

const html = /* html */ `
  <div class="titlebar" data-drag>
    <button class="tb-btn tb-menu" title="Toggle double size (Ctrl+D)"></button>
    <div class="tb-stripes"></div>
    <div class="tb-title">WINAMP</div>
    <div class="tb-stripes"></div>
    <div class="tb-shade-info"></div>
    <button class="tb-btn tb-min" title="Toggle playlist">_</button>
    <button class="tb-btn tb-shade" title="Windowshade mode">=</button>
    <button class="tb-btn tb-close" title="Log out">x</button>
  </div>

  <div class="body">
    <div class="clutter">
      <button data-clutter="o" title="Spotify setup / account">O</button>
      <button data-clutter="a" title="Skin marketplace (M)">A</button>
      <button data-clutter="i" title="Track info">I</button>
      <button data-clutter="d" title="Double size">D</button>
      <button data-clutter="v" title="Visualization window (Ctrl+Shift+K)">V</button>
    </div>

    <div class="lcd-panel">
      <div class="play-ind"></div>
      <canvas class="time" width="${TIME_W}" height="${TIME_H}" title="Click: elapsed / remaining"></canvas>
      <canvas class="vis" width="${VIS_W}" height="${VIS_H}" title="Click: bars / oscilloscope"></canvas>
    </div>

    <div class="marquee lcd-box" title="Song title"><div class="marquee-text"></div></div>

    <div class="lcd-box kbps">256</div><span class="label kbps-label">kbps</span>
    <div class="lcd-box khz">44</div><span class="label khz-label">khz</span>
    <span class="label mono">mono</span>
    <span class="label stereo">stereo</span>

    <div class="slider volume" title="Volume"><div class="thumb"></div></div>
    <div class="slider balance" title="Balance"><div class="thumb"></div></div>
    <button class="toggle eq" title="Equalizer">EQ</button>
    <button class="toggle pl" title="Playlist">PL</button>

    <div class="slider seek" title="Seek"><div class="thumb"></div></div>

    <div class="transport">
      <button class="tbtn prev" title="Previous (Z)">${prevIcon}</button>
      <button class="tbtn play" title="Play (X)">${playIcon}</button>
      <button class="tbtn pause" title="Pause (C)">${pauseIcon}</button>
      <button class="tbtn stop" title="Stop (V)">${stopIcon}</button>
      <button class="tbtn next" title="Next (B)">${nextIcon}</button>
    </div>
    <button class="tbtn eject" title="Open playlist (L)">${ejectIcon}</button>
    <button class="toggle shuffle" title="Shuffle (S)"><i class="led"></i>SHUFFLE</button>
    <button class="toggle repeat" title="Repeat (R)"><i class="led"></i>${repeatIcon}<b class="one">1</b></button>
    <div class="logo" title="Winamp-style player for Spotify">${logoIcon}</div>

    <div class="skins">
      <span class="skins-label">SKIN</span>
      <button class="skin-page prev" title="Previous skins" aria-label="Previous skins">&lt;</button>
      <span class="skin-list"></span>
      <button class="skin-page next" title="More skins" aria-label="More skins">&gt;</button>
      <button class="skin-new" title="Build your own skin" aria-label="Skin builder">+</button>
      <button class="toggle skins-more" title="Skin marketplace: thousands of classic skins, all free (M)">SKINS…</button>
      <span class="skin-name"></span>
    </div>
  </div>
`;

export function mountMainWindow(root: HTMLElement) {
  const win = document.createElement('div');
  win.className = 'window main-window';
  win.innerHTML = html;
  root.appendChild(win);

  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => win.querySelector<T>(sel)!;

  const timeCanvas = $<HTMLCanvasElement>('canvas.time');
  const timeCtx = timeCanvas.getContext('2d')!;
  const playInd = $('.play-ind');
  const marquee = $('.marquee');
  const marqueeText = $('.marquee-text');
  const shadeInfo = $('.tb-shade-info');

  mountVisualizer($<HTMLCanvasElement>('canvas.vis'));

  // ---- Sliders ----
  const seek = slider($('.seek'), {
    width: 248,
    thumbW: 29,
    value: () => {
      const s = store.get();
      return s.durationMs ? s.positionMs / s.durationMs : 0;
    },
    onInput: (f) => {
      const d = store.get().durationMs;
      store.set({ hint: `SEEK TO: ${formatTime(f * d)}/${formatTime(d)} (${Math.round(f * 100)}%)` });
    },
    onCommit: (f) => {
      store.set({ hint: null });
      if (store.get().track) controls.seek(f * store.get().durationMs);
    },
  });

  const volume = slider($('.volume'), {
    width: 68,
    thumbW: 14,
    value: () => store.get().volume,
    onInput: (f) => {
      store.set({ hint: `VOLUME: ${Math.round(f * 100)}%` });
      controls.setVolume(f);
    },
    onCommit: () => store.set({ hint: null }),
  });

  // Balance is decorative: the SDK has no panning. It still behaves like the original.
  let balance = 0.5;
  const balanceSlider = slider($('.balance'), {
    width: 38,
    thumbW: 14,
    value: () => balance,
    onInput: (f) => {
      balance = Math.abs(f - 0.5) < 0.08 ? 0.5 : f;
      // Classic skins have 28 balance frames: centre (0) to fully panned (27).
      $('.balance').style.setProperty('--bal-frame', String(Math.round(Math.abs(balance - 0.5) * 2 * 27)));
      const pct = Math.round(Math.abs(balance - 0.5) * 200);
      store.set({ hint: `BALANCE: ${pct === 0 ? 'CENTER' : `${pct}% ${balance < 0.5 ? 'LEFT' : 'RIGHT'}`}` });
    },
    onCommit: () => {
      store.set({ hint: null });
      balanceSlider.render();
    },
  });

  // ---- Buttons ----
  const on = (sel: string, fn: () => void) => $(sel).addEventListener('click', fn);
  on('.tbtn.prev', () => controls.prev());
  on('.tbtn.play', () => controls.play());
  on('.tbtn.pause', () => controls.pause());
  on('.tbtn.stop', () => controls.stop());
  on('.tbtn.next', () => controls.next());
  on('.tbtn.eject', () => togglePlaylist(true));
  on('.toggle.pl', () => togglePlaylist());
  on('.toggle.eq', () => toggleEq());
  on('.toggle.shuffle', () => controls.toggleShuffle());
  on('.toggle.repeat', () => controls.cycleRepeat());
  on('.tb-menu', () => toggleScale());
  on('.tb-min', () => togglePlaylist());
  on('.tb-shade', () => store.set({ shaded: !store.get().shaded }));
  on('.tb-close', () => confirmLogout());
  on('[data-clutter="o"]', () => toggleSetup());
  on('[data-clutter="d"]', () => toggleScale());
  on('[data-clutter="v"]', () => toggleBigVis());
  on('[data-clutter="a"]', () => openMarketplace());
  on('.skins-more', () => openMarketplace());
  on('[data-clutter="i"]', () => {
    const t = store.get().track;
    if (t) showInfo(`${t.artists} - ${t.name} [${t.album}]`);
  });
  win.querySelector('.titlebar')!.addEventListener('dblclick', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    store.set({ shaded: !store.get().shaded });
  });

  timeCanvas.addEventListener('click', () => {
    const timeMode = store.get().timeMode === 'elapsed' ? 'remaining' : 'elapsed';
    store.set({ timeMode });
    persist('wa.timeMode', timeMode);
  });
  marquee.addEventListener('click', () => controls.dismissMessage());

  // Mouse wheel anywhere on the window adjusts volume.
  win.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      controls.setVolume(store.get().volume + (e.deltaY < 0 ? 0.05 : -0.05));
      flashHint(`VOLUME: ${Math.round(store.get().volume * 100)}%`);
    },
    { passive: false },
  );

  // ---- Marquee ----
  let infoText: string | null = null;
  let infoTimer: number | undefined;
  function showInfo(text: string) {
    infoText = text.toUpperCase();
    clearTimeout(infoTimer);
    infoTimer = window.setTimeout(() => (infoText = null), 6000);
  }

  let hintTimer: number | undefined;
  function flashHint(text: string) {
    store.set({ hint: text });
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => store.set({ hint: null }), 800);
  }

  function marqueeContent(s: State): { text: string; scroll: boolean } {
    if (s.hint) return { text: s.hint, scroll: false };
    if (s.message) return { text: s.message.text, scroll: true };
    if (infoText) return { text: infoText, scroll: true };
    if (s.track) {
      const idx = s.tracks.findIndex((t) => t.uri === s.track!.uri || t.uri === s.track!.linkedUri);
      const num = idx >= 0 && s.contextUri && s.playlists.some((p) => p.uri === s.contextUri && p.id === s.selectedPlaylistId) ? `${idx + 1}. ` : '';
      return { text: `${num}${s.track.artists} - ${s.track.name} (${formatTime(s.durationMs)})`.toUpperCase(), scroll: true };
    }
    return { text: IDLE_TEXT, scroll: true };
  }

  let shownText = '';
  let offset = 0;
  let loopWidth = 0;
  let lastStep = 0;
  function tickMarquee(now: number) {
    requestAnimationFrame(tickMarquee);
    const { text, scroll } = marqueeContent(store.get());
    if (text !== shownText) {
      shownText = text;
      offset = 0;
      // Classic skins draw the title with their TEXT.BMP pixel font.
      setSkinText(marqueeText, text);
      marqueeText.style.transform = '';
      loopWidth = 0;
      // Only scroll when the text doesn't fit.
      if (scroll && marqueeText.scrollWidth > marquee.clientWidth) {
        setSkinText(marqueeText, `${text}  ***  ${text}  ***  `);
        loopWidth = marqueeText.scrollWidth / 2;
      }
      lastStep = now + 1000; // brief pause before scrolling
    }
    if (!loopWidth || now - lastStep < 60) return;
    lastStep = now;
    offset = (offset + 1) % Math.round(loopWidth);
    marqueeText.style.transform = `translateX(${-offset}px)`;
  }
  requestAnimationFrame(tickMarquee);

  // Classic skin changed: redraw everything that uses its fonts.
  const renderSkinText = () => {
    shownText = '';
    setSkinText($('.kbps'), '256');
    setSkinText($('.khz'), '44');
    const digits = hasSkinDigits();
    timeCanvas.width = digits ? 63 : TIME_W;
    timeCanvas.height = digits ? 13 : TIME_H;
  };
  onWszChange(renderSkinText);

  // ---- Render state ----
  store.subscribe((s) => {
    win.classList.toggle('shaded', s.shaded);
    win.classList.toggle('error', s.message?.kind === 'error');

    const noTime = !s.track || s.stopped;
    const remaining = s.timeMode === 'remaining' && !noTime;
    const shown = remaining ? s.durationMs - s.positionMs : s.positionMs;
    if (hasSkinDigits()) drawSkinTime(timeCtx, noTime ? 0 : shown, remaining, !s.track);
    else drawTime(timeCtx, noTime ? 0 : shown, remaining, getSkin(s.skin).lcd, !s.track);
    shadeInfo.textContent = s.track ? `${remaining ? '-' : ''}${formatTime(noTime ? 0 : shown)}` : '';

    playInd.dataset.state = !s.track || s.stopped ? 'stopped' : s.paused ? 'paused' : 'playing';
    win.classList.toggle('playing', !!s.track && !s.paused);

    $('.toggle.shuffle').classList.toggle('on', s.shuffle);
    $('.toggle.repeat').classList.toggle('on', s.repeat !== 'off');
    $('.toggle.repeat').classList.toggle('one', s.repeat === 'track');
    $('.toggle.pl').classList.toggle('on', s.playlistOpen);
    $('.toggle.eq').classList.toggle('on', s.eqOpen);

    const vol = $('.volume');
    vol.style.setProperty('--vol-hue', String(Math.round(120 - s.volume * 120)));
    vol.style.setProperty('--vol-frame', String(Math.round(s.volume * 27)));

    win.querySelectorAll<HTMLElement>('.skin-swatch').forEach((b) => b.classList.toggle('active', b.dataset.skin === s.skin));
    $('.skin-name').textContent = getSkin(s.skin).name.toUpperCase();

    seek.render();
    volume.render();
    balanceSlider.render();
  });

  // Skin selector: every skin (built-in, then custom) a few at a time; < > on the ends cycle through them.
  const PAGE = 5;
  let page = 0;
  const skinList = $('.skin-list');
  const allSkins = () => [...SKINS, ...customSpecs().map((c) => getSkin(c.id))];
  const pageCount = () => Math.max(1, Math.ceil(allSkins().length / PAGE));
  const renderSwatches = () => {
    const all = allSkins();
    page = Math.max(0, Math.min(pageCount() - 1, page));
    const esc = (t: string) => t.replace(/[&<>"]/g, '');
    skinList.innerHTML = all
      .slice(page * PAGE, page * PAGE + PAGE)
      .map(
        (k) =>
          `<button class="skin-swatch" data-skin="${k.id}" title="${esc(k.name)}" aria-label="${esc(k.name)} skin" style="--sw:${swatchGradient(k)}"></button>`,
      )
      .join('');
    const single = pageCount() < 2;
    win.querySelectorAll<HTMLButtonElement>('.skin-page').forEach((b) => {
      b.disabled = single;
      b.title = single ? 'All your skins are shown' : `Skins ${page + 1}/${pageCount()}`;
    });
    const active = store.get().skin;
    skinList.querySelectorAll<HTMLElement>('.skin-swatch').forEach((b) => b.classList.toggle('active', b.dataset.skin === active));
  };
  /** Show the page that holds the given skin (if it is in the list). */
  const showPageOf = (id: string) => {
    const at = allSkins().findIndex((k) => k.id === id);
    if (at < 0 || Math.floor(at / PAGE) === page) return false;
    page = Math.floor(at / PAGE);
    return true;
  };
  const turn = (dir: number) => {
    page = (page + dir + pageCount()) % pageCount();
    renderSwatches();
  };
  on('.skin-page.prev', () => turn(-1));
  on('.skin-page.next', () => turn(1));
  let lastSkin = '';
  store.subscribe((s) => {
    if (s.skin === lastSkin) return;
    lastSkin = s.skin;
    // Follow the active skin to its page (e.g. after saving one, or picking one elsewhere).
    if (showPageOf(s.skin)) renderSwatches();
  });
  skinList.addEventListener('click', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.skin-swatch')?.dataset.skin;
    if (id) setSkin(id);
  });
  on('.skin-new', () => toggleBuilder());
  onCustomChange(() => {
    showPageOf(store.get().skin);
    renderSwatches();
  });
  showPageOf(store.get().skin);
  renderSwatches();
}

export function toggleEq(force?: boolean) {
  const eqOpen = force ?? !store.get().eqOpen;
  store.set({ eqOpen });
  persist('wa.eqOpen', eqOpen);
}

export function togglePlaylist(force?: boolean) {
  const playlistOpen = force ?? !store.get().playlistOpen;
  store.set({ playlistOpen });
  persist('wa.playlistOpen', playlistOpen);
}

export function setSkin(id: string) {
  const skin = id.startsWith('wsz:') ? id : getSkin(id).id;
  store.set({ skin });
  persist('wa.skin', skin);
}

export function toggleScale() {
  const scale = store.get().scale === 2 ? 1 : 2;
  store.set({ scale });
  persist('wa.scale', scale);
}

function confirmLogout() {
  if (confirm('Log out of Spotify?')) logout();
}
