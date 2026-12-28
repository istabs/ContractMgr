/*
 * The Suppliers pages: the original's contracts/views.py _lookup_views for "supplier" (list, create, edit, delete) and
 * supplier_detail, drawn as its templates draw them (lookup_list.html, lookup_form.html, supplier_detail.html,
 * _by_year.html, _price_chart.html, _sort_header.html through ui/table.js, _form_actions.html through ui/forms.js).
 * The model page of "How a page is built" (Architecture.md): M6 copies it.
 *
 *   rows(model)                       the rows of the list: {id, name, group, n_contracts}
 *   contractsOf(model, id)            the contracts that name the supplier
 *   detailData(model, id, today)      {supplier, won, chart}: the contracts won by year (planned ones left out, as
 *                                     the original) and the price chart of them, or null for a supplier that is gone
 *   byYearTable(ctx, won, opts)       _by_year.html; opts {show_scope, show_supplier, lead, cols}
 *   priceChart(ctx, chart)            _price_chart.html: the SVG of price-chart.js's geometry, every value escaped
 *                                     (both published as CM.parts for the other pages that include them: the scope page)
 *   list, create, edit, detail        the four pages (registered as contracts:suppliers, contracts:supplier-new,
 *                                     contracts:supplier-edit, contracts:supplier-detail)
 *
 * Every value read from the folder goes through html`` (escaped); the chart's numbers are written as the original's
 * svg and add filters write them (formats.js).
 */
