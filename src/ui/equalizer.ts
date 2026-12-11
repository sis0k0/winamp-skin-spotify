// Equalizer window.
//
// Spotify's Web Playback SDK plays DRM-protected audio inside its own cross-origin
// iframe, so this page cannot filter it directly. The EQ engine window (src/engine)
// captures this tab's audio and applies the preamp and all 10 bands for real, so the
// controls are locked (with a "connect the engine" overlay) until it's live.

import { engineAvailable, openEngine } from '../eqEngineLink';
import { controls } from '../spotify/player';
import { getSkin } from '../skins';
import { EQ_BANDS, EQ_MAX_DB, store, type State } from '../state';
import { slider } from './slider';
import { toggleEq } from './mainWindow';
import { activeWsz } from '../wsz/active';
import { eqGraphArt } from '../wsz/render';

export const BAND_LABELS = ['60', '170', '310', '600', '1K', '3K', '6K', '12K', '14K', '16K'];

/** Original preset curves (dB per band, 60 Hz → 16 kHz). */
export const PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  Rock: [5, 3.5, 1.5, -1.5, -2.5, -1, 2, 4, 5, 5],
  Pop: [-1.5, 1, 3, 4.5, 3.5, 1, -0.5, -1, -1, -1.5],
  Dance: [7, 5.5, 2, 0, 0, -2.5, -3.5, -3, 0, 0],
  Classical: [0, 0, 0, 0, 0, 0, -3, -4, -4, -5.5],
  Jazz: [3, 2, 0.5, 1.5, -1, -1, 0, 1.5, 2.5, 3],
  Vocal: [-3, -2, 0, 3.5, 5, 4.5, 3, 1, -1, -2],
  'Bass Boost': [8, 6.5, 4.5, 2, 0, 0, 0, 0, 0, 0],
  'Treble Boost': [0, 0, 0, 0, 0, 1.5, 4, 6.5, 8, 8.5],
  Loudness: [6, 4, 0, 0, -2, 0, -1, -4.5, 4, 2],
  'Laptop Speakers': [-4, -2, 1, 3.5, 3, 2, 2.5, 4.5, 5.5, 6],
};

const RESP_W = 113;
const RESP_H = 19;
const SLIDER_LEN = 63;
const THUMB_LEN = 11;

const toFrac = (db: number) => (db + EQ_MAX_DB) / (2 * EQ_MAX_DB);
const toDb = (frac: number) => {
  const db = frac * 2 * EQ_MAX_DB - EQ_MAX_DB;
  // Snap to 0 near the middle, round to 0.5 dB.
  return Math.abs(db) < 0.75 ? 0 : Math.round(db * 2) / 2;
};
const fmtDb = (db: number) => `${db > 0 ? '+' : ''}${db.toFixed(1)} DB`;

const html = /* html */ `
  <div class="titlebar">
    <div class="tb-stripes"></div>
    <div class="tb-title">EQUALIZER</div>
    <div class="tb-stripes"></div>
    <button class="tb-btn tb-close" title="Close equalizer">x</button>
  </div>
  <div class="body">
    <button class="toggle eq-on" title="Equalizer on/off"><i class="led"></i>ON</button>
    <button class="toggle eq-engine" title="Real EQ: opens the EQ engine window"><i class="led"></i>ENGINE</button>
    <canvas class="eq-resp" width="${RESP_W}" height="${RESP_H}" title="Response curve"></canvas>
    <select class="toggle eq-presets" title="Load a preset">
      <option value="">PRESETS</option>
      ${Object.keys(PRESETS).map((name) => `<option value="${name}">${name}</option>`).join('')}
    </select>

    <button class="eq-lock" type="button"><span></span></button>
    <div class="eq-slider vslider preamp"><div class="thumb"></div></div>
    <span class="eq-label preamp-label">PREAMP</span>

    <span class="eq-scale top">+12db</span>
    <span class="eq-scale mid">+0db</span>
    <span class="eq-scale bot">-12db</span>

    ${BAND_LABELS.map(
      (l, i) => `
      <div class="eq-slider vslider band" data-band="${i}" data-label="${l}" style="left:${78 + i * 18}px">
        <div class="thumb"></div>
      </div>
      <span class="eq-label" style="left:${78 + i * 18 - 2}px">${l}</span>`,
    ).join('')}
  </div>
`;

