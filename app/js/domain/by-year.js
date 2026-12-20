// Contracts grouped by year, with totals (contracts/by_year.py, CTR-0029). Values are integer cents.
// @relation(CTR-0029, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./days.js') : root.CM.days, node ? require('../model.js') : root.CM.model);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).byYear = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, M) {
  'use strict';

  var when = function (c) { return c.starts_on || c.contract_date || null; };
  function year_of(contract) { return when(contract) ? D.year(when(contract)) : null; }
  // planned: no real number yet (CTR-0002), so not won
  var is_planned = function (c) { return !String(c.number || '').trim() || M.isGenerated(c.number); };

  // Newest year first, contracts without a date last (year null). Inside a year they follow their start (then
  // contract date, then number). A contract without a value adds nothing.
  function by_year(contracts, include_planned) {
    if (include_planned === undefined) include_planned = true;
    var rows = Array.from(contracts).filter(function (c) { return include_planned || !is_planned(c); });
    rows.sort(function (a, b) {
      return D.compare(when(a) || '9999-12-31', when(b) || '9999-12-31') || D.compare(a.number || '', b.number || '');
    });
    var groups = new Map();
    rows.forEach(function (c) {
      var y = year_of(c);
      if (!groups.has(y)) groups.set(y, []);
      groups.get(y).push(c);
    });
    var sum = function (list, of) { return list.reduce(function (s, x) { return s + of(x); }, 0); };
    var ordered = Array.from(groups.keys()).sort(function (a, b) { return (a === null) - (b === null) || (b || 0) - (a || 0); });
    var result = ordered.map(function (y) {
      return { year: y, rows: groups.get(y), total: sum(groups.get(y), function (c) { return c.value || 0; }) };
    });
    return { groups: result, total: sum(result, function (g) { return g.total; }), count: rows.length };
  }

  return { year_of: year_of, by_year: by_year };
});
