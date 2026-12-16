import './styles/skin.css';
import { getClientId, handleCallback, hasClientId, isLoggedIn, isValidClientId, joinInvitedApp, onAuthLost, scheduleRefresh } from './auth';
import { getMe } from './spotify/api';
import { mountSetup, toggleSetup } from './ui/setup';
import { mountSkinBuilder } from './ui/skinBuilder';
import { onRateLimit } from './spotify/api';
import { controls, initPlayer, reportError } from './spotify/player';
import { getSkin, applySkin } from './skins';
import { showMessage, store } from './state';
import { mountMainWindow, togglePlaylist, toggleScale } from './ui/mainWindow';
import { initEqEngineLink } from './eqEngineLink';
import { mountEqualizer } from './ui/equalizer';
import { mountVisWindow, toggleBigVis } from './vis/visWindow';
import { focusSearch, mountPlaylist, reloadPlaylists } from './ui/playlist';
import { activeWsz, onWszChange } from './wsz/active';
import { openMarketplace } from './market/open';
import { isWszSkin } from './skins';
import { mountUnderBar } from './ui/underBar';
import { mountInvite } from './ui/invite';

/** Classic-skin code (unzip, IndexedDB, marketplace) loads only when needed. */
const library = () => import('./wsz/library');


/** Phones/tablets can't play Spotify in the browser (the Web Playback SDK is desktop-only). */
const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));

/**
 * The pixel scale actually used: the chosen 1×/2×, shrunk to fit narrow screens so the
 * 275px-wide windows never overflow (e.g. ~1.36× on a 390px phone).
 */
function fitScale(chosen: number) {
  const width = Math.min(window.innerWidth, screen.width || Infinity);
  const gutter = width < 600 ? 16 : 32;
  return Math.max(0.8, Math.min(chosen, (width - gutter) / 275));
}

function mountUi() {
  const stage = document.getElementById('stage')!;
  if (!isWszSkin(store.get().skin)) applySkin(getSkin(store.get().skin));
  mountMainWindow(stage);
  mountSetup(stage);
  mountSkinBuilder(stage);
  mountEqualizer(stage);
  mountPlaylist(stage);
  mountUnderBar(stage);
  mountInvite(stage);
  mountVisWindow();
  initEqEngineLink();
  let applied = '';
  store.subscribe((s) => {
    // On the root so the visualization window (outside #stage) scales too.
    document.documentElement.style.setProperty('--scale', String(fitScale(s.scale)));
    if (s.skin !== applied) {
      applied = s.skin;
      if (isWszSkin(s.skin) || activeWsz()) library().then((m) => m.showSkin(s.skin));
      else applySkin(getSkin(s.skin));
    }
  });
  // Re-render everything once a classic skin's bitmaps/palette are ready.
  onWszChange(() => store.set({}));
  // Re-fit the scale when the screen size or orientation changes.
  window.addEventListener('resize', () => store.set({}));

  // Drop a .wsz/.zip skin anywhere to install it.
  window.addEventListener('dragover', (e) => {
    if ([...(e.dataTransfer?.items ?? [])].some((i) => i.kind === 'file')) e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    const file = [...(e.dataTransfer?.files ?? [])].find((f) => /\.(wsz|zip)$/i.test(f.name));
    if (!file) return;
    e.preventDefault();
    library()
      .then((m) => m.installFile(file))
      .then(() => showMessage(`Skin installed: ${file.name}`, 'info'))
      .catch((err) => showMessage((err as Error).message, 'info', { ms: 6000 }));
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
    if (e.altKey && e.code === 'KeyS') {
      e.preventDefault();
      openMarketplace();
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
      case 'm': openMarketplace(); break;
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

/** Opened an invite link (?join=<clientId>)? Offer to switch to the friend's Spotify app. */
function acceptInvite() {
  const params = new URLSearchParams(location.search);
  const id = params.get('join');
  if (id === null) return;
  params.delete('join');
  history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : '') + location.hash);
  if (!isValidClientId(id)) return showMessage('That invite link looks broken - ask for a new one', 'info', { ms: 6000 });
  if (getClientId() === id.toLowerCase()) return showMessage('You already use the Spotify app from this invite', 'info');
  const ok = confirm(
    'You were invited to play through a friend\'s Spotify app.\n\n' +
      'You log in with your own Spotify Premium account; your friend can\'t see your password or what you play. ' +
      'They need to have added your Spotify email to their app.\n\nUse this invite?',
  );
  if (!ok) return;
  joinInvitedApp(id);
  showMessage('Invite accepted - press play or click here to log in', 'error', { action: 'login' });
}

async function boot() {
  mountUi();
  bindKeys();
  acceptInvite();
  if (isMobile) document.documentElement.classList.add('mobile');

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
