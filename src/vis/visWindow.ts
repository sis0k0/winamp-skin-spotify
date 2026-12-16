// VISUALIZATION window: a big, resizable, full-screen-capable visualizer with
// selectable styles. Lives outside #stage (as a sibling in <body>) so full screen
// isn't affected by the stage's CSS zoom.

import isButterchurnSupported from 'butterchurn/lib/isSupported.min.js';
import { getEngineFrame } from '../eqEngineLink';
import { getSkin, type VisModeId } from '../skins';
import { persist, store, type BigVisState } from '../state';
import { getFrame } from './audioFrame';
import type { MilkdropControls } from './modes/milkdrop';
import { paletteFor, type VisMode } from './palette';

export const MODE_NAMES: Record<VisModeId, string> = {
  milkdrop: 'MilkDrop',
  milkdrop2: 'MilkDrop 2 (insane)',
  hyperspace: 'Hyperspace',
  fractal: 'Fractal',
  waves: 'Waves',
  spectrum: 'Spectrum',
  tunnel: 'Tunnel',
  plasma: 'Plasma',
  scope: 'Scope',
  lissajous: 'Lissajous',
  radial: 'Radial',
  fire: 'Fire',
  ridges: 'Ridges',
  spectrogram: 'Spectrogram',
};

const LOADERS: Record<VisModeId, () => Promise<VisMode>> = {
  milkdrop: () => import('./modes/milkdrop').then((m) => new m.MilkdropMode()),
  milkdrop2: () => import('./modes/milkdrop').then((m) => new m.MilkdropMode(m.MILKDROP2)),
  hyperspace: () => import('./modes/hyperspace').then((m) => new m.HyperspaceMode()),
  fractal: () => import('./modes/fractal').then((m) => new m.FractalMode()),
  waves: () => import('./modes/waves').then((m) => new m.WavesMode()),
  spectrum: () => import('./modes/spectrum').then((m) => new m.SpectrumMode()),
  tunnel: () => import('./modes/tunnel').then((m) => new m.TunnelMode()),
  plasma: () => import('./modes/plasma').then((m) => new m.PlasmaMode()),
  scope: () => import('./modes/scope').then((m) => new m.ScopeMode()),
  lissajous: () => import('./modes/lissajous').then((m) => new m.LissajousMode()),
  radial: () => import('./modes/radial').then((m) => new m.RadialMode()),
  fire: () => import('./modes/fire').then((m) => new m.FireMode()),
  ridges: () => import('./modes/ridges').then((m) => new m.RidgesMode()),
  spectrogram: () => import('./modes/spectrogram').then((m) => new m.SpectrogramMode()),
};

const MIN = { w: 200, h: 150 };
const MAX = { w: 900, h: 700 };
/** Cap on rendered pixels per side, to keep the GPU/CPU cost sane. */
const MAX_DEVICE_PX = 1600;

/** Styles that are MilkDrop (have preset controls). */
const isMilkdrop = (id: VisModeId | null | undefined) => id === 'milkdrop' || id === 'milkdrop2';
/** Styles that need WebGL2. */
const NEEDS_GL = new Set<VisModeId>(['milkdrop', 'milkdrop2', 'hyperspace', 'fractal']);

const unwrapFn = <T>(m: T): T => ((m as { default?: T }).default ?? m);
let milkdropOk: boolean | null = null;
function milkdropSupported() {
  if (milkdropOk === null) {
    try {
      milkdropOk = !!unwrapFn(isButterchurnSupported)();
    } catch {
      milkdropOk = false;
    }
  }
  return milkdropOk;
}

function updateBigVis(patch: Partial<BigVisState>) {
  const bigVis = { ...store.get().bigVis, ...patch };
  store.set({ bigVis });
  persist('wa.bigVis', bigVis);
}

export function toggleBigVis(force?: boolean) {
  updateBigVis({ open: force ?? !store.get().bigVis.open });
}

/** The style actually shown: the user's choice, or the skin's default for AUTO. */
function effectiveMode(): VisModeId {
  const s = store.get();
  const mode = s.bigVis.mode === 'auto' ? getSkin(s.skin).visualizer : s.bigVis.mode;
  return NEEDS_GL.has(mode) && !milkdropSupported() ? 'waves' : mode;
}

