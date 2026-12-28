/*
 * How a task repeats: the next date of a repetition, and what completing a task makes of it. Pure: days are texts
 * YYYY-MM-DD, the moment of completion and the time zone of the organisation are given.
 *
 * A repetition counted from the due date is a pattern of dates that starts at the due date:
 *   days          the due date plus every, 2 x every... days
 *   weeks         the weekdays asked for (the due date's own when none is), in the week of the due date and in each
 *                 every-th week after it; weeks start on Monday
 *   months, years the day asked for (the due date's own when none is), in the month of the due date and in each every-th
 *                 month or year after it; a shorter month uses its last day
 * One counted from the completion has a single next date: the day it was completed plus the interval.
 */
// @relation(REC-0003, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../../util.js') : root.TABS.util, node ? require('../../toml-io.js') : root.TABS.tomlIo,
    node ? require('../days.js') : root.TABS.days);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).recurrence = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, IO, D) {
  'use strict';

  var LAST = D.number('9999-12-31'); // the last day a file can hold
  var MOST_SKIPPED = 999; // more dates than this are not counted one by one

  function monthLength(y, m) { return [31, 30, 29].filter(function (d) { return U.isDate(D.make(y, m, d)); })[0] || 28; }
  function monthIndex(day) { return D.year(day) * 12 + D.month(day) - 1; }
  // The number of the day `day` of a month counted as monthIndex does, or of its last day when it is shorter.
  function inMonth(index, day) {
    var y = Math.floor(index / 12), m = index % 12 + 1;
    return y > 9999 ? Infinity : D.number(D.make(y, m, Math.min(day, monthLength(y, m))));
  }
  function dayOfMonth(day) { return +day.slice(8, 10); }
  function monday(n) { return n - D.weekday(D.iso(n)); }

  // The number of the first date of the pattern that starts at `base` and is after the day numbered `after`, which is
  // not before `base`. It goes straight to the period of `after`: a task left for years takes no longer.
  function following(r, base, after) {
    var start = D.number(base), k, n;
    if (r.unit === 'days') return start + (Math.floor((after - start) / r.every) + 1) * r.every;
    if (r.unit === 'weeks') {
      var wanted = r.weekdays.length ? r.weekdays.map(function (x) { return IO.WEEKDAYS.indexOf(x); }).sort() : [D.weekday(base)];
      var first = monday(start), step = 7 * r.every;
      for (k = Math.floor((monday(after) - first) / step); ; k++) {
        for (var i = 0; i < wanted.length; i++) {
          n = first + k * step + wanted[i];
          if (n > after) return n;
        }
      }
    }
    var months = r.unit === 'years' ? 12 * r.every : r.every, from = monthIndex(base), day = r.day || dayOfMonth(base);
    for (k = Math.floor((monthIndex(D.iso(after)) - from) / months); ; k++) {
      n = inMonth(from + k * months, day);
      if (n > after) return n;
    }
  }

  // The first date after the day `after` of the pattern of `repeat` that starts at `base`, or null when there is none:
  // it would be past `until`, or past the last day a file can hold.
  // @relation(REC-0001, scope=function)
  function nextDate(repeat, base, after) {
    var n = following(repeat, base, Math.max(D.number(base), D.number(after)));
    return n > LAST || (repeat.until && n > D.number(repeat.until)) ? null : D.iso(n);
  }

  // The day a completion on the day `done` leads to: {due, skipped}, or null when the repetition ends there (or there
  // is none). Counted from the due date it is the first date of the pattern after the due date and after `done`: a task
  // completed early does not come back at once, and one completed late does not come back already late. `skipped` is how
  // many dates of the pattern were passed over (at most 999), so that the page can say so. A repetition that should
  // count from a due date and has none counts from the completion.
  // @relation(REC-0003, scope=function)
  function next(task, done) {
    var r = task.repeat;
    if (!r) return null;
    if (r.from === 'done') {
      var once = nextDate(Object.assign({}, r, { weekdays: [], day: null }), done, done);
      return once && { due: once, skipped: 0 };
    }
    var base = task.due || done, due = nextDate(r, base, done), skipped = 0;
    if (!due) return null;
    for (var d = nextDate(r, base, base); d < due && skipped < MOST_SKIPPED; d = nextDate(r, base, d)) skipped++;
    return { due: due, skipped: skipped };
  }

  // The same clock time `n` days later in the time zone.
  function moveMoment(at, n, timeZone) {
    var p = D.parts(at, timeZone);
    return U.instantOf(D.instant(D.add(p.date, n), p.time, timeZone)) || at;
  }

  // The task as it is once completed at the moment `at` by the person `by` (an id or null): {task, next}, a new object;
  // the one given is not changed. A task that does not repeat, or whose repetition ends, is done (`next` null). One that
  // repeats goes to its next date in the same file: to do again, its checklist cleared, and its start date and its
  // reminders at a fixed moment moved by as many days as the due date, or they would stay in the past and never remind
  // again. Each completion of a repeating task is kept, the last one too.
  // @relation(REC-0002, scope=function)
  // @relation(REC-0004, scope=function)
  function complete(task, at, by, timeZone) {
    var done = D.parts(at, timeZone).date, to = next(task, done), out = Object.assign({}, task), r = task.repeat;
    if (r) out.completions = task.completions.concat([{ at: at, by: by || null, due: task.due }]);
    if (!to) return { task: Object.assign(out, { status: 'done', done_at: at, done_by: by || null }), next: null };
    var moved = D.between(task.due || done, to.due);
    Object.assign(out, { status: 'todo', done_at: null, done_by: null, due: to.due });
    if (task.start) {
      out.start = D.add(task.start, moved);
      if (!task.due && out.start > out.due) out.start = out.due;
    }
    out.checklist = task.checklist.map(function (x) { return Object.assign({}, x, { done: false }); });
    out.reminders = task.reminders.map(function (x) { return x.at ? Object.assign({}, x, { at: moveMoment(x.at, moved, timeZone) }) : x; });
    // the 31st of a task that names no day would be lost at the first shorter month: it is written down
    if (r.from === 'due' && (r.unit === 'months' || r.unit === 'years') && r.day === null && task.due && dayOfMonth(to.due) !== dayOfMonth(task.due)) {
      out.repeat = Object.assign({}, r, { day: dayOfMonth(task.due) });
    }
    return { task: out, next: to };
  }

  return { nextDate: nextDate, next: next, complete: complete, monthLength: monthLength };
});
