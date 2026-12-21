// The data of the procurement priority map (dashboard/priority.py, PRI-0001 to PRI-0004): which tenders to deal with
// first, to lose the least of next year's execution. The charge of a contract is its value, or when it has none the
// base price of its tender, spread evenly over the days it is in force; amounts are euros in floating point, as the
// original computes them. Days of the pieces are Python's ordinals (date.toordinal()). `build(m, today, year)`.
// @relation(PRI-0001, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../days.js') : root.CM.days, node ? require('../workflow.js') : root.CM.workflow,
    node ? require('./common.js') : root.CM.reports.common, node ? require('./dashboard.js') : root.CM.reports.dashboard);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).reports = root.CM.reports || {}).priority = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, W, C, S) {
  'use strict';

  var AWARDED = ['contrato', 'tdc', 'sucesso']; // no longer need treatment: listed apart
  var FINISHED = ['cancelado', 'perdido']; // never part of the map
  var SCENARIOS = ['est', 'plan'];
  var ORDINAL_1970 = 719163; // date(1970, 1, 1).toordinal()

  function day(d) { return d ? D.number(d) + ORDINAL_1970 : null; }
  // date(y, 1, 1).toordinal(), by arithmetic: a contract may span the years 1 to 9999
  function year_start(y) { var p = y - 1; return p * 365 + Math.floor(p / 4) - Math.floor(p / 100) + Math.floor(p / 400) + 1; }

  // Each piece of the charge of a contract, given to `each(from_day, to_day, amount, year)` in order of year.
  function walk(start, end, value, each) {
    var s = day(start), e = day(end);
    if (!value || s === null || e === null || e < s) return;
    var total = e + 1 - s;
    for (var y = D.year(start); y <= D.year(end); y++) {
      var a = Math.max(s, year_start(y)), b = Math.min(e + 1, year_start(y + 1));
      if (b > a) each(a, b, value * (b - a) / total, y);
    }
  }

  // The charge of a contract as pieces [from_day, to_day, amount, year], one per year, to_day already outside: `value`
  // (euros) spread evenly over the days the contract is in force (PRI-0002). Nothing without a value, a start, or an
  // end not before the start.
  // @relation(PRI-0002, scope=function)
  function pieces(start, end, value) {
    var out = [];
    walk(start, end, value, function (a, b, amount, y) { out.push([a, b, amount, y]); });
    return out;
  }

  // sum() of Python over floats, a value at a time (D.sum): a contract of thousands of years is not held in memory
  function Sum() { this.total = 0; this.c = 0; }
  Sum.prototype.add = function (x) {
    var t = this.total + x;
    this.c += Math.abs(this.total) >= Math.abs(x) ? (this.total - t) + x : (x - t) + this.total;
    this.total = t;
  };
  Sum.prototype.value = function () { return this.c && isFinite(this.c) ? this.total + this.c : this.total; };

  // Of the charge, what falls in the delay [start, stop) (PRI-0002): what is of the year before `year` is carried over
  // into it (carry), what is of `year` itself is not executed in it (short). [carry, short].
  // @relation(PRI-0002, scope=function)
  function lost_in(parts, start, stop, year) {
    var carry = 0, short = 0, s = day(start), t = day(stop);
    if (s === null || t === null || t <= s) return [carry, short];
    parts.forEach(function (p) {
      var a = p[0], b = p[1], amount = p[2], y = p[3];
      var overlap = Math.min(b, t) - Math.max(a, s);
      if (overlap <= 0) return;
      var part = amount * overlap / (b - a);
      if (y === year - 1) carry += part;
      else if (y === year) short += part;
    });
    return [carry, short];
  }

  // For each scenario (est: the estimate of the procedure type; plan: the planned dates) the projected end, the delay in
  // days against `need` (negative is slack), what is carried over, what falls short, and the impact, their sum
  // (PRI-0003). `contracts` is a list of [start, parts].
  // @relation(PRI-0003, scope=function)
  function scenarios(contracts, need, projections, year) {
    var out = {};
    SCENARIOS.forEach(function (key) {
      var proj = projections[key] || null, carry = 0, short = 0;
      contracts.forEach(function (c) {
        var lost = lost_in(c[1], c[0], proj, year);
        carry = carry + lost[0];
        short = short + lost[1];
      });
      out[key] = { proj: proj, delay: need && proj ? D.between(need, proj) : null, carry: carry, short: short, impact: carry + short };
    });
    return out;
  }

  // The map of procedures to treat first, as of `today`, for the charge of `year` (by default the year after today's).
  // @relation(PRI-0001, scope=function)
  // @relation(PRI-0004, scope=function)
  function build(m, today, year) {
    year = year || D.year(today) + 1;
    var by_tender = new Map();
    C.contracts(m).forEach(function (c) {
      if (c.archived || !C.get(m.tender, c.tender)) return;
      if (!by_tender.has(c.tender)) by_tender.set(c.tender, []);
      by_tender.get(c.tender).push(c);
    });

    var items = [], awarded = [];
    C.tenders(m).forEach(function (t) {
      if (t.archived || FINISHED.indexOf(t.state) >= 0) return;
      var aka = t.aka || C.firstLine(t.description, 120) || C.tenderTitle(t), url = C.tenderUrl(t.id);
      if (AWARDED.indexOf(t.state) >= 0) { awarded.push({ aka: aka, url: url }); return; }
      var phases = C.phases(t);
      if (C.pair(phases, 'handover')[1]) return;

      var own = by_tender.get(t.id) || [];
      var spans = own.map(function (c) { return [c, c.real_starts_on || c.starts_on || c.contract_date || null, c.real_ends_on || c.ends_on || null]; });
      var pb = t.price_base || null;
      var bare = new Set(own.filter(function (c) { return !c.value; })); // no value: they share the base price of the tender
      // Of the pieces only those of `year` and the year before can be lost (lost_in); every piece counts in the value.
      var parts = [], from_pb = false, prorata = false, sum = new Sum();
      spans.forEach(function (s) {
        var c = s[0], used = [], n = 0;
        // Decimal(pb) / len(bare), then float(): one correctly rounded division of the cents
        var share = pb && bare.has(c) ? pb / (100 * bare.size) : null;
        walk(s[1], s[2], c.value ? c.value / 100 : share, function (a, b, amount, y) {
          n += 1;
          sum.add(amount);
          if (y === year || y === year - 1) used.push([a, b, amount, y]);
        });
        from_pb = from_pb || !!(n && !c.value);
        prorata = prorata || n > 0;
        parts.push([s[1], used]);
      });
      var starts = spans.map(function (s) { return s[1]; }).filter(Boolean).sort();
      var need = starts.length ? starts[0] : null;
      var go = C.pair(phases, 'go')[1];
      var projections = {
        est: S.estimate_end(phases, today),
        plan: C.pair(phases, 'done')[0] || C.pair(phases, 'contr')[0] || null
      };
      var scn = scenarios(parts, need, projections, year);
      var value = sum.value() || (pb ? pb / 100 : 0);
      var type = C.typeOf(m, t), total = type ? type.days_total : null;
      var scenario = {};
      SCENARIOS.forEach(function (k) {
        var v = scn[k];
        scenario[k] = { proj: v.proj, delay: v.delay, carry: D.round(v.carry, 2), short: D.round(v.short, 2), impact: D.round(v.impact, 2) };
      });
      items.push({
        id: t.id, name: t.reference || t.internal_id || '#' + t.id, aka: aka, state: W.label(t.state), url: url,
        ccp: type ? type.code : '', owner: C.personRef(m, t.focal_np) || '',
        need: need, value: value, prorata: prorata, from_pb: from_pb,
        contracts: own.map(function (c) { return { name: C.contractNumber(c), url: C.contractUrl(c.id) }; }),
        go_by: need && total && !go ? D.iso(D.number(need) - total) : null,
        scenario: scenario
      });
    });
    items.sort(C.byId);
    return { today: today, year: year, items: items, awarded: awarded };
  }

  return { AWARDED: AWARDED, FINISHED: FINISHED, SCENARIOS: SCENARIOS, day: day, pieces: pieces, lost_in: lost_in, scenarios: scenarios, build: build };
});
