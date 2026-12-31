/*
 * The tender pages: the original's tenders/views.py tender_list, tender_detail, tender_create, tender_edit,
 * tender_state, tender_replan, tender_archive and tender_delete, drawn as its templates draw them (list.html,
 * _sort_header.html through ui/table.js, detail.html, _detail.html, form.html, _form_actions.html through ui/forms.js,
 * detail_mode.html through ui/detail-panel.js).
 *
 *   GROUPS                        the groups of the list: open, closed, archived, all
 *   filtersOf(model, route)       the filters the address asks for, cleaned as _filtered cleans them (TND-0008):
 *                                 {group, state, q, scope, type, keys, page}
 *   listRows(model)               a row per tender with the fields of the columns (list-orders.js)
 *   listData(model, route)        {filters, columns, clearSort, ordered, paged, count, total (null: no tender has a
 *                                 base price), options}
 *   statusGroup(tender)           'archived', 'closed' or 'open' (archived wins)
 *   detailData(model, id, today, editing)   {tender, title, state, group, description, nextStates, trail, type,
 *                                 focal, lots, contracts, phaseRows, gantt, planBase, journal}, or null for a tender
 *                                 that is gone
 *   formFields(model, tender)     the fields of TenderForm (main fields) with their choices; phaseFields() the nine
 *                                 phases' due and real dates
 *   formValues(tender)            what the form opens with
 *   reviewData(ctx, values)       what _plan_review.html shows for a bar's end dropped on the Gantt: {mode, phase,
 *                                 end, base, rows} or {…, error}
 *   list, create, edit, detail    the four pages (tenders:list, tenders:create, tenders:edit, tenders:detail)
 *
 * The workflow Gantt is drawn as the original draws it, with, for editors, the controls that edit the plan (Edit plan,
 * Push, Squeeze, the handles and the review box, M7): app/js/plan-edit.js, the original's script, moves the bars while
 * a handle is dragged and asks this page's action 'plan-preview' for the review (_plan_review.html), whose Apply is the
 * form 'plan-apply'. Its positions are numbers computed here, written by `place()`, which accepts nothing else, in a
 * style attribute or, for plan-edit.js, on an element (CM.parts.tenderPlan.place). The journal block, its forms and
 * actions are journal.js's (CM.parts.journal). Every value read from the folder goes through html`` (escaped); the
 * notes through the sanitiser.
 *
 * The sync with WABS (SYN-0012, SYN-0014; documentation/WABS Sync.md): the form's "Sync with WABS" group, shown when
 * the folder has a wabs-sync.toml or the tender has sync fields, with Choose… (the workflows and instances of the WABS
 * folder); and, only for a tender marked for sync, the page's WABS line with Sync, which shows the review in place
 * (kept per data folder and tender until Apply, Close or a new check) and Apply. A tender not marked is drawn as before.
 */
