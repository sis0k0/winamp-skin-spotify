import './styles/skin.css';
import { handleCallback, hasClientId, isLoggedIn, onAuthLost, scheduleRefresh } from './auth';
import { getMe } from './spotify/api';
import { mountSetup, toggleSetup } from './ui/setup';
import { onRateLimit } from './spotify/api';
import { controls, initPlayer, reportError } from './spotify/player';
import { getSkin, applySkin } from './skins';
import { showMessage, store } from './state';
import { mountMainWindow, togglePlaylist, toggleScale } from './ui/mainWindow';
import { initEqEngineLink } from './eqEngineLink';
import { mountEqualizer } from './ui/equalizer';
import { mountVisWindow, toggleBigVis } from './vis/visWindow';
import { focusSearch, mountPlaylist, reloadPlaylists } from './ui/playlist';

function mountUi() {
  const stage = document.getElementById('stage')!;
  applySkin(getSkin(store.get().skin));
  mountMainWindow(stage);
  mountSetup(stage);
  mountEqualizer(stage);
  mountPlaylist(stage);
  mountVisWindow();
  initEqEngineLink();
  let applied = '';
  store.subscribe((s) => {
    // On the root so the visualization window (outside #stage) scales too.
    document.documentElement.style.setProperty('--scale', String(s.scale));
    if (s.skin !== applied) {
      applied = s.skin;
      applySkin(getSkin(s.skin));
    }
  });
}

function bindKeys() {
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('input, select, textarea')) return;

    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      toggleBigVis();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      toggleScale();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const s = store.get();
    switch (e.key.toLowerCase()) {
      case 'z': controls.prev(); break;
      case 'x': controls.play(); break;
      case 'c': controls.pause(); break;
      case 'v': controls.stop(); break;
      case 'b': controls.next(); break;
      case 'l': togglePlaylist(true); break;
      case 'j': togglePlaylist(true); focusSearch(); break;
      case 's': controls.toggleShuffle(); break;
      case 'r': controls.cycleRepeat(); break;
      case 'arrowleft': if (s.track) controls.seek(s.positionMs - 5000); break;
      case 'arrowright': if (s.track) controls.seek(s.positionMs + 5000); break;
      case 'arrowup': controls.setVolume(s.volume + 0.05); break;
      case 'arrowdown': controls.setVolume(s.volume - 0.05); break;
      default: return;
    }
    e.preventDefault();
  });
}

async function boot() {
  mountUi();
  bindKeys();

  if (!hasClientId()) {
    showMessage('Click here to set up Spotify', 'error', { action: 'setup' });
    toggleSetup(true);
    return;
  }

  try {
    await handleCallback();
  } catch (err) {
    // Most failures here are a wrong Client ID or a redirect URI missing from the app.
    showMessage(`Login failed: ${(err as Error).message} - check your app's Client ID and Redirect URI`, 'error', {
      action: 'setup',
    });
    toggleSetup(true);
    return;
  }

  if (!isLoggedIn()) {
    showMessage('Press play or click here to log in with Spotify', 'error', { action: 'login' });
    return;
  }

  store.set({ authed: true });
  scheduleRefresh();
  onAuthLost(() => {
    store.set({ authed: false });
    showMessage('Session expired - click here to log in', 'error', { action: 'login' });
  });
  onRateLimit((sec) => showMessage(`Rate limited by Spotify - retrying in ${sec}s`, 'info', { ms: sec * 1000 }));

  // Fail fast (with a clear message) if this account isn't allowlisted on the app.
  try {
    await getMe();
  } catch (err) {
    reportError(err);
    return;
  }

  reloadPlaylists();
  try {
    await initPlayer();
  } catch (err) {
    reportError(err);
  }
}

boot();
