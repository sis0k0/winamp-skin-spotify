// CUSTOM SKIN BUILDER window: pick colours and a few style options, watch the whole
// player change live, then save the result as a skin that appears in the SKIN selector.

import {
  customSpecs, deleteSpec, getSpec, hex6, newCustomId, PREVIEW_ID, saveSpec, skinFromSpec,
  type CustomSpec, type Finish,
} from '../customSkins';
import { applySkin, getSkin, registerSkin, swatchGradient, type Skin, type VisModeId } from '../skins';
import { store } from '../state';
import { MODE_NAMES } from '../vis/visWindow';
import { setSkin } from './mainWindow';

const COLORS: { key: keyof CustomSpec; label: string; hint: string }[] = [
  { key: 'chrome', label: 'WINDOW', hint: 'Window body / frame' },
  { key: 'buttons', label: 'BUTTONS', hint: 'Buttons and slider handles' },
  { key: 'accent', label: 'TITLE BAR', hint: 'Title bar stripes, links and logo' },
  { key: 'lcd', label: 'LCD TEXT', hint: 'Clock, song title and playlist text' },
  { key: 'lcdBg', label: 'LCD BG', hint: 'Display and playlist background' },
  { key: 'select', label: 'SELECTION', hint: 'Selected playlist row' },
  { key: 'bar1', label: 'VIS LOW', hint: 'Visualizer: bottom of the bars' },
  { key: 'bar2', label: 'VIS MID', hint: 'Visualizer: middle of the bars' },
  { key: 'bar3', label: 'VIS HIGH', hint: 'Visualizer: top of the bars' },
];

const FINISHES: { id: Finish; label: string }[] = [
  { id: 'flat', label: 'FLAT' },
  { id: 'metal', label: 'METAL' },
  { id: 'glossy', label: 'GLOSSY' },
];

export function toggleBuilder(force?: boolean) {
  store.set({ builderOpen: force ?? !store.get().builderOpen });
}

/** Seed a spec from whatever skin is active, so editing starts from what you see. */
function specFromSkin(skin: Skin): CustomSpec {
  const v = (k: string, fb: string) => hex6(skin.vars[k] ?? fb);
  return {
    id: newCustomId(),
    name: '',
    chrome: v('--chrome', '#3a3a4c'),
    buttons: v('--btn', '#b8b8c4'),
    accent: v('--title-on', '#e8c050'),
    lcd: hex6(skin.lcd.on),
    lcdBg: v('--lcd-bg', '#000000'),
    select: v('--pl-select', '#1a2a9a'),
    bar1: hex6(skin.vis.bars[0]),
    bar2: hex6(skin.vis.bars[1]),
    bar3: hex6(skin.vis.bars[2]),
    finish: 'metal',
    visualizer: skin.visualizer,
  };
}