export function mountVisWindow() {
  const win = document.createElement('div');
  win.className = 'window vis-window';
  win.innerHTML = /* html */ `
    <div class="titlebar">
      <div class="tb-stripes"></div>
      <div class="tb-title">VISUALIZATION</div>
      <div class="tb-stripes"></div>
      <button class="tb-btn tb-close" title="Close (Ctrl+Shift+K)">x</button>
    </div>
    <div class="vis-screen">
      <div class="vis-badge" title="Start the EQ ENGINE (in the equalizer window) so visuals follow the real audio">SIMULATED · START EQ ENGINE FOR REAL AUDIO</div>
      <div class="vis-loading">LOADING…</div>
    </div>
    <div class="vis-footer">
      <select class="toggle vis-mode" title="Visualization style"></select>
      <span class="vis-md">
        <button class="toggle vis-prev" title="Previous preset">◀</button>
        <button class="toggle vis-next" title="Next preset">▶</button>
        <button class="toggle vis-rnd" title="Random preset">RND</button>
        <button class="toggle vis-lock" title="Stop cycling presets"><i class="led"></i>LOCK</button>
        <span class="vis-preset"></span>
      </span>
      <span class="vis-spacer"></span>
      <button class="toggle vis-full" title="Full screen (Esc to exit)">FULL</button>
      <div class="vis-grip" title="Drag to resize"></div>
    </div>
  `;
  document.body.appendChild(win);

  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => win.querySelector<T>(sel)!;
  const screen = $('.vis-screen');
  const modeSelect = $<HTMLSelectElement>('.vis-mode');
  const presetLabel = $('.vis-preset');
  const badge = $('.vis-badge');
  const loading = $('.vis-loading');

  // ---- Style picker ----
  const renderOptions = () => {
    const s = store.get();
    const autoName = MODE_NAMES[getSkin(s.skin).visualizer];
    modeSelect.innerHTML = [
      `<option value="auto">AUTO (${autoName})</option>`,
      ...(Object.keys(MODE_NAMES) as VisModeId[]).map(
        (id) =>
          `<option value="${id}"${NEEDS_GL.has(id) && !milkdropSupported() ? ' disabled' : ''}>${MODE_NAMES[id]}${
            NEEDS_GL.has(id) && !milkdropSupported() ? ' (needs WebGL2)' : ''
          }</option>`,
      ),
    ].join('');
    modeSelect.value = s.bigVis.mode;
  };
  modeSelect.addEventListener('change', () => updateBigVis({ mode: modeSelect.value as BigVisState['mode'] }));

  $('.tb-close').addEventListener('click', () => toggleBigVis(false));
  $('.vis-full').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else screen.requestFullscreen().catch(() => undefined);
  });
  screen.addEventListener('dblclick', () => $('.vis-full').click());

  // ---- MilkDrop controls ----
  const md = () => (isMilkdrop(current?.id) ? (current as unknown as MilkdropControls) : null);
  $('.vis-prev').addEventListener('click', () => md()?.prev());
  $('.vis-next').addEventListener('click', () => md()?.next());
  $('.vis-rnd').addEventListener('click', () => md()?.random());
  $('.vis-lock').addEventListener('click', () => {
    updateBigVis({ locked: !store.get().bigVis.locked });
    md()?.setLocked(store.get().bigVis.locked);
  });

  let hintTimer: number | undefined;
  const showPreset = (name: string) => {
    presetLabel.textContent = name;
    presetLabel.title = name;
    store.set({ hint: `MILKDROP: ${name.toUpperCase()}` });
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => store.get().hint?.startsWith('MILKDROP:') && store.set({ hint: null }), 2500);
  };

  // ---- Resize grip ----
  const grip = $('.vis-grip');
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const start = { x: e.clientX, y: e.clientY, ...store.get().bigVis };
    const scale = store.get().scale;
    const move = (ev: PointerEvent) => {
      const w = Math.round(Math.max(MIN.w, Math.min(MAX.w, start.w + (ev.clientX - start.x) / scale)));
      const h = Math.round(Math.max(MIN.h, Math.min(MAX.h, start.h + (ev.clientY - start.y) / scale)));
      store.set({ bigVis: { ...store.get().bigVis, w, h } });
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      persist('wa.bigVis', store.get().bigVis);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
  });

  // ---- Mode lifecycle ----
  let current: VisMode | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let loadToken = 0;
  let wanted: VisModeId | null = null;
  let size = { w: 0, h: 0 };

  async function switchTo(id: VisModeId | null) {
    if (id === wanted) return;
    wanted = id;
    const token = ++loadToken;
    current?.stop();
    current = null;
    canvas?.remove();
    canvas = null;
    win.classList.toggle('milkdrop', isMilkdrop(id));
    presetLabel.textContent = '';
    if (!id) return;

    loading.hidden = false;
    let mode: VisMode;
    try {
      mode = await LOADERS[id]();
    } catch (err) {
      console.error(err);
      loading.textContent = 'FAILED TO LOAD';
      return;
    }
    if (token !== loadToken) return;
    loading.hidden = true;

    // A canvas can only ever have one context type, so each style gets a fresh one.
    canvas = document.createElement('canvas');
    canvas.className = 'vis-canvas';
    screen.prepend(canvas);
    size = { w: 0, h: 0 };
    syncSize();
    try {
      await mode.start(canvas);
    } catch (err) {
      console.error(err);
      loading.hidden = false;
      loading.textContent = 'THIS STYLE ISN’T SUPPORTED HERE';
      return;
    }
    if (token !== loadToken) return mode.stop();
    if (isMilkdrop(mode.id)) {
      const ctl = mode as unknown as MilkdropControls;
      ctl.onPreset = showPreset;
      (mode as unknown as { onCount: ((n: number) => void) | null }).onCount = (n) =>
        ($('.vis-rnd').title = `Random preset (${n} available)`);
      ctl.setLocked(store.get().bigVis.locked);
    }
    current = mode;
    size = { w: 0, h: 0 };
    syncSize();
  }

  /** Match the canvas backing store to its on-screen size. */
  function syncSize() {
    if (!canvas) return;
    const r = screen.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = Math.round(r.width * dpr);
    let h = Math.round(r.height * dpr);
    const k = Math.min(1, MAX_DEVICE_PX / Math.max(w, h, 1));
    w = Math.max(1, Math.round(w * k));
    h = Math.max(1, Math.round(h * k));
    if (w === size.w && h === size.h) return;
    size = { w, h };
    canvas.width = w;
    canvas.height = h;
    current?.resize(w, h);
  }

  // ---- Render loop ----
  let last = performance.now() / 1000;
  function frame(nowMs: number) {
    raf = 0;
    if (!store.get().bigVis.open || document.hidden) return;
    raf = requestAnimationFrame(frame);
    const t = nowMs / 1000;
    const dt = Math.min(0.1, t - last);
    last = t;
    syncSize();
    const f = getFrame(t);
    badge.hidden = !!getEngineFrame();
    if (current) current.render(f, t, dt, paletteFor(store.get().skin));
  }
  let raf = 0;
  const kick = () => {
    if (!raf && store.get().bigVis.open && !document.hidden) {
      last = performance.now() / 1000;
      raf = requestAnimationFrame(frame);
    }
  };
  document.addEventListener('visibilitychange', kick);
  document.addEventListener('fullscreenchange', () => {
    win.classList.toggle('fullscreen', document.fullscreenElement === screen);
    syncSize();
  });

  // ---- State → DOM ----
  let optionsKey = '';
  store.subscribe((s) => {
    const v = s.bigVis;
    win.hidden = !v.open;
    screen.style.width = `${v.w}px`;
    screen.style.height = `${v.h}px`;
    $('.vis-lock').classList.toggle('on', v.locked);

    const key = `${s.skin}|${v.mode}`;
    if (key !== optionsKey) {
      optionsKey = key;
      renderOptions();
    }
    switchTo(v.open ? effectiveMode() : null);
    kick();
  });
}
