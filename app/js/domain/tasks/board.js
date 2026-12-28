/*
 * The board: one column for each status, in the order of `position`; and where a record goes when it is put somewhere
 * else in an order, changing as few files as it can (Data Format, "Positions"). Pure. place() serves the lists too.
 */
// @relation(BRD-0001, scope=file)
// @relation(BRD-0002, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../../util.js') : root.TABS.util, node ? require('../../toml-io.js') : root.TABS.tomlIo);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).taskBoard = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, IO) {
  'use strict';

  var STEP = 1024;
  var MOST = Number.MAX_SAFE_INTEGER;

  function byText(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  // Lower position first; records without one last, in the order they were created, so that a new one is last; equal
  // ones by id.
  // @relation(BRD-0001, scope=function)
  function compare(a, b) {
    var x = a.position, y = b.position;
    if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0) || byText(a.created_at || '', b.created_at || '') || U.compareIds(a.id, b.id);
    return x - y || U.compareIds(a.id, b.id);
  }

  // [{status, tasks}] of the tasks given (already filtered), archived ones left out.
  // @relation(BRD-0001, scope=function)
  function columns(tasks) {
    return IO.STATUSES.map(function (status) {
      return { status: status, tasks: tasks.filter(function (t) { return t.status === status && !t.archived; }).sort(compare) };
    });
  }

  // New positions for seq[a..b) between the positions of its neighbours, or null when there is no room.
  function spread(seq, a, b) {
    var lo = a > 0 ? seq[a - 1].position : null, hi = b < seq.length ? seq[b].position : null, n = b - a, out = [], i;
    if (lo === null && hi === null) for (i = 0; i < n; i++) out.push(i * STEP);
    else if (lo === null) for (i = 0; i < n; i++) out.push(hi - (n - i) * STEP);
    else if (hi === null) for (i = 0; i < n; i++) out.push(lo + (i + 1) * STEP);
    else {
      var gap = Math.floor((hi - lo) / (n + 1));
      if (gap < 1) return null;
      for (i = 0; i < n; i++) out.push(lo + gap * (i + 1));
    }
    return out.every(function (p) { return p >= -MOST && p <= MOST; }) ? out : null;
  }

  // The new positions that put the record `moved` at place `index` of the ordered `records` (which may or may not hold
  // it already): [{id, position}], usually only its own. When its neighbours leave no number between them, as many
  // neighbours as needed get new ones too.
  // @relation(BRD-0002, scope=function)
  function place(records, moved, index) {
    var seq = records.filter(function (r) { return r.id !== moved.id; }).sort(compare);
    index = Math.max(0, Math.min(seq.length, Math.floor(index) || 0));
    seq.splice(index, 0, { id: moved.id, position: null });
    var a = index, b = index + 1;
    // records without a position come last, so those before the place must get one
    while (a > 0 && seq[a - 1].position === null) a--;
    var out = spread(seq, a, b);
    while (!out) {
      if (b < seq.length) b++; else if (a > 0) a--; else break;
      out = spread(seq, a, b);
    }
    // the ends of the range are used up: number them all again
    if (!out) { a = 0; b = seq.length; out = seq.map(function (r, i) { return i * STEP; }); }
    var known = new Map(records.map(function (r) { return [r.id, r.position]; }));
    known.set(moved.id, moved.position);
    return out.map(function (p, i) { return { id: seq[a + i].id, position: p }; }).filter(function (c) { return known.get(c.id) !== c.position; });
  }

  // A task dragged to place `index` of the column of `status`: {status, changes: [{id, position}], completes}. It
  // changes nothing: the service saves, and completes the task when `completes` (a repeating one moves on instead).
  // @relation(BRD-0002, scope=function)
  function move(m, id, status, index) {
    var t = m.task.get(id);
    if (!t || IO.STATUSES.indexOf(status) < 0) return null;
    var column = m.tasks.filter(function (x) { return x.status === status && !x.archived; });
    return { status: status, changes: place(column, t, index), completes: status === 'done' && t.status !== 'done' };
  }

  return { STEP: STEP, compare: compare, columns: columns, place: place, move: move };
});