export function mountSkinBuilder(root: HTMLElement, before?: Element | null) {
  const win = document.createElement('div');
  win.className = 'window builder-window';
  win.hidden = true;
  win.innerHTML = /* html */ `
    <div class="titlebar">
      <div class="tb-stripes"></div>
      <div class="tb-title">SKIN BUILDER</div>
      <div class="tb-stripes"></div>
      <button class="tb-btn tb-close" title="Close (unsaved changes are discarded)">x</button>
    </div>
    <div class="builder-body">
      <div class="b-name-row">
        <input class="b-name setup-input" placeholder="Name your skin" maxlength="16" spellcheck="false" autocomplete="off" />
        <div class="b-preview" title="Your skin's swatch"></div>
      </div>
      <div class="b-grid">
        ${COLORS.map(
          (c) =>
            `<label class="b-row" title="${c.hint}"><span>${c.label}</span><input type="color" data-key="${c.key}" /></label>`,
        ).join('')}
      </div>
      <div class="b-line">
        <span>FINISH</span>
        <div class="b-finish">
          ${FINISHES.map((f) => `<button class="toggle" data-finish="${f.id}">${f.label}</button>`).join('')}
        </div>
      </div>
      <div class="b-line">
        <span>VISUALIZER</span>
        <select class="pl-select b-vis">
          ${(Object.keys(MODE_NAMES) as VisModeId[]).map((id) => `<option value="${id}">${MODE_NAMES[id]}</option>`).join('')}
        </select>
      </div>
      <div class="b-actions">
        <button class="toggle b-save">SAVE SKIN</button>
        <button class="toggle b-new" title="Start a new skin from the current colours">NEW</button>
        <button class="toggle b-cancel">CLOSE</button>
      </div>
      <div class="b-saved-title">MY SKINS</div>
      <div class="b-saved"></div>
    </div>
  `;
  root.insertBefore(win, before ?? null);

  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => win.querySelector<T>(sel)!;
  const nameInput = $<HTMLInputElement>('.b-name');
  const visSelect = $<HTMLSelectElement>('.b-vis');
  const colorInputs = [...win.querySelectorAll<HTMLInputElement>('input[type=color]')];
  const saveBtn = $('.b-save');

  let draft: CustomSpec = specFromSkin(getSkin(store.get().skin));
  /** The skin that was active before the builder started previewing. */
  let before_skin = store.get().skin;
  let previewing = false;

  /** Push the draft to the whole player (CSS variables + canvas parts). */
  function preview() {
    const skin = skinFromSpec({ ...draft, id: PREVIEW_ID });
    registerSkin(skin);
    if (store.get().skin !== PREVIEW_ID) store.set({ skin: PREVIEW_ID });
    else {
      applySkin(skin);
      store.set({});
    }
    previewing = true;
    $('.b-preview').style.background = swatchGradient(skin);
  }

  function syncForm() {
    nameInput.value = draft.name;
    colorInputs.forEach((i) => (i.value = hex6(draft[i.dataset.key as keyof CustomSpec] as string)));
    visSelect.value = draft.visualizer;
    win.querySelectorAll<HTMLElement>('[data-finish]').forEach((b) => b.classList.toggle('on', b.dataset.finish === draft.finish));
    saveBtn.textContent = getSpec(draft.id) ? 'UPDATE SKIN' : 'SAVE SKIN';
  }

  function edit(spec: CustomSpec) {
    draft = { ...spec };
    syncForm();
    preview();
  }

  colorInputs.forEach((i) =>
    i.addEventListener('input', () => {
      (draft as unknown as Record<string, string>)[i.dataset.key!] = i.value;
      preview();
    }),
  );
  win.querySelectorAll<HTMLElement>('[data-finish]').forEach((b) =>
    b.addEventListener('click', () => {
      draft.finish = b.dataset.finish as Finish;
      syncForm();
      preview();
    }),
  );
  visSelect.addEventListener('change', () => {
    draft.visualizer = visSelect.value as VisModeId;
    preview();
  });
  nameInput.addEventListener('input', () => (draft.name = nameInput.value.trim()));
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveBtn.click();
    e.stopPropagation(); // keep player shortcuts out of the text box
  });

  /** Close and put back whatever skin was active (unless a skin was just saved). */
  function close(keep = false) {
    if (previewing && !keep) {
      const restore = getSkin(before_skin) ? before_skin : 'classic';
      store.set({ skin: restore });
    }
    previewing = false;
    toggleBuilder(false);
  }

  saveBtn.addEventListener('click', () => {
    if (!draft.name) draft.name = `Custom ${customSpecs().length + 1}`;
    saveSpec({ ...draft });
    setSkin(draft.id); // switches from the preview id to the saved skin and remembers it
    nameInput.value = draft.name;
    syncForm();
    renderSaved();
    previewing = false;
    before_skin = draft.id;
  });
  $('.b-new').addEventListener('click', () => {
    edit({ ...draft, id: newCustomId(), name: '' });
    nameInput.focus();
  });
  $('.b-cancel').addEventListener('click', () => close());
  $('.tb-close').addEventListener('click', () => close());

  const saved = $('.b-saved');
  function renderSaved() {
    const list = customSpecs();
    saved.innerHTML = list.length
      ? ''
      : '<div class="b-empty">Nothing saved yet. Pick some colours and press SAVE SKIN.</div>';
    for (const spec of list) {
      const row = document.createElement('div');
      row.className = 'b-saved-row';
      row.innerHTML = `<button class="b-saved-sw" title="Use this skin"></button><span class="b-saved-name"></span><button class="toggle" data-act="edit">EDIT</button><button class="toggle" data-act="del">DEL</button>`;
      row.querySelector<HTMLElement>('.b-saved-sw')!.style.background = swatchGradient(skinFromSpec(spec));
      row.querySelector('.b-saved-name')!.textContent = spec.name;
      row.querySelector('.b-saved-sw')!.addEventListener('click', () => {
        setSkin(spec.id);
        previewing = false;
        before_skin = spec.id;
        draft = { ...spec };
        syncForm();
      });
      row.querySelector('[data-act=edit]')!.addEventListener('click', () => edit(spec));
      row.querySelector('[data-act=del]')!.addEventListener('click', () => {
        if (!confirm(`Delete the skin "${spec.name}"?`)) return;
        deleteSpec(spec.id);
        if (store.get().skin === spec.id) setSkin('classic');
        if (before_skin === spec.id) before_skin = 'classic';
        if (draft.id === spec.id) draft.id = newCustomId();
        syncForm();
        renderSaved();
      });
      saved.appendChild(row);
    }
  }

  let wasOpen = false;
  store.subscribe((s) => {
    win.hidden = !s.builderOpen;
    if (s.builderOpen && !wasOpen) {
      before_skin = s.skin === PREVIEW_ID ? before_skin : s.skin;
      const current = getSpec(s.skin);
      draft = current ? { ...current } : specFromSkin(getSkin(s.skin));
      syncForm();
      renderSaved();
      // Show the swatch without changing the player until something is edited.
      $('.b-preview').style.background = swatchGradient(skinFromSpec(draft));
      previewing = false;
    }
    wasOpen = s.builderOpen;
  });
}
