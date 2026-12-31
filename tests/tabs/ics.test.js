// The calendar file (domain/tasks/ics.js), read back here by a small reader of its own; repetitions are checked against
// an evaluator of the RRULE that shares nothing with recurrence.js.
// @relation(ALR-0005, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../app/js/domain/tasks/ics.js');
const R = require('../../app/js/domain/tasks/recurrence.js');
const M = require('../../app/js/model.js');
const { model, files, repeat } = require('./example.js');

const NOW = '2027-01-02T10:00:00Z';
const text = (tasks, opts, how) => C.calendar(model(tasks, opts), { now: NOW, ...how });
// {name, props: [[name with parameters, value]], parts: []}
function read(ics) {
  assert.ok(ics.endsWith('\r\n'));
  assert.equal(/[^\r]\n|\r[^\n]/.test(ics), false, 'only CRLF');
  const raw = ics.slice(0, -2).split('\r\n');
  for (const l of raw) assert.ok(Buffer.byteLength(l) <= 75, l);
  const stack = [{ parts: [] }];
  for (const line of ics.slice(0, -2).replace(/\r\n /g, '').split('\r\n')) {
    const m = /^([A-Z-]+(?:;[A-Z-]+=(?:"[^"]*"|[^:;"]*))*):(.*)$/.exec(line);
    assert.ok(m, 'not a property: ' + line);
    if (m[1] === 'BEGIN') stack.push({ name: m[2], props: [], parts: [] });
    else if (m[1] === 'END') { const c = stack.pop(); assert.equal(c.name, m[2]); stack[stack.length - 1].parts.push(c); }
    else stack[stack.length - 1].props.push([m[1], m[2]]);
  }
  assert.equal(stack.length, 1);
  assert.equal(stack[0].parts.length, 1);
  return stack[0].parts[0];
}
const get = (c, name) => (c.props.find(([k]) => k === name || k.startsWith(name + ';')) || [])[1];
const entries = (...a) => read(text(...a)).parts.filter((x) => x.name !== 'VTIMEZONE');
const triggers = (e) => e.parts.map((a) => a.props.find(([k]) => k.startsWith('TRIGGER')).join(':'));

test('an empty folder gives a calendar with its time zone; the example gives an entry for each open task with a due date', () => {
  const empty = read(text([]));
  assert.deepEqual(empty.parts.map((x) => x.name), ['VTIMEZONE']);
  assert.deepEqual([get(empty, 'VERSION'), get(empty, 'PRODID'), get(empty, 'X-WR-CALNAME')], ['2.0', '-//TABS//Tasks//EN', 'Tasks']);
  const m = M.build(files()), all = read(C.calendar(m, { now: NOW, name: 'Work, home' }));
  assert.equal(get(all, 'X-WR-CALNAME'), 'Work\\, home');
  const open = m.tasks.filter((t) => t.due && t.status !== 'done' && !t.archived);
  assert.deepEqual(new Set(all.parts.slice(1).map((e) => get(e, 'UID').replace(/(\.next)?@tabs$/, ''))), new Set(open.map((t) => t.id)));
});

test('a day without a time and a time in the zone of the organisation', () => {
  const [day, time] = entries([{ id: '1', due: '2027-01-08' }, { id: '2', due: '2027-07-08', due_time: '14:30', created_at: '2026-12-01T00:00:00Z' }]);
  assert.deepEqual(day.props, [['UID', '1@tabs'], ['DTSTAMP', '20270102T100000Z'], ['DTSTART;VALUE=DATE', '20270108'], ['SUMMARY', 'Task 1'], ['TRANSP', 'TRANSPARENT']]);
  assert.equal(get(time, 'DTSTART'), '20270708T143000');
  assert.ok(time.props.some(([k]) => k === 'DTSTART;TZID=Europe/Lisbon'));
  assert.equal(get(time, 'CREATED'), '20261201T000000Z');
  // ids of a zone: as the browser writes it, and in quotes when it holds a colon
  assert.ok(entries([{ due: '2027-01-08', due_time: '10:00' }], { zone: 'europe/lisbon' })[0].props.some(([k]) => k === 'DTSTART;TZID=Europe/Lisbon'));
  assert.ok(entries([{ due: '2027-01-08', due_time: '10:00' }], { zone: '+01:00' })[0].props.some(([k]) => k === 'DTSTART;TZID="+01:00"'));
});

