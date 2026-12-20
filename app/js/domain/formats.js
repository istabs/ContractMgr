// How the original writes days and moments (config/formats/iso.py, UI-0001), and the two other forms its templates
// use: the ISO week and the short day of the activity report (in Portuguese, the original's LANGUAGE_CODE).
// @relation(UI-0001, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./days.js') : root.CM.days);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).formats = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D) {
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

  return { date: date, datetime: datetime, time: time, week: week, weekdayDayMonth: weekdayDayMonth };
});
