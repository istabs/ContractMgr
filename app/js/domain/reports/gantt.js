// The data of the Gantt by scope (dashboard/gantt.py, GNT-0001 to GNT-0005): the bars of the contracts and tenders,
// filed under their scopes, as plain data with days as YYYY-MM-DD. The browser lays it out (gantt-core.js) and draws
// it. `build(m, today)`; the date rules are pure functions of days.
// @relation(GNT-0001, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../days.js') : root.CM.days, node ? require('../workflow.js') : root.CM.workflow,
    node ? require('../money.js') : root.CM.money, node ? require('./common.js') : root.CM.reports.common,
    node ? require('./dashboard.js') : root.CM.reports.dashboard);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).reports = root.CM.reports || {}).gantt = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, W, M, C, S) {
  'use strict';

  var FINAL_STATES = ['cancelado', 'perdido', 'sucesso'];
  var EXCLUDED = ['cancelado', 'perdido']; // these never appear in the chart
  var DONE_STATES = ['sucesso'];
  var WF_KEYS = Object.keys(W.PHASES);

  var next = function (day) { return D.add(day, 1); };
  var min = function (a, b) { return a < b ? a : b; };
  var max = function (a, b) { return a > b ? a : b; };
  var maxOf = function (list) { return list.reduce(max); };
  var minOf = function (list) { return list.reduce(min); };

  // The bar of a contract (GNT-0002): the whole bar runs from the earlier of the contractual and real starts to the
  // later of the ends; the solid part from the later start to the earlier end; what is left on each side is the
  // deviation. Without a start there is no bar. kind: 'done' (the real end is past), 'future' (the real start is
  // ahead) or 'run'.
  // @relation(GNT-0002, scope=function)
  function contract_span(starts_on, ends_on, real_starts_on, real_ends_on, contract_date, today) {
    var begin = starts_on || contract_date || null, end = ends_on || null;
    if (begin && end && end <= begin) end = next(begin);
    var real_begin = real_starts_on || begin, real_end = real_ends_on || end;
    var begin_differs = !!(begin && real_begin && real_begin !== begin);
    var end_differs = !!(begin && end && real_end && real_end !== end);

    var start = begin_differs ? min(begin, real_begin) : begin;
    var last = end_differs ? max(end, real_end) : end;
    if (start && last && last <= start) last = next(start);
    var solid_start = begin_differs ? max(begin, real_begin) : start;
    var solid_end = end_differs ? min(end, real_end) : last;
    if (start && last) {
      solid_end = min(solid_end, last);
      if (solid_end <= start) solid_end = next(start);
      if (solid_start >= solid_end) solid_start = D.add(solid_end, -1);
      solid_start = max(solid_start, start);
    }
    var kind = real_end && real_end < today ? 'done' : real_begin && real_begin > today ? 'future' : 'run';
    return {
      begin: begin, end: end, real_begin: real_begin, real_end: real_end, begin_differs: begin_differs, end_differs: end_differs,
      start: start, last: last, solid_start: solid_start, solid_end: solid_end,
      lead: begin_differs && start && solid_start > start ? [start, solid_start] : null,
      gap: end_differs && last && solid_end && last > solid_end ? [solid_end, last] : null,
      kind: kind
    };
  }

  // The bar of a tender (GNT-0003): from the real Go date (or the first date of any phase) to the last date planned or
  // reached, never before today while it is running; a concluded tender ends at its last date. [start, end, kind],
  // kind 'done', 'late' (the planned dates are past) or 'run'. `phases` is {key: [due, real]}.
  // @relation(GNT-0003, scope=function)
  function tender_span(phases, state_due, state, today) {
    var dates = WF_KEYS.map(function (k) { var p = C.pair(phases, k); return p[1] || p[0]; }).filter(Boolean);
    var plans = WF_KEYS.map(function (k) { return C.pair(phases, k)[0]; }).concat([state_due]).filter(Boolean);
    var finalized = FINAL_STATES.indexOf(state) >= 0, concluded = DONE_STATES.indexOf(state) >= 0;
    var last_plan = plans.length ? maxOf(plans) : null;

    var start = C.pair(phases, 'go')[1] || (dates.length ? minOf(dates) : null);
    var end = null;
    if (concluded) end = dates.length ? maxOf(dates) : null;
    else if (start || (last_plan && last_plan > today)) {
      start = start || today;
      end = maxOf([today].concat(plans, dates));
    }
    if (start && end && end <= start) end = next(start);
    var kind = concluded ? 'done' : !finalized && last_plan && last_plan < today ? 'late' : 'run';
    return [start, end, kind];
  }

  // By how many days the forecast end of a tender in progress passes its planned end (GNT-0004): the planned date of
  // the visas, or of the contract when there are no visas. 0 when it does not, or when either is unknown.
  // @relation(GNT-0004, scope=function)
  function overrun_days(phases, est_end) {
    var planned = C.pair(phases, 'done')[0] || C.pair(phases, 'contr')[0];
    if (!est_end || !planned) return 0;
    return Math.max(D.between(planned, est_end), 0);
  }

  var iso = function (day) { return day || null; };
  var text = function (day) { return day || 'None'; }; // a day in an f-string of the original: None when there is none

  // Everything the chart draws, as of `today`.
  // @relation(GNT-0001, scope=function)
  // @relation(GNT-0005, scope=function)
  function build(m, today) {
    var scopes = new Map();
    function scope_entry(id) {
      if (!id) return null;
      if (!scopes.has(id)) {
        var node = m.tree.get(id);
        scopes.set(id, { id: id, name: m.scope.get(id).name, trail: node.ancestors.map(function (a) { return [a, m.scope.get(a).name]; }) });
      }
      return id;
    }

    var tender_rows = new Map();
    C.tenders(m).forEach(function (t) {
      if (EXCLUDED.indexOf(t.state) >= 0) return;
      var phases = C.phases(t), span = tender_span(phases, t.state_due || null, t.state, today);
      tender_rows.set(t.id, {
        t: t, phases: phases, start: span[0], end: span[1], kind: span[2], contracts: [],
        concluded: DONE_STATES.indexOf(t.state) >= 0, finalized: FINAL_STATES.indexOf(t.state) >= 0,
        handed_over: !!C.pair(phases, 'handover')[1]
      });
    });

    var contract_rows = [];
    var order = C.contracts(m);
    var rank = new Map(order.map(function (c, i) { return [c.id, i]; }));
    order.forEach(function (c) {
      var span = contract_span(c.starts_on, c.ends_on, c.real_starts_on, c.real_ends_on, c.contract_date, today);
      var row = { c: c, span: span, risk: null, tender: c.tender && tender_rows.has(c.tender) ? tender_rows.get(c.tender) : null };
      contract_rows.push(row);
      if (row.tender) row.tender.contracts.push(row);
    });

    // A tender that was handed over, or whose contract was signed, has produced its result: its bar ends there
    tender_rows.forEach(function (tr) {
      var signed = tr.contracts.map(function (r) { return r.c.contract_date || r.span.start; }).filter(function (d) { return d && d <= today; });
      if (!tr.concluded && tr.start && (tr.handed_over || signed.length)) {
        tr.concluded = true;
        tr.kind = 'done';
        tr.end = tr.handed_over ? maxOf(Object.keys(tr.phases).map(function (k) { return tr.phases[k][1] || tr.phases[k][0]; }).filter(Boolean))
          : minOf(signed);
        if (tr.end <= tr.start) tr.end = next(tr.start);
      }
      // the estimated end, and the contracts it makes late (GNT-0005)
      tr.est_end = null;
      if (!tr.finalized && !tr.concluded) tr.est_end = S.estimate_end(tr.phases, today);
      tr.contracts.forEach(function (r) {
        var planned = r.span.begin;
        if (tr.est_end && r.span.kind === 'future' && planned && tr.est_end > planned) r.risk = D.between(planned, tr.est_end);
      });
    });

    var tenders_out = [];
    tender_rows.forEach(function (tr) {
      var t = tr.t, type = C.typeOf(m, t);
      var ref = t.reference || t.internal_id || '#' + t.id;
      var kind_text = type ? type.code : '';
      var overrun = tr.finalized || tr.concluded ? 0 : overrun_days(tr.phases, tr.est_end);
      var lines = [
        ref + (t.aka ? ' — ' + t.aka : ''), 'State: ' + W.label(t.state),
        kind_text ? 'Type: ' + kind_text + (type && type.description ? ' — ' + type.description : '') : null,
        tr.start ? text(tr.start) + ' → ' + text(tr.end) : 'No dates',
        tr.est_end ? 'Estimated end: ' + iso(tr.est_end) : null,
        overrun ? 'Overrun: the forecast end passes the planned end by ' + overrun + ' days' : null,
        t.price_base ? 'Base price: ' + M.format_euro(t.price_base) : null
      ];
      tenders_out.push({
        id: t.id, ref: ref, desc: t.aka || '', type: kind_text, state: W.label(t.state), url: C.tenderUrl(t.id),
        scope: scope_entry(C.scopeOf(m, t)), start: iso(tr.start), end: iso(tr.end), kind: tr.kind,
        concluded: tr.concluded, overrun: overrun > 0, archived: !!t.archived,
        title: lines.filter(Boolean).join('\n'),
        contracts: tr.contracts.map(function (r) { return r.c.id; })
      });
    });

    var contracts_out = contract_rows.map(function (r) {
      var c = r.c, sp = r.span, tr = r.tender;
      var scope = C.scopeOf(m, c) || (tr ? C.scopeOf(m, tr.t) : null);
      var nr = C.contractNumber(c), supplier = C.get(m.supplier, c.supplier);
      var lines = [
        'Contract ' + nr + (c.aka ? ' — ' + c.aka : ''),
        supplier ? 'Supplier: ' + supplier.name : null,
        sp.begin ? text(sp.begin) + ' → ' + text(sp.end) : 'No dates',
        sp.begin_differs ? 'Real start: ' + iso(sp.real_begin) : null,
        sp.end_differs ? 'Real end: ' + iso(sp.real_end) : null,
        c.value ? 'Value: ' + M.format_euro(c.value) : null
      ];
      if (r.risk !== null) {
        lines.push('At risk: tender ' + (tr.t.reference || tr.t.internal_id || tr.t.id) + ' should end on ' + iso(tr.est_end) + ', ' +
          r.risk + ' days after the planned start');
      }
      // c.inherits.values_list("pk"): the contracts that exist, in their default order
      var inherits = (c.inherits || []).filter(function (id) { return rank.has(id); }).sort(function (a, b) { return rank.get(a) - rank.get(b); });
      return {
        id: c.id, nr: nr, text: c.aka ? nr + ' · ' + c.aka : nr, aka: c.aka || '', description: C.cut(c.description, 200),
        url: C.contractUrl(c.id), scope: scope_entry(scope), tender: tr ? c.tender : null, archived: !!c.archived,
        start: iso(sp.start), last: iso(sp.last), solid_start: iso(sp.solid_start), solid_end: iso(sp.solid_end),
        lead: sp.lead ? [iso(sp.lead[0]), iso(sp.lead[1])] : null, gap: sp.gap ? [iso(sp.gap[0]), iso(sp.gap[1])] : null,
        kind: sp.kind, risk: r.risk, inherits: inherits, title: lines.filter(Boolean).join('\n')
      };
    });

    var scope_list = Array.from(scopes.values()).sort(C.byId);
    return { today: iso(today), scopes: scope_list, contracts: contracts_out, tenders: tenders_out };
  }

  return { FINAL_STATES: FINAL_STATES, EXCLUDED: EXCLUDED, DONE_STATES: DONE_STATES, contract_span: contract_span, tender_span: tender_span,
    overrun_days: overrun_days, build: build };
});