test('which tasks: open, with a due date, of the person asked for', () => {
  const list = [{ id: '1', due: '2027-01-08', status: 'done' }, { id: '2', due: '2027-01-08', archived: true }, { id: '3' }, { id: '4', due: '2027-01-08', assignee: '8' }, { id: '5', due: '2020-01-08' }];
  const ids = (how) => entries(list, { people: ['7', '8'] }, how).map((e) => get(e, 'UID'));
  assert.deepEqual(ids({}), ['4@tabs', '5@tabs']);
  assert.deepEqual(ids({ person: '7' }), ['5@tabs']);
  assert.deepEqual(ids({ person: '7', whose: 'all' }), ['4@tabs', '5@tabs']);
});

test('hostile and unusual text starts no line of its own', () => {
  const evil = 'a\r\nBEGIN:VALARM\nEND:VEVENT\rX:1;b,c\\n\u0000\u0007\u0085\u2028 "q" \ud800';
  const [e, blank] = entries([{ id: '1', due: '2027-01-08', title: evil, notes: evil + '😀é'.repeat(100), tags: ['x,y', 'z;\r\nEND:VCALENDAR'] }, { id: '2', due: '2027-01-08', title: '  ' }]);
  assert.equal(e.parts.length, 0);
  assert.equal(get(e, 'SUMMARY'), 'a\\nBEGIN:VALARM\\nEND:VEVENT\\nX:1\\;b\\,c\\\\n  \\n\\n "q" \ufffd');
  assert.ok(get(e, 'DESCRIPTION').endsWith('😀é'.repeat(100)), 'folded between characters');
  assert.equal(get(e, 'CATEGORIES'), 'x\\,y,z\\;\\nEND:VCALENDAR');
  assert.equal(get(blank, 'SUMMARY'), '(no title)');
});

test('fold: 75 bytes fit in a line, 76 do not; a character of several bytes is not cut', () => {
  assert.equal(C.fold('x'.repeat(75)), 'x'.repeat(75));
  assert.equal(C.fold('x'.repeat(76)), 'x'.repeat(75) + '\r\n x');
  assert.equal(C.fold('x'.repeat(75 + 74 + 1)), 'x'.repeat(75) + '\r\n ' + 'x'.repeat(74) + '\r\n x');
  assert.equal(C.fold('x'.repeat(72) + '😀'), 'x'.repeat(72) + '\r\n 😀');
  assert.equal(C.fold(''), '');
});

// @relation(ALR-0001, scope=function)
// @relation(ALR-0002, scope=function)
test('alarms: before a due time, before the hour of the folder on a day without one, at a moment, and the default', () => {
  const r = [0, 90, 1440, 2 * 1440 + 60].map((before, i) => ({ id: String(i), before, at: null })).concat({ id: 'x', before: null, at: '2027-01-05T09:00:00Z' });
  assert.deepEqual(triggers(entries([{ due: '2027-01-08', due_time: '14:30', reminders: r }])[0]), ['TRIGGER:PT0M', 'TRIGGER:-PT1H30M', 'TRIGGER:-P1D', 'TRIGGER:-P2DT1H', 'TRIGGER;VALUE=DATE-TIME:20270105T090000Z']);
  assert.deepEqual(triggers(entries([{ due: '2027-01-08', reminders: r.slice(0, 4) }])[0]), ['TRIGGER:PT9H', 'TRIGGER:PT7H30M', 'TRIGGER:-PT15H', 'TRIGGER:-P1DT16H']);
  assert.deepEqual(triggers(entries([{ due: '2027-01-08' }], { remind_before: 30, remind_at: '08:15' })[0]), ['TRIGGER:PT7H45M']);
  assert.deepEqual(triggers(entries([{ due: '2027-01-08' }], { remind_before: 30 }, { before: null })[0]), []);
  // the file has the reminders as they are written, also of a task added after they passed (ALR-0003 is of the page)
  assert.deepEqual(triggers(entries([{ due: '2027-01-08', created_at: '2027-01-07T10:00:00Z' }], { remind_before: 1440 })[0]), ['TRIGGER:-PT15H']);
  const alarm = entries([{ due: '2027-01-08', title: 'T', reminders: r.slice(0, 1) }])[0].parts[0];
  assert.deepEqual([alarm.name, get(alarm, 'ACTION'), get(alarm, 'DESCRIPTION')], ['VALARM', 'DISPLAY', 'T']);
});

