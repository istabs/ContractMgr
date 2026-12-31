/*
 * The one place that decides which alerts exist and which are shown now. Pure: it shows nothing and keeps nothing.
 *
 *   plan(m, opts)              every alert of the folder for this person and device, in order: [{key, task, title, at,
 *                              due, due_time, due_at}], plain data that the page can hand to its worker; that of a task
 *                              of a restricted folder also has `folder`, its key
 *   ofPerson(m, alerts, person, whose)  those of a plan of everybody's that are the person's
 *   check(alerts, state, now)  {show, passed, next}: what to show now, what to count as shown without showing it, and
 *                              the moment of the next one (null when there is none)
 *   waiting(alerts, state, now)  the alerts that came due and nobody has dealt with, one of each task: [{alert, at}]
 *   coming(alerts, state, now)   those still to come, at the moment each will be shown: [{alert, at}]
 *   shown, snooze, dismiss, prune  the state after an alert is shown, put off, dealt with, or no longer needed
 *   counts(m, opts)            {overdue, today}, for the badge
 *   dueText(alert)             "Due Fri 8 Jan 2027, 14:30": what a notification says under the title
 *
 * opts: {now, person, whose, before}. `person` is the one of "Who am I?" or null; `whose` as status.concerns; `before`
 * replaces the folder's remind_before on this device (null: none; absent: the folder's).
 * state: {since, shown: {key: moment}, snoozed: {key: moment}, dismissed: {task: moment}, missing: {key or task:
 * moment}, folders: {folder: moment}}, kept by the device, never in the folder. `since` is when this device began to alert: what came before is not
 * shown, or a first visit would show years of reminders; `folders` says the same of each restricted folder, attached
 * later (ALR-0015). `dismissed`: when the person last dealt with a reminder of the
 * task, which covers all that came until then. `missing`: since when what the state remembers is of no alert.
 * Moments are texts in UTC to the second, so they compare as texts.
 */
