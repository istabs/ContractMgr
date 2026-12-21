// The numbers of the dashboard (dashboard/services.py, DSH-0001 to DSH-0006): tenders in progress by state, contracts
// in force today, contracts ending without continuity, contracts at risk from a late tender. Read only: `overview(m,
// today)` reads the model and returns plain data the page draws. Days are YYYY-MM-DD, amounts integer cents.
// @relation(DSH-0001, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../days.js') : root.CM.days, node ? require('../workflow.js') : root.CM.workflow,
    node ? require('../forecast.js') : root.CM.forecast, node ? require('../budgeting.js') : root.CM.budgeting,
    node ? require('./common.js') : root.CM.reports.common);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).reports = root.CM.reports || {}).dashboard = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, W, F, B, C) {
  'use strict';

  var AHEAD_MONTHS = 6; // contracts ending within this many months are looked at (DSH-0004)
  var AHEAD_MAX = 8; // and this many are listed
  var GAP_DAYS = 30; // a contract that starts up to this many days after another ends continues it
  var FUNNEL = Object.keys(W.STATES).filter(function (code) { return W.CLOSED.indexOf(code) < 0; }); // a tender in progress
  var ACTIVE = FUNNEL.filter(function (code) { return code !== W.INITIAL_STATE; }); // in progress and past Lead (DSH-0002)

  var vigencia = B.vigencia;

  // `day` moved by `months`, held to the last day of the month (add_months). Past the years 1 to 9999, where the
  // original's date() fails, it is held to the first or the last day a file can hold.
  function add_months(day, months) {
    var index = D.year(day) * 12 + D.month(day) - 1 + months;
    var year = Math.floor(index / 12), month = index - year * 12 + 1;
    if (year < 1) return '0001-01-01';
    if (year > 9999) return '9999-12-31';
    var first = D.number(D.make(year, month, 1));
    var length = (month === 12 ? D.number(D.make(year + 1, 1, 1)) : D.number(D.make(year, month + 1, 1))) - first;
    return D.make(year, month, Math.min(+day.slice(8, 10), length));
  }

  // The estimated end of a tender in progress (DSH-0005): the forecast end of its workflow Gantt (TND-0021); without
  // one, the planned date of the visas or of the contract, or null. `phases` is {key: [due, real]}.
  // @relation(DSH-0005, scope=function)
  function estimate_end(phases, today) {
    var forecast = F.forecast_end(phases, today);
    if (forecast) return forecast;
    return C.pair(phases, 'done')[0] || C.pair(phases, 'contr')[0] || null;
  }

  // Does the contract go on after its end (DSH-0004)? Another contract of its scope ends later and starts at most
  // GAP_DAYS after this one ends (or has no known start), or a tender in progress is in its scope. `kind` is
  // 'contract' or 'real' (the spans of vigencia); `others` is {scope id: [rows]}, `active_scopes` a Set of scope ids.
  // @relation(DSH-0004, scope=function)
  function continues(row, kind, others, active_scopes) {
    var end = row.spans[kind][1];
    if (row.scope_id === null || row.scope_id === undefined) return false;
    if (active_scopes.has(row.scope_id)) return true;
    var list = others.get(row.scope_id) || [];
    var limit = D.number(end) + GAP_DAYS;
    return list.some(function (other) {
      var start = other.spans[kind][0], other_end = other.spans[kind][1];
      return other !== row && other_end && other_end > end && (!start || D.number(start) <= limit);
    });
  }

  // `paths` keeps the text of each scope's path, made once however many contracts it has
  function contract_row(m, c, paths) {
    var v = vigencia(c), scope = C.scopeOf(m, c);
    if (scope && !paths.has(scope)) {
      var node = m.tree.get(scope);
      paths.set(scope, node ? node.namePath.slice(1).split('/').join(' › ') : '');
    }
    return {
      contract: c, pk: c.id, nr: C.contractNumber(c), name: c.aka || C.firstLine(c.description, 120),
      scope_id: scope, scope: scope ? paths.get(scope) : '',
      start: v[0], end: v[1], spans: v[2], planned: c.starts_on || c.contract_date || null,
      value: c.value === undefined ? null : c.value, archived: !!c.archived, tender_id: C.get(m.tender, c.tender) ? c.tender : null
    };
  }

  // Everything the dashboard shows, as of `today` (dashboard/services.py overview).
  // @relation(DSH-0001, scope=function)
  // @relation(DSH-0002, scope=function)
  // @relation(DSH-0003, scope=function)
  // @relation(DSH-0004, scope=function)
  // @relation(DSH-0005, scope=function)
  function overview(m, today) {
    var paths = new Map();
    var rows = C.contracts(m).map(function (c) { return contract_row(m, c, paths); });

    // tenders in progress, by state (DSH-0002); archived ones are not counted
    var tenders = C.tenders(m).filter(function (t) { return !t.archived; });
    var by_state = {};
    FUNNEL.forEach(function (code) { by_state[code] = 0; });
    tenders.forEach(function (t) { if (Object.prototype.hasOwnProperty.call(by_state, t.state)) by_state[t.state] += 1; });
    var active = tenders.filter(function (t) { return ACTIVE.indexOf(t.state) >= 0; });
    var most = Math.max.apply(null, [1].concat(FUNNEL.map(function (code) { return by_state[code]; })));
    var funnel = FUNNEL.map(function (code) {
      return { state: code, label: W.label(code), count: by_state[code], height: Math.max(4, D.round(by_state[code] / most * 48, 0)) };
    });

    // contracts in force today (DSH-0003)
    var live = rows.filter(function (r) { return !r.archived && r.start && r.end && r.start <= today && today <= r.end; });
    var live_value = live.reduce(function (t, r) { return t + (r.value || 0); }, 0);

    // ending within the horizon with no continuity (DSH-0004)
    var horizon = add_months(today, AHEAD_MONTHS);
    var by_scope = new Map();
    rows.forEach(function (r) {
      if (!by_scope.has(r.scope_id)) by_scope.set(r.scope_id, []);
      by_scope.get(r.scope_id).push(r);
    });
    var active_scopes = new Set();
    active.forEach(function (t) { var s = C.scopeOf(m, t); if (s) active_scopes.add(s); });
    var ending = live.filter(function (r) {
      return r.end <= horizon && !['contract', 'real'].some(function (k) { return r.spans[k][1] && continues(r, k, by_scope, active_scopes); });
    }).sort(function (a, b) { return (a.end < b.end ? -1 : a.end > b.end ? 1 : 0) || C.byId(a.contract, b.contract); });

    // contracts not yet started that wait for a tender ending after their planned start (DSH-0005)
    var by_tender = new Map();
    rows.forEach(function (r) {
      if (!r.tender_id) return;
      if (!by_tender.has(r.tender_id)) by_tender.set(r.tender_id, []);
      by_tender.get(r.tender_id).push(r);
    });
    var at_risk = [];
    active.forEach(function (t) {
      var phases = C.phases(t), own = by_tender.get(t.id) || [];
      var signed = own.some(function (r) { return r.contract.contract_date && r.contract.contract_date <= today; });
      if (C.pair(phases, 'handover')[1] || signed) return;
      var end = estimate_end(phases, today);
      if (!end) return;
      own.forEach(function (r) {
        if (r.archived || !r.planned || !r.start || r.start <= today) return;
        var delay = D.between(r.planned, end);
        if (delay > 0) at_risk.push(Object.assign({}, r, { delay: delay, estimated: end, tender: t }));
      });
    });
    at_risk.sort(function (a, b) { return (a.planned < b.planned ? -1 : a.planned > b.planned ? 1 : 0) || C.byId(a.contract, b.contract); });

    return {
      today: today, year: D.year(today), funnel: funnel,
      active_count: active.length, lead_count: by_state[W.INITIAL_STATE], tramitacao_count: by_state.tramitacao,
      live_count: live.length, live_value: live_value, horizon_months: AHEAD_MONTHS,
      ending: ending.slice(0, AHEAD_MAX), ending_total: ending.length, ending_more: Math.max(0, ending.length - AHEAD_MAX),
      at_risk: at_risk
    };
  }

  return { AHEAD_MONTHS: AHEAD_MONTHS, AHEAD_MAX: AHEAD_MAX, GAP_DAYS: GAP_DAYS, FUNNEL: FUNNEL, ACTIVE: ACTIVE, vigencia: vigencia,
    add_months: add_months, estimate_end: estimate_end, continues: continues, overview: overview };
});
