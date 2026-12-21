// The data of the Budget report (BUD-0001 to BUD-0004) and of the Fulfilment Plan (FUL-0001 to FUL-0003),
// dashboard/budget.py: the charges of the contracts in a year spread over the months and filed under the scope tree.
// The budget takes the plan and, with none, the forecast; the fulfilment plan (source "tracking") the real and, with
// none, the plan. Amounts are euros in floating point, as the original computes and sends them (execution.js); the
// browser groups the months into periods and draws the chart and the table (budget-core.js).
// @relation(BUD-0001, scope=file)
// @relation(FUL-0001, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../days.js') : root.CM.days, node ? require('../execution.js') : root.CM.execution,
    node ? require('../budgeting.js') : root.CM.budgeting, node ? require('./common.js') : root.CM.reports.common);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).reports = root.CM.reports || {}).budget = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, X, B, C) {
  'use strict';

  var NO_SCOPE = { key: 'none', name: 'No scope' };

  // The scope of a contract as one level per ancestor, from the root down: [{key, name}]; a contract without a scope
  // is filed under 'No scope' (BUD-0002).
  // @relation(BUD-0002, scope=function)
  function levels(m, c) {
    var scope = C.scopeOf(m, c);
    if (!scope) return [{ key: NO_SCOPE.key, name: NO_SCOPE.name }];
    var ids = m.tree.get(scope).ancestors.concat([scope]);
    return ids.map(function (id, n) { return { key: ids.slice(0, n + 1).join('/'), name: m.scope.get(id).name }; });
  }

  function period_line(item, source) {
    var amount = item.amount === null ? '—' : D.fixed(item.amount, 2);
    return item.key + ': ' + amount + (source === 'tracking' && item.real !== null ? ' (real)' : '') +
      (item.outside && item.amount ? ' (outside the term)' : '');
  }

  // "a.rstrip('. ').strip()" of Python: dots and spaces off the end, then white space off both ends
  function trimmed(aka) {
    var s = String(aka || ''), n = s.length;
    while (n > 0 && (s[n - 1] === '.' || s[n - 1] === ' ')) n--;
    return D.strip(s.slice(0, n));
  }

  function sort_key(a, b) {
    var x = a.start === null, y = b.start === null;
    if (x !== y) return x ? 1 : -1;
    if (a.start !== b.start) return a.start < b.start ? -1 : 1;
    return C.compareFolded(a.aka, b.aka) || C.compareFolded(a.nr, b.nr);
  }

  // The budget of `year` (by default the year after today's); with source "tracking" the fulfilment plan (by default
  // this year). A year that has no charge is replaced by the default, else the last year that has one.
  // @relation(BUD-0001, scope=function)
  // @relation(FUL-0001, scope=function)
  // @relation(FUL-0002, scope=function)
  function build(m, today, year, source) {
    source = source || 'budget';
    var rows = C.contracts(m).map(function (c) {
      var v = B.vigencia(c);
      var charges = B.charges_of(c).map(function (x) { return [x.key, x.forecast, x.plan, x.real]; });
      return [c, v[0], v[1], X.spread(charges, v[0], v[1], source)[0]];
    });

    var thisYear = D.year(today);
    var fallback = source === 'budget' ? thisYear + 1 : thisYear; // the budget always offers next year
    var set = new Set();
    rows.forEach(function (r) { r[3].forEach(function (e) { if (e.amount !== null) set.add(e.year); }); });
    if (source === 'budget') set.add(fallback);
    var years = Array.from(set).sort(function (a, b) { return a - b; });
    year = years.indexOf(year) >= 0 ? year : years.indexOf(fallback) >= 0 ? fallback : years.length ? years[years.length - 1] : fallback;

    var contracts = [], unplanned = [];
    rows.forEach(function (r) {
      var c = r[0], start = r[1], end = r[2], charge = X.year_of(r[3], year);
      var common = {
        id: c.id, nr: C.contractNumber(c), aka: trimmed(c.aka) || C.firstLine(c.description, 120),
        supplier: C.supplierName(m, c), start: start || null, end: end || null, url: C.contractUrl(c.id)
      };
      if (charge.amount !== null) {
        contracts.push(Object.assign(common, {
          levels: levels(m, c), amount: D.round(charge.amount, 2),
          months: charge.months.map(function (x) { return D.round(x, 6); }),
          plan: charge.plan === null ? null : D.round(charge.plan, 2),
          real: charge.real === null ? null : D.round(charge.real, 2),
          outside: charge.outside.map(function (e) { return e.key; }),
          lines: charge.items.map(function (e) { return period_line(e, source); }), archived: !!c.archived
        }));
      } else if (start && end && D.year(start) <= year && year <= D.year(end)) {
        unplanned.push(Object.assign(common, { value: c.value === null || c.value === undefined ? null : c.value / 100 }));
      }
    });
    contracts.sort(sort_key);
    unplanned.sort(function (a, b) { return C.compareFolded(a.nr, b.nr); });
    return { source: source, today: today, year: year, years: years, contracts: contracts, unplanned: unplanned };
  }

  // The year asked in the address (?year=) as the views of the budget, the fulfilment plan and the priority read it:
  // digits between 2000 and 2100, else null (the report's default). Digits of another script are read as int() reads
  // them; a text the original's int() refuses (a superscript ², which isdigit() accepts) fails there and is null here.
  var DIGITS = /^\p{Nd}+$/u;
  function year_param(text) {
    text = String(text === null || text === undefined ? '' : text);
    if (!DIGITS.test(text)) return null;
    var year = D.digits(text);
    return year >= 2000 && year <= 2100 ? year : null;
  }

  // The card of the dashboard (DSH-0006): the year of the budget and the sum of its amounts, as the original's view
  // adds them (Python's sum() of floats).
  // @relation(DSH-0006, scope=function)
  function total(data) { return D.sum(data.contracts.map(function (c) { return c.amount; })); }

  return { NO_SCOPE: NO_SCOPE, levels: levels, build: build, total: total, year_param: year_param };
});
