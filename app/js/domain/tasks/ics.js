/*
 * The tasks with a due date as a calendar file (iCalendar, RFC 5545), for a calendar program that reminds when no page
 * is open. Pure: calendar(m, opts) gives the text.
 *
 * opts: {now, person, whose, before} as alerts-plan.js, {kind: 'events' (the default) or 'todos'} and {name}.
 * Events repeat (RRULE) when the task counts from its due date. One that counts from the completion does not: its next
 * date is not known before; nor does a to-do, which few programs repeat. Both show the date the task has now.
 * Times are written with the time zone of the organisation (TZID and its VTIMEZONE), so that a repetition keeps its
 * clock time when the clock changes.
 */
// @relation(ALR-0005, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../../util.js') : root.TABS.util, node ? require('../days.js') : root.TABS.days,
    node ? require('./recurrence.js') : root.TABS.recurrence, node ? require('./status.js') : root.TABS.taskStatus,
    node ? require('./alerts-plan.js') : root.TABS.alertsPlan);
  if (node) module.exports = api;
  else (root.TABS = root.TABS || {}).ics = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, D, R, S, A) {
  'use strict';

  var PRIORITY = { urgent: 1, high: 3, medium: 5, low: 7 }; // 1 is the highest; none is left out
  var BYDAY = { mon: 'MO', tue: 'TU', wed: 'WE', thu: 'TH', fri: 'FR', sat: 'SA', sun: 'SU' };
  var YEARS_BEFORE = 10, YEARS_AFTER = 20; // the changes of the clock a file describes, around today

  /* ---------- text ---------- */

  // A text of a task can hold anything: a line break (of any kind) is written \n and the other control characters are left out, so
  // that it can't start a line of its own (a property, an alarm).
  // @relation(ALR-0005, scope=function)
  function text(s) {
    return String(s).replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, ' ')
      .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD')
      .replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
  }
  // A line of more than 75 bytes goes on in the next, which starts with a blank; a character is never cut.
  function fold(line) {
    var out = '', bytes = 0;
    Array.from(line).forEach(function (c) {
      var cp = c.codePointAt(0), n = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
      if (bytes + n > 75) { out += '\r\n '; bytes = 1; }
      out += c;
      bytes += n;
    });
    return out;
  }

  function compact(s) { return s.replace(/[-:]/g, ''); } // 2027-01-08 -> 20270108, 14:30:00 -> 143000
  function pad(n) { return String(n).padStart(2, '0'); }
  // A length in minutes; whole days apart, because a day of a calendar has not always 24 hours.
  function duration(minutes) {
    var n = Math.abs(minutes), days = Math.floor(n / 1440), h = Math.floor(n % 1440 / 60), min = n % 60;
    return (minutes < 0 ? '-P' : 'P') + (days ? days + 'D' : '') + (h || min || !days ? 'T' + (h ? h + 'H' : '') + (min || !h ? min + 'M' : '') : '');
  }

  /* ---------- the time zone ---------- */

  // Seconds between the clock of the zone and UTC at an instant (milliseconds).
  function offset(ms, zone) {
    var p = D.parts(new Date(ms), zone);
    return Math.round((Date.parse(p.date + 'T' + p.time + 'Z') - ms) / 1000);
  }
  function offsetText(s) {
    var n = Math.abs(s);
    return (s < 0 ? '-' : '+') + pad(Math.floor(n / 3600)) + pad(Math.floor(n / 60) % 60) + (n % 60 ? pad(n % 60) : '');
  }
  function local(ms, seconds) { return compact(new Date(ms + seconds * 1000).toISOString().slice(0, 19)); }

  // The name of the zone as the browser writes it ("europe/lisbon" in the settings is Europe/Lisbon), when it only
  // differs in capitals.
  function zoneName(zone) {
    var name = new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
    return name.toLowerCase() === zone.toLowerCase() ? name : zone;
  }

  // The rules of the zone, as the changes of its clock that the browser knows: one block for each pair of offsets, with
  // the moments it began. Looked for week by week (the shortest known time between two changes is about a month), then
  // to the second.
  // @relation(ALR-0005, scope=function)
  function timezone(zone, now) {
    var year = D.year(D.parts(now, 'UTC').date), WEEK = 7 * 86400000;
    var at = Date.UTC(year - YEARS_BEFORE, 0, 1), end = Date.UTC(year + YEARS_AFTER, 0, 1), was = offset(at, zone);
    var blocks = new Map(), lowest = was;
    var add = function (ms, from, to) {
      var k = from + ' ' + to;
      if (!blocks.has(k)) blocks.set(k, { from: from, to: to, starts: [] });
      blocks.get(k).starts.push(local(ms, from)); // the clock as it was just before
    };
    add(at, was, was);
    for (; at < end; at += WEEK) {
      var is = offset(at + WEEK, zone);
      if (is === was) continue;
      var a = at, b = at + WEEK;
      while (b - a > 1000) {
        var mid = Math.floor((a + b) / 2000) * 1000;
        if (offset(mid, zone) === was) a = mid; else b = mid;
      }
      add(b, was, is);
      lowest = Math.min(lowest, is);
      was = is;
    }
    var out = ['BEGIN:VTIMEZONE', 'TZID:' + text(zoneName(zone))];
    blocks.forEach(function (x) {
      var name = x.to > lowest ? 'DAYLIGHT' : 'STANDARD';
      out.push('BEGIN:' + name, 'DTSTART:' + x.starts[0]);
      if (x.starts.length > 1) out.push('RDATE:' + x.starts.slice(1).join(','));
      out.push('TZOFFSETFROM:' + offsetText(x.from), 'TZOFFSETTO:' + offsetText(x.to), 'END:' + name);
    });
    return out.concat('END:VTIMEZONE');
  }

  /* ---------- tasks ---------- */

  // The rule of a repetition whose pattern (recurrence.js) the day `due` is part of. A day of the month that some months
  // lack is their last day: RFC 5545 would skip those months, so the rule asks for the last of the days up to it.
  // @relation(ALR-0005, scope=function)
  function rrule(m, t, due) {
    var r = t.repeat, parts = ['FREQ=' + { days: 'DAILY', weeks: 'WEEKLY', months: 'MONTHLY', years: 'YEARLY' }[r.unit], 'INTERVAL=' + r.every];
    var day = r.day || +t.due.slice(8, 10), month = D.month(due);
    if (r.unit === 'weeks') {
      if (r.weekdays.length) parts.push('BYDAY=' + Object.keys(BYDAY).filter(function (x) { return r.weekdays.indexOf(x) >= 0; }).map(function (x) { return BYDAY[x]; }).join(','));
      parts.push('WKST=MO');
    }
    if (r.unit === 'months') {
      if (day === 31) parts.push('BYMONTHDAY=-1');
      else if (day > 28) parts.push('BYMONTHDAY=' + [28, 29, 30].filter(function (x) { return x <= day; }).join(','), 'BYSETPOS=-1');
      else parts.push('BYMONTHDAY=' + day);
    }
    if (r.unit === 'years') parts.push('BYMONTH=' + month, 'BYMONTHDAY=' + (month === 2 && day > 28 ? -1 : Math.min(day, R.monthLength(2001, month))));
    // the last moment, in UTC when the event has a time, as the RFC asks
    if (r.until) parts.push('UNTIL=' + (t.due_time ? compact(U.instantOf(D.instant(r.until, '23:59:59', m.timeZone)) || r.until + 'T23:59:59Z') : compact(r.until)));
    return 'RRULE:' + parts.join(';');
  }

  // A reminder at a moment: in an entry that repeats it would come once, so there it counts from the due date and comes
  // at each, as the application moves it when the task is completed (REC-0004).
  function alarms(m, t, opts, todo, repeats) {
    var out = [], clock = t.due_time || m.defaults.remind_at;
    // an entry of a whole day starts at midnight, and the reminder counts from the hour of the folder
    var start = t.due_time ? 0 : +clock.slice(0, 2) * 60 + +clock.slice(3, 5);
    A.remindersOf(m, t, opts.before).forEach(function (x) {
      var fixed = x.at && !repeats;
      var before = x.at ? Math.round((Date.parse(S.momentBefore(m, t.due, clock, 0)) - Date.parse(x.at)) / 60000) : x.before;
      out.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + title(t),
        fixed ? 'TRIGGER;VALUE=DATE-TIME:' + compact(x.at) : 'TRIGGER' + (todo ? ';RELATED=END' : '') + ':' + duration(start - before), 'END:VALARM');
    });
    return out;
  }
  function title(t) { return U.collapse(t.title) ? text(t.title) : '(no title)'; }

  // One entry of a task on the day `due`, with its repetition or without.
  function entry(m, t, opts, uid, due, repeats) {
    var todo = opts.kind === 'todos', name = todo ? 'VTODO' : 'VEVENT', zone = zoneName(m.timeZone);
    var when = t.due_time ? ';TZID=' + (/[:;,]/.test(zone) ? '"' + zone + '"' : zone) + ':' + compact(due) + 'T' + compact(t.due_time) + '00' : ';VALUE=DATE:' + compact(due);
    var out = ['BEGIN:' + name, 'UID:' + uid + '@tabs', 'DTSTAMP:' + compact(U.instantOf(new Date(opts.now)))];
    if (t.created_at) out.push('CREATED:' + compact(t.created_at));
    out.push((todo ? 'DUE' : 'DTSTART') + when);
    if (repeats) out.push(rrule(m, t, due));
    out.push('SUMMARY:' + title(t));
    if (t.notes) out.push('DESCRIPTION:' + text(t.notes));
    if (t.tags.length) out.push('CATEGORIES:' + t.tags.map(text).join(','));
    if (PRIORITY[t.priority]) out.push('PRIORITY:' + PRIORITY[t.priority]);
    if (todo) out.push('STATUS:' + (t.status === 'doing' ? 'IN-PROCESS' : 'NEEDS-ACTION'));
    else out.push('TRANSP:TRANSPARENT'); // a task does not make the person busy
    return out.concat(alarms(m, t, opts, todo, repeats), 'END:' + name);
  }

  function task(m, t, opts) {
    var r = t.repeat, uid = t.id;
    if (!r || r.from === 'done' || opts.kind === 'todos') return entry(m, t, opts, uid, t.due, false);
    var next = R.nextDate(r, t.due, t.due);
    if (!next) return entry(m, t, opts, uid, t.due, false);
    // a due date moved by hand out of the pattern (a Wednesday of a task of Fridays) can't start the rule, which would
    // count it as one of its dates or not, as the program likes: it is an entry of its own, and the pattern another
    if (inPattern(t)) return entry(m, t, opts, uid, t.due, true);
    return entry(m, t, opts, uid, t.due, false).concat(entry(m, t, opts, uid + '.next', next, true));
  }
  function inPattern(t) {
    var r = t.repeat, day = +t.due.slice(8, 10);
    if (r.unit === 'weeks') return !r.weekdays.length || r.weekdays.indexOf(Object.keys(BYDAY)[D.weekday(t.due)]) >= 0;
    if (r.unit === 'days' || !r.day) return true;
    return day === Math.min(r.day, R.monthLength(D.year(t.due), D.month(t.due)));
  }

  // The calendar of the open tasks with a due date that concern the person. The time zone is always in it, so that a
  // folder without such tasks still gives a file that a calendar program accepts.
  // @relation(ALR-0005, scope=function)
  function calendar(m, opts) {
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TABS//Tasks//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + text(opts.name || 'Tasks'),
      'X-WR-TIMEZONE:' + text(zoneName(m.timeZone))].concat(timezone(m.timeZone, opts.now));
    m.tasks.filter(function (t) { return S.isOpen(t) && t.due && S.concerns(m, t, opts.person, opts.whose); })
      .sort(function (a, b) { return U.compareIds(a.id, b.id); })
      .forEach(function (t) { task(m, t, opts).forEach(function (x) { lines.push(x); }); });
    return lines.concat('END:VCALENDAR').map(fold).join('\r\n') + '\r\n';
  }

  // A calendar of this application without the entries of a task, or null when it has none: what stays is as it was. A
  // text of a task never starts a line (text, fold), so BEGIN and END are those of the entries. It throws for one cut
  // short that has the task, or whose last entry may be of it: null would say that the task is not in it.
  function without(s, id) {
    var out = [], entry = null, end = '', found = false, uids = ['UID:' + id + '@tabs', 'UID:' + id + '.next@tabs'];
    var lines = function (e) { return e.join('').replace(/\r?\n[ \t]/g, '').split(/\r?\n/); }; // its folded lines, whole
    var its = function (e) { return lines(e).some(function (l) { return uids.indexOf(l) >= 0; }); };
    (String(s).match(/[^\n]*\n|[^\n]+$/g) || []).forEach(function (line) {
      var bare = line.replace(/\r?\n$/, ''), begins = !entry && /^BEGIN:(VEVENT|VTODO)$/.exec(bare);
      if (begins) { entry = []; end = 'END:' + begins[1]; }
      if (!entry) { out.push(line); return; }
      entry.push(line);
      if (bare !== end) return;
      if (its(entry)) found = true; else entry.forEach(function (l) { out.push(l); });
      entry = null;
    });
    if (entry && (found || its(entry) || !lines(entry.slice(0, -1)).some(function (l) { return l.indexOf('UID:') === 0; }))) throw new Error('that file was cut short, and it is not known what it lacks.');
    return found ? out.join('') : null;
  }

  // Do two calendars say the same? Each carries the moment it was made (DTSTAMP), which is no reason to write the file
  // of a shared folder again.
  // @relation(ALR-0005, scope=function)
  function same(a, b) {
    var bare = function (s) { return String(s).replace(/^DTSTAMP:.*$/gm, ''); };
    return bare(a) === bare(b);
  }

  return { calendar: calendar, without: without, same: same, fold: fold, text: text, duration: duration, timezone: timezone };
});
