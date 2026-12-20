// The price of the contracts over time (contracts/price_chart.py, CTR-0030). Every contract is a step from the start
// to the end of its term at the height of its average monthly price; with a plan of execution the step changes height
// with the periods (execution.js). Where two or more contracts are in force a line adds their prices. Amounts are
// euros in floating point, as the original computes them; days are YYYY-MM-DD.
// A contract is {number, value (cents), contract_date, starts_on, ends_on, real_starts_on, real_ends_on, charges:
// [{key, forecast, plan, real}] (cents)}; build is given a function that names the supplier of a contract.
// @relation(CTR-0030, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./days.js') : root.CM.days, node ? require('./execution.js') : root.CM.execution,
    node ? require('./money.js') : root.CM.money);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).priceChart = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, X, M) {
  'use strict';

  var AVG_MONTH_DAYS = 365.2425 / 12;
  var WIDTH = 900, HEIGHT = 260;
  var MARGIN = { top: 22, right: 16, bottom: 26, left: 68 };
  var STEP_GAP = 2;
  var LABEL_CHAR_W = 6.4, LABEL_H = 13;
  var TICK_STEPS = [1, 3, 6, 12, 24, 60];
  var MIN_TICK_PX = 56;
  var Y_TICKS = 4;
  var LAST_DAY = '9999-12-31'; // date.max

  // ---- dates ----

  // d moved by n calendar months, the day cut to the length of the month.
  // add_months can reach the year 10000, written with five digits: such a day is compared as a number, not as text.
  var before = function (a, b) { return D.number(a) < D.number(b); };
  function add_months(d, n) {
    var index = D.year(d) * 12 + D.month(d) - 1 + n;
    var year = Math.floor(index / 12), month = index - year * 12 + 1;
    var last = +D.add(D.make(year + Math.floor(month / 12), month % 12 + 1, 1), -1).slice(8, 10);
    return D.make(year, month, Math.min(+d.slice(8, 10), last));
  }

  // The calendar months from a to b (b not included), the part of a month as a fraction of that month.
  // @relation(CTR-0030, scope=function)
  function months_between(a, b) {
    var whole = (D.year(b) - D.year(a)) * 12 + D.month(b) - D.month(a);
    if (before(b, add_months(a, whole))) whole -= 1;
    var anchor = add_months(a, whole), following = add_months(a, whole + 1);
    return whole + D.between(anchor, b) / D.between(anchor, following);
  }

  // The calendar months in which something is in force from start to stop (not included): a month begun counts.
  function months_touched(start, stop) {
    var last = D.add(stop, -1);
    return (D.year(last) - D.year(start)) * 12 + D.month(last) - D.month(start) + 1;
  }

  var sorted_days = function (days) { return Array.from(new Set(days)).sort(); };
  var round2 = function (x) { return Math.round(D.round(x, 2) * 100); }; // round(x, 2) of Python, in cents
  var euro2 = function (x) { return M.format_euro(round2(x)); };
  var euro0 = function (v) { return M.format_euro(D.round(v, 0) * 100 + 0).split(',00').join(''); };
  var month_text = function (n) { return D.fixed(n, 1).replace('.', ','); };
  var f1 = function (v) { return D.fixed(v, 1); };

  // ---- the price of a contract ----

  // Stretches of constant price from start to stop: the price at each moment is the sum of the pieces [from, to, price]
  // that cover it; two stretches in a row with the same price join.
  function merge_pieces(pieces, start, stop) {
    var all = [start, stop];
    pieces.forEach(function (p) { all.push(p[0], p[1]); });
    var cuts = sorted_days(all.filter(function (d) { return start <= d && d <= stop; }));
    var out = [];
    for (var i = 0; i + 1 < cuts.length; i++) {
      var a = cuts[i], b = cuts[i + 1];
      var price = D.sum(pieces.filter(function (p) { return p[0] <= a && a < p[1]; }).map(function (p) { return p[2]; }));
      if (out.length && Math.abs(out[out.length - 1][2] - price) < 0.005) out[out.length - 1] = [out[out.length - 1][0], b, out[out.length - 1][2]];
      else out.push([a, b, price]);
    }
    return out;
  }

  // The price pieces of a period of the plan inside the term: a piece per month (a month begun counts whole) or, with
  // effort, one piece of the charge over the months in force.
  function pieces_of(item, start, stop) {
    if (item.outside || !item.amount || !item.months.length) return [];
    var spans = [];
    item.months.forEach(function (m) {
      var first = D.make(m[0], m[1], 1);
      var a = before(start, first) ? first : start, next = add_months(first, 1), b = before(next, stop) ? next : stop;
      if (before(a, b)) spans.push([a, b, m[2]]);
    });
    if (!spans.length) return [];
    if (!item.effort) return spans;
    var a = spans[0][0], b = spans[spans.length - 1][1];
    return [[a, b, item.amount / (D.between(a, b) / AVG_MONTH_DAYS)]];
  }

  function period_line(e) {
    var what;
    if (e.outside && e.amount) what = 'outside the term';
    else if (!e.amount) what = 'no charge';
    else if (e.effort) what = 'effort';
    else what = euro2(e.amount / e.months.length) + '/month';
    return e.key + ': ' + euro2(e.amount || 0) + (e.real !== null ? ' (real)' : '') + ' · ' + what;
  }

  // What the chart needs of a contract: its term (real dates before the contractual ones), value (the charges of the
  // plan, the real before the plan, else the value of the contract), the steps of constant price and the average
  // monthly price; price is null when there is no value or no full term.
  // @relation(CTR-0030, scope=function)
  function contract_info(contract) {
    var start = contract.real_starts_on || contract.starts_on || contract.contract_date || null;
    var end = contract.real_ends_on || contract.ends_on || null;
    var charges = (contract.charges || []).map(function (c) { return [c.key, c.forecast, c.plan, c.real]; });
    var spread = X.spread(charges, start, end, 'tracking'), items = spread[0], invalid = spread[1];
    var charged = items.filter(function (e) { return e.amount !== null; });
    var value = charged.length ? D.sum(charged.map(function (e) { return e.amount; }))
      : (contract.value !== null && contract.value !== undefined ? contract.value / 100 : null);
    var stop = end ? D.add(end, 1) : null;
    var span = start && stop && stop > start ? months_between(start, stop) : null;
    var priced = value !== null && span !== null && span > 0;
    var segments = [];
    if (priced) {
      if (charged.length) {
        segments = merge_pieces([].concat.apply([], charged.map(function (e) { return pieces_of(e, start, stop); })), start, stop);
      } else {
        segments = [[start, stop, value / months_touched(start, stop)]];
      }
    }
    var outside = items.filter(function (e) { return e.outside && e.amount; }).map(function (e) { return e.key; });
    var warnings = [];
    if (outside.length) warnings.push('Charges outside the term: ' + outside.join(', '));
    if (invalid.length) warnings.push('Keys that are not periods: ' + invalid.join(', '));
    return { contract: contract, start: start, end: end, stop: stop, value: value, segments: segments, warnings: warnings,
      months: span && span > 0 ? span : null, price: priced ? value / span : null, lines: charged.map(period_line) };
  }

  // ---- the contracts together ----

  // Stretches in which the same contracts are in force at the same prices, with the sum of the prices; stretches with
  // no contract are left out. Each is [from, to, infos, sum].
  function spans_of(priced) {
    var all = [];
    priced.forEach(function (i) { all.push(i.start, i.stop); i.segments.forEach(function (s) { all.push(s[0]); }); });
    var cuts = sorted_days(all), out = [];
    for (var k = 0; k + 1 < cuts.length; k++) {
      var a = cuts[k], b = cuts[k + 1];
      var active = priced.filter(function (i) { return i.start <= a && a < i.stop; });
      if (active.length) {
        out.push([a, b, active, D.sum(active.map(function (i) {
          var s = i.segments.find(function (x) { return x[0] <= a && a < x[1]; });
          return s ? s[2] : 0;
        }))]);
      }
    }
    return out;
  }

  // The months in which at least one contract is in force: the time of contracts at once counts once.
  function covered_months(priced) {
    var total = 0, begin = null, last = null;
    spans_of(priced).forEach(function (s) {
      if (last !== null && s[0] === last) { last = s[1]; return; }
      if (last !== null) total += months_between(begin, last);
      begin = s[0]; last = s[1];
    });
    return total + (last !== null ? months_between(begin, last) : 0);
  }

  // 1, 2, 2.5, 5 or 10 times a power of ten, for about count lines up to top.
  function nice_step(top, count) {
    var raw = top / count;
    var power = raw >= 1 ? Math.pow(10, String(Math.trunc(raw)).length - 1) : Math.pow(10, -String(Math.trunc(1 / raw)).length);
    var factors = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < factors.length; i++) if (factors[i] * power >= raw) return factors[i] * power;
    return 10 * power;
  }

  // What the page draws for a list of contracts: {width, height, grid, ticks, steps, sums, summary ...}, or null when
  // no contract has a price, or when the highest price is 0 (where the original divides by zero). today and
  // scope_end are drawn as vertical lines when inside the chart. supplier_of(contract) names its supplier, or ''.
  // @relation(CTR-0030, scope=function)
  function build(contracts, today, scope_end, supplier_of) {
    today = today || null; scope_end = scope_end || null;
    supplier_of = supplier_of || function () { return ''; };
    var infos = Array.from(contracts).map(contract_info);
    infos.sort(function (a, b) { return D.compare(a.start || LAST_DAY, b.start || LAST_DAY) || D.compare(a.contract.number || '', b.contract.number || ''); });
    var priced = infos.filter(function (i) { return i.price !== null; });
    if (!priced.length) return null;
    var t0 = priced.map(function (i) { return i.start; }).sort()[0];
    var t1 = priced.map(function (i) { return i.stop; }).sort().pop();
    var spans = spans_of(priced);
    var overlaps = spans.filter(function (s) { return s[2].length > 1; });
    var heights = [];
    priced.forEach(function (i) { i.segments.forEach(function (s) { heights.push(s[2]); }); });
    overlaps.forEach(function (s) { heights.push(s[3]); });
    var ymax_raw = Math.max.apply(null, heights);
    if (ymax_raw === 0) return null; // the original: ZeroDivisionError (every priced contract is worth 0)
    var step = nice_step(ymax_raw, Y_TICKS);
    var ymax = step * -D.floordiv(-ymax_raw, step);

    var left = MARGIN.left, top = MARGIN.top;
    var plot_w = WIDTH - left - MARGIN.right, plot_h = HEIGHT - top - MARGIN.bottom;
    var base = top + plot_h;
    var span_days = D.between(t0, t1) || 1;
    var x = function (d) { return left + D.between(t0, d) / span_days * plot_w; };
    var y = function (v) { return top + plot_h - v / ymax * plot_h; };

    var grid = [];
    for (var k = 0; k * step <= ymax + step / 2; k++) grid.push({ y: y(k * step), label: euro0(k * step), base: k === 0 });

    var total_months = months_between(t0, t1);
    var tick_step = 12;
    if (total_months) {
      tick_step = TICK_STEPS[TICK_STEPS.length - 1];
      for (var t = 0; t < TICK_STEPS.length; t++) if (plot_w / total_months * TICK_STEPS[t] >= MIN_TICK_PX) { tick_step = TICK_STEPS[t]; break; }
    }
    var ticks = [];
    var tick = D.make(D.year(t0), 1, 1);
    while (before(tick, t0)) tick = add_months(tick, tick_step);
    while (!before(t1, tick)) {
      var label = null;
      if (x(tick) <= WIDTH - MARGIN.right - 14) {
        label = tick_step >= 12 || D.month(tick) === 1 ? String(D.year(tick))
          : String(D.month(tick)).padStart(2, '0') + '/' + String(D.year(tick) % 100).padStart(2, '0');
      }
      ticks.push({ x: x(tick), label: label });
      tick = add_months(tick, tick_step);
    }

    var vertical = function (when, word_in, word_out) {
      if (when === null || !(t0 <= when && when <= t1)) return null;
      var right = x(when) > WIDTH - MARGIN.right - 60;
      return { x: x(when), anchor: right ? 'end' : 'start', dx: right ? -4 : 4,
        label: word_out === undefined || today === null || today < when ? word_in : word_out };
    };

    var steps = priced.map(function (info) {
      var x0 = x(info.start), x1 = Math.max(x(info.stop) - STEP_GAP, x0 + 2);
      var n = info.segments.length;
      var parts = info.segments.map(function (s, i) {
        var p0 = i === 0 ? x0 : Math.min(x(s[0]), x1), p1 = i === n - 1 ? x1 : Math.min(x(s[1]), x1);
        return { x: p0, w: Math.max(p1 - p0, 0), y: y(s[2]), h: base - y(s[2]), x1: p1 };
      });
      var c = info.contract;
      return { info: info, contract: c, x0: x0, x1: x1, y: parts[0].y, parts: parts,
        top: parts.map(function (p, j) { return (j ? 'V' : 'M' + f1(p.x) + ' ') + f1(p.y) + ' H' + f1(p.x1); }).join(' '),
        title: ['Contract ' + (c.number || '—'), supplier_of(c) || '',
          info.start + ' → ' + info.end + ' · ' + month_text(info.months) + ' months',
          euro2(info.value) + ' · ' + euro2(info.price) + '/month']
          .concat(info.lines, info.warnings.map(function (w) { return '⚠ ' + w; })).filter(Boolean).join('\n'),
        label: null };
    });
    var sums = overlaps.map(function (s) {
      return { x0: x(s[0]), x1: x(s[1]), w: x(s[1]) - x(s[0]), y: y(s[3]), from: s[0], to: s[1], infos: s[2], sum: s[3] };
    });

    var placed = []; // labels already placed, as boxes
    var others = [].concat.apply([], steps.map(function (s) { return s.parts; })).concat(sums);
    var ox0 = function (o) { return 'x' in o ? o.x : o.x0; };
    steps.forEach(function (s) {
      var text = s.contract.number || '—';
      var w = Array.from(text).length * LABEL_CHAR_W;
      if (w > s.x1 - s.x0 || s.x0 + w > WIDTH - MARGIN.right) return;
      [s.y - 5 - LABEL_H, s.y + 4].some(function (y0) {
        var box = [s.x0, s.x0 + w, y0, y0 + LABEL_H];
        var free = box[3] < base && placed.every(function (p) { return box[1] < p[0] || box[0] > p[1] || box[3] < p[2] || box[2] > p[3]; });
        var clear = others.every(function (o) {
          return o === s.parts[0] || box[1] < ox0(o) || box[0] > o.x1 || o.y < box[2] - 2 || o.y > box[3] + 2;
        });
        if (free && clear) {
          placed.push(box);
          s.label = { x: s.x0 + 1, y: box[3] - 2, text: text };
          return true;
        }
        return false;
      });
    });
    var sum_path = '';
    sums.forEach(function (s, i) {
      var joined = i > 0 && sums[i - 1].to === s.from;
      sum_path += joined ? ' V' + f1(s.y) + ' H' + f1(s.x1) : ' M' + f1(s.x0) + ' ' + f1(s.y) + ' H' + f1(s.x1);
      s.title = ['Sum of ' + s.infos.length + ' contracts', s.infos.map(function (i) { return i.contract.number || '—'; }).join(' + '),
        s.from + ' → ' + D.add(s.to, -1), euro2(s.sum) + '/month'].join('\n');
    });

    var value = D.sum(infos.filter(function (i) { return i.value !== null; }).map(function (i) { return i.value; }));
    var priced_value = D.sum(priced.map(function (i) { return i.value; }));
    var months_covered = covered_months(priced);
    var summary = { years: month_text(covered_months(infos.filter(function (i) { return i.months !== null; })) / 12),
      value: euro2(value), mean: months_covered > 0 ? euro2(priced_value / months_covered) : '' };
    return { width: WIDTH, height: HEIGHT, left: left, right: WIDTH - MARGIN.right, base: base, top: top, grid: grid, ticks: ticks,
      tick_y: base + 4, tick_label_y: HEIGHT - 6, today: vertical(today, 'today'), ended: vertical(scope_end, 'ends', 'ended'),
      steps: steps, sums: sums, sum_path: sum_path.trim(), summary: summary, plot_h: plot_h };
  }

  return { add_months: add_months, months_between: months_between, months_touched: months_touched, merge_pieces: merge_pieces,
    contract_info: contract_info, spans_of: spans_of, covered_months: covered_months, build: build };
});
