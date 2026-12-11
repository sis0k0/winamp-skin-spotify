// Winamp-style slider: a groove with a draggable thumb, horizontal or vertical.

export interface SliderOpts {
  /** Logical (unscaled) length of the groove and thumb along the slider's axis. */
  width: number;
  thumbW: number;
  orientation?: 'horizontal' | 'vertical';
  /** Fraction [0..1] the thumb should show when not being dragged. Vertical: 1 = top. */
  value: () => number;
  onInput?: (frac: number) => void;
  onCommit?: (frac: number) => void;
  /** Double-click handler (e.g. reset to centre). */
  onReset?: () => void;
}

export function slider(el: HTMLElement, opts: SliderOpts) {
  const thumb = el.querySelector<HTMLElement>('.thumb')!;
  const vertical = opts.orientation === 'vertical';
  let dragging = false;
  let dragFrac = 0;

  const fracAt = (e: PointerEvent) => {
    // Use ratios so this works regardless of CSS zoom.
    const r = el.getBoundingClientRect();
    const len = vertical ? r.height : r.width;
    const thumbPx = (opts.thumbW / opts.width) * len;
    const pos = vertical ? e.clientY - r.top : e.clientX - r.left;
    const f = Math.max(0, Math.min(1, (pos - thumbPx / 2) / (len - thumbPx)));
    return vertical ? 1 - f : f;
  };

  const place = (frac: number) => {
    const px = Math.round((vertical ? 1 - frac : frac) * (opts.width - opts.thumbW));
    if (vertical) thumb.style.top = `${px}px`;
    else thumb.style.left = `${px}px`;
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    el.classList.add('dragging');
    el.setPointerCapture(e.pointerId);
    dragFrac = fracAt(e);
    place(dragFrac);
    opts.onInput?.(dragFrac);
  });
  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dragFrac = fracAt(e);
    place(dragFrac);
    opts.onInput?.(dragFrac);
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove('dragging');
    opts.onCommit?.(dragFrac);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  if (opts.onReset) el.addEventListener('dblclick', () => opts.onReset!());

  return {
    render() {
      if (!dragging) place(opts.value());
    },
    get dragging() {
      return dragging;
    },
  };
}
