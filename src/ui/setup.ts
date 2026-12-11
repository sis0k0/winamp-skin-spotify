// SPOTIFY SETUP window: lets each visitor use their own free Spotify developer app
// (Spotify limits every app to 5 allowlisted users), or the site's default app.

import { clientIdSource, getClientId, hasDefaultClientId, isValidClientId, login, logout, REDIRECT_URI, setClientId } from '../auth';
import { reportError } from '../spotify/player';
import { store } from '../state';

const DASHBOARD = 'https://developer.spotify.com/dashboard';

export function toggleSetup(force?: boolean) {
  store.set({ setupOpen: force ?? !store.get().setupOpen });
}

export function mountSetup(root: HTMLElement, before?: Element | null) {
  const win = document.createElement('div');
  win.className = 'window setup-window';
  win.innerHTML = /* html */ `
    <div class="titlebar">
      <div class="tb-stripes"></div>
      <div class="tb-title">SPOTIFY SETUP</div>
      <div class="tb-stripes"></div>
      <button class="tb-btn tb-close" title="Close">x</button>
    </div>
    <div class="setup-body">
      <div class="setup-status lcd-box"></div>

      <p class="setup-why">
        Spotify lets each developer app have only <b>5 users</b>, so everyone plays through their
        <b>own free Spotify app</b>. Setting it up takes about 2 minutes. You need <b>Spotify Premium</b>.
      </p>

      <ol class="setup-steps">
        <li>Open the <a href="${DASHBOARD}" target="_blank" rel="noopener">Spotify Developer Dashboard</a>, log in, and click <b>Create app</b>.</li>
        <li>Give it any name and description. Under <b>Redirect URIs</b>, add exactly:
          <div class="setup-copy">
            <code class="lcd-box setup-uri"></code>
            <button class="toggle setup-copy-btn" title="Copy">COPY</button>
          </div>
        </li>
        <li>Tick <b>Web API</b> and <b>Web Playback SDK</b>, accept the terms and <b>Save</b>.</li>
        <li>Open the app’s <b>Settings</b>, copy the <b>Client ID</b> and paste it here:</li>
      </ol>

      <div class="setup-form">
        <input class="setup-input" placeholder="32-character Client ID" spellcheck="false" autocomplete="off" maxlength="40" />
        <button class="toggle setup-save" disabled>SAVE &amp; LOG IN</button>
      </div>
      <div class="setup-error"></div>

      <details class="setup-friends">
        <summary>Let friends use your app</summary>
        In your app’s <b>Settings → User Management</b>, add each friend’s name and the email address
        of their Spotify account (up to 5 people including you). Each of them needs Premium.
      </details>

      <div class="setup-actions">
        <button class="toggle setup-default" title="Use the site's built-in app (invite-only)">USE DEFAULT APP</button>
        <button class="toggle setup-logout">LOG OUT</button>
      </div>
    </div>
  `;
  root.insertBefore(win, before ?? null);

  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => win.querySelector<T>(sel)!;
  const input = $<HTMLInputElement>('.setup-input');
  const save = $<HTMLButtonElement>('.setup-save');
  const error = $('.setup-error');
  const status = $('.setup-status');

  $('.setup-uri').textContent = REDIRECT_URI;
  $('.tb-close').addEventListener('click', () => toggleSetup(false));

  $('.setup-copy-btn').addEventListener('click', async () => {
    const btn = $('.setup-copy-btn');
    try {
      await navigator.clipboard.writeText(REDIRECT_URI);
      btn.textContent = 'COPIED';
    } catch {
      // Clipboard blocked: select the text so it can be copied by hand.
      const range = document.createRange();
      range.selectNodeContents($('.setup-uri'));
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
      btn.textContent = 'CTRL+C';
    }
    setTimeout(() => (btn.textContent = 'COPY'), 1500);
  });

  const validate = () => {
    const v = input.value.trim();
    const ok = isValidClientId(v);
    save.disabled = !ok;
    error.textContent = v && !ok ? 'A Client ID is 32 characters: digits 0–9 and letters a–f.' : '';
  };
  input.addEventListener('input', validate);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !save.disabled) save.click();
    e.stopPropagation(); // keep player shortcuts out of the text box
  });

  save.addEventListener('click', () => {
    try {
      setClientId(input.value);
      login().catch(reportError);
    } catch (err) {
      error.textContent = (err as Error).message;
    }
  });

  $('.setup-default').addEventListener('click', () => {
    setClientId(null);
    login().catch(reportError);
  });
  $('.setup-logout').addEventListener('click', () => logout());

  const renderStatus = () => {
    const source = clientIdSource();
    const id = getClientId();
    status.textContent =
      source === 'user'
        ? `USING YOUR APP …${id.slice(-6)}`
        : source === 'invited'
          ? `USING A FRIEND’S APP …${id.slice(-6)} (FROM AN INVITE)`
          : source === 'default'
          ? 'USING THE SITE’S DEFAULT APP (INVITE-ONLY)'
          : 'NO SPOTIFY APP SET UP YET';
    $('.setup-default').hidden = !hasDefaultClientId() || source === 'default';
    $('.setup-logout').hidden = !store.get().authed;
    if (source === 'user' && !input.value) input.value = id;
    validate();
  };

  let wasOpen = false;
  store.subscribe((s) => {
    win.hidden = !s.setupOpen;
    if (s.setupOpen && !wasOpen) {
      renderStatus();
      if (!input.value) input.focus();
    }
    wasOpen = s.setupOpen;
  });
}
