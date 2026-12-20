// Pure arithmetic of editing a tender's plan by dragging a bar's end (TND-0016, TND-0017). The same rules, in the
// same whole days, as tenders/replanning.py: both are tested with tenders/tests/plan_vectors.json. A date is a day
// number (days since 1970-01-01, UTC), so there are no hours, minutes or time zones to go wrong.
(function (root) {
  "use strict";

  var DAY_MS = 86400000;

  function parse(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return null;
    var p = iso.split("-").map(Number);
    var ms = Date.UTC(p[0], p[1] - 1, p[2]);
    var back = new Date(ms);
    // 2026-02-30 is not a date
    if (back.getUTCFullYear() !== p[0] || back.getUTCMonth() !== p[1] - 1 || back.getUTCDate() !== p[2]) return null;
    return ms / DAY_MS;
  }

  function format(day) {
    var d = new Date(day * DAY_MS);
    var two = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getUTCFullYear() + "-" + two(d.getUTCMonth() + 1) + "-" + two(d.getUTCDate());
  }

  function fail(message) { var e = new Error(message); e.name = "PlanError"; throw e; }

  function start(go, dues, i) { return i === 0 ? go : dues[i - 1]; }

  function editable(go, dues, reals) {
    // @relation(TND-0016, scope=function)
    return dues.map(function (due, i) {
      var s = start(go, dues, i);
      var laterDone = reals.slice(i).some(function (r) { return r !== null && r !== undefined; });
      return !!(go !== null && go !== undefined && due !== null && due !== undefined && s !== null && s !== undefined && due > s && !laterDone);
    });
  }

  function check(go, dues, reals, i) {
    if (go === null || go === undefined) fail("Set the real date of the Go phase first: the plan counts from it.");
    if (!(i >= 0 && i < dues.length)) fail("There is no such phase.");
    if (!editable(go, dues, reals)[i]) fail("That bar can't be changed: it has no dates in order, or it, or a phase after it, is already done.");
  }

  function push(go, dues, reals, i, newEnd) {
    // @relation(TND-0016, scope=function)
    check(go, dues, reals, i);
    if (newEnd <= start(go, dues, i)) fail("A bar lasts at least one day: its end must be after its start.");
    var delta = newEnd - dues[i];
    return dues.map(function (d, j) { return d !== null && d !== undefined && j >= i ? d + delta : d; });
  }

  function squeeze(go, dues, reals, i, newEnd) {
    // @relation(TND-0017, scope=function)
    check(go, dues, reals, i);
    var s = start(go, dues, i);
    var chain = [];
    for (var j = i; j < dues.length; j++) if (dues[j] !== null && dues[j] !== undefined) chain.push(j);
    var last = chain[chain.length - 1];
    var oldSpan = dues[last] - s;
    var newSpan = newEnd - s;
    var previous = s;
    chain.forEach(function (k) {
      if (dues[k] < previous) fail("The planned dates are not in order; correct them first (Edit, Workflow).");
      previous = dues[k];
    });
    if (newSpan < chain.length) fail("The plan can't end so early: " + chain.length + " bars need at least " + chain.length + " days from " + format(s) + ".");
    var result = dues.slice();
    var prev = s;
    chain.forEach(function (k, n) {
      var target;
      if (k === last) {
        target = newEnd;
      } else {
        target = s + Math.floor(((dues[k] - s) * newSpan * 2 + oldSpan) / (oldSpan * 2)); // round half up
        var room = chain.length - n - 1; // days kept for the bars after this one
        target = Math.max(prev + 1, Math.min(target, newEnd - room));
      }
      result[k] = target;
      prev = target;
    });
    return result;
  }

  var api = { parse: parse, format: format, editable: editable, push: push, squeeze: squeeze };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PlanEditCore = api;
})(typeof window !== "undefined" ? window : globalThis);