// @relation(CTR-0008, scope=file)
// @relation(CTR-0023, scope=file)
// @relation(CTR-0024, scope=file)
// @relation(CTR-0029, scope=file)
// @relation(CTR-0030, scope=file)
// @relation(UI-0009, scope=file)
// @relation(UI-0010, scope=file)
// @relation(UI-0014, scope=file)
// @relation(SEC-0004, scope=file)
// @relation(UI-0023, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CM = root.CM || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router,
    node ? require('../table.js') : CM.table, node ? require('../forms.js') : CM.forms,
    node ? require('../../domain/list-sorting.js') : CM.listSorting, node ? require('../../domain/by-year.js') : CM.byYear,
    node ? require('../../domain/price-chart.js') : CM.priceChart, node ? require('../../domain/money.js') : CM.money,
    node ? require('../../domain/formats.js') : CM.formats, node ? require('../../model.js') : CM.model,
    node ? require('./shell-pages.js') : CM.pages, node ? require('../../services/lookups.js') : CM.services.lookups,
    node ? require('./record-tasks.js') : CM.parts.recordTasks);
  if (node) module.exports = api;
  else {
    var pages = (root.CM = root.CM || {}).pages = root.CM.pages || {};
    pages['contracts:suppliers'] = api.list;
    pages['contracts:supplier-new'] = api.create;
    pages['contracts:supplier-edit'] = api.edit;
    pages['contracts:supplier-detail'] = api.detail;
    // the partials of the original's templates that other pages include (_by_year.html, _price_chart.html: the scope page)
    var parts = root.CM.parts = root.CM.parts || {};
    parts.byYearTable = api.byYearTable;
    parts.priceChart = api.priceChart;
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, T, F, LS, BY, PC, MONEY, FMT, M, P, L, TK) {
  'use strict';

  var html = H.html, attr = H.attr;
  var LIST = 'contracts:suppliers';

  // SupplierForm: the model's fields and labels (Supplier.name, Supplier.group); lookup_form.html shows no help text
  var FIELDS = [
    { name: 'name', label: 'Name', max: 200, required: true },
    { name: 'group', label: 'Group', max: 100 }
  ];

  var listHref = function () { return R.href(LIST); };
  var nameOf = function (m, id) { var s = typeof id === 'string' ? m.supplier.get(id) : undefined; return s ? s.name : ''; };

  /* ---------------- the view data (pure) ---------------- */

  function contractsOf(m, id) {
    return m.refs.contractsOfSupplier.list(id).map(function (c) { return m.contract.get(c); }).filter(Boolean);
  }

  // The rows of lookup_list.html for suppliers, with the columns of sorting.SUPPLIER_COLUMNS (n_contracts: every
  // contract of the supplier, in any state, as row.contracts.all|length).
  // @relation(CTR-0024, scope=function)
  function rows(m) {
    return m.suppliers.map(function (s) {
      return { id: s.id, name: s.name, group: s.group || '', n_contracts: m.refs.contractsOfSupplier.list(s.id).length };
    });
  }

  // supplier_detail: the contracts won (by_year without the planned ones) and the chart of the same contracts.
  // @relation(CTR-0029, scope=function)
  // @relation(CTR-0030, scope=function)
  function detail(m, id, today) {
    var s = typeof id === 'string' ? m.supplier.get(id) : undefined;
    if (!s) return null;
    var won = BY.by_year(contractsOf(m, s.id), false);
    var shown = [].concat.apply([], won.groups.map(function (g) { return g.rows; }));
    var chart = PC.build(shown, today || null, null, function (c) { return nameOf(m, c.supplier); });
    return { supplier: s, won: won, chart: chart };
  }

  /* ---------------- markup ---------------- */

  // contracts/_by_year.html
  // @relation(CTR-0029, scope=function)
  function byYearTable(ctx, won, opts) {
    var m = ctx.model;
    if (!won.count) return html`<p class="muted">No contracts.</p>`;
    var euro = function (v) { return MONEY.format_euro(v); };
    var day = function (d) { return d === null || d === undefined ? '…' : FMT.date(d); };
    return html`<table class="data by-year">
  <thead><tr><th>Number</th><th>Description</th>${opts.show_scope ? html`<th>Scope</th>` : ''}${opts.show_supplier ? html`<th>Supplier</th>` : ''}<th class="num">Value</th><th>Period</th></tr></thead>
  ${won.groups.map(function (g) {
    return html`<tbody>
    <tr class="year-head"><th colspan="${opts.cols}">${g.year || 'No date'}</th></tr>
    ${g.rows.map(function (c) {
      var state = M.contractState(c), scope = c.scope ? m.scope.get(c.scope) : null;
      return html`<tr>
      <td class="nowrap"><a href="${R.href('contracts:detail', { id: c.id })}">${c.number || '— (planned)'}</a>${state !== 'active' ? html` <span class="badge ${state}">${state}</span>` : ''}</td>
      <td>${FMT.truncatechars(c.aka || c.description || '', 80)}</td>
      ${opts.show_scope ? html`<td>${(scope && scope.name) || '—'}</td>` : ''}
      ${opts.show_supplier ? html`<td>${nameOf(m, c.supplier) || '—'}</td>` : ''}
      <td class="num">${euro(c.value) || '—'}</td>
      <td class="nowrap">${day(c.starts_on)} → ${day(c.ends_on)}</td>
    </tr>`;
    })}
    <tr class="year-total"><td colspan="${opts.lead}">Total ${g.year || 'without date'}</td><td class="num">${euro(g.total)}</td><td></td></tr>
  </tbody>`;
  })}
  <tfoot><tr class="grand-total"><td colspan="${opts.lead}">Total · ${won.count} contract${won.count === 1 ? '' : 's'}</td><td class="num">${euro(won.total)}</td><td></td></tr></tfoot>
</table>`;
  }

  // contracts/_price_chart.html, with the numbers as its svg and add filters write them.
  // @relation(CTR-0030, scope=function)
  function priceChart(ctx, chart) {
    if (!chart) return html``;
    var n = FMT.svg, add = FMT.add;
    var vertical = function (v, cls, labelCls, labelY) {
      if (!v) return '';
      return html`
    <line class="${cls}" x1="${n(v.x)}" x2="${n(v.x)}" y1="${add(chart.top, -6)}" y2="${chart.base}"/>
    <text class="${labelCls}" x="${n(add(v.x, v.dx))}" y="${labelY}" text-anchor="${v.anchor}">${v.label}</text>`;
    };
    return html`<figure class="sp">
  <figcaption>Average monthly price of the contracts</figcaption>
  <svg class="sp-chart" viewBox="0 0 ${chart.width} ${chart.height}" role="img" aria-label="Average monthly price of the contracts over time">
    ${chart.grid.map(function (g) {
      return html`
    <line class="${g.base ? 'sp-base' : 'sp-grid'}" x1="${chart.left}" x2="${chart.right}" y1="${n(g.y)}" y2="${n(g.y)}"/>
    <text class="sp-axis" x="${add(chart.left, -8)}" y="${n(g.y)}" dy="0.32em" text-anchor="end">${g.label}</text>`;
    })}
    <text class="sp-axis" x="${add(chart.left, -8)}" y="10" text-anchor="end">€/month</text>
    ${chart.ticks.map(function (t) {
      return html`
    <line class="sp-tick" x1="${n(t.x)}" x2="${n(t.x)}" y1="${chart.base}" y2="${chart.tick_y}"/>
    ${t.label ? html`<text class="sp-axis" x="${n(t.x)}" y="${chart.tick_label_y}" text-anchor="middle">${t.label}</text>` : ''}`;
    })}
    ${vertical(chart.today, 'sp-today', 'sp-axis', add(chart.top, -10))}
    ${vertical(chart.ended, 'sp-ended', 'sp-axis sp-ended-label', add(chart.top, 6))}
    ${chart.steps.map(function (s) {
      return html`
    <a class="sp-step" href="${R.href('contracts:detail', { id: s.contract.id })}">
      <title>${s.title}</title>
      ${s.parts.map(function (p) { return html`<rect class="sp-area" x="${n(p.x)}" y="${n(p.y)}" width="${n(p.w)}" height="${n(p.h)}"/>`; })}
      <path class="sp-top" d="${s.top}"/>
      ${s.label ? html`<text class="sp-label" x="${n(s.label.x)}" y="${n(s.label.y)}">${s.label.text}</text>` : ''}
      ${s.parts.map(function (p) { return html`<rect class="sp-hit" x="${n(p.x)}" y="${n(add(p.y, -8))}" width="${n(p.w)}" height="${n(add(p.h, 8))}"/>`; })}
    </a>`;
    })}
    ${chart.sum_path ? html`<path class="sp-sum" d="${chart.sum_path}"/>` : ''}
    ${chart.sums.map(function (s) { return html`<rect class="sp-sum-hit" x="${n(s.x0)}" y="${n(add(s.y, -5))}" width="${n(s.w)}" height="10"><title>${s.title}</title></rect>`; })}
  </svg>
  <p class="sp-summary">Covered ${chart.summary.years} years · total value ${chart.summary.value}${chart.summary.mean ? ` · μ ${chart.summary.mean}/month` : ''}.
    Each step is a contract: its height is the value divided by the months of the term, its area the value. The dashed line is today${chart.sum_path ? '; the red line adds the contracts in force together' : ''}.</p>
</figure>`;
  }

  /* ---------------- the pages ---------------- */

  // lookup_list.html for suppliers: sorted by the headers (CTR-0024), the default order Lower("name"); no search and
  // no pages, as the original's. Edit for editors, Delete for administrators (disabled while contracts use it).
  // @relation(CTR-0008, scope=function)
  // @relation(CTR-0024, scope=function)
  // @relation(UI-0009, scope=function)
  function renderList(ctx) {
    var keys = T.state(ctx.route, LS.SUPPLIER_COLUMNS).keys;
    var ordered = T.order('suppliers', rows(ctx.model), keys);
    var h = T.headers(ctx.route, keys, LS.SUPPLIER_COLUMNS, LS.LOOKUP_NUMERIC), clear = h[1];
    return html`<div class="page-head">
  <h1>Suppliers</h1>
  ${ctx.can.edit ? html`<a class="button" href="${R.href('contracts:supplier-new')}">New supplier</a>` : ''}
</div>
${ordered.length && clear ? html`<p class="muted"><a href="${clear}">Clear sort</a></p>` : ''}
${T.table({ columns: h[0], rows: ordered, after: html`<th></th>`, empty: 'Nothing here yet.', row: function (r) {
    return html`<tr>
      <td class="row-link"><a href="${R.href('contracts:supplier-detail', { id: r.id })}">${r.name}</a></td><td>${r.group}</td>
      <td class="num"><a href="${R.href('contracts:list', {}, { state: 'all', supplier: r.id })}">${r.n_contracts}</a></td>
      <td class="row-actions">
        ${ctx.can.edit ? html`<a href="${R.href('contracts:supplier-edit', { id: r.id })}">Edit</a>` : ''}
        ${ctx.can.admin ? html`<form method="post" class="inline" data-form="delete" data-confirm="${TK.question(ctx, 'supplier', r.id, 'Delete ' + r.name + '?')}"><input type="hidden" name="id" value="${r.id}"><button type="submit" class="danger"${attr('disabled', r.n_contracts > 0)}${attr('title', r.n_contracts ? 'Used by contracts' : '')}>Delete</button></form>` : ''}
      </td>
    </tr>`;
  } })}`;
  }

  // supplier_detail.html
  // @relation(CTR-0029, scope=function)
  // @relation(CTR-0030, scope=function)
  function renderDetail(ctx) {
    var d = detail(ctx.model, ctx.route.params.id, ctx.today ? ctx.today() : null);
    if (!d) return P.notfound.render(ctx);
    var s = d.supplier;
    return html`<p><a data-back href="${listHref()}">‹ Back</a></p>
<div class="page-head">
  <h1>${s.name}</h1>
  ${ctx.can.edit ? html`<a class="button" href="${R.href('contracts:supplier-edit', { id: s.id })}">Edit</a>` : ''}
</div>
${s.group ? html`<p class="muted">${s.group}</p>` : ''}
${priceChart(ctx, d.chart)}
<h2>Contracts won</h2>
${byYearTable(ctx, d.won, { show_scope: true, lead: 3, cols: 5 })}`;
  }

  // lookup_form.html: "New supplier" or "Edit <name>"; Delete beside Save for administrators on an existing one.
  // @relation(CTR-0008, scope=function)
  // @relation(UI-0010, scope=function)
  function renderForm(ctx, s) {
    var refused = ctx.form && ctx.form.name === 'supplier' ? ctx.form : null;
    var values = refused ? refused.values : s ? { name: s.name, group: s.group || '' } : {};
    return html`<p><a data-back href="${listHref()}">‹ Back</a></p>
<h1>${s ? 'Edit ' + s.name : 'New supplier'}</h1>
${F.form({ name: 'supplier', fields: FIELDS, values: values, errors: refused ? refused.errors : {} })}
${F.actions({ canDelete: !!s && ctx.can.admin, deleteMessage: TK.question(ctx, 'supplier', s && s.id, 'Delete this record?') })}`;
  }

  var supplierOf = function (ctx) { return ctx.model.supplier.get(ctx.route.params.id) || null; };

  // Saved: "Saved '<name>'." and the list, as it was left (its sort): the original redirects to the list.
  // @relation(CTR-0008, scope=function)
  // @relation(UI-0014, scope=function)
  async function save(ctx, values) {
    var id = ctx.route.params.id || null;
    var saved = await ctx.run(function (repo) { return L.save_supplier(repo, ctx.actor, id, values); },
      { form: 'supplier', values: values, fields: F.names(FIELDS) });
    if (saved) ctx.done("Saved '" + saved.name + "'.", ctx.backTo(listHref()));
  }

  // Deleted: "Deleted '<name>'."; refused (in use: the contracts as links, CTR-0023; a file that can't be read:
  // Unreadable) as errors.js shows it. `after`: where to go, null for the same view drawn again.
  // @relation(CTR-0023, scope=function)
  async function remove(ctx, id, after) {
    var name = nameOf(ctx.model, id);
    if (await ctx.run(function (repo) { return L.delete_supplier(repo, ctx.actor, id); })) ctx.done("Deleted '" + name + "'.", after);
  }

  var list = {
    title: function () { return 'Suppliers'; },
    render: renderList,
    forms: {
      delete: function (ctx, values) { return remove(ctx, values.id, null); }
    }
  };

  var create = {
    title: function (ctx) { return ctx.can.edit ? 'New supplier' : P.forbidden.title(ctx); },
    render: function (ctx) { return ctx.can.edit ? renderForm(ctx, null) : P.forbidden.render(ctx); },
    forms: { supplier: save }
  };

  var edit = {
    title: function (ctx) {
      var s = supplierOf(ctx);
      return !ctx.can.edit ? P.forbidden.title(ctx) : s ? 'Edit ' + s.name : P.notfound.title(ctx);
    },
    render: function (ctx) {
      if (!ctx.can.edit) return P.forbidden.render(ctx);
      var s = supplierOf(ctx);
      return s ? renderForm(ctx, s) : P.notfound.render(ctx);
    },
    forms: {
      supplier: save,
      delete: function (ctx) { return remove(ctx, ctx.route.params.id, ctx.backTo(listHref())); }
    }
  };

  var detailPage = {
    title: function (ctx) { var s = supplierOf(ctx); return s ? s.name : P.notfound.title(ctx); },
    render: renderDetail
  };

  return { FIELDS: FIELDS, rows: rows, contractsOf: contractsOf, detailData: detail, byYearTable: byYearTable, priceChart: priceChart,
    list: list, create: create, edit: edit, detail: detailPage };
});
