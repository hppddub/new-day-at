// Each column natively shows 0:00-24:00. We crop the hours before the day start,
// add the same number of hours below midnight, and show the next day's early events there.
// Events keep their real times; only the display is shifted.
(() => {
  const root = document.documentElement;
  const DAY = 24;
  let drag = null;
  let shift = null; // offset for moving an event by its after-midnight part
  let hold = null; // scroll position to keep while Calendar is being steered

  const startHour = () => +root.dataset.dayStart || 0;

  function grid() {
    const cells = [...document.querySelectorAll('[role=gridcell][data-datekey]')].filter((c) => c.offsetHeight > 400);
    if (!cells.length) return null;
    const row = cells[0].parentElement;
    const scroller = row.parentElement;
    return { cells, row, scroller, labels: scroller.previousElementSibling?.firstElementChild, hour: cells[0].offsetHeight / DAY };
  }

  // ---- Display ----

  // Matched by structure, not by our own classes, so this survives Calendar rebuilding the grid.
  const CELL = '[role=gridcell][data-column-index][data-datekey]';
  const SCROLLERS = `div:has(> [role=row] > ${CELL}), div:has(+ div > [role=row] > ${CELL})`;

  const style = document.createElement('style');
  style.textContent = `
    [role=row]:has(> ${CELL}) { overflow: visible !important }
    :is(${SCROLLERS}) { margin-top: var(--dsa-crop) !important; overflow-x: hidden !important }
    :is(${SCROLLERS})::after { content: ''; flex: none; width: 0; height: calc(var(--dsa-hour) * 24 + var(--dsa-extra)) }
    .dsa-lane::after, .dsa-extra { content: ''; position: absolute; top: 100%; left: -1px; height: var(--dsa-extra); box-sizing: border-box;
      width: calc(var(--dsa-width) + 1px); translate: var(--dsa-shift);
      border: solid var(--dsa-line); border-width: 1px 0 0 1px; margin-top: -1px;
      background: repeating-linear-gradient(transparent 0 calc(var(--dsa-hour) - 1px), var(--dsa-line) calc(var(--dsa-hour) - 1px) var(--dsa-hour)) }
    .dsa-label { position: absolute; right: 8px; white-space: nowrap }
    .dsa-moved { translate: var(--dsa-x) var(--dsa-y) }
    .dsa-joined { border-top-left-radius: 0 !important; border-top-right-radius: 0 !important;
      padding-top: 5px !important; margin-top: -5px !important }
    /* No resize handle after midnight: Calendar would read the position as a time on the wrong day. */
    :is(.dsa-moved, .dsa-clone) > :last-child { pointer-events: none }
    .dsa-joined * { color: transparent !important }
    .dsa-open { border-bottom-left-radius: 0 !important; border-bottom-right-radius: 0 !important }
    .dsa-rest { box-sizing: border-box !important; padding-top: var(--dsa-cut) !important; clip-path: inset(var(--dsa-cut) 0 0 0) }
    .dsa-clone { overflow: hidden !important }
    .dsa-preview { position: absolute; top: 100%; left: 0; right: 12px; background: #4b99d2; opacity: .8;
      border-radius: 0 0 6px 6px; pointer-events: none; z-index: 600 }`;

  const CLASSES = ['dsa-moved', 'dsa-joined', 'dsa-open', 'dsa-rest', 'dsa-lane'];

  function reset() {
    document.querySelectorAll('.dsa-extra, .dsa-label, .dsa-clone').forEach((e) => e.remove());
    for (const c of CLASSES) document.querySelectorAll('.' + c).forEach((e) => e.classList.remove(c));
  }

  // Everything Calendar positions by time inside a column: events, drag ghosts, the "now" line.
  const timed = (cell) =>
    [...cell.querySelectorAll(':scope > [style*="top"], :scope > * > [style*="top"]')]
      .filter((e) => !/dsa-(extra|clone|preview)/.test(e.className));

  const isEvent = (e) => e.hasAttribute('data-eventchip');

  // End time of an event whose next-day part isn't on the page, read from "11pm – 3am".
  function labelEnd(chip) {
    const m = chip.innerText.match(/[–-]\s*(\d{1,2})(?:[:.](\d\d))?\s*([ap]m)?\s*$/im);
    if (!m) return 0;
    return (m[3] ? (m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0) : +m[1] % 24) + (m[2] || 0) / 60;
  }

  function clone(chip, top, height) {
    const c = chip.cloneNode(true);
    c.classList.add('dsa-clone');
    c.style.top = top + 'px';
    c.style.height = height + 'px';
    chip.parentElement.append(c);
    return c;
  }

  function render() {
    reset();
    const hours = startHour();
    const g = hours && grid();
    if (!g) return ['crop', 'extra', 'hour'].forEach((k) => root.style.removeProperty('--dsa-' + k));
    const { cells, row, labels, hour } = g;
    const extra = hours * hour;
    const full = DAY * hour;

    // The previous week owns the first column's early hours, so an event that starts there
    // would be invisible in both weeks. In that case leave those hours uncropped.
    const orphan = timed(cells[0]).some((e) => isEvent(e) && parseFloat(e.style.top) >= 0 && parseFloat(e.style.top) < extra - 1);

    const line = getComputedStyle(row.firstElementChild?.firstElementChild || row, '::after').borderBottomColor;
    const vars = { crop: (orphan ? 0 : -extra) + 'px', extra: extra + 'px', hour: hour + 'px', line };
    for (const k in vars) root.style.setProperty('--dsa-' + k, vars[k]);

    if (labels) {
      const source = [...labels.children];
      for (let h = 0; h <= hours; h++) {
        const text = source[h]?.firstElementChild;
        if (!text) continue;
        const l = document.createElement('div');
        l.className = text.className + ' dsa-label';
        l.style.cssText = `display:block;top:${full + h * hour - 8}px`;
        l.textContent = text.textContent;
        labels.append(l);
      }
    }

    // The part of the same event that ends at midnight in column i.
    const before = (i, e) => timed(cells[i]).find((p) => p.dataset.eventid === e.dataset.eventid &&
      parseFloat(p.style.top) + parseFloat(p.style.height) > full - 8);

    const lefts = cells.map((c) => c.getBoundingClientRect().left);
    cells.forEach((cell, i) => {
      const items = timed(cell);
      // The hours below midnight belong to the next day, so its column draws them (and gets their clicks).
      let lane = cells[i + 1] && [...cells[i + 1].children].findLast((c) => c.tagName === 'DIV' && !c.style.top);
      if (lane) lane.classList.add('dsa-lane');
      else {
        lane = document.createElement('div');
        lane.className = 'dsa-extra';
        cell.append(lane);
      }
      lane.style.setProperty('--dsa-width', cell.offsetWidth + 'px');
      lane.style.setProperty('--dsa-shift', lefts[i] - (lefts[i + 1] ?? lefts[i]) + 'px');

      for (const e of items) {
        const top = parseFloat(e.style.top);
        const height = parseFloat(e.style.height) || 0;
        const bottom = top + height;

        if (i > 0 && top < extra - 1) {
          let moved = e;
          const continues = isEvent(e) && top < 0;
          if (bottom > extra + 1) {
            // Crosses the day start: the early part goes to the previous day, the rest stays.
            moved = clone(e, top, extra - top);
            e.classList.add('dsa-rest');
            e.style.setProperty('--dsa-cut', extra - top + 'px');
          }
          moved.classList.add('dsa-moved');
          moved.style.setProperty('--dsa-x', lefts[i - 1] - lefts[i] + 'px');
          moved.style.setProperty('--dsa-y', full + 'px');
          if (continues) {
            moved.classList.add('dsa-joined');
            before(i - 1, e)?.classList.add('dsa-open');
          }
        } else if (i === cells.length - 1 && isEvent(e) && bottom > full - 8) {
          const end = Math.min(labelEnd(e), hours);
          if (end) {
            clone(e, full - 1, end * hour - 2).classList.add('dsa-joined');
            e.classList.add('dsa-open');
          }
        }
      }
    });
  }

  let queued = false;
  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      observer.disconnect();
      try { render(); } finally { observe(); }
    });
  });
  function observe() {
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    observer.observe(root, { attributes: true, attributeFilter: ['data-day-start'] });
  }

  // ---- Mouse ----

  const move = (e, x, y) => {
    const dx = x - e.clientX, dy = y - e.clientY;
    for (const [k, d] of [['clientX', dx], ['pageX', dx], ['x', dx], ['screenX', dx], ['clientY', dy], ['pageY', dy], ['y', dy], ['screenY', dy]])
      Object.defineProperty(e, k, { value: e[k] + d, configurable: true });
  };

  const snap = (h) => Math.round(h * 4) / 4;
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

  // Only drags that create events need help. Calendar can't create past midnight, so we let it
  // make a draft it can handle and then fill in the real times.
  function onMouse(e) {
    const hours = startHour();
    const g = hours && grid();
    if (!g) return;

    const rects = g.cells.map((c) => c.getBoundingClientRect());
    const past = (e.clientY - rects[0].top) / g.hour - DAY; // hours past midnight
    if (e.type === 'pointerdown') {
      drag = shift = hold = null;
      clearTimeout(timer);
      if (e.button !== 0 || !g.row.contains(e.target)) return;
      const col = rects.findIndex((r) => e.clientX < r.right);
      if (col < 0 || (past > 0 && !rects[col + 1])) return;
      if (!e.target.closest('[data-eventchip]'))
        drag = { col, start: past > 0 ? clamp(snap(past), 0, hours - 0.25) : null, end: null };
      else if (past > 0) shift = { x: rects[col + 1].left - rects[col].left, y: -(hours + 2) * g.hour };
    }
    if (shift) {
      // Calendar ignores grabs outside its 24 hours, but only cares about the distance moved.
      if (shift.done && e.type !== 'click') shift = null;
      else move(e, e.clientX + shift.x, e.clientY + shift.y);
      if (shift && e.type === 'mouseup') shift.done = true;
      if (e.type === 'click') shift = null;
      return;
    }
    if (!drag) return;
    if (drag.done) {
      // Calendar makes the after-midnight draft on the click that follows mouseup.
      if (e.type === 'click') move(e, drag.x, drag.y);
      drag = null;
      return;
    }

    const { col, start } = drag;
    const at = clamp(snap(past), 0, hours);
    hold = past > 0 ? hold ?? g.scroller.scrollTop : null;

    if (start === null) {
      // Started before midnight: stop Calendar's draft at midnight, remember the rest.
      drag.end = at || null;
      preview(g.cells[col], 0, at * g.hour);
      if (past > 0) move(e, rects[col].left + 20, rects[col].top + DAY * g.hour - 1);
    } else {
      // Started after midnight: make any draft in the next day's column.
      const next = rects[col + 1];
      const [from, to] = at < start ? [at, start] : [start, at];
      if (from !== to) Object.assign(drag, { from, end: to });
      preview(g.cells[col], from * g.hour, (to - from) * g.hour);
      [drag.x, drag.y] = [next.left + 20, next.top + (DAY - 2) * g.hour];
      move(e, drag.x, drag.y);
    }

    if (e.type === 'mouseup') {
      const { from, end } = drag;
      preview(null);
      if (start === null) drag = null;
      else drag.done = true;
      if (start !== null || end) setTimes(start === null ? null : from ?? start, end);
      else hold = null;
    }
  }

  // Mapped positions look far off-screen to Calendar, which would auto-scroll towards them.
  window.addEventListener('scroll', (e) => {
    if (hold !== null && e.target.matches?.(SCROLLERS) && Math.abs(e.target.scrollTop - hold) > 1) {
      e.target.scrollTop = hold;
      if (!drag) release();
    }
  }, true);

  // Closing a popup focuses the whole day column, and the browser would scroll to fit it.
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (options) {
    focus.call(this, startHour() && this.matches(CELL) ? { ...options, preventScroll: true } : options);
  };

  // Let go once Calendar has stopped scrolling for a moment, or at once if the user scrolls.
  let timer;
  function release() {
    clearTimeout(timer);
    timer = setTimeout(() => { hold = null; }, 500);
  }
  window.addEventListener('wheel', () => { hold = null; }, { capture: true, passive: true });

  let ghost;
  function preview(cell, top, height) {
    ghost?.remove();
    if (!cell || !height) return;
    ghost = document.createElement('div');
    ghost.className = 'dsa-preview';
    ghost.style.marginTop = top + 'px';
    ghost.style.height = height + 'px';
    cell.append(ghost);
  }

  async function setTimes(start, end) {
    // The popup may redraw and drop a value, so keep going until both have stuck.
    for (let t = 0, stuck = 0; t < 40 && stuck < 5; t++) {
      await new Promise((r) => setTimeout(r, 50));
      const fields = document.querySelectorAll('[role=dialog] input[role=combobox][aria-label*="time" i]');
      if (fields.length < 2) continue;
      const ampm = /[ap]m/i.test(fields[0].value);
      const format = (hour) => {
        const h = Math.floor(hour), mm = String((hour % 1) * 60).padStart(2, '0');
        return ampm ? `${h || 12}:${mm}am` : `${String(h).padStart(2, '0')}:${mm}`;
      };
      const i = [start, end].findIndex((h, i) => h !== null && fields[i].value !== format(h));
      if (i < 0) { stuck++; continue; }
      stuck = 0;
      const field = fields[i];
      field.focus();
      field.value = format([start, end][i]);
      field.dispatchEvent(new InputEvent('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      field.blur();
      document.querySelector('[role=dialog] input')?.focus();
    }
    release();
  }

  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click'])
    window.addEventListener(t, onMouse, true);

  const begin = () => { document.head.append(style); observe(); render(); };
  document.body ? begin() : addEventListener('DOMContentLoaded', begin);
})();
