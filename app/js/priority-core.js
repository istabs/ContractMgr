// @relation(PRI-0001, scope=file)
// @relation(PRI-0003, scope=file)
// @relation(PRI-0004, scope=file)
// The procurement priority map: the decisions that do not touch the page (tiers, scales, the axes, the size of the
// bubbles, which labels fit, filtering and sorting). Pure functions, tested under Node; priority-map.js draws.
(function (root) {
  "use strict";

  var TIER_P1 = 100000, TIER_P2 = 20000; // impact in euros
  var QUAD_DELAY = 60; // delay (days) from which the chart is split into "Act now" / "Close the gap"
  var R_MIN = 6, R_MAX = 26, LABEL_H = 13, LABEL_CHAR_W = 6.2, LABEL_MAX = 24, BASE = 18;
  var Y_TICKS = [0, 10000, 25000, 50000, 100000, 250000, 500000, 1000000, 2000000, 5000000];
  var TIERS = ["P1", "P2", "P3", "ok", "nodata"];

  // The priority of a procedure by its impact; without impact, on time when it has a value, else without data.
  function tierOf(impact, value) {
    if (impact >= TIER_P1) return "P1";
    if (impact >= TIER_P2) return "P2";
    if (impact > 0) return "P3";
    return value > 0 ? "ok" : "nodata";
  }

  // An item as seen in one scenario ("est" or "plan"), with its tier.
  function view(item, scenario) {
    var s = item.scenario[scenario];
    return Object.assign({}, item, s, { need: item.need, tier: tierOf(s.impact, item.value) });
  }

  // Filtered by the tiers chosen and by the words typed (case ignored), in any of name, short name, type, state, owner.
  function visible(items, scenario, tiers, query) {
    var q = String(query || "").trim().toLowerCase();
    return items.map(function (i) { return view(i, scenario); }).filter(function (i) {
      if (tiers.indexOf(i.tier) < 0) return false;
      return !q || [i.aka, i.name, i.ccp, i.state, i.owner].join(" ").toLowerCase().indexOf(q) >= 0;
    });
  }

  var SORTERS = {
    aka: function (i) { return i.aka.toLowerCase(); }, state: function (i) { return i.state; },
    need: function (i) { return i.need || "9999-99-99"; }, proj: function (i) { return i.proj || "9999-99-99"; },
    delay: function (i) { return i.delay === null || i.delay === undefined ? -Infinity : i.delay; },
    value: function (i) { return i.value; }, carry: function (i) { return i.carry; },
    short: function (i) { return i.short; }, impact: function (i) { return i.impact; },
  };

  // The rows by one column, in one direction (1 up, -1 down); ties by impact, the largest first.
  function sortRows(rows, key, dir) {
    var sorter = SORTERS[key] || SORTERS.impact;
    return rows.slice().sort(function (a, b) {
      var x = sorter(a), y = sorter(b);
      return (x < y ? -1 : x > y ? 1 : 0) * dir || b.impact - a.impact;
    });
  }

  // The scale of the impact axis, from 0 (the base) to 1 (the top).
  function scaleFn(kind, maxImpact) {
    var f = { lin: function (v) { return v; }, sqrt: Math.sqrt, log: function (v) { return Math.log10(1 + v / 1000); } }[kind] || Math.sqrt;
    var top = f(maxImpact);
    return function (v) { return top ? f(v) / top : 0; };
  }

  // The limits and the scales of the chart for the items to plot and the width/height of its plot area.
  function chartScales(plotted, scale, iw, ih, margin) {
    var minD = Math.min.apply(null, [0].concat(plotted.map(function (i) { return i.delay; })));
    var maxD = Math.max.apply(null, [QUAD_DELAY * 2].concat(plotted.map(function (i) { return i.delay; })));
    var x0 = Math.floor((minD - 10) / 30) * 30, x1 = Math.ceil((maxD + 10) / 30) * 30;
    var maxImpact = Math.max.apply(null, [TIER_P1 * 1.2].concat(plotted.map(function (i) { return i.impact; })));
    var S = scaleFn(scale, maxImpact * 1.08);
    var maxValue = Math.max.apply(null, [1].concat(plotted.map(function (i) { return i.value; })));
    return {
      x0: x0, x1: x1, maxImpact: maxImpact,
      X: function (d) { return margin.left + (d - x0) / (x1 - x0) * iw; },
      Y: function (v) { return margin.top + ih - BASE - S(v) * (ih - BASE); },
      R: function (v) { return R_MIN + (R_MAX - R_MIN) * Math.sqrt(Math.max(0, v) / maxValue); },
      yTicks: Y_TICKS.filter(function (v) { return v <= maxImpact * 1.08; }),
    };
  }

  // The labels that fit (PRI-0004), from the largest impact down, none over another or off the chart: returns the
  // list of {id, text, x, anchor}. `placed`: [{it, cx, cy, r}] ; W: width of the chart.
  function placeLabels(placed, W) {
    var boxes = [], out = [];
    var hit = function (a, b) { return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; };
    placed.slice().sort(function (a, b) { return b.it.impact - a.it.impact || b.it.value - a.it.value; }).forEach(function (p) {
      var text = p.it.aka.length > LABEL_MAX ? p.it.aka.slice(0, LABEL_MAX - 1) + "…" : p.it.aka;
      var w = text.length * LABEL_CHAR_W;
      var right = p.cx + p.r + 5 + w <= W - 4;
      var box = { x: right ? p.cx + p.r + 5 : p.cx - p.r - 5 - w, y: p.cy - LABEL_H / 2, w: w, h: LABEL_H };
      if (boxes.some(function (b) { return hit(b, box); })) return;
      boxes.push(box);
      out.push({ id: p.it.id, text: text, x: right ? box.x : box.x + w, y: p.cy + 4, anchor: right ? "start" : "end" });
    });
    return out;
  }

  // Euros as the application writes them (1.234.567 €) and short (1,23 M€, 45 k€).
  function euros(n) {
    return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".") + " €";
  }

  function eurosShort(n) {
    var fmt = function (v, d) { return String(Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).replace(".", ","); };
    if (n >= 1e6) return fmt(n / 1e6, 2) + " M€";
    if (n >= 1e3) return fmt(n / 1e3, 1) + " k€";
    return Math.round(n) + " €";
  }

  function signed(n) {
    return (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n);
  }

  // The totals of the tiles for the items as seen in a scenario.
  function summary(list) {
    var sum = function (k) { return list.reduce(function (a, i) { return a + i[k]; }, 0); };
    var count = function (t) { return list.filter(function (i) { return i.tier === t; }).length; };
    var worst = list.filter(function (i) { return i.delay !== null && i.delay !== undefined; })
      .sort(function (a, b) { return b.delay - a.delay; })[0] || null;
    return { impact: sum("impact"), carry: sum("carry"), short: sum("short"), count: count, worst: worst };
  }

  var api = {
    TIER_P1: TIER_P1, TIER_P2: TIER_P2, QUAD_DELAY: QUAD_DELAY, TIERS: TIERS, BASE: BASE, tierOf: tierOf, view: view,
    visible: visible, sortRows: sortRows, scaleFn: scaleFn, chartScales: chartScales, placeLabels: placeLabels,
    euros: euros, eurosShort: eurosShort, signed: signed, summary: summary,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PriorityCore = api;
})(this);
