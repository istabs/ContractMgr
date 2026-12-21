// The budgeting of a contract: the forecast, plan and real of each year and the periods that are not years
// (contracts/services.py, CTR-0014 to CTR-0016), without writing anything: each change takes a contract and returns
// its charges afterwards, or throws a BudgetError (and then nothing changed, as the original's transaction).
// A contract is {value (cents or null), contract_date, starts_on, ends_on, real_starts_on, real_ends_on,
// forecast_dist, charges: [{key, forecast, plan, real}] (cents or null)}. Days are YYYY-MM-DD.
// @relation(CTR-0014, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./days.js') : root.CM.days, node ? require('./execution.js') : root.CM.execution,
    node ? require('./names.js') : root.CM.names, node ? require('../util.js') : root.CM.util);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).budgeting = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, X, N, U) {
  'use strict';

  var BUDGET_FIELDS = ['forecast', 'plan', 'real'];
  var BALANCED_FIELDS = ['forecast', 'plan']; // the amount still missing goes to the next year; the real is what happened
  var FORECAST_DISTS = [['manual', 'Manual'], ['9x5', '9x5 (Lisbon working days)'], ['24x7', 'Daily'], ['monthly', 'Monthly'],
    ['annual', 'Annual']];
  // A year: four decimal digits of any script (Python's \d), a final line break allowed (Python's $)
  var YEAR_KEY = /^\p{Nd}{4}\n?$/u;
  var year_key = function (key) { return YEAR_KEY.test(key); };

  function BudgetError(message) {
    var e = new Error(message);
    e.name = 'BudgetError';
    Object.setPrototypeOf(e, BudgetError.prototype);
    return e;
  }
  BudgetError.prototype = Object.create(Error.prototype, { constructor: { value: BudgetError } });

  // The charges as the original's database gives them: by key, in its collation.
  function charges_of(contract) {
    return (contract.charges || []).slice().sort(function (a, b) { return N.compare_database(a.key, b.key); });
  }
  var copy = function (charges) { return charges.map(function (c) { return { key: c.key, forecast: c.forecast, plan: c.plan, real: c.real }; }); };
  var amount_ok = function (a) { return a === null || (Number.isSafeInteger(a) && a >= 0); }; // whole cents, not negative

  // When the contract is in force (DSH-0003): the real dates and, where missing, the contractual ones; with no
  // contractual start, the contract date. Returns [start, end, {contract: [start, end], real: [start, end]}].
  // @relation(DSH-0003, scope=function)
  function vigencia(contract) {
    var begin = contract.starts_on || contract.contract_date || null, planned_end = contract.ends_on || null;
    var real = [contract.real_starts_on || begin, contract.real_ends_on || planned_end];
    return [real[0], real[1], { contract: [begin, planned_end], real: real }];
  }

  // The years the contract is in force, from its start to its end; none while either is unknown.
  // @relation(CTR-0014, scope=function)
  function term_years(contract) {
    var v = vigencia(contract), out = [];
    if (v[0] && v[1] && v[1] >= v[0]) for (var y = D.year(v[0]); y <= D.year(v[1]); y++) out.push(y);
    return out;
  }

  // {year: charge} of the charges whose key is a year (a later key of the same year wins, as a dict)
  function year_charges(charges) {
    var out = new Map();
    charges_of({ charges: charges }).forEach(function (c) { if (year_key(c.key)) out.set(D.digits(c.key.trim()), c); });
    return out;
  }

  // One amount of a year set in `charges` (changed in place): the charge of the year is made on demand and dropped
  // when it is left empty.
  function write(charges, year, field, amount) {
    var key = String(year);
    var i = charges.findIndex(function (c) { return c.key === key; });
    var charge = i >= 0 ? charges[i] : { key: key, forecast: null, plan: null, real: null };
    charge[field] = amount;
    var empty = BUDGET_FIELDS.every(function (f) { return charge[f] === null; });
    if (empty) { if (i >= 0) charges.splice(i, 1); return; }
    if (i < 0) charges.push(charge);
  }

  // The charges after setting the forecast, plan or real of a year (null clears it). For the forecast and the plan,
  // what is missing to reach the value of the contract then goes to the next year, if it is a year of the term,
  // whatever the other years hold; if the other years already pass the value the change is refused.
  // @relation(CTR-0014, scope=function)
  function set_budget_amount(contract, year, field, amount) {
    if (BUDGET_FIELDS.indexOf(field) < 0) throw BudgetError('Unknown amount.');
    if (!amount_ok(amount)) throw BudgetError('Use a positive amount with at most two decimals.');
    var charges = copy(contract.charges || []);
    var term = term_years(contract);
    if (!year_charges(charges).has(year) && term.indexOf(year) < 0) throw BudgetError(year + ' is not a year of this contract.');
    write(charges, year, field, amount);
    var following = year + 1;
    if (BALANCED_FIELDS.indexOf(field) >= 0 && contract.value !== null && contract.value !== undefined && term.indexOf(following) >= 0) {
      var others = 0;
      year_charges(charges).forEach(function (c, y) { if (y !== following) others += c[field] || 0; });
      var rest = contract.value - others;
      if (rest < 0) {
        throw BudgetError('The ' + field + ' of the other years is ' + U.moneyText(-rest) + ' above the value of the contract, so ' +
          following + ' would need a negative ' + field + '.');
      }
      write(charges, following, field, rest);
    }
    return charges;
  }

  // The value of the contract spread over the years of its term as forecast (CTR-0015); manual only records the mode.
  // The forecast of those years is replaced; the plan and the real are not touched.
  // Returns {years: {year: cents}, charges, forecast_dist}.
  // @relation(CTR-0015, scope=function)
  function distribute_forecast(contract, mode) {
    if (!FORECAST_DISTS.some(function (d) { return d[0] === mode; })) throw BudgetError('Unknown distribution.');
    var charges = copy(contract.charges || []), years = {};
    if (mode !== 'manual') {
      var v = vigencia(contract), start = v[0], end = v[1];
      if (contract.value === null || contract.value === undefined || !start || !end || end < start) {
        throw BudgetError('The distribution needs the value of the contract and its start and end.');
      }
      var spread = X.forecast_by_year(contract.value, start, end, mode);
      if (spread === null) throw BudgetError('The term has nothing to count.');
      Object.keys(spread).forEach(function (y) {
        years[y] = U.centsOf(D.fixed(spread[y], 2));
        write(charges, +y, 'forecast', years[y]);
      });
    }
    return { years: years, charges: charges, forecast_dist: mode };
  }

  // What the budgeting area of a contract shows (CTR-0014): a row per year of the term (and per year outside it that
  // already has an amount), totals, what is missing to reach the value, and the periods that are not years.
  // @relation(CTR-0014, scope=function)
  function budget_table(contract) {
    var in_term = term_years(contract);
    var charges = charges_of(contract);
    var by_year = year_charges(charges);
    var years = Array.from(new Set(in_term.concat(Array.from(by_year.keys())))).sort(function (a, b) { return a - b; });
    var rows = years.map(function (year) {
      var c = by_year.get(year);
      var row = { year: year, outside: in_term.length > 0 && in_term.indexOf(year) < 0 };
      BUDGET_FIELDS.forEach(function (f) { row[f] = c ? c[f] : null; });
      row.deviation = row.real !== null && row.plan !== null ? row.real - row.plan : null;
      return row;
    });
    var totals = {};
    BUDGET_FIELDS.forEach(function (f) { totals[f] = rows.reduce(function (t, r) { return t + (r[f] || 0); }, 0); });
    var has_value = contract.value !== null && contract.value !== undefined;
    var missing = {};
    BALANCED_FIELDS.forEach(function (f) { missing[f] = has_value ? contract.value - totals[f] : null; });
    var v = vigencia(contract);
    var others = charges.filter(function (c) { return !year_key(c.key); });
    var listed = X.entries(others.map(function (c) { return [c.key, c.forecast, c.plan, c.real]; }))[0];
    var by_key = new Map(others.map(function (c) { return [c.key, c]; }));
    var other = listed.map(function (e) {
      var c = by_key.get(e.key);
      return { key: c.key, forecast: c.forecast, plan: c.plan, real: c.real, outside: !!e.amount && X.allocate(e, v[0], v[1])[0] };
    });
    var seen = new Set(listed.map(function (e) { return e.key; }));
    others.forEach(function (c) {
      if (!seen.has(c.key)) other.push({ key: c.key, forecast: c.forecast, plan: c.plan, real: c.real, outside: false });
    });
    return { rows: rows, totals: totals, missing: missing, other: other, term_known: in_term.length > 0,
      mode: contract.forecast_dist || 'manual', modes: FORECAST_DISTS.map(function (d) { return d.slice(); }),
      has_forecast: rows.some(function (r) { return r.forecast !== null; }) };
  }

  var same_period = function (a, b) { return a.year === b.year && a.first === b.first && a.count === b.count && a.effort === b.effort; };

  // The charges after creating or changing a period that is not a plain year: a quarter, a month, or the effort
  // variant of any (CTR-0016). All three amounts are given (null clears one); with none left the period is deleted.
  // The key is written in its canonical form (2026-m4-E is 2026-M04-e) and a period that exists in another spelling
  // is the same period, which keeps its key. No balancing.
  // @relation(CTR-0016, scope=function)
  function set_period(contract, key, forecast, plan, real) {
    var period = X.parse_key(D.strip(String(key)));
    if (period === null) {
      throw BudgetError("'" + key + "' is not a period: write 2026-Q2 (quarter), 2026-M04 (month), with -e at the end for effort.");
    }
    if (period.kind === 'year' && !period.effort) throw BudgetError(period.year + ' is a year: use the table of the years.');
    if (![forecast, plan, real].every(amount_ok)) throw BudgetError('Use positive amounts with at most two decimals.');
    var charges = copy(contract.charges || []);
    var found = charges_of({ charges: charges }).find(function (c) { var p = X.parse_key(c.key); return p && same_period(p, period); });
    var i = found ? charges.indexOf(found) : -1;
    if (forecast === null && plan === null && real === null) {
      if (i >= 0) charges.splice(i, 1);
      return charges;
    }
    var charge = i >= 0 ? charges[i] : { key: X.canonical_key(period) };
    charge.forecast = forecast; charge.plan = plan; charge.real = real;
    if (i < 0) charges.push(charge);
    return charges;
  }

  // The charges after deleting a period that is not a plain year (CTR-0016); one that does not exist is an error.
  // @relation(CTR-0016, scope=function)
  function delete_period(contract, key) {
    var charges = copy(contract.charges || []);
    var i = charges.findIndex(function (c) { return c.key === key; });
    if (i < 0 || year_key(charges[i].key)) throw BudgetError("'" + key + "' is not a period of this contract.");
    charges.splice(i, 1);
    return charges;
  }

  return { BUDGET_FIELDS: BUDGET_FIELDS, BALANCED_FIELDS: BALANCED_FIELDS, FORECAST_DISTS: FORECAST_DISTS, BudgetError: BudgetError,
    charges_of: charges_of, vigencia: vigencia, term_years: term_years, set_budget_amount: set_budget_amount, distribute_forecast: distribute_forecast,
    budget_table: budget_table, set_period: set_period, delete_period: delete_period };
});
