/*
 * The Procedure types pages: the original's tenders/views.py type_list, type_create, type_edit and type_delete (all
 * for administrators but the list), drawn as types.html and type_form.html draw them (_form_actions.html through
 * ui/forms.js).
 *
 *   typeRows(model)       the rows of the list: {id, code, description, max_price, min_entities, months, offsets,
 *                         n_tenders}: the types in the order of their codes (Lower("code")), then the id
 *   offsetsText(offsets)  the "Offsets from Go (days)" cell: "Go 0 · Início 17", the template's own way
 *   types, typeNew, typeEdit   the three pages (tenders:types, tenders:type-new, tenders:type-edit)
 *
 * Every value read from the folder goes through html`` (escaped).
 */
// @relation(TND-0002, scope=file)
// @relation(TND-0007, scope=file)
// @relation(CTR-0023, scope=file)
// @relation(UI-0010, scope=file)
// @relation(UI-0014, scope=file)
// @relation(UI-0023, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CM = root.CM || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router,
    node ? require('../forms.js') : CM.forms, node ? require('../../domain/money.js') : CM.money,
    node ? require('../../domain/names.js') : CM.names, node ? require('../../util.js') : CM.util,
    node ? require('../../domain/workflow.js') : CM.workflow, node ? require('./shell-pages.js') : CM.pages,
    node ? require('../../services/lookups.js') : CM.services.lookups);
  if (node) module.exports = api;
  else {
    var pages = (root.CM = root.CM || {}).pages = root.CM.pages || {};
    pages['tenders:types'] = api.types;
    pages['tenders:type-new'] = api.typeNew;
    pages['tenders:type-edit'] = api.typeEdit;
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, F, MONEY, N, U, W, P, L) {
  'use strict';

  var html = H.html, attr = H.attr;
  var LIST = 'tenders:types';
  var SMALL = 32767; // the original's PositiveSmallIntegerField

  // TenderTypeForm: the model's fields and labels, then the due dates, "<phase>: days after Go", per phase
  var MAIN_FIELDS = [
    { name: 'code', label: 'Code', max: 30, required: true },
    { name: 'description', label: 'Description', max: 200 },
    { name: 'max_price', label: 'Largest base price (EUR)' },
    { name: 'min_entities', label: 'Fewest entities', type: 'number', min: 0, maxValue: SMALL },
    { name: 'days_go_to_ismn', label: 'Days go to ismn', type: 'number', min: 0, maxValue: SMALL },
    { name: 'days_prep_to_done', label: 'Days prep to done', type: 'number', min: 0, maxValue: SMALL },
    { name: 'days_total', label: 'Days total', type: 'number', min: 0, maxValue: SMALL },
    { name: 'months', label: 'Months', type: 'number', min: 0, maxValue: SMALL }
  ];
  var PHASE_KEYS = Object.keys(W.PHASES);
  var OFFSET_FIELDS = PHASE_KEYS.map(function (k) { return { name: 'offset_' + k, label: W.PHASES[k] + ': days after Go', type: 'number', min: 0 }; });

  var text = function (v) { return v === null || v === undefined ? '' : String(v); };
  var typeOf = function (m, id) { return typeof id === 'string' ? m.type.get(id) || null : null; };
  var label = function (t) { return t.description ? t.code + ' - ' + t.description : t.code; }; // TenderType.__str__
  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  /* ---------------- the view data (pure) ---------------- */

  // The template loops the phases and, inside, the stored offsets, writing "label days" for the one that matches and
  // " · " unless that offset is the last stored: offsets stored in another order than the phases' end with the dot.
  function offsetsText(offsets) {
    var entries = Object.keys(offsets || {}).map(function (k) { return [k, offsets[k]]; }), out = '';
    PHASE_KEYS.forEach(function (key) {
      entries.forEach(function (e, i) {
        if (e[0] === key) out += W.PHASES[key] + ' ' + e[1] + (i < entries.length - 1 ? ' · ' : '');
      });
    });
    return out;
  }

  // @relation(TND-0002, scope=function)
  function typeRows(m) {
    return m.types.slice().sort(function (a, b) { return N.compare_lower_database(a.code, b.code) || U.compareIds(a.id, b.id); }).map(function (t) {
      return { id: t.id, code: t.code, description: t.description || '', max_price: t.max_price === undefined ? null : t.max_price,
        min_entities: t.min_entities === undefined ? null : t.min_entities, months: t.months === undefined ? null : t.months,
        offsets: offsetsText(t.phase_offsets), n_tenders: m.refs.tendersOfType.list(t.id).length };
    });
  }

  /* ---------------- markup ---------------- */

  // types.html: every role reads; administrators open, edit and delete (Delete disabled while tenders use the type).
  // @relation(TND-0002, scope=function)
  // @relation(UI-0009, scope=function)
  function renderList(ctx) {
    var rows = typeRows(ctx.model), manage = ctx.can.admin;
    return html`<p><a data-back-own href="${R.href('tenders:list')}">‹ Tenders</a></p>
<div class="page-head">
  <h1>Procedure types</h1>
  ${manage ? html`<a class="button" href="${R.href('tenders:type-new')}">New type</a>` : ''}
</div>
${rows.length ? html`<table class="data">
  <thead><tr><th>Code</th><th>Description</th><th class="num">Largest base price</th><th class="num">Fewest entities</th><th class="num">Months</th><th>Offsets from Go (days)</th><th class="num">Tenders</th><th></th></tr></thead>
  <tbody>
  ${rows.map(function (t) {
    return html`<tr>
      <td${attr('class', manage && 'row-link')}>${manage ? html`<a href="${R.href('tenders:type-edit', { id: t.id })}">${t.code}</a>` : t.code}</td><td>${t.description}</td><td class="num">${MONEY.format_euro(t.max_price)}</td>
      <td class="num">${t.min_entities === null ? '' : t.min_entities}</td><td class="num">${t.months === null ? '' : t.months}</td>
      <td>${t.offsets}</td>
      <td class="num"><a href="${R.href('tenders:list', {}, { group: 'all', type: t.id })}">${t.n_tenders}</a></td>
      <td class="row-actions">
        ${manage ? html`
        <a href="${R.href('tenders:type-edit', { id: t.id })}">Edit</a>
        <form method="post" class="inline" data-form="delete" data-confirm="Delete ${t.code}?"><input type="hidden" name="id" value="${t.id}"><button type="submit" class="danger"${attr('disabled', t.n_tenders > 0)}${attr('title', t.n_tenders ? 'Used by tenders' : '')}>Delete</button></form>` : ''}
      </td>
    </tr>`;
  })}
  </tbody>
</table>` : html`<p class="muted">No procedure types yet.</p>`}`;
  }

  // The values of a type as the form shows them (the euro amount as people write it).
  function valuesOf(t) {
    var v = { code: t.code, description: t.description || '', max_price: t.max_price === null || t.max_price === undefined ? '' : MONEY.format_euro(t.max_price) };
    ['min_entities', 'days_go_to_ismn', 'days_prep_to_done', 'days_total', 'months'].forEach(function (k) { v[k] = t[k] === null || t[k] === undefined ? '' : t[k]; });
    PHASE_KEYS.forEach(function (k) { var o = t.phase_offsets || {}; v['offset_' + k] = own(o, k) ? o[k] : ''; });
    return v;
  }

  // type_form.html: "New procedure type" or "Edit <code - description>"; Delete beside Save on an existing one.
  // @relation(TND-0002, scope=function)
  // @relation(UI-0010, scope=function)
  function renderForm(ctx, t) {
    var refused = ctx.form && ctx.form.name === 'type' ? ctx.form : null;
    var values = refused ? refused.values : t ? valuesOf(t) : {}, errors = refused ? refused.errors : {};
    var field = function (f) { return F.field(f, own(values, f.name) ? values[f.name] : '', errors); };
    return html`<p><a data-back href="${R.href(LIST)}">‹ Back</a></p>
<h1>${t ? 'Edit ' + label(t) : 'New procedure type'}</h1>
<form method="post" class="stack" id="record-form" data-form="type">
  ${MAIN_FIELDS.map(field)}
  <h2>Due dates: days after the Go date</h2>
  ${OFFSET_FIELDS.map(field)}
</form>
${F.actions({ canDelete: !!t && ctx.can.admin, deleteMessage: 'Delete this procedure type?' })}`;
  }

  /* ---------------- the actions ---------------- */

  // The form's values as the service takes them: the offsets of the phases as one object.
  function fieldsOf(values) {
    var fields = Object.assign({}, values), offsets = {};
    PHASE_KEYS.forEach(function (k) { if (own(values, 'offset_' + k)) offsets[k] = values['offset_' + k]; });
    fields.phase_offsets = offsets;
    return fields;
  }

  // Saved: "Saved '<code - description>'." and the list as it was left.
  // @relation(TND-0002, scope=function)
  // @relation(UI-0014, scope=function)
  async function save(ctx, values) {
    var id = ctx.route.params.id || null;
    var saved = await ctx.run(function (repo) { return L.save_type(repo, ctx.actor, id, fieldsOf(values)); },
      { form: 'type', values: values, fields: F.names(MAIN_FIELDS.concat(OFFSET_FIELDS)) });
    if (saved) ctx.done("Saved '" + label(saved) + "'.", ctx.backTo(R.href(LIST)));
  }

  // Deleted: "Deleted '<code - description>'."; refused while tenders use it (CTR-0023: they as links).
  // @relation(TND-0002, scope=function)
  // @relation(CTR-0023, scope=function)
  async function remove(ctx, id, after) {
    var t = typeOf(ctx.model, id), name = t ? label(t) : '';
    if (await ctx.run(function (repo) { return L.delete_type(repo, ctx.actor, id); })) ctx.done("Deleted '" + name + "'.", after);
  }

  /* ---------------- the pages ---------------- */

  var types = {
    title: function () { return 'Procedure types'; },
    render: renderList,
    forms: { delete: function (ctx, values) { return remove(ctx, text(values.id), null); } }
  };

  // tenant_view(admin=True): the others get the original's 403
  var typeNew = {
    title: function (ctx) { return ctx.can.admin ? 'New procedure type' : P.forbidden.title(ctx); },
    render: function (ctx) { return ctx.can.admin ? renderForm(ctx, null) : P.forbidden.render(ctx); },
    forms: { type: save }
  };

  var typeEdit = {
    title: function (ctx) {
      var t = typeOf(ctx.model, ctx.route.params.id);
      return !ctx.can.admin ? P.forbidden.title(ctx) : t ? 'Edit ' + label(t) : P.notfound.title(ctx);
    },
    render: function (ctx) {
      if (!ctx.can.admin) return P.forbidden.render(ctx);
      var t = typeOf(ctx.model, ctx.route.params.id);
      return t ? renderForm(ctx, t) : P.notfound.render(ctx);
    },
    forms: {
      type: save,
      delete: function (ctx) { return remove(ctx, ctx.route.params.id, ctx.backTo(R.href(LIST))); }
    }
  };

  return { MAIN_FIELDS: MAIN_FIELDS, OFFSET_FIELDS: OFFSET_FIELDS, typeRows: typeRows, offsetsText: offsetsText, fieldsOf: fieldsOf,
    types: types, typeNew: typeNew, typeEdit: typeEdit };
});
