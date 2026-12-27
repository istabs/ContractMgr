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

  // Date.UTC would read the years 0 to 99 as 1900 to 1999. The year 10000 (the day after the last a file can hold,
  // which make() writes with five digits) is read too.
  function number(iso) {
    var p = iso.split('-');
    return new Date(0).setUTCFullYear(+p[0], +p[1] - 1, +p[2]) / DAY_MS;
  }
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

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  function weekday(day) { return ((number(day) + 3) % 7 + 7) % 7; } // 0 is Monday, as Python's date.weekday()
  // "Fri 8 Jan 2027": as the pages and the notifications write a day.
  function plain(day) { return DAYS[weekday(day)] + ' ' + Number(day.slice(8)) + ' ' + MONTHS[month(day) - 1] + ' ' + year(day); }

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

  // int() of Python over decimal digits of any script (\p{Nd}): each script has its digits as runs of ten code points
  // from zero, so a digit is worth its distance from the start of its run, modulo 10. A text that is not all decimal
  // digits (the empty one included) is NaN, where int() raises.
  var DECIMAL = /^\p{Nd}$/u;
  function digits(text) {
    var chars = Array.from(String(text));
    if (!chars.length) return NaN;
    return chars.reduce(function (n, c) {
      if (!DECIMAL.test(c)) return NaN;
      var cp = c.codePointAt(0), start = cp;
      while (start > 0 && DECIMAL.test(String.fromCodePoint(start - 1))) start--;
      return n * 10 + (cp - start) % 10;
    }, 0);
  }

  // Python's white space (str.isspace, \s of its regular expressions), not JavaScript's: \x1c to \x1f and \x85 are,
  // U+FEFF is not. All of it is in the BMP.
  var SPACE = '\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
  var IS_SPACE = new RegExp('^[' + SPACE + ']$');
  // str.strip() of Python, in linear time (a regular expression for the end of the text retries every position of a
  // run of white space inside it).
  function strip(text) {
    var a = 0, b = text.length;
    while (a < b && IS_SPACE.test(text[a])) a++;
    while (b > a && IS_SPACE.test(text[b - 1])) b--;
    return text.slice(a, b);
  }

  // sum() of Python 3.12 and later over numbers: floats are added with Neumaier's compensation, which can change the
  // last digit of the plain running total. Whole numbers below 2^53 add exactly either way.
  function sum(values) {
    var total = 0, c = 0;
    for (var i = 0; i < values.length; i++) {
      var x = values[i], t = total + x;
      c += Math.abs(total) >= Math.abs(x) ? (total - t) + x : (x - t) + total;
      total = t;
    }
    return c && isFinite(c) ? total + c : total;
  }

  // a // b of Python over floats (float_floor_div): from fmod, the remainder taking the sign of b, then snapped to the
  // nearest whole number. Not always Math.floor(a / b).
  function floordiv(a, b) {
    if (b === 0) throw new RangeError('float floor division by zero');
    var mod = a % b, div = (a - mod) / b;
    if (mod && (b < 0) !== (mod < 0)) div -= 1;
    if (!div) return (a / b < 0 || Object.is(a / b, -0)) ? -0 : 0;
    var floor = Math.floor(div);
    return div - floor > 0.5 ? floor + 1 : floor;
  }

  // f"{x:g}": six significant digits, without trailing zeros; an exponent (e+06, e-05) from a million and below
  // 0.0001; an exact tie to the even digit, as fixed().
  function g(x) {
    x = Number(x);
    if (x !== x) return 'nan';
    if (!isFinite(x)) return x > 0 ? 'inf' : '-inf';
    if (x === 0) return Object.is(x, -0) ? '-0' : '0';
    var p = Math.abs(x).toExponential(99).split('e'), all = p[0].replace('.', ''), exp = +p[1];
    var digits = all.slice(0, 6), rest = all.slice(6);
    var up = rest[0] > '5' || (rest[0] === '5' && (/[1-9]/.test(rest.slice(1)) || +digits[5] % 2 === 1));
    if (up) {
      var n = String(+digits + 1);
      if (n.length > 6) { n = n.slice(0, 6); exp += 1; }
      digits = n;
    }
    var trim = function (s) { return s.replace(/0+$/, '').replace(/\.$/, ''); }; // s always has a point
    var out;
    if (exp < -4 || exp >= 6) out = trim(digits[0] + '.' + digits.slice(1)) + 'e' + (exp < 0 ? '-' : '+') + String(Math.abs(exp)).padStart(2, '0');
    else if (exp >= 0) out = trim(digits.slice(0, exp + 1) + '.' + digits.slice(exp + 1));
    else out = trim('0.' + '0'.repeat(-exp - 1) + digits);
    return (x < 0 ? '-' : '') + out;
  }

  // The wall clock of an instant (a Date or "…Z" text) in a time zone.
  // One formatter is kept for each zone: making one takes far longer than using it, and the alerts of a folder ask for
  // the clock thousands of times (M2).
  var formatters = new Map();
  function formatter(timeZone) {
    if (!formatters.has(timeZone)) formatters.set(timeZone, new Intl.DateTimeFormat('en-US', { timeZone: timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    return formatters.get(timeZone);
  }
  function parts(instant, timeZone) {
    var out = {};
    formatter(timeZone).formatToParts(new Date(instant)).forEach(function (p) { out[p.type] = p.value; });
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

  return { SPACE: SPACE, strip: strip, number: number, iso: iso, add: add, between: between, make: make, year: year, month: month, weekday: weekday, MONTHS: MONTHS, DAYS: DAYS, plain: plain,
    compare: compare, fixed: fixed, round: round, sum: sum, floordiv: floordiv, digits: digits, g: g, parts: parts, instant: instant };
});
