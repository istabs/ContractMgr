/*
 * What the task pages share: how a task, its dates and its repetition are written, a row of a list, the box of quick
 * add, the filters, and the action that completes or reopens a task, with Undo. Every value of the folder goes through html`` (escaped).
 */
// @relation(TSK-0006, scope=file)
// @relation(TSK-0011, scope=file)
// @relation(SEC-0004, scope=file)
// @relation(UI-0036, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../html.js') : root.TABS.html, node ? require('../../domain/days.js') : root.TABS.days,
    node ? require('../../domain/tasks/status.js') : root.TABS.taskStatus, node ? require('../../services/tasks.js') : root.TABS.services.tasks,
    node ? require('../router.js') : root.TABS.router, node ? require('../../domain/tasks/filters.js') : root.TABS.taskFilters,
    node ? require('../../domain/tasks/board.js') : root.TABS.taskBoard, node ? require('../../toml-io.js') : root.TABS.tomlIo,
    node ? require('../../domain/names.js') : root.TABS.names);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).taskViews = api;
})(typeof self !== 'undefined' ? self : globalThis, function (H, D, S, V, R, F, B, IO, N) {
  'use strict';

  var html = H.html, attr = H.attr;

  var STATUS = { todo: 'To do', doing: 'Doing', waiting: 'Waiting', done: 'Done' };
  var PRIORITY = { none: 'No priority', low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };
  var WEEKDAY = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
  var UNIT = { days: 'day', weeks: 'week', months: 'month', years: 'year' };
  var SORTS = [['due', 'Due date'], ['priority', 'Priority'], ['title', 'Title'], ['created', 'Created'], ['position', 'Board order'], ['done', 'Completed']];
  var GROUPS = [['', 'No groups'], ['due', 'Due date'], ['list', 'List'], ['assignee', 'Assignee'], ['priority', 'Priority'], ['status', 'Status']];

  // "Today", "Tomorrow", "Yesterday", else "Fri 8 Jan 2027".
  // @relation(TSK-0006, scope=function)
  function dayText(day, today) {
    if (!day) return '';
    var n = D.between(today, day);
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n === -1) return 'Yesterday';
    return D.plain(day);
  }

  // A moment of the folder's time zone: "Fri 8 Jan 2027, 14:30".
  function momentText(m, at, now) {
    if (!at) return '';
    var p = D.parts(at, m.timeZone);
    return dayText(p.date, S.today(m, now)) + ', ' + p.time.slice(0, 5);
  }

  function repeatText(r, today) {
    if (!r) return '';
    var t = r.every === 1 ? 'Every ' + UNIT[r.unit] : 'Every ' + r.every + ' ' + UNIT[r.unit] + 's';
    if (r.weekdays.length) t += ' on ' + r.weekdays.map(function (d) { return WEEKDAY[d]; }).join(', ');
    if (r.day !== null) t += ' on day ' + r.day;
    if (r.from === 'done') t += ', counted from the day it is completed';
    if (r.until) t += ', until ' + dayText(r.until, today);
    return t;
  }

  // The name of a person as the lists show it; '' for none, "<id> (not found)" for one that does not exist.
  function personName(m, id) {
    if (!id) return '';
    var p = m.person.get(id);
    return p ? (p.name ? p.ref + ' - ' + p.name : p.ref) : id + ' (not found)';
  }
  function listName(m, id) { var l = id ? m.list.get(id) : null; return l ? l.name : id ? id + ' (not found)' : ''; }

  // The key of the restricted folder of a task or a list; '' for the data folder.
  function folderKey(m, kind, id) { return (id && m.folderOf && m.folderOf[kind].get(id)) || ''; }
  // What follows the name of something kept in a restricted folder, so that two of one name are told apart.
  function folderBadge(m, kind, id) {
    var key = folderKey(m, kind, id);
    return key ? html` <span class="badge folder"><span class="sr">in the restricted folder </span>${m.labels.get(key)}</span>` : '';
  }
  // The name of a list in a choice, which holds no markup.
  function listLabel(m, l) { var key = folderKey(m, 'list', l.id); return key ? l.name + ' (' + m.labels.get(key) + ')' : l.name; }
  function folderWords(m, key) { return key ? 'the restricted folder “' + m.labels.get(key) + '”' : 'the data folder'; }

  function dot(m, id) { var l = id ? m.list.get(id) : null; return l ? html`<span class="dot colour-${l.colour}" aria-hidden="true"></span>` : ''; }

  // The tick of a task: completes or reopens it. `prefix` keeps the ids of a list and its side panel apart, so that
  // the focus stays on the one pressed when the view is drawn again (UI-0026).
  function tick(ctx, t, prefix) {
    return html`<input type="checkbox" class="tick" id="${prefix + t.id}" data-action="toggle" data-id="${t.id}"${attr('checked', t.status === 'done')}${attr('disabled', !ctx.canEdit(t))} aria-label="${(t.status === 'done' ? 'Reopen ' : 'Complete ') + t.title}">`;
  }

  function dueCell(ctx, t) {
    var m = ctx.model, today = S.today(m, ctx.now);
    if (!t.due) return '';
    var state = S.dueState(m, t, ctx.now);
    return html`<span class="${state === 'overdue' ? 'late' : ''}">${dayText(t.due, today)}${t.due_time ? ' ' + t.due_time : ''}${t.repeat ? html` <span class="muted" title="${repeatText(t.repeat, today)}">↻</span>` : ''}</span>`;
  }

  function row(ctx, t) {
    var m = ctx.model, done = t.checklist.filter(function (x) { return x.done; }).length;
    return html`<tr${attr('class', t.status === 'done' ? 'is-done' : '')}>
  <td class="tick-cell">${tick(ctx, t, 'done-')}</td>
  <td class="row-link"><a data-detail href="${ctx.href('tasks:detail', { id: t.id })}">${t.title || '(no title)'}</a>${folderBadge(m, 'task', t.id)}
    ${t.priority !== 'none' ? html` <span class="badge priority-${t.priority}">${PRIORITY[t.priority]}</span>` : ''}${t.status === 'doing' || t.status === 'waiting' ? html` <span class="badge">${STATUS[t.status]}</span>` : ''}${t.archived ? html` <span class="badge archived">Archived</span>` : ''}
    ${t.checklist.length ? html` <span class="muted">${done}/${t.checklist.length}</span>` : ''}${t.tags.map(function (tag) { return html` <a class="tag" href="${ctx.href('tasks:list', {}, { tag: tag })}">#${tag}</a>`; })}</td>
  <td class="nowrap">${dot(m, t.list)}${listName(m, t.list)}</td>
  <td>${personName(m, t.assignee)}</td>
  <td class="nowrap">${dueCell(ctx, t)}</td>
</tr>`;
  }

  // A table of tasks, or `empty`.
  function table(ctx, tasks, empty) {
    if (!tasks.length) return html`<p class="muted">${empty}</p>`;
    return html`<table class="data tasks">
<thead><tr><th scope="col"><span class="sr">Done</span></th><th scope="col">Task</th><th scope="col">List</th><th scope="col">Assignee</th><th scope="col">Due</th></tr></thead>
<tbody>${tasks.map(function (t) { return row(ctx, t); })}</tbody>
</table>`;
  }

  // The confirmation of a completion: what comes next, and Undo.
  // @relation(UI-0033, scope=function)
  // @relation(REC-0003, scope=function)
  function completed(ctx, r) {
    var text = "Completed '" + r.task.title + "'.";
    if (r.next) {
      text += ' Next: ' + dayText(r.next.due, ctx.today()) + '.';
      if (r.next.skipped) text += ' ' + r.next.skipped + (r.next.skipped === 1 ? ' date was passed over.' : ' dates were passed over.');
    }
    ctx.done(text, null, 'success', r.undo ? { label: 'Undo', run: async function (c) {
      if (await c.run(function (repo) { return V.undo_complete(repo, c.actor, r.undo); })) c.done('Undone.');
    } } : undefined);
  }

  // Action "toggle": the tick of a task.
  async function toggle(ctx, el) {
    var id = el.getAttribute('data-id');
    if (el.checked) {
      var r = await ctx.run(function (repo) { return V.complete_task(repo, ctx.actor, id, ctx.shown('task', id)); });
      if (r) completed(ctx, r);
    } else {
      var t = await ctx.run(function (repo) { return V.reopen_task(repo, ctx.actor, id, ctx.shown('task', id)); });
      if (t) ctx.done("Reopened '" + t.title + "'.");
    }
  }

  // @relation(TSK-0009, scope=function)
  function quickAdd(ctx) {
    if (!ctx.can.edit) return '';
    return html`<form class="filters" data-form="quick" data-keep>
  <input type="text" name="line" id="quick" maxlength="600" placeholder="Add a task: Call the supplier !high #legal ^work due:tomorrow 14:00" aria-label="Add a task in one line">
  <button type="submit">Add</button>
  <a href="${ctx.href('tasks:create')}">New task…</a>
</form>`;
  }

  async function addQuick(ctx, values, form) {
    if (!String(values.line || '').trim()) return;
    var r = await ctx.run(function (repo) { return V.quick_add(repo, ctx.actor, values.line); });
    if (!r) return; // the line stays in the box
    form.reset();
    var unknown = r.unknown.map(function (u) { return "'" + u.text + "' " + u.why; });
    // with restricted folders attached, who can read it is said (TSK-0014)
    var where = ctx.folders && ctx.folders.length ? ' Kept in ' + folderWords(ctx.repo.model, r.folder) + '.' : '';
    ctx.done("Added '" + r.task.title + "'." + where + (unknown.length ? ' Kept in the title: ' + unknown.join('; ') + '.' : ''), null, unknown.length ? 'warning' : 'success');
  }

  function queryOf(route) {
    var g = function (k) { return R.get(route.query, k); };
    return { folder: g('folder'), q: g('q'), list: g('list'), assignee: g('assignee'), tag: g('tag'), priority: g('priority'), status: g('status'), link: g('link'),
      sort: F.SORTS.indexOf(g('sort')) >= 0 ? g('sort') : '', down: !!g('down'), group: GROUPS.some(function (x) { return x[0] && x[0] === g('group'); }) ? g('group') : '',
      archived: !!g('archived'), page: g('page') };
  }

  function option(value, label, chosen) { return html`<option value="${value}"${attr('selected', value === chosen)}>${label}</option>`; }
  function select(name, label, chosen, options) {
    return html`<select name="${name}" aria-label="${label}">${options.map(function (o) { return option(o[0], o[1], chosen); })}</select>`;
  }

  // The filters every view of tasks has: words, list, assignee, tag, priority.
  // @relation(TSK-0007, scope=function)
  function picks(ctx, q) {
    var m = ctx.model;
    var lists = m.lists.slice().sort(B.compare).map(function (l) { return [l.id, listLabel(m, l)]; });
    var people = m.people.slice().sort(function (a, b) { return N.compare_lower_icu(a.ref, b.ref); }).map(function (p) { return [p.id, personName(m, p.id)]; });
    var tags = Array.from(m.tags.values()).map(function (x) { return x.name; }).sort(N.compare_lower_icu).map(function (t) { return [t, '#' + t]; });
    return html`<input type="search" name="q" value="${q.q}" placeholder="Search" aria-label="Search">
  ${m.folders.length || q.folder ? select('folder', 'Folder', q.folder, [['', 'Every folder'], ['-', 'Data folder']].concat(m.folders.map(function (f) { return [f.key, f.label]; }))) : ''}
  ${select('list', 'List', q.list, [['', 'Every list'], ['none', 'No list']].concat(lists))}
  ${select('assignee', 'Assignee', q.assignee, [['', 'Anyone'], ['none', 'Nobody']].concat(people))}
  ${tags.length || q.tag ? select('tag', 'Tag', q.tag, [['', 'Any tag']].concat(tags)) : ''}
  ${select('priority', 'Priority', q.priority, [['', 'Any priority']].concat(IO.PRIORITIES.map(function (p) { return [p, PRIORITY[p]]; })))}`;
  }

  // The tasks the filters of the board and of the calendar leave.
  function picked(ctx, q) {
    return F.filter(ctx.model, { now: ctx.now, folder: q.folder, q: q.q, list: q.list, assignee: q.assignee, tag: q.tag, priority: q.priority });
  }

  // A view drawn again puts the focus back on the button pressed (UI-0026), unless that one is now disabled or gone:
  // then it goes to the task itself, or to `other` when the task is no longer shown, so that the keyboard does not start
  // again from the top of the page.
  // @relation(UI-0026, scope=function)
  function keepFocus(el, id, other) {
    var doc = el.ownerDocument, at = doc && doc.activeElement;
    if (!doc || (at && at !== doc.body && at.isConnected)) return;
    var task = doc.getElementById(id) || (other && doc.getElementById(other));
    if (task) task.focus();
  }

  return { SORTS: SORTS, GROUPS: GROUPS, quickAdd: quickAdd, addQuick: addQuick, queryOf: queryOf, select: select, picks: picks, picked: picked,
    keepFocus: keepFocus, plainDay: D.plain, MONTHS: D.MONTHS, DAYS: D.DAYS, STATUS: STATUS, PRIORITY: PRIORITY, WEEKDAY: WEEKDAY, dayText: dayText, momentText: momentText, repeatText: repeatText,
    personName: personName, listName: listName, listLabel: listLabel, folderKey: folderKey, folderBadge: folderBadge, folderWords: folderWords, dot: dot, tick: tick, dueCell: dueCell, table: table, completed: completed, toggle: toggle };
});
