// Editing a tender's plan (tenders/replanning.py), for days written YYYY-MM-DD: the arithmetic is that of
// app/js/plan-edit-core.js, copied from the original, which works in day numbers.
// @relation(TND-0016, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../plan-edit-core.js') : root.PlanEditCore, node ? require('./days.js') : root.CM.days);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).replanning = api;
})(typeof self !== 'undefined' ? self : globalThis, function (core, D) {
  'use strict';

  var num = function (d) { return d == null ? null : D.number(d); };
  var day = function (n) { return n == null ? null : D.iso(n); };
  var nums = function (list) { return list.map(num); };

  // @relation(TND-0016, scope=function)
  function editable(go, dues, reals) { return core.editable(num(go), nums(dues), nums(reals)); }
  // @relation(TND-0016, scope=function)
  function push(go, dues, reals, i, newEnd) { return core.push(num(go), nums(dues), nums(reals), i, num(newEnd)).map(day); }
  // @relation(TND-0017, scope=function)
  function squeeze(go, dues, reals, i, newEnd) { return core.squeeze(num(go), nums(dues), nums(reals), i, num(newEnd)).map(day); }

  // [[index, label, old, new, delta_days]] for every due date that differs.
  function changes(labels, dues, newDues) {
    var out = [];
    for (var i = 0; i < Math.min(dues.length, newDues.length); i++) {
      var a = dues[i], b = newDues[i];
      if (a !== b) out.push([i, labels[i], a, b, a && b ? D.between(a, b) : null]);
    }
    return out;
  }

  return { editable: editable, push: push, squeeze: squeeze, changes: changes };
});
