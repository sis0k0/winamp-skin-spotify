// INVITE FRIENDS window: let up to 4 friends play through your Spotify developer app.
//
// Spotify Development Mode apps allow 5 users (you + 4), and only the app's owner can
// add them, by email, in the developer dashboard. There's no API for that, so this
// window walks you through it and gives you an invite link. Opening the link switches
// a friend's player to your app (src/main.ts → acceptInvite).

import { clientIdSource, getClientId, inviteLink } from '../auth';
import { store } from '../state';
import { toggleSetup } from './setup';

const MAX_FRIENDS = 4; // Spotify: 5 users per Development Mode app, including you.

interface Friend {
  name: string;
  email: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const listKey = () => `wa.invites.${getClientId()}`;
function loadFriends(): Friend[] {
  try {
    return JSON.parse(localStorage.getItem(listKey()) ?? '[]');
  } catch {
    return [];
  }
}
function saveFriends(list: Friend[]) {
  try {
    localStorage.setItem(listKey(), JSON.stringify(list));
  } catch {
    /* storage unavailable */
  }
}

export function toggleInvite(force?: boolean) {
  store.set({ inviteOpen: force ?? !store.get().inviteOpen });
}

function mailto(email: string, link: string) {
  const subject = 'Join me on my Winamp-style Spotify player';
  const body = [
    'Hi!',
    '',
    'I added you to my Spotify app so you can use my retro Winamp-style player.',
    'Open this link and press play to log in with your Spotify Premium account:',
    '',
    link,
    '',
    'Works best in Chrome or Edge on a computer.',
  ].join('\n');
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function mountInvite(root: HTMLElement) {
  const win = document.createElement('div');
  win.className = 'window invite-window';
  win.hidden = true;
  win.innerHTML = /* html */ `
    <div class="titlebar">
      <div class="tb-stripes"></div>
      <div class="tb-title">INVITE FRIENDS</div>
      <div class="tb-stripes"></div>
      <button class="tb-btn tb-close" title="Close">x</button>
    </div>
    <div class="invite-body"></div>
  `;
  root.appendChild(win);
  const body = win.querySelector<HTMLElement>('.invite-body')!;
  win.querySelector('.tb-close')!.addEventListener('click', () => toggleInvite(false));

  function render() {
    const source = clientIdSource();
    const id = getClientId();

    if (source === 'none') {
      body.innerHTML = /* html */ `
        <p>To invite friends you need your own Spotify app first (about 2 minutes).</p>
        <div class="invite-actions"><button class="toggle invite-setup">SET UP MY SPOTIFY APP</button></div>`;
      body.querySelector('.invite-setup')!.addEventListener('click', () => toggleSetup(true));
      return;
    }
    if (source === 'invited') {
      body.innerHTML = /* html */ `
        <div class="invite-status lcd-box">YOU’RE USING A FRIEND’S APP …${esc(id.slice(-6))}</div>
        <p>Only the app’s owner can invite people (Spotify has them add each person by email).
        To invite your own friends, set up your own free Spotify app.</p>
        <div class="invite-actions"><button class="toggle invite-setup">USE MY OWN APP</button></div>`;
      body.querySelector('.invite-setup')!.addEventListener('click', () => toggleSetup(true));
      return;
    }

    const link = inviteLink(id);
    const friends = loadFriends();
    const full = friends.length >= MAX_FRIENDS;
    body.innerHTML = /* html */ `
      <div class="invite-status lcd-box">YOUR APP …${esc(id.slice(-6))} · ${friends.length} OF ${MAX_FRIENDS} FRIEND SPOTS NOTED</div>
      <p>Spotify lets <b>5 people</b> use your app: you + 4 friends. Each needs <b>Spotify Premium</b>.</p>
      <ol class="invite-steps">
        <li>Add their <b>Spotify account email</b> in your app’s settings, on the <b>User Management</b> tab:
          <a class="toggle invite-dash" href="https://developer.spotify.com/dashboard/${esc(id)}/settings" target="_blank" rel="noopener">OPEN MY APP SETTINGS ↗</a>
        </li>
        <li>Send them your invite link. Opening it sets everything up; they just press play.
          <div class="invite-link">
            <code class="lcd-box">${esc(link)}</code>
            <button class="toggle invite-copy">COPY</button>
            ${'share' in navigator ? '<button class="toggle invite-share">SHARE…</button>' : ''}
          </div>
        </li>
      </ol>
      <div class="invite-friends">
        <div class="invite-add">
          <input class="invite-email" type="email" placeholder="friend@example.com (their Spotify email)" spellcheck="false" ${full ? 'disabled' : ''} />
          <button class="toggle invite-add-btn" ${full ? 'disabled' : ''}>ADD</button>
        </div>
        <ul class="invite-list">
          ${friends
            .map(
              (f, i) => `<li><span title="${esc(f.email)}">${esc(f.email)}</span>
                <a class="toggle" href="${esc(mailto(f.email, link))}">EMAIL INVITE</a>
                <button class="toggle invite-remove" data-i="${i}" title="Forget">x</button></li>`,
            )
            .join('')}
        </ul>
        <p class="invite-note">${full ? 'All 4 friend spots are noted. ' : ''}This list is just a reminder kept in your
          browser. Spotify only counts the people you add on the User Management tab.</p>
      </div>
    `;

    const copyBtn = body.querySelector<HTMLButtonElement>('.invite-copy')!;
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(link);
        copyBtn.textContent = 'COPIED';
      } catch {
        const range = document.createRange();
        range.selectNodeContents(body.querySelector('.invite-link code')!);
        getSelection()?.removeAllRanges();
        getSelection()?.addRange(range);
        copyBtn.textContent = 'CTRL+C';
      }
      setTimeout(() => (copyBtn.textContent = 'COPY'), 1500);
    });
    body.querySelector('.invite-share')?.addEventListener('click', () => {
      navigator.share({ title: 'Winamp-style player for Spotify', text: 'Join me on my Winamp-style Spotify player:', url: link }).catch(() => undefined);
    });

    const email = body.querySelector<HTMLInputElement>('.invite-email')!;
    const add = () => {
      const v = email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
        email.focus();
        email.classList.add('bad');
        return;
      }
      const list = loadFriends();
      if (!list.some((f) => f.email.toLowerCase() === v.toLowerCase()) && list.length < MAX_FRIENDS) {
        list.push({ name: '', email: v });
        saveFriends(list);
      }
      render();
    };
    body.querySelector('.invite-add-btn')!.addEventListener('click', add);
    email.addEventListener('keydown', (e) => {
      e.stopPropagation(); // keep player shortcuts out of the text box
      email.classList.remove('bad');
      if (e.key === 'Enter') add();
    });
    body.querySelectorAll<HTMLElement>('.invite-remove').forEach((b) =>
      b.addEventListener('click', () => {
        const list = loadFriends();
        list.splice(Number(b.dataset.i), 1);
        saveFriends(list);
        render();
      }),
    );
  }

  let wasOpen = false;
  store.subscribe((s) => {
    win.hidden = !s.inviteOpen;
    if (s.inviteOpen && !wasOpen) render();
    wasOpen = s.inviteOpen;
  });
}
