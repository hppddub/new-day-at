// Each column natively shows 0:00-24:00. We crop the hours before the day start, add the same
// number of hours below midnight, and show the next day's early events there.
// Events keep their real times; only the display is shifted.
(() => {
  const root = document.documentElement;
  const DAY = 24;
  const PAD = 12; // px kept above the first hour and below the last, so their labels aren't cut off

  const startHour = () => {
    const h = Number(root.dataset.dayStart);
    return Number.isInteger(h) && h > 0 && h <= 8 ? h : 0;
  };

  // Calendar's elements, matched by structure rather than by its generated class names.
  const CELL = '[role=gridcell][data-column-index][data-datekey]';
  const ROW = `[role=row]:has(> ${CELL})`;
  const GRID = `div:has(> [role=row] > ${CELL})`;
  const LABELS = `div:has(+ div > [role=row] > ${CELL})`;
  const CHIP = '[data-eventchip]';

  function grid() {
    const cells = [...document.querySelectorAll(`[role=row] > ${CELL}`)];
    if (!cells.length || cells[0].offsetHeight < 400) return null;
    const row = cells[0].parentElement;
    const scroller = row.parentElement;
    return { cells, row, scroller, labels: scroller.previousElementSibling, hour: cells[0].offsetHeight / DAY };
  }

  const px = (e, k) => parseFloat(e.style[k]) || 0;
  const isOurs = (e) => /\bdsa-(extra|clone|ghost)/.test(e.className);
  const chipsIn = (cell) => [...cell.querySelectorAll(CHIP)].filter((e) => e.style.top && !isOurs(e));
  const laneOf = (cell) => [...cell.children].findLast((c) => c.tagName === 'DIV' && !c.style.top && !isOurs(c));

  // ---- Display ----

  const style = document.createElement('style');
  style.textContent = `
    ${ROW} { overflow: visible !important }
    :is(${GRID}, ${LABELS}) { margin-top: var(--dsa-crop) !important; overflow-x: hidden !important }
    :is(${GRID}, ${LABELS})::after { content: ''; flex: none; width: 0; height: var(--dsa-height) }
    .dsa-lane::after, .dsa-extra { content: ''; position: absolute; top: 100%; left: -1px; height: var(--dsa-extra); box-sizing: border-box;
      width: calc(var(--dsa-width) + 1px); translate: var(--dsa-shift);
      border: solid var(--dsa-line); border-width: 1px 0 0 1px; margin-top: -1px;
      background: repeating-linear-gradient(transparent 0 calc(var(--dsa-hour) - 1px), var(--dsa-line) calc(var(--dsa-hour) - 1px) var(--dsa-hour)) }
    .dsa-moved { translate: var(--dsa-x) var(--dsa-y) }
    .dsa-joined { border-top-left-radius: 0 !important; border-top-right-radius: 0 !important;
      padding-top: 3px !important; margin-top: -3px !important }
    .dsa-aligned { left: var(--dsa-left) !important; width: var(--dsa-wide) !important }
    .dsa-joined * { color: transparent !important }
    .dsa-open { z-index: 10 !important; overflow: visible !important; border-bottom-left-radius: 0 !important; border-bottom-right-radius: 0 !important }
    .dsa-rest { box-sizing: border-box !important; padding-top: var(--dsa-cut) !important; clip-path: inset(var(--dsa-cut) 0 0 0) }
    .dsa-clone { overflow: hidden !important }`;

  const CLASSES = ['dsa-moved', 'dsa-joined', 'dsa-aligned', 'dsa-open', 'dsa-rest', 'dsa-lane'];
  const originals = new WeakMap(); // clone -> Calendar's own element

  function reset() {
    document.querySelectorAll('.dsa-extra, .dsa-label, .dsa-clone').forEach((e) => e.remove());
    for (const c of CLASSES) document.querySelectorAll('.' + c).forEach((e) => e.classList.remove(c));
  }

  // Everything Calendar positions by time inside a column: events, drag previews, the "now" line.
  const timed = (cell) =>
    [...cell.querySelectorAll(':scope > [style*="top"], :scope > * > [style*="top"]')].filter((e) => !isOurs(e));

  const isEvent = (e) => e.matches(CHIP);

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
    originals.set(c, chip);
    chip.parentElement.append(c);
    return c;
  }

  function render() {
    reset();
    const hours = startHour();
    const g = hours && grid();
    style.disabled = !g;
    if (!g) return;
    const { cells, row, labels, hour } = g;
    const extra = hours * hour;
    const full = DAY * hour;

    // The previous week owns the first column's early hours, so an event that starts there
    // would be invisible in both weeks. In that case leave those hours uncropped.
    const orphan = chipsIn(cells[0]).some((e) => px(e, 'top') >= 0 && px(e, 'top') < extra - 1);

    const vars = {
      crop: (orphan ? 0 : PAD - extra) + 'px', extra: extra + 'px', hour: hour + 'px', height: full + extra + PAD + 'px',
      line: getComputedStyle(row.firstElementChild?.firstElementChild || row, '::after').borderBottomColor,
    };
    for (const k in vars) root.style.setProperty('--dsa-' + k, vars[k]);

    const list = labels?.firstElementChild;
    const source = list ? [...list.children] : [];
    for (let h = 0; h <= hours; h++) {
      const text = source[h]?.firstElementChild;
      if (!text) continue;
      const l = document.createElement('div');
      l.className = text.className + ' dsa-label';
      l.style.cssText = `display:block;position:absolute;right:8px;white-space:nowrap;top:${full + h * hour - 8}px`;
      l.textContent = text.textContent;
      list.append(l);
    }

    // The part of the same event that ends at midnight in column i.
    const before = (i, e) => chipsIn(cells[i]).find((p) => p.dataset.eventid === e.dataset.eventid &&
      px(p, 'top') + px(p, 'height') > full - 8);

    const lefts = cells.map((c) => c.getBoundingClientRect().left);
    cells.forEach((cell, i) => {
      const items = timed(cell);
      // The hours below midnight belong to the next day, so its column draws them (and gets their clicks).
      let lane = cells[i + 1] && laneOf(cells[i + 1]);
      if (lane) lane.classList.add('dsa-lane');
      else {
        lane = document.createElement('div');
        lane.className = 'dsa-extra';
        cell.append(lane);
      }
      lane.style.setProperty('--dsa-width', cell.offsetWidth + 'px');
      lane.style.setProperty('--dsa-shift', lefts[i] - (lefts[i + 1] ?? lefts[i]) + 'px');

      for (const e of items) {
        const top = px(e, 'top');
        const bottom = top + px(e, 'height');

        if (i > 0 && top < extra - 1) {
          let moved = e;
          if (bottom > extra + 1) {
            // Crosses the day start: the early part goes to the previous day, the rest stays.
            moved = clone(e, top, extra - top);
            e.classList.add('dsa-rest');
            e.style.setProperty('--dsa-cut', extra - top + 'px');
          }
          moved.classList.add('dsa-moved');
          moved.style.setProperty('--dsa-x', lefts[i - 1] - lefts[i] + 'px');
          moved.style.setProperty('--dsa-y', full + 'px');
          if (isEvent(e) && top < 0) {
            moved.classList.add('dsa-joined');
            const evening = before(i - 1, e);
            evening?.classList.add('dsa-open');
            // Line both halves up when only the evening one shares its column with other events.
            if (evening && /\(100%/.test(e.style.width)) {
              moved.style.setProperty('--dsa-left', evening.style.left);
              moved.style.setProperty('--dsa-wide', evening.style.width);
              moved.classList.add('dsa-aligned');
            }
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

  // Runs before the browser paints, so Calendar's own layout is never seen.
  const observer = new MutationObserver((records) => {
    const nodes = (r) => [...r.addedNodes, ...r.removedNodes];
    const relevant = records.some((r) => r.type === 'childList'
      ? nodes(r).some((n) => n.nodeType === 1 && !isOurs(n) && (r.target.closest(`${GRID}, ${LABELS}`) || n.querySelector(CELL)))
      : r.target === root || (!isOurs(r.target) && r.target.closest(GRID)));
    if (relevant) refresh();
    settle();
    if (shown && ghosts.some((e) => !e.isConnected)) draw(...shown); // Calendar's redraw can remove it
  });
  const resizes = new ResizeObserver(() => refresh());
  let watched;

  function refresh() {
    render();
    const row = grid()?.row;
    if (row !== watched) {
      resizes.disconnect();
      if (row) resizes.observe(row);
      watched = row;
    }
    observer.takeRecords();
  }

  // ---- Dragging after midnight ----
  //
  // Calendar only understands drags inside its own 24 hours. So below midnight we draw the drag
  // ourselves, and when it ends, replay the finished result to Calendar in one go, unseen.
  // Times here ("at") are hours since midnight of the first column.

  const replayStyle = document.createElement('style');
  replayStyle.textContent = `
    :is(div:has(> div > div > [role=row] > ${CELL}), div:has(> div > [role=row] > ${CELL}), ${GRID}) {
      height: 3000px !important; min-height: 3000px !important; max-height: none !important; align-self: flex-start !important }
    ${ROW} { overflow: visible !important }`;

  function replay(target, from, to) {
    const { scroller, labels } = grid();
    const top = scroller.scrollTop;
    style.disabled = true;
    replayStyle.disabled = false;
    scroller.scrollTop = 0;
    const { cells, hour } = grid();
    const send = (type, [col, h], buttons) => {
      const r = cells[col].getBoundingClientRect();
      const Event = type.startsWith('pointer') ? PointerEvent : MouseEvent;
      target.dispatchEvent(new Event(type, {
        bubbles: true, cancelable: true, composed: true, view: window, detail: 1, button: 0, buttons,
        clientX: r.left + r.width / 2, clientY: r.top + h * hour, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      }));
    };
    try {
      for (const t of ['pointerdown', 'mousedown']) send(t, from, 1);
      for (const t of ['pointermove', 'mousemove', 'pointermove', 'mousemove']) send(t, to, 1);
      for (const t of ['pointerup', 'mouseup', 'click']) send(t, to, 0);
    } finally {
      replayStyle.disabled = true;
      style.disabled = false;
      scroller.scrollTop = top;
      if (labels) labels.scrollTop = top;
    }
  }

  let drag = null;
  let swallowClick = false;

  const snap = (h) => Math.round(h * 4) / 4;
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const dialog = () => [...document.querySelectorAll('[role=dialog], [role=alertdialog]')].find((d) => d.offsetWidth);

  // Where the pointer is, as a column and hours below that column's midnight.
  function locate(g, e) {
    const rects = g.cells.map((c) => c.getBoundingClientRect());
    const col = rects.findIndex((r) => e.clientX < r.right);
    return { col: col < 0 ? rects.length - 1 : col, h: (e.clientY - rects[0].top) / g.hour };
  }

  // The whole event a chip belongs to. Calendar splits events at midnight into one chip per day.
  function eventOf(g, chip) {
    const find = (i) => g.cells[i] && chipsIn(g.cells[i]).find((e) => e.dataset.eventid === chip.dataset.eventid);
    const bottom = (e) => px(e, 'top') + px(e, 'height') + 3;
    const parts = [chip];
    let first = g.cells.findIndex((c) => c.contains(chip));
    let last = first;
    for (let p; px(parts[0], 'top') < 0 && (p = find(first - 1)); first--) parts.unshift(p);
    for (let p; bottom(parts.at(-1)) > DAY * g.hour - 4 && (p = find(last + 1)) && px(p, 'top') < 0; last++) parts.push(p);
    const at = (i, y) => i * DAY + clamp(Math.round((y / g.hour) * 12) / 12, 0, DAY);
    const start = at(first, px(parts[0], 'top') + 1);
    let end = at(last, bottom(parts.at(-1)));
    if (end === g.cells.length * DAY) end += labelEnd(parts.at(-1)); // its next day isn't on the page
    return { parts, first, last, start, end };
  }

  const handleOf = (chip) => ('dragsourceType' in (chip.lastElementChild?.dataset ?? {}) ? chip.lastElementChild : null);

  // Does this time span touch the hours we display under the previous day?
  const isLate = (a, b, hours) => a % DAY < hours || b > Math.floor(a / DAY) * DAY + DAY;

  function begin(e) {
    const hours = startHour();
    const g = hours && grid();
    if (!g || e.button !== 0 || e.ctrlKey || e.pointerType === 'touch' || !g.row.contains(e.target)) return null;
    const { col, h } = locate(g, e);
    const d = { g, hours, col, grab: col * DAY + h, x: e.clientX, y: e.clientY, last: e, moved: false, own: h > DAY };

    const shown = e.target.closest(CHIP);
    if (!shown) {
      return { ...d, mode: 'create', own: d.own && !!g.cells[col + 1] }; // the last column has no next day to use
    }
    if (!('dragsourceType' in shown.dataset)) return null; // can't be moved, e.g. someone else's event
    // Check the class too: Calendar may recycle one of our clones for a different event.
    d.chip = shown.matches('.dsa-clone') ? originals.get(shown) : shown;
    if (!d.chip?.isConnected) return null;
    d.event = eventOf(g, d.chip);
    const { start, end } = d.event;
    if (start < hours) return null; // shown uncropped in the first column; Calendar can handle it
    const box = shown.getBoundingClientRect();
    const edge = box.bottom - e.clientY <= Math.min(8, box.height / 3) && end <= d.grab + 0.5 && handleOf(d.event.parts.at(-1));
    return { ...d, mode: edge ? 'resize' : 'move', own: d.own || isLate(start, end, hours) };
  }

  // The start and end the drag would give right now. Like Calendar, new edges snap outwards.
  function result(d) {
    const { hours, grab } = d;
    const { col, h } = locate(d.g, d.last);
    const down = (t) => Math.floor(t * 4) / 4;
    const first = d.col * DAY + hours; // the shifted day the drag started in
    const limit = first + DAY;
    const t = clamp(d.col * DAY + h, first, limit - 0.01);
    if (d.mode === 'create') {
      if (!d.moved) {
        const a = Math.floor(grab * 2) / 2;
        return [a, a + 1];
      }
      return t < grab ? [down(t), down(grab) + 0.25] : [down(grab), down(t) + 0.25];
    }
    const { start, end, last } = d.event;
    // Calendar can only resize an event within the day it ends on, and shows 24 hours or more as all-day.
    if (d.mode === 'resize') return [start, Math.min(Math.max(down(t), start, last * DAY) + 0.25, start + DAY - 0.25)];
    // Keep the start inside the shifted day under the pointer.
    const day = Math.floor((start - hours) / DAY) + col - d.col;
    const top = Math.max(day, 0) * DAY + hours;
    const a = clamp(start + snap(col * DAY + h - grab), top, Math.min(top + DAY, d.g.cells.length * DAY) - 0.25);
    return [a, a + end - start];
  }

  function update(d) {
    if (!d.moved && Math.hypot(d.last.clientX - d.x, d.last.clientY - d.y) < 4) return;
    if (!d.moved) {
      d.moved = true;
      d.look = look(d);
      if (d.own) takeOver(d);
    }
    const [a, b] = result(d);
    if (!d.own) {
      // Calendar handles ordinary drags. Once one reaches past midnight it can't show (or, for
      // moves, do) that, so we cover its preview, or take the move over.
      d.cover = isLate(a, b, d.hours);
      if (!d.cover) return clear();
      if (d.mode === 'move') {
        press('Escape');
        d.own = true;
        takeOver(d);
      } else if (d.mode === 'resize') fade(d, 0);
    }
    draw(d, a, b);
  }

  function takeOver(d) {
    fade(d, d.mode === 'resize' ? 0 : 0.5);
    requestAnimationFrame(() => autoscroll(d));
  }

  function press(key) {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, code: key, keyCode: 27, which: 27, bubbles: true, cancelable: true }));
  }

  // Scroll when dragging near the top or bottom edge, like Calendar does.
  function autoscroll(d) {
    if (drag !== d) return;
    const r = d.g.scroller.parentElement.getBoundingClientRect();
    const y = d.last.clientY;
    const by = y < r.top + 30 ? y - r.top - 30 : y > r.bottom - 30 ? y - r.bottom + 30 : 0;
    if (by) {
      d.g.scroller.scrollTop += clamp(by / 3, -12, 12);
      draw(d, ...result(d));
    }
    requestAnimationFrame(() => autoscroll(d));
  }

  function finish(d) {
    if (!d.moved && d.mode !== 'create') {
      clear();
      // As in Calendar, clicking a draft that is still being edited does nothing.
      if (!('keyboardactiontype' in d.chip.dataset)) return;
      const col = d.g.cells.findIndex((c) => c.contains(d.chip));
      const h = (px(d.chip, 'top') + px(d.chip, 'height') / 2) / d.g.hour;
      replay(d.chip, [col, h], [col, h]);
      return;
    }
    const [a, b] = result(d);
    if (!d.moved && dialog()) {
      // Like Calendar, a click beside an open popup only closes it.
      replay(laneOf(d.g.cells[d.col]), [d.col, 12], [d.col, 12]);
      return;
    }
    d.look ??= look(d);
    if (d.event && a === d.event.start && b === d.event.end) return clear();
    draw(d, a, b);
    // Keep the preview up until Calendar shows the result.
    fade(d, 0);
    const ids = new Set(d.g.cells.flatMap(chipsIn).map((c) => c.dataset.eventid));
    pending = { a, b, ids, id: d.chip?.dataset.eventid, popup: dialog(), timer: setTimeout(expire, 1500) };
    if (!d.own) return; // Calendar did this one itself

    const E = 0.02; // aim just inside the quarter hour, since Calendar rounds outwards
    if (d.mode === 'create') {
      const col = Math.floor(a / DAY);
      replay(laneOf(d.g.cells[col]), [col, a - col * DAY + E], [col, b - col * DAY - E]);
    } else if (d.mode === 'resize') {
      const { parts, last, end } = d.event;
      replay(handleOf(parts.at(-1)), [last, end - last * DAY - 0.05], [last, b - last * DAY - E]);
    } else {
      // Calendar looks at the distance moved, so press wherever keeps both ends inside its day.
      const { parts, first, start } = d.event;
      const rest = (a % DAY) - (start % DAY);
      const from = DAY / 2 - rest / 2;
      const extra = Math.sign(a - start) * 0.1; // Calendar drops any incomplete quarter hour
      replay(parts[0], [first, from], [Math.floor(a / DAY), from + rest + extra]);
    }
  }

  function onPointer(e) {
    if (!e.isTrusted) return; // only real input; this also skips our own replays
    const { type } = e;
    if (type === 'pointerdown') {
      swallowClick = false;
      if (drag) cancel();
      drag = begin(e);
      if (!drag) return;
      clear();
      if (drag.own) drag.g.row.setPointerCapture(e.pointerId);
    } else if (type === 'click' && swallowClick) {
      swallowClick = false;
      return stop(e);
    } else if (!drag) return;

    const d = drag;
    if (type === 'pointermove' || type === 'pointerup') d.last = e;
    if (type === 'pointermove') update(d);
    if (type === 'mouseup') {
      drag = null;
      if (d.own) swallowClick = true;
      if (d.own || d.cover) finish(d);
    } else if (type === 'pointercancel') cancel();
    if (d.own) stop(e);
  }

  function stop(e) {
    e.stopImmediatePropagation();
    if (e.type === 'mousedown') e.preventDefault();
  }

  function cancel() {
    drag = null;
    clear();
  }

  // ---- Drag preview ----

  let ghosts = [];
  let shown = null;
  let pending = null;
  let draftColor = null;
  const fadeStyle = document.createElement('style');

  // Fade the dragged event by id, so it stays faded even if Calendar redraws it.
  function fade(d, opacity) {
    if (d.chip) fadeStyle.textContent = `${CHIP}[data-eventid="${CSS.escape(d.chip.dataset.eventid)}"] { opacity: ${opacity} !important }`;
  }

  function clear() {
    ghosts.forEach((e) => e.remove());
    ghosts = [];
    shown = null;
    fadeStyle.textContent = '';
    clearTimeout(pending?.timer);
    pending = null;
  }

  // The last column can't draw a draft after midnight, so there the preview stays while its popup is open.
  function expire() {
    if (pending && !pending.id && dialog()) pending.timer = setTimeout(expire, 200);
    else clear();
  }

  // Drop the preview once Calendar has drawn the result, or asks something first.
  function settle() {
    if (!pending) return;
    const g = grid();
    const popup = dialog();
    const done = g?.cells.flatMap(chipsIn).find((c) => {
      const fresh = !pending.ids.has(c.dataset.eventid);
      if (!fresh && c.dataset.eventid !== pending.id) return false;
      const { start, end } = eventOf(g, c);
      return Math.abs(start - pending.a) < 0.26 && (Math.abs(end - pending.b) < 0.26 || pending.b - pending.a < 0.75);
    });
    if (done && !pending.id) draftColor = getComputedStyle(done).backgroundColor;
    if (done || (pending.id && popup && popup !== pending.popup)) clear();
  }

  function look(d) {
    const part = d.event?.parts[0];
    const s = part && getComputedStyle(part);
    const text = part?.children[1];
    const leaf = text && ([...text.querySelectorAll('*')].find((e) => !e.children.length && e.innerText) ?? text);
    return {
      title: text?.innerText.split('\n')[0].replace(/,\s*$/, '') || '(No title)',
      background: s?.backgroundColor ?? draftColor ?? '#4b99d2',
      color: leaf ? getComputedStyle(leaf).color : '#1f1f1f',
    };
  }

  // "11pm – 3am", or "23:00 – 03:00" when Calendar uses the 24-hour clock.
  function timeText(g, a, b) {
    const ampm = /[ap]m/i.test(g.labels?.innerText);
    const part = (t) => {
      const m = Math.round((((t % DAY) + DAY) % DAY) * 60);
      const h = Math.floor(m / 60) % DAY, mm = String(m % 60).padStart(2, '0');
      return ampm ? [`${h % 12 || 12}${m % 60 ? ':' + mm : ''}`, h < 12 ? 'am' : 'pm'] : [`${String(h).padStart(2, '0')}:${mm}`, ''];
    };
    const [[t1, p1], [t2, p2]] = [part(a), part(b)];
    return `${t1}${p1 === p2 ? '' : p1} – ${t2}${p2}`;
  }

  function draw(d, a, b) {
    const { hours } = d;
    const g = grid();
    if (!g) return;
    shown = [d, a, b];
    const label = timeText(g, a, b);
    let n = 0;
    // One box per column the event covers, in our shifted days.
    for (let from = a; from < b; n++) {
      const col = Math.floor((from - hours) / DAY);
      const to = Math.min(b, (col + 1) * DAY + hours);
      const box = ghosts[n] ??= document.createElement('div');
      if (g.cells[col] && box.parentElement !== g.cells[col]) g.cells[col].append(box);
      box.className = 'dsa-ghost';
      box.style.cssText = `position:absolute;left:0;right:0;top:${(from - col * DAY) * g.hour - 1}px;height:${(to - from) * g.hour - 2}px;
        box-sizing:border-box;padding:${(b - a) < 0.75 ? 0 : 4}px 8px;overflow:hidden;border-radius:6px;z-index:1000;pointer-events:none;
        font:500 12px/15px 'Google Sans Text','Google Sans',Roboto,Arial,sans-serif;box-shadow:0 3px 10px rgb(0 0 0/.35)`;
      box.style.background = d.look.background;
      box.style.color = d.look.color;
      box.innerText = n ? '' : `${d.look.title}${(b - a) < 0.75 ? ', ' : '\n'}${label}`;
      from = to;
    }
    ghosts.splice(n).forEach((e) => e.remove());
  }

  // Closing a popup focuses the whole day column, and the browser would scroll to fit it.
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (options) {
    focus.call(this, startHour() && this.matches(CELL) ? { ...options, preventScroll: true } : options);
  };

  // ---- Start ----

  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'click'])
    window.addEventListener(t, onPointer, true);
  window.addEventListener('keydown', (e) => {
    if (!drag || !e.isTrusted || e.key !== 'Escape') return;
    if (drag.own) {
      e.stopImmediatePropagation();
      swallowClick = true;
    }
    cancel();
  }, true);
  window.addEventListener('blur', () => drag && cancel());
  window.addEventListener('scroll', () => drag?.moved && update(drag), true); // keep up with auto-scrolling

  const init = () => {
    document.head.append(style, replayStyle, fadeStyle);
    replayStyle.disabled = true;
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    observer.observe(root, { attributes: true, attributeFilter: ['data-day-start'] });
    refresh();
  };
  document.body ? init() : addEventListener('DOMContentLoaded', init);
})();
