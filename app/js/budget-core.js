// @relation(BUD-0002, scope=file)
// @relation(BUD-0003, scope=file)
// @relation(BUD-0004, scope=file)
// @relation(FUL-0002, scope=file)
// The Budget report: the decisions that do not touch the page (grouping the months into periods, the scope tree and
// its subtotals, the search, the formats). Pure functions, tested under Node; budget.js draws.
(function (root) {
  "use strict";

  var VIEWS = [
    { key: "year", name: "Year", count: 1 },
    { key: "half", name: "Half-year", count: 2 },
    { key: "third", name: "Four months", count: 3 },
    { key: "quarter", name: "Quarter", count: 4 },
    { key: "month", name: "Month", count: 12 },
  ];
  var DEFAULT_VIEW = "quarter";
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var NO_SCOPE = "none";

  function round(v) { return Math.round(v * 100) / 100; }

  function viewOf(key) {
    return VIEWS.filter(function (v) { return v.key === key; })[0] || VIEWS.filter(function (v) { return v.key === DEFAULT_VIEW; })[0];
  }

  // The label of period i of a view in a year: "2027", "H1", "T2", "Q3", "Apr".
  function label(view, i, year) {
    if (view.count === 1) return String(year);
    if (view.count === 12) return MONTHS[i];
    return { 2: "H", 3: "T", 4: "Q" }[view.count] + (i + 1);
  }

  // The 12 monthly charges grouped into `count` periods, rounded to the cent, the rounding difference put in the last
  // period that has a charge so that they add up to `amount`.
  function periods(months, count, amount) {
    var step = 12 / count, raw = [], i;
    for (i = 0; i < count; i++) raw.push(months.slice(i * step, (i + 1) * step).reduce(function (a, b) { return a + b; }, 0));
    var parts = raw.map(round), last = 0;
    raw.forEach(function (v, k) { if (v !== 0) last = k; });
    parts[last] = round(parts[last] + amount - parts.reduce(function (a, b) { return a + b; }, 0));
    return parts;
  }

  // Without capitals or accents, to compare.
  function fold(text) {
    return String(text == null ? "" : text).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  }

  function words(query) { return fold(query).split(/\s+/).filter(Boolean); }

  // Every word is in the number, the short name, the supplier or a level of the scope.
  function matches(c, list) {
    var hay = fold([c.nr, c.aka, c.supplier].concat(c.levels.map(function (l) { return l.name; })).join(" "));
    return list.every(function (w) { return hay.indexOf(w) >= 0; });
  }

  // Scopes by name, "No scope" last.
  function byScope(a, b) {
    return (a.key === NO_SCOPE) - (b.key === NO_SCOPE) || a.name.localeCompare(b.name, "en");
  }

  // The scope tree of the contracts: each node has its nodes, its contracts and subtotals (`parts` per period, `amount`)
  // that count only what is not suppressed below it. `off` is a suppressed node, itself or above (BUD-0003).
  function buildTree(contracts, count, excluded) {
    var top = { key: "", depth: 0, nodes: [], contracts: [], list: [] }, byKey = {}, all = [];
    contracts.forEach(function (c) {
      var node = top;
      c.levels.forEach(function (level) {
        var next = byKey[level.key];
        if (!next) {
          next = { key: level.key, name: level.name, depth: node.depth + 1, nodes: [], contracts: [] };
          byKey[level.key] = next;
          all.push(next);
          node.nodes.push(next);
        }
        node = next;
      });
      var placed = Object.assign({}, c, { parts: periods(c.months, count, c.amount) });
      node.contracts.push(placed);
      top.list.push(placed);
    });
    (function total(node, off) {
      node.off = off || excluded.has(node.key);
      node.nodes.forEach(function (n) { total(n, node.off); });
      node.contracts.forEach(function (c) { c.off = node.off; });
      var live = node.nodes.filter(function (n) { return !excluded.has(n.key); }).concat(node.contracts);
      node.parts = [];
      for (var i = 0; i < count; i++) node.parts.push(round(live.reduce(function (s, e) { return s + e.parts[i]; }, 0)));
      node.amount = round(live.reduce(function (s, e) { return s + e.amount; }, 0));
      // the plan, to compare with the real (FUL-0002): null when nothing below has one
      var planned = live.filter(function (e) { return e.plan !== null && e.plan !== undefined; });
      node.plan = planned.length ? round(planned.reduce(function (s, e) { return s + e.plan; }, 0)) : null;
      node.nodes.sort(byScope);
    })(top, false);
    top.maxDepth = all.reduce(function (m, n) { return Math.max(m, n.depth); }, 0);
    return top;
  }

  function fmt(n, options) { return n.toLocaleString("de-DE", Object.assign({ style: "currency", currency: "EUR" }, options)); }
  function euros(n) { return fmt(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function eurosAxis(n) { return fmt(n, { maximumFractionDigits: 0 }); }
  // For the labels of the bars: 1,23 M€, 123 k€.
  function eurosShort(n) {
    function short(v, unit) { return v.toLocaleString("de-DE", { maximumSignificantDigits: 3 }) + " " + unit; }
    if (Math.abs(n) >= 1e6) return short(n / 1e6, "M€");
    if (Math.abs(n) >= 1e3) return short(n / 1e3, "k€");
    return eurosAxis(n);
  }

  // A round step (1, 2, 2.5 or 5 times a power of ten) for about `count` lines.
  function niceStep(max, count) {
    var raw = max / count, pow = Math.pow(10, Math.floor(Math.log10(raw)));
    return [1, 2, 2.5, 5, 10].filter(function (m) { return m * pow >= raw; })[0] * pow;
  }

  var api = {
    VIEWS: VIEWS, DEFAULT_VIEW: DEFAULT_VIEW, NO_SCOPE: NO_SCOPE, viewOf: viewOf, label: label, periods: periods, fold: fold,
    words: words, matches: matches, buildTree: buildTree, euros: euros, eurosAxis: eurosAxis, eurosShort: eurosShort,
    niceStep: niceStep, round: round,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BudgetCore = api;
})(this);
