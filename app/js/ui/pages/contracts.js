/*
 * The contract pages: the original's contracts/views.py contract_list, contract_detail, contract_create,
 * contract_edit, contract_archive and contract_delete, drawn as its templates draw them (list.html, _sort_header.html
 * through ui/table.js, detail.html, _detail.html, _budget.html (read-only), form.html, _form_actions.html through
 * ui/forms.js, detail_mode.html through ui/detail-panel.js).
 *
 *   filtersOf(model, route)       the filters the address asks for, cleaned as _filtered cleans them (CTR-0003):
 *                                 {state, q, scope, supplier, person, year, keys}
 *   listRows(model)               a row per contract with the fields of the columns (list-orders.js)
 *   listData(model, route)        {filters, columns, ordered, paged, count, total (null: no contract has a value), options}: the list as the address
 *                                 asks for it (search, filters, sort, page), its count and total and what the filter
 *                                 boxes offer
 *   detailData(model, id, today)  {contract, title, state, trail, supplier, manager, tender, inherits, inheritedBy,
 *                                 journal, budget}, or null for a contract that is gone
 *   formFields(model, contract)   the fields of ContractForm with their choices
 *   journalLookup(model)          what a [[kind:key]] token names (journal-links.js) over the folder
 *   list, create, edit, detail    the four pages (contracts:list, contracts:create, contracts:edit, contracts:detail)
 *
 * Published as CM.parts for the pages that include the same partials: budgetSection (_budget.html, which M7 makes
 * editable), journalLookup, linkedText (journal text with its links) and richNotes (the cleaned notes).
 * Every value read from the folder goes through html`` (escaped); the notes through the sanitiser (richtext.js).
 */
