// @relation(GNT-0001, scope=file)
// @relation(GNT-0002, scope=file)
// @relation(GNT-0005, scope=file)
// @relation(GNT-0006, scope=file)
// @relation(GNT-0007, scope=file)
// The Gantt by scope: the decisions that do not touch the page (dates as day numbers, the window, the axis, the
// lanes of contracts, the tree of groups, the shape of the succession arrows). Pure functions, tested under Node;
// gantt-scopes.js draws what they return.
(function (root) {
  "use strict";

  var DAY = 86400000;
  var TICK_STEPS = [1, 2, 3, 6, 12, 24, 60]; // months; the smallest that leaves MIN_TICK_PX between labels is used
  var MIN_TICK_PX = 48;
  var MIN_MONTH_LINE_PX = 14;
  var NO_SCOPE = "No scope";

  function toDay(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY) : null;
  }

  function parts(day) {
    var d = new Date(day * DAY);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
  }

  function dayOf(y, m, d) {
    return Math.round(Date.UTC(y, m - 1, d) / DAY);
  }

  function pad(n) {
    return (n < 10 ? "0" : "") + n;
  }

  function iso(day) {
    var p = parts(day);
    return p.y + "-" + pad(p.m) + "-" + pad(p.d);
  }

  function monthStart(day) {
    var p = parts(day);
    return dayOf(p.y, p.m, 1);
  }

  function addMonths(day, n) {
    var p = parts(day);
    var index = p.y * 12 + p.m - 1 + n;
    return dayOf(Math.floor(index / 12), (index % 12) + 1, 1) + (Math.min(p.d, 28) - 1);
  }

  // The records of the server with their dates as day numbers (null when absent).
  function prepare(data) {
    var contracts = data.contracts.map(function (c) {
      return Object.assign({}, c, {
        start: toDay(c.start), last: toDay(c.last), solidStart: toDay(c.solid_start), solidEnd: toDay(c.solid_end),
        lead: c.lead && { start: toDay(c.lead[0]), end: toDay(c.lead[1]) },
        gap: c.gap && { start: toDay(c.gap[0]), end: toDay(c.gap[1]) },
      });
    });
    var tenders = data.tenders.map(function (t) {
      return Object.assign({}, t, { start: toDay(t.start), end: toDay(t.end) });
    });
    return { today: toDay(data.today), scopes: data.scopes, contracts: contracts, tenders: tenders };
  }

  var byText = function (a, b) { return String(a || "").localeCompare(String(b || ""), "pt"); };

  // Contracts: by start (none last), then short name, description and number (as the execution plan does).
  function byContract(a, b) {
    var sa = a.start === null ? Infinity : a.start, sb = b.start === null ? Infinity : b.start;
    if (sa !== sb) return sa < sb ? -1 : 1;
    return byText(a.aka, b.aka) || byText(a.description, b.description) || byText(a.nr, b.nr);
  }

  // Lanes of a scope (GNT-0002): a contract goes in the first lane whose last contract has ended when it starts,
  // so contracts that follow each other share a lane and only overlapping ones open a new one.
  function packLanes(contracts) {
    var lanes = [];
    contracts.filter(function (c) { return c.start !== null; }).sort(byContract).forEach(function (c) {
      var end = c.last !== null ? c.last : c.start;
      var lane = lanes.filter(function (l) { return l.end <= c.start; })[0];
      if (!lane) { lane = { items: [], end: null }; lanes.push(lane); }
      lane.items.push(c);
      lane.end = end;
    });
    return lanes.map(function (l) { return l.items; });
  }

  // The scopes the chart shows (GNT-0006): those with something to draw once the buttons are applied, by name
  // with "No scope" last, each with its contracts, tenders and lanes.
  function shownScopes(model, options) {
    var showAttic = !!options.showAttic, scopedOnly = !!options.scopedOnly;
    var table = {};
    function entry(id) {
      var key = id === null || id === undefined ? "none" : String(id);
      if (!table[key]) {
        var found = model.scopes.filter(function (s) { return s.id === id; })[0];
        table[key] = {
          key: "scope:" + key, id: key === "none" ? null : id, label: found ? found.name : NO_SCOPE,
          trail: found ? found.trail : [], tenders: [], contracts: [],
        };
      }
      return table[key];
    }
    model.tenders.filter(function (t) { return showAttic || !t.archived; }).forEach(function (t) { entry(t.scope).tenders.push(t); });
    model.contracts.filter(function (c) { return showAttic || !c.archived; }).forEach(function (c) { entry(c.scope).contracts.push(c); });
    return Object.keys(table).map(function (k) { return table[k]; })
      .filter(function (s) { return !scopedOnly || s.id !== null; })
      .sort(function (a, b) { return (a.id === null) - (b.id === null) || byText(a.label, b.label); })
      .map(function (s) {
        s.tenders.sort(function (a, b) { return ((a.start === null ? 0 : a.start) - (b.start === null ? 0 : b.start)) || byText(a.ref, b.ref); });
        s.lanes = packLanes(s.contracts);
        return s;
      });
  }

  // The tree of groups (the ancestors of the scopes) over the scopes shown.
  function buildTree(scopes) {
    var tree = { groups: new Map(), scopes: [] };
    scopes.forEach(function (s) {
      var node = tree, path = "";
      s.trail.forEach(function (step) {
        path += "/" + step[0];
        if (!node.groups.has(path)) node.groups.set(path, { key: "group:" + path, label: step[1], groups: new Map(), scopes: [] });
        node = node.groups.get(path);
      });
      node.scopes.push(s);
    });
    return tree;
  }

  function sortedGroups(node) {
    return Array.from(node.groups.values()).sort(function (a, b) { return byText(a.label, b.label); });
  }

  function groupScopes(node) {
    return sortedGroups(node).reduce(function (all, g) { return all.concat(groupScopes(g)); }, []).concat(node.scopes);
  }

  function groupKeys(node) {
    return sortedGroups(node).reduce(function (all, g) { return all.concat([g.key], groupKeys(g)); }, []);
  }

  // The keys of the groups and of the scope, outermost first, that hold the contract or tender with this address,
  // or null when there is none: what must be unfolded to see it (GNT-0008).
  function keysHolding(node, url) {
    // @relation(GNT-0008, scope=function)
    if (!url) return null;
    var groups = sortedGroups(node);
    for (var i = 0; i < groups.length; i++) {
      var inner = keysHolding(groups[i], url);
      if (inner) return [groups[i].key].concat(inner);
    }
    for (var j = 0; j < node.scopes.length; j++) {
      var s = node.scopes[j];
      var has = function (x) { return x.url === url; };
      if (s.contracts.some(has) || s.tenders.some(has)) return [s.key];
    }
    return null;
  }

  // The window (GNT-0005): the dates chosen, else the whole period with something, padded to whole months.
  function chartWindow(model, shown, from, to) {
    var days = [model.today];
    shown.forEach(function (s) {
      s.tenders.concat(s.contracts).forEach(function (item) {
        if (item.start !== null) days.push(item.start, item.last !== undefined && item.last !== null ? item.last : item.end !== null && item.end !== undefined ? item.end : item.start);
      });
    });
    var f = toDay(from), t = toDay(to);
    var t0 = f !== null ? f : monthStart(Math.min.apply(null, days));
    var t1 = t !== null ? t + 1 : monthStart(addMonths(Math.max.apply(null, days), 1));
    if (t1 <= t0) t1 = addMonths(t0, 1);
    return { t0: t0, t1: t1, months: Math.max(1, (t1 - t0) / 30.4375) };
  }

  // Position on the axis in percent, clipped to the window.
  function position(win, day) {
    return Math.min(100, Math.max(0, ((day - win.t0) / (win.t1 - win.t0)) * 100));
  }

  // The ticks of the axis for the width available (GNT-0005): the smallest step that leaves room for its labels.
  function axisLayout(win, width, zoom, labelWidth) {
    var pxPerMonth = (width * zoom - labelWidth) / win.months;
    var step = TICK_STEPS.filter(function (n) { return n * pxPerMonth >= MIN_TICK_PX; })[0] || TICK_STEPS[TICK_STEPS.length - 1];
    var monthLines = pxPerMonth >= MIN_MONTH_LINE_PX, yearLines = 12 * pxPerMonth >= MIN_MONTH_LINE_PX;
    var ticks = [], first = true;
    for (var m = monthStart(win.t0); m < win.t1; m = addMonths(m, 1)) {
      if (m < win.t0) continue;
      var p = parts(m), year = p.m === 1;
      var labelled = step <= 12 ? (p.m - 1) % step === 0 : year && p.y % (step / 12) === 0;
      if (!labelled && !monthLines && !(year && yearLines)) continue;
      var label = null;
      if (labelled) { label = year ? String(p.y) : first ? pad(p.m) + "/" + pad(p.y % 100) : pad(p.m); first = false; }
      ticks.push({ day: m, year: year, label: label });
    }
    return { step: step, ticks: ticks };
  }

  // Width of the column of names: the chosen one (kept inside the chart) or a fraction of the width.
  function labelWidthFor(width, custom) {
    if (custom) return Math.max(80, Math.min(custom, width - 120));
    return Math.round(Math.min(440, Math.max(180, width * 0.36)));
  }

  // Where a succession arrow (a contract that follows another, `inherits`) is drawn, from the top of the rows of
  // the earlier and of the later contract: an arc under both bars on the same row, else an S curve.
  function inheritGeometry(topP, topN, sameRow, rowHeight, barHeight) {
    var TIP = 5, SLOPE = 2, MIN_R = 10;
    var pad2 = (rowHeight - barHeight) / 2;
    if (sameRow) {
      var y = topP + rowHeight - pad2;
      return { kind: "arc", top: y, tipTop: y, tipDown: false };
    }
    var down = topN > topP;
    var from = down ? topP + rowHeight - pad2 : topP + pad2;
    var to = down ? topN + pad2 : topN + rowHeight - pad2;
    var steps = Math.max(1, Math.round(Math.abs(topN - topP) / rowHeight / 2));
    var turn = down ? topP + rowHeight * steps : topP - rowHeight * (steps - 1);
    var first = Math.abs(turn - from), height = Math.abs(to - from);
    return {
      kind: "curve", top: Math.min(from, to), height: height, first: first, flip: !down,
      radiusFirst: Math.max(MIN_R, SLOPE * first), radiusSecond: Math.max(MIN_R, SLOPE * (height - first)),
      tipDown: down, tipTop: down ? to - TIP : to,
    };
  }

  // Does the text of an element match the search (case and accents as the browser's collation sees them)?
  function matches(haystack, query) {
    var q = String(query || "").trim().toLocaleLowerCase("pt-PT");
    return !!q && String(haystack || "").toLocaleLowerCase("pt-PT").indexOf(q) >= 0;
  }

  var api = {
    toDay: toDay, iso: iso, monthStart: monthStart, addMonths: addMonths, prepare: prepare, byContract: byContract,
    packLanes: packLanes, shownScopes: shownScopes, buildTree: buildTree, sortedGroups: sortedGroups,
    groupScopes: groupScopes, groupKeys: groupKeys, keysHolding: keysHolding, chartWindow: chartWindow, position: position,
    axisLayout: axisLayout, labelWidthFor: labelWidthFor, inheritGeometry: inheritGeometry, matches: matches,
    NO_SCOPE: NO_SCOPE,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GanttCore = api;
})(this);
