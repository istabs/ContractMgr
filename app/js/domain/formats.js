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

  return { date: date, datetime: datetime, time: time, week: week, weekdayDayMonth: weekdayDayMonth, truncatechars: truncatechars,
    svg: svg, add: add };
});
