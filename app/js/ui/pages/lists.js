/*
 * The lists of tasks and the tags: the table of lists (ordered by hand, up and down), the form of a list, and the tags
 * in use, each leading to its tasks (LST-0002: a tag has no record of its own).
 */
// @relation(LST-0001, scope=file)
// @relation(LST-0002, scope=file)
// @relation(LST-0003, scope=file)
// @relation(UI-0010, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../html.js') : root.TABS.html, node ? require('../forms.js') : root.TABS.forms,
    node ? require('../../domain/tasks/board.js') : root.TABS.taskBoard, node ? require('../../toml-io.js') : root.TABS.tomlIo,
    node ? require('../../domain/names.js') : root.TABS.names, node ? require('./shell-pages.js') : root.TABS.pages,
    node ? require('../../services/lists.js') : root.TABS.services.lists);
  if (node) module.exports = api;
  else {
    var pages = (root.TABS = root.TABS || {}).pages = root.TABS.pages || {};
    pages['lists:list'] = api.list;
    pages['lists:create'] = api.create;
    pages['lists:edit'] = api.edit;
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, F, B, IO, N, P, L) {
  'use strict';

  var html = H.html, attr = H.attr;
  var FIELDS = [
    { name: 'name', label: 'Name', max: 100, required: true },
    { name: 'colour', label: 'Colour', type: 'select', required: true, options: IO.COLOURS.map(function (c) { return { value: c, label: c.charAt(0).toUpperCase() + c.slice(1) }; }) },
    { name: 'archived', label: 'Archived', type: 'checkbox', help: 'No longer offered for new tasks; its tasks keep it.' }
  ];

  // The lists of the folder `key` ('' the data folder) in their order, which is each folder's own (LST-0004).
  function folderKey(m, id) { return m.folderOf.list.get(id) || ''; }
  function ordered(m, key) { return m.lists.filter(function (l) { return folderKey(m, l.id) === key; }).sort(B.compare); }
  // The restricted folders a list may be added to: those that can be written now.
  function writable(ctx) { return (ctx.folders || []).filter(function (f) { return f.state === 'open'; }); }

  function table(ctx, lists) {
    var m = ctx.model;
    return html`<table class="data">
<thead><tr><th scope="col">List</th><th scope="col" class="num">Open tasks</th><th scope="col"><span class="sr">Actions</span></th></tr></thead>
<tbody>${lists.map(function (l, i) {
      var edit = ctx.canEdit(l);
      var open = m.refs.tasksOfList.list(l.id).filter(function (id) { var t = m.task.get(id); return t.status !== 'done' && !t.archived; }).length;
      return html`<tr><td class="row-link"><span class="dot colour-${l.colour}" aria-hidden="true"></span><a href="${ctx.href('tasks:list', {}, { list: l.id })}">${l.name}</a>${l.archived ? html` <span class="badge archived">Archived</span>` : ''}</td>
<td class="num">${open}</td>
<td class="row-actions">${edit ? html`<button type="button" id="up-${l.id}" data-action="up" data-id="${l.id}"${attr('disabled', i === 0)} aria-label="Move ${l.name} up">↑</button>
<button type="button" id="down-${l.id}" data-action="down" data-id="${l.id}"${attr('disabled', i === lists.length - 1)} aria-label="Move ${l.name} down">↓</button>
<a href="${ctx.href('lists:edit', { id: l.id })}">Edit</a>` : ''}</td></tr>`;
    })}</tbody></table>`;
  }

  // One table without restricted folders; else one for each folder.
  function tables(ctx) {
    var m = ctx.model, none = html`<p class="muted">No lists yet.</p>`;
    if (!m.folders.length) return m.lists.length ? table(ctx, ordered(m, '')) : none;
    return [''].concat(m.folders.map(function (f) { return f.key; })).map(function (key) {
      var lists = ordered(m, key);
      return html`<h2>${key ? 'Restricted folder ' + m.labels.get(key) : 'Data folder'}</h2>${lists.length ? table(ctx, lists) : none}`;
    });
  }

  function renderList(ctx) {
    var m = ctx.model, edit = ctx.can.edit;
    var tags = Array.from(m.tags.values()).sort(function (a, b) { return N.compare_lower_icu(a.name, b.name); });
    return html`<div class="page-head"><h1>Lists</h1>${edit ? html`<a class="button" href="${ctx.href('lists:create')}">New list</a>` : ''}</div>
${tables(ctx)}
<h2>Tags</h2>
${tags.length ? html`<p>${H.join(tags.map(function (t) { return html`<a class="tag" href="${ctx.href('tasks:list', {}, { tag: t.name })}">#${t.name}</a> <span class="muted">${t.tasks.length}</span>`; }), ' · ')}</p>`
      : html`<p class="muted">No tags yet. A tag exists while a task has it.</p>`}`;
  }

  // Up: before the list above. Down: before the one after the next (last when there is none).
  async function shift(ctx, el, by) {
    var id = el.getAttribute('data-id'), ids = ordered(ctx.model, folderKey(ctx.model, id)).map(function (l) { return l.id; }), i = ids.indexOf(id);
    if (i < 0) return;
    var before = by < 0 ? ids[i - 1] : ids[i + 2];
    if (before === undefined && by < 0) return;
    if (await ctx.run(function (repo) { return L.move_list(repo, ctx.actor, id, before === undefined ? null : before); })) ctx.done();
  }

  function form(ctx, l) {
    var stored = l ? { name: l.name, colour: l.colour, archived: l.archived ? 'on' : false } : { name: '', colour: 'grey', archived: false };
    var values = ctx.fill('list', stored), m = ctx.model;
    var fields = FIELDS, key = l ? folderKey(m, l.id) : '';
    // what the file of each folder that may be written said, when the form was drawn (STO-0050)
    if (l) ctx.seen('lists', key);
    else {
      ctx.seen('lists');
      writable(ctx).forEach(function (f) { ctx.seen('lists', f.key); });
      var choices = writable(ctx).map(function (f) { return { value: f.key, label: 'Restricted: ' + f.label }; });
      // the folder typed stays the choice when it can't be written any more: the browser would send the data folder
      if (values.folder && !choices.some(function (o) { return o.value === values.folder; })) {
        if (m.labels.has(values.folder)) ctx.seen('lists', values.folder);
        choices.push({ value: values.folder, label: m.labels.has(values.folder) ? 'Restricted: ' + m.labels.get(values.folder) + ' (can\'t be written now)' : 'A restricted folder that is not open' });
      }
      if (choices.length) fields = [{ name: 'folder', label: 'Kept in', type: 'select', blank: 'Data folder', options: choices }].concat(FIELDS);
      if (!values.folder) values = Object.assign({ folder: '' }, values);
    }
    return html`<p><a data-back href="${ctx.href('lists:list')}">‹ Back</a></p><h1>${l ? 'Edit ' + l.name : 'New list'}</h1>
${l && m.folders.length ? html`<p class="muted">Kept in ${key ? 'the restricted folder “' + m.labels.get(key) + '”' : 'the data folder'}.</p>` : ''}
${F.form({ name: 'list', fields: fields, values: values, errors: ctx.errors('list') })}
${F.actions({ canDelete: !!l && ctx.can.admin, deleteMessage: 'Delete this list?' })}`;
  }

  async function save(ctx, values) {
    var id = ctx.route.params.id || null;
    var fields = { name: values.name, colour: values.colour, archived: !!values.archived };
    var folder = id ? folderKey(ctx.model, id) : values.folder || '';
    if (!id && folder) fields.folder = folder;
    // a folder that is no longer attached is refused by the service, whatever its file said
    var saved = await ctx.run(function (repo) { return L.save_list(repo, ctx.actor, id, fields, !folder || repo.model.labels.has(folder) ? ctx.seen('lists', folder) : undefined); },
      { form: 'list', values: values, fields: F.names(FIELDS).concat(['folder']) });
    if (saved) ctx.done("Saved '" + saved.name + "'.", ctx.backTo(ctx.href('lists:list')));
  }

  async function remove(ctx) {
    var id = ctx.route.params.id, l = ctx.model.list.get(id), name = l ? l.name : '';
    var folder = folderKey(ctx.model, id);
    if (await ctx.run(function (repo) { return L.delete_list(repo, ctx.actor, id, ctx.shown('lists', folder)).then(function () { return true; }); })) ctx.done("Deleted '" + name + "'.", ctx.href('lists:list'));
  }

  var list = {
    title: function () { return 'Lists'; },
    render: renderList,
    actions: { up: function (ctx, el) { return shift(ctx, el, -1); }, down: function (ctx, el) { return shift(ctx, el, 1); } }
  };
  var create = {
    title: function (ctx) { return ctx.can.edit ? 'New list' : P.forbidden.title(ctx); },
    render: function (ctx) { return ctx.can.edit ? form(ctx, null) : P.forbidden.render(ctx); },
    forms: { list: save }
  };
  var edit = {
    title: function (ctx) { var l = ctx.model.list.get(ctx.route.params.id); return !ctx.can.edit || (l && !ctx.canEdit(l)) ? P.forbidden.title(ctx) : l ? 'Edit ' + l.name : 'Not found'; },
    render: function (ctx) {
      if (!ctx.can.edit) return P.forbidden.render(ctx);
      var l = ctx.model.list.get(ctx.route.params.id);
      if (!l) return P.notfound.render(ctx);
      return ctx.canEdit(l) ? form(ctx, l) : P.forbidden.render(ctx, l);
    },
    forms: { list: save, delete: remove }
  };

  return { FIELDS: FIELDS, list: list, create: create, edit: edit };
});
