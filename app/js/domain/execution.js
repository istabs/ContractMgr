// The plan of execution of a contract spread over the months (contracts/execution.py, CTR-0012, CTR-0013), and the
// forecast of the years from the contract value (CTR-0015). Charges come in as [key, forecast, plan, real] with
// amounts in cents (or null); from there on amounts are euros in floating point, as the original computes them, so
// that the months and the years come out as the original's to the last digit. Days are YYYY-MM-DD.
// @relation(CTR-0013, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./days.js') : root.CM.days);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).execution = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D) {
  'use strict';

  // Python's \d is a decimal digit of any script, which int() reads (days.digits)
  var KEY = /^(\p{Nd}{4})(?:-(?:Q([1-4])|M(0?[1-9]|1[0-2])))?(-e)?$/iu;
  var DISTRIBUTIONS = ['9x5', '24x7', 'monthly', 'annual'];

  // The charge of a period, by source: the budget (plan and, with none, the forecast) or the tracking (real, else plan)
  var SOURCES = {
    budget: function (f) { return f.plan !== null ? f.plan : f.forecast; },
    tracking: function (f) { return f.real !== null ? f.real : f.plan; }
  };

  var strip = D.strip; // Python's str.strip()

  // The period of a key: {key, year, kind, first, count, effort}, first being the first month (1-12) and count the
  // number of months; null when the key is not a period.
  // @relation(CTR-0012, scope=function)
  function parse_key(key) {
    var m = KEY.exec(strip(String(key)));
    if (!m) return null;
    var year = D.digits(m[1]), effort = !!m[4];
    if (m[2]) return { key: key, year: year, kind: 'quarter', first: (+m[2] - 1) * 3 + 1, count: 3, effort: effort };
    if (m[3]) return { key: key, year: year, kind: 'month', first: +m[3], count: 1, effort: effort };
    return { key: key, year: year, kind: 'year', first: 1, count: 12, effort: effort };
  }

  // The key of a period as it is written (CTR-0016): 2026, 2026-Q2, 2026-M04, with -e for effort.
  // @relation(CTR-0016, scope=function)
  function canonical_key(period) {
    var y = String(period.year);
    var base = period.kind === 'year' ? y : period.kind === 'quarter' ? y + '-Q' + (Math.floor((period.first - 1) / 3) + 1)
      : y + '-M' + String(period.first).padStart(2, '0');
    return base + (period.effort ? '-e' : '');
  }

  // The day number of the first of `month` of `year` (13 is January of the next year).
  function day(year, month) { return D.number(D.make(year + Math.floor((month - 1) / 12), (month - 1) % 12 + 1, 1)); }

  var euros = function (cents) { return cents === null || cents === undefined ? null : cents / 100; };

  // The periods of a contract, in order (the longest first when they begin together): each as parse_key plus
  // forecast, plan, real and amount (by source). Keys that are not periods go to invalid. Returns [list, invalid].
  // @relation(CTR-0013, scope=function)
  function entries(charges, source) {
    var amount_of = SOURCES[source || 'budget'];
    var out = [], invalid = [];
    charges.forEach(function (charge) {
      var period = parse_key(charge[0]);
      if (period === null) { invalid.push(charge[0]); return; }
      var fields = { forecast: euros(charge[1]), plan: euros(charge[2]), real: euros(charge[3]) };
      out.push(Object.assign(period, fields, { amount: amount_of(fields) }));
    });
    out.sort(function (a, b) { return a.year - b.year || a.first - b.first || b.count - a.count || a.effort - b.effort; });
    return [out, invalid];
  }

  // The charge of a period spread over its months, given the days in force (start to end included, null for no
  // limit). Returns [outside, months], months being [year, month, amount] of the months that get something.
  // @relation(CTR-0013, scope=function)
  function allocate(entry, start, end) {
    var lo = start === null || start === undefined ? -Infinity : D.number(start);
    var hi = end === null || end === undefined ? Infinity : D.number(end) + 1;
    var spans = [];
    for (var i = 0; i < entry.count; i++) {
      var month = entry.first + i, a = day(entry.year, month), b = day(entry.year, month + 1);
      spans.push([month, a, b, Math.max(0, Math.min(b, hi) - Math.max(a, lo))]);
    }
    var outside = spans.every(function (s) { return s[3] === 0; });
    var weights = spans.map(function (s) {
      if (outside) return entry.effort ? s[2] - s[1] : 1;
      return entry.effort ? s[3] : (s[3] ? 1 : 0);
    });
    var total = weights.reduce(function (t, w) { return t + w; }, 0);
    var amount = entry.amount || 0;
    var months = [];
    weights.forEach(function (w, j) { if (w > 0) months.push([entry.year, spans[j][0], amount * w / total]); });
    return [outside, months];
  }

  // Every period of a contract spread over the months. Returns [items, invalid]: each item is an entry plus outside
  // and months.
  // @relation(CTR-0013, scope=function)
  function spread(charges, start, end, source) {
    var listed = entries(charges, source);
    var items = listed[0].map(function (e) {
      var r = allocate(e, start, end);
      return Object.assign({}, e, { outside: r[0], months: r[1] });
    });
    return [items, listed[1]];
  }

  // The year `year` of spread periods: its periods, the charge of each month (12 values), the sum of each field and
  // of the charge (null when no period has it), and the periods with a charge outside the days in force.
  function year_of(items, year) {
    var own = items.filter(function (e) { return e.year === year; });
    var months = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    own.forEach(function (e) { e.months.forEach(function (m) { months[m[1] - 1] += m[2]; }); });
    var total = function (field) {
      if (!own.some(function (e) { return e[field] !== null; })) return null;
      return D.sum(own.map(function (e) { return e[field] || 0; }));
    };
    return { items: own, months: months, forecast: total('forecast'), plan: total('plan'), real: total('real'),
      amount: total('amount'), outside: own.filter(function (e) { return e.outside && e.amount; }) };
  }

  // ---- the forecast of the years from the contract value (CTR-0015) ----

  // The holidays of Lisbon in `year`: the national ones, those from Easter (Good Friday, Easter, Corpus Christi) and
  // the municipal one (Saint Anthony, 13 June). Sorted days.
  // @relation(CTR-0015, scope=function)
  function holidays(year) {
    var fl = Math.floor;
    var a = year % 19, b = fl(year / 100), c = year % 100;
    var d = fl(b / 4), e = b % 4, f = fl((b + 8) / 25);
    var g = fl((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30;
    var i = fl(c / 4), k = c % 4;
    var l = ((32 + 2 * e + 2 * i - h - k) % 7 + 7) % 7;
    var m = fl((a + 11 * h + 22 * l) / 451);
    var n = h + l - 7 * m + 114;
    var easter = D.make(year, fl(n / 31), n % 31 + 1);
    var fixed = [[1, 1], [4, 25], [5, 1], [6, 10], [6, 13], [8, 15], [10, 5], [11, 1], [12, 1], [12, 8], [12, 25]];
    var all = new Set(fixed.map(function (md) { return D.make(year, md[0], md[1]); }));
    [D.add(easter, -2), easter, D.add(easter, 60)].forEach(function (x) { all.add(x); });
    return Array.from(all).sort();
  }

  // The contract value (cents) spread over the years of its term, as {year: euros}, or null when there is nothing to
  // count. start and end are days, the last one included. 9x5 weighs every Lisbon working day the same, 24x7 every
  // day, monthly every month begun, annual every year begun (one invoice a year, in the month the contract starts).
  // December is paid in the next year, except in the last year of the term. Amounts are rounded to the cent and the
  // last year takes the difference, so that they add up to the value.
  // @relation(CTR-0015, scope=function)
  function forecast_by_year(value, start, end, mode) {
    var cache = new Map();
    var per_month = new Map(), count = 0; // "year-month" -> [year, month, weight], in order
    var y0 = D.year(start), y1 = D.year(end);
    if (mode === 'annual') {
      for (var year = y0; year <= y1; year++) { per_month.set(year + '-' + D.month(start), [year, D.month(start), 1]); count += 1; }
    } else {
      for (var n = D.number(start), last = D.number(end); n <= last; n++) {
        var day_ = D.iso(n), y = D.year(day_), mo = D.month(day_), key = y + '-' + mo;
        if (mode === 'monthly') {
          if (!per_month.has(key)) { per_month.set(key, [y, mo, 1]); count += 1; }
          continue;
        }
        if (mode === '9x5') {
          if (!cache.has(y)) cache.set(y, new Set(holidays(y)));
          if (D.weekday(day_) >= 5 || cache.get(y).has(day_)) continue;
        }
        if (per_month.has(key)) per_month.get(key)[2] += 1;
        else per_month.set(key, [y, mo, 1]);
        count += 1;
      }
    }
    if (!count) return null;
    var years = new Map();
    for (var yy = y0; yy <= y1; yy++) years.set(yy, 0);
    var v = value / 100;
    per_month.forEach(function (p) {
      var paid = p[1] === 12 && p[0] < y1 ? p[0] + 1 : p[0];
      years.set(paid, years.get(paid) + v * p[2] / count);
    });
    var order = Array.from(years.keys()).sort(function (a, b) { return a - b; });
    var rest = D.round(v, 2);
    order.slice(0, -1).forEach(function (yr) { years.set(yr, D.round(years.get(yr), 2)); rest -= years.get(yr); });
    years.set(order[order.length - 1], D.round(rest, 2));
    var out = {};
    order.forEach(function (yr) { out[yr] = years.get(yr); });
    return out;
  }

  return { DISTRIBUTIONS: DISTRIBUTIONS, parse_key: parse_key, canonical_key: canonical_key, entries: entries, allocate: allocate,
    spread: spread, year_of: year_of, holidays: holidays, forecast_by_year: forecast_by_year };
});
