/*
 * The example data as if they had been written this week: the example was written around the day DAY, and every date
 * and moment in it is moved by the days from DAY to today, so that the demonstration always has something overdue, due
 * today and to come (STO-0046). The clock times stay, in the time zone of the example. What a repetition says about its
 * day moves too: its weekdays, and the day of the month of its due date. Pure; the files given are not changed.
 */
// @relation(STO-0046, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../../toml-io.js') : root.TABS.tomlIo, node ? require('../days.js') : root.TABS.days);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).demoDates = api;
})(typeof self !== 'undefined' ? self : globalThis, function (IO, D) {
  'use strict';

  var DAY = '2027-01-06'; // a Wednesday: one task is due that day, without a time

  function zoneOf(files) {
    var s = Object.prototype.hasOwnProperty.call(files, 'settings.toml') ? IO.parseFile('settings.toml', files['settings.toml']).data : null;
    return (s && s.time_zone) || IO.DEFAULT_TIME_ZONE;
  }

  // The record with each date and moment of its schema moved by `n` days.
  function moved(fields, record, n, zone) {
    var out = Object.assign({}, record);
    fields.forEach(function (f) {
      var v = out[f.name];
      if (v === null || v === undefined) return;
      if (f.type === 'date') out[f.name] = D.add(v, n);
      else if (f.type === 'datetime') { var p = D.parts(v, zone); out[f.name] = D.instant(D.add(p.date, n), p.time, zone); }
      else if (f.type === 'inline') out[f.name] = moved(f.fields, v, n, zone);
    });
    return out;
  }

  // The days written in what a journal says was changed, such as the due date before and after.
  function days(text, n) { return text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, function (d) { return D.year(d) > 0 && D.iso(D.number(d)) === d ? D.add(d, n) : d; }); }

  // {path: text} -> {path: text}, with `now` a moment. A file that is not understood stays as it is.
  // @relation(STO-0046, scope=function)
  function shift(files, now) {
    var zone = zoneOf(files), n = D.between(DAY, D.parts(now, zone).date), out = {};
    Object.keys(files).forEach(function (path) {
      var what = IO.kindOf(path), file = n && what && IO.SCHEMAS[what.kind] ? IO.parseFile(path, files[path]) : null;
      if (!file || file.blocked || !file.data) { out[path] = files[path]; return; }
      var schema = IO.SCHEMAS[what.kind], t = moved(schema.top || [], file.data, n, zone);
      (schema.arrays || []).forEach(function (a) { t[a.name] = t[a.name].map(function (r) { return moved(a.fields, r, n, zone); }); });
      if (what.kind === 'journal') t.changes.forEach(function (c) { ['from', 'to'].forEach(function (k) { c[k] = days(c[k], n); }); });
      if (t.repeat && t.repeat.day && t.due) t.repeat.day = Number(t.due.slice(8));
      if (t.repeat && t.repeat.weekdays) {
        var weekdays = t.repeat.weekdays.map(function (w) { return IO.WEEKDAYS[((IO.WEEKDAYS.indexOf(w) + n) % 7 + 7) % 7]; });
        t.repeat.weekdays = IO.WEEKDAYS.filter(function (w) { return weekdays.indexOf(w) >= 0; });
      }
      out[path] = IO.serialize(what.kind, t);
    });
    return out;
  }

  return { DAY: DAY, shift: shift };
});
