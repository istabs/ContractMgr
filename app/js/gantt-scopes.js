// @relation(GNT-0001, scope=file)
// @relation(GNT-0005, scope=file)
// @relation(GNT-0006, scope=file)
// @relation(GNT-0007, scope=file)
// @relation(UI-0026, scope=file)
// @relation(STO-0043, scope=file)
// The Gantt by scope, drawn in the browser from the data of CM.reports.gantt.build (the original's dashboard/gantt.py).
// The original's static/js/gantt-scopes.js, changed only where it touched the server or had to run again after a
// navigation (the page is drawn by the shell, not loaded): CM.draw.gantt(holder, data, host) instead of reading the
// page's JSON, returning what undoes it (the listener of the document); the chart reloaded from ?data=1 after a change
// in the side panel is the shell's redrawing of the page (UI-0016), which keeps the folds and filters in
// localStorage (per data folder, `host.store`) and the scroll and the search in `kept`; the item open in a panel
// that is put back as it was (`restore`) is marked without scrolling to it, as the original's redraw does. The decisions (lanes, window, axis, tree, arrow shapes) are in gantt-core.js
// and tested under Node; this file is the wiring: it needs a manual check against the UAT suite (WEB-GNT-*).
(function () {
  "use strict";

  var core = window.GanttCore;
  var kept = null; // {url, left, top, search, index}: the chart's scroll and search when the page was left or drawn again
  var ROW = 22, BAR = 14, CONTRACT_H = BAR + 4, INDENT = 14, ARROW_INSET = 6, INHERIT_INSET = 8;
  var ZOOM_STEP = 1.5, ZOOM_MAX = 12, CHART_MIN_H = 140;
  var BASE_KEY = "gantt-scopes";

  function el(parent, tag, cls, text, attrs) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(node);
    return node;
  }

  // The choices kept in localStorage, read back: only the known keys, each with the type it must have, are taken;
  // broken JSON, what is not an object, a key of another type, `__proto__` and unknown keys leave the defaults. The
  // original copied whatever was stored (`Object.assign`); what is stored can be changed by any page of the same
  // address (M9 security review). The search is never taken from it: the page sets it.
  // @relation(GNT-0006, scope=function)
  // @relation(STO-0043, scope=function)
  function settingsFrom(text) {
    var state = { scopedOnly: false, showAttic: false, showUndated: false, zoom: 1, collapsed: [], from: "", to: "", label: null, search: "" };
    var saved;
    try { saved = JSON.parse(text || "{}"); } catch (e) { return state; }
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return state;
    var own = function (k) { return Object.prototype.hasOwnProperty.call(saved, k); };
    ["scopedOnly", "showAttic", "showUndated"].forEach(function (k) { if (own(k) && typeof saved[k] === "boolean") state[k] = saved[k]; });
    if (own("zoom") && typeof saved.zoom === "number" && saved.zoom >= 1 && saved.zoom <= ZOOM_MAX) state.zoom = saved.zoom;
    if (own("collapsed") && Array.isArray(saved.collapsed)) state.collapsed = saved.collapsed.filter(function (k) { return typeof k === "string"; });
    ["from", "to"].forEach(function (k) { if (own(k) && typeof saved[k] === "string") state[k] = saved[k]; });
    if (own("label") && typeof saved.label === "number" && isFinite(saved.label) && saved.label > 0) state.label = saved.label;
    return state;
  }

  function mount(holder, data, host) {
    var model = core.prepare(data);
    var KEY = BASE_KEY + (host.store ? ":" + host.store : ""); // the folds name scopes of this folder: kept per folder
    var again = !!(host.redraw && kept && kept.url === host.url); // drawn again where it stands: the search stays

    // What the person chose survives a reload (a convenience: the chart works without it)
    var stored = null;
    try { stored = localStorage.getItem(KEY); } catch (e) { /* private window */ }
    var state = settingsFrom(stored);
    var collapsed = new Set(state.collapsed);
    state.search = again && kept.search ? kept.search : "";
    function save() {
      state.collapsed = Array.from(collapsed);
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private window */ }
    }

    var root = el(holder, "div", "gs");
    root.style.setProperty("--gs-label-w", "440px");
    var toolbar = el(root, "div", "gs-toolbar");
    var out = el(root, "div");
    var view = null, resizeObserver = null, shownGroups = [], searchResults = [], searchIndex = again && kept.search ? kept.index : 0;
    var undatedOpen = false;

    // Links to a contract or tender carry data-detail, so detail-panel.js opens them as a page or in the side
    // panel, as in the lists (UI-0005); a click on a link must not also fold the scope it is in.
    function link(parent, url, text, cls) {
      return el(parent, "a", "gs-link " + (cls || ""), text, { href: url, "data-detail": "" });
    }

    function foldClick(fn) {
      return function (evt) { if (!(evt.target.closest && evt.target.closest("a"))) fn(); };
    }

    /* ---- toolbar ---- */

    function toggle(label, title, field) {
      var b = el(toolbar, "button", "", label, { title: title, type: "button" });
      b.addEventListener("click", function () { state[field] = !state[field]; save(); render(); });
      return { button: b, field: field };
    }
    var toggles = [
      toggle("Scope", "Hide tenders and contracts with no scope", "scopedOnly"),
      toggle("Archive", "Show archived tenders and contracts", "showAttic"),
      toggle("No dates", "List also the contracts and tenders with no dates", "showUndated"),
    ];

    var windowBox = el(toolbar, "div", "gs-window");
    var windowInputs = {};
    [["from", "From", "Start of the window"], ["to", "To", "End of the window"]].forEach(function (f) {
      var label = el(windowBox, "label", "gs-window-field", f[1]);
      var input = el(label, "input", "", null, { type: "date", title: f[2] });
      input.value = state[f[0]];
      input.addEventListener("change", function () { state[f[0]] = input.value; save(); render(); });
      windowInputs[f[0]] = input;
    });
    el(windowBox, "button", "", "Reset", { type: "button", title: "Show the whole period" }).addEventListener("click", function () {
      state.from = state.to = ""; save(); render();
    });

    var searchBox = el(toolbar, "div", "gs-search");
    var searchInput = el(searchBox, "input", "", null, { type: "search", placeholder: "Search…", "aria-label": "Search the Gantt" });
    var searchPrev = el(searchBox, "button", "", "↑", { title: "Previous result", type: "button" });
    var searchNext = el(searchBox, "button", "", "↓", { title: "Next result", type: "button" });
    var searchStatus = el(searchBox, "span", "gs-search-status", "", { "aria-live": "polite" });
    searchInput.value = state.search;

    el(toolbar, "div", "gs-spacer");
    [["−", "Zoom out", function () { setZoom(state.zoom / ZOOM_STEP); }],
     ["Fit", "Fit the whole period to the width", function () { setZoom(1); }],
     ["+", "Zoom in", function () { setZoom(state.zoom * ZOOM_STEP); }]].forEach(function (b) {
      el(toolbar, "button", "", b[0], { title: b[1], type: "button" }).addEventListener("click", b[2]);
    });
    [["Collapse", "Collapse groups and scopes", true, true], ["Scopes", "Open the groups and collapse the scopes", false, true],
     ["Expand", "Expand groups and scopes", false, false]].forEach(function (b) {
      el(toolbar, "button", "", b[0], { title: b[1], type: "button" }).addEventListener("click", function () {
        shownGroups.forEach(function (k) { if (b[2]) collapsed.add(k); else collapsed.delete(k); });
        allScopeKeys().forEach(function (k) { if (b[3]) collapsed.add(k); else collapsed.delete(k); });
        save(); render();
      });
    });

    function allScopeKeys() {
      return core.shownScopes(model, state).map(function (s) { return s.key; });
    }

    function setZoom(value) {
      var next = Math.min(ZOOM_MAX, Math.max(1, value));
      if (!view || next === state.zoom) { state.zoom = next; return; }
      var chart = view.chart, body = view.body;
      var labelW = function () { var l = body.querySelector(".gs-label"); return l ? l.offsetWidth : 0; };
      var before = body.scrollWidth - labelW(), visible = chart.clientWidth - labelW();
      var center = state.zoom === 1 ? view.todayFraction : (chart.scrollLeft + visible / 2) / before;
      state.zoom = next; save();
      body.style.width = state.zoom * 100 + "%";
      view.drawAxis();
      chart.scrollLeft = center * (body.scrollWidth - labelW()) - visible / 2;
    }

    /* ---- search (GNT-0007) ---- */

    function clearMarks() {
      Array.prototype.forEach.call(root.querySelectorAll("mark.gs-search-mark"), function (mark) {
        var parent = mark.parentNode;
        mark.replaceWith(document.createTextNode(mark.textContent));
        if (parent) parent.normalize();
      });
      Array.prototype.forEach.call(root.querySelectorAll(".gs-search-hit, .gs-search-current"), function (n) {
        n.classList.remove("gs-search-hit", "gs-search-current");
      });
    }

    function markText(node, query) {
      var texts = [], walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) texts.push(walker.currentNode);
      var needle = query.toLocaleLowerCase("pt-PT");
      texts.forEach(function (t) {
        var text = t.nodeValue, lower = text.toLocaleLowerCase("pt-PT"), from = 0, at = lower.indexOf(needle);
        if (at < 0) return;
        var frag = document.createDocumentFragment();
        while (at >= 0) {
          if (at > from) frag.appendChild(document.createTextNode(text.slice(from, at)));
          el(frag, "mark", "gs-search-mark", text.slice(at, at + query.length));
          from = at + query.length;
          at = lower.indexOf(needle, from);
        }
        if (from < text.length) frag.appendChild(document.createTextNode(text.slice(from)));
        t.replaceWith(frag);
      });
    }

    function focusResult(index, smooth) {
      if (!searchResults.length) {
        searchIndex = -1;
        searchStatus.textContent = state.search ? "0 results" : "";
        searchPrev.disabled = searchNext.disabled = true;
        return;
      }
      searchIndex = (index + searchResults.length) % searchResults.length;
      searchResults.forEach(function (n) { n.classList.remove("gs-search-current"); });
      var current = searchResults[searchIndex];
      current.classList.add("gs-search-current");
      searchStatus.textContent = searchIndex + 1 + " / " + searchResults.length;
      searchPrev.disabled = searchNext.disabled = false;
      var chart = current.closest(".gs-chart"), row = current.closest(".gs-row");
      if (chart && row) {
        var opts = { top: row.offsetTop - (chart.clientHeight - row.offsetHeight) / 2, behavior: smooth ? "smooth" : "auto" };
        if (current.classList.contains("gs-bar")) {
          var labelW = parseFloat(getComputedStyle(root).getPropertyValue("--gs-label-w")) || 0;
          opts.left = current.offsetLeft + current.offsetWidth / 2 - (chart.clientWidth - labelW) / 2;
        }
        chart.scrollTo(opts);
      }
    }

    function applySearch(smooth) {
      clearMarks();
      searchResults = [];
      if (!state.search) { searchStatus.textContent = ""; searchPrev.disabled = searchNext.disabled = true; return; }
      Array.prototype.forEach.call(root.querySelectorAll(".gs-body [data-search]"), function (n) {
        if (!core.matches(n.dataset.search, state.search)) return;
        n.classList.add("gs-search-hit");
        markText(n, state.search);
        searchResults.push(n);
      });
      focusResult(Math.min(Math.max(searchIndex, 0), searchResults.length - 1), smooth);
    }

    searchInput.addEventListener("input", function () {
      var was = !!state.search;
      state.search = searchInput.value.trim();
      searchIndex = 0;
      if (was !== !!state.search) render(); else applySearch(false); // searching shows the collapsed branches
    });
    searchInput.addEventListener("keydown", function (evt) {
      if (evt.key === "Enter") { evt.preventDefault(); focusResult(searchIndex + (evt.shiftKey ? -1 : 1), true); }
      else if (evt.key === "Escape" && searchInput.value) { searchInput.value = ""; searchInput.dispatchEvent(new Event("input")); }
    });
    searchPrev.addEventListener("click", function () { focusResult(searchIndex - 1, true); });
    searchNext.addEventListener("click", function () { focusResult(searchIndex + 1, true); });
    searchPrev.disabled = searchNext.disabled = true;

    /* ---- highlight tender <-> contract ---- */

    function linkHover(node, key) {
      node.dataset.key = key;
      node.addEventListener("mouseenter", function () {
        root.classList.add("gs-dim");
        Array.prototype.forEach.call(root.querySelectorAll("[data-key]"), function (o) { o.classList.toggle("gs-hl", o.dataset.key === key); });
      });
      node.addEventListener("mouseleave", function () {
        root.classList.remove("gs-dim");
        Array.prototype.forEach.call(root.querySelectorAll(".gs-hl"), function (o) { o.classList.remove("gs-hl"); });
      });
    }

    /* ---- the chart ---- */

    function render() {
      toggles.forEach(function (t) {
        t.button.classList.toggle("mod-cta", !!state[t.field]);
        t.button.setAttribute("aria-pressed", String(!!state[t.field]));
      });
      out.textContent = "";
      root.classList.remove("gs-dim");
      renderChart();
      applySearch(false);
      markActive(false);
    }

    /* ---- the item open in the side panel (GNT-0008) ---- */

    var activeUrl = null;

    function markActive(scroll) {
      // @relation(GNT-0008, scope=function)
      Array.prototype.forEach.call(root.querySelectorAll(".gs-active"), function (n) { n.classList.remove("gs-active"); });
      if (!activeUrl) return;
      var found = Array.prototype.filter.call(root.querySelectorAll(".gs-body a[href]"), function (a) { return a.getAttribute("href") === activeUrl; });
      if (!found.length) return;
      var target = null;
      found.forEach(function (a) {
        a.classList.add("gs-active");
        var row = a.closest(".gs-row");
        if (row) row.classList.add("gs-active");
        if (!target && a.classList.contains("gs-bar") && a.style.display !== "none" && !a.classList.contains("gs-mini")) target = a;
      });
      target = target || found[0];
      var chart = target.closest(".gs-chart"), row = target.closest(".gs-row");
      if (scroll && chart && row) {
        var opts = { top: row.offsetTop - (chart.clientHeight - row.offsetHeight) / 2, behavior: "smooth" };
        if (target.classList.contains("gs-bar")) {
          var labelW = parseFloat(getComputedStyle(root).getPropertyValue("--gs-label-w")) || 0;
          var room = chart.clientWidth - labelW; // the part of the chart not covered by the descriptions
          // centred; a bar wider than the room starts at its left edge, clear of the descriptions
          opts.left = target.offsetWidth > room - 16 ? target.offsetLeft - 8 : target.offsetLeft + target.offsetWidth / 2 - room / 2;
          opts.left = Math.max(0, opts.left);
        }
        chart.scrollTo(opts);
      }
    }

    var onPanel = function (ev) {
      activeUrl = ev.detail && ev.detail.href || null;
      var restore = !!(ev.detail && ev.detail.restore); // the view put back as it was: mark, neither unfold nor scroll
      if (activeUrl && model && !restore) {
        // unfold what hides it, then draw again with the item marked and in view
        var shown = core.shownScopes(model, state).filter(function (s) { return s.tenders.length || s.contracts.length; });
        var keys = core.keysHolding(core.buildTree(shown), activeUrl);
        if (keys && keys.some(function (k) { return collapsed.has(k); }) && !state.search) {
          keys.forEach(function (k) { collapsed.delete(k); });
          save();
          var left = view ? view.chart.scrollLeft : 0;
          render();
          if (view) view.chart.scrollLeft = left;
        }
      }
      markActive(!restore);
    };
    document.addEventListener("detail-panel:change", onPanel);

    function renderChart() {
      var shown = core.shownScopes(model, state).filter(function (s) { return s.tenders.length || s.contracts.length; });
      if (!shown.length) { el(out, "p", "muted", "No tenders or contracts to show."); view = null; return; }

      var win = core.chartWindow(model, shown, state.from, state.to);
      windowInputs.from.value = core.iso(win.t0);
      windowInputs.to.value = core.iso(win.t1 - 1);
      var pos = function (d) { return core.position(win, d); };
      var inWindow = function (d) { return d >= win.t0 && d <= win.t1; };

      var chart = el(out, "div", "gs-chart", null, { "data-keep-scroll": "gantt-chart" }); // UI-0014: kept when leaving
      var body = el(chart, "div", "gs-body");
      body.style.width = state.zoom * 100 + "%";
      var grid = el(body, "div", "gs-grid");
      var links = el(body, "div", "gs-links");
      var inheritLinks = el(body, "div", "gs-links gs-links-top");

      var header = el(body, "div", "gs-row gs-header");
      var corner = el(header, "div", "gs-label");
      var axis = el(header, "div", "gs-track");
      var resizer = el(corner, "div", "gs-resizer", null, { title: "Drag to set the width · double click to reset" });
      resizer.addEventListener("pointerdown", function (evt) {
        evt.preventDefault();
        var startX = evt.clientX, startW = corner.offsetWidth;
        resizer.setPointerCapture(evt.pointerId);
        resizer.classList.add("gs-dragging");
        var move = function (e) { state.label = Math.round(startW + e.clientX - startX); drawAxis(); };
        var stop = function () { resizer.removeEventListener("pointermove", move); resizer.classList.remove("gs-dragging"); save(); };
        resizer.addEventListener("pointermove", move);
        resizer.addEventListener("pointerup", stop, { once: true });
        resizer.addEventListener("pointercancel", stop, { once: true });
      });
      resizer.addEventListener("dblclick", function () { state.label = null; save(); drawAxis(); });

      var ticks = el(grid, "div");

      function drawAxis() {
        if (!root.isConnected) return;
        var width = chart.clientWidth;
        if (!width) return;
        var labelWidth = core.labelWidthFor(width, state.label);
        root.style.setProperty("--gs-label-w", labelWidth + "px");
        var layout = core.axisLayout(win, width, state.zoom, labelWidth);
        ticks.textContent = "";
        axis.textContent = "";
        layout.ticks.forEach(function (t) {
          el(ticks, "div", "gs-tick" + (t.year ? " gs-tick-year" : "")).style.left = pos(t.day) + "%";
          if (t.label !== null) el(axis, "div", "gs-tick-label" + (t.year ? " gs-tick-year" : ""), t.label).style.left = pos(t.day) + "%";
        });
      }

      var todayLine = el(grid, "div", "gs-today", null, { title: "Today: " + core.iso(model.today) });
      todayLine.style.left = pos(model.today) + "%";
      if (!inWindow(model.today)) todayLine.style.display = "none";

      var rowCount = 1, depth = 0;
      function addRow(cls) {
        var row = el(body, "div", "gs-row " + cls);
        row.style.setProperty("--gs-indent", depth * INDENT + "px");
        return { row: row, index: rowCount++, label: el(row, "div", "gs-label"), track: el(row, "div", "gs-track") };
      }

      function addBar(track, item, cls, text, url, title) {
        var bar = el(track, "a", "gs-bar " + cls, null, { href: url, "data-detail": "" });
        bar.style.left = pos(item.start) + "%";
        bar.style.width = pos(item.end) - pos(item.start) + "%";
        if (item.end <= win.t0 || item.start >= win.t1) bar.style.display = "none";
        if (text) el(bar, "span", "gs-bar-text", text);
        bar.title = title;
        return bar;
      }

      // The solid part of a contract and, where the real dates differ from the contractual ones, the deviations
      function addContract(track, c, cls, text) {
        if (c.risk !== null) cls += " gs-risk";
        var main = addBar(track, { start: c.solidStart, end: c.solidEnd }, cls, text, c.url, c.title);
        if (cls.split(/\s+/).indexOf("gs-mini") < 0) main.dataset.search = c.title;
        var bars = [main];
        if (c.lead) { main.classList.add("gs-has-lead"); bars.push(addBar(track, c.lead, cls + " gs-gap gs-lead", "", c.url, c.title)); }
        if (c.gap) { main.classList.add("gs-has-gap"); bars.push(addBar(track, c.gap, cls + " gs-gap", "", c.url, c.title)); }
        return bars;
      }

      function addArrow(tender, tenderRow, contract, contractRow) {
        if (!inWindow(contract.start) || tender.end <= win.t0 || tender.start >= win.t1) return;
        var xT = pos(tender.end), xC = pos(contract.start);
        var yT = tenderRow * ROW + ROW / 2, yC = contractRow * ROW + (ROW + CONTRACT_H) / 2;
        var arrow = el(links, "div", "gs-arrow");
        arrow.dataset.key = "t" + tender.id;
        var h = el(arrow, "div", "gs-arrow-h");
        h.style.top = yT + "px";
        if (xC >= xT) { h.style.left = xT + "%"; h.style.width = "calc(" + (xC - xT) + "% + " + ARROW_INSET + "px)"; }
        else { h.style.left = "calc(" + xC + "% + " + ARROW_INSET + "px)"; h.style.width = "max(0px, calc(" + (xT - xC) + "% - " + ARROW_INSET + "px))"; }
        var v = el(arrow, "div", "gs-arrow-v");
        v.style.left = "calc(" + xC + "% + " + ARROW_INSET + "px)";
        v.style.top = yC + 4 + "px";
        v.style.height = yT - yC - 4 + "px";
        var tip = el(arrow, "div", "gs-arrow-tip");
        tip.style.left = "calc(" + xC + "% + " + ARROW_INSET + "px)";
        tip.style.top = yC + "px";
      }

      function addInherit(prev, prevRow, next, nextRow) {
        var prevEnd = prev.last !== null ? prev.last : prev.start;
        if (!inWindow(next.start) || prevEnd < win.t0) return;
        var xOut = "max(" + pos(prev.start) + "%, calc(" + pos(prevEnd) + "% - " + INHERIT_INSET + "px))";
        var nextEnd = next.last !== null ? next.last : next.start;
        var xIn = "min(" + pos(nextEnd) + "%, calc(" + pos(next.start) + "% + " + INHERIT_INSET + "px))";
        var arrow = el(inheritLinks, "div", "gs-arrow gs-inherit");
        var geo = core.inheritGeometry(prevRow * ROW, nextRow * ROW, prevRow === nextRow, ROW, CONTRACT_H);
        var tip = el(null, "div", "gs-inh-tip");
        if (geo.kind === "arc") {
          var arc = el(arrow, "div", "gs-inh-u");
          arc.style.left = "calc(min(" + xOut + ", " + xIn + ") - 1px)";
          arc.style.width = "calc(max(" + xOut + ", " + xIn + ") - min(" + xOut + ", " + xIn + ") + 2px)";
          arc.style.top = geo.top + "px";
          tip.classList.add("gs-inh-up");
        } else {
          [["gs-inh-r", xOut, xIn], ["gs-inh-l", xIn, xOut]].forEach(function (c) {
            var curve = el(arrow, "div", "gs-inh-s " + c[0]);
            curve.style.left = "calc(" + c[1] + " - 1px)";
            curve.style.width = "max(0px, calc(" + c[2] + " - " + c[1] + " + 2px))";
            curve.style.top = geo.top + "px";
            curve.style.height = geo.height + "px";
            curve.classList.toggle("gs-inh-flip", geo.flip);
            var a = el(curve, "div"), b = el(curve, "div");
            a.style.height = geo.first + "px";
            b.style.top = geo.first - 2 + "px";
            b.style.height = geo.height - geo.first + 2 + "px";
            a.style.borderBottomLeftRadius = "min(100%, " + geo.radiusFirst + "px) 100%";
            b.style.borderTopRightRadius = "min(100%, " + geo.radiusSecond + "px) 100%";
          });
          tip.classList.add(geo.tipDown ? "gs-inh-down" : "gs-inh-up");
        }
        arrow.appendChild(tip);
        tip.style.left = xIn;
        tip.style.top = geo.tipTop + "px";
      }

      var rowOf = new Map();
      var undated = [];
      if (!state.showUndated) shown.forEach(function (s) {
        s.contracts.concat(s.tenders).forEach(function (i) { if (i.start === null) undated.push(i); });
      });

      function renderScope(s) {
        var folded = !state.search && collapsed.has(s.key);
        var head = addRow("gs-scope" + (folded ? " gs-folded" : ""));
        head.row.title = folded ? "Expand scope" : "Collapse scope";
        head.row.dataset.search = s.label;
        head.row.addEventListener("click", foldClick(function () { toggleFold(s.key, folded); }));
        var name = el(head.label, "span", "gs-scope-name");
        el(name, "span", "gs-chevron", folded ? "▸" : "▾");
        el(name, "span", "", s.label);
        var nC = s.contracts.length, nT = s.tenders.length;
        el(head.label, "span", "gs-count", nC + " contract" + (nC === 1 ? "" : "s") + " · " + nT + " tender" + (nT === 1 ? "" : "s"));

        if (folded) {
          s.contracts.filter(function (c) { return c.start !== null; }).forEach(function (c) { addContract(head.track, c, "gs-contract gs-mini gs-" + c.kind); });
          return;
        }

        var contractRow = new Map();
        s.lanes.forEach(function (lane, i) {
          var r = addRow("gs-contracts");
          if (i === 0) el(r.label, "span", "gs-kind", "Contracts");
          lane.forEach(function (c) {
            addContract(r.track, c, "gs-contract gs-" + c.kind, c.text).forEach(function (bar) { if (c.tender) linkHover(bar, "t" + c.tender); });
            contractRow.set(c.id, r.index);
            rowOf.set(c.id, r.index);
          });
        });

        if (state.showUndated) {
          var noDate = s.contracts.filter(function (c) { return c.start === null; }).sort(core.byContract);
          if (noDate.length && !s.lanes.length) el(addRow("gs-section").label, "span", "gs-kind", "Contracts");
          noDate.forEach(function (c) {
            var r = addRow("gs-contracts gs-nodate");
            r.row.dataset.search = c.title;
            if (c.tender) linkHover(r.row, "t" + c.tender);
            link(r.label, c.url, c.nr, "gs-ref");
            if (c.aka) el(r.label, "span", "gs-desc", c.aka);
            r.label.title = c.title;
          });
        }

        var listed = s.tenders.filter(function (t) { return t.start !== null || state.showUndated; });
        if (listed.length) el(addRow("gs-section gs-divider").label, "span", "gs-kind", "Tenders");
        listed.forEach(function (t) {
          var r = addRow("gs-tender" + (t.start === null ? " gs-nodate" : ""));
          r.row.dataset.search = t.title;
          linkHover(r.row, "t" + t.id);
          if (t.start !== null) t.contracts.forEach(function (cid) { if (contractRow.has(cid)) addArrow(t, r.index, contractById[cid], contractRow.get(cid)); });
          link(r.label, t.url, t.ref, "gs-ref");
          if (t.type) el(r.label, "span", "gs-ccp", t.type);
          if (t.desc) el(r.label, "span", "gs-desc", t.desc);
          r.label.title = t.title;
          if (t.start === null) return;
          var bar = addBar(r.track, t, "gs-tender-bar gs-" + t.kind + (t.overrun ? " gs-overrun" : ""), t.type ? t.ref + " · " + t.type : t.ref, t.url, t.title);
          var realEnd = t.concluded ? t.end : (model.today < t.end ? model.today : t.end);
          var span = pos(t.end) - pos(t.start);
          if (realEnd > t.start && span > 0) el(bar, "div", "gs-real").style.width = (pos(realEnd) - pos(t.start)) / span * 100 + "%";
        });
      }

      var contractById = {};
      model.contracts.forEach(function (c) { contractById[c.id] = c; });

      function renderNode(node) {
        core.sortedGroups(node).forEach(function (g) {
          var folded = !state.search && collapsed.has(g.key);
          var inside = core.groupScopes(g);
          var head = addRow("gs-scope gs-group gs-lvl" + Math.min(depth + 1, 4) + (folded ? " gs-folded" : ""));
          head.row.title = folded ? "Expand group" : "Collapse group";
          head.row.dataset.search = g.label;
          head.row.addEventListener("click", foldClick(function () { toggleFold(g.key, folded); }));
          var name = el(head.label, "span", "gs-scope-name");
          el(name, "span", "gs-chevron", folded ? "▸" : "▾");
          el(name, "span", "", g.label);
          el(head.label, "span", "gs-count", inside.length + " scope" + (inside.length === 1 ? "" : "s"));
          if (folded) {
            var seen = new Set();
            inside.forEach(function (s) { s.contracts.forEach(function (c) {
              if (c.start !== null && !seen.has(c.id)) { seen.add(c.id); addContract(head.track, c, "gs-contract gs-mini gs-" + c.kind); }
            }); });
            return;
          }
          depth++;
          renderNode(g);
          depth--;
        });
        node.scopes.forEach(renderScope);
      }

      function toggleFold(key, wasFolded) {
        if (wasFolded) collapsed.delete(key); else collapsed.add(key);
        save();
        var left = view ? view.chart.scrollLeft : 0;
        render();
        if (view) view.chart.scrollLeft = left;
      }

      var tree = core.buildTree(shown);
      shownGroups = core.groupKeys(tree);
      renderNode(tree);
      rowOf.forEach(function (row, id) {
        contractById[id].inherits.forEach(function (prevId) {
          if (rowOf.has(prevId)) addInherit(contractById[prevId], rowOf.get(prevId), contractById[id], row);
        });
      });

      view = { chart: chart, body: body, drawAxis: drawAxis, todayFraction: pos(model.today) / 100 };
      if (resizeObserver) resizeObserver.disconnect();
      if (window.ResizeObserver) { resizeObserver = new ResizeObserver(drawAxis); resizeObserver.observe(chart); }
      drawAxis();

      var legend = el(out, "div", "gs-legend");
      [["gs-contract gs-run", "Contract in force"], ["gs-contract gs-future", "Future contract"], ["gs-contract gs-done", "Finished contract"],
       ["gs-contract gs-future gs-risk", "Start at risk: the tender is estimated to end later"],
       ["gs-contract gs-run gs-gap", "Between the contractual and the real date"], ["gs-inherit-swatch", "A contract follows another"],
       ["gs-tender-bar gs-run gs-solid", "Tender in progress"], ["gs-tender-bar gs-run", "Planned"],
       ["gs-tender-bar gs-late gs-solid", "Past its planned dates"], ["gs-tender-bar gs-done gs-solid", "Tender concluded"],
       ["gs-tender-bar gs-overrun", "Forecast end passes the planned end"]].forEach(function (l) {
        var item = el(legend, "span", "gs-legend-item");
        el(item, "span", "gs-swatch " + l[0]);
        el(item, "span", "", l[1]);
      });

      if (undated.length) {
        var details = el(out, "details", "gs-undated");
        details.open = undatedOpen;
        details.addEventListener("toggle", function () { undatedOpen = details.open; });
        // the original passes the text as the class (an empty summary): a defect of the original, mended (GNT-0005)
        el(el(details, "summary"), "strong", null, "No dates (not in the chart): " + undated.length);
        var p = el(details, "p");
        undated.forEach(function (item, i) {
          if (i) p.appendChild(document.createTextNode(", "));
          link(p, item.url, item.ref || "Contract " + item.nr).title = item.title;
        });
      }
    }

    render();
    if (view && kept && kept.url === host.url) { view.chart.scrollLeft = kept.left; view.chart.scrollTop = kept.top; }

    return function unmount() {
      document.removeEventListener("detail-panel:change", onPanel);
      if (resizeObserver) resizeObserver.disconnect();
      kept = view ? { url: host.url, left: view.chart.scrollLeft, top: view.chart.scrollTop, search: state.search, index: searchIndex } : null;
    };
  }

  (window.CM = window.CM || {}).draw = Object.assign(window.CM.draw || {}, { gantt: mount, ganttSettings: settingsFrom });
})();
