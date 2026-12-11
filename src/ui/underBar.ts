// A small bar under the player windows with always-visible shortcuts. It sits outside
// the skinned windows, so classic skins can't hide or repaint it.

import { openMarketplace } from '../market/open';
import { toggleBigVis } from '../vis/visWindow';
import { toggleInvite } from './invite';

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

export function mountUnderBar(root: HTMLElement) {
  const bar = document.createElement('div');
  bar.className = 'under-bar';
  bar.innerHTML = /* html */ `
    <button class="under-skins" title="Thousands of classic Winamp skins, all free">SKIN MARKETPLACE <kbd>M</kbd></button>
    <button class="under-vis" title="Big visualization window">VISUALIZER <kbd>${isMac ? 'CMD+SHIFT+K' : 'CTRL+SHIFT+K'}</kbd></button>
    <button class="under-invite" title="Let up to 4 friends play through your Spotify app">INVITE FRIENDS</button>
  `;
  root.appendChild(bar);
  // Spotify's in-browser player is desktop-only; say so where phone users will see it.
  const note = document.createElement('p');
  note.className = 'mobile-note';
  note.textContent = 'On phones you can browse, search and try skins, but Spotify only plays music in a computer browser.';
  root.appendChild(note);
  bar.querySelector('.under-skins')!.addEventListener('click', () => openMarketplace());
  bar.querySelector('.under-vis')!.addEventListener('click', () => toggleBigVis());
  bar.querySelector('.under-invite')!.addEventListener('click', () => toggleInvite());
}
