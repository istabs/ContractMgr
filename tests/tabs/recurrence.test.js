// The next date of a repetition and what completing a task makes of it (domain/tasks/recurrence.js).
// @relation(REC-0001, scope=file)
// @relation(REC-0003, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../../app/js/domain/tasks/recurrence.js');
const D = require('../../app/js/domain/days.js');
const io = require('../../app/js/toml-io.js');
const { task, repeat } = require('./example.js');

// The first n dates of the pattern after its start.
function dates(r, base, n) {
  const out = [];
  for (let d = R.nextDate(repeat(r), base, base); d && out.length < n; d = R.nextDate(repeat(r), base, d)) out.push(d);
  return out;
}

test('days: from the due date, across months, years and a leap day', () => {
  assert.deepEqual(dates({ every: 1 }, '2027-12-30', 3), ['2027-12-31', '2028-01-01', '2028-01-02']);
  assert.deepEqual(dates({ every: 10 }, '2028-02-20', 2), ['2028-03-01', '2028-03-11']);
  assert.deepEqual(dates({ every: 999 }, '2027-01-01', 1), [D.add('2027-01-01', 999)]);
});

test('weeks: the weekday of the due date, chosen weekdays in the same week, and every second week counted from Monday', () => {
  assert.deepEqual(dates({ unit: 'weeks' }, '2027-01-05', 2), ['2027-01-12', '2027-01-19']);
  // 2027-01-05 is a Tuesday
  assert.deepEqual(dates({ unit: 'weeks', weekdays: ['fri', 'tue'] }, '2027-01-05', 3), ['2027-01-08', '2027-01-12', '2027-01-15']);
  assert.deepEqual(dates({ unit: 'weeks', every: 2, weekdays: ['mon', 'sun'] }, '2027-01-04', 3), ['2027-01-10', '2027-01-18', '2027-01-24']);
  // a due date moved to a day that is not one of the pattern keeps its week
  assert.deepEqual(dates({ unit: 'weeks', every: 2, weekdays: ['mon'] }, '2027-01-06', 2), ['2027-01-18', '2027-02-01']);
  assert.deepEqual(dates({ unit: 'weeks', weekdays: io.WEEKDAYS }, '2027-01-02', 3), ['2027-01-03', '2027-01-04', '2027-01-05']);
});

