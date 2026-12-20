/*
 * The todos (todos/services.py, TOD-0009, TOD-0013): the journal entries of kind "todo" of contracts and tenders,
 * seen together. Creating, changing, completing and deleting them is done by the journal services of each; this
 * module only reads.
 */
// @relation(TOD-0009, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../util.js') : root.CM.util, node ? require('../domain/todos.js') : root.CM.todos,
    node ? require('../domain/journal-links.js') : root.CM.journalLinks);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).services = root.CM.services || {}).todos = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, T, J) {
  'use strict';

  function row(m, entry, today, contract, tender) {
    var state = T.status(entry, today), owner = entry.owner ? m.person.get(entry.owner) : null;
    return { entry: entry, title: entry.description, date: entry.date, due: entry.due || null, owner: owner ? owner.ref : '',
      done: !!entry.done_at, status: state, contract: contract || null, tender: tender || null,
      source_name: contract ? J.contract_title(contract) : J.tender_title(tender), status_rank: T.STATUS_RANK[state] };
  }

  // Every todo as a row, filtered by `show`: open (overdue ones included), overdue, done or all (TOD-0009). An entry
  // shared by several tenders shows once, for the first of them.
  // @relation(TOD-0009, scope=function)
  function todo_rows(m, today, show) {
    var rows = [];
    m.contracts.forEach(function (c) {
      c.journal.forEach(function (e) { if (e.kind === 'todo') rows.push(row(m, e, today, c, null)); });
    });
    m.tenders.forEach(function (t) {
      t.journal.forEach(function (e) {
        if (e.kind !== 'todo') return;
        var tenders = m.refs.tendersOfEntry.get(e.id) || [t.id];
        if (tenders[0] !== t.id) return; // a second copy of the entry, written by hand: the model ignores it
        var first = tenders.filter(function (x) { return m.tender.has(x); }).sort(U.compareIds)[0];
        rows.push(row(m, e, today, null, m.tender.get(first)));
      });
    });
    show = show || 'all';
    if (show !== 'all') rows = rows.filter(function (r) { return r.status === show || (show === 'open' && r.status === 'overdue'); });
    return rows;
  }

  // [open, overdue] todos; the overdue ones are also open (TOD-0013).
  // @relation(TOD-0013, scope=function)
  function counts(m, today) {
    var rows = todo_rows(m, today, 'open');
    return [rows.length, rows.filter(function (r) { return r.status === 'overdue'; }).length];
  }

  return { todo_rows: todo_rows, counts: counts };
});
