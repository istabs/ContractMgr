// The diagram of the tender workflow (dashboard/workflow_map.py), as plain data drawn as SVG. Counts in, geometry out.
// @relation(WFL-0001, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./workflow.js') : root.CM.workflow, node ? require('./days.js') : root.CM.days);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).workflowMap = api;
})(typeof self !== 'undefined' ? self : globalThis, function (W, D) {
  'use strict';

  var WIDTH = 110, HEIGHT = 36, DX = 120, DY = 70, PAD = 40, X0 = 0.9, GROUP_GAP = 34, GROUP_PAD = 18, TITLE_H = 18;
  var BOWS = [45, 70, 95, 120, 145]; // how far an arrow that skips states bows out of the column
  // state -> [column, row]; the funnel is column 3, the states that end badly sit at its sides
  var POSITIONS = {
    lead: [3.0, 0], go: [3.0, 1], start: [3.0, 2], modelacao: [3.0, 3], ismn: [3.0, 4], preparacao: [3.0, 5], tramitacao: [3.0, 6],
    contrato: [3.0, 7], tdc: [3.0, 8], base: [3.0, 9], sucesso: [3.0, 10], perdido: [1.2, 10], cancelado: [4.8, 10]
  };
  var GROUPS = [['Backlog', ['lead']], ['Funnel', ['go', 'start', 'modelacao', 'ismn', 'preparacao', 'tramitacao', 'contrato', 'tdc', 'base']],
    ['Archive', ['sucesso', 'perdido', 'cancelado']]];
  var DASHED_TO = ['perdido', 'cancelado'];

  function node_of(code, count, group) {
    var col = POSITIONS[code][0], row = POSITIONS[code][1];
    var n = { code: code, label: W.label(code), count: count, group: group,
      cx: PAD + WIDTH / 2 + (col - X0) * DX, cy: PAD + TITLE_H + HEIGHT / 2 + row * DY + group * GROUP_GAP, row: row };
    n.x = n.cx - WIDTH / 2;
    n.y = n.cy - HEIGHT / 2;
    n.bx = n.cx + WIDTH / 2 - 2;
    n.by = n.cy - HEIGHT / 2 + 2;
    return n;
  }

  // The tip of an arrow, from the last control points of its Bézier curve (the tangent at its end).
  function arrow_head(numbers) {
    var x2 = numbers[numbers.length - 4], y2 = numbers[numbers.length - 3], x3 = numbers[numbers.length - 2], y3 = numbers[numbers.length - 1];
    var angle = Math.atan2(y3 - y2, x3 - x2), length = 10, half = 4.5;
    var bx = x3 - length * Math.cos(angle), by = y3 - length * Math.sin(angle);
    var px = -Math.sin(angle) * half, py = Math.cos(angle) * half;
    return D.g(x3) + ',' + D.g(y3) + ' ' + D.fixed(bx + px, 1) + ',' + D.fixed(by + py, 1) + ' ' + D.fixed(bx - px, 1) + ',' + D.fixed(by - py, 1);
  }

  // For arrows that skip states of the funnel column, a side (-1 left, 1 right) and a bow so that two arrows whose
  // row ranges overlap never share both (WFL-0002). `skips` is a list of [from_row, to_row, key].
  // @relation(WFL-0002, scope=function)
  function assign_bows(skips) {
    var placed = [], result = {};
    skips.slice().sort(function (p, q) { return p[0] - q[0] || (q[1] - q[0]) - (p[1] - p[0]) || D.compare(p[2], q[2]); })
      .forEach(function (skip) {
        var a = skip[0], b = skip[1], key = skip[2];
        BOWS.some(function (bow) {
          return [-1, 1].some(function (side) {
            var free = placed.every(function (p) { return !(side === p[2] && bow === p[3] && a < p[1] && p[0] < b); });
            if (free) { placed.push([a, b, side, bow]); result[key] = [side, bow]; }
            return free;
          });
        });
      });
    return result;
  }

  // The nodes, edges and size of the diagram. `counts` is {state code: number of tenders}.
  function build(counts) {
    var group_of = {};
    GROUPS.forEach(function (g, i) { g[1].forEach(function (code) { group_of[code] = i; }); });
    var codes = Object.keys(W.STATES);
    var nodes = {};
    codes.forEach(function (c) { nodes[c] = node_of(c, counts[c] || 0, group_of[c]); });
    var pairs = [];
    codes.forEach(function (a) { W.next_states(a).forEach(function (b) { pairs.push([a, b]); }); });
    var skips = pairs.filter(function (p) { return DASHED_TO.indexOf(p[1]) < 0 && nodes[p[1]].row - nodes[p[0]].row > 1; })
      .map(function (p) { return [nodes[p[0]].row, nodes[p[1]].row, p[0] + '>' + p[1]]; });
    var bows = assign_bows(skips);

    var edges = pairs.map(function (pair) {
      var a = pair[0], b = pair[1], s = nodes[a], t = nodes[b], key = a + '>' + b, d, sx, sy, tx, ty, g = D.g;
      if (b === 'cancelado') {
        sx = s.cx + WIDTH / 2; sy = s.cy; tx = t.cx; ty = t.cy - HEIGHT / 2;
        d = 'M' + g(sx) + ',' + g(sy) + ' C' + g(sx + 70) + ',' + g(sy) + ' ' + g(tx) + ',' + g(ty - 90) + ' ' + g(tx) + ',' + g(ty);
      } else if (b === 'perdido') {
        var reach = 50 + 20 * (t.row - s.row);
        sx = s.cx - WIDTH / 2; sy = s.cy; tx = t.cx; ty = t.cy - HEIGHT / 2;
        d = 'M' + g(sx) + ',' + g(sy) + ' C' + g(sx - reach) + ',' + g(sy) + ' ' + g(tx) + ',' + g(ty - 110) + ' ' + g(tx) + ',' + g(ty);
      } else if (bows[key]) {
        var side = bows[key][0], bow = bows[key][1];
        sx = s.cx + side * WIDTH / 2; sy = s.cy; tx = t.cx + side * WIDTH / 2; ty = t.cy;
        d = 'M' + g(sx) + ',' + g(sy) + ' C' + g(sx + side * bow) + ',' + g(sy) + ' ' + g(tx + side * bow) + ',' + g(ty) + ' ' + g(tx) + ',' + g(ty);
      } else {
        sx = s.cx; sy = s.cy + HEIGHT / 2; tx = t.cx; ty = t.cy - HEIGHT / 2;
        var k = Math.max(25, (ty - sy) / 2);
        d = 'M' + g(sx) + ',' + g(sy) + ' C' + g(sx) + ',' + g(sy + k) + ' ' + g(tx) + ',' + g(ty - k) + ' ' + g(tx) + ',' + g(ty);
      }
      return { from: a, to: b, d: d, dashed: DASHED_TO.indexOf(b) >= 0, head: arrow_head(d.match(/-?\d+(?:\.\d+)?/g).map(Number)) };
    });

    var all = codes.map(function (c) { return nodes[c]; });
    var cxs = all.map(function (n) { return n.cx; });
    var left = Math.min.apply(null, cxs) - WIDTH / 2 - GROUP_PAD, right = Math.max.apply(null, cxs) + WIDTH / 2 + GROUP_PAD;
    var boxes = GROUPS.map(function (g) {
      var cys = g[1].map(function (m) { return nodes[m].cy; });
      var top = Math.min.apply(null, cys) - HEIGHT / 2 - GROUP_PAD - TITLE_H, bottom = Math.max.apply(null, cys) + HEIGHT / 2 + GROUP_PAD;
      return { name: g[0], x: left, y: top, w: right - left, h: bottom - top, tx: (left + right) / 2, ty: top + 16 };
    });
    var rows = Math.max.apply(null, all.map(function (n) { return n.row; }));
    return { nodes: all, edges: edges, boxes: boxes,
      width: PAD * 2 + WIDTH + (4.8 - X0) * DX, height: PAD * 2 + TITLE_H + HEIGHT + rows * DY + (GROUPS.length - 1) * GROUP_GAP,
      node_w: WIDTH, node_h: HEIGHT };
  }

  return { assign_bows: assign_bows, build: build };
});
