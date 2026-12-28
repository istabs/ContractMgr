/*
 * Where a task stands at a moment: open, due, overdue, whose it is. Pure; `m` is the model (model.js), whose time zone
 * decides which day is today and when a due time is, whatever the zone of the computer (STO-0016).
 */
// @relation(TSK-0006, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../../util.js') : root.TABS.util, node ? require('../days.js') : root.TABS.days);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).taskStatus = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, D) {
  'use strict';

  function today(m, now) { return D.parts(now, m.timeZone).date; }
  function isOpen(t) { return t.status !== 'done' && !t.archived; }

  // The moment `before` minutes before the clock time `time` of a day, or null when no file can hold it. Whole days are
  // days of the calendar: "a day before" is the same clock time the day before, also when the clock changes in between.
  function momentBefore(m, day, time, before) {
    var minutes = before % 1440;
    var ms = Date.parse(D.instant(D.iso(D.number(day) - (before - minutes) / 1440), time + ':00', m.timeZone));
    return U.instantOf(new Date(ms - minutes * 60000)) || null;
  }

  // The moment a task is due: its due time or, without one, the hour of the folder (ALR-0002); null without a due date.
  // @relation(ALR-0002, scope=function)
  function dueMoment(m, t) { return t.due ? momentBefore(m, t.due, t.due_time || m.defaults.remind_at, 0) : null; }

  // 'overdue', 'today', 'upcoming', or null for a task that is not open or has no due date. A task with no due time is
  // overdue from the next day on; one with a due time, once that time has passed.
  function dueState(m, t, now) {
    if (!isOpen(t) || !t.due) return null;
    var day = today(m, now);
    if (t.due !== day) return t.due < day ? 'overdue' : 'upcoming';
    var at = t.due_time ? dueMoment(m, t) : null;
    return at && at < U.instantOf(new Date(now)) ? 'overdue' : 'today';
  }

  // Is the task one of those `whose` asks for? 'mine' (the default): of `person` or of nobody; 'assigned': of `person`
  // only; 'all'. While nobody is chosen in "Who am I?" every task is, and a task of a person who does not exist is
  // nobody's: an alert too many is seen, a missing one is not.
  // @relation(ALR-0003, scope=function)
  function concerns(m, t, person, whose) {
    if (whose === 'all' || !person) return true;
    if (t.assignee === person) return true;
    return whose !== 'assigned' && (!t.assignee || !m.person.has(t.assignee));
  }

  // How many open tasks of `person` (or of nobody: 'mine' above) there are to do now: {overdue, today}. What the menubar
  // shows beside Today, and what that page must list (UI-0031).
  // @relation(UI-0031, scope=function)
  function counts(m, person, now) {
    var n = { overdue: 0, today: 0 };
    m.tasks.forEach(function (t) {
      var s = dueState(m, t, now);
      if ((s === 'overdue' || s === 'today') && concerns(m, t, person, 'mine')) n[s]++;
    });
    return n;
  }

  return { counts: counts, today: today, isOpen: isOpen, momentBefore: momentBefore, dueMoment: dueMoment, dueState: dueState, concerns: concerns };
});
