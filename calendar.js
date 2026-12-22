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
    const height = cells[0]?.getBoundingClientRect().height;
    if (!height || height < 400) return null;
    const row = cells[0].parentElement;
    const scroller = row.parentElement;
    // Don't shift a partial grid or combine two weeks during navigation.
    const lanes = cells.map(laneOf);
    if (!scroller?.parentElement || cells.some((c, i) => c.parentElement !== row || !lanes[i])) return null;
    return { cells, lanes, row, scroller, labels: scroller.previousElementSibling, hour: height / DAY };
  }

  const px = (e, k) => parseFloat(e.style[k]) || 0;
  const isOurs = (e) => /\bdsa-(extra|box|ghost|label)/.test(e.className);
  const chipsIn = (cell) => [...cell.querySelectorAll(CHIP)].filter((e) => e.style.top && !isOurs(e));
  const laneOf = (cell) => [...cell.children].findLast((c) => c.tagName === 'DIV' && !c.style.top && !isOurs(c));

  // ---- Display ----

  const style = document.createElement('style');
  style.textContent = `
    html.dsa-dragging, html.dsa-dragging *, html.dsa-dragging .dsa-box::after { cursor: ns-resize !important }
    .dsa-resizable::after { content: ''; position: absolute; inset: auto 0 0; height: min(8px, 33.333%); cursor: ns-resize }
    ${ROW} { overflow: visible !important; isolation: isolate }
    .dsa-editor { translate: var(--dsa-editor-x) 0 }
    :is(${GRID}, ${LABELS}) { margin-top: var(--dsa-crop) !important; overflow-x: hidden !important }
    :is(${GRID}, ${LABELS})::after { content: ''; flex: none; width: 0; height: var(--dsa-height) }
    .dsa-lane::after, .dsa-extra { content: ''; position: absolute; top: 100%; left: -1px; height: var(--dsa-extra); box-sizing: border-box;
      width: calc(var(--dsa-width) + 1px); translate: var(--dsa-shift);
      border: solid var(--dsa-line); border-width: 1px 0 0 1px; margin-top: -1px;
      background: repeating-linear-gradient(transparent 0 calc(var(--dsa-hour) - 1px), var(--dsa-line) calc(var(--dsa-hour) - 1px) var(--dsa-hour)) }
    .dsa-moved { translate: var(--dsa-x) var(--dsa-y); max-height: var(--dsa-room) !important; overflow: clip !important }`;

  const CLASSES = ['dsa-moved', 'dsa-lane'];
  const chipOf = new WeakMap(); // our box -> Calendar's own element
  const hideStyle = document.createElement('style');
  const chipWithId = (id) => `${CHIP}[data-eventid="${CSS.escape(id)}"]`;
  const boxes = new Map(); // column and event id -> our box and what it shows

  function reset() {
    document.querySelectorAll('.dsa-label').forEach((e) => e.remove());
    for (const c of CLASSES) document.querySelectorAll('.' + c).forEach((e) => e.classList.remove(c));
  }

  // Everything Calendar positions by time inside a column: events, drag previews, the "now" line.
  const timed = (cell) =>
    [...cell.querySelectorAll(':scope > [style*="top"], :scope > * > [style*="top"]')].filter((e) => !isOurs(e));

  // End time of an event whose next-day part isn't on the page, read from "11pm – 3am".
  function labelEnd(chip) {
    const text = chip.innerText.replace(/[\u00a0\u202f]/g, ' ');
    const m = text.match(/[–-]\s*(\d{1,2})(?:[:.](\d\d))?\s*([ap]m)?\s*$/im) ??
      text.match(/ at (\d{1,2})(?::(\d\d))?\s*([ap]m),/i); // short chips: "... to March 16 at 4:15am, title"
    if (!m || +m[1] > (m[3] ? 12 : 23) || +m[2] > 59) return 0;
    return (m[3] ? (m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0) : +m[1] % 24) + (m[2] || 0) / 60;
  }

  // Calendar splits an event at midnight into one chip per day, which can't be made to look or act
  // like one block. So we hide the chips of any event that touches the late hours and draw it
  // ourselves, as one box per shifted day.
  function drawEvents(g, hours, uncropped) {
    const seen = new Set();
    const events = [];
    let edge;
    for (const chip of g.cells.flatMap(chipsIn)) {
      if (seen.has(chip)) continue;
      const event = eventOf(g, chip);
      const { parts, start, end } = event;
      parts.forEach((p) => seen.add(p));
      // A block ending at midnight still needs a reachable handle below the last hour.
      const midnight = end === (event.last + 1) * DAY && handleOf(parts.at(-1));
      if ((!midnight && !isLate(start, end, hours)) || (uncropped && start < hours)) continue;
      const [first] = parts;
      events.push({
        parts, start, end, look: lookOf(first, edge ??= pageColor(g.row)), left: first.offsetLeft, width: first.offsetWidth,
        z: (+getComputedStyle(first).zIndex || 5) + (start % DAY < hours ? 50 : 0),
        // Calendar's own wording, unless the chip was too short to show both times.
        label: first.innerText.split('\n').findLast((t) => /\d.* – /.test(t)) ?? timeText(g, start, end),
      });
    }
    // Keep boxes between redraws: replacing one under the pointer would swallow the click.
    const old = new Map(boxes);
    for (const b of events) {
      for (const part of split(b.start, b.end, hours)) {
        if (!g.cells[part.col]) continue;
        const id = b.parts[0].dataset.eventid;
        const key = `${part.col} ${id}`;
        const entry = old.get(key) ?? { box: document.createElement('div') };
        const { box } = entry;
        const look = JSON.stringify([part, b.look, b.label, b.left, b.width, b.z, g.hour]);
        if (entry.look !== look) {
          entry.look = look;
          paint(box, g, part, b.look, b.label);
          box.className = 'dsa-box';
          box.dataset.id = id;
          box.style.left = b.left + 'px';
          box.style.width = b.width + 'px';
          box.style.zIndex = b.z;
          if (b.left > 2) box.style.boxShadow = `0 0 0 1px ${b.look.edge}`; // overlaps another event
        }
        // Only the actual end can be resized, never a seam at the day boundary.
        box.classList.toggle('dsa-resizable', part.ends && b.start >= hours && b.end <= g.cells.length * DAY &&
          'dragsourceType' in b.parts[0].dataset && !!handleOf(b.parts.at(-1)));
        if (part.starts && !('keyboardactiontype' in b.parts[0].dataset)) draftBox = box;
        chipOf.set(box, b.parts[0]);
        if (box.parentElement !== g.cells[part.col]) g.cells[part.col].append(box);
        boxes.set(key, entry);
        old.delete(key);
      }
    }
    for (const [key, { box }] of old) {
      box.remove();
      boxes.delete(key);
    }
    // By id rather than by element, because Calendar briefly leaves stale copies after a change.
    const ids = events.map((b) => chipWithId(b.parts[0].dataset.eventid));
    const hide = ids.length ? `${ids} { opacity: 0 !important; pointer-events: none !important }` : '';
    if (hideStyle.textContent !== hide) hideStyle.textContent = hide;
  }

  // Cut a time span into our shifted days.
  function split(a, b, hours) {
    const list = [];
    for (let from = a; from < b - 0.01;) {
      const col = Math.floor((from - hours) / DAY);
      const to = Math.min(b, (col + 1) * DAY + hours);
      list.push({ col, from: from - col * DAY, to: to - col * DAY, starts: from === a, ends: to === b });
      from = to;
    }
    return list;
  }

  function paint(box, g, { from, to, starts, ends }, look, label) {
    const length = to - from;
    const height = length * g.hour - 2;
    const [top, bottom] = [starts ? 6 : 0, ends ? 6 : 0];
    const line = Math.min(15, height);
    box.style.cssText = `position:absolute;left:0;right:0;top:${from * g.hour - 1}px;height:${height}px;box-sizing:border-box;overflow:hidden;
      padding:${length < 0.75 ? Math.max(0, (height - line) / 2) : 4}px 8px;border-radius:${top}px ${top}px ${bottom}px ${bottom}px;
      font:400 ${Math.min(12, line)}px/${line}px 'Google Sans Text','Google Sans',Roboto,Arial,sans-serif;letter-spacing:.1px;user-select:none`;
    box.style.cursor = look.cursor;
    box.style.background = look.background;
    box.style.color = look.color;
    box.style.textDecoration = look.decoration;
    box.setAttribute('aria-hidden', 'true'); // screen readers keep using Calendar's own element
    box.textContent = '';
    if (length < 0.4 && !starts) return; // just the tail of a block that is labelled in the column before
    const title = document.createElement('div');
    title.textContent = look.title;
    title.style.cssText = 'font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
    box.append(title);
    if (length < 0.75) return title.append(', ' + label);
    const time = document.createElement('div');
    time.textContent = label;
    time.style.cssText = 'overflow:hidden;white-space:nowrap';
    box.append(time);
  }

  function lookOf(chip, edge) {
    const s = chip && getComputedStyle(chip);
    // A custom colour adds a sibling before Calendar's clipped date/description.
    const text = chip && [...chip.children].findLast(e => e.offsetHeight > 1 && e.innerText.trim());
    const leaf = text && ([...text.querySelectorAll('*')].find((e) => !e.children.length && e.innerText) ?? text);
    return {
      title: text?.innerText.split('\n')[0].replace(/,\s*$/, '') || '(No title)',
      cursor: s?.cursor ?? 'default',
      background: s?.background ?? draftColor ?? '#4b99d2',
      color: leaf ? getComputedStyle(leaf).color : '#1f1f1f',
      decoration: leaf ? getComputedStyle(leaf).textDecorationLine : 'none',
      edge,
    };
  }

  // The colour behind the grid, for the thin outline between overlapping events.
  function pageColor(row) {
    for (let e = row; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (!/, 0\)$/.test(c)) return c;
    }
    return 'transparent';
  }

  function drawLabels({ labels, hour }, hours) {
    const list = labels?.firstElementChild;
    if (!list) return;
    const source = [...list.children];
    const add = (text, top) => {
      if (!text) return;
      const label = document.createElement('div');
      label.className = text.className + ' dsa-label';
      label.style.cssText = `display:block;position:absolute;right:8px;white-space:nowrap;top:${top}px`;
      label.textContent = text.textContent;
      list.append(label);
    };
    // Calendar hides the first tick. Keep its localized text inside the scroll area.
    const midnight = source[0]?.firstElementChild;
    if (!hours && midnight && !midnight.offsetHeight) add(midnight, 0);
    for (let h = 0; h <= hours; h++) add(source[h]?.firstElementChild, (DAY + h) * hour - 8);
  }

  function render(g, hours) {
    draftBox = null;
    reset();
    style.disabled = !g || !hours;
    if (!g || !hours) {
      if (g) drawLabels(g, 0);
      document.querySelectorAll('.dsa-extra, .dsa-box').forEach((e) => e.remove());
      boxes.clear();
      hideStyle.textContent = '';
      return;
    }
    const { cells, row, hour } = g;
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

    drawLabels(g, hours);

    const lefts = cells.map((c) => c.getBoundingClientRect().left);
    cells.forEach((cell, i) => {
      const items = timed(cell);
      // The hours below midnight belong to the next day, so its column draws them (and gets their clicks).
      let lane = g.lanes[i + 1];
      const spare = cell.querySelector(':scope > .dsa-extra');
      if (lane) {
        lane.classList.add('dsa-lane');
        spare?.remove();
      } else if (!(lane = spare)) {
        lane = document.createElement('div');
        lane.className = 'dsa-extra';
        cell.append(lane);
      }
      lane.style.setProperty('--dsa-width', cell.offsetWidth + 'px');
      lane.style.setProperty('--dsa-shift', lefts[i] - (lefts[i + 1] ?? lefts[i]) + 'px');

      // Hidden chips move too: Calendar opens its popups beside them.
      for (const e of items) {
        if (i === 0 || px(e, 'top') >= extra - 1) continue;
        e.classList.add('dsa-moved');
        e.style.setProperty('--dsa-x', lefts[i - 1] - lefts[i] + 'px');
        e.style.setProperty('--dsa-y', full + 'px');
        e.style.setProperty('--dsa-room', extra - px(e, 'top') + 'px'); // or it would add scrolling below the last hour
      }
    });
    drawEvents(g, hours, orphan);
  }

  // Runs before the browser paints, so Calendar's own layout is never seen.
  const observer = new MutationObserver((records) => {
    const nodes = (r) => [...r.addedNodes, ...r.removedNodes];
    const relevant = records.some((r) => r.type === 'childList'
      ? [...r.removedNodes].some((n) => /\bdsa-(box|extra|label)/.test(n.className)) // Calendar cleared ours
        || nodes(r).some((n) => n.nodeType === 1 && !isOurs(n) && (r.target.closest(`${GRID}, ${LABELS}`) || n.matches(CELL) || n.querySelector(CELL)))
      : r.target === root || (!isOurs(r.target) && r.target.closest(GRID)));
    if (relevant) refresh();
    settle();
    scheduleEditor();
    if (shown && ghosts.some((e) => !e.isConnected)) draw(...shown); // Calendar's redraw can remove it
  });
  const resizes = new ResizeObserver(() => { refresh(); scheduleEditor(); });
  let watched;

  // Calendar sometimes reuses the same columns when changing dates.
  const dates = (g) => g.cells.map((c) => c.dataset.datekey).join(',');
  function sameGrid(d, g, hours) {
    return g && d.hours === hours && d.g.hour === g.hour && d.dates === dates(g) &&
      d.g.cells.length === g.cells.length && g.cells.every((c, i) => c === d.g.cells[i]);
  }

  // Calendar can replace either half of a split event while the pointer is down.
  // Rebind only if the same movable event still occupies the original interval.
  function rebindMove(d) {
    const g = d.g;
    const { first, start, end } = d.event;
    const matches = chipsIn(g.cells[first]).filter(c => c.dataset.eventid === d.id);
    if (matches.length !== 1 || !('dragsourceType' in matches[0].dataset)) return false;
    const current = eventOf(g, matches[0]);
    if (current.start !== start || current.end !== end) return false;
    d.chip = matches[0];
    d.event = current;
    return true;
  }

  function refresh() {
    const hours = startHour();
    const g = (hours || root.dataset.dayStart === '0') && grid();
    const active = drag ?? shown?.[0];
    if (active && !sameGrid(active, g, hours)) {
      if (drag) cancel();
      else clear();
    } else if (drag?.chip && !drag.chip.isConnected && !(drag.own && drag.mode === 'move')) cancel();
    render(g, hours);
    const row = g?.row;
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

  function replay(target, from, to, horizontal = false) {
    const g = grid();
    if (!g || !target?.isConnected || !g.cells[from[0]] || !g.cells[to[0]]) return clear();
    const { scroller, labels } = g;
    const top = scroller.scrollTop;
    style.disabled = true;
    replayStyle.disabled = false;
    scroller.scrollTop = 0;
    // Overlapping events can occupy only one side of the day column.
    const source = g.cells[from[0]].getBoundingClientRect();
    const chip = target.matches(CHIP) && target.getBoundingClientRect();
    const fraction = chip ? clamp((chip.left + chip.width / 2 - source.left) / source.width, 0.05, 0.95) : 0.5;
    const send = (type, [col, h], buttons) => {
      const r = g.cells[col].getBoundingClientRect();
      const Event = type.startsWith('pointer') ? PointerEvent : MouseEvent;
      target.dispatchEvent(new Event(type, {
        bubbles: true, cancelable: true, composed: true, view: window, detail: 1, button: 0, buttons,
        clientX: r.left + r.width * fraction, clientY: r.top + h * r.height / DAY, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      }));
    };
    try {
      for (const t of ['pointerdown', 'mousedown']) send(t, from, 1);
      // Start a horizontal drag in the source column before entering the destination.
      if (horizontal) {
        for (const t of ['pointermove', 'mousemove']) send(t, [from[0], from[1] + 0.5], 1);
      }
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
  let owned = false; // whether the latest press was ours to handle

  const snap = (h) => Math.round(h * 4) / 4;
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const dialog = () => [...document.querySelectorAll('[role=dialog], [role=alertdialog]')].find((d) => d.offsetWidth);

  // Calendar may anchor its quick editor to the original, unshifted column.
  // Keep the editor above the grid if neither side has room.
  let draftBox, shiftedPanel, editorFrame;
  function scheduleEditor() {
    if (!editorFrame && (draftBox || shiftedPanel || (pending && !pending.id))) {
      editorFrame = requestAnimationFrame(positionEditor);
    }
  }
  window.addEventListener('resize', scheduleEditor);

  function positionEditor() {
    editorFrame = null;
    const box = draftBox?.isConnected ? draftBox : (pending && !pending.id ? ghosts[0] : null);
    const popup = box && dialog();
    const panel = popup?.matches('[role=dialog]') && popup.querySelector('input, [contenteditable=true]') ? popup : null;
    if (shiftedPanel && panel !== shiftedPanel) {
      shiftedPanel.classList.remove('dsa-editor');
      shiftedPanel.style.removeProperty('--dsa-editor-x');
      shiftedPanel = null;
    }
    if (!panel) return;
    const r = panel.getBoundingClientRect(), b = box.getBoundingClientRect();
    const offset = parseFloat(panel.style.getPropertyValue('--dsa-editor-x')) || 0;
    const left = r.left - offset;
    let x = left;
    if (r.bottom > b.top && r.top < b.bottom && left < b.right && left + r.width > b.left) {
      const choices = [b.left - r.width - 12, b.right + 12].filter(v => v >= 8 && v + r.width <= root.clientWidth - 8);
      x = choices.sort((u, v) => Math.abs(u - left) - Math.abs(v - left))[0] ?? left;
    }
    if (Math.abs(x - r.left) < 0.5) return;
    panel.style.setProperty('--dsa-editor-x', x - left + 'px');
    panel.classList.add('dsa-editor');
    shiftedPanel = panel;
  }

  // Where the pointer is, as a column and hours below that column's midnight.
  function locate(g, e) {
    const rects = g.cells.map((c) => c.getBoundingClientRect());
    const rtl = rects[0].left > rects.at(-1).left;
    const col = rects.findIndex((r) => rtl ? e.clientX >= r.left : e.clientX < r.right);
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
    if (!g || !e.isPrimary || e.button !== 0 || e.ctrlKey || e.pointerType === 'touch' || !g.row.contains(e.target)) return null;
    const { col, h } = locate(g, e);
    const d = { pointerId: e.pointerId, dates: dates(g), g, hours, col, grab: col * DAY + h, x: e.clientX, y: e.clientY, last: e, moved: false, own: h > DAY };

    const shown = e.target.closest(`${CHIP}, .dsa-box`);
    if (!shown) return { ...d, mode: 'create', own: d.own && !!g.cells[col + 1] }; // the last column has no next day to use
    const ours = shown.matches('.dsa-box');
    d.chip = ours ? chipOf.get(shown) : shown;
    if (!d.chip?.isConnected || !d.chip.dataset.eventid) return null;
    d.id = d.chip.dataset.eventid;
    d.event = eventOf(g, d.chip);
    d.own = ours;
    // Can't be moved, e.g. someone else's event. Our boxes still need to pass clicks on.
    if (!('dragsourceType' in d.chip.dataset) || d.event.start < hours) return ours ? { ...d, mode: 'click' } : null;
    const box = shown.getBoundingClientRect();
    const resizable = ours ? shown.classList.contains('dsa-resizable') : handleOf(d.chip);
    const edge = resizable && box.bottom - e.clientY <= Math.min(8, box.height / 3);
    return { ...d, mode: edge ? 'resize' : 'move' };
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
    // A mostly horizontal move can drift a little past the usual half-slot threshold.
    const drift = h - (grab - d.col * DAY);
    const shift = col !== d.col && Math.abs(drift) < 0.16 ? 0 : snap(drift);
    const a = clamp(start + (col - d.col) * DAY + shift, top, Math.min(top + DAY, d.g.cells.length * DAY) - 0.25);
    return [a, a + end - start];
  }

  function update(d) {
    if (!d.moved) {
      if (Math.hypot(d.last.clientX - d.x, d.last.clientY - d.y) < 4) return;
      if (d.mode === 'click') return cancel(); // dragging a read-only event isn't a click
      d.moved = true;
      d.look = lookOf(d.event?.parts[0]);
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
    if (shown?.[1] !== a || shown[2] !== b) draw(d, a, b);
  }

  function takeOver(d) {
    if (d.mode !== 'create') root.classList.add('dsa-dragging');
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
    if (by) d.g.scroller.scrollTop += clamp(by / 3, -12, 12); // scroll listener updates the preview
    requestAnimationFrame(() => autoscroll(d));
  }

  function finish(d) {
    // Resolve on release: the two halves may disappear and return in separate paints.
    if (d.own && d.mode === 'move' && !rebindMove(d)) return clear();
    if (!d.moved && d.mode !== 'create') {
      clear();
      // As in Calendar, clicking a draft that is still being edited does nothing.
      if (!('keyboardactiontype' in d.chip.dataset)) return;
      const col = d.g.cells.findIndex((c) => c.contains(d.chip));
      const h = (px(d.chip, 'top') + px(d.chip, 'height') / 2) / d.g.hour;
      setTimeout(() => { // after the real click, which would close the popup again
        if (!d.chip.isConnected || !sameGrid(d, grid(), startHour())) return;
        if (d.clicks > 1) d.chip.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window, detail: 2 }));
        else replay(d.chip, [col, h], [col, h]);
      });
      return;
    }
    const [a, b] = result(d);
    if (!d.moved && dialog()) {
      // Like Calendar, a click beside an open popup only closes it.
      replay(laneOf(d.g.cells[d.col]), [d.col, 12], [d.col, 12]);
      return;
    }
    d.look ??= lookOf(d.event?.parts[0]);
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
      const delta = (a % DAY) - (start % DAY);
      const rest = Math.abs(delta) < 1e-6 ? 0 : delta; // five-minute times can differ by rounding noise
      const from = DAY / 2 - rest / 2;
      // Calendar truncates the whole displacement, including days. Even a level
      // drop needs margin inside the slot or pixel rounding can lose 15 minutes.
      const extra = Math.sign(a - start) * 0.1;
      replay(parts[0], [first, from], [Math.floor(a / DAY), from + rest + extra], rest === 0);
    }
  }

  function onPointer(e) {
    if (!e.isTrusted) return; // only real input; this also skips our own replays
    const { type } = e;
    if (type.startsWith('pointer') && drag && drag.pointerId !== e.pointerId) return;
    if (type === 'pointerdown') {
      if (drag) cancel();
      swallowClick = false;
      drag = begin(e);
      owned = !!drag?.own;
      if (!drag) return;
      clear();
      if (drag.own) drag.g.row.setPointerCapture(e.pointerId);
    } else if (type === 'click' && swallowClick) {
      swallowClick = false;
      return stop(e);
    } else if (type === 'dblclick' && owned) return stop(e);
    else if (!drag) return;

    const d = drag;
    if (type === 'pointermove' || type === 'pointerup') d.last = e;
    if (type === 'pointerup' && !d.moved && d.own) {
      update(d); // a fast drop can arrive before the first move
      if (!drag) return stop(e);
    }
    if (type === 'pointermove') {
      if (!(e.buttons & 1)) return cancel(); // mouseup outside the browser
      update(d);
    }
    if (type === 'mouseup' && e.button === 0) {
      endDrag();
      d.clicks = e.detail;
      if (d.own) swallowClick = true;
      if (d.own || d.cover) finish(d);
    } else if (type === 'pointercancel') cancel();
    if (d.own) stop(e);
  }

  function stop(e) {
    e.stopImmediatePropagation();
    if (e.type === 'mousedown') e.preventDefault();
  }

  function endDrag() {
    const { g, pointerId } = drag;
    drag = null;
    root.classList.remove('dsa-dragging');
    if (g.row.isConnected && g.row.hasPointerCapture(pointerId)) g.row.releasePointerCapture(pointerId);
  }

  function cancel() {
    if (drag.own) swallowClick = true;
    endDrag();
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
    if (!d.chip) return;
    const id = d.id;
    fadeStyle.textContent = `${chipWithId(id)}, .dsa-box[data-id="${CSS.escape(id)}"] { opacity: ${opacity} !important }`;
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
    const chips = g?.cells.flatMap(chipsIn) ?? [];
    const done = chips.find((c) => {
      const fresh = !pending.ids.has(c.dataset.eventid);
      if (!fresh && c.dataset.eventid !== pending.id) return false;
      const { parts, start, end } = eventOf(g, c);
      // Calendar briefly leaves stale copies behind; wait until only the result is left.
      if (chips.filter((o) => o.dataset.eventid === c.dataset.eventid).length > parts.length) return false;
      return Math.abs(start - pending.a) < 0.26 && (Math.abs(end - pending.b) < 0.26 || pending.b - pending.a < 0.75);
    });
    if (done && !pending.id) draftColor = getComputedStyle(done).backgroundColor;
    if (done || (pending.id && popup && popup !== pending.popup)) clear();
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
    const g = d.g;
    shown = [d, a, b];
    const label = timeText(g, a, b);
    const parts = split(a, b, d.hours).filter((p) => g.cells[p.col]);
    parts.forEach((part, i) => {
      const box = ghosts[i] ??= document.createElement('div');
      if (box.parentElement !== g.cells[part.col]) g.cells[part.col].append(box);
      box.className = 'dsa-ghost';
      paint(box, g, part, d.look, label);
      box.style.zIndex = 1000;
      box.style.pointerEvents = 'none';
      box.style.boxShadow = '0 3px 10px rgb(0 0 0/.35)';
    });
    ghosts.splice(parts.length).forEach((e) => e.remove());
  }

  // Closing a popup focuses the whole day column, and the browser would scroll to fit it.
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (options) {
    focus.call(this, startHour() && this.matches(CELL) ? { ...options, preventScroll: true } : options);
  };

  // ---- Start ----

  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick'])
    window.addEventListener(t, onPointer, true);
  window.addEventListener('keydown', (e) => {
    if (!drag || !e.isTrusted || e.key !== 'Escape') return;
    if (drag.own) e.stopImmediatePropagation();
    cancel();
  }, true);
  // Calendar's hover cards and right-click menu need to reach its own element.
  for (const t of ['mouseover', 'mouseout', 'contextmenu'])
    window.addEventListener(t, (e) => {
      const chip = e.isTrusted && !drag && e.target.matches?.('.dsa-box, .dsa-box *') && chipOf.get(e.target.closest('.dsa-box'));
      if (!chip) return;
      stop(e);
      if (t === 'contextmenu') e.preventDefault();
      const { clientX, clientY, screenX, screenY, button, buttons, detail } = e;
      chip.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window, clientX, clientY, screenX, screenY, button, buttons, detail }));
    }, true);
  window.addEventListener('blur', () => drag && cancel());
  window.addEventListener('scroll', () => drag?.moved && update(drag), true); // keep up with auto-scrolling

  const init = () => {
    document.head.append(style, replayStyle, fadeStyle, hideStyle); // hiding wins over fading
    replayStyle.disabled = true;
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'data-datekey', 'data-dragsource-type'] });
    observer.observe(root, { attributes: true, attributeFilter: ['data-day-start'] });
    refresh();
  };
  document.body ? init() : addEventListener('DOMContentLoaded', init);
})();
