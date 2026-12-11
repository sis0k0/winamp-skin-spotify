// A small bar under the player windows with always-visible shortcuts. It sits outside
// the skinned windows, so classic skins can't hide or repaint it.

import { openMarketplace } from '../market/open';
import { toggleBigVis } from '../vis/visWindow';

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

export function mountUnderBar(root: HTMLElement) {
  const bar = document.createElement('div');
  bar.className = 'under-bar';
  bar.innerHTML = /* html */ `
    <button class="under-skins" title="Thousands of classic Winamp skins, all free">SKIN MARKETPLACE <kbd>M</kbd></button>
    <button class="under-vis" title="Big visualization window">VISUALIZER <kbd>${isMac ? 'CMD+SHIFT+K' : 'CTRL+SHIFT+K'}</kbd></button>
  `;
  root.appendChild(bar);
  bar.querySelector('.under-skins')!.addEventListener('click', () => openMarketplace());
  bar.querySelector('.under-vis')!.addEventListener('click', () => toggleBigVis());
}