// @relation(CTR-0001, scope=file)
// @relation(CTR-0002, scope=file)
// @relation(CTR-0003, scope=file)
// @relation(CTR-0004, scope=file)
// @relation(CTR-0005, scope=file)
// @relation(CTR-0006, scope=file)
// @relation(CTR-0010, scope=file)
// @relation(CTR-0011, scope=file)
// @relation(CTR-0017, scope=file)
// @relation(CTR-0022, scope=file)
// @relation(CTR-0023, scope=file)
// @relation(CTR-0031, scope=file)
// @relation(CTR-0032, scope=file)
// @relation(CTR-0033, scope=file)
// @relation(UI-0005, scope=file)
// @relation(UI-0009, scope=file)
// @relation(UI-0010, scope=file)
// @relation(UI-0014, scope=file)
// @relation(UI-0016, scope=file)
// @relation(UI-0023, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CM = root.CM || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router,
    node ? require('../table.js') : CM.table, node ? require('../forms.js') : CM.forms,
    node ? require('../detail-panel.js') : CM.detailPanel, node ? require('../../domain/list-sorting.js') : CM.listSorting,
    node ? require('../../domain/list-orders.js') : CM.listOrders, node ? require('../../domain/names.js') : CM.names,
    node ? require('../../util.js') : CM.util, node ? require('../../domain/days.js') : CM.days,
    node ? require('../../domain/money.js') : CM.money, node ? require('../../domain/formats.js') : CM.formats,
    node ? require('../../model.js') : CM.model, node ? require('../../domain/journal-links.js') : CM.journalLinks,
    node ? require('../../domain/richtext.js') : CM.richtext, node ? require('../../domain/budgeting.js') : CM.budgeting,
    node ? require('./shell-pages.js') : CM.pages, node ? require('../../services/contracts.js') : CM.services.contracts,
    node ? require('../../services/scopes.js') : CM.services.scopes, root);
  if (node) module.exports = api;
  else {
    var pages = (root.CM = root.CM || {}).pages = root.CM.pages || {};
    pages['contracts:list'] = api.list;
    pages['contracts:create'] = api.create;
    pages['contracts:edit'] = api.edit;
    pages['contracts:detail'] = api.detail;
    var parts = root.CM.parts = root.CM.parts || {};
    parts.budgetSection = api.budgetSection;
    parts.journalLookup = api.journalLookup;
    parts.linkedText = api.linkedText;
    parts.richNotes = api.richNotes;
    api.wire(root.document);
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, T, F, DP, LS, LO, N, U, D, MONEY, FMT, M, J, RT, B, P, CS, SC, root) {
  'use strict';

  var html = H.html, attr = H.attr, raw = H.raw;
  var LIST = 'contracts:list';
  var STATES = [['active', 'Active'], ['planned', 'Planned'], ['archived', 'Archived'], ['all', 'All']];
  var DECIMAL = /^\p{Nd}+$/u;

  var listHref = function () { return R.href(LIST); };
  var detailHref = function (id) { return R.href('contracts:detail', { id: id }); };
  var text = function (v) { return v === null || v === undefined ? '' : String(v); };
  var euro = function (v) { return MONEY.format_euro(v); };
  var contractOf = function (m, id) { return typeof id === 'string' ? m.contract.get(id) || null : null; };
  var titleOf = function (c) { return J.contract_title(c); };
  var byId = function (a, b) { return U.compareIds(a.id, b.id); };

  /* ---------------- the view data (pure) ---------------- */

  // The rows of list.html: the contract with the names the columns sort by (list-orders.js) and what the row shows.
  // @relation(CTR-0003, scope=function)
  function listRows(m) {
    return m.contracts.map(function (c) {
      var s = c.supplier ? m.supplier.get(c.supplier) : null, sc = c.scope ? m.scope.get(c.scope) : null;
      return { id: c.id, number: c.number, aka: c.aka, description: c.description, supplier: s ? s.id : null, supplier__name: s ? s.name : null,
        scope: sc ? sc.id : null, scope__name: sc ? sc.name : null, manager: c.manager, value: c.value, contract_date: c.contract_date,
        starts_on: c.starts_on, ends_on: c.ends_on, archived: c.archived, state: M.contractState(c) };
    });
  }

  // _filtered: the state (an unknown one is "active"), the words, the scope (with its sub-scopes), the supplier, the
  // manager and the year of the contract date; an id that is no record, or a year that is not 1 to 9999, filters
  // nothing. The sort is in `keys`.
  // @relation(CTR-0002, scope=function)
  // @relation(CTR-0003, scope=function)
  // @relation(CTR-0011, scope=function)
  // @relation(CTR-0022, scope=function)
  function filtersOf(m, route) {
    var st = T.state(route, LS.COLUMNS), state = R.get(route.query, 'state');
    if (!STATES.some(function (s) { return s[0] === state; })) state = 'active';
    var pick = function (name, map) { var id = R.get(route.query, name); return id !== '' && map.has(id) ? map.get(id) : null; };
    var year = R.get(route.query, 'year'), n = DECIMAL.test(year) ? D.digits(year) : NaN;
    return { state: state, q: st.q, scope: pick('scope', m.scope), supplier: pick('supplier', m.supplier), person: pick('person', m.person),
      year: n >= 1 && n <= 9999 ? n : null, keys: st.keys, page: st.page };
  }

  function matches(m, f, row, path) {
    var planned = !U.collapse(row.number) || M.isGenerated(row.number); // CTR-0002: archived wins over planned
    if (f.state === 'active' && (row.archived || planned)) return false;
    if (f.state === 'planned' && (row.archived || !planned)) return false;
    if (f.state === 'archived' && !row.archived) return false;
    if (f.scope) {
      var t = typeof row.scope === 'string' ? m.tree.get(row.scope) : undefined;
      if (!t || t.path.indexOf(path) !== 0) return false;
    }
    if (f.supplier && row.supplier !== f.supplier.id) return false;
    if (f.person && row.manager !== f.person.id) return false;
    if (f.year !== null && !(row.contract_date && D.year(row.contract_date) === f.year)) return false;
    return true;
  }

  // The choices the filter boxes offer: the scopes without sub-scopes by name, the suppliers and the people in their
  // order, the years of the contract dates, newest first (all contracts, not only those shown).
  function optionsOf(m) {
    var leaves = m.scopes.filter(function (s) { var t = m.tree.get(s.id); return t && t.isLeaf; })
      .sort(function (a, b) { return N.compare_database(a.name, b.name) || byId(a, b); });
    var suppliers = m.suppliers.slice().sort(function (a, b) { return N.compare_lower_database(a.name, b.name) || byId(a, b); });
    var people = m.people.slice().sort(function (a, b) { return N.compare_lower_database(a.ref, b.ref) || byId(a, b); });
    var years = Array.from(new Set(m.contracts.filter(function (c) { return c.contract_date; }).map(function (c) { return D.year(c.contract_date); })))
      .sort(function (a, b) { return b - a; });
    return { scopes: leaves, suppliers: suppliers, people: people, years: years };
  }

  // contract_list: the rows in the order of the sort, the count and the total of the whole filtered list, and the
  // page asked for (50 a page; "all" up to 2000: table.js).
  // @relation(CTR-0003, scope=function)
  // @relation(CTR-0011, scope=function)
  function listData(m, route) {
    var f = filtersOf(m, route), path = f.scope && m.tree.get(f.scope.id) ? m.tree.get(f.scope.id).path : '';
    var rows = listRows(m).filter(function (r) { return matches(m, f, r, path); });
    rows = T.search(rows, f.q, function (r) { return [r.number, r.aka, r.description, r.supplier__name, r.scope__name]; });
    var ordered = T.order('contracts', rows, f.keys);
    // Sum("value"): none when no contract has a value (the template then says 0,00 €)
    var total = ordered.reduce(function (s, r) { return r.value === null || r.value === undefined ? s : (s || 0) + r.value; }, null);
    var h = T.headers(route, f.keys, LS.COLUMNS, LS.NUMERIC);
    return { filters: f, columns: h[0], clearSort: h[1], ordered: ordered, paged: T.paginate(ordered, f.page), count: ordered.length, total: total, options: optionsOf(m) };
  }

  // The names of the scope from the top down to the contract's, each as {id, name} (_scope_trail).
  function scopeTrail(m, c) {
    var t = c.scope ? m.tree.get(c.scope) : null;
    if (!t) return [];
    return t.ancestors.concat([c.scope]).map(function (id) { var s = m.scope.get(id); return { id: id, name: s ? s.name : id }; });
  }

  // The contracts in the order of the model (newest contract date first, the id last).
  var ordered = function (list) { return LO.order('contracts', list, []); };

  // _detail_context: the contract and everything its page shows.
  // @relation(CTR-0017, scope=function)
  // @relation(CTR-0031, scope=function)
  function detailData(m, id, today) {
    var c = contractOf(m, id);
    if (!c) return null;
    var tender = c.tender ? m.tender.get(c.tender) || null : null;
    return { contract: c, title: titleOf(c), state: M.contractState(c), trail: scopeTrail(m, c),
      supplier: c.supplier ? m.supplier.get(c.supplier) || null : null, manager: c.manager ? m.person.get(c.manager) || null : null, tender: tender,
      inherits: ordered(c.inherits.filter(function (x) { return x !== c.id; }).map(function (x) { return m.contract.get(x); }).filter(Boolean)),
      inheritedBy: ordered(m.refs.inheritedBy.list(c.id).map(function (x) { return m.contract.get(x); }).filter(Boolean)),
      journal: CS.journal_rows(m, c.id, today || null), budget: B.budget_table(c) };
  }

  /* ---------------- journal text (the filters `links` and `rich` of the original) ---------------- */

  // What [[kind:key]] names: a contract by number (case ignored; of several, the first in the list's order), a person
  // by reference, a tender, supplier and scope by id.
  // @relation(CTR-0019, scope=function)
  function journalLookup(m) {
    var byNumber = null, byRef = null;
    return {
      contract: function (key) {
        if (!byNumber) {
          byNumber = new Map();
          ordered(m.contracts).forEach(function (c) { var k = N.upper(c.number); if (!byNumber.has(k)) byNumber.set(k, c); });
        }
        var c = byNumber.get(N.upper(key));
        return c ? { id: c.id, title: titleOf(c), archived: c.archived } : null;
      },
      person: function (key) {
        if (!byRef) {
          byRef = new Map();
          m.people.slice().sort(function (a, b) { return N.compare_lower_database(a.ref, b.ref) || byId(a, b); })
            .forEach(function (p) { var k = N.upper(p.ref); if (!byRef.has(k)) byRef.set(k, p); });
        }
        var p = byRef.get(N.upper(key));
        return p ? { label: J.person_label(p) } : null;
      },
      tender: function (id) { var t = m.tender.get(id); return t ? { title: J.tender_title(t), archived: t.archived } : null; },
      supplier: function (id) { var s = m.supplier.get(id); return s ? { name: s.name } : null; },
      scope: function (id) { var s = m.scope.get(id); return s ? { name: s.name } : null; }
    };
  }

  // {{ r.text|links }}: escaped text with its tokens as links and its lines kept
  function linkedText(value, lookup) { return raw(J.render(value, lookup)); }
  // {{ r.body|rich }}: the notes cleaned again every time they are shown, their tokens as links outside links and code
  // A picture of the notes is the data folder's (images/<id>.<ext>), which the page can't ask for as an address: its
  // `src` is kept in `data-folder-src` until the notes pages (M6c) read the bytes of the file, so that nothing asks
  // the server for it (the sanitiser only lets through this exact form, so the pattern can't be fooled).
  function richNotes(body, lookup) {
    var clean = RT.render(body, function (t) { return J.link_tokens(t, lookup); });
    return raw(clean.replace(/<img src="(images\/[a-z0-9][a-z0-9-]{0,39}\.(?:png|jpg|gif|webp))"/g, '<img data-folder-src="$1"'));
  }

  // Django's |linebreaksbr over escaped text
  function linebreaks(value) {
    var out = [];
    text(value).split(/\r\n|\r|\n/).forEach(function (line, i) { if (i) out.push(raw('<br>')); out.push(line); });
    return html`${out}`;
  }

  /* ---------------- the list ---------------- */

  // The filter form of list.html. Submitting it is the page's own form (the sort is kept; the page is not).
  function filterForm(f, o) {
    var sel = function (name, label, any, items, current) {
      return html`<select name="${name}" aria-label="${label}">
    ${any === null ? '' : html`<option value="">${any}</option>`}
    ${items.map(function (i) { return html`<option value="${i[0]}"${attr('selected', current !== null && String(current) === String(i[0]))}>${i[1]}</option>`; })}
  </select>`;
    };
    return html`<form method="get" class="filters" data-form="contract-filter">
  <input type="search" name="q" value="${f.q}" placeholder="Search number, name, description, supplier, scope" aria-label="Search">
  ${sel('state', 'State', null, STATES, f.state)}
  ${sel('scope', 'Scope', 'Any scope', o.scopes.map(function (s) { return [s.id, s.name]; }), f.scope && f.scope.id)}
  ${sel('supplier', 'Supplier', 'Any supplier', o.suppliers.map(function (s) { return [s.id, s.name]; }), f.supplier && f.supplier.id)}
  ${sel('person', 'Manager', 'Any manager', o.people.map(function (p) { return [p.id, J.person_label(p)]; }), f.person && f.person.id)}
  ${sel('year', 'Year of the contract date', 'Any year', o.years.map(function (y) { return [y, y]; }), f.year)}
  <button type="submit">Filter</button>
  <a href="${listHref()}">Clear</a>
</form>`;
  }

  // list.html
  // @relation(CTR-0003, scope=function)
  // @relation(CTR-0011, scope=function)
  // @relation(UI-0005, scope=function)
  // @relation(UI-0009, scope=function)
  function renderList(ctx) {
    var d = listData(ctx.model, ctx.route), f = d.filters;
    var rowHtml = function (c) {
      return html`<tr>
      <td class="nowrap row-link"><a data-detail href="${detailHref(c.id)}">${U.collapse(c.number) ? c.number : '—'}</a></td>
      <td>${c.aka || c.description || '(no name)'}</td>
      <td>${c.supplier ? html`<a href="${R.href(LIST, {}, { state: 'all', supplier: c.supplier })}" title="All contracts of ${c.supplier__name}">${c.supplier__name}</a>` : ''}</td>
      <td>${c.scope ? html`<a href="${R.href(LIST, {}, { state: 'all', scope: c.scope })}" title="All contracts of ${c.scope__name}">${c.scope__name}</a>` : ''}</td>
      <td class="num">${euro(c.value)}</td>
      <td class="nowrap">${c.contract_date || ''}</td>
      <td class="nowrap">${c.starts_on || ''}${c.starts_on || c.ends_on ? ' → ' : ''}${c.ends_on || ''}</td>
      <td><span class="badge ${c.state}">${c.state}</span></td>
    </tr>`;
    };
    var main = html`${filterForm(f, d.options)}

<p class="muted">${d.count} contract${d.count === 1 ? '' : 's'} · total <strong>${d.total === null ? '0,00 €' : euro(d.total)}</strong>${d.clearSort ? html` · <a href="${d.clearSort}">Clear sort</a>` : ''}</p>

${d.paged.rows.length ? T.table({ columns: d.columns, rows: d.paged.rows, row: rowHtml }) : html`<p class="muted">No contracts match.</p>`}

${T.pager(ctx.route, d.paged)}`;
    return html`<div class="page-head">
  <h1>Contracts</h1>
  <span class="actions-row">
    ${DP.switchHtml()}
    ${ctx.can.edit ? html`<a class="button" href="${R.href('contracts:create')}">New contract</a>` : ''}
  </span>
</div>
${DP.layout(main)}`;
  }

  /* ---------------- the detail ---------------- */

  // _budget.html as it is drawn without the right to edit: the distribution, the years and the periods as text.
  // Editing it (the buttons of the distribution, the boxes, Save budget and Save periods) arrives with M7.
  // @relation(CTR-0014, scope=function)
  function budgetSection(ctx, c, b) {
    var modeLabel = (b.modes.filter(function (x) { return x[0] === b.mode; })[0] || ['', ''])[1];
    return html`<section id="budget" class="budget">
  <h2>Budgeting</h2>
  ${b.term_known ? '' : html`<p class="muted">The years follow the start and end of the contract; set them to get the years.</p>`}
  <p class="muted">Forecast distribution: ${modeLabel}</p>
  ${b.rows.length ? html`<table class="data budget-table">
      <thead><tr><th>Year</th><th class="num">Forecast</th><th class="num">Plan</th><th class="num">Real</th><th class="num">Deviation</th></tr></thead>
      <tbody>
      ${b.rows.map(function (r) {
    return html`<tr>
          <td>${r.year}${r.outside ? html` <span title="Outside the term of the contract" aria-label="Outside the term">⚠</span>` : ''}</td>
          <td class="num">${euro(r.forecast)}</td><td class="num">${euro(r.plan)}</td><td class="num">${euro(r.real)}</td>
          <td class="num">${euro(r.deviation)}</td>
        </tr>`;
  })}
      </tbody>
      <tfoot>
        <tr><th>Total</th><th class="num">${euro(b.totals.forecast)}</th><th class="num">${euro(b.totals.plan)}</th><th class="num">${euro(b.totals.real)}</th><th></th></tr>
        ${c.value !== null && c.value !== undefined ? html`<tr class="muted"><td>Missing to the value (${euro(c.value)})</td><td class="num">${euro(b.missing.forecast)}</td><td class="num">${euro(b.missing.plan)}</td><td></td><td></td></tr>` : ''}
      </tfoot>
    </table>` : ''}
  ${b.other.length ? html`<h3>Quarters, months and effort</h3>
  <p class="muted">Periods inside a year, written 2026-Q2 or 2026-M04, with -e at the end for effort. Each is spread over its months while the contract is in force and adds to the year in the Budget report; they are not balanced.</p>
  <table class="data">
    <thead><tr><th>Period</th><th class="num">Forecast</th><th class="num">Plan</th><th class="num">Real</th></tr></thead>
    <tbody>${b.other.map(function (o) { return html`<tr><td>${o.key}${o.outside ? ' ⚠' : ''}</td><td class="num">${euro(o.forecast)}</td><td class="num">${euro(o.plan)}</td><td class="num">${euro(o.real)}</td></tr>`; })}</tbody>
  </table>` : ''}
</section>`;
  }

  // _journal_todo.html: the completion box of a todo; for those who can't edit, a box that does nothing
  // @relation(CTR-0031, scope=function)
  function todoBox(ctx, c, r) {
    if (!ctx.can.edit) return html`<input type="checkbox"${attr('disabled', true)}${attr('checked', r.done)} aria-label="Done">`;
    return html`<form method="post" class="inline todo-check" data-form="todo-done"><input type="hidden" name="entry" value="${r.entry.id}"><input type="hidden" name="done" value="${r.done ? '0' : '1'}"><input type="checkbox" data-todo-check id="todo-${r.entry.id}"${attr('checked', r.done)} aria-label="Done"></form>`;
  }

  // The journal of _detail.html: its lines newest first, the "+" for editors, and the controls of each line.
  // The "+" is a link to the page of a new entry; the Log modal over it, the pages Edit, Notes and the correction of
  // a change of state are M6c's.
  // @relation(CTR-0017, scope=function)
  function journalSection(ctx, d, lookup) {
    var c = d.contract, m = ctx.model;
    var line = function (r) {
      var done = r.todo && r.done_at ? D.parts(r.done_at, m.timeZone).date : '';
      return html`<tr>
    <td class="nowrap">${r.date}</td>
    <td>${r.author || '—'}</td>
    <td>${r.todo ? todoBox(ctx, c, r) : ''}${linkedText(r.text, lookup)}
      ${r.todo ? html`<br><span class="todo-meta muted todo-${r.status}">Todo · ${r.status} · owner: ${r.owner || '—'}${r.due ? ' · due ' + r.due : ''}${done ? ' · done ' + done : ''}</span>` : ''}
      ${r.body ? html`<details><summary>Notes</summary><div class="journal-body rt-content">${richNotes(r.body, lookup)}</div></details>` : ''}
      ${r.event && ctx.can.admin ? html`<span class="actions-row"><a href="${R.href('contracts:event-edit', { id: c.id, event: r.event.id })}">Edit</a></span>` : ''}
      ${r.entry && ctx.can.edit ? html`<span class="actions-row">
        <a href="${R.href('contracts:journal-edit', { id: c.id, entry: r.entry.id })}">Edit</a>
        <a href="${R.href('contracts:journal-notes', { id: c.id, entry: r.entry.id })}">Notes</a>
        ${ctx.can.admin ? html`<form method="post" class="inline" data-form="journal-delete" data-confirm="Delete this journal entry?"><input type="hidden" name="entry" value="${r.entry.id}"><button type="submit" class="link danger">Delete</button></form>` : ''}
      </span>` : ''}</td>
  </tr>`;
    };
    return html`<details class="collapsible" id="journal">
<summary><h2>Journal</h2> <span class="muted">(${d.journal.length})</span>
  ${ctx.can.edit ? html`<a class="button" href="${R.href('contracts:journal-add', { id: c.id })}" data-journal-log title="Log an entry" aria-label="Log an entry">+</a>` : ''}</summary>
${d.journal.length ? html`<table class="data journal">
  <thead><tr><th>Date</th><th>Author</th><th>Description</th></tr></thead>
  <tbody>${d.journal.map(line)}</tbody>
</table>` : html`<p class="muted">No journal entries yet.</p>`}
</details>`;
  }

  // _detail.html (inside <div id="detail-body">): all of it, as the page and as the body of the side panel.
  // @relation(CTR-0031, scope=function)
  // @relation(CTR-0005, scope=function)
  function detailBody(ctx, d) {
    var c = d.contract, lookup = journalLookup(ctx.model);
    var dash = function (v) { return v === null || v === undefined || v === '' ? '—' : v; };
    var span = function (a, b) { return (a || '…') + ' → ' + (b || '…'); };
    var tender = d.tender;
    var tenderCell = tender
      ? html`<a href="${R.href('tenders:detail', { id: tender.id })}">${J.tender_title(tender)}</a>${c.tender_ref && c.tender_ref !== (tender.reference || '') ? html` <span class="muted">(${c.tender_ref})</span>` : ''}`
      : dash(c.tender_ref);
    return html`<div id="detail-body">
<div class="page-head">
  <h1>${d.title} <span class="badge ${d.state}">${d.state}</span></h1>
  ${ctx.can.edit ? html`<span class="actions-row">
    <a class="button" href="${R.href('contracts:edit', { id: c.id })}">Edit</a>
    <form method="post" class="inline" data-form="archive"><input type="hidden" name="archived" value="${c.archived ? '0' : '1'}"><button type="submit">${c.archived ? 'Restore' : 'Archive'}</button></form>
    ${ctx.can.admin ? html`<form method="post" class="inline" data-form="delete" data-confirm="Delete this contract?"><button type="submit" class="danger">Delete</button></form>` : ''}
  </span>` : ''}
</div>

<dl class="facts">
  <dt>Number</dt><dd>${c.number || '— (planned)'}</dd>
  <dt>Contract date</dt><dd>${dash(c.contract_date)}</dd>
  <dt>Value</dt><dd>${euro(c.value) || '—'}</dd>
  <dt>Scope</dt>
  <dd>${d.trail.length ? d.trail.map(function (s, i) {
    return html`/<a href="${R.href(LIST, {}, { state: 'all', scope: s.id })}" title="All contracts of ${s.name}${i < d.trail.length - 1 ? ' and its sub-scopes' : ''}">${s.name}</a>`;
  }) : '—'}</dd>
  <dt>Supplier</dt><dd>${d.supplier ? html`<a href="${R.href(LIST, {}, { state: 'all', supplier: d.supplier.id })}" title="All contracts of ${d.supplier.name}">${d.supplier.name}</a>` : '—'}</dd>
  <dt>Manager</dt><dd>${d.manager ? J.person_label(d.manager) : '—'}</dd>
  <dt>Tender</dt><dd>${tenderCell}</dd>
  <dt>Contractual period</dt><dd>${span(c.starts_on, c.ends_on)}</dd>
  <dt>Real period</dt><dd>${span(c.real_starts_on, c.real_ends_on)}</dd>
  <dt>Description</dt><dd>${c.description ? linebreaks(c.description) : '—'}</dd>
  <dt>Inherits from</dt>
  <dd>${d.inherits.length ? H.join(d.inherits.map(function (x) { return html`<a href="${detailHref(x.id)}">${titleOf(x)}</a>`; }), ', ') : '—'}</dd>
  <dt>Inherited by</dt>
  <dd>${d.inheritedBy.length ? H.join(d.inheritedBy.map(function (x) { return html`<a href="${detailHref(x.id)}">${titleOf(x)}</a>`; }), ', ') : '—'}</dd>
  <dt>Notes</dt><dd>${c.notes ? linebreaks(c.notes) : '—'}</dd>
</dl>

${journalSection(ctx, d, lookup)}

${budgetSection(ctx, c, d.budget)}
</div>`;
  }

  // detail.html: "‹ Back" and the body; in the side panel the shell adds the panel's bar and the body is all there is.
  function renderDetail(ctx) {
    var d = detailData(ctx.model, ctx.route.params.id, ctx.today ? ctx.today() : null);
    if (!d) return P.notfound.render(ctx);
    return ctx.panel ? detailBody(ctx, d) : html`<p><a data-back href="${listHref()}">‹ Back</a></p>
${detailBody(ctx, d)}`;
  }

  /* ---------------- the form ---------------- */

  // ContractForm: its fields in the order of Meta.fields, with the model's labels and help texts, and each choice
  // limited to what is in the folder: the scopes without sub-scopes by their whole location (SCP-0014), the suppliers,
  // the people, the tenders and the other contracts, in the orders of the models.
  // @relation(CTR-0004, scope=function)
  function formFields(m, c) {
    var option = function (id, label) { return { value: id, label: label }; };
    var others = ordered(m.contracts.filter(function (x) { return !c || x.id !== c.id; }));
    return [
      { name: 'number', label: 'Number', type: 'text', max: 60, required: !!c, help: 'Free text. Starts as ctr-YYYY-xxx, which means the contract is still only planned' },
      { name: 'contract_date', label: 'Contract date', type: 'dateinput' },
      { name: 'aka', label: 'Short name', max: 300 },
      { name: 'description', label: 'Description', type: 'textarea', rows: 2 },
      { name: 'value', label: 'Value (EUR)', help: 'e.g. 10.000,50' },
      { name: 'scope', label: 'Scope', type: 'select', options: SC.leaf_choices(m).map(function (x) { return option(x[0], x[1]); }) },
      { name: 'supplier', label: 'Supplier', type: 'select',
        options: m.suppliers.slice().sort(function (a, b) { return N.compare_lower_database(a.name, b.name) || byId(a, b); }).map(function (s) { return option(s.id, s.name); }) },
      { name: 'manager', label: 'Manager', type: 'select',
        options: m.people.slice().sort(function (a, b) { return N.compare_lower_database(a.ref, b.ref) || byId(a, b); }).map(function (p) { return option(p.id, J.person_label(p)); }) },
      { name: 'tender', label: 'Tender', type: 'select', help: 'The tender it came from, if it is kept as one',
        options: LO.order('tenders', m.tenders, []).map(function (t) { return option(t.id, J.tender_title(t)); }) },
      { name: 'tender_ref', label: 'Tender', max: 200, help: 'Free text, e.g. 168/UMC/2022' },
      { name: 'starts_on', label: 'Contractual start', type: 'dateinput' },
      { name: 'ends_on', label: 'Contractual end', type: 'dateinput' },
      { name: 'real_starts_on', label: 'Real start', type: 'dateinput' },
      { name: 'real_ends_on', label: 'Real end', type: 'dateinput' },
      { name: 'inherits', label: 'Inherits from', type: 'multiselect', help: 'Contracts this one continues',
        options: others.map(function (x) { return option(x.id, titleOf(x)); }) },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 3 },
      { name: 'archived', label: 'Archived', type: 'checkbox' }
    ].map(function (f) { return Object.assign({ helpClass: 'muted' }, f); });
  }

  // What the form holds for a contract (prepare_value: the value as euros, the links as ids), or, for a new one, the
  // number the next contract would get (CTR-0010).
  // @relation(CTR-0010, scope=function)
  function formValues(ctx, c) {
    var m = ctx.model;
    if (!c) return { number: CS.suggest_number(m, CS.number_year(null, ctx.today ? ctx.today() : null)) };
    return { number: c.number, contract_date: c.contract_date || '', aka: c.aka, description: c.description, value: euro(c.value), scope: c.scope || '',
      supplier: c.supplier || '', manager: c.manager || '', tender: c.tender || '', tender_ref: c.tender_ref, starts_on: c.starts_on || '',
      ends_on: c.ends_on || '', real_starts_on: c.real_starts_on || '', real_ends_on: c.real_ends_on || '', inherits: c.inherits.slice(),
      notes: c.notes, archived: c.archived };
  }

  // form.html
  // @relation(CTR-0004, scope=function)
  // @relation(UI-0010, scope=function)
  function renderForm(ctx, c) {
    var refused = ctx.form && ctx.form.name === 'contract' ? ctx.form : null;
    var fields = formFields(ctx.model, c);
    return html`<p><a data-back href="${c ? detailHref(c.id) : listHref()}">‹ Back</a></p>
<h1>${c ? 'Edit ' + titleOf(c) : 'New contract'}</h1>
${F.form({ name: 'contract', cls: 'stack', fields: fields, values: refused ? refused.values : formValues(ctx, c), errors: refused ? refused.errors : {} })}
${F.actions({ canDelete: !!c && ctx.can.admin, deleteMessage: 'Delete this contract?' })}`;
  }

  /* ---------------- the actions ---------------- */

  // An action of the detail that leaves the view where it is: drawn again, the side panel open again when it was one
  // (UI-0016: the original replaces the detail where it stands), and the Journal open when it was.
  // @relation(UI-0016, scope=function)
  function stay(ctx, message) {
    var doc = root.document, journal = doc && doc.getElementById ? doc.getElementById('journal') : null, open = !!(journal && journal.open);
    ctx.done(message, null);
    var shell = root.CM && root.CM.shell;
    if (ctx.panel && shell && shell.panel) shell.panel.reopen(ctx.route.url);
    var now = open && doc.getElementById('journal');
    if (now) now.open = true;
  }

  // Saved: "Saved '<title>'." and the contract's page, as the original redirects.
  // @relation(CTR-0004, scope=function)
  async function save(ctx, values) {
    var id = ctx.route.params.id || null;
    var saved = await ctx.run(function (repo) { return CS.save_contract(repo, ctx.actor, id, values); },
      { form: 'contract', values: values, fields: F.names(formFields(ctx.model, null)) });
    if (saved) ctx.done("Saved '" + titleOf(saved) + "'.", detailHref(saved.id));
  }

  // Archived or Restored '<title>'. (any value but "1" restores); in place.
  // @relation(CTR-0005, scope=function)
  async function archive(ctx, values) {
    var id = ctx.route.params.id, archived = values.archived === '1';
    var c = await ctx.run(function (repo) { return CS.set_archived(repo, ctx.actor, id, archived); });
    if (c) stay(ctx, (archived ? 'Archived' : 'Restored') + " '" + titleOf(c) + "'.");
  }

  // Deleted '<title>'. and the list as it was left; refused (a file that can't be read) as errors.js shows it.
  // @relation(CTR-0006, scope=function)
  // @relation(CTR-0023, scope=function)
  async function remove(ctx) {
    var id = ctx.route.params.id, c = contractOf(ctx.model, id), title = c ? titleOf(c) : '';
    if (await ctx.run(function (repo) { return CS.delete_contract(repo, ctx.actor, id); })) ctx.done("Deleted '" + title + "'.", ctx.backTo(listHref()));
  }

  // The box of a todo (JTD-0004), as journal_done: no message of its own.
  // @relation(CTR-0031, scope=function)
  async function todoDone(ctx, values) {
    var id = ctx.route.params.id;
    if (await ctx.run(function (repo) { return CS.complete_journal_todo(repo, ctx.actor, id, values.entry, values.done === '1'); })) stay(ctx, null);
  }

  // "Journal entry deleted." (administrators), as journal_delete.
  // @relation(CTR-0018, scope=function)
  async function journalDelete(ctx, values) {
    var id = ctx.route.params.id;
    if (await ctx.run(function (repo) { return CS.delete_journal_entry(repo, ctx.actor, id, values.entry); })) stay(ctx, 'Journal entry deleted.');
  }

  // Filter: the words and the choices become the address (the sort stays, the page does not); the state "active" is
  // the default and is not written, an empty choice is not written.
  // @relation(CTR-0003, scope=function)
  function filterSubmit(ctx, values) {
    var q = {};
    ['q', 'state', 'scope', 'supplier', 'person', 'year'].forEach(function (k) { q[k] = k === 'state' && values[k] === 'active' ? null : U.collapse(values[k]) || null; });
    ctx.go(R.withQuery(ctx.route, q));
  }

  /* ---------------- the pages ---------------- */

  var list = {
    title: function () { return 'Contracts'; },
    render: renderList,
    forms: { 'contract-filter': filterSubmit }
  };

  var create = {
    title: function (ctx) { return ctx.can.edit ? 'New contract' : P.forbidden.title(ctx); },
    render: function (ctx) { return ctx.can.edit ? renderForm(ctx, null) : P.forbidden.render(ctx); },
    forms: { contract: save }
  };

  var edit = {
    title: function (ctx) {
      var c = contractOf(ctx.model, ctx.route.params.id);
      return !ctx.can.edit ? P.forbidden.title(ctx) : c ? 'Edit ' + titleOf(c) : P.notfound.title(ctx);
    },
    render: function (ctx) {
      if (!ctx.can.edit) return P.forbidden.render(ctx);
      var c = contractOf(ctx.model, ctx.route.params.id);
      return c ? renderForm(ctx, c) : P.notfound.render(ctx);
    },
    forms: { contract: save, delete: remove }
  };

  var detail = {
    title: function (ctx) { var c = contractOf(ctx.model, ctx.route.params.id); return c ? titleOf(c) : P.notfound.title(ctx); },
    render: renderDetail,
    forms: { archive: archive, delete: remove, 'todo-done': todoDone, 'journal-delete': journalDelete }
  };

  // Browser: ticking the box of a todo sends its form (the original's todo-check.js).
  // @relation(CTR-0031, scope=function)
  function wire(doc) {
    if (!doc || !doc.addEventListener) return;
    doc.addEventListener('change', function (ev) {
      var box = ev.target;
      if (!box || !box.matches || !box.matches('input[data-todo-check]') || !box.form) return;
      box.form.elements.done.value = box.checked ? '1' : '0';
      box.form.requestSubmit();
    });
  }

  return { STATES: STATES, filtersOf: filtersOf, listRows: listRows, listData: listData, detailData: detailData, formFields: formFields,
    formValues: formValues, journalLookup: journalLookup, linkedText: linkedText, richNotes: richNotes, budgetSection: budgetSection,
    wire: wire, list: list, create: create, edit: edit, detail: detail };
});
