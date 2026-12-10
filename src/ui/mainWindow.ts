import { logout } from '../auth';
import { controls } from '../spotify/player';
import { formatTime, persist, store, type State } from '../state';
import { drawTime, TIME_H, TIME_W } from './lcdFont';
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
      <button data-clutter="o" title="Log out">O</button>
      <button data-clutter="a" title="Always on top (n/a)" disabled>A</button>
      <button data-clutter="i" title="Track info">I</button>
      <button data-clutter="d" title="Double size">D</button>
      <button data-clutter="v" title="Visualizer mode">V</button>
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
    <button class="toggle eq" disabled title="Equalizer (n/a)">EQ</button>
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
      ${SKINS.map(
        (k) =>
          `<button class="skin-swatch" data-skin="${k.id}" title="${k.name}" aria-label="${k.name} skin" style="--sw:${swatchGradient(k)}"></button>`,
      ).join('')}
      <span class="skin-name"></span>
    </div>
  </div>
`;

interface SliderOpts {
  /** Logical (unscaled) widths of the groove and thumb. */
  width: number;
  thumbW: number;
  /** Fraction [0..1] the thumb should show when not being dragged. */
  value: () => number;
  onInput?: (frac: number) => void;
  onCommit?: (frac: number) => void;
}

/** A Winamp-style horizontal slider: groove + draggable thumb. */
function slider(el: HTMLElement, opts: SliderOpts) {
  const thumb = el.querySelector<HTMLElement>('.thumb')!;
  let dragging = false;
  let dragFrac = 0;

  const fracAt = (clientX: number) => {
    // Use ratios so this works regardless of CSS zoom.
    const r = el.getBoundingClientRect();
    const thumbPx = (opts.thumbW / opts.width) * r.width;
    return Math.max(0, Math.min(1, (clientX - r.left - thumbPx / 2) / (r.width - thumbPx)));
  };

  const place = (frac: number) => {
    thumb.style.left = `${Math.round(frac * (opts.width - opts.thumbW))}px`;
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    el.classList.add('dragging');
    el.setPointerCapture(e.pointerId);
    dragFrac = fracAt(e.clientX);
    place(dragFrac);
    opts.onInput?.(dragFrac);
  });
  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dragFrac = fracAt(e.clientX);
    place(dragFrac);
    opts.onInput?.(dragFrac);
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove('dragging');
    opts.onCommit?.(dragFrac);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);

  return {
    render() {
      if (!dragging) place(opts.value());
    },
    get dragging() {
      return dragging;
    },
  };
}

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
  on('.toggle.shuffle', () => controls.toggleShuffle());
  on('.toggle.repeat', () => controls.cycleRepeat());
  on('.tb-menu', () => toggleScale());
  on('.tb-min', () => togglePlaylist());
  on('.tb-shade', () => store.set({ shaded: !store.get().shaded }));
  on('.tb-close', () => confirmLogout());
  on('[data-clutter="o"]', () => confirmLogout());
  on('[data-clutter="d"]', () => toggleScale());
  on('[data-clutter="v"]', () => $<HTMLCanvasElement>('canvas.vis').click());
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
      marqueeText.textContent = text;
      marqueeText.style.transform = '';
      loopWidth = 0;
      // Only scroll when the text doesn't fit.
      if (scroll && marqueeText.scrollWidth > marquee.clientWidth) {
        marqueeText.textContent = `${text}  ***  ${text}  ***  `;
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

  // ---- Render state ----
  store.subscribe((s) => {
    win.classList.toggle('shaded', s.shaded);
    win.classList.toggle('error', s.message?.kind === 'error');

    const noTime = !s.track || s.stopped;
    const remaining = s.timeMode === 'remaining' && !noTime;
    const shown = remaining ? s.durationMs - s.positionMs : s.positionMs;
    drawTime(timeCtx, noTime ? 0 : shown, remaining, getSkin(s.skin).lcd, !s.track);
    shadeInfo.textContent = s.track ? `${remaining ? '-' : ''}${formatTime(noTime ? 0 : shown)}` : '';

    playInd.dataset.state = !s.track || s.stopped ? 'stopped' : s.paused ? 'paused' : 'playing';
    win.classList.toggle('playing', !!s.track && !s.paused);

    $('.toggle.shuffle').classList.toggle('on', s.shuffle);
    $('.toggle.repeat').classList.toggle('on', s.repeat !== 'off');
    $('.toggle.repeat').classList.toggle('one', s.repeat === 'track');
    $('.toggle.pl').classList.toggle('on', s.playlistOpen);

    const vol = $('.volume');
    vol.style.setProperty('--vol-hue', String(Math.round(120 - s.volume * 120)));

    win.querySelectorAll<HTMLElement>('.skin-swatch').forEach((b) => b.classList.toggle('active', b.dataset.skin === s.skin));
    $('.skin-name').textContent = getSkin(s.skin).name.toUpperCase();

    seek.render();
    volume.render();
  });

  win.querySelectorAll<HTMLElement>('.skin-swatch').forEach((b) =>
    b.addEventListener('click', () => setSkin(b.dataset.skin!)),
  );
}

export function togglePlaylist(force?: boolean) {
  const playlistOpen = force ?? !store.get().playlistOpen;
  store.set({ playlistOpen });
  persist('wa.playlistOpen', playlistOpen);
}

export function setSkin(id: string) {
  const skin = getSkin(id).id;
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