test('to-dos: a due date, a priority, a state, and no repetition', () => {
  const [a, b] = entries([{ id: '1', due: '2027-01-08', priority: 'urgent', status: 'doing', repeat: {}, reminders: [{ id: '1', before: 0, at: null }] }, { id: '2', due: '2027-01-08', due_time: '10:00', priority: 'low' }], {}, { kind: 'todos' });
  assert.deepEqual([a.name, get(a, 'DUE'), get(a, 'PRIORITY'), get(a, 'STATUS'), get(a, 'RRULE'), get(a, 'DTSTART'), get(a, 'TRANSP')], ['VTODO', '20270108', '1', 'IN-PROCESS', undefined, undefined, undefined]);
  assert.deepEqual(triggers(a), ['TRIGGER;RELATED=END:PT9H']);
  assert.deepEqual([get(b, 'DUE'), get(b, 'PRIORITY'), get(b, 'STATUS')], ['20270108T100000', '7', 'NEEDS-ACTION']);
});

/* ---------- repetition ---------- */

// The days of an RRULE from its start on, found by trying every day against the rule (RFC 5545, only what is used).
function expand(rule, start, end) {
  const r = Object.fromEntries(rule.split(';').map((x) => x.split('=')));
  const day = (d) => new Date(d + 'T00:00:00Z'), DAY = 86400000, s = day(start), n = +r.INTERVAL, out = [];
  const until = r.UNTIL ? r.UNTIL.slice(0, 8).replace(/(....)(..)(..)/, '$1-$2-$3') : '9999-12-31';
  const wd = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], last = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const monday = (d) => Math.floor((d / DAY + 3) / 7);
  for (let d = s; d <= day(end); d = new Date(+d + DAY)) {
    const iso = d.toISOString().slice(0, 10), dom = d.getUTCDate(), months = (d.getUTCFullYear() - s.getUTCFullYear()) * 12 + d.getUTCMonth() - s.getUTCMonth();
    if (iso > until) break;
    let ok;
    if (r.FREQ === 'DAILY') ok = ((d - s) / DAY) % n === 0;
    if (r.FREQ === 'WEEKLY') ok = (monday(d) - monday(s)) % n === 0 && (r.BYDAY ? r.BYDAY.split(',') : [wd[s.getUTCDay()]]).includes(wd[d.getUTCDay()]);
    if (r.FREQ === 'MONTHLY' || r.FREQ === 'YEARLY') {
      let days = r.BYMONTHDAY.split(',').map((x) => (+x < 0 ? last(d) + 1 + +x : +x)).filter((x) => x <= last(d));
      if (r.BYSETPOS === '-1') days = days.slice(-1);
      ok = months % (r.FREQ === 'YEARLY' ? 12 * n : n) === 0 && days.includes(dom) && (!r.BYMONTH || +r.BYMONTH === d.getUTCMonth() + 1);
    }
    if (ok) out.push(iso);
  }
  return out;
}

test('the dates of the calendar are the dates of the task, for every kind of repetition and start', () => {
  const END = '2031-12-31', shapes = [{}, { every: 9 }, { unit: 'weeks' }, { unit: 'weeks', every: 2, weekdays: ['mon', 'thu', 'sun'] }, { unit: 'weeks', every: 3, weekdays: ['wed'] },
    { unit: 'months' }, { unit: 'months', every: 5 }, ...[1, 28, 29, 30, 31].map((day) => ({ unit: 'months', day })), { unit: 'months', every: 2, day: 30 },
    { unit: 'years' }, { unit: 'years', day: 29 }, { unit: 'years', every: 2, day: 31 }, { unit: 'weeks', until: '2027-06-30' }, { unit: 'months', day: 31, until: '2028-02-29' }];
  let checked = 0;
  for (const s of shapes) {
    for (const due of ['2027-01-31', '2027-02-28', '2028-02-29', '2027-04-30', '2027-01-06', '2027-05-01', '2028-02-15']) {
      const r = repeat(s), want = [due];
      for (let d = R.nextDate(r, due, due); d && d <= END; d = R.nextDate(r, due, d)) want.push(d);
      for (const due_time of [null, '23:30']) {
        const got = entries([{ due, due_time, repeat: s }]).flatMap((e) => {
          const start = get(e, 'DTSTART').slice(0, 8).replace(/(....)(..)(..)/, '$1-$2-$3'), rule = get(e, 'RRULE');
          if (!rule) return [start];
          const list = expand(rule, start, END);
          assert.equal(list[0], start, 'the start is a date of its rule: ' + rule + ' ' + start);
          return list;
        });
        assert.deepEqual(got, want, JSON.stringify(s) + ' ' + due);
        checked++;
      }
    }
  }
  assert.equal(checked, shapes.length * 14);
});