// @relation(ALR-0003, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../../util.js') : root.TABS.util, node ? require('../days.js') : root.TABS.days, node ? require('./status.js') : root.TABS.taskStatus);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).alertsPlan = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, D, S) {
  'use strict';

  var KEEP_DAYS = 30; // how long the device remembers an alert once it no longer exists

  // The reminders that apply to a task: [{before} or {at}]. Its own that mean something (one with both is a moment,
  // one with neither nothing, minutes before a due date there is not nothing); when it has none, the default.
  // @relation(ALR-0001, scope=function)
  // @relation(ALR-0002, scope=function)
  function remindersOf(m, t, before) {
    var own = t.reminders.filter(function (x) { return x.at || (x.before !== null && t.due); })
      .map(function (x) { return x.at ? { at: x.at } : { before: x.before }; });
    if (own.length || !t.due) return own;
    if (before === undefined) before = m.defaults.remind_before;
    return before === null ? [] : [{ before: before }];
  }

  // Those of `alerts` (a plan of everybody's) that concern the person.
  // @relation(ALR-0003, scope=function)
  function ofPerson(m, alerts, person, whose) { return alerts.filter(function (a) { return S.concerns(m, m.task.get(a.task), person, whose); }); }

  // An alert is known by its task and its moment: two reminders of a task at the same moment are one, and a task whose
  // date changes has new ones, shown again. A moment before the task was created would remind of nothing new; a task that
  // has only such ones reminds at its due moment, or one added a day ahead with "1 day before" would never remind.
  // @relation(ALR-0003, scope=function)
  function plan(m, opts) {
    var out = new Map(), known = new Map();
    // working out a moment in a time zone is slow, and many tasks share a day and time
    var moment = function (day, time, before) {
      var k = day + ' ' + time + ' ' + before;
      if (!known.has(k)) known.set(k, S.momentBefore(m, day, time, before));
      return known.get(k);
    };
    m.tasks.forEach(function (t) {
      if (!S.isOpen(t) || !S.concerns(m, t, opts.person, opts.whose)) return;
      var clock = t.due_time || m.defaults.remind_at, due = t.due ? moment(t.due, clock, 0) : null, early = false;
      var isNew = function (at) { return !t.created_at || at >= t.created_at; };
      var ats = remindersOf(m, t, opts.before).map(function (x) { return x.at || moment(t.due, clock, x.before); }).filter(function (at) {
        if (at && !isNew(at)) early = true;
        return at && isNew(at);
      });
      if (!ats.length && early && due && isNew(due)) ats.push(due);
      ats.forEach(function (at) {
        var key = t.id + '@' + at;
        var a = { key: key, task: t.id, title: t.title, at: at, due: t.due, due_time: t.due_time, due_at: due };
        var folder = m.folderOf && m.folderOf.task.get(t.id);
        if (folder) a.folder = folder;
        out.set(key, a);
      });
    });
    return Array.from(out.values()).sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : U.compareIds(a.task, b.task); });
  }

  // The moment an alert is for on this device: its own, or the one it was put off to; null for one from before this
  // device began to alert, or its restricted folder was attached. One already shown stays: its task was moved there.
  function momentOf(a, state) {
    if (state.snoozed[a.key]) return state.snoozed[a.key];
    if (state.since && a.at < state.since) return null;
    var attached = a.folder && state.folders ? state.folders[a.folder] : null;
    return attached && a.at < attached && !state.shown[a.key] ? null : a.at;
  }

  // When the person last dealt with the task, '' for never. The state is a plain object, as IndexedDB gives it back, and a
  // task may be called `constructor`.
  function dismissedAt(state, task) { return Object.prototype.hasOwnProperty.call(state.dismissed, task) ? state.dismissed[task] : ''; }

  // An alert is shown once, when its moment comes or as soon after it as the application runs; put off, once more at the
  // moment it was put off to. Of several of one task that passed meanwhile only the last is shown.
  // @relation(ALR-0004, scope=function)
  function check(alerts, state, now) {
    now = U.instantOf(new Date(now));
    var waiting = new Map(), last = new Map(), out = { show: [], passed: [], next: null };
    alerts.forEach(function (a) {
      var at = momentOf(a, state), shown = state.shown[a.key];
      if (!at) return;
      if (at > now) {
        if (!out.next || at < out.next) out.next = at;
        return;
      }
      if ((shown && shown >= at) || dismissedAt(state, a.task) >= at) {
        if (!(last.get(a.task) >= at)) last.set(a.task, at);
        return;
      }
      if (!waiting.has(a.task)) waiting.set(a.task, []);
      waiting.get(a.task).push({ at: at, alert: a });
    });
    var show = [];
    waiting.forEach(function (list, task) {
      list.sort(function (x, y) { return x.at < y.at ? -1 : x.at > y.at ? 1 : 0; });
      var latest = list[list.length - 1];
      list.forEach(function (x) {
        if (x === latest && !(last.get(task) >= x.at)) show.push(x);
        else out.passed.push(x.alert.key);
      });
    });
    out.show = show.sort(function (x, y) { return x.at < y.at ? -1 : x.at > y.at ? 1 : U.compareIds(x.alert.task, y.alert.task); }).map(function (x) { return x.alert; });
    return out;
  }

  // The last alert that came due of each task, unless the person dealt with it: dismissed it or put it off (opening
  // the task from it does not). Shown or not: a notification that nobody saw still waits here.
  // @relation(ALR-0007, scope=function)
  function waiting(alerts, state, now) {
    now = U.instantOf(new Date(now));
    var last = new Map();
    alerts.forEach(function (a) {
      var at = momentOf(a, state), known = last.get(a.task);
      if (at && at <= now && !(known && known.at > at)) last.set(a.task, { alert: a, at: at });
    });
    return inOrder(Array.from(last.values()).filter(function (x) { return !(dismissedAt(state, x.alert.task) >= x.at); }));
  }
  // @relation(ALR-0007, scope=function)
  function coming(alerts, state, now) {
    now = U.instantOf(new Date(now));
    return inOrder(alerts.map(function (a) { return { alert: a, at: momentOf(a, state) }; }).filter(function (x) { return x.at > now; }));
  }
  function inOrder(list) {
    return list.sort(function (x, y) { return x.at < y.at ? -1 : x.at > y.at ? 1 : U.compareIds(x.alert.task, y.alert.task); });
  }

  function newState(now) { return { since: U.instantOf(new Date(now)), shown: {}, snoozed: {}, dismissed: {}, missing: {}, folders: {} }; }
  function copy(state) {
    var out = { since: state.since };
    ['shown', 'snoozed', 'dismissed', 'missing', 'folders'].forEach(function (k) { out[k] = Object.assign({}, state[k]); });
    return out;
  }

  // The state once the alerts `keys` are shown (or passed over) at the moment `now`.
  // @relation(ALR-0004, scope=function)
  function shown(state, keys, now) {
    var out = copy(state);
    keys.forEach(function (k) { out.shown[k] = U.instantOf(new Date(now)); });
    return out;
  }
  // The state once the alert `key` is put off to the moment `until`.
  // @relation(ALR-0004, scope=function)
  function snooze(state, key, until) {
    var at = U.instantOf(until);
    if (!at) throw new Error('Not a moment: ' + until);
    var out = copy(state);
    out.snoozed[key] = at;
    return out;
  }
  // The state once the person has dealt with what the task reminded of until `now`.
  // @relation(ALR-0007, scope=function)
  function dismiss(state, task, now) {
    var out = copy(state);
    out.dismissed[task] = U.instantOf(new Date(now));
    return out;
  }
  // The state without what is no longer needed. An alert can be missing for a while (a file being synchronised, another
  // person chosen), so it is forgotten only once it has been missing for 30 days, however long ago it was shown:
  // forgotten too soon, it would be shown again. `alerts`: every alert of the folder, not only this person's; `folders`:
  // the keys of the restricted folders attached (another page may have one that this one has not).
  // @relation(ALR-0004, scope=function)
  function prune(state, alerts, now, folders) {
    var there = new Set(), out = copy(state), at = U.instantOf(new Date(now));
    var limit = U.instantOf(new Date(new Date(now).getTime() - KEEP_DAYS * 86400000));
    alerts.forEach(function (a) { there.add(a.key); there.add(a.task); });
    (folders || []).forEach(function (k) { there.add(k); });
    out.missing = {};
    ['shown', 'snoozed', 'dismissed', 'folders'].forEach(function (map) {
      Object.keys(out[map]).forEach(function (k) {
        if (there.has(k)) return;
        var since = Object.prototype.hasOwnProperty.call(state.missing, k) ? state.missing[k] : at; // a task may be called `constructor`
        if (since < limit) delete out[map][k]; else out.missing[k] = since;
      });
    });
    return out;
  }

  // The state while a restricted folder is away: what is missing may be of it, so nothing is known to be missing, and the
  // 30 days begin again once every folder is back. A mark left from before would by then be 30 days old for a task that
  // was here all along.
  // @relation(ALR-0004, scope=function)
  function unsure(state) {
    if (!Object.keys(state.missing).length) return state;
    var out = copy(state);
    out.missing = {};
    return out;
  }

  // The state once the restricted folders `keys` are attached: from `now` on, for one not attached before.
  function attached(state, keys, now) {
    var fresh = keys.filter(function (k) { return !Object.prototype.hasOwnProperty.call(state.folders, k); });
    if (!fresh.length) return state;
    var out = copy(state);
    fresh.forEach(function (k) { out.folders[k] = U.instantOf(new Date(now)); });
    return out;
  }

  // @relation(ALR-0003, scope=function)
  function counts(m, opts) {
    var out = { overdue: 0, today: 0 };
    m.tasks.forEach(function (t) {
      var s = S.concerns(m, t, opts.person, opts.whose) ? S.dueState(m, t, opts.now) : null;
      if (s === 'overdue' || s === 'today') out[s]++;
    });
    return out;
  }

  // The day in full, not "today": a notification is read later than it is written.
  // @relation(ALR-0008, scope=function)
  function dueText(a) { return a.due ? 'Due ' + D.plain(a.due) + (a.due_time ? ', ' + a.due_time : '') : 'Reminder'; }

  return { plan: plan, ofPerson: ofPerson, check: check, waiting: waiting, coming: coming, dismissedAt: dismissedAt, dismiss: dismiss, dueText: dueText, momentOf: momentOf, newState: newState, shown: shown, snooze: snooze, attached: attached, prune: prune, unsure: unsure, counts: counts, remindersOf: remindersOf };
});
