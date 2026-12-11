// Player-side link to the EQ engine window (see src/engine/main.ts).

import { engineSupported, openBus, type FromEngine, type ToEngine } from './eqBus';
import { controls } from './spotify/player';
import { store, type State } from './state';

const ENGINE_URL = '/eq-engine.html';
const ENGINE_NAME = 'wa-eq-engine';
const HEARTBEAT_TIMEOUT_MS = 2500;
const SPECTRUM_FRESH_MS = 300;

let engineWin: Window | null = null;
let lastBeat = 0;
let spectrum: number[] | null = null;
let spectrumAt = 0;

/** Real post-EQ spectrum from the engine (19 bars, 0..1), or null if none is arriving. */
export function getSpectrum(): number[] | null {
  return spectrum && performance.now() - spectrumAt < SPECTRUM_FRESH_MS ? spectrum : null;
}

export const engineAvailable = engineSupported;

const bus = openBus<FromEngine, ToEngine>((m) => {
  lastBeat = performance.now();
  switch (m.type) {
    case 'hello':
      sendState();
      setEngine('waiting');
      break;
    case 'status':
    case 'heartbeat':
      setEngine(m.state === 'live' ? 'live' : m.state === 'error' ? 'error' : 'waiting');
      break;
    case 'spectrum':
      spectrum = m.bars;
      spectrumAt = performance.now();
      break;
  }
});

function sendState() {
  const s = store.get();
  bus.post({ type: 'state', eq: s.eq, playing: !!s.track && !s.paused });
}

function setEngine(eqEngine: State['eqEngine']) {
  const prev = store.get().eqEngine;
  if (prev === eqEngine) return;
  store.set({ eqEngine });
  // The preamp moves between SDK volume (engine off) and real gain (engine live).
  if (prev === 'live' || eqEngine === 'live') controls.refreshVolume();
  if (eqEngine === 'live') flash('EQ ENGINE LIVE');
  else if (prev === 'live') flash('EQ ENGINE STOPPED');
}

let hintTimer: number | undefined;
function flash(text: string) {
  store.set({ hint: text });
  clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => store.get().hint === text && store.set({ hint: null }), 2000);
}

/** Open (or focus) the engine window. Must be called from a click. */
export function openEngine() {
  if (engineWin && !engineWin.closed) {
    engineWin.focus();
    return;
  }
  engineWin = window.open(ENGINE_URL, ENGINE_NAME, 'popup,width=340,height=200');
  if (!engineWin) {
    flash('ALLOW POPUPS TO OPEN THE EQ ENGINE');
    return;
  }
  lastBeat = performance.now(); // give the new window time to load before the heartbeat check
  setEngine('waiting');
}

export function initEqEngineLink() {
  // Keep the engine in sync with EQ settings and play state.
  store.subscribe((s, prev) => {
    if (s.eq !== prev.eq || s.paused !== prev.paused || s.track !== prev.track) sendState();
  });
  // Ask an already-open engine (e.g. after a player reload) to report in.
  bus.post({ type: 'ping' });
  // Engine window closed or crashed → fall back to SDK-volume preamp + visual bands.
  setInterval(() => {
    if (store.get().eqEngine !== 'off' && performance.now() - lastBeat > HEARTBEAT_TIMEOUT_MS) {
      spectrum = null;
      setEngine('off');
    }
  }, 1000);
}
