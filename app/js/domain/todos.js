// The status of a todo (contracts/journal_todos.py, JTD-0005) and the sort of the todo list (todos/sorting.py).
// @relation(TOD-0010, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./days.js') : root.CM.days);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).todos = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D) {
  'use strict';

  // key -> [label, kind, field]
  var COLUMNS = { date: ['Created', 'value', 'date'], title: ['To do', 'text', 'title'], owner: ['Owner', 'text', 'owner'],
    due: ['Due', 'value', 'due'], source: ['About', 'text', 'source_name'], status: ['Status', 'value', 'status_rank'] };
  var DEFAULT = [['due', false]];
  var STATUS_RANK = { overdue: 0, open: 1, done: 2 };

  // "done", "overdue" (open and due before today) or "open".
  // @relation(JTD-0005, scope=function)
  function status(entry, today) {
    if (entry.done_at) return 'done';
    if (entry.due && entry.due < today) return 'overdue';
    return 'open';
  }

  // What a journal row needs to show a todo (JTD-0006); `owner` is the person, or null.
  // @relation(JTD-0006, scope=function)
  function row_fields(entry, today, owner) {
    if (entry.kind !== 'todo') return { todo: false };
    return { todo: true, done: !!entry.done_at, status: status(entry, today), owner: owner ? owner.ref : '',
      due: entry.due || null, done_at: entry.done_at || null };
  }

  // Python's str.casefold, near enough: upper then lower case also turns ß into ss.
  var fold = function (s) { return String(s).toUpperCase().toLowerCase(); };

  // `rows` ordered by `keys` [[column, descending]], stable; a missing value goes last whatever the direction.
  // @relation(TOD-0010, scope=function)
  function sort_rows(rows, keys) {
    keys.slice().reverse().forEach(function (key) {
      var column = COLUMNS[key[0]], field = column[2], text = column[1] === 'text';
      var absent = function (r) { return r[field] === null || r[field] === undefined || r[field] === ''; };
      var of = function (r) { return text ? fold(r[field]) : r[field]; };
      var cmp = function (a, b) {
        var x = of(a), y = of(b);
        return typeof x === 'number' ? x - y : D.compare(x, y);
      };
      var present = rows.filter(function (r) { return !absent(r); });
      present.sort(key[1] ? function (a, b) { return cmp(b, a); } : cmp); // equal rows keep their order either way
      rows = present.concat(rows.filter(absent));
    });
    return rows;
  }

  return { COLUMNS: COLUMNS, DEFAULT: DEFAULT, STATUS_RANK: STATUS_RANK, status: status, row_fields: row_fields, sort_rows: sort_rows };
});
