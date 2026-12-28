/*
 * Which tasks a page shows and in what order: the views (today, upcoming, overdue, done, all), search, filters, sorts
 * and groups. Pure; nothing given is changed.
 */
// @relation(TSK-0007, scope=file)
// @relation(TSK-0008, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../../util.js') : root.TABS.util, node ? require('../names.js') : root.TABS.names,
    node ? require('../../toml-io.js') : root.TABS.tomlIo, node ? require('./status.js') : root.TABS.taskStatus);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).taskFilters = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, N, IO, S) {
  'use strict';

  var VIEWS = ['today', 'upcoming', 'overdue', 'done', 'all'];
  var SORTS = ['due', 'priority', 'title', 'created', 'position', 'done'];

  // A text to search in: case and accents ignored, so that "relatorio" finds "Relatório".
  function fold(s) { return N.lower(String(s || '').normalize('NFD').replace(/\p{M}+/gu, '')); }
  function wordsOf(q) { return fold(U.collapse(q)).split(' ').filter(Boolean); }

  function textOf(t) {
    return fold([t.title, t.notes, t.tags.join(' '), t.checklist.map(function (x) { return x.text; }).join(' ')].join('\n'));
  }

  // Is the task one of the view? Today holds what is overdue too: it is what there is to do now.
  // @relation(TSK-0008, scope=function)
  function inView(m, t, view, now) {
    if (view === 'done') return t.status === 'done' && !t.archived;
    if (view === 'all' || !view) return true;
    var s = S.dueState(m, t, now);
    return view === 'today' ? s === 'today' || s === 'overdue' : s === view;
  }

  // opts: {view, now, q, folder, list, tag, assignee, priority, status, link, archived}. `folder` is the key of a
  // restricted folder or '-' for the data folder; one that is not attached is not looked at. `list` and `assignee` take 'none' for
  // the tasks without one (unless a record has that id); archived tasks are left out unless `archived` is true.
  // @relation(TSK-0007, scope=function)
  function filter(m, opts) {
    var words = wordsOf(opts.q), tag = opts.tag ? N.name_key(opts.tag) : '';
    var folder = opts.folder === '-' ? '' : opts.folder && m.labels && m.labels.has(opts.folder) ? opts.folder : null;
    return m.tasks.filter(function (t) {
      if (t.archived && !opts.archived) return false;
      if (folder !== null && ((m.folderOf && m.folderOf.task.get(t.id)) || '') !== folder) return false;
      if (!inView(m, t, opts.view, opts.now)) return false;
      if (opts.list && (opts.list === 'none' && !m.list.has('none') ? m.list.has(t.list) : t.list !== opts.list)) return false;
      if (opts.assignee && (opts.assignee === 'none' && !m.person.has('none') ? m.person.has(t.assignee) : t.assignee !== opts.assignee)) return false;
      if (tag && !t.tags.some(function (x) { return N.name_key(x) === tag; })) return false;
      if (opts.priority && t.priority !== opts.priority) return false;
      if (opts.status && t.status !== opts.status) return false;
      if (opts.link && t.links.indexOf(opts.link) < 0) return false;
      if (!words.length) return true;
      var text = textOf(t);
      return words.every(function (w) { return text.indexOf(w) >= 0; });
    });
  }

  function byText(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  // Comparisons of the value of a sort: null for a task that has none, which goes last in either direction.
  var KEYS = {
    due: { of: function (t) { return t.due ? t.due + (t.due_time || '24:00') : null; }, by: byText },
    priority: { of: function (t) { return IO.PRIORITIES.indexOf(t.priority) || null; }, by: function (a, b) { return a - b; } },
    title: { of: function (t) { return U.collapse(t.title) || null; }, by: N.compare_lower_icu },
    created: { of: function (t) { return t.created_at || null; }, by: byText },
    position: { of: function (t) { return t.position === null ? null : t.position; }, by: function (a, b) { return a - b; } },
    done: { of: function (t) { return t.done_at || null; }, by: byText }
  };
  // Most urgent, newest done first; the rest from the start.
  var DOWN = { priority: true, done: true };

  // A sorted copy. `key` one of SORTS; `down` reverses the natural direction of the key. Ties: by due, then by
  // priority, then by id.
  // @relation(TSK-0007, scope=function)
  function sort(tasks, key, down) {
    var one = function (name, reverse) {
      var k = KEYS[name];
      return function (a, b) {
        var x = k.of(a), y = k.of(b);
        if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0);
        var n = k.by(x, y);
        return (DOWN[name] ? !reverse : reverse) ? -n : n;
      };
    };
    var name = KEYS[key] ? key : 'due', first = one(name, down), then = one('due'), last = one('priority');
    return tasks.slice().sort(function (a, b) { return first(a, b) || then(a, b) || last(a, b) || U.compareIds(a.id, b.id); });
  }

  // Sorted tasks in groups, keeping their order inside each: [{key, name, tasks}]; a task without the thing grouped by
  // is in the group of key '', which comes last. by: 'due' (key overdue, or the day), 'list', 'assignee', 'priority'
  // (highest first), 'status'.
  // @relation(TSK-0007, scope=function)
  function group(m, tasks, by, now) {
    var groups = new Map();
    tasks.forEach(function (t) {
      var key = '', name = '', order = '';
      if (by === 'list' && m.list.has(t.list)) {
        var l = m.list.get(t.list);
        key = l.id; name = l.name;
        order = [l.position === null ? 1 : 0, l.position || 0, l.name];
      } else if (by === 'assignee' && m.person.has(t.assignee)) {
        var p = m.person.get(t.assignee);
        key = p.id; name = p.name ? p.ref + ' - ' + p.name : p.ref;
        order = [0, 0, name];
      } else if (by === 'priority' && t.priority !== 'none') {
        key = name = t.priority;
        order = [0, -IO.PRIORITIES.indexOf(t.priority), ''];
      } else if (by === 'status') {
        key = name = t.status;
        order = [0, IO.STATUSES.indexOf(t.status), ''];
      } else if (by === 'due' && t.due) {
        key = name = S.dueState(m, t, now) === 'overdue' ? 'overdue' : t.due;
        order = key === 'overdue' ? [0, 0, ''] : [0, 1, key];
      }
      if (!groups.has(key)) groups.set(key, { key: key, name: name, tasks: [], order: key === '' ? [2, 0, ''] : order });
      groups.get(key).tasks.push(t);
    });
    return Array.from(groups.values()).sort(function (a, b) {
      var x = a.order, y = b.order;
      return x[0] - y[0] || x[1] - y[1] || N.compare_lower_icu(x[2], y[2]) || U.compareIds(a.key || '0', b.key || '0');
    }).map(function (g) { return { key: g.key, name: g.name, tasks: g.tasks }; });
  }

  return { VIEWS: VIEWS, SORTS: SORTS, fold: fold, inView: inView, filter: filter, sort: sort, group: group };
});
