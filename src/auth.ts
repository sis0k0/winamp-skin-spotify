// Authorization Code + PKCE, entirely in the browser (no client secret, no backend).

/** The site owner's app, baked in at build time (may be empty). */
const DEFAULT_CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID?.trim() ?? '';
const KEY_CLIENT_ID = 'wa.clientId';
/** Set when the Client ID came from a friend's invite link rather than the visitor's own app. */
const KEY_INVITED = 'wa.clientIdInvited';
/** Where the app is served from: '/' locally, '/<repo>/' on GitHub Pages. Always ends in '/'. */
const BASE = import.meta.env.BASE_URL;

/**
 * Where Spotify sends the user back after login: always this site's own <base>callback, so a
 * deployed build follows whatever address serves it. VITE_REDIRECT_URI can override it
 * in the dev server only, so a value in .env.local never leaks into a production build.
 */
export const REDIRECT_URI =
  (import.meta.env.DEV && import.meta.env.VITE_REDIRECT_URI?.trim()) || `${location.origin}${BASE}callback`;
const SCOPES = [
  'streaming',
  'user-read-email',
  'user-read-private',
  'user-read-playback-state',
  'user-modify-playback-state',
  'playlist-read-private',
  'user-library-read',
].join(' ');

const KEY_TOKENS = 'wa.tokens';
const KEY_VERIFIER = 'wa.pkce.verifier';
const KEY_STATE = 'wa.pkce.state';
const KEY_PENDING_CLIENT = 'wa.pkce.client';

/** Refresh this long before the access token actually expires. */
const REFRESH_MARGIN_MS = 2 * 60_000;

interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  /** The app that issued these tokens (refresh must use the same one). */
  client_id?: string;
  /** Space-separated scopes Spotify granted (missing on sessions from older versions). */
  scope?: string;
}

/** The session is unrecoverable (refresh rejected / login failed). User must log in again. */
export class AuthError extends Error {
  override name = 'AuthError';
}

// ---- Client ID: the visitor's own Spotify app, or the site's default ----

export const isValidClientId = (id: string) => /^[0-9a-f]{32}$/i.test(id.trim());

function userClientId(): string {
  try {
    return localStorage.getItem(KEY_CLIENT_ID)?.trim() ?? '';
  } catch {
    return '';
  }
}

export const hasDefaultClientId = () => isValidClientId(DEFAULT_CLIENT_ID);

/** The Client ID to use: the visitor's own app if set, else the site default. */
export function getClientId(): string {
  const own = userClientId();
  if (isValidClientId(own)) return own;
  return hasDefaultClientId() ? DEFAULT_CLIENT_ID : '';
}

export function clientIdSource(): 'user' | 'invited' | 'default' | 'none' {
  if (isValidClientId(userClientId())) return localStorage.getItem(KEY_INVITED) ? 'invited' : 'user';
  return hasDefaultClientId() ? 'default' : 'none';
}

/** Use your own app (or `null` for the site default). Changing apps ends the session. */
export function setClientId(id: string | null) {
  const next = id?.trim() ?? '';
  if (next && !isValidClientId(next)) throw new AuthError('A Client ID is 32 letters and digits (0-9, a-f)');
  const before = getClientId();
  if (next) localStorage.setItem(KEY_CLIENT_ID, next.toLowerCase());
  else localStorage.removeItem(KEY_CLIENT_ID);
  localStorage.removeItem(KEY_INVITED);
  // Tokens belong to the app that issued them.
  if (getClientId() !== before) localStorage.removeItem(KEY_TOKENS);
}

export const hasClientId = () => getClientId().length > 0;

/** Use a friend's Spotify app from an invite link (they must allowlist the visitor's email). */
export function joinInvitedApp(id: string) {
  setClientId(id);
  localStorage.setItem(KEY_INVITED, '1');
}

/** The invite link for the current app: opening it offers to switch to this app. */
export const inviteLink = (id = getClientId()) => `${location.origin}${BASE}?join=${id}`;

