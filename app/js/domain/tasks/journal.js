/*
 * The journal of a task: what is noted of a change, and how a journal is put together and shown. Pure.
 *
 *   changesOf(before, after, names, who)  the lines that say what changed between two versions of a task: no action says
 *                                         what it did, so none can forget to. `names`: namesOf(m, folder);
 *                                         `who`: {at, by, by_name}, put in each line
 *   namesOf(m, folder)                    how a journal kept in `folder` calls the lists and the people of the model
 *   join(a, b)                            two journals of one task as one
 *   resumed(changes, lines)               changes with those of the lines it does not have yet: lines that were tried
 *                                         before, as a write may fail after it was done
 *   rows(journal, task)                   what a page shows, the newest first
 *
 * What a line says is written as a person reads it (the name of the list, not its id), so that it still says something
 * when the list or the person is gone. A journal is {entries, changes}, as toml-io.js reads it.
 */
// @relation(TSK-0017, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../../util.js') : root.TABS.util, node ? require('../days.js') : root.TABS.days);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).taskJournal = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, D) {
  'use strict';

  var MAX = 300, MAX_NAME = 200; // characters, as in toml-io.js
  // The fields of a task that give no line: its place on the board, and what only goes with a field that gives one
  var SILENT = ['id', 'position', 'created_at', 'created_by', 'done_at', 'done_by', 'completions'];

  function cut(text, max) {
    var chars = Array.from(U.collapse(text));
    return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('');
  }

  // A list of a restricted folder that is not the one the journal is in is not named: not everybody who reads the
  // journal can open that folder. A record that is gone is called by its id.
  function namesOf(m, folder) {
    return {
      timeZone: m.timeZone,
      list: function (id) {
        var l = m.list.get(id), of = m.folderOf.list.get(id) || '';
        return !l ? id : of && of !== (folder || '') ? '' : l.name || id;
      },
      person: function (id) { var p = m.person.get(id); return p ? p.ref || id : id; }
    };
  }

  /* ---------- the values, in words ---------- */

  function repeatText(r) {
    if (!r) return '';
    var out = 'every ' + (r.every === 1 ? r.unit.replace(/s$/, '') : r.every + ' ' + r.unit);
    if (r.weekdays && r.weekdays.length) out += ' on ' + r.weekdays.join(', ');
    if (r.day !== null && r.day !== undefined) out += ' on day ' + r.day;
    if (r.from === 'done') out += ' from the completion';
    if (r.until) out += ' until ' + r.until;
    return out;
  }
  function reminderText(x, timeZone) {
    if (x.at) { var p = D.parts(x.at, timeZone); return p.date + ' ' + p.time.slice(0, 5); }
    if (x.before === null || x.before === undefined) return '';
    var unit = x.before && x.before % 1440 === 0 ? [1440, 'day'] : x.before && x.before % 60 === 0 ? [60, 'hour'] : [1, 'minute'], n = x.before / unit[0];
    return n + ' ' + unit[1] + (n === 1 ? '' : 's') + ' before';
  }

  // What is in the list `a` and not in `b`, one for one.
  function less(a, b) {
    var left = new Map();
    b.forEach(function (x) { left.set(x, (left.get(x) || 0) + 1); });
    return a.filter(function (x) { var n = left.get(x) || 0; if (n) left.set(x, n - 1); return !n; });
  }

  /* ---------- what changed ---------- */

  // A repeating task completed goes on to its next date, and an undo brings it back: one line says so, and what moved
  // with the date gives none of its own. From the task `from`, still to complete, and `to`, as the completion left it:
  // {due: the date it was completed for, moved: by how many days its dates moved}, or null when it is not that.
  function completion(from, to, timeZone) {
    if (!to.repeat || from.status === 'done' || to.status === 'done' || to.completions.length <= from.completions.length) return null;
    var key = function (c) { return JSON.stringify([c.at, c.by || null, c.due || null]); }, had = new Set(from.completions.map(key)); // a set: a file may hold very many
    var made = to.completions.filter(function (c) { return !had.has(key(c)); }).pop() || to.completions[to.completions.length - 1];
    return { due: made.due || null, moved: to.due ? D.between(made.due || D.parts(made.at, timeZone).date, to.due) : 0 };
  }

  // @relation(TSK-0017, scope=function)
  function changesOf(before, after, names, who) {
    var out = [];
    if (!before || !after) return out; // a new task says itself when it was created and by whom
    var note = function (field, from, to) {
      out.push({ at: who.at, by: who.by || null, by_name: cut(who.by_name, MAX_NAME), field: field, from: cut(from, MAX), to: cut(to, MAX) });
    };
    var differ = function (k) { return JSON.stringify(before[k]) !== JSON.stringify(after[k]); };
    var plain = function (k, text) { if (differ(k)) note(k, before[k] === null ? '' : text ? text(before[k]) : before[k], after[k] === null ? '' : text ? text(after[k]) : after[k]); };
    var done = completion(before, after, names.timeZone), undone = done ? null : completion(after, before, names.timeZone), step = done || undone;

    plain('title');
    if (step) {
      // the due date was changed in the same save as the task was completed
      if (done && done.due !== before.due) note('due', before.due, done.due);
      note(done ? 'completed' : 'undone', done ? done.due : before.due, after.due);
    } else plain('status');
    plain('list', names.list);
    plain('assignee', names.person);
    plain('priority');
    if (!step || !(done ? shifted(before, after, step) : shifted(after, before, step))) plain('start');
    if (!step) plain('due');
    plain('due_time');
    if (!step || repeatText(dayless(before.repeat)) !== repeatText(dayless(after.repeat))) plain('repeat', repeatText);
    ['tags', 'links'].forEach(function (k) {
      var gone = less(before[k], after[k]), added = less(after[k], before[k]);
      if (gone.length || added.length) note(k, gone.join(', '), added.join(', '));
    });
    reminders(before, after, names, !!step, note);
    checklist(before.checklist, after.checklist, !!step, note);
    if (differ('notes')) note('notes', '', ''); // that they changed, and not what they said
    if (differ('archived')) note('archived', before.archived ? 'yes' : '', after.archived ? 'yes' : '');
    return out;
  }

  // Did the start only go with the due date (recurrence.js)? That of a task without a due date is its next one at the latest.
  function shifted(from, to, step) {
    if (!from.start || !to.start) return from.start === to.start;
    return to.start === D.add(from.start, step.moved) || (!step.due && to.start === to.due);
  }
  function dayless(r) { return r ? Object.assign({}, r, { day: null }) : r; } // the day a completion writes down (recurrence.js)

  function reminders(before, after, names, step, note) {
    var a = before.reminders, b = after.reminders;
    // a fixed moment that moved with the date is the same reminder
    if (step) {
      var same = function (x, list) { return !!x.at && list.some(function (y) { return y.id === x.id && !!y.at; }); };
      a = before.reminders.filter(function (x) { return !same(x, after.reminders); });
      b = after.reminders.filter(function (x) { return !same(x, before.reminders); });
    }
    var text = function (x) { return reminderText(x, names.timeZone); }, ta = a.map(text).filter(Boolean), tb = b.map(text).filter(Boolean);
    var gone = less(ta, tb), added = less(tb, ta);
    if (gone.length || added.length) note('reminders', gone.join(', '), added.join(', '));
  }

  // A line for each item; the order of a checklist is not noted.
  function checklist(a, b, step, note) {
    var was = new Map(a.map(function (x) { return [x.id, x]; })), is = new Map(b.map(function (x) { return [x.id, x]; }));
    a.forEach(function (x) { if (!is.has(x.id)) note('checklist', x.text, ''); });
    b.forEach(function (x) {
      var old = was.get(x.id);
      if (!old) note('checklist', '', x.text);
      else if (old.text !== x.text) note('checklist', old.text, x.text);
      if (x.done !== (old ? old.done : false) && !step) note(x.done ? 'ticked' : 'unticked', '', x.text);
    });
  }

  /* ---------- journals ---------- */

  function order(a, b) { return a < b ? -1 : a > b ? 1 : 0; } // of two moments
  function empty() { return { entries: [], changes: [] }; }
  function isEmpty(j) { return !j || (!j.entries.length && !j.changes.length); }

  // Two journals of one task, as a move that did not finish leaves them: an entry in both once, as it was corrected
  // last; a change in both once.
  // @relation(TSK-0016, scope=function)
  function join(a, b) {
    var byId = new Map(), last = function (e) { return e.edited_at || e.at; };
    a.entries.concat(b.entries).forEach(function (e) { var x = byId.get(e.id); if (!x || last(e) > last(x)) byId.set(e.id, e); });
    var key = function (c) { return JSON.stringify([c.at, c.by || null, c.by_name, c.field, c.from, c.to]); }, left = new Map();
    a.changes.forEach(function (c) { left.set(key(c), (left.get(key(c)) || 0) + 1); });
    var more = b.changes.filter(function (c) { var n = left.get(key(c)) || 0; if (n) left.set(key(c), n - 1); return !n; });
    return { entries: Array.from(byId.values()), changes: a.changes.concat(more) };
  }

  // @relation(TSK-0018, scope=function)
  function resumed(changes, lines) { return join({ entries: [], changes: changes }, { entries: [], changes: lines }).changes; }

  // What a page shows, the newest first: {kind: 'entry', at, by, by_name, entry}, {kind: 'changes', at, by, by_name,
  // changes} for what one person changed in one second, which is one save, and last {kind: 'created', at, by}.
  // @relation(TSK-0016, scope=function)
  function rows(journal, task) {
    var out = [], group = null;
    journal.changes.map(function (c, i) { return [c, i]; }).sort(function (x, y) { return order(x[0].at, y[0].at) || x[1] - y[1]; }).forEach(function (x) {
      var c = x[0];
      if (!group || group.at !== c.at || group.by !== c.by || group.by_name !== c.by_name) out.push(group = { kind: 'changes', at: c.at, by: c.by, by_name: c.by_name, changes: [] });
      group.changes.push(c);
    });
    journal.entries.slice().sort(function (x, y) { return order(x.at, y.at) || U.compareIds(x.id, y.id); }).forEach(function (e) {
      out.push({ kind: 'entry', at: e.at, by: e.by, by_name: e.by_name, entry: e });
    });
    out = out.map(function (r, i) { return [r, i]; }).sort(function (x, y) { return order(y[0].at, x[0].at) || y[1] - x[1]; }).map(function (x) { return x[0]; });
    if (task && task.created_at) out.push({ kind: 'created', at: task.created_at, by: task.created_by, by_name: '' });
    return out;
  }

  return { changesOf: changesOf, namesOf: namesOf, join: join, resumed: resumed, rows: rows, empty: empty, isEmpty: isEmpty, repeatText: repeatText, reminderText: reminderText, SILENT: SILENT };
});
