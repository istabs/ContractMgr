// @relation(UI-0026, scope=file)
// @relation(PRI-0001, scope=file)
// @relation(PRI-0003, scope=file)
// @relation(PRI-0004, scope=file)
// The procurement priority map, drawn in the browser from the data of CM.reports.priority.build (the original's
// dashboard/priority.py). The original's static/js/priority-map.js, changed only where it touched the server or had to
// run again after a navigation: CM.draw.priority(holder, data, host) instead of reading the page's JSON, returning what
// disconnects its observer; an item's id is text (a folder's ids, STO-0012), so the highlight compares the text of
// `data-pm` (the original's Number() never equals a text id); drawn again where it stands (`host.redraw`: a refresh),
// the choices (scenario, scale, tiers, filter, sort, the tender pinned) stay. The decisions are in priority-core.js (tested under Node); this file is the wiring and
// needs a manual check against the UAT suite (WEB-PRI-*).
(function () {
  "use strict";

  var core = window.PriorityCore;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var HEIGHT = 680, HEIGHT_NARROW = 520, NARROW_W = 620;
  var MARGIN = { top: 16, right: 24, bottom: 44, left: 72 };
  var TIERS = {
    P1: { label: "P1", long: "P1 · act now" }, P2: { label: "P2", long: "P2" }, P3: { label: "P3", long: "P3" },
    ok: { label: "On time", long: "On time" }, nodata: { label: "No data", long: "No data" },
  };
  var SCENARIOS = { est: "Type estimate", plan: "Planned dates" };
  var SCALES = { sqrt: "Square root", lin: "Linear", log: "Log" };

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
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text !== undefined) n.textContent = text;
    parent.appendChild(n);
    return n;
  }

  var kept = null; // {url, ui}: the choices when the page was left or drawn again

  function mount(holder, data, host) {
    host = host || {};
    var items = data.items, YEAR = data.year;
    var fmt = function (iso) { return iso || "—"; };
    var ui = { scn: "est", scale: "sqrt", tiers: core.TIERS.slice(), query: "", sort: { key: "impact", dir: -1 }, hover: null, pinned: null, help: null };
    if (host.redraw && kept && kept.url === host.url) {
      ui = Object.assign({}, kept.ui, { tiers: kept.ui.tiers.slice(), sort: Object.assign({}, kept.ui.sort), hover: null, help: null });
      if (!items.some(function (i) { return i.id === ui.pinned; })) ui.pinned = null;
    }

    var root = el(holder, "div", "pm");
    var tiles = el(root, "div", "pm-tiles"), controls = el(root, "div", "pm-controls"), figure = el(root, "div", "pm-figure");
    var detail = el(root, "div", "pm-detail"), tableWrap = el(root, "div", "pm-table-wrap"), foot = el(root, "div", "pm-foot");
    var tip = el(figure, "div", "pm-tip", null, { role: "tooltip", hidden: "" });

    var all = function () { return items.map(function (i) { return core.view(i, ui.scn); }); };
    var visible = function () { return core.visible(items, ui.scn, ui.tiers, ui.query); };

    /* ---- controls (PRI-0004) ---- */

    function segmented(label, options, get, set) {
      var group = el(controls, "div", "pm-group");
      el(group, "span", "pm-group-label", label);
      var bar = el(group, "div", "pm-seg", null, { role: "radiogroup", "aria-label": label });
      Object.keys(options).forEach(function (key) {
        var b = el(bar, "button", "pm-seg-btn", options[key], { type: "button", role: "radio", "aria-checked": String(get() === key) });
        b.addEventListener("click", function () {
          set(key);
          Array.prototype.forEach.call(bar.querySelectorAll(".pm-seg-btn"), function (x) { x.setAttribute("aria-checked", String(x === b)); });
          draw();
        });
      });
    }
    segmented("Scenario", SCENARIOS, function () { return ui.scn; }, function (k) { ui.scn = k; });
    segmented("Scale", SCALES, function () { return ui.scale; }, function (k) { ui.scale = k; });

    var chips = el(controls, "div", "pm-group");
    el(chips, "span", "pm-group-label", "Show");
    var chipBar = el(chips, "div", "pm-chips");
    core.TIERS.forEach(function (key) {
      var b = el(chipBar, "button", "pm-chip pm-tier-" + key, TIERS[key].label, { type: "button", "aria-pressed": String(ui.tiers.indexOf(key) >= 0) });
      b.addEventListener("click", function () {
        var at = ui.tiers.indexOf(key);
        if (at >= 0) ui.tiers.splice(at, 1); else ui.tiers.push(key);
        b.setAttribute("aria-pressed", String(ui.tiers.indexOf(key) >= 0));
        draw();
      });
    });
    var search = el(controls, "input", "pm-search", null, { type: "search", placeholder: "Filter tender, type, state…", "aria-label": "Filter" });
    search.value = ui.query;
    search.addEventListener("input", function () { ui.query = search.value.trim(); draw(); });
    root.addEventListener("keydown", function (e) { if (e.key === "Escape" && ui.pinned) { ui.pinned = null; highlight(); renderDetail(); } });

    /* ---- tiles with explanations ---- */

    function explain(key, s, list) {
      var names = function (l, n) {
        n = n || 6;
        return l.length ? l.slice(0, n).map(function (i) { return i.aka; }).join(", ") + (l.length > n ? " and " + (l.length - n) + " more" : "") : "none";
      };
      var of = function (t) { return list.filter(function (i) { return i.tier === t; }); };
      var delayed = list.filter(function (i) { return i.delay > 0; }).length;
      return {
        impact: {
          title: "Impact in " + YEAR,
          now: core.euros(s.impact) + " in all: " + core.euros(s.carry) + " carried over and " + core.euros(s.short) + " short. " + delayed + " of " + list.length + " tenders are expected late.",
          what: "How much of the charge of contracts is not executed when planned because the tender ends after the start the contract needs, and that touches the budget of " + YEAR + ". It is the sum over all tenders, whatever the filter.",
          how: ["Delay = expected end − start of the contract's term (days).",
            "Each day of delay takes away the charge of that day: the contract's value (or, with none, the base price of its tender) spread evenly over the days it is in force.",
            "What falls in " + (YEAR - 1) + " is carried over into " + YEAR + "; what falls in " + YEAR + " is not executed in it. Impact = Carried + Short."],
          read: ["'Carried over' weighs on the " + YEAR + " budget: it is " + (YEAR - 1) + " spending that moves there.",
            "'Short' is under-execution of " + YEAR + ": the money is planned but the service starts later.",
            "It is not a definitive loss: it is the deviation from the plan, to correct by speeding the tender up or by reprogramming."],
          limits: ["It changes with the scenario (now: " + SCENARIOS[ui.scn] + ").", "Tenders with no value count as 0 € (see No data); the ones already awarded are left out."],
        },
        p1: {
          title: "P1 · act now",
          now: of("P1").length + " tender(s): " + names(of("P1")) + ".",
          what: "Tenders whose impact in " + YEAR + " is " + core.euros(core.TIER_P1) + " or more: where each day of delay costs most.",
          how: ["Uses the impact of each tender and compares it with the P1 limit.", "The limit is the line in the chart; the 'Act now' zone is shaded for delays above " + core.QUAD_DELAY + " days."],
          read: ["Deal with them first, by impact: sort the table by Impact, or click a bubble to see the last day to give Go.",
            "A P1 with a few days of delay is cheap to close; one with hundreds needs a decision on the calendar or on the procedure type."],
          limits: ["Only what passes the limit counts: several P2 together can weigh as much as one P1."],
        },
        p23: {
          title: "P2 / P3",
          now: "P2 (" + of("P2").length + "): " + names(of("P2"), 4) + ". P3 (" + of("P3").length + "): " + names(of("P3"), 4) + ".",
          what: "Tenders with an impact below the P1 limit: P2 between " + core.euros(core.TIER_P2) + " and " + core.euros(core.TIER_P1) + ", P3 above 0 € and below " + core.euros(core.TIER_P2) + ".",
          how: ["Same calculation as Impact; only the tier changes."],
          read: ["P2: follow, and act if the delay grows or if it is a renewal with a risk of service continuity.", "P3: small financial impact; the risk may be to the service, not to the money."],
          limits: ["The tier depends on the scenario: a tender may be P2 by the estimate and on time by the planned dates."],
        },
        worst: {
          title: "Largest delay",
          now: s.worst ? s.worst.aka + ": " + core.signed(s.worst.delay) + " days (needed by " + fmt(s.worst.need) + ", expected " + fmt(s.worst.proj) + "). Scenario: " + SCENARIOS[ui.scn] + "." : "No delay can be calculated.",
          what: "The tender whose expected end is furthest after the start the contract needs, in days.",
          how: ["Expected end − start of the contract's term.", "Type estimate: as on the dashboard (today plus the days the procedure type still foresees, never before the planned end of the visas). Planned dates: the planned end of the visas, or of the contract."],
          read: ["It measures time, not money: a big delay on a small contract weighs little in Impact.", "Compare the two scenarios: a big difference means the estimate is pessimistic or the plan is out of date."],
          limits: ["Tenders with no linked contract or no start date do not enter."],
        },
        nodata: {
          title: "No data",
          now: of("nodata").length + ": " + names(of("nodata"), 8) + ". Expected late: " + of("nodata").filter(function (i) { return i.delay > 0; }).length + ".",
          what: "Tenders whose impact cannot be calculated because they have no value: the impact shows as 0 €, but that is missing information, not absence of risk.",
          how: ["Tenders with impact 0 and no value: the linked contract has no value and the tender has no base price.", "They sit at the base of the chart, with a hollow dashed bubble."],
          read: ["Fill in the contract's value (or the tender's base price) to rank them.", "The ones with a big delay are the most urgent to fill in: they may be P1 without showing."],
          limits: ["All the totals here are under-estimated by these tenders."],
        },
      }[key];
    }

    var summaryNow = null;
    function renderTiles() {
      tiles.textContent = "";
      var list = all(), s = core.summary(list);
      summaryNow = { list: list, s: s };
      function tile(key, label, value, sub, cls) {
        var open = ui.help === key;
        var t = el(tiles, "div", "pm-tile " + (cls || "") + (open ? " pm-tile-open" : ""));
        var top = el(t, "div", "pm-tile-top");
        el(top, "div", "pm-tile-label", label);
        el(top, "button", "pm-info", "i", { type: "button", "aria-expanded": String(open), "aria-controls": "pm-explain", "aria-label": "Explain: " + label, title: "What is this?" })
          .addEventListener("click", function () { ui.help = ui.help === key ? null : key; renderTiles(); });
        el(t, "div", "pm-tile-value", value);
        if (sub) el(t, "div", "pm-tile-sub", sub);
      }
      tile("impact", "Impact in " + YEAR, core.eurosShort(s.impact), core.eurosShort(s.carry) + " carried over · " + core.eurosShort(s.short) + " short");
      tile("p1", "P1 · act now", String(s.count("P1")), "impact ≥ " + core.eurosShort(core.TIER_P1), "pm-tier-P1");
      tile("p23", "P2 / P3", s.count("P2") + " / " + s.count("P3"), "P2 ≥ " + core.eurosShort(core.TIER_P2));
      tile("worst", "Largest delay", s.worst ? s.worst.delay + " d" : "—", s.worst ? s.worst.aka : "");
      tile("nodata", "No data", String(s.count("nodata")), "no value to spread", "pm-tier-nodata");
      if (!ui.help) return;
      var x = explain(ui.help, s, list);
      var panel = el(tiles, "div", "pm-explain", null, { id: "pm-explain", role: "region", "aria-label": x.title });
      var top = el(panel, "div", "pm-explain-top");
      el(top, "strong", "", x.title);
      el(top, "button", "pm-close", "×", { type: "button", "aria-label": "Close the explanation" }).addEventListener("click", function () { ui.help = null; renderTiles(); });
      el(panel, "div", "pm-explain-now", "Now: " + x.now);
      el(panel, "p", "", x.what);
      [["How it is calculated", x.how], ["How to read it", x.read], ["Limits", x.limits]].forEach(function (sec) {
        el(panel, "div", "pm-explain-h", sec[0]);
        var ul = el(panel, "ul");
        sec[1].forEach(function (l) { el(ul, "li", "", l); });
      });
    }

    /* ---- chart ---- */

    function renderChart(list) {
      Array.prototype.forEach.call(figure.querySelectorAll("svg, .pm-empty"), function (n) { n.remove(); });
      var plotted = list.filter(function (i) { return i.delay !== null && i.delay !== undefined; });
      if (!plotted.length) { el(figure, "div", "pm-empty", "No tender with the current filters."); return; }
      var W = Math.max(figure.clientWidth || 900, 320), H = W < NARROW_W ? HEIGHT_NARROW : HEIGHT;
      var iw = W - MARGIN.left - MARGIN.right, ih = H - MARGIN.top - MARGIN.bottom;
      var sc = core.chartScales(plotted, ui.scale, iw, ih, MARGIN), X = sc.X, Y = sc.Y, R = sc.R;
      var canvas = svg(figure, "svg", { "class": "pm-chart", viewBox: "0 0 " + W + " " + H, width: W, height: H, role: "group", "aria-label": "Priority map" });
      canvas.addEventListener("click", function (e) {
        if (e.target === canvas || e.target.classList.contains("pm-bg")) { ui.pinned = null; highlight(); renderDetail(); }
      });
      var qx = X(core.QUAD_DELAY), qy = Y(core.TIER_P1);
      svg(canvas, "rect", { "class": "pm-bg", x: MARGIN.left, y: MARGIN.top, width: iw, height: ih });
      svg(canvas, "rect", { "class": "pm-hot", x: qx, y: MARGIN.top, width: MARGIN.left + iw - qx, height: qy - MARGIN.top });
      function corner(cls, anchor, tx, ty, label) { svg(canvas, "text", { "class": "pm-corner " + cls, x: tx, y: ty, "text-anchor": anchor }, label); }
      corner("pm-corner-hot", "end", MARGIN.left + iw - 8, MARGIN.top + 18, "Act now");
      corner("", "start", MARGIN.left + 8, MARGIN.top + 18, "Close the gap");
      corner("", "end", MARGIN.left + iw - 8, MARGIN.top + ih - core.BASE - 8, "Speed up");
      corner("", "start", MARGIN.left + 8, MARGIN.top + ih - core.BASE - 8, "Follow");
      sc.yTicks.forEach(function (v) {
        svg(canvas, "line", { "class": v === 0 ? "pm-base" : "pm-grid", x1: MARGIN.left, x2: MARGIN.left + iw, y1: Y(v), y2: Y(v) });
        svg(canvas, "text", { "class": "pm-axis", x: MARGIN.left - 8, y: Y(v) + 4, "text-anchor": "end" }, v === 0 ? "0" : core.eurosShort(v));
      });
      for (var d = sc.x0; d <= sc.x1; d += 30) {
        svg(canvas, "line", { "class": "pm-grid pm-grid-v", x1: X(d), x2: X(d), y1: MARGIN.top, y2: MARGIN.top + ih });
        svg(canvas, "text", { "class": "pm-axis", x: X(d), y: MARGIN.top + ih + 16, "text-anchor": "middle" }, String(d));
      }
      svg(canvas, "text", { "class": "pm-axis-title", x: MARGIN.left + iw / 2, y: H - 6, "text-anchor": "middle" }, "Expected delay (days): the end after the start of the contract");
      svg(canvas, "text", { "class": "pm-axis-title", transform: "translate(14 " + (MARGIN.top + ih / 2) + ") rotate(-90)", "text-anchor": "middle" }, "Impact in " + YEAR + " (€)");
      svg(canvas, "line", { "class": "pm-ref pm-ref-zero", x1: X(0), x2: X(0), y1: MARGIN.top, y2: MARGIN.top + ih });
      svg(canvas, "line", { "class": "pm-ref", x1: qx, x2: qx, y1: MARGIN.top, y2: MARGIN.top + ih });
      svg(canvas, "line", { "class": "pm-ref", x1: MARGIN.left, x2: MARGIN.left + iw, y1: qy, y2: qy });
      svg(canvas, "text", { "class": "pm-ref-label", x: MARGIN.left + 4, y: qy - 4 }, "P1 ≥ " + core.eurosShort(core.TIER_P1));

      var layer = svg(canvas, "g", { "class": "pm-points" }), placed = [];
      plotted.slice().sort(function (a, b) { return b.value - a.value; }).forEach(function (it) {
        var cx = X(it.delay), cy = Y(it.impact), r = R(it.value);
        var g = svg(layer, "g", { "class": "pm-point pm-tier-" + it.tier, "data-pm": it.id, tabindex: 0, role: "button",
          "aria-label": it.aka + ": " + (it.impact ? core.euros(it.impact) : TIERS[it.tier].label) + ", delay " + it.delay + " days" });
        svg(g, "circle", { cx: cx, cy: cy, r: r });
        placed.push({ it: it, cx: cx, cy: cy, r: r, g: g });
        g.addEventListener("pointerenter", function (e) { ui.hover = it.id; highlight(); showTip(it, e); });
        g.addEventListener("pointermove", function (e) { showTip(it, e); });
        g.addEventListener("pointerleave", function () { ui.hover = null; highlight(); tip.setAttribute("hidden", ""); });
        g.addEventListener("focus", function () { ui.hover = it.id; highlight(); });
        g.addEventListener("blur", function () { ui.hover = null; highlight(); });
        g.addEventListener("click", function (e) { e.stopPropagation(); pin(it.id); });
        g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pin(it.id); } });
      });
      core.placeLabels(placed, W).forEach(function (l) {
        var p = placed.filter(function (q) { return q.it.id === l.id; })[0];
        svg(p.g, "text", { "class": "pm-label", x: l.x, y: l.y, "text-anchor": l.anchor }, l.text);
      });
      highlight();
    }

    function showTip(it, e) {
      tip.textContent = "";
      el(tip, "div", "pm-tip-title", it.aka);
      el(tip, "div", "pm-tip-sub", it.name + " · " + it.state + " · " + (it.ccp || "no type"));
      var dl = el(tip, "dl");
      [["Needed by", fmt(it.need)], ["Expected end", fmt(it.proj)], ["Delay", it.delay === null ? "—" : core.signed(it.delay) + " d"],
       ["Impact", it.impact ? core.euros(it.impact) : TIERS[it.tier].label]].forEach(function (r) { el(dl, "dt", "", r[0]); el(dl, "dd", "", r[1]); });
      tip.removeAttribute("hidden");
      var box = figure.getBoundingClientRect(), left = e.clientX - box.left, top = e.clientY - box.top;
      tip.style.left = Math.min(left + 14, Math.max(0, box.width - tip.offsetWidth - 4)) + "px";
      tip.style.top = (top + tip.offsetHeight + 24 > box.height ? top - tip.offsetHeight - 14 : top + 14) + "px";
    }

    /* ---- highlight, detail ---- */

    function pin(id) {
      ui.pinned = ui.pinned === id ? null : id;
      highlight();
      renderDetail();
      if (ui.pinned) detail.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }

    function highlight() {
      var focus = ui.hover !== null ? ui.hover : ui.pinned;
      root.classList.toggle("pm-has-focus", focus !== null);
      Array.prototype.forEach.call(root.querySelectorAll("[data-pm]"), function (n) {
        // @relation(PRI-0004, scope=line)
        n.classList.toggle("pm-on", focus !== null && n.getAttribute("data-pm") === String(focus));
        n.classList.toggle("pm-pinned", ui.pinned !== null && n.getAttribute("data-pm") === String(ui.pinned));
      });
    }

    function renderDetail() {
      detail.textContent = "";
      var base = ui.pinned !== null && items.filter(function (x) { return x.id === ui.pinned; })[0];
      detail.classList.toggle("pm-detail-open", !!base);
      if (!base) return;
      var it = core.view(base, ui.scn), otherKey = ui.scn === "est" ? "plan" : "est", other = base.scenario[otherKey];
      var top = el(detail, "div", "pm-detail-top");
      el(top, "span", "pm-badge pm-tier-" + it.tier, TIERS[it.tier].long);
      el(top, "a", "pm-detail-title", it.aka, { href: it.url });
      el(top, "span", "pm-detail-id", it.name);
      el(top, "button", "pm-close", "×", { type: "button", "aria-label": "Close" }).addEventListener("click", function () { ui.pinned = null; highlight(); renderDetail(); });
      var rows = [
        ["State", it.state + (it.ccp ? " · " + it.ccp : "") + (it.owner ? " · " + it.owner : "")],
        ["Needed by", fmt(it.need)],
        [SCENARIOS[ui.scn], fmt(it.proj) + " (" + (it.delay === null ? "—" : core.signed(it.delay) + " d") + ")"],
        [SCENARIOS[otherKey], fmt(other.proj) + " (" + (other.delay === null ? "—" : core.signed(other.delay) + " d") + ") · impact " + core.eurosShort(other.impact)],
        ["Value", it.value ? core.euros(it.value) + (it.from_pb ? " · base price of the tender, spread over the term" : it.prorata ? " · spread over the term" : "") : "no value"],
        ["Carried " + (YEAR - 1) + "→" + YEAR, core.euros(it.carry)],
        ["Short in " + YEAR, core.euros(it.short)],
      ];
      if (it.go_by) rows.push(["Go by", it.go_by + (it.go_by < data.today ? " · already past" : "")]);
      var dl = el(detail, "dl", "pm-detail-grid");
      rows.forEach(function (r) { el(dl, "dt", "", r[0]); el(dl, "dd", "", r[1]); });
      var links = el(detail, "div", "pm-detail-links");
      it.contracts.forEach(function (c) { el(links, "a", "", c.name, { href: c.url }); });
    }

    /* ---- table ---- */

    var COLUMNS = [["tier", ""], ["aka", "Tender"], ["state", "State"], ["need", "Needed by"], ["proj", "End"], ["delay", "Delay (d)", 1],
      ["value", "Value", 1], ["carry", "Carried " + (YEAR - 1) + "→" + YEAR, 1], ["short", "Short in " + YEAR, 1], ["impact", "Impact", 1]];

    function renderTable(list) {
      tableWrap.textContent = "";
      if (!list.length) return;
      var rows = core.sortRows(list, ui.sort.key, ui.sort.dir);
      var maxImpact = Math.max.apply(null, [1].concat(rows.map(function (r) { return r.impact; })));
      var table = el(tableWrap, "table", "pm-table"), tr = el(el(table, "thead"), "tr");
      COLUMNS.forEach(function (col) {
        var th = el(tr, "th", col[2] ? "pm-num" : "");
        if (col[0] === "tier") return;
        var active = ui.sort.key === col[0];
        var b = el(th, "button", "pm-sort", col[1], { type: "button" });
        th.setAttribute("aria-sort", active ? (ui.sort.dir > 0 ? "ascending" : "descending") : "none");
        if (active) el(b, "span", "pm-sort-arrow", ui.sort.dir > 0 ? " ▲" : " ▼");
        b.addEventListener("click", function () { ui.sort = { key: col[0], dir: active ? -ui.sort.dir : (col[2] ? -1 : 1) }; renderTable(visible()); });
      });
      var body = el(table, "tbody"), eur = function (n) { return n ? core.euros(n) : "—"; };
      rows.forEach(function (it) {
        var row = el(body, "tr", "", null, { "data-pm": it.id, tabindex: 0 });
        el(el(row, "td"), "span", "pm-badge pm-tier-" + it.tier, TIERS[it.tier].label);
        var name = el(row, "td", "pm-name");
        el(name, "a", "", it.aka, { href: it.url }).addEventListener("click", function (e) { e.stopPropagation(); });
        el(name, "span", "pm-id", it.name);
        el(row, "td", "", it.state);
        el(row, "td", "", fmt(it.need));
        el(row, "td", "", fmt(it.proj));
        el(row, "td", "pm-num " + (it.delay > 0 ? "pm-late" : ""), it.delay === null ? "—" : core.signed(it.delay));
        el(row, "td", "pm-num", eur(it.value));
        el(row, "td", "pm-num", eur(it.carry));
        el(row, "td", "pm-num", eur(it.short));
        var imp = el(row, "td", "pm-num pm-impact");
        el(imp, "div", "pm-bar").style.width = (it.impact / maxImpact * 100).toFixed(1) + "%";
        el(imp, "span", "", eur(it.impact));
        row.addEventListener("pointerenter", function () { ui.hover = it.id; highlight(); });
        row.addEventListener("pointerleave", function () { ui.hover = null; highlight(); });
        row.addEventListener("click", function () { pin(it.id); });
        row.addEventListener("keydown", function (e) { if (e.key === "Enter") pin(it.id); });
      });
      highlight();
    }

    function renderFoot() {
      var legend = el(foot, "div", "pm-legend", "Radius of the bubble = value of the contract · hollow bubble = no value to spread.");
      if (data.awarded.length) {
        var line = el(foot, "div", "pm-closed", "Already awarded, left out of the map: ");
        data.awarded.forEach(function (a, i) {
          if (i) line.appendChild(document.createTextNode(", "));
          el(line, "a", "", a.aka, { href: a.url });
        });
        line.appendChild(document.createTextNode("."));
      }
      return legend;
    }

    function draw() {
      var list = visible();
      renderTiles();
      renderChart(list);
      renderTable(list);
      renderDetail();
    }

    draw();
    renderFoot();
    var lastW = figure.clientWidth, observer = null;
    if (window.ResizeObserver) {
      observer = new ResizeObserver(function () {
        if (Math.abs(figure.clientWidth - lastW) > 8) { lastW = figure.clientWidth; renderChart(visible()); }
      });
      observer.observe(figure);
    }
    return function unmount() {
      if (observer) observer.disconnect();
      kept = { url: host.url, ui: ui };
    };
  }

  (window.CM = window.CM || {}).draw = Object.assign(window.CM.draw || {}, { priority: mount });
})();
