// The data of the Duration by procedure type report (dashboard/durations.py, DUR-0001 to DUR-0003): for each procedure
// type, the days each state of the workflow is estimated to take (the offsets of the type) against the average of
// its tenders (the real dates of their phases). The duration of a state is the real date of its phase minus the real
// date of the phase before it; cancelled and lost tenders are not counted, nor intervals with a date missing or
// negative. `build(m, code)`.
// @relation(DUR-0001, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../days.js') : root.CM.days, node ? require('../names.js') : root.CM.names,
    node ? require('./common.js') : root.CM.reports.common);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).reports = root.CM.reports || {}).durations = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, N, C) {
  'use strict';

  // phase -> the state whose duration it measures, and the phase before it
  var PHASES = [['start', 'Start', 'go'], ['reqs', 'Modelação', 'start'], ['ismn', 'ISMN', 'reqs'], ['prep', 'Preparação', 'ismn'],
    ['tramit', 'Tramitação', 'prep'], ['contr', 'Contrato', 'tramit'], ['done', 'TdC', 'contr'], ['handover', 'Entrega', 'done']];
  var COLORS = ['#4e79a7', '#f28e2b', '#59a14f', '#b07aa1', '#e15759', '#76b7b2', '#edc948', '#9c755f'];
  var EXCLUDED = ['cancelado', 'perdido'];
  var MONTH = 30.44;
  var UNTIL_DONE = ['start', 'reqs', 'ismn', 'prep', 'tramit', 'contr', 'done'];

  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var round1 = function (n) { return n === null ? null : D.round(n, 1); };
  var or0 = function (v) { return v === null || v === undefined ? 0 : v; };
  var orNull = function (v) { return v === undefined ? null : v; };

  function estimate(offsets, key, prev) {
    var here = own(offsets, key) ? offsets[key] : null;
    var before = own(offsets, prev) ? offsets[prev] : prev === 'go' ? 0 : null;
    return here === null || before === null ? null : here - before;
  }

  // A percentage as text with a point
  function width(value, scale) { return D.fixed(value / scale * 100, 2); }

  // A share of the bar large enough to carry its text; the original divides by the total (a total of 0 from offsets
  // that go back fails there: no text here)
  function wide(value, total) { return total !== 0 && value / total > 0.07; }

  function bar(label, rows, key, scale, tip) {
    var total = D.sum(rows.map(function (r) { return or0(r[key]); }));
    var segments = rows.filter(function (r) { return r[key]; }).map(function (r) {
      return { label: r.label, value: r[key], color: r.color, text: wide(r[key], total) ? D.g(r[key]) + 'd' : '',
        title: r.label + ': ' + D.g(r[key]) + ' days (' + tip + ')', grow: D.fixed(r[key], 3) };
    });
    return { label: label, total: D.round(total, 1), width: width(total, scale), segments: segments };
  }

  // The procedure types in the order of the buttons: by code, case folded (TenderType's default order, Lower("code") in
  // the database's collation, breaks the ties)
  function types_of(m) {
    var base = C.sorted(m.types, function (a, b) { return N.compare_lower_database(a.code, b.code) || C.byId(a, b); });
    return C.sorted(base, function (a, b) { return C.compareFolded(a.code, b.code); });
  }

  // The report for the type with `code` (by default the first with tenders).
  // @relation(DUR-0001, scope=function)
  // @relation(DUR-0002, scope=function)
  // @relation(DUR-0003, scope=function)
  function build(m, code) {
    var types = types_of(m);
    var by_type = new Map();
    types.forEach(function (t) { by_type.set(t.id, []); });
    m.tenders.forEach(function (t) {
      if (EXCLUDED.indexOf(t.state) >= 0 || !t.tender_type || !by_type.has(t.tender_type)) return;
      var reals = {}, phases = C.phases(t);
      Object.keys(phases).forEach(function (k) { reals[k] = phases[k][1]; });
      by_type.get(t.tender_type).push(reals);
    });
    var buttons = types.map(function (t) { return { code: t.code, description: t.description || '', count: by_type.get(t.id).length }; });
    var chosen = types.find(function (t) { return t.code === code; }) || types.find(function (t) { return by_type.get(t.id).length; }) ||
      (types.length ? types[0] : null);
    if (!chosen) return { buttons: buttons, type: null };

    var offsets = chosen.phase_offsets || {}, dates = by_type.get(chosen.id);
    var rows = PHASES.map(function (p, i) {
      var key = p[0], prev = p[2];
      var days = dates.filter(function (d) { return d[key] && d[prev]; }).map(function (d) { return D.between(d[prev], d[key]); })
        .filter(function (n) { return n >= 0; });
      var avg = days.length ? days.reduce(function (t, n) { return t + n; }, 0) / days.length : null;
      var est = estimate(offsets, key, prev);
      return { key: key, label: p[1], color: COLORS[i], est: est, avg: round1(avg), n: days.length,
        diff: est === null || avg === null ? null : round1(avg - est) };
    });

    function verified(keys) {
      var sel = rows.filter(function (r) { return keys.indexOf(r.key) >= 0 && r.avg !== null; }).map(function (r) { return r.avg; });
      return sel.length ? D.sum(sel) : null;
    }
    var go_to_ismn = orNull(chosen.days_go_to_ismn), prep_to_done = orNull(chosen.days_prep_to_done), days_total = orNull(chosen.days_total);
    var months = orNull(chosen.months);
    var frames = [['go → ismn', go_to_ismn, ['start', 'reqs', 'ismn']], ['ismn → done', prep_to_done, ['prep', 'tramit', 'contr', 'done']],
      ['total', days_total, UNTIL_DONE]];
    var summary = frames.map(function (f) { return { label: f[0], estimated: f[1], verified: round1(verified(f[2])) }; });
    var aggregate = or0(go_to_ismn) + or0(prep_to_done);
    var sums = {};
    ['est', 'avg'].forEach(function (k) { sums[k] = D.sum(rows.map(function (r) { return or0(r[k]); })); });
    var scale = Math.max(1, sums.est, sums.avg, aggregate);
    var bars = [];
    if (aggregate > 0) {
      var parts = [['go → ismn', go_to_ismn, '#d37295'], ['ismn → done', prep_to_done, '#7f7f7f']];
      bars.push({ label: 'Aggregate estimate', total: aggregate, width: width(aggregate, scale), months: months,
        segments: parts.filter(function (p) { return p[1]; }).map(function (p) {
          return { label: p[0], value: p[1], color: p[2], text: p[1] / aggregate > 0.07 ? D.g(p[1]) + 'd' : '',
            title: p[0] + ': ' + D.g(p[1]) + ' days (timeframe)', grow: String(p[1]) };
        }) });
    }
    bars.push(bar('Detailed estimate', rows, 'est', scale, 'estimated'));
    bars.push(bar('Current records', rows, 'avg', scale, 'verified average'));
    return {
      buttons: buttons,
      type: { code: chosen.code, description: chosen.description || '', count: dates.length, months: months,
        months_in_days: months === null ? null : D.round(months * MONTH, 1) },
      summary: summary, bars: bars, rows: rows
    };
  }

  return { PHASES: PHASES, COLORS: COLORS, EXCLUDED: EXCLUDED, MONTH: MONTH, build: build };
});
