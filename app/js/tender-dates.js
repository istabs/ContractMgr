/*
 * The grid of the page "Real dates" (TND-0033, TND-0034): select cells in a rectangle, type, copy and paste blocks,
 * undo. What it decides is in tender-dates-core.js, tested under Node; what it saves goes through the page's action
 * 'dates-save', with the context of the last drawing. The page is drawn again after a refused change, a sort or a change made outside, so
 * the listeners are on the document and look for the table when an event comes; mount() is called after each drawing.
 *
 * Changes are saved one after the other, in the order made: the shell refuses an action while another runs, and who
 * types fast would lose dates. When one is refused, those waiting behind it are dropped with it. What waits when the
 * page is left is saved first: the next page is drawn after it (settled, main.js).
 */
// @relation(TND-0033, scope=file)
// @relation(TND-0034, scope=file)
// @relation(SEC-0003, scope=file)
(function () {
  'use strict';
  var CM = window.CM, Core = CM.tenderDatesCore, PHASES = CM.workflow.PHASES;
  var FIRST = 3; // the cells before the first date: Identifier, Name, State
  var COLS = Object.keys(PHASES).length;
  var done = Core.history(100);
  var context = null, url = ''; // of the last drawing
  var anchor = null, active = null; // {id, phase}: the two corners of the selection; the active cell moves
  var editor = null; // {td, input, finish} while a cell is typed in
  var dragging = false;
  var queue = Promise.resolve(), waiting = 0, latest = null, round = 0; // `round` changes when what waits is dropped

  function table() { return document.getElementById('dates-grid'); }
  function rows(t) { return t.tBodies[0].rows; }
  function cellAt(t, row, col) { var r = rows(t)[row]; return r ? r.cells[FIRST + col] || null : null; }
  function place(td) { return { row: td.parentNode.sectionRowIndex, col: td.cellIndex - FIRST }; }
  function address(td) { return td ? { id: td.dataset.id, phase: td.dataset.phase } : null; }
  function find(a) { return a ? document.getElementById('real-' + a.id + '-' + a.phase) : null; }
  function same(a, b) { return !!a && !!b && a.id === b.id && a.phase === b.phase; }

  // Why the last change was refused stays beside what is said next, as who types on may not have seen it, until a
  // click in the table or Escape.
  var failure = '';
  function say(text, isError) {
    var el = document.getElementById('dates-status');
    if (!el) return;
    el.textContent = text + (failure ? (text ? ' ' : '') + failure : '');
    el.classList.toggle('is-error', !!isError || !!failure);
  }
  function seen() { if (failure) { failure = ''; say('', false); } }

  /* ---------------- the selection ---------------- */

  function selection() {
    var a = find(anchor), b = find(active);
    return a && b ? Core.rect(place(a), place(b)) : null;
  }

  // @relation(TND-0033, scope=function)
  function paint() {
    var t = table();
    if (!t) return;
    t.querySelectorAll('td.is-selected, td.is-active').forEach(function (td) { td.classList.remove('is-selected', 'is-active'); });
    var s = selection();
    if (!s) { t.removeAttribute('aria-activedescendant'); return; }
    for (var r = s.top; r <= s.bottom; r++) for (var c = s.left; c <= s.right; c++) cellAt(t, r, c).classList.add('is-selected');
    var td = find(active);
    td.classList.add('is-active');
    t.setAttribute('aria-activedescendant', td.id);
  }

  function select(td, extend) {
    active = address(td);
    if (!extend || !find(anchor)) anchor = active;
    paint();
  }
  function forget() { anchor = active = null; dragging = false; }

  function go(t, row, col, extend) {
    var td = cellAt(t, Math.max(0, Math.min(rows(t).length - 1, row)), Math.max(0, Math.min(COLS - 1, col)));
    if (!td) return;
    select(td, extend);
    td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // Tab: the next cell, at the end of a row the first of the next one. False at the end of the table (or, backwards,
  // at its start), where Tab leaves it.
  function step(t, back) {
    var at = place(find(active)), n = at.row * COLS + at.col + (back ? -1 : 1);
    if (n < 0 || n >= rows(t).length * COLS) return false;
    go(t, Math.floor(n / COLS), n % COLS);
    return true;
  }

  /* ---------------- saving ---------------- */

  // `make()` gives the cells to save when their turn comes, or null; `after(cells)` once they are saved.
  // @relation(TND-0034, scope=function)
  function enqueue(make, after, word) {
    var mine = round, ctx = context;
    waiting++;
    queue = queue.then(async function () {
      while (CM.shell.busy) await new Promise(function (go) { setTimeout(go, 20); }); // another action of the page
      var cells = mine === round && CM.shell.repo === ctx.repo ? make() : null, result = null;
      if (!cells) return;
      try { result = await CM.pages['tenders:dates'].actions['dates-save'](ctx, null, cells); } catch (e) { console.error(e); }
      // the page left while it was saving, or the folder closed: nothing to show, nor to undo
      var here = onPage() && CM.shell.repo === ctx.repo;
      if (!result || !result.ok) {
        round++;
        latest = null;
        if (!here) return;
        failure = 'A change was refused. ' + (result && result.reason ? result.reason : 'The table shows the dates as they are.');
        // a cell being typed in is left open: what is typed next would go to another place
        if (editor && result && result.cells) refresh(result.cells); else context.render();
        say('', true);
        return;
      }
      if (!here) return;
      after(cells);
      latest = result.cells;
      var n = Object.keys(cells).reduce(function (sum, id) { return sum + Object.keys(cells[id]).length; }, 0);
      say(word + ' ' + n + (n === 1 ? ' date.' : ' dates.'), false);
    }).finally(function () { if (!--waiting && latest) { refresh(latest); latest = null; } });
  }

  // For the shell: resolves once nothing waits to be saved, or null when nothing does.
  // @relation(TND-0034, scope=function)
  function settled() { return waiting ? queue.then(settled) : null; }

  function onPage() { return !!document.getElementById('dates-status') && CM.router.parse(location.hash).name === 'tenders:dates'; }

  // The cells as the folder has them, once nothing waits (until then the table shows what was typed), without drawing
  // the table again: another cell may be being typed in.
  function refresh(cells) {
    var t = table();
    if (!t) return;
    t.querySelectorAll('td.cell').forEach(function (td) {
      var c = cells[td.dataset.id] && cells[td.dataset.id][td.dataset.phase];
      td.classList.remove('is-saving');
      if (!c) return;
      td.dataset.value = c.value;
      td.title = c.note;
      td.classList.toggle('is-late', c.late);
      if (!editor || editor.td !== td) td.textContent = c.value;
    });
  }

  // Changes [{td, value}], each a day or '': shown at once, and saved.
  // @relation(TND-0034, scope=function)
  function change(list) {
    var cells = Object.create(null), n = 0;
    list.forEach(function (x) {
      var id = x.td.dataset.id, was = x.td.dataset.value;
      if (was === x.value) return;
      (cells[id] = cells[id] || {})[x.td.dataset.phase] = { from: was, to: x.value };
      n++;
      x.td.dataset.value = x.td.textContent = x.value;
      x.td.classList.add('is-saving');
    });
    if (n) enqueue(function () { return cells; }, done.push, 'Saved');
  }

  function undo() { enqueue(function () { var c = done.undo(); if (!c) say('Nothing to undo.', false); return c && Core.invert(c); }, function (c) { done.undone(Core.invert(c)); }, 'Undone:'); }
  function redo() { enqueue(function () { var c = done.redo(); if (!c) say('Nothing to redo.', false); return c; }, done.redone, 'Redone:'); }

  /* ---------------- typing in a cell ---------------- */

  // `first`: the character that started it, which replaces the date; without it the date is edited.
  // @relation(TND-0033, scope=function)
  function edit(t, td, first) {
    if (editor) return;
    var input = document.createElement('input'), over = false;
    input.type = 'text';
    input.value = first === undefined ? td.dataset.value : first;
    input.setAttribute('aria-label', PHASES[td.dataset.phase] + ', ' + td.parentNode.cells[0].textContent.trim());
    // no longer read again under the hands of who types (main.js, refreshNow)
    CM.shell.dirty = true;
    td.textContent = '';
    td.appendChild(input);
    input.focus({ preventScroll: true });
    if (first === undefined) input.select();

    // `stay`: a date that is not one keeps the cell open (Enter, Tab); otherwise it is given up, and said so.
    function finish(commit, stay) {
      if (over) return true;
      var value = commit ? Core.readDate(input.value) : null;
      if (commit && value === null) {
        say('"' + input.value + '" is not a date. Write 2026-11-16 or 16/11/2026.', true);
        if (stay) { input.setAttribute('aria-invalid', 'true'); return false; }
      }
      over = true;
      editor = null;
      CM.shell.dirty = false;
      td.textContent = td.dataset.value;
      if (value !== null && document.contains(td)) change([{ td: td, value: value }]);
      return true;
    }
    editor = { td: td, finish: finish };
    input.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'Escape') { e.preventDefault(); finish(false); t.focus({ preventScroll: true }); } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        if (!finish(true, true)) return;
        t.focus({ preventScroll: true });
        var at = place(td);
        if (e.key === 'Enter') go(t, at.row + (e.shiftKey ? -1 : 1), at.col); else step(t, e.shiftKey);
      }
    });
    input.addEventListener('blur', function () { finish(document.contains(input)); });
  }

  /* ---------------- the events ---------------- */

  function cellOf(e) { return e.target.closest ? e.target.closest('#dates-grid td.cell') : null; }
  // The table when the keyboard is on it and no cell is being typed in.
  function focused() { var t = table(); return t && !editor && document.activeElement === t ? t : null; }

  document.addEventListener('mousedown', function (e) {
    var td = cellOf(e), t = table();
    if (!td || e.button !== 0 || (editor && editor.td === td)) return;
    seen();
    if (editor) editor.finish(true);
    e.preventDefault(); // no text is selected
    t.focus({ preventScroll: true });
    select(td, e.shiftKey);
    dragging = true;
  });
  document.addEventListener('mouseover', function (e) {
    var td = dragging ? cellOf(e) : null;
    if (td && !same(address(td), active)) select(td, true);
  });
  document.addEventListener('mouseup', function () { dragging = false; });
  document.addEventListener('dblclick', function (e) {
    var td = cellOf(e);
    if (td && !editor) { select(td); edit(table(), td); }
  });

  var ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  function fill(t, value) {
    var s = selection();
    if (s) change(Core.targets(s, [[value]], { rows: rows(t).length, cols: COLS }).map(function (x) { return { td: cellAt(t, x.row, x.col), value: value }; }));
  }

  // @relation(TND-0033, scope=function)
  document.addEventListener('keydown', function (e) {
    var t = focused(), td = t && find(active), command = e.ctrlKey || e.metaKey, key = e.key;
    if (!t || e.altKey && !(e.ctrlKey && key.length === 1)) return;
    if (command) {
      var k = key.toLowerCase();
      if (k === 'z') { if (e.shiftKey) redo(); else undo(); } else if (k === 'y') redo();
      else if (k === ';' && td) { var day = t.parentNode.getAttribute('data-today'); if (day) fill(t, day); } else return;
    } else if (ARROWS[key]) {
      if (td) { var at = place(td); go(t, at.row + ARROWS[key][0], at.col + ARROWS[key][1], e.shiftKey); } else go(t, 0, 0);
    } else if (!td) return;
    else if (key === 'Tab') { if (!step(t, e.shiftKey)) return; } else if (key === 'Enter' || key === 'F2') edit(t, td);
    else if (key === 'Delete' || key === 'Backspace') fill(t, '');
    else if (key === 'Escape') { seen(); forget(); paint(); } else if (key.length === 1 && key !== ' ') { select(td); edit(t, td, key); } else return;
    e.preventDefault();
  });

  // @relation(TND-0033, scope=function)
  document.addEventListener('copy', function (e) {
    var t = focused(), s = t && selection(), out = [];
    if (!s) return;
    for (var r = s.top; r <= s.bottom; r++) {
      out.push([]);
      for (var c = s.left; c <= s.right; c++) out[out.length - 1].push(cellAt(t, r, c).dataset.value);
    }
    e.clipboardData.setData('text/plain', Core.blockText(out));
    e.preventDefault();
  });

  // All of the block or none of it: one value that is no date refuses it, and the message says where it was going.
  // @relation(TND-0033, scope=function)
  document.addEventListener('paste', function (e) {
    var t = focused(), s = t && selection();
    if (!s) return;
    e.preventDefault();
    var list = Core.targets(s, Core.parseBlock(e.clipboardData.getData('text/plain')), { rows: rows(t).length, cols: COLS })
      .map(function (x) { return { td: cellAt(t, x.row, x.col), text: x.value, value: Core.readDate(x.value) }; });
    if (!list.length) return;
    var bad = list.filter(function (x) { return x.value === null; })[0];
    if (bad) {
      say('Nothing was pasted: "' + bad.text.slice(0, 40) + '" is not a date (' + bad.td.parentNode.cells[0].textContent.trim() + ', ' + PHASES[bad.td.dataset.phase] + ').', true);
      return;
    }
    change(list);
    anchor = address(list[0].td);
    active = address(list[list.length - 1].td);
    paint();
  });

  // What can be undone is of this page and this folder.
  window.addEventListener('hashchange', function () {
    if (CM.router.parse(location.hash).name !== 'tenders:dates') { done.clear(); forget(); failure = ''; }
  });

  // After each drawing: the selection stays on the same cells when the page is the same, on the active cell alone when
  // the rows are others (a sort, a filter), and goes when that cell is no longer there.
  // @relation(TND-0033, scope=function)
  function mount(view, ctx) {
    if (!context || ctx.repo !== context.repo) { done.clear(); forget(); round++; }
    context = ctx;
    CM.shell.settled = settled;
    if (ctx.route.url !== url) anchor = active;
    url = ctx.route.url;
    var typing = !!editor; // drawn again under the hands of who types: the rest of the text must not go to the table
    editor = null;
    dragging = false;
    var t = table();
    if (!find(active) || !find(anchor)) forget();
    if (t) {
      t.tabIndex = 0;
      t.setAttribute('role', 'grid');
      t.setAttribute('aria-label', 'Real dates');
      t.setAttribute('aria-multiselectable', 'true');
      paint();
      if (active && ctx.redraw && !typing && document.activeElement === document.body) t.focus({ preventScroll: true });
    }
    return null;
  }

  CM.tenderDates = { mount: mount };
})();