function randomString(length: number): string {
  // 64-char alphabet → no modulo bias. All chars are valid PKCE verifier chars.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => alphabet[b & 63]).join('');
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function loadTokens(): Tokens | null {
  try {
    const raw = localStorage.getItem(KEY_TOKENS);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
}

function saveTokens(t: Tokens) {
  localStorage.setItem(KEY_TOKENS, JSON.stringify(t));
}

export const isLoggedIn = () => loadTokens() !== null;

/** Whether the current session was granted `scope` (older sessions must log in again for new scopes). */
export const hasScope = (scope: string) => !!loadTokens()?.scope?.split(' ').includes(scope);

export async function login(): Promise<void> {
  const clientId = getClientId();
  if (!clientId) throw new AuthError('No Spotify app set up yet');
  const verifier = randomString(64);
  const state = randomString(16);
  localStorage.setItem(KEY_VERIFIER, verifier);
  localStorage.setItem(KEY_STATE, state);
  localStorage.setItem(KEY_PENDING_CLIENT, clientId);
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    state,
    code_challenge_method: 'S256',
    code_challenge: await challengeFor(verifier),
  });
  location.assign(`https://accounts.spotify.com/authorize?${params}`);
}

export function logout() {
  localStorage.removeItem(KEY_TOKENS);
  location.assign(BASE);
}

async function tokenRequest(body: Record<string, string>, previous?: Tokens): Promise<Tokens> {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new AuthError(json.error_description || json.error || `Token request failed (${res.status})`);
  }
  return {
    access_token: json.access_token,
    // Spotify may or may not rotate the refresh token.
    refresh_token: json.refresh_token ?? previous?.refresh_token,
    expires_at: Date.now() + Number(json.expires_in ?? 3600) * 1000,
    scope: json.scope ?? previous?.scope,
  };
}

/**
 * If the current URL is the OAuth redirect, finish the login.
 * Returns true if a callback was handled.
 */
export async function handleCallback(): Promise<boolean> {
  if (location.pathname !== new URL(REDIRECT_URI).pathname) return false;
  const params = new URLSearchParams(location.search);
  history.replaceState(null, '', BASE);

  const error = params.get('error');
  if (error) throw new AuthError(error === 'access_denied' ? 'Login cancelled' : error);

  const code = params.get('code');
  const verifier = localStorage.getItem(KEY_VERIFIER);
  const expectedState = localStorage.getItem(KEY_STATE);
  const clientId = localStorage.getItem(KEY_PENDING_CLIENT) || getClientId();
  localStorage.removeItem(KEY_VERIFIER);
  localStorage.removeItem(KEY_STATE);
  localStorage.removeItem(KEY_PENDING_CLIENT);
  if (!code || !verifier) throw new AuthError('Login response incomplete');
  if (params.get('state') !== expectedState) throw new AuthError('Login state mismatch');

  saveTokens(
    await tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
    }).then((t) => ({ ...t, client_id: clientId })),
  );
  return true;
}

const authLostListeners = new Set<(err: AuthError) => void>();
export const onAuthLost = (cb: (err: AuthError) => void) => authLostListeners.add(cb);

let refreshing: Promise<string> | null = null;
let refreshTimer: number | undefined;

async function refresh(current: Tokens): Promise<string> {
  try {
    const next = await tokenRequest(
      { grant_type: 'refresh_token', refresh_token: current.refresh_token, client_id: current.client_id || getClientId() },
      current,
    );
    next.client_id = current.client_id || getClientId();
    saveTokens(next);
    scheduleRefresh();
    return next.access_token;
  } catch (err) {
    if (err instanceof AuthError) {
      // Refresh token rejected: the session is gone. (Network errors keep the tokens.)
      localStorage.removeItem(KEY_TOKENS);
      for (const cb of authLostListeners) cb(err);
    }
    throw err;
  }
}

/** A valid access token, refreshing first if it is close to expiry (or if `force`). */
export async function getAccessToken(force = false): Promise<string> {
  const tokens = loadTokens();
  if (!tokens) throw new AuthError('Not logged in');
  if (!force && tokens.expires_at - Date.now() > REFRESH_MARGIN_MS) return tokens.access_token;
  refreshing ??= refresh(tokens).finally(() => (refreshing = null));
  return refreshing;
}

/** Proactively refresh shortly before expiry so the SDK never sees a stale token. */
export function scheduleRefresh() {
  clearTimeout(refreshTimer);
  const tokens = loadTokens();
  if (!tokens) return;
  const delay = Math.max(5_000, tokens.expires_at - Date.now() - REFRESH_MARGIN_MS);
  refreshTimer = window.setTimeout(() => {
    getAccessToken(true).catch(() => {
      // Network hiccup: try again in a bit. AuthErrors are reported via onAuthLost.
      if (isLoggedIn()) refreshTimer = window.setTimeout(scheduleRefresh, 30_000);
    });
  }, delay);
}
