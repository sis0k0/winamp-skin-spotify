// Equalizer window.
//
// Spotify's Web Playback SDK plays DRM-protected audio inside its own cross-origin
// iframe, so the page cannot route it through Web Audio filters. The PREAMP is
// real (applied as a volume multiplier, see outputVolume in spotify/player.ts);
// the 10 bands are visual only: they shape the response curve and the visualizer.

import { controls } from '../spotify/player';
import { getSkin } from '../skins';
import { EQ_BANDS, EQ_MAX_DB, store, type State } from '../state';
import { slider } from './slider';
import { toggleEq } from './mainWindow';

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
    <button class="toggle eq-auto" disabled title="Auto presets need genre info, which Spotify doesn't provide"><i class="led"></i>AUTO</button>
    <canvas class="eq-resp" width="${RESP_W}" height="${RESP_H}" title="Response curve"></canvas>
    <select class="toggle eq-presets" title="Load a preset">
      <option value="">PRESETS</option>
      ${Object.keys(PRESETS).map((name) => `<option value="${name}">${name}</option>`).join('')}
    </select>

    <div class="eq-slider vslider preamp" title="Preamp: scales playback volume (can't exceed 100%). Double-click to reset."><div class="thumb"></div></div>
    <span class="eq-label preamp-label">PREAMP</span>

    <span class="eq-scale top">+12db</span>
    <span class="eq-scale mid">+0db</span>
    <span class="eq-scale bot">-12db</span>

    ${BAND_LABELS.map(
      (l, i) => `
      <div class="eq-slider vslider band" data-band="${i}" style="left:${78 + i * 18}px"
        title="${l}Hz (visual only: Spotify's protected audio can't be equalized in the browser). Double-click to reset.">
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
  $('.eq-on').addEventListener('click', () => controls.setEq({ on: !store.get().eq.on }));
  presets.addEventListener('change', () => {
    const curve = PRESETS[presets.value];
    if (curve) {
      controls.setEq({ bands: [...curve], on: true });
      store.set({ hint: `EQ PRESET: ${presets.value.toUpperCase()}` });
      setTimeout(() => store.set({ hint: null }), 1200);
    }
    presets.value = '';
  });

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

  let drawn = '';
  store.subscribe((s) => {
    win.hidden = !s.eqOpen;
    win.classList.toggle('eq-off', !s.eq.on);
    $('.eq-on').classList.toggle('on', s.eq.on);
    for (const sl of sliders) sl.render();
    const key = `${s.skin}|${s.eq.on}|${s.eq.bands.join(',')}`;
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
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, RESP_W, RESP_H);
  ctx.fillStyle = lcd.ghost;
  for (let x = 0; x < RESP_W; x += 2) ctx.fillRect(x, Math.round(mid), 1, 1);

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
    ctx.fillRect(x, top, 1, Math.max(1, Math.abs(from - y)));
    prevY = y;
  }
}
