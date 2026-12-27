/*
 * The page "Real dates" (#/tenders/dates, TND-0032): the tender list with a column for the real date of each of the
 * nine phases, with the filters, the search, the sort and the pages of the list. Administrators and editors edit the
 * dates in the table (tender-dates.js); the others, and a folder open for reading only, see the same table.
 *
 *   dateRows(model, filters)   the rows: those of the list with real_<phase> and `cells`
 *   cellOf(tender, phase)      {value, late, note}: the real date ('' for none), whether it is after the planned one,
 *                              and the hover text, which says the planned date
 *   dates                      the page; its action 'dates-save' (called by tender-dates.js, with
 *                              {tender: {phase: {from, to}}}) answers {ok, n, reason, cells}: whether it was saved,
 *                              how many tenders were written, why it was refused, and every cell as it is now
 */
// @relation(TND-0032, scope=file)
// @relation(TND-0034, scope=file)
// @relation(UI-0009, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CM = root.CM || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router,
    node ? require('../table.js') : CM.table, node ? require('../../domain/list-sorting.js') : CM.listSorting,
    node ? require('../../domain/list-orders.js') : CM.listOrders, node ? require('../../domain/workflow.js') : CM.workflow,
    node ? require('../../domain/days.js') : CM.days, node ? require('../../services/tenders.js') : CM.services.tenders,
    node ? require('./tenders.js') : CM.parts.tenderList, function () { return root.CM && root.CM.tenderDates; });
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).pages = root.CM.pages || {})['tenders:dates'] = api.dates;
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, T, LS, LO, W, D, TS, TL, grid) {
  'use strict';

  var html = H.html, attr = H.attr;
  var COLUMNS = LO.TENDER_DATE_COLUMNS;

  // @relation(TND-0032, scope=function)
  function cellOf(t, k) {
    var p = (t.phases && t.phases[k]) || {}, real = p.real_on || '', due = p.due_on || '';
    var days = real && due ? D.number(real) - D.number(due) : 0;
    return { value: real, late: days > 0, note: (due ? 'Planned ' + due : 'No planned date') + (days > 0 ? ', done ' + days + (days === 1 ? ' day' : ' days') + ' late' : '') };
  }

  // @relation(TND-0032, scope=function)
  function dateRows(m, f) {
    return TL.selectRows(m, f).map(function (r) {
      var t = m.tender.get(r.id), row = Object.assign({}, r, { cells: {} });
      TS.PHASE_KEYS.forEach(function (k) { row.cells[k] = cellOf(t, k); row['real_' + k] = row.cells[k].value || null; });
      return row;
    });
  }

  // @relation(TND-0032, scope=function)
  // @relation(TND-0033, scope=function)
  function render(ctx) {
    var m = ctx.model, f = TL.filtersOf(m, ctx.route, COLUMNS), edit = ctx.can.edit;
    var ordered = T.order('tender-dates', dateRows(m, f), f.keys), paged = T.paginate(ordered, f.page);
    var h = T.headers(ctx.route, f.keys, COLUMNS, []);
    var row = function (t) {
      return html`<tr>
      <td class="nowrap row-link"><a href="${R.href('tenders:detail', { id: t.id })}">${t.ref_display || '(no id)'}</a></td>
      <td>${t.aka || t.description || ''}</td>
      <td><span class="badge ${t.group}">${W.label(t.state)}</span></td>
      ${TS.PHASE_KEYS.map(function (k) {
        var c = t.cells[k];
        return edit ? html`<td class="cell${c.late ? ' is-late' : ''}" id="${'real-' + t.id + '-' + k}" data-id="${t.id}" data-phase="${k}" data-value="${c.value}" title="${c.note}">${c.value}</td>`
          : html`<td class="nowrap${c.late ? ' is-late' : ''}" title="${c.note}">${c.value}</td>`;
      })}
    </tr>`;
    };
    return html`<p><a data-back href="${R.href('tenders:list')}">‹ Back</a></p>
<div class="page-head"><h1>Real dates of the tenders</h1></div>
${TL.filterForm(f, TL.optionsOf(m), R.href('tenders:dates'))}
<p class="muted">${ordered.length} tender${ordered.length === 1 ? '' : 's'} · the day each phase really ended; point at a date to see the planned one, red is after it${h[1] ? html` · <a href="${h[1]}">Clear sort</a>` : ''}</p>
${edit && paged.rows.length ? html`<p class="muted grid-help">Click a cell, or drag over several, and type, paste from a spreadsheet or press Delete. Enter saves and goes down, Tab goes right, Escape gives up; Ctrl/Cmd-Z undoes. Dates are 2026-11-16 or 16/11/2026; Ctrl-; is today.</p>` : ''}
<div class="dates-table"${attr('data-today', edit && ctx.today())}>${paged.rows.length ? T.table({ columns: h[0], rows: paged.rows, row: row, id: edit ? 'dates-grid' : '' }) : html`<p class="muted">No tenders match.</p>`}</div>
${edit ? html`<div id="dates-status" class="grid-status" role="status" aria-live="polite"></div>` : ''}
${T.pager(ctx.route, paged)}`;
  }

  // A change of the grid. Refused: ctx.run says why, and so does tender-dates.js, which shows the dates as they are.
  // @relation(TND-0034, scope=function)
  async function save(ctx, el, cells) {
    var reason = '';
    var ids = await ctx.run(async function (repo) {
      try { return await TS.set_real_dates(repo, ctx.actor, cells); } catch (e) { reason = e && e.message ? e.message : ''; throw e; }
    });
    var now = Object.create(null);
    ctx.repo.model.tenders.forEach(function (t) {
      now[t.id] = {};
      TS.PHASE_KEYS.forEach(function (k) { now[t.id][k] = cellOf(t, k); });
    });
    return { ok: !!ids, n: ids ? ids.length : 0, reason: ids ? '' : reason, cells: now };
  }

  var dates = {
    title: function () { return 'Real dates of the tenders'; },
    render: render,
    mount: function (view, ctx) { var g = grid(); return g ? g.mount(view, ctx) : null; },
    forms: { 'tender-filter': TL.filterSubmit },
    actions: { 'dates-save': save }
  };
  return { dates: dates, dateRows: dateRows, cellOf: cellOf };
});
