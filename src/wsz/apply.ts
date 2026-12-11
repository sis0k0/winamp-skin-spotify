// Turn a loaded classic skin into one <style> sheet that paints our windows with its
// sprites. Every rule is only emitted when the skin actually has that sprite, so
// anything missing keeps the normal CSS look.

import type { LoadedWsz } from './active';

const STYLE_ID = 'wsz-skin';

export function buildCss(w: LoadedWsz): string {
  const has = (n: string) => w.sprites.has(n);
  const url = (n: string) => `url("${w.sprites.get(n)!.url}")`;
  const rules: string[] = [];
  /** Emit `sel { background-image: <sprite> }` if the sprite exists, plus any extra CSS. */
  const sprite = (sel: string, name: string, extra = '') => {
    if (has(name)) rules.push(`${sel}{background:${url(name)} 0 0 no-repeat;${extra}}`);
  };
  /**
   * Button with normal / pressed sprites. Our own icon, LED and label are hidden only when
   * the skin provides the sprite, so a button the skin lacks stays visible.
   */
  const button = (sel: string, normal: string, pressed?: string) => {
    if (!has(normal)) return;
    sprite(sel, normal, 'box-shadow:none;font-size:0;color:transparent;padding:0;text-shadow:none;');
    rules.push(`${sel} svg,${sel} .led,${sel} .one{display:none}`);
    if (pressed) sprite(`${sel}:active`, pressed, 'box-shadow:none;padding:0;');
  };
  /** Toggle with off/on and pressed variants. */
  const toggle = (sel: string, off: string, on: string, offDown?: string, onDown?: string) => {
    button(sel, off, offDown);
    sprite(`${sel}.on`, on);
    if (onDown) sprite(`${sel}.on:active`, onDown);
  };

  // ---- Main window ----
  const M = 'html.wsz .main-window';
  sprite(M, 'MAIN_WINDOW_BACKGROUND', 'height:116px;');
  if (w.sprites.has('MAIN_TITLE_BAR_SELECTED')) {
    rules.push(`${M} .titlebar{position:absolute;inset:0 0 auto 0;height:14px;padding:0;background:${url('MAIN_TITLE_BAR_SELECTED')} 0 0 no-repeat}`);
    rules.push(`${M} .titlebar>*{position:absolute;top:3px}${M} .titlebar .tb-stripes,${M} .titlebar .tb-title{display:none}`);
    rules.push(`${M} .tb-menu{left:6px}${M} .tb-min{left:244px}${M} .tb-shade{left:254px}${M} .tb-close{left:264px}`);
    rules.push(`${M} .tb-shade-info{left:120px;top:2px}`);
  }
  if (has('MAIN_SHADE_BACKGROUND_SELECTED')) sprite(`${M}.shaded .titlebar`, 'MAIN_SHADE_BACKGROUND_SELECTED');
  button(`${M} .tb-menu`, 'MAIN_OPTIONS_BUTTON', 'MAIN_OPTIONS_BUTTON_DEPRESSED');
  button(`${M} .tb-min`, 'MAIN_MINIMIZE_BUTTON', 'MAIN_MINIMIZE_BUTTON_DEPRESSED');
  button(`${M} .tb-shade`, 'MAIN_SHADE_BUTTON', 'MAIN_SHADE_BUTTON_DEPRESSED');
  button(`${M} .tb-close`, 'MAIN_CLOSE_BUTTON', 'MAIN_CLOSE_BUTTON_DEPRESSED');

  // Clutter bar (O A I D V).
  if (has('MAIN_CLUTTER_BAR_BACKGROUND')) {
    sprite(`${M} .clutter`, 'MAIN_CLUTTER_BAR_BACKGROUND', 'display:block;height:43px;box-shadow:none;');
    const pos: Record<string, [number, number]> = { o: [3, 8], a: [11, 7], i: [18, 7], d: [25, 8], v: [33, 7] };
    for (const [k, [top, h]] of Object.entries(pos)) {
      rules.push(`${M} [data-clutter="${k}"]{position:absolute;left:0;top:${top}px;width:8px;height:${h}px;font-size:0;color:transparent;background:none}`);
      sprite(`${M} [data-clutter="${k}"]:active`, `MAIN_CLUTTER_BAR_BUTTON_${k.toUpperCase()}_SELECTED`);
    }
  }

  // Display: main.bmp already draws the LCD frame; our sprites/canvases go on top.
  rules.push(`${M} .lcd-panel{background:none;box-shadow:none}`);
  rules.push(`${M} .play-ind{left:4px;top:6px;clip-path:none;opacity:1}`);
  sprite(`${M} .play-ind[data-state="playing"]`, 'MAIN_PLAYING_INDICATOR');
  sprite(`${M} .play-ind[data-state="paused"]`, 'MAIN_PAUSED_INDICATOR');
  sprite(`${M} .play-ind[data-state="stopped"]`, 'MAIN_STOPPED_INDICATOR');
  if (w.images.has('NUMBERS') || w.images.has('NUMS_EX')) rules.push(`${M} canvas.time{left:14px;top:4px;width:63px;height:13px}`);
  if (w.images.has('TEXT')) {
    rules.push(`${M} .marquee{left:111px;top:27px;width:154px;height:6px;background:none;box-shadow:none}`);
    rules.push(`${M} .marquee-text{left:0;top:0;line-height:0;font-size:0}${M} .marquee-text canvas{display:inline-block}`);
    rules.push(`${M} .kbps,${M} .khz{top:43px;height:6px;padding:0;background:none;box-shadow:none;opacity:1;text-align:left;font-size:0}`);
    rules.push(`${M} .kbps{left:111px;width:15px}${M} .khz{left:156px;width:10px}`);
    rules.push(`${M}:not(.playing) .kbps canvas,${M}:not(.playing) .khz canvas{visibility:hidden}`);
  }
  rules.push(`${M} .kbps-label,${M} .khz-label{display:none}`);
  if (has('MAIN_MONO')) {
    rules.push(`${M} .mono,${M} .stereo{top:41px;height:12px;font-size:0;color:transparent;text-shadow:none}`);
    sprite(`${M} .mono`, 'MAIN_MONO', 'left:212px;width:27px;');
    sprite(`${M} .stereo`, 'MAIN_STEREO', 'left:239px;width:29px;');
    sprite(`${M}.playing .stereo`, 'MAIN_STEREO_SELECTED');
  }

  // Sliders. Volume/balance backgrounds are 28 frames stacked 15px apart.
  const thumb = 'box-shadow:none;';
  if (has('MAIN_VOLUME_BACKGROUND')) {
    rules.push(`${M} .volume{background:${url('MAIN_VOLUME_BACKGROUND')} 0 calc(var(--vol-frame, 0) * -15px) no-repeat}${M} .volume::before{display:none}`);
  }
  // Thumbs the skin lacks keep our visible fallback thumb.
  sprite(`${M} .volume .thumb`, 'MAIN_VOLUME_THUMB', thumb);
  sprite(`${M} .volume.dragging .thumb`, 'MAIN_VOLUME_THUMB_SELECTED', thumb);
  if (has('MAIN_BALANCE_BACKGROUND')) {
    rules.push(`${M} .balance{background:${url('MAIN_BALANCE_BACKGROUND')} 0 calc(var(--bal-frame, 0) * -15px) no-repeat}${M} .balance::before{display:none}`);
  }
  sprite(`${M} .balance .thumb`, 'MAIN_BALANCE_THUMB', thumb);
  sprite(`${M} .balance.dragging .thumb`, 'MAIN_BALANCE_THUMB_ACTIVE', thumb);
  sprite(`${M} .seek`, 'MAIN_POSITION_SLIDER_BACKGROUND', 'box-shadow:none;');
  sprite(`${M} .seek .thumb`, 'MAIN_POSITION_SLIDER_THUMB', thumb + 'opacity:1;');
  sprite(`${M} .seek.dragging .thumb`, 'MAIN_POSITION_SLIDER_THUMB_SELECTED', thumb);
  for (const [sel, n] of [['.volume', 'MAIN_VOLUME_THUMB'], ['.balance', 'MAIN_BALANCE_THUMB'], ['.seek', 'MAIN_POSITION_SLIDER_THUMB']]) {
    if (has(n)) rules.push(`${M} ${sel} .thumb::after{display:none}`);
  }

  // Buttons. (main.bmp has its own logo/about area.)
  rules.push(`${M} .logo svg{display:none}`);
  button(`${M} .tbtn.prev`, 'MAIN_PREVIOUS_BUTTON', 'MAIN_PREVIOUS_BUTTON_ACTIVE');
  button(`${M} .tbtn.play`, 'MAIN_PLAY_BUTTON', 'MAIN_PLAY_BUTTON_ACTIVE');
  button(`${M} .tbtn.pause`, 'MAIN_PAUSE_BUTTON', 'MAIN_PAUSE_BUTTON_ACTIVE');
  button(`${M} .tbtn.stop`, 'MAIN_STOP_BUTTON', 'MAIN_STOP_BUTTON_ACTIVE');
  button(`${M} .tbtn.next`, 'MAIN_NEXT_BUTTON', 'MAIN_NEXT_BUTTON_ACTIVE');
  button(`${M} .tbtn.eject`, 'MAIN_EJECT_BUTTON', 'MAIN_EJECT_BUTTON_ACTIVE');
  rules.push(`${M} .toggle.shuffle{left:164px;width:47px}${M} .toggle.repeat{left:210px;width:28px}`);
  toggle(`${M} .toggle.shuffle`, 'MAIN_SHUFFLE_BUTTON', 'MAIN_SHUFFLE_BUTTON_SELECTED', 'MAIN_SHUFFLE_BUTTON_DEPRESSED', 'MAIN_SHUFFLE_BUTTON_SELECTED_DEPRESSED');
  toggle(`${M} .toggle.repeat`, 'MAIN_REPEAT_BUTTON', 'MAIN_REPEAT_BUTTON_SELECTED', 'MAIN_REPEAT_BUTTON_DEPRESSED', 'MAIN_REPEAT_BUTTON_SELECTED_DEPRESSED');
  toggle(`${M} .toggle.eq`, 'MAIN_EQ_BUTTON', 'MAIN_EQ_BUTTON_SELECTED', 'MAIN_EQ_BUTTON_DEPRESSED', 'MAIN_EQ_BUTTON_DEPRESSED_SELECTED');
  toggle(`${M} .toggle.pl`, 'MAIN_PLAYLIST_BUTTON', 'MAIN_PLAYLIST_BUTTON_SELECTED', 'MAIN_PLAYLIST_BUTTON_DEPRESSED', 'MAIN_PLAYLIST_BUTTON_DEPRESSED_SELECTED');

  // Shaped window (region.txt).
  if (w.region) {
    const path = w.region.map((p) => `M${p.map(([x, y]) => `${x} ${y}`).join(' L')} Z`).join(' ');
    rules.push(`${M}:not(.shaded){clip-path:path("${path}");box-shadow:none}`);
  }

  // ---- Equalizer window ----
  const E = 'html.wsz .eq-window';
  sprite(E, 'EQ_WINDOW_BACKGROUND');
  if (has('EQ_TITLE_BAR_SELECTED')) {
    rules.push(`${E} .titlebar{position:absolute;inset:0 0 auto 0;height:14px;padding:0;background:${url('EQ_TITLE_BAR_SELECTED')} 0 0 no-repeat;z-index:1}`);
    rules.push(`${E} .titlebar .tb-stripes,${E} .titlebar .tb-title{display:none}${E} .titlebar .tb-close{position:absolute;left:264px;top:3px}`);
  }
  button(`${E} .tb-close`, 'EQ_CLOSE_BUTTON', 'EQ_CLOSE_BUTTON_ACTIVE');
  // eqmain.bmp has its own band labels and dB scale.
  if (has('EQ_WINDOW_BACKGROUND')) rules.push(`${E} .eq-label,${E} .eq-scale{display:none}`);
  toggle(`${E} .eq-on`, 'EQ_ON_BUTTON', 'EQ_ON_BUTTON_SELECTED', 'EQ_ON_BUTTON_DEPRESSED', 'EQ_ON_BUTTON_SELECTED_DEPRESSED');
  // ENGINE sits in the skin's AUTO slot and is lit when the engine is live.
  if (has('EQ_AUTO_BUTTON')) {
    rules.push(`${E} .eq-engine{left:40px;width:32px}`);
    button(`${E} .eq-engine`, 'EQ_AUTO_BUTTON', 'EQ_AUTO_BUTTON_DEPRESSED');
    sprite(`${E} .eq-engine[data-state="live"]`, 'EQ_AUTO_BUTTON_SELECTED');
  }
  if (has('EQ_PRESETS_BUTTON')) {
    rules.push(`${E} .eq-presets{left:217px;width:44px;height:12px}`);
    button(`${E} .eq-presets`, 'EQ_PRESETS_BUTTON', 'EQ_PRESETS_BUTTON_SELECTED');
  }
  rules.push(`${E} .eq-resp{box-shadow:none}`);
  if (has('EQ_SLIDER_BACKGROUND')) {
    // 28 frames in two rows of 14, each 15px wide and 65px apart.
    rules.push(
      `${E} .vslider{background:${url('EQ_SLIDER_BACKGROUND')} calc(var(--fx, 0) * -15px) calc(var(--fy, 0) * -65px) no-repeat}${E} .vslider::before,${E} .vslider::after{display:none}`,
    );
  }
  sprite(`${E} .vslider .thumb`, 'EQ_SLIDER_THUMB', 'box-shadow:none;width:11px;height:11px;left:1px;');
  sprite(`${E} .vslider.dragging .thumb`, 'EQ_SLIDER_THUMB_SELECTED', 'box-shadow:none;');
  if (has('EQ_SLIDER_THUMB')) rules.push(`${E} .vslider .thumb::after{display:none}`);

  // ---- Playlist window: 9-slice frame from PLEDIT ----
  const P = 'html.wsz .playlist-window';
  const pl = (n: string) => (has(n) ? url(n) : null);
  const bottom = [
    pl('PLAYLIST_BOTTOM_LEFT_CORNER') && `${pl('PLAYLIST_BOTTOM_LEFT_CORNER')} left bottom no-repeat`,
    pl('PLAYLIST_BOTTOM_RIGHT_CORNER') && `${pl('PLAYLIST_BOTTOM_RIGHT_CORNER')} right bottom no-repeat`,
    pl('PLAYLIST_BOTTOM_TILE') && `${pl('PLAYLIST_BOTTOM_TILE')} left bottom repeat-x`,
    pl('PLAYLIST_LEFT_TILE') && `${pl('PLAYLIST_LEFT_TILE')} left top repeat-y`,
    pl('PLAYLIST_RIGHT_TILE') && `${pl('PLAYLIST_RIGHT_TILE')} right top repeat-y`,
  ].filter(Boolean);
  if (bottom.length === 5) {
    const bg = w.pledit.normalBg ?? '#000';
    rules.push(`${P}{background:${bottom.join(',')},${bg};box-shadow:0 6px 24px rgba(0,0,0,.5)}`);
    const top = [
      pl('PLAYLIST_TOP_LEFT_SELECTED') && `${pl('PLAYLIST_TOP_LEFT_SELECTED')} left top no-repeat`,
      pl('PLAYLIST_TOP_RIGHT_CORNER_SELECTED') && `${pl('PLAYLIST_TOP_RIGHT_CORNER_SELECTED')} right top no-repeat`,
      pl('PLAYLIST_TITLE_BAR_SELECTED') && `${pl('PLAYLIST_TITLE_BAR_SELECTED')} center top no-repeat`,
      pl('PLAYLIST_TOP_TILE_SELECTED') && `${pl('PLAYLIST_TOP_TILE_SELECTED')} left top repeat-x`,
    ].filter(Boolean);
    rules.push(`${P} .titlebar{height:20px;padding:0;background:${top.join(',')}}`);
    rules.push(`${P} .titlebar .tb-stripes,${P} .titlebar .tb-title{visibility:hidden}`);
    rules.push(`${P} .titlebar .tb-close{position:absolute;left:264px;top:3px;background:none;box-shadow:none;font-size:0;color:transparent}`);
    sprite(`${P} .titlebar .tb-close:active`, 'PLAYLIST_CLOSE_SELECTED');
    rules.push(`${P}>:not(.titlebar){margin-left:12px;margin-right:20px}${P} .pl-picker,${P} .pl-search{padding-left:0;padding-right:0}`);
    rules.push(`${P} .pl-list{margin-left:12px;margin-right:20px;box-shadow:none}`);
    rules.push(`${P} .pl-footer{height:38px;margin:0}${P} .pl-footer>*{display:none}`);
    if (w.pledit.font) rules.push(`${P} .pl-list{font-family:"${w.pledit.font}",var(--ui-font)}`);
  }

  // ---- Our extra windows (setup, visualization): GEN frame if the skin has one ----
  const G = ['html.wsz .setup-window', 'html.wsz .vis-window'];
  const gen = (n: string) => (has(n) ? url(n) : null);
  const genTop = [
    gen('GEN_TOP_LEFT_SELECTED') && `${gen('GEN_TOP_LEFT_SELECTED')} left top no-repeat`,
    gen('GEN_TOP_RIGHT_SELECTED') && `${gen('GEN_TOP_RIGHT_SELECTED')} right top no-repeat`,
    gen('GEN_TOP_CENTER_FILL_SELECTED') && `${gen('GEN_TOP_CENTER_FILL_SELECTED')} left top repeat-x`,
  ].filter(Boolean);
  const genBody = [
    gen('GEN_BOTTOM_LEFT') && `${gen('GEN_BOTTOM_LEFT')} left bottom no-repeat`,
    gen('GEN_BOTTOM_RIGHT') && `${gen('GEN_BOTTOM_RIGHT')} right bottom no-repeat`,
    gen('GEN_BOTTOM_FILL') && `${gen('GEN_BOTTOM_FILL')} left bottom repeat-x`,
    gen('GEN_MIDDLE_LEFT') && `${gen('GEN_MIDDLE_LEFT')} left top repeat-y`,
    gen('GEN_MIDDLE_RIGHT') && `${gen('GEN_MIDDLE_RIGHT')} right top repeat-y`,
  ].filter(Boolean);
  if (genTop.length === 3 && genBody.length === 5) {
    for (const g of G) {
      rules.push(`${g}{background:${genBody.join(',')},var(--chrome);padding-bottom:6px}`);
      rules.push(`${g} .titlebar{height:20px;background:${genTop.join(',')}}${g} .tb-stripes{visibility:hidden}`);
    }
  }

  return rules.join('\n');
}

export function applyWsz(w: LoadedWsz) {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = buildCss(w);
  document.documentElement.classList.add('wsz');
}

export function removeWsz() {
  document.getElementById(STYLE_ID)?.remove();
  document.documentElement.classList.remove('wsz');
}
