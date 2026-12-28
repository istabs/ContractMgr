/*
 * The task itself: its page (also in the side panel), its form (new and edit) and what each sends to the services.
 *
 * The form holds flat values, one per field, so that a refused form and "Put back what I typed" keep them: a line of
 * the checklist is check_text_<key> and check_done_<key>, a reminder rem_n_<key>, rem_unit_<key> and rem_at_<key>. The
 * key is the id of the line or the reminder, or "n_<number>" for a new one (no id holds "_"). What the person did not
 * change is sent back exactly as it is stored (STO-0040); tags, links, checklist and reminders are sent as lists.
 */
// @relation(TSK-0001, scope=file)
// @relation(TSK-0003, scope=file)
// @relation(TSK-0010, scope=file)
// @relation(TSK-0012, scope=file)
// @relation(REC-0001, scope=file)
// @relation(ALR-0001, scope=file)
// @relation(ALR-0012, scope=file)
// @relation(LNK-0001, scope=file)
// @relation(LNK-0003, scope=file)
// @relation(STO-0040, scope=file)
// @relation(UI-0010, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../html.js') : root.TABS.html, node ? require('../forms.js') : root.TABS.forms,
    node ? require('../router.js') : root.TABS.router, node ? require('./task-views.js') : root.TABS.taskViews,
    node ? require('../../toml-io.js') : root.TABS.tomlIo, node ? require('../../domain/days.js') : root.TABS.days,
    node ? require('../../domain/names.js') : root.TABS.names, node ? require('../../domain/tasks/links.js') : root.TABS.taskLinks,
    node ? require('../../domain/tasks/board.js') : root.TABS.taskBoard, node ? require('../../domain/tasks/status.js') : root.TABS.taskStatus,
    node ? require('./shell-pages.js') : root.TABS.pages, node ? require('../../services/tasks.js') : root.TABS.services.tasks);
  if (node) module.exports = api;
  else {
    var pages = (root.TABS = root.TABS || {}).pages = root.TABS.pages || {};
    pages['tasks:detail'] = api.detail;
    pages['tasks:create'] = api.create;
    pages['tasks:edit'] = api.edit;
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, F, R, TV, IO, D, N, K, B, S, P, V) {
  'use strict';

  var html = H.html, attr = H.attr;
  var UNITS = [['1', 'minutes'], ['60', 'hours'], ['1440', 'days']];
  var NAMES = ['title', 'notes', 'list', 'status', 'priority', 'assignee', 'start', 'due', 'due_time', 'repeat', 'tags', 'links', 'checklist', 'reminders'];

  // With restricted folders, "No list" is one choice for each folder, since the list says where a task is kept: its
  // value is this and the key of the folder (no id holds ":").
  var NO_LIST = 'in:';

  var str = function (v) { return v === null || v === undefined ? '' : String(v); };
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  // The unit a number of minutes is written in: days, hours or minutes, the largest that fits.
  function amount(minutes) {
    if (minutes === null || minutes === undefined) return ['', '1'];
    if (minutes && minutes % 1440 === 0) return [String(minutes / 1440), '1440'];
    if (minutes && minutes % 60 === 0) return [String(minutes / 60), '60'];
    return [String(minutes), '1'];
  }
  function localOf(m, at) { if (!at) return ''; var p = D.parts(at, m.timeZone); return p.date + 'T' + p.time.slice(0, 5); }

  // The values of the form of task `t` (null: a new one, `query`: what the address asks it to start with).
  function valuesOf(m, t, query) {
    var v = { title: '', notes: '', list: '', status: 'todo', priority: 'none', assignee: '', start: '', due: '', due_time: '', tags: '', links: '',
      rep_every: '', rep_unit: 'weeks', rep_day: '', rep_from: 'due', rep_until: '' };
    if (!t) {
      // @relation(TSK-0015, scope=line)
      if (query) { v.list = R.get(query, 'list'); v.due = R.get(query, 'due'); v.assignee = R.get(query, 'assignee'); v.title = R.get(query, 'title'); v.links = R.get(query, 'link'); }
      if (!v.list && m.folders.length) v.list = NO_LIST;
      return v;
    }
    ['title', 'notes', 'status', 'priority'].forEach(function (k) { v[k] = str(t[k]); });
    ['list', 'assignee', 'start', 'due', 'due_time'].forEach(function (k) { v[k] = str(t[k]); });
    if (!v.list && m.folders.length) v.list = NO_LIST + TV.folderKey(m, 'task', t.id);
    v.tags = t.tags.join(', ');
    v.links = t.links.join(' ');
    var r = t.repeat;
    if (r) {
      v.rep_every = str(r.every); v.rep_unit = str(r.unit); v.rep_day = str(r.day); v.rep_from = str(r.from); v.rep_until = str(r.until);
      IO.WEEKDAYS.forEach(function (d) { if (r.weekdays.indexOf(d) >= 0) v['rep_wd_' + d] = 'on'; });
    }
    t.checklist.forEach(function (x) { v['check_text_' + x.id] = x.text; if (x.done) v['check_done_' + x.id] = 'on'; });
    t.reminders.forEach(function (x) {
      var a = amount(x.before);
      v['rem_n_' + x.id] = a[0]; v['rem_unit_' + x.id] = a[1]; v['rem_at_' + x.id] = localOf(m, x.at);
    });
    return v;
  }

  // The keys of the rows the form holds: those of the task, then the new ones typed; at least one empty new row.
  function keys(t, values, field, prefix) {
    var out = t ? t[field].map(function (x) { return x.id; }) : [];
    var fresh = [];
    Object.keys(values).forEach(function (k) {
      var x = new RegExp('^' + prefix + '(n_\\d+)$').exec(k);
      if (x && fresh.indexOf(x[1]) < 0) fresh.push(x[1]);
    });
    if (!fresh.length) fresh.push('n_1');
    return out.concat(fresh);
  }

  function checkRow(key, values) {
    return html`<div class="line" data-row="check">
  <input type="checkbox" name="check_done_${key}"${attr('checked', !!values['check_done_' + key])} aria-label="Done">
  <input type="text" name="check_text_${key}" maxlength="300" value="${str(values['check_text_' + key])}" aria-label="Line of the checklist">
</div>`;
  }
  function reminderRow(key, values) {
    var unit = str(values['rem_unit_' + key] || '1');
    return html`<div class="line" data-row="rem">
  <input type="number" name="rem_n_${key}" min="0" value="${str(values['rem_n_' + key])}" aria-label="Before the due moment">
  <select name="rem_unit_${key}" aria-label="Unit">${UNITS.map(function (u) { return html`<option value="${u[0]}"${attr('selected', u[0] === unit)}>${u[1]} before</option>`; })}</select>
  <span class="muted">or at</span>
  <input type="datetime-local" name="rem_at_${key}" value="${str(values['rem_at_' + key])}" aria-label="At a moment">
</div>`;
  }

  function errorsOf(errors, k) { return (errors[k] || []).map(function (e) { return html`<span class="field-error">${e}</span>`; }); }

  // The folder a choice of the list keeps the task `t` (null: a new one) in: the list it already has does not move it,
  // also when that is a list of another folder.
  function chosenFolder(m, value, t) {
    var v = str(value);
    if (v.indexOf(NO_LIST) === 0) return v.slice(NO_LIST.length);
    return t && t.list === v ? TV.folderKey(m, 'task', t.id) : TV.folderKey(m, 'list', v);
  }
  // Can a task be written in the folder `key` now?
  function writable(ctx, key) { return !key || (ctx.folders || []).some(function (f) { return f.key === key && f.state === 'open'; }); }
  // Where the task will be kept, or that it can't be saved with this choice: a form drawn again after a refusal has what
  // was typed, and the folder may be gone since. Another folder is never said, nor sent, in its place (SEC-0008).
  function keptIn(ctx, value, t) {
    var m = ctx.model, v = str(value), key = chosenFolder(m, v, t);
    if (v && v.indexOf(NO_LIST) !== 0 && !m.list.has(v) && !(t && t.list === v)) return 'That list can\'t be found now, so the task can\'t be saved in it.';
    if (key && !m.labels.has(key)) return 'The restricted folder chosen is not open now, so the task can\'t be saved in it.';
    return writable(ctx, key) ? 'Kept in ' + TV.folderWords(m, key) + '.' : 'To be kept in ' + TV.folderWords(m, key) + ', which can\'t be written now.';
  }

  // The choices of the list. With restricted folders they are under the folder they keep the task in, and only the
  // folders that can be written are offered (a task of one that can't is not edited at all). `value`: the one the form
  // shows; it is always among them, or the browser would show, and send, the first one instead.
  function listChoices(ctx, t, value) {
    var m = ctx.model, lists = m.lists.slice().sort(B.compare).filter(function (l) { return !l.archived || (t && t.list === l.id); });
    var out = [], v = str(value), mine = t ? TV.folderKey(m, 'task', t.id) : '';
    var groupOf = function (key) { return key ? 'Restricted: ' + m.labels.get(key) : 'Data folder'; };
    if (!m.folders.length) out = lists.map(function (l) { return { value: l.id, label: l.name }; });
    else [''].concat(m.folders.map(function (f) { return f.key; })).filter(function (key) { return writable(ctx, key); }).forEach(function (key) {
      out.push({ value: NO_LIST + key, label: 'No list', group: groupOf(key) });
      lists.forEach(function (l) {
        var its = TV.folderKey(m, 'list', l.id), stored = !!t && t.list === l.id; // a list of another folder that the task has already
        if ((stored ? mine : its) === key) out.push({ value: l.id, label: l.name + (stored && its !== mine ? ' (of another folder)' : ''), group: groupOf(key) });
      });
    });
    out = F.keepStored(out, t && t.list && !m.list.has(t.list) ? t.list : null);
    if (!v || out.some(function (o) { return str(o.value) === v; })) return out;
    var key = chosenFolder(m, v, t), none = v.indexOf(NO_LIST) === 0;
    return out.concat({ value: v, label: none ? 'No list' : m.list.has(v) ? m.list.get(v).name : v + ' (not found)',
      group: none || key ? (m.labels.has(key) ? groupOf(key) + ' (can\'t be written now)' : 'A restricted folder that is not open') : '' });
  }

  function fieldsOf(ctx, t, value) {
    var m = ctx.model, folders = m.folders.length > 0 || str(value).indexOf(NO_LIST) === 0;
    var people = m.people.slice().sort(function (a, b) { return N.compare_lower_icu(a.ref, b.ref); }).map(function (p) { return { value: p.id, label: TV.personName(m, p.id) }; });
    return [
      { name: 'title', label: 'Title', max: 300, required: true },
      { name: 'list', label: 'List', type: 'select', blank: 'No list', noBlank: folders, options: listChoices(ctx, t, value),
        action: folders ? 'kept' : null, help: folders ? html`<span data-kept>${keptIn(ctx, value, t)}</span>` : '' },
      { name: 'status', label: 'Status', type: 'select', required: true, options: IO.STATUSES.map(function (s) { return { value: s, label: TV.STATUS[s] }; }) },
      { name: 'priority', label: 'Priority', type: 'select', required: true, options: IO.PRIORITIES.map(function (p) { return { value: p, label: TV.PRIORITY[p] }; }) },
      { name: 'assignee', label: 'Assignee', type: 'select', blank: 'Nobody', options: F.keepStored(people, t && t.assignee) },
      { name: 'start', label: 'Start', type: 'dateinput' },
      { name: 'due', label: 'Due', type: 'dateinput' },
      { name: 'due_time', label: 'Due time', type: 'time' },
      { name: 'tags', label: 'Tags', help: 'Separated by commas.' },
      { name: 'links', label: 'Links', help: 'Such as task:3, person:2 or contract:12, separated by spaces.' },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 6, help: '[[task:3]] or [[person:CSA|text]] links a record.' }
    ];
  }

  // The form of a task, new (t null) or changed.
  function formOf(ctx, t) {
    var m = ctx.model, stored = valuesOf(m, t, ctx.route.query);
    // an address may ask for a list that is not offered (deleted, archived, of a folder that is away)
    if (!t && stored.list && !listChoices(ctx, null, '').some(function (o) { return o.value === stored.list; })) stored.list = m.folders.length ? NO_LIST : '';
    var values = ctx.fill('task', stored), errors = ctx.errors('task');
    // typed before the first folder was attached, or after the last one was detached: "No list" of the data folder is
    // written in two ways
    if (m.folders.length ? !values.list : values.list === NO_LIST) values = Object.assign({}, values, { list: m.folders.length ? NO_LIST + (t ? TV.folderKey(m, 'task', t.id) : '') : '' });
    var fields = fieldsOf(ctx, t, values.list);
    return html`<form method="post" class="stack" id="record-form" data-form="task">
  ${fields.map(function (f) { return F.field(f, has(values, f.name) ? values[f.name] : '', errors); })}
  <fieldset class="group"><legend>Repeats</legend>
    <div class="line">Every <input type="number" name="rep_every" min="1" max="999" value="${str(values.rep_every)}" aria-label="Every">
      <select name="rep_unit" aria-label="Unit">${IO.UNITS.map(function (u) { return html`<option value="${u}"${attr('selected', u === values.rep_unit)}>${u}</option>`; })}</select>
      <select name="rep_from" aria-label="Counted from"><option value="due"${attr('selected', values.rep_from !== 'done')}>from the due date</option><option value="done"${attr('selected', values.rep_from === 'done')}>from the day it is completed</option></select></div>
    <div class="line">On ${IO.WEEKDAYS.map(function (d) { return html`<label><input type="checkbox" name="rep_wd_${d}"${attr('checked', !!values['rep_wd_' + d])}> ${TV.WEEKDAY[d]}</label>`; })} <span class="muted">(weeks)</span></div>
    <div class="line">On day <input type="number" name="rep_day" min="1" max="31" value="${str(values.rep_day)}" aria-label="Day of the month"> <span class="muted">(months and years)</span>
      Until <input type="date" name="rep_until" value="${str(values.rep_until)}" aria-label="Last day"></div>
    <p class="muted">Leave “Every” empty for a task that does not repeat.</p>
    ${errorsOf(errors, 'repeat')}
  </fieldset>
  <fieldset class="group"><legend>Checklist</legend>
    <div data-rows="check">${keys(t, values, 'checklist', 'check_text_').map(function (k) { return checkRow(k, values); })}</div>
    <button type="button" data-action="add-line" data-kind="check">Add a line</button> <span class="muted">A line left empty is removed.</span>
    ${errorsOf(errors, 'checklist')}
  </fieldset>
  <fieldset class="group"><legend>Reminders</legend>
    <div data-rows="rem">${keys(t, values, 'reminders', 'rem_n_').map(function (k) { return reminderRow(k, values); })}</div>
    <button type="button" data-action="add-line" data-kind="rem">Add a reminder</button> <span class="muted">A reminder left empty is removed.</span>
    ${errorsOf(errors, 'reminders')}
  </fieldset>
</form>`;
  }

  // Action "kept": another list was chosen, so where the task is kept is said again.
  function kept(ctx, el) {
    var at = el.closest('form').querySelector('[data-kept]');
    if (at) at.textContent = keptIn(ctx, el.value, ctx.model.task.get(ctx.route.params.id) || null);
  }

  // Action "add-line": one more empty row under those of its kind.
  function addLine(ctx, el) {
    var kind = el.getAttribute('data-kind'), box = el.closest('fieldset').querySelector('[data-rows="' + kind + '"]');
    var n = 1;
    box.querySelectorAll('input').forEach(function (i) { var x = /_n_(\d+)$/.exec(i.name); if (x) n = Math.max(n, +x[1] + 1); });
    var holder = el.ownerDocument.createElement('div');
    H.put(holder, kind === 'check' ? checkRow('n_' + n, {}) : reminderRow('n_' + n, {}));
    var line = holder.firstElementChild;
    box.appendChild(line);
    var first = line.querySelector(kind === 'check' ? 'input[type=text]' : 'input');
    if (first) first.focus();
  }

  var rowKeys = function (values, prefix) {
    return Object.keys(values).filter(function (k) { return k.indexOf(prefix) === 0; }).map(function (k) { return k.slice(prefix.length); });
  };

  // What the service is given: the values of the form, with what was not changed as it is stored.
  function fieldsFrom(m, t, values) {
    var stored = valuesOf(m, t, null);
    var out = {};
    ['title', 'notes', 'list', 'status', 'priority', 'assignee', 'start', 'due', 'due_time'].forEach(function (k) { if (has(values, k)) out[k] = values[k]; });
    // "No list" of a folder: the folder is said, so that choosing it moves the task there (TSK-0013)
    if (str(out.list).indexOf(NO_LIST) === 0) { out.folder = out.list.slice(NO_LIST.length); out.list = ''; }
    var same = function (k) { return t && str(values[k]) === str(stored[k]); };
    out.tags = same('tags') ? t.tags.slice() : str(values.tags).split(',');
    out.links = same('links') ? t.links.slice() : str(values.links).split(/[\s,]+/).filter(Boolean);
    var rep = ['rep_every', 'rep_unit', 'rep_day', 'rep_from', 'rep_until'].concat(IO.WEEKDAYS.map(function (d) { return 'rep_wd_' + d; }));
    if (t && t.repeat && rep.every(function (k) { return str(values[k]) === str(stored[k]); })) out.repeat = t.repeat;
    else out.repeat = { every: values.rep_every, unit: values.rep_unit, weekdays: IO.WEEKDAYS.filter(function (d) { return !!values['rep_wd_' + d]; }),
      day: values.rep_day, from: values.rep_from, until: values.rep_until };
    out.checklist = rowKeys(values, 'check_text_').map(function (key) {
      var x = { text: values['check_text_' + key], done: !!values['check_done_' + key] };
      if (key.indexOf('n_') !== 0) x.id = key;
      return x;
    });
    out.reminders = rowKeys(values, 'rem_n_').map(function (key) {
      var mine = t ? t.reminders.filter(function (r) { return r.id === key; })[0] : undefined;
      var unchanged = mine && ['rem_n_', 'rem_unit_', 'rem_at_'].every(function (p) { return str(values[p + key]) === str(stored[p + key]); });
      if (unchanged) return { id: mine.id, before: mine.before, at: mine.at };
      var n = str(values['rem_n_' + key]).trim(), x = { at: values['rem_at_' + key], before: n === '' ? '' : /^\d+$/.test(n) ? +n * (+values['rem_unit_' + key] || 1) : n };
      if (key.indexOf('n_') !== 0) x.id = key;
      return x;
    });
    return out;
  }

  // Saves the form of a task (id null: a new one).
  // @relation(TSK-0010, scope=function)
  // @relation(STO-0050, scope=function)
  async function save(ctx, values) {
    var id = ctx.route.params.id || null, before = id ? ctx.model.task.get(id) || null : null;
    var fields = fieldsFrom(ctx.model, before, values);
    var saved = await ctx.run(function (repo, to) { return V.save_task(repo, ctx.actor, id, to === undefined ? fields : Object.assign({}, fields, { move: to }), id ? ctx.seen('task', id) : undefined); },
      { form: 'task', values: values, fields: NAMES.concat(['rep_every']) });
    if (!saved) return;
    var text = "Saved '" + saved.title + "'.";
    if (before && before.repeat && saved.completions.length > before.completions.length && saved.due) text += ' Next: ' + TV.dayText(saved.due, ctx.today()) + '.';
    ctx.done(text, id ? ctx.backTo(ctx.href('tasks:list')) : ctx.href('tasks:detail', { id: saved.id }));
  }

  // @relation(TSK-0012, scope=function)
  async function remove(ctx, to) {
    var id = ctx.route.params.id, t = ctx.model.task.get(id), title = t ? t.title : '';
    var ok = await ctx.run(function (repo) { return V.delete_task(repo, ctx.actor, id, ctx.shown('task', id)); });
    if (ok) ctx.done("Deleted '" + title + "'.", to);
  }

  function linkHtml(ctx, kind, key, label) {
    var x = K.target(ctx.model, kind, key);
    if (!x || x.external) return html`<span class="${x ? '' : 'jlink-missing'}">${label || kind + ':' + key}</span>`;
    // who can't open the form of a person is shown the list of people
    var to = x.name === 'people:edit' && !ctx.can.edit ? ctx.href('people:list') : ctx.href(x.name, x.params);
    return html`<a href="${to}">${label || x.title}</a>`;
  }

  // A link of the task's own list, `kind:id` (a person by id here, by reference in the notes). What names another kind
  // is K.target's to say: an application this one is part of knows its own records (LNK-0006).
  // @relation(LNK-0001, scope=function)
  // @relation(LNK-0006, scope=function)
  function storedLink(ctx, link) {
    var at = link.indexOf(':'), kind = link.slice(0, at), id = link.slice(at + 1);
    if (kind === 'person') {
      var p = ctx.model.person.get(id);
      return p ? linkHtml(ctx, 'person', p.ref) : html`<span class="jlink-missing">${link}</span>`;
    }
    return K.KINDS.indexOf(kind) < 0 ? html`<span>${link}</span>` : linkHtml(ctx, kind, id);
  }

  // The notes, with their [[links]]; nothing of them is markup.
  // @relation(LNK-0003, scope=function)
  function notesHtml(ctx, text) {
    return H.join(K.parse(text).map(function (p) { return p.kind ? linkHtml(ctx, p.kind, p.key, p.label) : html`${p.text}`; }), '');
  }

  function reminderText(m, x, now) {
    if (x.at) return 'at ' + TV.momentText(m, x.at, now);
    if (x.before === null) return '(nothing to remind of)';
    var a = amount(x.before);
    return a[0] + ' ' + UNITS.filter(function (u) { return u[0] === a[1]; })[0][1] + ' before';
  }

  // The page of a task, also the side panel's.
  // @relation(UI-0005, scope=function)
  function renderDetail(ctx) {
    var m = ctx.model, t = m.task.get(ctx.route.params.id), today = S.today(m, ctx.now);
    if (!t) return ctx.panel ? html`<p class="muted">This task is no longer there.</p>` : P.notfound.render(ctx);
    var edit = ctx.canEdit(t), prefix = ctx.panel ? 'panel-' : 'page-';
    var fact = function (name, value) { return value ? html`<dt>${name}</dt><dd>${value}</dd>` : ''; };
    return html`${ctx.panel ? '' : html`<p><a data-back href="${ctx.href('tasks:list')}">‹ Back</a></p>`}
<div class="page-head"><h1>${TV.tick(ctx, t, prefix)} ${t.title}</h1>
  ${edit ? html`<div class="actions-row"><a class="button" href="${ctx.href('tasks:edit', { id: t.id })}">Edit</a>
  <button type="button" data-action="archive" data-id="${t.id}">${t.archived ? 'Unarchive' : 'Archive'}</button>
  <button type="button" class="danger" data-action="delete" data-confirm="Delete this task?">Delete</button></div>` : ''}</div>
<dl class="facts">
  ${fact('Status', TV.STATUS[t.status] + (t.archived ? ' (archived)' : ''))}
  ${fact('Priority', t.priority === 'none' ? '' : TV.PRIORITY[t.priority])}
  ${fact('List', t.list ? html`${TV.dot(m, t.list)}${TV.listName(m, t.list)}` : '')}
  ${fact('Kept in', m.folders.length ? TV.folderWords(m, TV.folderKey(m, 'task', t.id)) : '')}
  ${fact('Assignee', TV.personName(m, t.assignee))}
  ${fact('Start', TV.dayText(t.start, today))}
  ${fact('Due', t.due ? html`<span class="${S.dueState(m, t, ctx.now) === 'overdue' ? 'late' : ''}">${TV.dayText(t.due, today)}${t.due_time ? ' ' + t.due_time : ''}</span>` : '')}
  ${fact('Repeats', TV.repeatText(t.repeat, today))}
  ${fact('Tags', t.tags.length ? H.join(t.tags.map(function (x) { return html`<a class="tag" href="${ctx.href('tasks:list', {}, { tag: x })}">#${x}</a>`; }), ' ') : '')}
  ${fact('Reminders', t.reminders.length ? html`<ul class="plain">${t.reminders.map(function (x) { return html`<li>${reminderText(m, x, ctx.now)}</li>`; })}</ul>` : '')}
  ${fact('Links', t.links.length ? html`<ul class="plain">${t.links.map(function (l) { return html`<li>${storedLink(ctx, l)}</li>`; })}</ul>` : '')}
  ${fact('Created', t.created_at ? TV.momentText(m, t.created_at, ctx.now) + (t.created_by ? ' by ' + TV.personName(m, t.created_by) : '') : '')}
  ${fact('Completed', t.done_at ? TV.momentText(m, t.done_at, ctx.now) + (t.done_by ? ' by ' + TV.personName(m, t.done_by) : '') : '')}
</dl>
${t.checklist.length ? html`<h2>Checklist</h2><ul class="plain checklist">${t.checklist.map(function (x) {
    return html`<li><label><input type="checkbox" id="${prefix + 'item:' + x.id}" data-action="check" data-id="${t.id}" data-item="${x.id}"${attr('checked', x.done)}${attr('disabled', !edit)}> ${x.text}</label></li>`;
  })}</ul>` : ''}
${t.notes ? html`<h2>Notes</h2><div class="notes">${notesHtml(ctx, t.notes)}</div>` : ''}
${t.completions.length ? html`<h2>Past completions</h2><ul class="plain">${t.completions.slice().reverse().slice(0, 50).map(function (c) {
    return html`<li>${TV.momentText(m, c.at, ctx.now)}${c.by ? ' by ' + TV.personName(m, c.by) : ''}${c.due ? ', was due ' + TV.dayText(c.due, today) : ''}</li>`;
  })}</ul>` : ''}`;
  }

  var detail = {
    title: function (ctx) { var t = ctx.model.task.get(ctx.route.params.id); return t ? t.title : 'Not found'; },
    render: renderDetail,
    actions: {
      toggle: TV.toggle,
      check: async function (ctx, el) {
        var id = el.getAttribute('data-id'), item = el.getAttribute('data-item');
        if (await ctx.run(function (repo) { return V.check_item(repo, ctx.actor, id, item, el.checked, ctx.shown('task', id)); })) ctx.done();
      },
      archive: async function (ctx, el) {
        var id = el.getAttribute('data-id'), t = ctx.model.task.get(id);
        if (!t) return;
        var saved = await ctx.run(function (repo) { return V.save_task(repo, ctx.actor, id, { archived: !t.archived }, ctx.shown('task', id)); });
        if (saved) ctx.done((saved.archived ? "Archived '" : "Unarchived '") + saved.title + "'.");
      },
      delete: function (ctx) { return remove(ctx, ctx.panel ? null : ctx.backTo(ctx.href('tasks:list'))); }
    }
  };

  var create = {
    title: function (ctx) { return ctx.can.edit ? 'New task' : P.forbidden.title(ctx); },
    render: function (ctx) {
      if (!ctx.can.edit) return P.forbidden.render(ctx);
      return html`<p><a data-back href="${ctx.href('tasks:list')}">‹ Back</a></p><h1>New task</h1>
${formOf(ctx, null)}${F.actions({})}`;
    },
    actions: { 'add-line': addLine, kept: kept },
    forms: { task: save }
  };

  var edit = {
    title: function (ctx) { var t = ctx.model.task.get(ctx.route.params.id); return !ctx.can.edit || (t && !ctx.canEdit(t)) ? P.forbidden.title(ctx) : t ? 'Edit ' + t.title : 'Not found'; },
    render: function (ctx) {
      if (!ctx.can.edit) return P.forbidden.render(ctx);
      var t = ctx.model.task.get(ctx.route.params.id);
      if (!t) return P.notfound.render(ctx);
      if (!ctx.canEdit(t)) return P.forbidden.render(ctx, t);
      ctx.seen('task', t.id);
      return html`<p><a data-back href="${ctx.href('tasks:detail', { id: t.id })}">‹ Back</a></p><h1>Edit ${t.title}</h1>
${formOf(ctx, t)}${F.actions({ canDelete: true, deleteMessage: 'Delete this task?' })}`;
    },
    actions: { 'add-line': addLine, kept: kept },
    forms: { task: save, delete: function (ctx) { return remove(ctx, ctx.href('tasks:list')); } }
  };

  return { detail: detail, create: create, edit: edit, valuesOf: valuesOf, fieldsFrom: fieldsFrom, amount: amount, keys: keys, notesHtml: notesHtml };
});