// @relation(TND-0001, scope=file)
// @relation(TND-0003, scope=file)
// @relation(TND-0004, scope=file)
// @relation(TND-0005, scope=file)
// @relation(TND-0006, scope=file)
// @relation(TND-0007, scope=file)
// @relation(TND-0008, scope=file)
// @relation(TND-0009, scope=file)
// @relation(TND-0010, scope=file)
// @relation(TND-0013, scope=file)
// @relation(TND-0015, scope=file)
// @relation(TND-0016, scope=file)
// @relation(TND-0017, scope=file)
// @relation(TND-0018, scope=file)
// @relation(TND-0019, scope=file)
// @relation(TND-0020, scope=file)
// @relation(TND-0021, scope=file)
// @relation(TND-0026, scope=file)
// @relation(TND-0027, scope=file)
// @relation(TND-0028, scope=file)
// @relation(UI-0005, scope=file)
// @relation(UI-0009, scope=file)
// @relation(UI-0010, scope=file)
// @relation(UI-0014, scope=file)
// @relation(UI-0016, scope=file)
// @relation(UI-0023, scope=file)
// @relation(SEC-0004, scope=file)
// @relation(SYN-0022, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CM = root.CM || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router,
    node ? require('../table.js') : CM.table, node ? require('../forms.js') : CM.forms,
    node ? require('../detail-panel.js') : CM.detailPanel, node ? require('../../domain/list-sorting.js') : CM.listSorting,
    node ? require('../../domain/list-orders.js') : CM.listOrders, node ? require('../../domain/names.js') : CM.names,
    node ? require('../../util.js') : CM.util, node ? require('../../domain/money.js') : CM.money,
    node ? require('../../domain/workflow.js') : CM.workflow, node ? require('../../domain/tender-gantt.js') : CM.tenderGantt,
    node ? require('../../domain/journal-links.js') : CM.journalLinks, node ? require('./shell-pages.js') : CM.pages,
    node ? require('../../services/tenders.js') : CM.services.tenders, node ? require('../../services/scopes.js') : CM.services.scopes,
    node ? require('./journal.js') : CM.parts.journalPage, node ? require('../../services/sync.js') : CM.services.sync,
    node ? require('../../domain/sync.js') : CM.sync, node ? require('../wabs-folder.js') : CM.wabsFolder,
    node ? require('../../domain/formats.js') : CM.formats, node ? require('./record-tasks.js') : CM.parts.recordTasks);
  if (node) module.exports = api;
  else {
    var pages = (root.CM = root.CM || {}).pages = root.CM.pages || {};
    pages['tenders:list'] = api.list;
    pages['tenders:create'] = api.create;
    pages['tenders:edit'] = api.edit;
    pages['tenders:detail'] = api.detail;
    (root.CM.parts = root.CM.parts || {}).tenderPlan = { place: api.place }; // for app/js/plan-edit.js
    root.CM.parts.tenderList = { filtersOf: api.filtersOf, selectRows: api.selectRows, optionsOf: api.optionsOf, filterForm: api.filterForm, filterSubmit: api.filterSubmit }; // for tender-dates.js
    root.CM.parts.tenderSync = { markedCount: api.markedCount, verdictText: api.verdictText, fieldLabel: api.fieldLabel, tenderOf: api.tenderOf, titleOf: api.titleOf,
      isEntry: api.isEntry, entriesHtml: api.entriesHtml, entriesPick: api.entriesPick, importedText: api.importedText }; // for tender-sync.js
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, T, F, DP, LS, LO, N, U, MONEY, W, G, J, P, TS, SC, JP, SS, SY, WF, FMT, TK) {
  'use strict';

  var html = H.html, attr = H.attr, raw = H.raw;
  var LIST = 'tenders:list';
  var GROUPS = [['open', 'Open'], ['closed', 'Closed'], ['archived', 'Archived'], ['all', 'All']];
  var STATE_CHOICES = Object.keys(W.STATES).map(function (k) { return [k, W.label(k)]; });
  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  var listHref = function () { return R.href(LIST); };
  var detailHref = function (id) { return R.href('tenders:detail', { id: id }); };
  var text = function (v) { return v === null || v === undefined ? '' : String(v); };
  var euro = function (v) { return MONEY.format_euro(v); };
  var tenderOf = function (m, id) { return typeof id === 'string' ? m.tender.get(id) || null : null; };
  var titleOf = function (t) { return J.tender_title(t); };
  var byId = function (a, b) { return U.compareIds(a.id, b.id); };
  var typeLabel = function (t) { return t.description ? t.code + ' - ' + t.description : t.code; }; // TenderType.__str__

  // Tender.status_group (TND-0008)
  // @relation(TND-0008, scope=function)
  function statusGroup(t) { return t.archived ? 'archived' : W.is_closed(t.state) ? 'closed' : 'open'; }

  /* ---------------- the view data (pure) ---------------- */

  // The rows of list.html: the tender with the annotations the columns sort by (tenders/sorting.py) and what the row shows.
  // @relation(TND-0008, scope=function)
  function listRows(m) {
    return m.tenders.map(function (t) {
      var sc = t.scope ? m.scope.get(t.scope) : null, ty = t.tender_type ? m.type.get(t.tender_type) : null;
      return { id: t.id, ref_display: LO.ref_display(t), internal_id: t.internal_id, reference: t.reference, aka: t.aka,
        description: t.description, scope: sc ? sc.id : null, scope__name: sc ? sc.name : null, tender_type: ty ? ty.id : null,
        tender_type__code: ty ? ty.code : null,
        state: t.state, state_rank: LO.state_rank(t.state), state_due: t.state_due || null, price_base: t.price_base,
        archived: t.archived, group: statusGroup(t), sync: !!t.sync };
    });
  }

  // _filtered: the group (an unknown one is "open"), the state (one that is no state is none), the words, the scope
  // (with its sub-scopes) and the type; an id that is no record filters nothing. The sort is in `keys`.
  // @relation(TND-0008, scope=function)
  // `columns`: those of another page over the same tenders (the grid of real dates, TND-0032).
  function filtersOf(m, route, columns) {
    var st = T.state(route, columns || LS.TENDER_COLUMNS), group = R.get(route.query, 'group'), state = R.get(route.query, 'state');
    if (!GROUPS.some(function (g) { return g[0] === group; })) group = 'open';
    if (!own(W.STATES, state)) state = '';
    var pick = function (name, map) { var id = R.get(route.query, name); return id !== '' && map.has(id) ? map.get(id) : null; };
    return { group: group, state: state, q: st.q, scope: pick('scope', m.scope), type: pick('type', m.type), keys: st.keys, page: st.page };
  }

  function matches(m, f, row, path) {
    if (f.group === 'open' && (row.archived || W.is_closed(row.state))) return false;
    if (f.group === 'closed' && (row.archived || !W.is_closed(row.state))) return false;
    if (f.group === 'archived' && !row.archived) return false;
    if (f.state && row.state !== f.state) return false;
    if (f.scope) {
      var t = typeof row.scope === 'string' ? m.tree.get(row.scope) : undefined;
      if (!t || t.path.indexOf(path) !== 0) return false;
    }
    if (f.type && row.tender_type !== f.type.id) return false;
    return true;
  }

  // The rows of the tenders the filters and the words let through, in no order yet.
  // @relation(TND-0008, scope=function)
  function selectRows(m, f) {
    var path = f.scope && m.tree.get(f.scope.id) ? m.tree.get(f.scope.id).path : '';
    var rows = listRows(m).filter(function (r) { return matches(m, f, r, path); });
    return T.search(rows, f.q, function (r) { return [r.internal_id, r.reference, r.aka, r.description, r.scope__name]; });
  }

  // The choices of the filter boxes: the scopes without sub-scopes in the order of the model, the types by code.
  function optionsOf(m) {
    var leaves = m.scopes.filter(function (s) { var t = m.tree.get(s.id); return t && t.isLeaf; })
      .sort(function (a, b) { return N.compare_database(a.name, b.name) || byId(a, b); });
    return { scopes: leaves, types: types(m) };
  }
  // TenderType's ordering, Lower("code"), then the id
  function types(m) { return m.types.slice().sort(function (a, b) { return N.compare_lower_database(a.code, b.code) || byId(a, b); }); }

  // tender_list: the rows in the order of the sort, the count and the total base price of the whole filtered list,
  // and the page asked for (50 a page; "all" up to 2000: table.js).
  // @relation(TND-0008, scope=function)
  function listData(m, route) {
    var f = filtersOf(m, route), ordered = T.order('tenders', selectRows(m, f), f.keys);
    var total = ordered.reduce(function (s, r) { return r.price_base === null || r.price_base === undefined ? s : (s || 0) + r.price_base; }, null);
    var h = T.headers(route, f.keys, LS.TENDER_COLUMNS, LS.TENDER_NUMERIC);
    // the first column shows the reference or, without one, the identifier: headed "Identifier" (TND-0008)
    var columns = h[0].map(function (c) { return c.key === 'reference' ? Object.assign({}, c, { label: 'Identifier' }) : c; });
    return { filters: f, columns: columns, clearSort: h[1], ordered: ordered, paged: T.paginate(ordered, f.page), count: ordered.length, total: total, options: optionsOf(m) };
  }

  // _scope_trail: the scope's levels from the top, each {id, name}
  function scopeTrail(m, t) {
    var node = t.scope ? m.tree.get(t.scope) : null;
    if (!node) return [];
    return node.ancestors.concat([t.scope]).map(function (id) { var s = m.scope.get(id); return { id: id, name: s ? s.name : id }; });
  }

  // _detail_context. `editing`: the person may edit, which leaves room after the end of the plan on the Gantt's axis
  // (gantt.build(editing=can_edit)), as the original does.
  // @relation(TND-0005, scope=function)
  // @relation(TND-0010, scope=function)
  // @relation(TND-0015, scope=function)
  // @relation(TND-0021, scope=function)
  // @relation(TND-0026, scope=function)
  function detailData(m, id, today, editing) {
    var t = tenderOf(m, id);
    if (!t) return null;
    var phases = t.phases || {}, pairs = {};
    TS.PHASE_KEYS.forEach(function (k) { var p = phases[k] || {}; pairs[k] = [p.due_on || null, p.real_on || null]; });
    var person = function (pid) { return pid ? m.person.get(pid) || null : null; };
    return {
      tender: t, title: titleOf(t), state: W.label(t.state), group: statusGroup(t), description: own(W.STATES, t.state) ? W.STATES[t.state][1] : '',
      nextStates: W.next_states(t.state).map(function (code) { return { code: code, label: W.label(code), description: W.STATES[code][1] }; }),
      trail: scopeTrail(m, t), type: t.tender_type ? m.type.get(t.tender_type) || null : null,
      focal: { np: person(t.focal_np), nac: person(t.focal_nac), umc: person(t.focal_umc) },
      // the lots of both files (a pair is stored by either tender); one whose file is not there is not shown
      lots: LO.order('tenders', m.refs.lots.list(t.id).map(function (x) { return m.tender.get(x); }).filter(Boolean), []),
      contracts: LO.order('contracts', m.refs.contractsOfTender.list(t.id).map(function (x) { return m.contract.get(x); }).filter(Boolean), []),
      phaseRows: TS.PHASE_KEYS.map(function (k) { return { key: k, label: W.PHASES[k], due: pairs[k][0], real: pairs[k][1] }; }),
      gantt: today ? G.build(pairs, today, !!editing) : null, planBase: TS.plan_base(t), journal: TS.journal_rows(m, t.id, today || null)
    };
  }

  /* ---------------- markup helpers ---------------- */

  // Django's |linebreaksbr over escaped text
  function linebreaks(value) {
    var out = [];
    text(value).split(/\r\n|\r|\n/).forEach(function (line, i) { if (i) out.push(raw('<br>')); out.push(line); });
    return html`${out}`;
  }

  // A float as Python's str() writes it (|stringformat:'s'): 12.5, 0.0, 100.0
  function pyFloat(n) { return Number.isInteger(n) ? n.toFixed(1) : String(n); }

  // The style attribute of a bar, a tick or a mark of the Gantt: only the positions the chart computed, as numbers;
  // anything else is a bug and throws (html.js refuses a value in a style attribute for this reason). With an element,
  // the same positions are set on it instead (plan-edit.js: the bars moved while a handle is dragged, in percent, and
  // the tip beside the handle, in pixels): the only style the application writes.
  // @relation(SEC-0004, scope=function)
  var POSITIONS = ['left', 'width', 'top'];
  function place(props, el, unit) {
    unit = unit === undefined ? '%' : unit;
    if (unit !== '%' && unit !== 'px') throw new Error('place: not a unit: ' + unit);
    var parts = Object.keys(props).map(function (k) {
      var v = props[k];
      if (POSITIONS.indexOf(k) < 0 || typeof v !== 'number' || !isFinite(v)) throw new Error('place: not a position: ' + k);
      return [k, pyFloat(v) + unit];
    });
    if (!el) return attr('style', parts.map(function (x) { return x[0] + ':' + x[1]; }).join(';'));
    parts.forEach(function (x) { el.style[x[0]] = x[1]; });
    return null;
  }

  /* ---------------- the list ---------------- */

  // The filter form of list.html. Submitting it is the page's own form (the sort is kept, the page is not).
  // `clear`: the address of the page without filters, when it is not the list.
  function filterForm(f, o, clear) {
    var opt = function (value, label, current) { return html`<option value="${value}"${attr('selected', current !== null && current !== undefined && String(current) === String(value))}>${label}</option>`; };
    return html`<form method="get" class="filters" data-form="tender-filter">
  <input type="search" name="q" value="${f.q}" placeholder="Search identifier, reference, name, description, scope" aria-label="Search">
  <select name="group" aria-label="Group">
    ${GROUPS.map(function (g) { return opt(g[0], g[1], f.group); })}
  </select>
  <select name="state" aria-label="State">
    <option value="">Any state</option>
    ${STATE_CHOICES.map(function (s) { return opt(s[0], s[1], f.state); })}
  </select>
  <select name="scope" aria-label="Scope">
    <option value="">Any scope</option>
    ${o.scopes.map(function (s) { return opt(s.id, s.name, f.scope && f.scope.id); })}
  </select>
  <select name="type" aria-label="Procedure type">
    <option value="">Any type</option>
    ${o.types.map(function (t) { return opt(t.id, t.code, f.type && f.type.id); })}
  </select>
  <button type="submit">Filter</button>
  <a href="${clear || listHref()}">Clear</a>
</form>`;
  }

  // The name; with a description too, it opens to show it (TND-0030). Without a name, the description stands for it.
  // @relation(TND-0030, scope=function)
  function nameHtml(t) {
    if (!t.aka || !(t.description || '').trim()) return t.aka || t.description || '';
    return html`<details class="name-more"><summary title="Show or hide the description">${t.aka}</summary><div class="muted">${linebreaks(t.description)}</div></details>`;
  }

  // The mark beside "Name" (TND-0031): open every description of the table, or close them all when all are open.
  // @relation(TND-0031, scope=function)
  function toggleDescriptions(ctx, button) {
    var all = Array.prototype.slice.call(button.closest('table').querySelectorAll('details.name-more'));
    var open = all.some(function (d) { return !d.open; });
    all.forEach(function (d) { d.open = open; });
    button.setAttribute('aria-expanded', String(open));
  }

  // The grid of real dates of the same tenders: the filters go along (TND-0032).
  // @relation(TND-0032, scope=function)
  function datesHref(f) {
    return R.href('tenders:dates', {}, { q: f.q, group: f.group === 'open' ? '' : f.group, state: f.state, scope: f.scope && f.scope.id, type: f.type && f.type.id });
  }

  // list.html
  // @relation(TND-0008, scope=function)
  // @relation(UI-0005, scope=function)
  // @relation(UI-0009, scope=function)
  function renderList(ctx) {
    var d = listData(ctx.model, ctx.route);
    var mark = html`<button type="button" class="name-all" data-action="toggle-descriptions" aria-expanded="false" title="Show or hide all descriptions" aria-label="Show or hide all descriptions"></button>`;
    var columns = d.paged.rows.some(function (r) { return r.aka && (r.description || '').trim(); })
      ? d.columns.map(function (c) { return c.key === 'name' ? Object.assign({}, c, { before: mark }) : c; }) : d.columns;
    var rowHtml = function (t) {
      return html`<tr>
      <td class="nowrap row-link"><a data-detail href="${detailHref(t.id)}">${t.ref_display || '(no id)'}</a>${t.sync ? html` <small class="muted sync-mark" title="Marked for sync with WABS" aria-label="Marked for sync with WABS">⇄</small>` : ''}</td>
      <td>${nameHtml(t)}</td>
      <td>${t.scope ? html`<a href="${R.href(LIST, {}, { group: 'all', scope: t.scope })}">${t.scope__name}</a>` : ''}</td>
      <td>${t.tender_type__code || ''}</td>
      <td><span class="badge ${t.group}">${W.label(t.state)}</span></td>
      <td class="nowrap">${t.state_due || ''}</td>
      <td class="num">${euro(t.price_base)}</td>
    </tr>`;
    };
    var main = html`${filterForm(d.filters, d.options)}

<p class="muted">${d.count} tender${d.count === 1 ? '' : 's'} · base price total <strong>${d.total === null ? '0,00 €' : euro(d.total)}</strong>${d.clearSort ? html` · <a href="${d.clearSort}">Clear sort</a>` : ''}</p>

${d.paged.rows.length ? T.table({ columns: columns, rows: d.paged.rows, row: rowHtml }) : html`<p class="muted">No tenders match.</p>`}

${T.pager(ctx.route, d.paged)}`;
    return html`<div class="page-head">
  <h1>Tenders</h1>
  <span class="actions-row">
    ${DP.switchHtml()}
    <a class="button" href="${datesHref(d.filters)}">Real dates</a>
    <a class="button" href="${R.href('tenders:types')}">Procedure types</a>${ctx.can.edit && markedCount(ctx.model) ? html`
    <a class="button" href="${R.href('tenders:sync')}">Sync with WABS</a>` : ''}
    ${ctx.can.edit ? html`<a class="button" href="${R.href('tenders:create')}">New tender</a>` : ''}
  </span>
</div>
${DP.layout(main)}`;
  }

  /* ---------------- the detail ---------------- */

  // The workflow Gantt of _detail.html: the summary, the Forecast switch (CSS only), for editors the box that edits
  // the plan (Edit plan, Push / Squeeze, the hint, the review box) and a handle at the end of each bar that can be
  // changed (TND-0016), the chart and the legend. plan-edit.js reads the chart from its data attributes.
  // @relation(TND-0015, scope=function)
  // @relation(TND-0016, scope=function)
  // @relation(TND-0017, scope=function)
  // @relation(TND-0020, scope=function)
  function ganttHtml(g, planBase, canEdit) {
    if (!g) return html`<p class="muted">The Gantt chart starts at the real date of the Go phase; set it (Edit, Workflow) to see it.</p>`;
    var row = function (r) {
      var handle = r.editable && canEdit && r.planned_bar;
      return html`<div class="gw-row gw-phase gw-${r.kind}" title="${r.tooltip}" data-phase="${r.key}" data-name="${r.name}" data-due="${r.planned_end || ''}" data-real="${r.actual_end || ''}"${attr('data-editable', !!(r.editable && canEdit))}>
      <div class="gw-label"><span class="gw-name">${r.name}</span>${r.bad_planned || r.bad_actual ? html`<span class="gw-flag" title="The end is before the start: interval not drawn">⚠</span>` : ''}${r.status ? html`<span class="gw-status">${r.status}</span>` : ''}</div>
      <div class="gw-track">
        ${r.planned_bar ? html`<div class="gw-bar gw-planned"${place({ left: r.planned_bar.left, width: r.planned_bar.width })}></div>` : ''}
        ${r.actual_bar ? html`<div class="gw-bar gw-actual gw-${r.kind}"${place({ left: r.actual_bar.left, width: r.actual_bar.width })}></div>` : ''}
        ${r.forecast_bar ? html`<div class="gw-bar gw-forecast"${place({ left: r.forecast_bar.left, width: r.forecast_bar.width })}></div>` : ''}
        ${handle ? html`<span class="gw-handle" tabindex="0" role="slider" aria-label="End of ${r.name}, ${r.planned_end}"${place({ left: r.planned_bar.end })}></span>` : ''}
        ${r.slip_left !== null && r.slip_left !== undefined && r.slip_text ? html`<span class="gw-slip"${place({ left: r.slip_left })}>${r.slip_text}</span>` : ''}
      </div>
    </div>`;
    };
    var mark = function (cls, mk) { return mk ? html`<div class="gw-milestone ${cls}"${place({ left: mk.left })} title="${mk.title}"></div>` : ''; };
    return html`<div class="gw">
  <div class="gw-summary">${g.facts.map(function (f) { return html`<span class="gw-fact ${f.kind}"><span class="gw-fact-label">${f.label}</span><span class="gw-fact-value">${f.value}</span></span>`; })}${g.forecast_end ? html`<label class="gw-forecast-switch" title="Replace what is missing by the planned phases, laid out from the today line"><input type="checkbox" class="gw-forecast-toggle" data-forecast-toggle> Forecast</label>` : ''}</div>
  ${canEdit ? html`<div class="gw-edit" data-plan-edit>
    <button type="button" class="gw-edit-toggle" data-plan-toggle aria-expanded="false">Edit plan</button>
    <span class="gw-modes" role="group" aria-label="Edit the plan" hidden>
      <button type="button" class="gw-mode is-on" data-plan-mode="push" aria-pressed="true" title="Drag the end of a bar: the bars after it move along, keeping their length">Push</button>
      <button type="button" class="gw-mode" data-plan-mode="squeeze" aria-pressed="false" title="Select a bar, then drag the end of the plan: that bar and the ones after it are scaled in proportion">Squeeze</button>
    </span>
    <span class="gw-edit-hint muted" data-plan-hint aria-live="polite"></span>
  </div>
  <div id="plan-review" class="gw-review-box" aria-live="polite"></div>` : ''}
  <div class="gw-chart" data-t0="${g.t0}" data-days="${g.days}" data-go="${g.go_date}" data-base="${planBase}">
    <div class="gw-grid">
      ${g.ticks.map(function (t) { return html`<div class="gw-tick${t.year ? ' gw-tick-year' : ''}"${place({ left: t.left })}></div>`; })}
      <div class="gw-today"${place({ left: g.today.left })} title="${g.today.title}"></div>
    </div>
    <div class="gw-row gw-header"><div class="gw-label"></div><div class="gw-track">
      ${g.ticks.map(function (t) { return html`<span class="gw-tick-label${t.year ? ' gw-tick-year' : ''}"${place({ left: t.left })}>${t.label}</span>`; })}
    </div></div>
    <div class="gw-row gw-mark-row"><div class="gw-label"><span class="gw-name">Go</span></div><div class="gw-track">
      ${mark('gw-go', g.go)}</div></div>
    ${g.rows.map(row)}
    ${g.planned_end || g.actual_end || g.forecast_end ? html`<div class="gw-row gw-mark-row"><div class="gw-label"><span class="gw-name">End</span></div><div class="gw-track">
      ${mark('gw-end-planned', g.planned_end)}
      ${g.actual_end ? '' : mark('gw-end-forecast', g.forecast_end)}
      ${mark('gw-end-actual', g.actual_end)}
    </div></div>` : ''}
  </div>
  <div class="gw-legend">
    <span class="gw-legend-item"><span class="gw-swatch gw-planned"></span>Planned</span>
    <span class="gw-legend-item"><span class="gw-swatch gw-actual gw-ok"></span>Done on time</span>
    <span class="gw-legend-item"><span class="gw-swatch gw-actual gw-late"></span>Done late</span>
    <span class="gw-legend-item"><span class="gw-swatch gw-actual gw-running"></span>Running</span>
    <span class="gw-legend-item"><span class="gw-swatch gw-actual gw-overdue"></span>Running, past its due date</span>
    ${g.forecast_end ? html`<span class="gw-legend-item gw-forecast-legend"><span class="gw-swatch gw-forecast"></span>Forecast</span>` : ''}
  </div>
</div>`;
  }

  // _plan_review.html: the reason a move is refused, the window "You are updating base plan." whose Apply sends the move
  // again (the form 'plan-apply'), or "Nothing changes" (TND-0018).
  // @relation(TND-0018, scope=function)
  function reviewHtml(r) {
    if (r.error) return html`<p class="msg error">${r.error}</p>`;
    if (r.rows.length) {
      return html`<dialog class="gw-modal" data-plan-modal aria-labelledby="plan-modal-title">
  <form method="post" data-form="plan-apply">
    <input type="hidden" name="mode" value="${r.mode}"><input type="hidden" name="phase" value="${r.phase}">
    <input type="hidden" name="end" value="${r.end}"><input type="hidden" name="base" value="${r.base}">
    <p id="plan-modal-title">You are updating base plan.</p>
    <div class="gw-modal-actions">
      <button type="submit">Apply</button>
      <button type="button" data-plan-cancel>Cancel</button>
    </div>
  </form>
</dialog>`;
    }
    return html`<p class="muted">Nothing changes: the dates are the same. <button type="button" data-plan-cancel>Close</button></p>`;
  }

  // A focal point: the reference, the name as its hover text (TND-0021)
  // @relation(TND-0021, scope=function)
  function focalHtml(p) { return p ? html`<span class="focal" title="${p.name}">${p.ref}</span>` : '—'; }

  // _detail.html (inside <div id="detail-body">): all of it, as the page and as the body of the side panel.
  // @relation(TND-0005, scope=function)
  // @relation(TND-0007, scope=function)
  // @relation(TND-0009, scope=function)
  // @relation(TND-0027, scope=function)
  function detailBody(ctx, d) {
    var t = d.tender;
    var links = function (list, href, label) { return list.length ? H.join(list.map(function (x) { return html`<a href="${href(x.id)}">${label(x)}</a>`; }), ', ') : '—'; };
    return html`<div id="detail-body">
<div class="page-head">
  <h1>${d.title} <span class="badge ${d.group}">${d.state}</span></h1>
  ${ctx.can.edit ? html`<span class="actions-row">
    <a class="button" href="${R.href('tenders:edit', { id: t.id })}">Edit</a>
    <form method="post" class="inline" data-form="archive"><input type="hidden" name="archived" value="${t.archived ? '0' : '1'}"><button type="submit">${t.archived ? 'Restore' : 'Archive'}</button></form>
    ${ctx.can.admin ? html`<form method="post" class="inline" data-form="delete" data-confirm="${TK.question(ctx, 'tender', t.id, 'Delete this tender?')}"><button type="submit" class="danger">Delete</button></form>` : ''}
  </span>` : ''}
</div>
<p class="muted">${d.description}</p>

${ctx.can.edit ? html`<div class="workflow-box">
  <form method="post" class="row" data-form="state">
    <label for="to-state">Change state</label>
    ${d.nextStates.length ? html`<select name="to" id="to-state">${d.nextStates.map(function (s) { return html`<option value="${s.code}" title="${s.description}">${s.label}</option>`; })}</select>
      <button type="submit">Change</button>` : html`<span class="muted">No further state: the tender is closed.</span>`}
  </form>
  <form method="post" class="inline" data-form="replan" data-confirm="Replan the due dates from the real Go date and the procedure type? The existing due dates are replaced.">
    <button type="submit" title="Due date of each phase = real Go date + the procedure type's offset">Replan due dates</button>
  </form>
</div>` : ''}

<dl class="facts">
  <dt>Identifier</dt><dd>${t.internal_id || '—'}</dd>
  <dt>Reference</dt><dd>${t.reference || '— (not numbered yet)'}</dd>
  <dt>Description</dt><dd>${linebreaks(t.description || '—')}</dd>
  <dt>Scope</dt>
  <dd>${d.trail.length ? d.trail.map(function (s) { return html`/<a href="${R.href(LIST, {}, { group: 'all', scope: s.id })}">${s.name}</a>`; }) : '—'}</dd>
  <dt>Procedure type</dt><dd>${d.type ? typeLabel(d.type) : '—'}</dd>
  <dt>Base price</dt><dd>${euro(t.price_base) || '—'}</dd>
  <dt>Completion due</dt><dd>${t.state_due || '—'}</dd>
  <dt>Focal points</dt><dd>NP: ${focalHtml(d.focal.np)} · NAC: ${focalHtml(d.focal.nac)} · UMC: ${focalHtml(d.focal.umc)}</dd>
  <dt>Lots</dt>
  <dd>${links(d.lots, detailHref, titleOf)}</dd>
  <dt>Contracts</dt>
  <dd>${links(d.contracts, function (id) { return R.href('contracts:detail', { id: id }); }, J.contract_title)}</dd>
  ${t.sync ? syncFact(ctx, t) : ''}<dt>Notes</dt><dd>${linebreaks(t.notes || '—')}</dd>
</dl>
${t.sync ? html`<div id="wabs-review" aria-live="polite">${canSync(ctx) && reviewOf(ctx, t.id) ? syncReviewHtml(ctx, t, reviewOf(ctx, t.id)) : ''}</div>
` : ''}
${JP.section(ctx, 'tender', t, d.journal, JP.journalLookup(ctx.model))}

${TK.section(ctx, 'tender', t)}<h2>Workflow</h2>
${ganttHtml(d.gantt, d.planBase, ctx.can.edit)}
<details class="collapsible" id="dates">
<summary><h3>Due and real dates</h3></summary>
<table class="data">
  <thead><tr><th>Phase</th><th>Due</th><th>Real</th></tr></thead>
  <tbody>${d.phaseRows.map(function (p) { return html`<tr><td>${p.label}</td><td class="nowrap">${p.due || ''}</td><td class="nowrap">${p.real || ''}</td></tr>`; })}</tbody>
</table>
</details>
</div>`;
  }

  // detail.html: "‹ Back" and the body; in the side panel the shell adds the panel's bar and the body is all there is.
  // @relation(TND-0029, scope=function)
  function renderDetail(ctx) {
    var d = detailData(ctx.model, ctx.route.params.id, ctx.today ? ctx.today() : null, ctx.can.edit);
    if (!d) return P.notfound.render(ctx);
    return ctx.panel ? detailBody(ctx, d) : html`<p><a data-back href="${listHref()}">‹ Back</a></p>
${detailBody(ctx, d)}`;
  }

  /* ---------------- the form ---------------- */

  // TenderForm's main fields in the order of Meta.fields, with the model's labels and help texts, each choice limited
  // to what is in the folder: the scopes without sub-scopes by their whole location (SCP-0014), the types by code,
  // the people by reference, the other tenders in the order of the model; the state only when creating.
  // @relation(TND-0009, scope=function)
  // A link the tender holds that is not among the choices is offered too, chosen (STO-0040).
  // @relation(STO-0040, scope=function)
  function formFields(m, t) {
    var option = function (id, label) { return { value: id, label: label }; };
    var people = m.people.slice().sort(function (a, b) { return N.compare_lower_database(a.ref, b.ref) || byId(a, b); })
      .map(function (p) { return option(p.id, J.person_label(p)); });
    var others = LO.order('tenders', m.tenders.filter(function (x) { return !t || x.id !== t.id; }), []);
    var keep = function (options, k, labelOf) { return t ? F.keepStored(options, t[k], labelOf) : options; };
    var scopeLabel = function (id) { return m.tree.has(id) ? SC.name_path(m, id) + ' (has sub-scopes)' : null; };
    var tenderLabel = function (id) { var x = m.tender.get(id); return x ? titleOf(x) : null; };
    var fields = [
      { name: 'internal_id', label: 'Internal id', max: 60, help: 'Our own identifier, e.g. DSCI-2026-015' },
      { name: 'reference', label: 'Reference', max: 80, help: 'Official reference, e.g. 159/UMC/2018; empty until numbered' },
      { name: 'aka', label: 'Short name', max: 300 },
      { name: 'description', label: 'Description', type: 'textarea', rows: 2 },
      { name: 'scope', label: 'Scope', type: 'select', options: keep(SC.leaf_choices(m).map(function (x) { return option(x[0], x[1]); }), 'scope', scopeLabel) },
      { name: 'tender_type', label: 'Procedure type', type: 'select', options: keep(types(m).map(function (x) { return option(x.id, typeLabel(x)); }), 'tender_type') },
      { name: 'price_base', label: 'Base price (EUR)', help: 'e.g. 10.000,50' },
      { name: 'state', label: 'State', type: 'select', required: true, options: STATE_CHOICES.map(function (s) { return option(s[0], s[1]); }) },
      { name: 'state_due', label: 'Completion due', type: 'dateinput' },
      { name: 'focal_np', label: 'Focal point NP', type: 'select', options: keep(people, 'focal_np') },
      { name: 'focal_nac', label: 'Focal point NAC', type: 'select', options: keep(people, 'focal_nac') },
      { name: 'focal_umc', label: 'Focal point UMC', type: 'select', options: keep(people, 'focal_umc') },
      { name: 'lots', label: 'Lots of the same procedure', type: 'multiselect', options: keep(others.map(function (x) { return option(x.id, titleOf(x)); }), 'lots', tenderLabel) },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 3 },
      { name: 'archived', label: 'Archived', type: 'checkbox' }
    ].filter(function (f) { return !t || f.name !== 'state'; }); // the state of a tender changes only through the workflow
    return fields.map(function (f) { return Object.assign({ helpClass: 'muted' }, f); });
  }

  // The nine phases' due and real dates (form.phase_fields): [label, due name, real name]
  // @relation(TND-0004, scope=function)
  function phaseFields() { return TS.PHASE_KEYS.map(function (k) { return [W.PHASES[k], 'due_' + k, 'real_' + k]; }); }
  // The names of the fields the form shows (errors.leftOver: a message of any other becomes a message of the page)
  var MAIN_NAMES = ['internal_id', 'reference', 'aka', 'description', 'scope', 'tender_type', 'price_base', 'state', 'state_due',
    'focal_np', 'focal_nac', 'focal_umc', 'lots', 'notes', 'archived'];
  function fieldNames(creating) {
    return MAIN_NAMES.filter(function (n) { return creating || n !== 'state'; }).concat(SYNC_NAMES)
      .concat([].concat.apply([], phaseFields().map(function (p) { return [p[1], p[2]]; })));
  }

  // What the form opens with: the tender as stored (the base price as euros, the links as ids, the lots of both
  // files), or, for a new one, the initial state Lead.
  // @relation(TND-0026, scope=function)
  // @relation(STO-0040, scope=function)
  function formValues(m, t) {
    if (!t) return { state: W.INITIAL_STATE };
    var v = { internal_id: t.internal_id, reference: t.reference, aka: t.aka, description: t.description, scope: t.scope || '',
      tender_type: t.tender_type || '', price_base: euro(t.price_base), state_due: t.state_due || '', focal_np: t.focal_np || '',
      focal_nac: t.focal_nac || '', focal_umc: t.focal_umc || '', notes: t.notes, archived: t.archived,
      // and those its own file stores that are not in the folder, offered as not found (STO-0040)
      lots: m.refs.lots.list(t.id).concat((t.lots || []).filter(function (x) { return !m.tender.has(x); })) };
    TS.PHASE_KEYS.forEach(function (k) { var p = (t.phases || {})[k] || {}; v['due_' + k] = p.due_on || ''; v['real_' + k] = p.real_on || ''; });
    v.sync = !!t.sync;
    v.sync_workflow = t.sync_workflow || '';
    v.sync_instance = t.sync_instance || '';
    return v;
  }

  // form.html: the main fields, then "Workflow" with the nine phases' due and real dates, in the same form
  // @relation(TND-0004, scope=function)
  // @relation(TND-0009, scope=function)
  // @relation(UI-0010, scope=function)
  function renderForm(ctx, t) {
    var refused = ctx.form && ctx.form.name === 'tender' ? ctx.form : null;
    var values = refused ? refused.values : formValues(ctx.model, t), errors = refused ? refused.errors : {};
    var val = function (name) { return own(values, name) ? values[name] : ''; };
    var errs = function (name) { return (own(errors, name) ? errors[name] : []).map(function (e) { return html`<span class="field-error">${e}</span>`; }); };
    var dateBox = function (name) { return html`<input type="date" name="${name}" value="${text(val(name))}" id="id_${name}">`; };
    return html`<p><a data-back href="${t ? detailHref(t.id) : listHref()}">‹ Back</a></p>
<h1>${t ? 'Edit ' + titleOf(t) : 'New tender'}</h1>
<form method="post" class="stack" id="record-form" data-form="tender">
  ${formFields(ctx.model, t).map(function (f) { return F.field(f, val(f.name), errors); })}${syncShown(ctx.model, t) ? syncGroup(ctx, val, errors) : ''}
  <h2>Workflow</h2>
  <table class="data phases-form">
    <thead><tr><th>Phase</th><th>Due</th><th>Real</th></tr></thead>
    <tbody>
    ${phaseFields().map(function (p) { return html`<tr><td>${p[0]}</td><td>${dateBox(p[1])}${errs(p[1])}</td><td>${dateBox(p[2])}${errs(p[2])}</td></tr>`; })}
    </tbody>
  </table>
</form>
${F.actions({ canDelete: !!t && ctx.can.admin, deleteMessage: TK.question(ctx, 'tender', t && t.id, 'Delete this tender?') })}`;
  }

  /* ---------------- the sync with WABS (SYN-0012, SYN-0014) ---------------- */

  var SYNC_NAMES = ['sync', 'sync_workflow', 'sync_instance'];
  var CHOICES_MAX = 500; // instances listed by Choose…

  // Whether the form shows "Sync with WABS": the folder has a binding file (read or not), or the tender has sync fields.
  // A folder without sync and its tenders keep the form they had.
  // @relation(SYN-0012, scope=function)
  function syncShown(m, t) {
    return !!(m.sync && (m.sync.present || m.sync.unread)) || !!(t && (t.sync || t.sync_workflow || t.sync_instance));
  }

  // Whether this person can use the WABS folder here: an editor, a folder that can be written, a WABS folder to be had.
  function canSync(ctx) { return !!(ctx.can && ctx.can.edit) && WF.available(ctx); }

  // @relation(SYN-0012, scope=function)
  function syncGroup(ctx, val, errors) {
    return html`
  <h2>Sync with WABS</h2>
  ${F.field({ name: 'sync', label: 'Sync with WABS', type: 'checkbox', help: 'The real dates bound in wabs-sync.toml come from the WABS instance, after a review', helpClass: 'muted' }, val('sync'), errors)}
  ${canSync(ctx) ? html`<p><button type="button" data-action="wabs-choose">Choose…</button> <span class="muted">from the WABS folder</span></p>
  <div id="wabs-choices" aria-live="polite"></div>` : ''}
  ${F.field({ name: 'sync_workflow', label: 'WABS workflow', max: 200, help: 'The workflow id, e.g. cprev-template', helpClass: 'muted' }, val('sync_workflow'), errors)}
  ${F.field({ name: 'sync_instance', label: 'WABS instance', max: 200, help: 'The instance id, e.g. 2026-01-05-outsystems-lote-1', helpClass: 'muted' }, val('sync_instance'), errors)}
  `;
  }

  // What Choose… lists: each workflow with its instances, each a button that fills the two fields.
  // @relation(SYN-0012, scope=function)
  function choicesHtml(c) {
    if (!c.workflows.length && !c.more && !c.unsearched) return html`<p class="muted">The WABS folder has no workflow with instances (instances/&lt;workflow&gt;/).</p>`;
    return html`${c.workflows.map(function (w) {
      return html`<p><strong>${w.workflow}</strong>${w.bound ? '' : html` <span class="muted">(wabs-sync.toml binds nothing of it)</span>`}</p>
${w.error ? html`<p class="msg error">${w.error}</p>` : w.items.length ? html`<ul class="wabs-choices">${w.items.map(function (x) {
        return html`<li><button type="button" class="link" data-action="wabs-pick" data-workflow="${w.workflow}" data-instance="${x.id}">${x.folder.length ? x.folder.join('/') + '/' : ''}${x.id}</button></li>`;
      })}</ul>` : html`<p class="muted">No instance.</p>`}`;
    })}${c.more || c.unsearched ? html`<p class="muted">${c.unsearched ? 'More workflows (' + c.unsearched + ') and their instances' : c.more + ' more'} not listed: type the instance id.</p>` : ''}`;
  }

  // The reviews shown, per data folder and tender, until Apply, Close or the next check.
  var reviews = new Map();
  var reviewKey = function (ctx, id) { return String(ctx.folderKey) + '\u0000' + id; };
  function reviewOf(ctx, id) { return reviews.get(reviewKey(ctx, id)) || null; }

  // The WABS line of a tender marked for sync: the instance's title as a link to it in WABS (when wabs-sync.toml gives
  // a safe address), when it was last synced, and Sync for editors.
  // @relation(SYN-0014, scope=function)
  function syncFact(ctx, t) {
    var label = t.sync_title || (t.sync_workflow + ' / ' + t.sync_instance);
    var link = SY.instanceLink(ctx.model.sync ? ctx.model.sync.url : '', t.sync_workflow, t.sync_instance);
    return html`<dt>WABS</dt><dd>${link ? html`<a href="${link}" target="_blank" rel="noopener noreferrer" title="Opens ${link}">${label}</a>` : label} <span class="muted">· ${t.synced_at ? 'last synced ' + FMT.datetime(t.synced_at, ctx.model.timeZone) : 'never synced'}</span>${canSync(ctx) ? html` <button type="button" data-action="wabs-sync">Sync</button>` : ''}</dd>
  `;
  }

  // The tenders marked for sync and not archived: what the page "Sync with WABS" checks (SYN-0015).
  function markedCount(m) { return m.tenders.filter(function (t) { return t.sync && !t.archived; }).length; }

  var VERDICT = { 'in-sync': 'In sync', 'edited-here': 'Changed here; stays as it is', update: 'Takes the WABS date', conflict: 'Changed in both: choose' };
  var fieldLabel = function (r) { return r.phase && own(W.PHASES, r.phase) ? W.PHASES[r.phase] + ' (real date)' : r.to; };

  // The entries of WABS's journal in a review (SYN-0022): a table below the dates, a ticked box each. `prefix` starts the
  // names of the boxes; an unticked one is not imported and is offered again by the next check.
  var isEntry = function (r) { return r.kind === 'journal'; };
  // @relation(SYN-0022, scope=function)
  function entriesHtml(e, prefix) {
    var rows = e.rows.filter(isEntry);
    if (!rows.length) return '';
    return html`<table class="data sync-entries">
  <caption>Journal entries from WABS (${rows.length})</caption>
  <thead><tr><th>Import</th><th>Date</th><th>Activity</th><th>Author</th><th>Description</th></tr></thead>
  <tbody>${rows.map(function (r) {
    return html`<tr><td><input type="checkbox" name="${prefix + r.id}" checked aria-label="Import: ${r.wabs}"></td><td class="nowrap">${r.date}</td><td>${r.element}</td><td>${r.by_name || '—'}</td>
      <td>${r.wabs}${r.body ? html`<details><summary>Notes</summary><div class="journal-body">${linebreaks(r.body)}</div></details>` : ''}</td></tr>`;
  })}</tbody>
</table>`;
  }
  // The ids of the entries whose box is ticked in the values of the form.
  function entriesPick(e, values, prefix) {
    return e.rows.filter(function (r) { return isEntry(r) && own(values || {}, prefix + r.id); }).map(function (r) { return r.id; });
  }
  // What the message after Apply adds: how many entries came, over the picks that were written; '' for none.
  function importedText(picks, written) {
    var n = picks.reduce(function (sum, p) { return sum + (written.indexOf(p.id) >= 0 ? p.journal.length : 0); }, 0);
    return n ? ' ' + n + ' journal entr' + (n === 1 ? 'y' : 'ies') + ' imported.' : '';
  }

  // The review of one tender (SYN-0014): why it can't be compared, or a row per bound field with the WABS value, the
  // tender's, the one of the last sync and the verdict; a choice for each conflict; Apply when something would change.
  // @relation(SYN-0014, scope=function)
  function syncReviewHtml(ctx, t, rev) {
    var e = rev.tenders[0];
    var foot = html`<button type="button" data-action="wabs-close">${e && e.status !== 'failed' && e.writes ? 'Cancel' : 'Close'}</button> <button type="button" data-action="wabs-other">Use another WABS folder…</button>`;
    if (!e || e.status === 'failed') return html`<div class="sync-review"><h3>Sync with WABS</h3><p class="msg error">${e ? e.reason : 'Nothing was checked.'}</p><p>${foot}</p></div>`;
    var row = function (r) {
      return html`<tr><td>${fieldLabel(r)}</td><td class="nowrap">${r.wabs || '—'}</td><td class="nowrap">${r.tender || '—'}</td><td class="nowrap">${r.synced || '—'}</td>
      <td>${own(VERDICT, r.verdict) ? VERDICT[r.verdict] : r.verdict}${r.verdict === 'conflict' ? html`
        <label><input type="radio" name="c:${r.to}" value="wabs" required> WABS</label> <label><input type="radio" name="c:${r.to}" value="keep" required> Keep this tender's</label>` : ''}</td></tr>`;
    };
    var dates = e.rows.filter(function (r) { return !isEntry(r); });
    // a workflow may have only its journal bound: then there is no table of dates
    var table = html`${dates.length ? html`<table class="data">
  <thead><tr><th>Field</th><th>WABS</th><th>This tender</th><th>Last sync</th><th></th></tr></thead>
  <tbody>${dates.map(row)}</tbody>
</table>` : ''}${entriesHtml(e, 'j:')}`;
    var head = html`<h3>Sync with WABS: ${e.title || e.instance}</h3><p class="muted">${e.path} · checked ${FMT.datetime(rev.at, ctx.model.timeZone)}</p>`;
    if (!e.writes) return html`<div class="sync-review">${head}${table}<p class="muted">In sync with WABS: nothing to change.</p><p>${foot}</p></div>`;
    return html`<div class="sync-review">${head}<form method="post" data-form="wabs-apply">
${table}
<p><button type="submit">Apply</button> ${foot}</p>
</form></div>`;
  }

  // The WABS folder for an action, from the click that asked for it; null when the person closed the chooser or it
  // can't be had (said).
  async function wabsOf(ctx, opts) {
    try { return await WF.get(ctx, opts); } catch (e) {
      if (e && e.name === 'AbortError') return null;
      ctx.say('The WABS folder could not be opened: ' + (e && e.message ? e.message : String(e)), 'error');
      return null;
    }
  }

  // Choose…: the workflows and instances of the WABS folder, in the form.
  // @relation(SYN-0012, scope=function)
  async function syncChoose(ctx, el) {
    if (!canSync(ctx) || ctx.readOnly) return;
    var wabs = await wabsOf(ctx);
    if (!wabs) return;
    var box = el && el.ownerDocument ? el.ownerDocument.getElementById('wabs-choices') : null;
    var c = await ctx.run(function () { return SS.choices(ctx.model, wabs, CHOICES_MAX); });
    if (c && box) H.put(box, choicesHtml(c));
  }

  // A choice: the two fields take it, and the tender is marked.
  function syncPick(ctx, el) {
    var form = el.closest('form');
    if (!form) return;
    form.querySelector('[name="sync_workflow"]').value = el.getAttribute('data-workflow');
    form.querySelector('[name="sync_instance"]').value = el.getAttribute('data-instance');
    form.querySelector('[name="sync"]').checked = true;
    var box = form.querySelector('#wabs-choices');
    if (box) H.put(box, html``);
  }

  // Sync: the review of this tender, shown in place (nothing is written).
  // @relation(SYN-0014, scope=function)
  async function syncCheck(ctx, el, ev, opts) {
    if (!canSync(ctx)) return;
    var id = ctx.route.params.id, wabs = await wabsOf(ctx, opts);
    if (!wabs) return;
    var rev = await ctx.run(function (repo) { return SS.check(repo, wabs, [id]); });
    if (!rev) return;
    reviews.set(reviewKey(ctx, id), rev);
    ctx.render();
  }
  function syncOther(ctx, el, ev) { return syncCheck(ctx, el, ev, { choose: true }); }
  function syncClose(ctx) { reviews.delete(reviewKey(ctx, ctx.route.params.id)); ctx.render(); }

  // Apply: what the review shows, with the choices of the conflicts; the review goes, whatever happens (a refused one
  // is checked again).
  // @relation(SYN-0014, scope=function)
  async function syncApply(ctx, values) {
    var id = ctx.route.params.id, key = reviewKey(ctx, id), rev = reviews.get(key);
    if (!rev) { ctx.render(); return; }
    var wabs = await wabsOf(ctx);
    if (!wabs) return;
    var choices = {}, entry = rev.tenders[0], pick = { id: id, choices: choices, journal: entry ? entriesPick(entry, values, 'j:') : [] };
    (rev.tenders[0] ? rev.tenders[0].rows : []).forEach(function (r) {
      if (r.verdict === 'conflict' && own(values || {}, 'c:' + r.to)) choices[r.to] = values['c:' + r.to];
    });
    reviews.delete(key);
    var out = await ctx.run(function (repo) { return SS.apply(repo, wabs, ctx.actor, rev, [pick]); });
    var t = tenderOf(ctx.repo ? ctx.repo.model : ctx.model, id), name = t ? titleOf(t) : id;
    var left = entry && entry.rows.filter(isEntry).length > pick.journal.length;
    if (out) {
      ctx.done(out.written.length ? "Synced '" + name + "' with WABS." + importedText([pick], out.written)
        : left ? "Nothing changed in '" + name + "': no journal entry was ticked." : "Nothing to change: '" + name + "' is in sync with WABS.");
    }
    else ctx.render();
  }

  var SYNC_ACTIONS = { 'wabs-sync': syncCheck, 'wabs-other': syncOther, 'wabs-close': syncClose };
  var CHOOSE_ACTIONS = { 'wabs-choose': syncChoose, 'wabs-pick': syncPick };

  /* ---------------- the actions ---------------- */

  var stay = JP.stay; // drawn again in place, the side panel and the Journal open again (UI-0016)

  // Saved: "Saved '<title>'." and the tender's page, as the original redirects.
  // @relation(TND-0009, scope=function)
  async function save(ctx, values) {
    var id = ctx.route.params.id || null;
    var saved = await ctx.run(function (repo) { return TS.save_tender(repo, ctx.actor, id, values); },
      { form: 'tender', values: values, fields: fieldNames(!id) });
    if (saved) ctx.done("Saved '" + titleOf(saved) + "'.", detailHref(saved.id));
  }

  // tender_state: "'<title>' is now <state>." and the tender's page (the original redirects, also from the side
  // panel); a move that is not allowed is the service's message.
  // @relation(TND-0005, scope=function)
  // @relation(TND-0027, scope=function)
  async function changeState(ctx, values) {
    var id = ctx.route.params.id;
    var t = await ctx.run(function (repo) { return TS.change_state(repo, ctx.actor, id, values.to === undefined ? '' : values.to); });
    if (t) ctx.done("'" + titleOf(t) + "' is now " + W.label(t.state) + '.', detailHref(t.id));
  }

  // tender_replan, in place: "Replanned: N due date(s) set.", or the reason it is refused, with the detail drawn again
  // as the folder is now (the service reads it again first), as the original's HTMX answer replaces it (TND-0007).
  // @relation(TND-0007, scope=function)
  async function replan(ctx) {
    var id = ctx.route.params.id;
    var n = await ctx.run(function (repo) { return TS.replan(repo, ctx.actor, id); });
    stay(ctx, n ? 'Replanned: ' + n + ' due date' + (n !== 1 ? 's' : '') + ' set.' : null);
  }

  // What tender_plan_preview gives _plan_review.html for a move sent by plan-edit.js (or Apply's boxes): the values as
  // sent (`base` "" when not sent), and the changes plan_preview lists, or the reason it refuses them; a role that may
  // not edit is refused as the original's 403 is (TND-0018).
  // @relation(TND-0018, scope=function)
  function reviewData(ctx, values) {
    var v = values || {}, str = function (k) { return v[k] === undefined || v[k] === null ? '' : String(v[k]); };
    var base = v.base === undefined || v.base === null ? null : String(v.base);
    var out = { mode: str('mode'), phase: str('phase'), end: str('end'), base: base || '' };
    if (!ctx.can.edit) return Object.assign(out, { error: 'Only an editor or an administrator can do this.' });
    try {
      out.rows = TS.plan_preview(ctx.model, ctx.route.params.id, out.mode, out.phase, out.end, base);
    } catch (e) {
      if (!e || (e.name !== 'TendersError' && e.name !== 'NotFound')) throw e;
      out.error = e.message;
    }
    return out;
  }

  // tender_plan_preview: the review that plan-edit.js puts in #plan-review when a bar's end is dropped; nothing is
  // saved (TND-0018). An action called by the script (main.js's shell.invoke), not by a click.
  // @relation(TND-0018, scope=function)
  function planPreview(ctx, el, values) { return reviewHtml(reviewData(ctx, values)); }

  // tender_plan_apply: Apply in the review. "Due dates replaced: N changed." and the tender's page, as the original
  // redirects (also from the side panel); a refusal is said and the chart drawn again as it was (TND-0018).
  // @relation(TND-0018, scope=function)
  async function applyPlan(ctx, values, form) {
    var id = ctx.route.params.id, v = values || {};
    var modal = form && form.closest ? form.closest('dialog') : null;
    if (modal && modal.open && modal.close) modal.close();
    var n = await ctx.run(function (repo) {
      return TS.apply_plan(repo, ctx.actor, id, v.mode === undefined ? '' : v.mode, v.phase === undefined ? '' : v.phase,
        v.end === undefined ? '' : v.end, v.base === undefined ? null : v.base);
    });
    if (n) ctx.done('Due dates replaced: ' + n + ' changed.', detailHref(id));
    else stay(ctx, null);
  }

  // Archived or Restored '<title>'. (any value but "1" restores); in place.
  // @relation(TND-0009, scope=function)
  // @relation(TND-0019, scope=function)
  async function archive(ctx, values) {
    var id = ctx.route.params.id, archived = values.archived === '1';
    var t = await ctx.run(function (repo) { return TS.set_archived(repo, ctx.actor, id, archived); });
    if (t) stay(ctx, (archived ? 'Archived' : 'Restored') + " '" + titleOf(t) + "'.");
  }

  // Deleted '<title>'. and the list as it was left; refused (contracts come from it, a file that can't be read) as
  // errors.js shows it, with links to the contracts.
  // @relation(TND-0009, scope=function)
  async function remove(ctx) {
    var id = ctx.route.params.id, t = tenderOf(ctx.model, id), title = t ? titleOf(t) : '';
    if (await ctx.run(function (repo) { return TS.delete_tender(repo, ctx.actor, id); })) ctx.done("Deleted '" + title + "'.", ctx.backTo(listHref()));
  }

  // Filter: the words and the choices become the address (the sort stays, the page does not); the group "open" is
  // the default and is not written, an empty choice is not written.
  // @relation(TND-0008, scope=function)
  function filterSubmit(ctx, values) {
    var q = {};
    ['q', 'group', 'state', 'scope', 'type'].forEach(function (k) { q[k] = k === 'group' && values[k] === 'open' ? null : U.collapse(values[k]) || null; });
    ctx.go(R.withQuery(ctx.route, q));
  }

  /* ---------------- the pages ---------------- */

  var list = {
    title: function () { return 'Tenders'; },
    render: renderList,
    forms: { 'tender-filter': filterSubmit },
    actions: { 'toggle-descriptions': toggleDescriptions }
  };

  var create = {
    title: function (ctx) { return ctx.can.edit ? 'New tender' : P.forbidden.title(ctx); },
    render: function (ctx) { return ctx.can.edit ? renderForm(ctx, null) : P.forbidden.render(ctx); },
    forms: { tender: save },
    actions: CHOOSE_ACTIONS
  };

  var edit = {
    title: function (ctx) {
      var t = tenderOf(ctx.model, ctx.route.params.id);
      return !ctx.can.edit ? P.forbidden.title(ctx) : t ? 'Edit ' + titleOf(t) : P.notfound.title(ctx);
    },
    render: function (ctx) {
      if (!ctx.can.edit) return P.forbidden.render(ctx);
      var t = tenderOf(ctx.model, ctx.route.params.id);
      return t ? renderForm(ctx, t) : P.notfound.render(ctx);
    },
    forms: { tender: save, delete: remove },
    actions: CHOOSE_ACTIONS
  };

  var detail = {
    title: function (ctx) { var t = tenderOf(ctx.model, ctx.route.params.id); return t ? titleOf(t) : P.notfound.title(ctx); },
    render: renderDetail,
    forms: Object.assign({ state: changeState, replan: replan, 'plan-apply': applyPlan, archive: archive, delete: remove, 'wabs-apply': syncApply }, JP.detailForms),
    actions: Object.assign({ 'plan-preview': planPreview }, SYNC_ACTIONS, TK.actions, JP.detailActions)
  };

  return { GROUPS: GROUPS, STATE_CHOICES: STATE_CHOICES, statusGroup: statusGroup, filtersOf: filtersOf, selectRows: selectRows, optionsOf: optionsOf,
    filterForm: filterForm, filterSubmit: filterSubmit, listRows: listRows,
    listData: listData, detailData: detailData, formFields: formFields, phaseFields: phaseFields, fieldNames: fieldNames, formValues: formValues,
    reviewData: reviewData, place: place, pyFloat: pyFloat, syncShown: syncShown, choicesHtml: choicesHtml, syncReviewHtml: syncReviewHtml,
    reviews: reviews, markedCount: markedCount, verdictText: function (v) { return own(VERDICT, v) ? VERDICT[v] : v; }, fieldLabel: function (r) { return fieldLabel(r); },
    isEntry: isEntry, entriesHtml: entriesHtml, entriesPick: entriesPick, importedText: importedText,
    tenderOf: tenderOf, titleOf: titleOf, list: list, create: create, edit: edit, detail: detail };
});
