// EQ engine window.
//
// Why a separate window: the Spotify SDK's audio is DRM-protected inside a
// cross-origin iframe, so the player page can't filter it. This window captures
// the player *tab* with Chrome's tab sharing (suppressLocalAudioPlayback mutes the
// original), runs it through real Web Audio filters, and plays the result. A tab
// can't do this to itself without feeding its own output back into the capture.

import '../styles/skin.css';
import { engineSupported, openBus, type EngineStatus, type FromEngine, type ToEngine } from '../eqBus';
import { applySkin, getSkin } from '../skins';
import type { EqState } from '../state';
import { AudioGraph } from './audioGraph';

const FRAME_MS = 33;
// Chrome's share picker is drawn inside this window; it needs room to list tabs.
const PICKER_SIZE = { w: 780, h: 640 };
const COMPACT_SIZE = { w: 340, h: 200 };
const SILENCE_DB = -90;
const SILENCE_WARN_MS = 5000;

const root = document.getElementById('engine')!;
root.innerHTML = /* html */ `
  <div class="window engine-window">
    <div class="titlebar">
      <div class="tb-stripes"></div>
      <div class="tb-title">EQ ENGINE</div>
      <div class="tb-stripes"></div>
    </div>
    <div class="engine-body">
      <div class="engine-row">
        <button class="toggle engine-start"><i class="led"></i><span>START</span></button>
        <div class="engine-meter lcd-box"><i></i></div>
      </div>
      <div class="engine-status lcd-box"></div>
      <p class="engine-help"></p>
    </div>
  </div>
`;

const startBtn = root.querySelector<HTMLButtonElement>('.engine-start')!;
const startLabel = startBtn.querySelector('span')!;
const meter = root.querySelector<HTMLElement>('.engine-meter i')!;
const statusEl = root.querySelector<HTMLElement>('.engine-status')!;
const help = root.querySelector<HTMLElement>('.engine-help')!;

const HELP_IDLE =
  'Click START, choose the Chrome tab that is playing the player, switch on “Also share tab audio”, then Share. Keep this window open.';
const HELP_LIVE = 'EQ is live. Keep this window open. Closing it or clicking “Stop sharing” returns to normal playback.';

// ---- Skin (follows the player's choice) ----
const skin = () => {
  try {
    applySkin(getSkin(JSON.parse(localStorage.getItem('wa.skin') ?? '""')));
  } catch {
    applySkin(getSkin(''));
  }
};
skin();
window.addEventListener('storage', (e) => e.key === 'wa.skin' && skin());

// ---- State ----
let graph: AudioGraph | null = null;
let stream: MediaStream | null = null;
let status: EngineStatus = 'idle';
let playing = false;
let silentSince = 0;
let eq: EqState = loadEq();

function loadEq(): EqState {
  try {
    const raw = JSON.parse(localStorage.getItem('wa.eq') ?? 'null');
    if (raw && Array.isArray(raw.bands)) return raw as EqState;
  } catch {
    /* ignore */
  }
  return { on: true, preamp: 0, bands: Array(10).fill(0) };
}

const bus = openBus<ToEngine, FromEngine>((m) => {
  if (m.type === 'state') {
    eq = m.eq;
    playing = m.playing;
    graph?.apply(eq);
  } else if (m.type === 'ping') {
    bus.post({ type: 'status', state: status });
  }
});

function setStatus(next: EngineStatus, text: string, message?: string) {
  status = next;
  statusEl.textContent = text.toUpperCase();
  statusEl.classList.toggle('error', next === 'error');
  startBtn.classList.toggle('on', next === 'live');
  startLabel.textContent = next === 'live' ? 'STOP' : 'START';
  help.textContent = next === 'live' ? HELP_LIVE : HELP_IDLE;
  document.title = next === 'live' ? 'EQ Engine – live' : 'EQ Engine';
  bus.post({ type: 'status', state: next, message });
}

function stop(text = 'Stopped', next: EngineStatus = 'idle', message?: string) {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  graph?.close();
  graph = null;
  meter.style.width = '0';
  setStatus(next, text, message);
}

/** Resize this popup (only works for script-opened windows; harmless otherwise). */
function resize({ w, h }: { w: number; h: number }) {
  try {
    if (window.outerWidth < w || window.outerHeight < h || w === COMPACT_SIZE.w) window.resizeTo(w, h);
  } catch {
    /* not resizable */
  }
}

async function start() {
  resize(PICKER_SIZE);
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'browser' },
      audio: {
        suppressLocalAudioPlayback: true,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      // Chrome picker hints: offer tabs only, and never this window itself.
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'exclude',
      monitorTypeSurfaces: 'exclude',
    } as DisplayMediaStreamOptions);
  } catch (err) {
    resize(COMPACT_SIZE);
    const denied = (err as DOMException).name === 'NotAllowedError';
    return stop(denied ? 'Sharing cancelled' : `Capture failed: ${(err as Error).message}`, denied ? 'idle' : 'error');
  }

  resize(COMPACT_SIZE);
  // Only the audio is needed; drop the video right away.
  stream.getVideoTracks().forEach((t) => t.stop());
  const [track] = stream.getAudioTracks();
  if (!track) return stop('No audio shared – tick “Also share tab audio”', 'error', 'No tab audio shared');
  track.addEventListener('ended', () => stop('Sharing stopped'));

  graph = new AudioGraph(track);
  graph.apply(eq);
  silentSince = 0;
  setStatus('live', 'Live – EQ active');
}

startBtn.addEventListener('click', () => (graph ? stop() : start()));

// ---- Frame loop: spectrum to the player, level meter, silence check ----
setInterval(() => {
  if (!graph) return;
  bus.post({ type: 'spectrum', bars: graph.spectrum() });

  const db = graph.levelDb();
  meter.style.width = `${Math.max(0, Math.min(100, ((db + 60) / 60) * 100))}%`;

  const now = performance.now();
  if (db > SILENCE_DB || !playing) {
    silentSince = 0;
    if (status === 'live' && statusEl.classList.contains('warn')) {
      statusEl.classList.remove('warn');
      statusEl.textContent = 'LIVE – EQ ACTIVE';
    }
  } else if (!silentSince) {
    silentSince = now;
  } else if (now - silentSince > SILENCE_WARN_MS && !statusEl.classList.contains('warn')) {
    statusEl.classList.add('warn');
    statusEl.textContent = 'NO SOUND – WRONG TAB SHARED?';
  }
}, FRAME_MS);

// Heartbeat so the player notices if this window goes away.
setInterval(() => bus.post({ type: 'heartbeat', state: status }), 1000);
window.addEventListener('pagehide', () => {
  stop();
  bus.close();
});

if (!engineSupported()) {
  startBtn.disabled = true;
  setStatus('error', 'Needs Chrome or Edge (desktop)');
  help.textContent = 'This browser can’t capture a tab’s audio and mute the original, so the real EQ isn’t available.';
} else {
  setStatus('idle', 'Ready – not capturing');
}
bus.post({ type: 'hello' });
