// @relation(BUD-0001, scope=file)
// @relation(BUD-0002, scope=file)
// @relation(BUD-0003, scope=file)
// @relation(BUD-0004, scope=file)
// @relation(FUL-0001, scope=file)
// @relation(FUL-0002, scope=file)
// @relation(FUL-0003, scope=file)
// @relation(UI-0026, scope=file)
// @relation(STO-0043, scope=file)
// The Budget report and the Fulfilment Plan (the same page, with the source of the charge in `data.source`), drawn in
// the browser from the data of CM.reports.budget.build (the original's dashboard/budget.py). The original's
// static/js/budget.js, changed only where it touched the server or had to run again after a navigation:
// CM.draw.budget(holder, data, host) instead of reading the page's JSON; the Year box goes to host.year(value)
// (the page's address, ?year=) instead of reloading; it returns what disconnects its observer; the scopes left out are
// kept per data folder (`host.store`: they name its scopes); drawn again where it stands (`host.redraw`: a change in the
// side panel, a refresh), the search and the folds stay as they were, as the original's page is not drawn again. The decisions are in
// budget-core.js (tested under Node); this file is the wiring and needs a manual check against the UAT suite (WEB-BUD-*).
(function () {
  "use strict";

  var core = window.BudgetCore;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var HEIGHT = 260, MARGIN = { top: 24, right: 16, bottom: 26, left: 68 }, MIN_W = 280, Y_TICKS = 4;
  var BAR_FILL = 0.7, BAR_MAX_W = 140, LABEL_CHAR_W = 6.4, ALL = "all";
  var kept = null; // {url, query, toggled}: the search and the folds when the page was left or drawn again
  var TEXTS = {
    budget: {
      store: "budget", name: "Budget", none: "budget", missing: "no plan or forecast for that year: not in the budget.",
    },
    tracking: {
      store: "fulfilment", name: "Fulfilment Plan", none: "charge", missing: "no charge (real or plan) for that year: not in the plan.",
    },
  };

  function el(parent, tag, cls, text, attrs) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(n);
    return n;
  }

  function svg(parent, tag, attrs, text) {
    var n = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, String(attrs[k])); });
    if (text !== undefined) n.textContent = text;
    parent.appendChild(n);
    return n;
  }

  function read(key, fallback) {
    try { var v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
  }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private window */ } }

  function mount(holder, data, host) {
    var YEAR = data.year;
    var T = TEXTS[data.source] || TEXTS.budget;
    var STORE = { view: T.store + "-view", detail: T.store + "-detail", excluded: T.store + "-excluded" + (host.store ? ":" + host.store : "") };
    var again = !!(host.redraw && kept && kept.url === host.url);
    // the plan is shown to compare, only when some contract has the real filled in (FUL-0002)
    var withPlan = data.source === "tracking" && data.contracts.some(function (c) { return c.real !== null; });
    var excluded = new Set(read(STORE.excluded, []));
    var ui = { view: core.viewOf(read(STORE.view, core.DEFAULT_VIEW)), detail: read(STORE.detail, ALL), query: again ? kept.query : "",
      toggled: again ? Object.assign(Object.create(null), kept.toggled) : Object.create(null) };
    var state = { tree: null, list: [], labels: [] };

    var root = el(holder, "div", "bd");
    var toolbar = el(root, "div", "bd-toolbar"), figure = el(root, "div", "bd-figure");
    var tip = el(root, "div", "bd-tip", null, { role: "tooltip", hidden: "" }), out = el(root, "div", "bd-out");

    function control(name, options, selected, onChange) {
      var label = el(toolbar, "label", "bd-control");
      el(label, "span", null, name);
      var select = el(label, "select");
      fill(select, options, selected);
      select.addEventListener("change", function () { onChange(select.value); });
      return select;
    }
    function fill(select, options, selected) {
      select.textContent = "";
      options.forEach(function (o) {
        var opt = el(select, "option", null, o.text, { value: o.value });
        opt.selected = o.value === selected;
      });
    }

    control("Year", data.years.map(function (y) { return { text: String(y), value: String(y) }; }), String(YEAR), function (v) {
      host.year(v);
    });
    control("View", core.VIEWS.map(function (v) { return { text: v.name, value: v.key }; }), ui.view.key, function (v) {
      ui.view = core.viewOf(v); write(STORE.view, v); draw();
    });
    var detailSelect = control("Detail", [], "", function (v) {
      ui.detail = v === ALL ? ALL : Number(v); write(STORE.detail, ui.detail); ui.toggled = Object.create(null); draw();
    });
    var box = el(toolbar, "div", "bd-search");
    var search = el(box, "input", null, null, { type: "search", placeholder: "Search…", "aria-label": "Search contracts" });
    var clear = el(box, "button", null, "✕", { type: "button", "aria-label": "Clear the search" });
    search.value = ui.query;
    search.addEventListener("input", function () { ui.query = search.value; draw(); });
    search.addEventListener("keydown", function (e) { if (e.key === "Escape") { search.value = ""; ui.query = ""; draw(); } });
    clear.addEventListener("click", function () { search.value = ""; ui.query = ""; draw(); search.focus(); });
    var includeAll = el(toolbar, "button", "bd-include-all", "Include all", { type: "button" });
    includeAll.addEventListener("click", function () { excluded.clear(); write(STORE.excluded, []); draw(); });

    function showTip(title, lines, event) {
      tip.textContent = "";
      el(tip, "div", "bd-tip-title", title);
      lines.forEach(function (l) { if (l) el(tip, "div", null, l); });
      tip.hidden = false;
      var rect = root.getBoundingClientRect();
      tip.style.left = Math.max(0, Math.min(event.clientX - rect.left + 12, rect.width - tip.offsetWidth - 4)) + "px";
      tip.style.top = (event.clientY - rect.top + 12) + "px";
    }
    function hideTip() { tip.hidden = true; }

    /* ---- chart (BUD-0003) ---- */

    var showShare = function () {};

    function drawChart() {
      figure.textContent = "";
      showShare = function () {};
      if (!state.list.length) return;
      var totals = state.tree.parts, count = totals.length;
      var top = Math.max.apply(null, totals.concat([1])), step = core.niceStep(top, Y_TICKS), yMax = Math.ceil(top / step) * step;
      var left = Math.max(MARGIN.left, Math.ceil(core.eurosAxis(yMax).length * LABEL_CHAR_W) + 12);
      var width = Math.max(MIN_W, Math.floor(figure.clientWidth) || 720);
      var plotW = width - left - MARGIN.right, plotH = HEIGHT - MARGIN.top - MARGIN.bottom, base = MARGIN.top + plotH;
      var slot = plotW / count, barW = Math.min(slot * BAR_FILL, BAR_MAX_W);
      var x = function (i) { return left + slot * i + (slot - barW) / 2; };
      var y = function (v) { return base - Math.max(v, 0) / yMax * plotH; };
      var chart = svg(figure, "svg", {
        "class": "bd-chart", width: width, height: HEIGHT, viewBox: "0 0 " + width + " " + HEIGHT, role: "img",
        "aria-label": T.name + " " + YEAR + " by " + ui.view.name.toLowerCase(),
      });
      for (var v = 0; v <= yMax + step / 2; v += step) {
        svg(chart, "line", { "class": v === 0 ? "bd-base" : "bd-grid", x1: left, x2: width - MARGIN.right, y1: y(v), y2: y(v) });
        svg(chart, "text", { "class": "bd-axis", x: left - 8, y: y(v), dy: "0.32em", "text-anchor": "end" }, core.eurosAxis(v));
      }
      var shares = [];
      totals.forEach(function (total, i) {
        var g = svg(chart, "g", { "class": "bd-bar" });
        svg(g, "rect", { "class": "bd-total", x: x(i), y: y(total), width: barW, height: base - y(total) });
        shares.push(svg(g, "rect", { "class": "bd-share", x: x(i), y: base, width: barW, height: 0 }));
        var short = core.eurosShort(total);
        if (total > 0 && short.length * LABEL_CHAR_W <= slot - 4) {
          svg(g, "text", { "class": "bd-label", x: x(i) + barW / 2, y: y(total) - 5, "text-anchor": "middle" }, short);
        }
        svg(chart, "text", { "class": "bd-axis", x: x(i) + barW / 2, y: HEIGHT - 6, "text-anchor": "middle" }, state.labels[i]);
        var active = state.list.filter(function (c) { return !c.off && c.parts[i] !== 0; }).length;
        var hit = svg(g, "rect", { "class": "bd-hit", x: left + slot * i, y: MARGIN.top, width: slot, height: plotH });
        hit.addEventListener("mousemove", function (e) {
          showTip((state.labels[i] + (count > 1 ? " " + YEAR : "")).trim(), [core.euros(total), active + (active === 1 ? " contract" : " contracts")], e);
        });
        hit.addEventListener("mouseleave", hideTip);
      });
      showShare = function (parts) {
        chart.classList.toggle("bd-sharing", !!parts);
        shares.forEach(function (rect, i) {
          var val = parts ? parts[i] : 0;
          rect.setAttribute("y", y(val));
          rect.setAttribute("height", base - y(val));
        });
      };
    }

    /* ---- table (BUD-0003) ---- */

    var hasQuery = function () { return core.words(ui.query).length > 0; };
    var showsNodes = function (n) {
      return hasQuery() || (n.key in ui.toggled ? ui.toggled[n.key] : (ui.detail === ALL || n.depth < ui.detail));
    };
    var showsContracts = function (n) {
      return hasQuery() || (n.key in ui.toggled ? ui.toggled[n.key] : ui.detail === ALL);
    };
    var isFolded = function (n) { return n.off || (n.nodes.length ? !showsNodes(n) : !showsContracts(n)); };
    var money = function (v) { return v === 0 ? "" : core.euros(v); };

    function drawTable() {
      out.textContent = "";
      if (!state.list.length) {
        el(out, "div", "bd-empty", hasQuery() ? "No contract with a " + T.none + " in " + YEAR + " matches the search." : "No " + T.none + " in " + YEAR + ".");
        return;
      }
      var tree = state.tree, periodic = tree.parts.length > 1;
      var table = el(el(out, "div", "bd-scroll"), "table", "bd-table");
      var head = el(el(table, "thead"), "tr");
      ["Scope", "Contract", "Description", "Supplier"].forEach(function (h) { el(head, "th", null, h); });
      if (periodic) state.labels.forEach(function (l) { el(head, "th", "bd-value", l); });
      el(head, "th", "bd-value", periodic ? "Total" : String(YEAR));
      if (withPlan) el(head, "th", "bd-value", "Planned");
      var body = el(table, "tbody");

      function values(row, e) {
        if (periodic) e.parts.forEach(function (v) { el(row, "td", "bd-value", money(v)); });
        el(row, "td", "bd-value bd-sum", core.euros(e.amount));
        if (withPlan) el(row, "td", "bd-value bd-plan", e.plan === null ? "" : core.euros(e.plan));
        if (e.off) return;
        row.addEventListener("mouseenter", function () { showShare(e.parts); });
        row.addEventListener("mouseleave", function () { showShare(null); });
      }

      function contractRow(c) {
        var row = el(body, "tr", c.off ? "bd-off" : "", null, { title: c.lines.join("\n") });
        el(row, "td");
        var cell = el(row, "td");
        el(cell, "a", null, c.nr, { href: c.url, "data-detail": "" });
        if (c.outside.length) {
          el(cell, "span", "bd-warn", "⚠", { title: "Charges outside the term (" + (c.start || "…") + " → " + (c.end || "…") + "): " + c.outside.join(", ") });
        }
        el(row, "td", "bd-desc", c.aka);
        el(row, "td", null, c.supplier);
        values(row, c);
      }

      function scopeRows(node) {
        var folded = isFolded(node);
        var row = el(body, "tr", "bd-scope bd-depth-" + Math.min(node.depth, 4) + (node.off ? " bd-off" : ""));
        var cell = el(row, "td", null, null, { colspan: 4 });
        cell.style.paddingLeft = ((node.depth - 1) * 18 + 4) + "px";
        el(cell, "span", "bd-fold", folded ? "▸" : "▾");
        var check = el(cell, "input", null, null, { type: "checkbox" });
        check.checked = !node.off;
        check.disabled = node.off && !excluded.has(node.key);
        check.title = check.checked ? "Leave this scope out" : "Include this scope";
        check.addEventListener("click", function (e) { e.stopPropagation(); });
        check.addEventListener("change", function () {
          if (check.checked) excluded.delete(node.key); else excluded.add(node.key);
          write(STORE.excluded, Array.from(excluded));
          draw();
        });
        el(cell, "span", "bd-scope-name", node.name);
        values(row, node);
        if (!node.off) row.addEventListener("click", function () { ui.toggled[node.key] = folded; drawTable(); });
        if (folded) return;
        if (showsNodes(node)) node.nodes.forEach(scopeRows);
        if (showsContracts(node)) node.contracts.forEach(contractRow);
      }
      tree.nodes.forEach(scopeRows);

      var foot = el(table, "tfoot"), sums = el(foot, "tr");
      el(sums, "td", null, "Total", { colspan: 4 });
      if (periodic) tree.parts.forEach(function (v) { el(sums, "td", "bd-value", core.euros(v)); });
      el(sums, "td", "bd-value", core.euros(tree.amount));
      if (withPlan) el(sums, "td", "bd-value bd-plan", tree.plan === null ? "" : core.euros(tree.plan));
      if (periodic) {
        var running = el(foot, "tr", "bd-running"), acc = 0;
        el(running, "td", null, "Cumulative", { colspan: 4 });
        tree.parts.forEach(function (v) { acc += v; el(running, "td", "bd-value", core.euros(acc)); });
        el(running, "td");
        if (withPlan) el(running, "td");
      }

      if (hasQuery()) {
        el(out, "div", "bd-note", "Search: " + state.list.length + " of " + data.contracts.length + " contracts. The totals and the chart are only of those found.");
      }
      var off = state.list.filter(function (c) { return c.off; });
      if (off.length) {
        note("Left out: " + off.length + (off.length === 1 ? " contract, " : " contracts, ") + core.euros(off.reduce(function (s, c) { return s + c.amount; }, 0)) +
          ". They are not in the totals or the chart.", ["Contract", "Description", "Supplier", "Scope", String(YEAR)],
        off.map(function (c) { return { url: c.url, cells: [c.nr, c.aka, c.supplier, c.levels.map(function (l) { return l.name; }).join(" / "), core.euros(c.amount)] }; }));
      }
      var outside = state.list.filter(function (c) { return c.outside.length; });
      if (outside.length) {
        note("⚠ " + outside.length + (outside.length === 1 ? " contract has" : " contracts have") + " a charge in " + YEAR +
          " outside its term: it is spread over the whole period.", ["Contract", "Description", "Supplier", "Start", "End", "Periods"],
        outside.map(function (c) { return { url: c.url, cells: [c.nr, c.aka, c.supplier, c.start || "", c.end || "", c.outside.join(", ")] }; }));
      }
      var missing = data.unplanned;
      if (missing.length) {
        note(missing.length + (missing.length === 1 ? " contract is" : " contracts are") + " in force in " + YEAR +
          " with " + T.missing, ["Contract", "Description", "Supplier", "Start", "End", "Value"],
        missing.map(function (c) { return { url: c.url, cells: [c.nr, c.aka, c.supplier, c.start || "", c.end || "", c.value === null ? "" : core.euros(c.value)] }; }));
      }
    }

    // A notice that opens the list of the contracts it is about; the first cell links to the contract.
    function note(summary, columns, rows) {
      var details = el(out, "details", "bd-note bd-list");
      el(details, "summary", null, summary);
      var table = el(el(details, "div", "bd-scroll"), "table", "bd-table"), head = el(el(table, "thead"), "tr");
      columns.forEach(function (c, i) { el(head, "th", i === columns.length - 1 ? "bd-value" : "", c); });
      var body = el(table, "tbody");
      rows.forEach(function (r) {
        var row = el(body, "tr");
        r.cells.forEach(function (v, i) {
          var cell = el(row, "td", i === r.cells.length - 1 ? "bd-value" : "");
          if (i === 0) el(cell, "a", null, v, { href: r.url, "data-detail": "" }); else cell.textContent = v;
        });
      });
    }

    function draw() {
      var list = core.words(ui.query);
      var found = list.length ? data.contracts.filter(function (c) { return core.matches(c, list); }) : data.contracts;
      clear.hidden = !ui.query;
      state.tree = core.buildTree(found, ui.view.count, excluded);
      state.list = state.tree.list;
      state.labels = [];
      for (var i = 0; i < ui.view.count; i++) state.labels.push(core.label(ui.view, i, YEAR));
      var options = [];
      for (var d = 1; d <= state.tree.maxDepth; d++) options.push({ text: "Level " + d, value: String(d) });
      options.push({ text: "Contracts", value: ALL });
      fill(detailSelect, options, String(ui.detail === ALL ? ALL : Math.min(ui.detail, state.tree.maxDepth)));
      includeAll.hidden = !excluded.size;
      hideTip();
      drawChart();
      drawTable();
    }

    var lastWidth = figure.clientWidth, observer = null;
    if (window.ResizeObserver) {
      observer = new ResizeObserver(function () {
        if (figure.clientWidth === lastWidth) return;
        lastWidth = figure.clientWidth;
        drawChart();
      });
      observer.observe(figure);
    }
    draw();
    return function unmount() {
      if (observer) observer.disconnect();
      kept = { url: host.url, query: ui.query, toggled: ui.toggled };
    };
  }

  (window.CM = window.CM || {}).draw = Object.assign(window.CM.draw || {}, { budget: mount });
})();
