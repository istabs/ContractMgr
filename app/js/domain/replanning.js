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
  var nums = function (list) { return list.map(num); };
  var FIRST = D.number('0001-01-01'), LAST = D.number('9999-12-31');
  // A day the years 1 to 9999 can't hold is Python's OverflowError (date + timedelta), not a day held to the end
  // (days.iso): `index` says which due date, `after` which end.
  function days(list) {
    return list.map(function (n, i) {
      if (n == null) return null;
      if (n < FIRST || n > LAST) {
        var e = new Error('date value out of range');
        e.name = 'OverflowError';
        e.index = i;
        e.after = n > LAST;
        throw e;
      }
      return D.iso(n);
    });
  }

  // @relation(TND-0016, scope=function)
  function editable(go, dues, reals) { return core.editable(num(go), nums(dues), nums(reals)); }
  // @relation(TND-0016, scope=function)
  function push(go, dues, reals, i, newEnd) { return days(core.push(num(go), nums(dues), nums(reals), i, num(newEnd))); }
  // @relation(TND-0017, scope=function)
  function squeeze(go, dues, reals, i, newEnd) { return days(core.squeeze(num(go), nums(dues), nums(reals), i, num(newEnd))); }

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