test('a due date moved out of its pattern is an entry of its own, and a reminder at a moment is that moment in the first and as long before in the second', () => {
  const [one, rest, ...none] = entries([{ id: 'a', due: '2027-01-06', repeat: { unit: 'weeks', weekdays: ['fri'] }, reminders: [{ id: '1', before: null, at: '2027-01-05T09:00:00Z' }, { id: '2', before: 0, at: null }] }]);
  assert.equal(none.length, 0);
  assert.deepEqual([get(one, 'UID'), get(one, 'DTSTART'), get(one, 'RRULE'), one.parts.length], ['a@tabs', '20270106', undefined, 2]);
  assert.deepEqual([get(rest, 'UID'), get(rest, 'DTSTART'), get(rest, 'RRULE'), rest.parts.length], ['a.next@tabs', '20270108', 'FREQ=WEEKLY;INTERVAL=1;BYDAY=FR;WKST=MO', 2]);
  assert.equal(get(one.parts[0], 'TRIGGER'), '20270105T090000Z');
  assert.equal(get(rest.parts[0], 'TRIGGER'), '-PT15H'); // 09:00 of the day before a day that starts at midnight
});

test('no rule for what counts from the completion or has no other date; the last moment is in UTC when there is a time', () => {
  const rule = (t, opts) => entries([{ due: '2027-07-01', ...t }], opts).map((e) => get(e, 'RRULE'));
  assert.deepEqual(rule({ repeat: { from: 'done' } }), [undefined]);
  assert.deepEqual(rule({ repeat: { until: '2027-07-01' } }), [undefined]);
  assert.deepEqual(rule({ repeat: { until: '2027-07-09' } }), ['FREQ=DAILY;INTERVAL=1;UNTIL=20270709']);
  assert.deepEqual(rule({ due_time: '10:00', repeat: { until: '2027-07-09' } }), ['FREQ=DAILY;INTERVAL=1;UNTIL=20270709T225959Z']);
  assert.deepEqual(rule({ due_time: '23:30', repeat: { until: '2027-07-09' } }, { zone: 'America/New_York' }), ['FREQ=DAILY;INTERVAL=1;UNTIL=20270710T035959Z']);
});

/* ---------- the time zone ---------- */

// The offset the blocks give for a local time: the last change before it
function offsetAt(zone, local) {
  const seconds = (s) => (s[0] === '-' ? -1 : 1) * (+s.slice(1, 3) * 3600 + +s.slice(3, 5) * 60 + +(s.slice(5, 7) || 0));
  return zone.parts.flatMap((b) => [get(b, 'DTSTART'), ...(get(b, 'RDATE') || '').split(',').filter(Boolean)].map((at) => [at, seconds(get(b, 'TZOFFSETTO'))]))
    .sort((a, b) => (a[0] < b[0] ? -1 : 1)).filter(([at]) => at <= local).pop()[1] / 60;
}

test('the zone: the changes of the clock, to the second; none, one an hour of half, and a month apart', () => {
  const zone = (name) => read(text([], { zone: name })).parts[0];
  const lisbon = zone('Europe/Lisbon');
  assert.equal(get(lisbon, 'TZID'), 'Europe/Lisbon');
  assert.deepEqual([offsetAt(lisbon, '20270328T005959'), offsetAt(lisbon, '20270328T010000'), offsetAt(lisbon, '20271031T015959'), offsetAt(lisbon, '20271031T020000')], [0, 60, 60, 0]);
  assert.deepEqual(lisbon.parts.map((b) => b.name + ' ' + get(b, 'TZOFFSETFROM') + ' ' + get(b, 'TZOFFSETTO')), ['STANDARD +0000 +0000', 'DAYLIGHT +0000 +0100', 'STANDARD +0100 +0000']);
  for (const [name, minutes] of [['UTC', 0], ['Asia/Kathmandu', 345], ['America/Caracas', -240]]) {
    assert.equal(zone(name).parts.length, 1, name);
    assert.equal(offsetAt(zone(name), '20270701T120000'), minutes, name);
  }
  const lord = zone('Australia/Lord_Howe');
  assert.deepEqual([offsetAt(lord, '20270101T120000'), offsetAt(lord, '20270701T120000')], [660, 630]);
  // the clock of Morocco went back for Ramadan (2024: from 10 March to 14 April); it no longer does since 2026, so past
  // years are used, which don't change with the data of the browser
  const morocco = zone('Africa/Casablanca');
  assert.deepEqual(['20240301T120000', '20240320T120000', '20240501T120000'].map((x) => offsetAt(morocco, x)), [60, 0, 60]);
});

