// Shared by the domain modules: days written YYYY-MM-DD and counted as whole numbers (never local time), the wall
// clock of a moment in a time zone, and Python's way of rounding and writing numbers, so that the ports give the
// same text and the same numbers as the original.
// @relation(STO-0017, scope=file)
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.CM = root.CM || {}).days = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var DAY_MS = 86400000;

  // Date.UTC would read the years 0 to 99 as 1900 to 1999.
  function number(iso) { return new Date(0).setUTCFullYear(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY_MS; }
  // Held to the years the files can write, 0001 to 9999: a result past them would not read back as a day.
  function iso(n) {
    var first = number('0001-01-01'), last = number('9999-12-31');
    return new Date(Math.min(last, Math.max(first, n)) * DAY_MS).toISOString().slice(0, 10);
  }
  function add(day, n) { return iso(number(day) + n); }
  function between(a, b) { return number(b) - number(a); }
  function make(y, m, d) { return String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
  function year(day) { return +day.slice(0, 4); }
  function month(day) { return +day.slice(5, 7); }
  function weekday(day) { return ((number(day) + 3) % 7 + 7) % 7; } // 0 is Monday, as Python's date.weekday()

  // Python compares strings by code point, JavaScript by UTF-16 unit; they differ only past U+FFFF.
  function compare(a, b) {
    if (a === b) return 0;
    var x = Array.from(a), y = Array.from(b), n = Math.min(x.length, y.length);
    for (var i = 0; i < n; i++) if (x[i] !== y[i]) return x[i].codePointAt(0) - y[i].codePointAt(0);
    return x.length - y.length;
  }

  // round(x, n) and f"{x:.nf}" of Python: an exact tie goes to the even digit, toFixed sends it away from zero.
  // A tie is exact only when the binary value has no digit past the first one dropped.
  function fixed(x, n) {
    var text = x.toFixed(n);
    var long = x.toFixed(n + 30);
    var dot = long.indexOf('.');
    if (/^50*$/.test(long.slice(dot + n + 1))) {
      var down = long.slice(0, n ? dot + n + 1 : dot); // toFixed went up: keep the lower one when its last digit is even
      if (+down.charAt(down.length - 1) % 2 === 0) return down;
    }
    return text;
  }
  function round(x, n) { return +fixed(x, n); }

  // f"{x:g}": six significant digits, without trailing zeros.
  function g(x) { return String(+x.toPrecision(6)); }

  // The wall clock of an instant (a Date or "…Z" text) in a time zone.
  function parts(instant, timeZone) {
    var out = {};
    new Intl.DateTimeFormat('en-US', { timeZone: timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(instant)).forEach(function (p) { out[p.type] = p.value; });
    return { date: String(out.year).padStart(4, '0') + '-' + out.month + '-' + out.day, time: out.hour + ':' + out.minute + ':' + out.second };
  }

  // The instant of a wall clock in a time zone, as Django's make_aware (fold=0): a repeated hour is its first
  // occurrence, a skipped hour is read with the offset before the change.
  function instant(date, time, timeZone) {
    var local = Date.parse(date + 'T' + time + 'Z');
    var offset = function (ms) {
      var p = parts(new Date(ms), timeZone);
      return Date.parse(p.date + 'T' + p.time + 'Z') - Math.floor(ms / 1000) * 1000;
    };
    var before = offset(local - DAY_MS), after = offset(local + DAY_MS);
    var ms = local - before;
    if (offset(ms) !== before && offset(local - after) === after) ms = local - after;
    return new Date(ms).toISOString().replace('.000Z', 'Z');
  }

  return { number: number, iso: iso, add: add, between: between, make: make, year: year, month: month, weekday: weekday,
    compare: compare, fixed: fixed, round: round, g: g, parts: parts, instant: instant };
});
