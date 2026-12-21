// How the original writes days and moments (config/formats/iso.py, UI-0001), and the two other forms its templates
// use: the ISO week and the short day of the activity report (in Portuguese, the original's LANGUAGE_CODE). With
// the template filters its pages apply to what they show: Django's truncatechars, and svgnum's svg (a coordinate of
// an SVG drawing) with Django's add before it.
// @relation(UI-0001, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./days.js') : root.CM.days, node ? require('./names.js') : root.CM.names);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).formats = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, N) {
  'use strict';

  var SHORT_DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

  function date(day) { return day || ''; } // Y-m-d
  function datetime(moment, timeZone) { // Y-m-d H:i
    if (!moment) return '';
    var p = D.parts(moment, timeZone);
    return p.date + ' ' + p.time.slice(0, 5);
  }
  function time(moment, timeZone) { return moment ? D.parts(moment, timeZone).time.slice(0, 5) : ''; } // H:i
  function week(day) { // W, the ISO week: the week of the Thursday
    var thursday = D.number(day) - D.weekday(day) + 3;
    var y = D.year(D.iso(thursday));
    return Math.floor((thursday - D.number(D.make(y, 1, 1))) / 7) + 1;
  }
  function weekdayDayMonth(day) { return SHORT_DAYS[D.weekday(day)] + ' ' + day.slice(8, 10) + '/' + day.slice(5, 7); } // D d/m


  // Django's truncatechars:n (Truncator.chars): the text in NFC; when it has more than n characters, combining marks
  // not counted, its first n - 1 (with their marks) and "…". Python counts code points, not UTF-16 units.
  function truncatechars(text, n) {
    var s = String(text === null || text === undefined ? '' : text).normalize('NFC');
    if (!(n > 0)) return '';
    var count = 0, end = null, at = 0;
    for (var ch of s) {
      if (!N.is_combining(ch)) {
        count += 1;
        if (end === null && count > n - 1) end = at;
        if (count > n) return s.slice(0, end) + '…';
      }
      at += ch.length;
    }
    return s;
  }

  // dashboard/templatetags/svgnum.py svg: a number as SVG wants it, a dot for the decimal mark and at most one decimal
  // (f"{x:.1f}" without ".0").
  function svg(x) {
    var t = D.fixed(Number(x), 1);
    return t.slice(-2) === '.0' ? t.slice(0, -2) : t;
  }

  // Django's add filter between two numbers: int(value) + int(arg) (a float is cut toward zero first), as the
  // original's templates move an SVG coordinate ({{ p.y|add:-8|svg }}).
  function add(value, arg) { return Math.trunc(Number(value)) + Math.trunc(Number(arg)); }

  // A Python float as a Django template writes it in the original's language (pt-pt, `{{ x }}`, no thousands
  // separator): str(x), its shortest digits, with a decimal comma, so a whole number keeps ",0" (141,0) and -0.0 its
  // sign; a float whose str has an exponent (from 1e16, below 1e-4) is written in full through Decimal, without ",0".
  // An int is written as it is: the page decides which values are floats in the original (Reports.md, Durations).
  // @relation(DUR-0004, scope=function)
  function floatText(x) {
    x = Number(x);
    if (x !== x) return 'nan';
    if (!isFinite(x)) return x > 0 ? 'inf' : '-inf';
    var sign = x < 0 || Object.is(x, -0) ? '-' : '';
    var p = Math.abs(x).toExponential().split('e'), digits = p[0].replace('.', ''), exp = +p[1], whole, frac;
    if (exp >= 0) {
      whole = (digits + '0'.repeat(Math.max(0, exp + 1 - digits.length))).slice(0, exp + 1);
      frac = digits.slice(exp + 1);
      if (!frac && exp < 16) frac = '0'; // str(141.0) is "141.0"; str(1e16) is "1e+16", which Decimal writes in full
    } else {
      whole = '0';
      frac = '0'.repeat(-exp - 1) + digits;
    }
    return sign + whole + (frac ? ',' + frac : '');
  }

  return { date: date, datetime: datetime, time: time, week: week, weekdayDayMonth: weekdayDayMonth, truncatechars: truncatechars,
    svg: svg, add: add, floatText: floatText };
});