test('months: a shorter month uses its last day, and the 31st comes back', () => {
  assert.deepEqual(dates({ unit: 'months', day: 31 }, '2027-01-31', 4), ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  assert.deepEqual(dates({ unit: 'months' }, '2028-01-30', 3), ['2028-02-29', '2028-03-30', '2028-04-30']);
  assert.deepEqual(dates({ unit: 'months', every: 5 }, '2027-10-15', 2), ['2028-03-15', '2028-08-15']);
  assert.deepEqual(dates({ unit: 'months', every: 12, day: 29 }, '2027-02-28', 2), ['2028-02-29', '2029-02-28']);
  assert.deepEqual(dates({ unit: 'months', day: 31 }, '2027-02-02', 2), ['2027-02-28', '2027-03-31'], 'put off to the 2nd: February is not lost');
});

test('years: the 29th of February is the 28th in the years without it', () => {
  assert.deepEqual(dates({ unit: 'years', day: 29 }, '2027-02-28', 3), ['2028-02-29', '2029-02-28', '2030-02-28']);
  assert.deepEqual(dates({ unit: 'years', every: 5, day: 29 }, '2027-02-28', 2), ['2032-02-29', '2037-02-28']);
  assert.deepEqual(dates({ unit: 'years', every: 100 }, '2000-06-30', 1), ['2100-06-30']);
});

test('until: a date on the last day counts, one after it does not; nor does one no file can hold', () => {
  assert.deepEqual(dates({ until: '2027-01-03' }, '2027-01-01', 9), ['2027-01-02', '2027-01-03']);
  assert.deepEqual(dates({ until: '2027-01-01' }, '2027-01-01', 9), []);
  assert.deepEqual(dates({ until: '2026-01-01' }, '2027-01-01', 9), []);
  assert.deepEqual(dates({}, '9999-12-30', 9), ['9999-12-31']);
  for (const unit of io.UNITS) assert.deepEqual(dates({ unit, weekdays: [] }, '9999-12-31', 9), [], unit);
  assert.deepEqual(dates({ unit: 'years', every: 999 }, '9500-01-01', 9), []);
  assert.deepEqual(dates({ unit: 'weeks', weekdays: ['mon'] }, '0001-01-01', 1), ['0001-01-08']);
});

test('every date of a pattern, found one after the other or straight from any day, is the same', () => {
  const shapes = [{ every: 3 }, { unit: 'weeks', every: 3, weekdays: ['wed', 'mon', 'sun'] }, { unit: 'months', every: 2, day: 30 }, { unit: 'years', every: 3, day: 29 }, { unit: 'months' }];
  for (const s of shapes) {
    const base = '2024-02-29', list = dates(s, base, 40);
    assert.equal(list.length, 40);
    assert.ok(list.every((d, i) => !i || d > list[i - 1]));
    for (let day = base; day < list[30]; day = D.add(day, 1 + (D.number(day) % 5))) {
      assert.equal(R.nextDate(repeat(s), base, day), list.find((d) => d > day), JSON.stringify(s) + ' ' + day);
    }
  }
  assert.equal(R.nextDate(repeat({}), '2027-01-10', '2020-01-01'), '2027-01-11', 'a day before the start is the start');
});

test('next: completed early, on the day and late; how many dates were passed over', () => {
  const t = task({ due: '2027-01-05', repeat: { unit: 'weeks', weekdays: ['tue', 'fri'] } });
  assert.deepEqual(R.next(t, '2027-01-02'), { due: '2027-01-08', skipped: 0 });
  assert.deepEqual(R.next(t, '2027-01-05'), { due: '2027-01-08', skipped: 0 });
  assert.deepEqual(R.next(t, '2027-01-07'), { due: '2027-01-08', skipped: 0 });
  assert.deepEqual(R.next(t, '2027-01-08'), { due: '2027-01-12', skipped: 1 }, 'done on a date of the pattern: that one is done');
  assert.deepEqual(R.next(t, '2027-01-20'), { due: '2027-01-22', skipped: 4 });
  const start = Date.now();
  assert.deepEqual(R.next(task({ due: '0001-01-01', repeat: {} }), '9999-12-30'), { due: '9999-12-31', skipped: 999 });
  assert.ok(Date.now() - start < 1000);
});

test('next: counted from the completion, whatever the due date; without a due date; not repeating; ended', () => {
  const from = (r, due = '2027-01-02') => task({ due, repeat: { from: 'done', ...r } });
  assert.deepEqual(R.next(from({ every: 10 }), '2027-01-12'), { due: '2027-01-22', skipped: 0 });
  assert.deepEqual(R.next(from({ every: 10 }), '2026-12-30'), { due: '2027-01-09', skipped: 0 });
  assert.deepEqual(R.next(from({ every: 10 }, null), '2027-01-12'), { due: '2027-01-22', skipped: 0 });
  assert.deepEqual(R.next(from({ unit: 'months' }), '2027-01-31'), { due: '2027-02-28', skipped: 0 });
  // a weekday or a day of the month is not used (REC-0001)
  assert.deepEqual(R.next(from({ unit: 'weeks', weekdays: ['mon'] }), '2027-01-06'), { due: '2027-01-13', skipped: 0 });
  assert.deepEqual(R.next(from({ unit: 'months', day: 31 }), '2027-01-06'), { due: '2027-02-06', skipped: 0 });
  assert.equal(R.next(from({ every: 10, until: '2027-01-21' }), '2027-01-12'), null);
  // it should count from the due date and there is none
  assert.deepEqual(R.next(task({ repeat: { unit: 'weeks', weekdays: ['mon'] } }), '2027-01-06'), { due: '2027-01-11', skipped: 0 });
  assert.equal(R.next(task({ due: '2027-01-02' }), '2027-01-02'), null);
});

// @relation(REC-0004, scope=function)
// @relation(REC-0002, scope=function)
test('complete: a repeating task goes to its next date in place, and the one given is not changed', () => {
  const t = task({
    due: '2027-03-26', due_time: '14:30', start: '2027-03-22', status: 'doing', assignee: '1', repeat: { unit: 'weeks' },
    checklist: [{ id: 'a', text: 'A', done: true }, { id: 'b', text: 'B', done: false }],
    reminders: [{ id: '1', before: 60, at: null }, { id: '2', before: null, at: '2027-03-25T09:00:00Z' }],
    completions: [{ at: '2027-03-19T10:00:00Z', by: '2', due: '2027-03-19' }],
  });
  const before = JSON.stringify(t), { task: n, next } = R.complete(t, '2027-03-26T15:00:00Z', '1', 'Europe/Lisbon');
  assert.equal(JSON.stringify(t), before);
  assert.deepEqual(next, { due: '2027-04-02', skipped: 0 });
  assert.deepEqual([n.due, n.due_time, n.start, n.status, n.done_at, n.done_by, n.assignee], ['2027-04-02', '14:30', '2027-03-29', 'todo', null, null, '1']);
  assert.deepEqual(n.checklist.map((x) => x.done), [false, false]);
  // the clock changed on 28 March: 09:00 in Lisbon stays 09:00
  assert.deepEqual(n.reminders, [{ id: '1', before: 60, at: null }, { id: '2', before: null, at: '2027-04-01T08:00:00Z' }]);
  assert.deepEqual(n.completions[1], { at: '2027-03-26T15:00:00Z', by: '1', due: '2027-03-26' });
  const { id, ...data } = n;
  assert.deepEqual(io.parseFile('tasks/items/t.toml', io.serialize('task', data)).problems, []);
});

// @relation(REC-0004, scope=function)
test('complete: a task that does not repeat, or whose last date this was, is done', () => {
  const once = R.complete(task({ due: '2027-01-05', checklist: [{ id: 'a', text: 'A', done: true }] }), '2027-01-05T10:00:00Z', null, 'UTC');
  assert.equal(once.next, null);
  assert.deepEqual([once.task.status, once.task.done_at, once.task.done_by, once.task.due, once.task.completions.length, once.task.checklist[0].done],
    ['done', '2027-01-05T10:00:00Z', null, '2027-01-05', 0, true]);
  const last = R.complete(task({ due: '2027-01-05', repeat: { until: '2027-01-05' } }), '2027-01-05T10:00:00Z', '1', 'UTC');
  assert.equal(last.next, null);
  assert.deepEqual([last.task.status, last.task.done_by, last.task.completions.length], ['done', '1', 1]);
  assert.ok(last.task.repeat);
});

// @relation(REC-0004, scope=function)
// @relation(STO-0016, scope=function)
test('complete: the day of the completion is the one of the organisation; a day of the month that a short month hides is written down', () => {
  const daily = task({ due: '2027-01-05', repeat: {} });
  assert.equal(R.complete(daily, '2027-01-05T23:30:00Z', null, 'Europe/Lisbon').task.due, '2027-01-06');
  assert.equal(R.complete(daily, '2027-01-05T23:30:00Z', null, 'Asia/Tokyo').task.due, '2027-01-07');
  let t = task({ due: '2027-01-31', repeat: { unit: 'months' } });
  const seen = [];
  for (const at of ['2027-01-31', '2027-02-28', '2027-03-31']) { t = R.complete(t, at + 'T10:00:00Z', null, 'UTC').task; seen.push(t.due); }
  assert.deepEqual(seen, ['2027-02-28', '2027-03-31', '2027-04-30']);
  assert.equal(t.repeat.day, 31);
  assert.equal(R.complete(task({ due: '2027-01-15', repeat: { unit: 'months' } }), '2027-01-15T10:00:00Z', null, 'UTC').task.repeat.day, null);
});

// @relation(REC-0004, scope=function)
test('complete: without a due date the start and the reminders move by the days to the new one, and the start is never after it', () => {
  const t = task({ start: '2027-01-01', repeat: { every: 7, from: 'done' }, reminders: [{ id: '1', before: null, at: '2027-01-02T09:00:00Z' }] });
  const n = R.complete(t, '2027-01-03T10:00:00Z', null, 'UTC').task;
  assert.deepEqual([n.start, n.due, n.reminders[0].at], ['2027-01-08', '2027-01-10', '2027-01-09T09:00:00Z']);
  assert.equal(R.complete(Object.assign({}, t, { start: '2027-06-01' }), '2027-01-03T10:00:00Z', null, 'UTC').task.start, '2027-01-10');
});