export function mountEqualizer(root: HTMLElement) {
  const win = document.createElement('div');
  win.className = 'window eq-window';
  win.innerHTML = html;
  root.appendChild(win);

  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => win.querySelector<T>(sel)!;
  const resp = $<HTMLCanvasElement>('.eq-resp');
  const respCtx = resp.getContext('2d')!;
  const presets = $<HTMLSelectElement>('.eq-presets');

  $('.tb-close').addEventListener('click', () => toggleEq(false));
  // Everything below only works while the EQ engine is live (it's what applies the EQ).
  const locked = () => store.get().eqEngine !== 'live';
  const nudge = () => {
    store.set({ hint: engineAvailable() ? 'CONNECT THE EQ ENGINE FIRST (ENGINE BUTTON)' : 'THE EQUALIZER NEEDS CHROME OR EDGE' });
    setTimeout(() => store.get().hint?.startsWith('CONNECT THE EQ') && store.set({ hint: null }), 2500);
    engineBtn.classList.remove('nudge');
    void engineBtn.offsetWidth; // restart the animation
    engineBtn.classList.add('nudge');
  };
  $('.eq-on').addEventListener('click', () => (locked() ? nudge() : controls.setEq({ on: !store.get().eq.on })));
  $('.eq-lock').addEventListener('click', () => {
    nudge();
    if (engineAvailable()) openEngine();
  });
  const engineBtn = $<HTMLButtonElement>('.eq-engine');
  if (!engineAvailable()) {
    engineBtn.disabled = true;
    engineBtn.title = 'Real EQ needs Chrome or Edge on desktop';
  }
  engineBtn.addEventListener('click', () => openEngine());
  presets.addEventListener('change', () => {
    if (locked()) {
      presets.value = '';
      return nudge();
    }
    const curve = PRESETS[presets.value];
    if (curve) {
      controls.setEq({ bands: [...curve], on: true });
      store.set({ hint: `EQ PRESET: ${presets.value.toUpperCase()}` });
      setTimeout(() => store.set({ hint: null }), 1200);
    }
    presets.value = '';
  });

  // Preamp first, then the 10 bands (same order as the values used for sprite frames).
  const sliderEls = [$('.preamp'), ...win.querySelectorAll<HTMLElement>('.band')];
  const sliders = [
    slider($('.preamp'), {
      width: SLIDER_LEN,
      thumbW: THUMB_LEN,
      orientation: 'vertical',
      value: () => toFrac(store.get().eq.preamp),
      onInput: (f) => {
        const preamp = toDb(f);
        controls.setEq({ preamp });
        store.set({ hint: `PREAMP: ${fmtDb(preamp)}` });
      },
      onCommit: () => store.set({ hint: null }),
      onReset: () => controls.setEq({ preamp: 0 }),
    }),
    ...[...win.querySelectorAll<HTMLElement>('.band')].map((el) => {
      const i = Number(el.dataset.band);
      const setBand = (db: number) => {
        const bands = [...store.get().eq.bands];
        bands[i] = db;
        controls.setEq({ bands });
      };
      return slider(el, {
        width: SLIDER_LEN,
        thumbW: THUMB_LEN,
        orientation: 'vertical',
        value: () => toFrac(store.get().eq.bands[i]),
        onInput: (f) => {
          const db = toDb(f);
          setBand(db);
          store.set({ hint: `EQ ${BAND_LABELS[i]}HZ: ${fmtDb(db)}` });
        },
        onCommit: () => store.set({ hint: null }),
        onReset: () => setBand(0),
      });
    }),
  ];

  let prevEngine: State['eqEngine'] | null = null;
  function renderEngine(s: State) {
    const live = s.eqEngine === 'live';
    engineBtn.dataset.state = s.eqEngine;
    win.classList.toggle('engine-live', live);
    win.classList.toggle('eq-locked', !live);
    presets.disabled = !live;
    $('.eq-lock').hidden = live;
    $('.eq-lock span').textContent = !engineAvailable()
      ? 'THE EQUALIZER NEEDS CHROME OR EDGE'
      : s.eqEngine === 'waiting'
        ? 'START THE EQ ENGINE WINDOW TO USE THE EQUALIZER'
        : 'CLICK TO CONNECT THE EQ ENGINE';
    if (engineAvailable()) {
      engineBtn.title = {
        off: 'Real EQ: opens the EQ engine window',
        waiting: 'EQ engine open – click START there and share this tab with audio',
        live: 'EQ engine live: bands and preamp are applied to the audio',
        error: 'EQ engine has a problem – see its window',
      }[s.eqEngine];
    }
    $('.preamp').title = live
      ? 'Preamp: real gain (limited to avoid clipping). Double-click to reset.'
      : 'Preamp: connect the EQ engine to use it.';
    for (const el of win.querySelectorAll<HTMLElement>('.band')) {
      el.title = live ? `${el.dataset.label}Hz. Double-click to reset.` : `${el.dataset.label}Hz: connect the EQ engine to use it.`;
    }
  }

  let drawn = '';
  store.subscribe((s) => {
    win.hidden = !s.eqOpen;
    win.classList.toggle('eq-off', !s.eq.on);
    $('.eq-on').classList.toggle('on', s.eq.on);
    if (s.eqEngine !== prevEngine) {
      prevEngine = s.eqEngine;
      renderEngine(s);
    }
    for (const sl of sliders) sl.render();
    // Classic skins: pick each slider's background frame (28 frames, 14 per row).
    const fracs = [toFrac(s.eq.preamp), ...s.eq.bands.map(toFrac)];
    sliderEls.forEach((el, i) => {
      const frame = Math.round(fracs[i] * 27);
      el.style.setProperty('--fx', String(frame % 14));
      el.style.setProperty('--fy', String(Math.floor(frame / 14)));
    });
    const key = `${s.skin}|${activeWsz()?.id}|${s.eq.on}|${s.eq.bands.join(',')}`;
    if (key !== drawn) {
      drawn = key;
      drawResponse(respCtx, s);
    }
  });
}