test('the zone gives every due time its moment, over the years a file describes', () => {
  const S = require('../../app/js/domain/tasks/status.js');
  for (const name of ['Europe/Lisbon', 'America/New_York', 'Australia/Sydney', 'Africa/Casablanca', 'America/Santiago']) {
    const m = model([], { zone: name }), zone = read(C.calendar(m, { now: NOW })).parts[0];
    for (let i = 0; i < 400; i++) {
      const due = new Date(Date.UTC(2018, 0, 1 + i * 23)).toISOString().slice(0, 10);
      const at = Date.parse(S.dueMoment(m, { due, due_time: '12:00' }));
      assert.equal((Date.parse(due + 'T12:00:00Z') - at) / 60000, offsetAt(zone, due.replace(/-/g, '') + 'T120000'), name + ' ' + due);
    }
  }
});

test('same: the moment a calendar was made is not a difference; anything else is', () => {
  const t = [{ id: '1', due: '2027-01-08' }], a = text(t), b = text(t, {}, { now: '2027-01-03T10:00:00Z' });
  assert.notEqual(a, b);
  assert.equal(C.same(a, b), true);
  assert.equal(C.same(a, text([{ id: '1', due: '2027-01-09' }])), false);
  assert.equal(C.same('', a), false);
});

test('5 000 tasks make a calendar in a few seconds at most', () => {
  const start = Date.now(), out = text(Array.from({ length: 5000 }, (_, i) => ({ id: 't' + i, due: '2027-01-08', due_time: '14:30', repeat: { unit: 'weeks' }, notes: 'x'.repeat(200) })));
  assert.ok(out.length > 1e6);
  assert.ok(Date.now() - start < 3000, String(Date.now() - start));
});

test('without: the entries of one task go, folded or two of them, and the rest is as it was; none, or a broken file, is null', () => {
  const long = 'n'.repeat(100), tricky = { id: 'b', due: '2027-01-08', title: 'END:VEVENT', notes: 'x\nEND:VEVENT\nUID:a@tabs\nBEGIN:VEVENT', reminders: [{ id: '1', before: 10, at: null }] };
  // from a Wednesday, each Friday: an entry of its own and the repetition (.next)
  const moved = { id: 'a', due: '2027-01-06', repeat: { unit: 'weeks', weekdays: ['fri'] } };
  for (const kind of ['events', 'todos']) {
    const all = text([moved, tricky, { id: long, due: '2027-01-08' }], {}, { kind });
    assert.equal(C.without(all, 'a'), text([tricky, { id: long, due: '2027-01-08' }], {}, { kind }), kind);
    assert.equal(C.without(all, long), text([moved, tricky], {}, { kind }), 'a UID on two lines');
    assert.equal(C.without(C.without(C.without(all, 'a'), 'b'), long), text([], {}, { kind }));
    for (const no of ['c', '', 'B']) assert.equal(C.without(all, no), null, no);
    // as another program or git may leave it: other line ends
    assert.equal(C.without(all.replace(/\r\n/g, '\n'), 'a'), C.without(all, 'a').replace(/\r\n/g, '\n'));
  }
  const one = text([{ id: 'a', due: '2027-01-08' }]);
  assert.throws(() => C.without(one.slice(0, one.indexOf('END:VEVENT')), 'a'), /cut short/, 'cut: not touched, and said (M9 audit, 12)');
  const both = text([{ id: 'a', due: '2027-01-08' }, { id: 'b', due: '2027-01-08' }]);
  assert.throws(() => C.without(both.slice(0, both.lastIndexOf('END:VEVENT')), 'a'), /cut short/, 'cut in the entry of another task');
  assert.equal(C.without(both.slice(0, both.lastIndexOf('END:VEVENT')), 'zz'), null, 'cut, and the task is not in it');
  assert.throws(() => C.without(one.slice(0, one.indexOf('UID:') + 4), 'zz'), /cut short/, 'cut before it says whose the entry is');
  assert.equal(C.without('', 'a'), null);
});

test('M9 audit 13: a task is taken out of a large calendar in one pass', () => {
  const entry = (i) => 'BEGIN:VEVENT\r\nUID:t' + i + '@tabs\r\nSUMMARY:x\r\nEND:VEVENT\r\n';
  let all = 'BEGIN:VCALENDAR\r\n'; for (let i = 0; i < 60000; i++) all += entry(i);
  all += 'END:VCALENDAR\r\n';
  const from = Date.now(), out = C.without(all, 't5');
  assert.equal(out.length, all.length - entry(5).length);
  assert.ok(Date.now() - from < 3000, 'took ' + (Date.now() - from) + ' ms');
});
