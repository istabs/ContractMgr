/*
 * The People and Titles pages: the original's contracts/views.py _lookup_views for "person" and "title" (list, create,
 * edit, delete) and person_cells, drawn as lookup_list.html and lookup_form.html draw them, with the inline grid of
 * people-grid.js (CTR-0025) in place of its fetch: the grid asks the action "grid-save" (the hidden button #grid-save)
 * to save a column, and is answered with the event "people-grid:saved".
 *
 *   personRows(model)             the rows of the People list: {id, ref, name, title, title__name, organisation, role,
 *                                 n_backlinks, backlinks: [{kind, label, href}]} (CTR-0026)
 *   titleRows(model)              the rows of the Titles list: {id, name, n_people}
 *   titleNames(model)             the titles in their order (the datalist of the grid)
 *   people, personNew, personEdit, titles, titleNew, titleEdit   the six pages
 *
 * Every value read from the folder goes through html`` (escaped).
 */
// @relation(CTR-0008, scope=file)
// @relation(CTR-0023, scope=file)
// @relation(CTR-0024, scope=file)
// @relation(CTR-0025, scope=file)
// @relation(CTR-0026, scope=file)
// @relation(CTR-0027, scope=file)
// @relation(UI-0009, scope=file)
// @relation(UI-0010, scope=file)
// @relation(UI-0014, scope=file)
// @relation(UI-0023, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CM = root.CM || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router,
    node ? require('../table.js') : CM.table, node ? require('../forms.js') : CM.forms,
    node ? require('../../domain/list-sorting.js') : CM.listSorting, node ? require('../../domain/list-orders.js') : CM.listOrders,
    node ? require('../../domain/names.js') : CM.names, node ? require('../../util.js') : CM.util,
    node ? require('../../domain/journal-links.js') : CM.journalLinks, node ? require('./shell-pages.js') : CM.pages,
    node ? require('../../services/lookups.js') : CM.services.lookups);
  if (node) module.exports = api;
  else {
    var pages = (root.CM = root.CM || {}).pages = root.CM.pages || {};
    pages['contracts:people'] = api.people;
    pages['contracts:person-new'] = api.personNew;
    pages['contracts:person-edit'] = api.personEdit;
    pages['contracts:titles'] = api.titles;
    pages['contracts:title-new'] = api.titleNew;
    pages['contracts:title-edit'] = api.titleEdit;
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, T, F, LS, LO, N, U, J, P, L) {
  'use strict';

  var html = H.html, attr = H.attr;
  var PEOPLE = 'contracts:people', TITLES = 'contracts:titles';

  // KeyPersonForm and TitleForm: the model's fields and labels (verbose_name, max_length, blank)
  var PERSON_FIELDS = [
    { name: 'ref', label: 'Ref', max: 30, required: true },
    { name: 'name', label: 'Name', max: 200 },
    { name: 'title', label: 'Title', type: 'select' },
    { name: 'organisation', label: 'Organisation', max: 100 },
    { name: 'role', label: 'Role', max: 100 }
  ];
  var TITLE_FIELDS = [{ name: 'name', label: 'Name', max: 50, required: true }];

  var text = function (v) { return v === null || v === undefined ? '' : String(v); };
  var personLabel = function (p) { return J.person_label(p); }; // KeyPerson.__str__
  var personOf = function (m, id) { return typeof id === 'string' ? m.person.get(id) || null : null; };
  var titleOf = function (m, id) { return typeof id === 'string' ? m.title.get(id) || null : null; };

  /* ---------------- the view data (pure) ---------------- */

  // Title.objects.all(): Lower("name"), then the id
  function sortedTitles(m) {
    return m.titles.slice().sort(function (a, b) { return N.compare_lower_database(a.name, b.name) || U.compareIds(a.id, b.id); });
  }
  function titleNames(m) { return sortedTitles(m).map(function (t) { return t.name; }); }

  // _attach_backlinks: every contract the person manages (in the order of the contract list), then every tender of
  // which they are a focal point (in the order of the tender list, once however many roles they hold).
  // @relation(CTR-0026, scope=function)
  function backlinks(m, id) {
    var contracts = LO.order('contracts', m.refs.contractsOfManager.list(id).map(function (c) { return m.contract.get(c); }).filter(Boolean), []);
    var tenders = LO.order('tenders', m.refs.tendersOfPerson.list(id).map(function (t) { return m.tender.get(t); }).filter(Boolean), []);
    return contracts.map(function (c) { return { kind: 'Contract', label: J.contract_title(c), href: R.href('contracts:detail', { id: c.id }) }; })
      .concat(tenders.map(function (t) { return { kind: 'Tender', label: J.tender_title(t), href: R.href('tenders:detail', { id: t.id }) }; }));
  }

  // The rows of lookup_list.html for people, with the columns of sorting.PERSON_COLUMNS.
  // @relation(CTR-0024, scope=function)
  // @relation(CTR-0026, scope=function)
  function personRows(m) {
    return m.people.map(function (p) {
      var t = p.title ? titleOf(m, p.title) : null, links = backlinks(m, p.id);
      return { id: p.id, ref: p.ref, name: p.name || '', title: t ? t.name : '', title__name: t ? t.name : null,
        organisation: p.organisation || '', role: p.role || '', n_backlinks: links.length, backlinks: links };
    });
  }

  // @relation(CTR-0024, scope=function)
  // @relation(CTR-0027, scope=function)
  function titleRows(m) {
    return m.titles.map(function (t) { return { id: t.id, name: t.name, n_people: m.refs.peopleOfTitle.list(t.id).length }; });
  }

  /* ---------------- the lists ---------------- */

  var clearSortLink = function (rows, clear) { return rows.length && clear ? html`<p class="muted"><a href="${clear}">Clear sort</a></p>` : ''; };

  // lookup_list.html for people. Editors get the grid (CTR-0025) and the reference opens the person's form.
  // @relation(CTR-0024, scope=function)
  // @relation(CTR-0025, scope=function)
  // @relation(CTR-0026, scope=function)
  // @relation(UI-0009, scope=function)
  // The rows have no Edit link, no Delete button and no column for them, for any role (UI-0011).
  // @relation(UI-0011, scope=function)
  function renderPeople(ctx) {
    var keys = T.state(ctx.route, LS.PERSON_COLUMNS).keys, edit = ctx.can.edit;
    var ordered = T.order('people', personRows(ctx.model), keys);
    var h = T.headers(ctx.route, keys, LS.PERSON_COLUMNS, LS.LOOKUP_NUMERIC);
    return html`<div class="page-head">
  <h1>People</h1>
  ${edit ? html`<a class="button" href="${R.href('contracts:person-new')}">New person</a>` : ''}
</div>
${clearSortLink(ordered, h[1])}
${ordered.length && edit ? html`<p class="muted grid-help">Click a reference to open the person; click a cell to select it, drag or Shift-click to select several in a column, then paste (Ctrl/Cmd-V) to fill them all. Double-click or press Enter to type in a cell.</p>
<div id="grid-status" class="grid-status" role="status" aria-live="polite"></div>
<datalist id="titles-list">${titleNames(ctx.model).map(function (t) { return html`<option value="${t}">`; })}</datalist>
<button type="button" id="grid-save" data-action="grid-save" hidden aria-hidden="true" tabindex="-1">Save</button>` : ''}
${T.table({ columns: h[0], rows: ordered, id: edit ? 'people-grid' : '', empty: 'Nothing here yet.', row: function (r) {
    return html`<tr>
      ${edit ? html`<td class="row-link"><a href="${R.href('contracts:person-edit', { id: r.id })}">${r.ref}</a></td><td class="cell" data-field="name" data-pk="${r.id}" data-value="${r.name}">${r.name}</td><td class="cell" data-field="title" data-pk="${r.id}" data-value="${r.title}">${r.title}</td><td class="cell" data-field="organisation" data-pk="${r.id}" data-value="${r.organisation}">${r.organisation}</td><td class="cell" data-field="role" data-pk="${r.id}" data-value="${r.role}">${r.role}</td>`
        : html`<td>${r.ref}</td><td>${r.name}</td><td>${r.title}</td><td>${r.organisation}</td><td>${r.role}</td>`}
      <td class="num">${r.backlinks.length ? html`<details class="backlinks"><summary>${r.backlinks.length}</summary><ul>${r.backlinks.map(function (b) { return html`<li><a href="${b.href}">${b.kind} ${b.label}</a></li>`; })}</ul></details>` : '0'}</td>
    </tr>`;
  } })}`;
  }

  // lookup_list.html for titles: the name opens the form for editors; Delete for administrators, disabled while held.
  // @relation(CTR-0024, scope=function)
  // @relation(CTR-0027, scope=function)
  // @relation(UI-0009, scope=function)
  function renderTitles(ctx) {
    var keys = T.state(ctx.route, LS.TITLE_COLUMNS).keys;
    var ordered = T.order('titles', titleRows(ctx.model), keys);
    var h = T.headers(ctx.route, keys, LS.TITLE_COLUMNS, LS.LOOKUP_NUMERIC);
    return html`<div class="page-head">
  <h1>Titles</h1>
  ${ctx.can.edit ? html`<a class="button" href="${R.href('contracts:title-new')}">New title</a>` : ''}
</div>
${clearSortLink(ordered, h[1])}
${T.table({ columns: h[0], rows: ordered, after: html`<th></th>`, empty: 'Nothing here yet.', row: function (r) {
    return html`<tr>
      ${ctx.can.edit ? html`<td class="row-link"><a href="${R.href('contracts:title-edit', { id: r.id })}">${r.name}</a></td>` : html`<td>${r.name}</td>`}
      <td class="num">${r.n_people}</td>
      <td class="row-actions">
        ${ctx.can.edit ? html`<a href="${R.href('contracts:title-edit', { id: r.id })}">Edit</a>` : ''}
        ${ctx.can.admin ? html`<form method="post" class="inline" data-form="delete" data-confirm="Delete ${r.name}?"><input type="hidden" name="id" value="${r.id}"><button type="submit" class="danger"${attr('disabled', r.n_people > 0)}${attr('title', r.n_people ? 'Held by people' : '')}>Delete</button></form>` : ''}
      </td>
    </tr>`;
  } })}`;
  }

  /* ---------------- the forms ---------------- */

  // lookup_form.html: "New person" or "Edit <ref - name>"; Delete beside Save for administrators on an existing one.
  // @relation(CTR-0008, scope=function)
  // @relation(CTR-0027, scope=function)
  // @relation(UI-0010, scope=function)
  function renderPersonForm(ctx, p) {
    var refused = ctx.form && ctx.form.name === 'person' ? ctx.form : null;
    var values = refused ? refused.values : p ? { ref: p.ref, name: p.name || '', title: p.title || '', organisation: p.organisation || '', role: p.role || '' } : {};
    var fields = PERSON_FIELDS.map(function (f) {
      // a title the person has that is not in the folder is offered too, chosen (STO-0040)
      // @relation(STO-0040, scope=line)
      return f.name === 'title' ? Object.assign({}, f, { options: F.keepStored(sortedTitles(ctx.model).map(function (t) { return { value: t.id, label: t.name }; }), p && p.title) }) : f;
    });
    return html`<p><a data-back href="${R.href(PEOPLE)}">‹ Back</a></p>
<h1>${p ? 'Edit ' + personLabel(p) : 'New person'}</h1>
${F.form({ name: 'person', fields: fields, values: values, errors: refused ? refused.errors : {} })}
${F.actions({ canDelete: !!p && ctx.can.admin, deleteMessage: 'Delete this record?' })}`;
  }

  // @relation(CTR-0027, scope=function)
  // @relation(UI-0010, scope=function)
  function renderTitleForm(ctx, t) {
    var refused = ctx.form && ctx.form.name === 'title' ? ctx.form : null;
    var values = refused ? refused.values : t ? { name: t.name } : {};
    return html`<p><a data-back href="${R.href(TITLES)}">‹ Back</a></p>
<h1>${t ? 'Edit ' + t.name : 'New title'}</h1>
${F.form({ name: 'title', fields: TITLE_FIELDS, values: values, errors: refused ? refused.errors : {} })}
${F.actions({ canDelete: !!t && ctx.can.admin, deleteMessage: 'Delete this record?' })}`;
  }

  /* ---------------- the actions ---------------- */

  // Saved: "Saved '<str>'." and the list as it was left (its sort): the original redirects to the list.
  // @relation(CTR-0008, scope=function)
  // @relation(CTR-0027, scope=function)
  // @relation(UI-0014, scope=function)
  async function savePerson(ctx, values) {
    var id = ctx.route.params.id || null;
    var saved = await ctx.run(function (repo) { return L.save_person(repo, ctx.actor, id, values); },
      { form: 'person', values: values, fields: F.names(PERSON_FIELDS) });
    if (saved) ctx.done("Saved '" + personLabel(saved) + "'.", ctx.backTo(R.href(PEOPLE)));
  }
  // @relation(CTR-0027, scope=function)
  // @relation(UI-0014, scope=function)
  async function saveTitle(ctx, values) {
    var id = ctx.route.params.id || null;
    var saved = await ctx.run(function (repo) { return L.save_title(repo, ctx.actor, id, values); },
      { form: 'title', values: values, fields: F.names(TITLE_FIELDS) });
    if (saved) ctx.done("Saved '" + saved.name + "'.", ctx.backTo(R.href(TITLES)));
  }

  // Deleted: "Deleted '<str>'."; refused (in use: the records as links, CTR-0023; a file that can't be read:
  // Unreadable) as errors.js shows it. `after`: where to go, null for the same view drawn again.
  // @relation(CTR-0023, scope=function)
  async function removePerson(ctx, id, after) {
    var p = personOf(ctx.model, id), label = p ? personLabel(p) : '';
    if (await ctx.run(function (repo) { return L.delete_person(repo, ctx.actor, id); })) ctx.done("Deleted '" + label + "'.", after);
  }
  // @relation(CTR-0023, scope=function)
  async function removeTitle(ctx, id, after) {
    var t = titleOf(ctx.model, id), name = t ? t.name : '';
    if (await ctx.run(function (repo) { return L.delete_title(repo, ctx.actor, id); })) ctx.done("Deleted '" + name + "'.", after);
  }

  // person_cells: one column of the grid, several people, all or none (CTR-0025). The answer goes to the grid as the
  // event "people-grid:saved": {ok, field, cells: {id: the text now in the cell}}; a request that is not understood
  // is the original's 400.
  // @relation(CTR-0025, scope=function)
  async function gridSave(ctx, el) {
    var field = text(el.getAttribute('data-field')), cells = null, detail = { ok: false, field: field, cells: {} };
    try {
      cells = JSON.parse(text(el.getAttribute('data-cells')));
    } catch (e) { cells = null; }
    if (cells === null || typeof cells !== 'object' || Array.isArray(cells) || Object.keys(cells).some(function (k) { return typeof cells[k] !== 'string'; })) {
      ctx.say('The request was not understood.', 'error');
    } else {
      var changed = await ctx.run(function (repo) { return L.set_person_field(repo, ctx.actor, field, cells); });
      if (changed) {
        detail.ok = true;
        changed.forEach(function (p) {
          var t = p.title ? titleOf(ctx.model, p.title) : null;
          detail.cells[p.id] = field === 'title' ? (t ? t.name : '') : text(p[field]);
        });
      }
    }
    if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('people-grid:saved', { detail: detail }));
    return detail;
  }

  /* ---------------- the pages ---------------- */

  var people = {
    title: function () { return 'People'; },
    render: renderPeople,
    actions: { 'grid-save': gridSave },
    forms: { delete: function (ctx, values) { return removePerson(ctx, values.id, null); } }
  };

  var personNew = {
    title: function (ctx) { return ctx.can.edit ? 'New person' : P.forbidden.title(ctx); },
    render: function (ctx) { return ctx.can.edit ? renderPersonForm(ctx, null) : P.forbidden.render(ctx); },
    forms: { person: savePerson }
  };

  var personEdit = {
    title: function (ctx) {
      var p = personOf(ctx.model, ctx.route.params.id);
      return !ctx.can.edit ? P.forbidden.title(ctx) : p ? 'Edit ' + personLabel(p) : P.notfound.title(ctx);
    },
    render: function (ctx) {
      if (!ctx.can.edit) return P.forbidden.render(ctx);
      var p = personOf(ctx.model, ctx.route.params.id);
      return p ? renderPersonForm(ctx, p) : P.notfound.render(ctx);
    },
    forms: {
      person: savePerson,
      delete: function (ctx) { return removePerson(ctx, ctx.route.params.id, ctx.backTo(R.href(PEOPLE))); }
    }
  };

  var titles = {
    title: function () { return 'Titles'; },
    render: renderTitles,
    forms: { delete: function (ctx, values) { return removeTitle(ctx, values.id, null); } }
  };

  var titleNew = {
    title: function (ctx) { return ctx.can.edit ? 'New title' : P.forbidden.title(ctx); },
    render: function (ctx) { return ctx.can.edit ? renderTitleForm(ctx, null) : P.forbidden.render(ctx); },
    forms: { title: saveTitle }
  };

  var titleEdit = {
    title: function (ctx) {
      var t = titleOf(ctx.model, ctx.route.params.id);
      return !ctx.can.edit ? P.forbidden.title(ctx) : t ? 'Edit ' + t.name : P.notfound.title(ctx);
    },
    render: function (ctx) {
      if (!ctx.can.edit) return P.forbidden.render(ctx);
      var t = titleOf(ctx.model, ctx.route.params.id);
      return t ? renderTitleForm(ctx, t) : P.notfound.render(ctx);
    },
    forms: {
      title: saveTitle,
      delete: function (ctx) { return removeTitle(ctx, ctx.route.params.id, ctx.backTo(R.href(TITLES))); }
    }
  };

  return { PERSON_FIELDS: PERSON_FIELDS, TITLE_FIELDS: TITLE_FIELDS, personRows: personRows, titleRows: titleRows, titleNames: titleNames,
    backlinks: backlinks, people: people, personNew: personNew, personEdit: personEdit, titles: titles, titleNew: titleNew, titleEdit: titleEdit };
});
