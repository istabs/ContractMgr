/*
 * The month and week of the calendar page: days from Monday, each with the tasks due on it, and what moving a task to
 * another day changes. Pure. A day outside the years a file can hold is {date: null}.
 */
// @relation(CAL-0001, scope=file)
// @relation(CAL-0002, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../../util.js') : root.TABS.util, node ? require('../days.js') : root.TABS.days,
    node ? require('../../toml-io.js') : root.TABS.tomlIo, node ? require('./status.js') : root.TABS.taskStatus);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).taskCalendar = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, D, IO, S) {
  'use strict';

  var FIRST = D.number('0001-01-01'), LAST = D.number('9999-12-31');

  // By the time of the day (those without one first, as a whole day), then the more urgent, then by id.
  function inDay(a, b) {
    var x = a.due_time || '', y = b.due_time || '';
    return (x < y ? -1 : x > y ? 1 : 0) || IO.PRIORITIES.indexOf(b.priority) - IO.PRIORITIES.indexOf(a.priority) || U.compareIds(a.id, b.id);
  }

  function byDay(tasks) {
    var out = new Map();
    tasks.forEach(function (t) {
      if (!t.due || t.archived) return;
      if (!out.has(t.due)) out.set(t.due, []);
      out.get(t.due).push(t);
    });
    out.forEach(function (list) { list.sort(inDay); });
    return out;
  }

  function days(from, count, tasks, today, month) {
    var due = byDay(tasks), out = [];
    for (var n = from; n < from + count; n++) {
      var date = n < FIRST || n > LAST ? null : D.iso(n);
      out.push({ date: date, inMonth: !!date && (!month || date.slice(0, 7) === month), today: date === today,
        tasks: (date && due.get(date)) || [] });
    }
    return out;
  }

  function monday(n) { return n - (((n + 3) % 7) + 7) % 7; }

  // The number of the week that holds the day `date`, as ISO 8601 counts: weeks from Monday, and week 1 the one with
  // the first Thursday of the year (so 1 January may be in week 52 or 53 of the year before). null for what is no day.
  // @relation(CAL-0005, scope=function)
  function weekNumber(date) {
    if (!U.isDate(date)) return null;
    var thursday = monday(D.number(date)) + 3;
    return Math.floor((thursday - D.number(D.iso(thursday).slice(0, 4) + '-01-01')) / 7) + 1;
  }

  // The weeks that hold the month "YYYY-MM": [[7 days]]; null when it is not a month.
  // @relation(CAL-0001, scope=function)
  function month(m, ym, tasks, now) {
    if (!U.isDate(ym + '-01')) return null;
    var first = D.number(ym + '-01'), next = shift(ym, 1);
    var end = next === ym ? LAST + 1 : D.number(next + '-01');
    var from = monday(first), count = Math.ceil((end - from) / 7) * 7, all = days(from, count, tasks, S.today(m, now), ym), out = [];
    for (var i = 0; i < all.length; i += 7) out.push(all.slice(i, i + 7));
    return out;
  }

  // The seven days of the week of `date`, from Monday.
  // @relation(CAL-0001, scope=function)
  function week(m, date, tasks, now) {
    return U.isDate(date) ? days(monday(D.number(date)), 7, tasks, S.today(m, now)) : null;
  }

  // The month `n` months after "YYYY-MM", held to the years of the files.
  function shift(ym, n) {
    var i = Math.min(9999 * 12 + 11, Math.max(12, +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 + n));
    return D.make(Math.floor(i / 12), i % 12 + 1, 1).slice(0, 7);
  }

  // What moving a task to the day `date` changes: {due} and, when its start would be after it, {start}. null when
  // nothing does.
  // @relation(CAL-0002, scope=function)
  function moveTo(task, date) {
    if (!U.isDate(date) || task.due === date) return null;
    var out = { due: date };
    if (task.start && task.start > date) out.start = date;
    return out;
  }

  return { month: month, week: week, weekNumber: weekNumber, shift: shift, moveTo: moveTo };
});