/** Smooth curve through the band values (Catmull-Rom), drawn as pixel art. */
function drawResponse(ctx: CanvasRenderingContext2D, s: State) {
  const { lcd } = getSkin(s.skin);
  const mid = (RESP_H - 1) / 2;
  // Classic skins supply the graph background and a colour per row for the line.
  const art = eqGraphArt();
  if (art) {
    ctx.drawImage(art.bg, 0, 294, RESP_W, RESP_H, 0, 0, RESP_W, RESP_H);
  } else if (activeWsz()?.sprites.has('EQ_WINDOW_BACKGROUND')) {
    // Classic skin without graph art: let its EQ background show through, as Winamp does.
    ctx.clearRect(0, 0, RESP_W, RESP_H);
  } else {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, RESP_W, RESP_H);
    ctx.fillStyle = lcd.ghost;
    for (let x = 0; x < RESP_W; x += 2) ctx.fillRect(x, Math.round(mid), 1, 1);
  }

  const b = s.eq.bands;
  const at = (i: number) => b[Math.max(0, Math.min(EQ_BANDS - 1, i))];
  const valueAt = (x: number) => {
    const p = (x / (RESP_W - 1)) * (EQ_BANDS - 1);
    const i = Math.floor(p);
    const t = p - i;
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    return (
      0.5 *
      (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
    );
  };

  ctx.fillStyle = s.eq.on ? lcd.on : lcd.ghost;
  let prevY = -1;
  for (let x = 0; x < RESP_W; x++) {
    const db = Math.max(-EQ_MAX_DB, Math.min(EQ_MAX_DB, valueAt(x)));
    const y = Math.round(mid - (db / EQ_MAX_DB) * mid);
    const from = prevY < 0 ? y : prevY;
    const top = Math.min(from, y);
    const h = Math.max(1, Math.abs(from - y));
    if (art && s.eq.on) {
      for (let k = 0; k < h; k++) {
        ctx.fillStyle = art.lineColors[Math.min(RESP_H - 1, top + k)];
        ctx.fillRect(x, top + k, 1, 1);
      }
    } else {
      ctx.fillRect(x, top, 1, h);
    }
    prevY = y;
  }
}
