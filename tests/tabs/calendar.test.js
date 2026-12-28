// The month and week of the calendar and the move to another day (domain/tasks/calendar.js).
// @relation(CAL-0001, scope=file)
// @relation(CAL-0002, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../app/js/domain/tasks/calendar.js');
const { model, task } = require('./example.js');

const NOW = '2027-01-05T12:00:00Z';
const m = model([]);
const dates = (weeks) => weeks.map((w) => w.map((d) => d.date));

test('a month from Monday, whole weeks, with the days around it', () => {
  const jan = C.month(m, '2027-01', [], NOW); // 1 January 2027 is a Friday
  assert.equal(jan.length, 5);
  assert.equal(jan[0][0].date, '2026-12-28');
  assert.equal(jan[4][6].date, '2027-01-31');
  assert.deepEqual(jan[0].map((d) => d.inMonth), [false, false, false, false, true, true, true]);
  assert.equal(jan.flat().filter((d) => d.today).length, 1);
  assert.equal(C.month(m, '2027-02', [], NOW).length, 4, 'February 2027 fills four weeks exactly');
  assert.equal(C.month(m, '2027-05', [], NOW).length, 6);
  assert.equal(C.month(m, '2028-02', [], NOW).flat().filter((d) => d.inMonth).length, 29);
});

test('the first and the last month a file can hold; not a month', () => {
  const first = C.month(m, '0001-01', [], NOW), last = C.month(m, '9999-12', [], NOW);
  assert.equal(first[0][0].date, '0001-01-01');
  assert.equal(last.flat().filter((d) => d.inMonth).length, 31);
  assert.deepEqual(last[last.length - 1].slice(-2).map((d) => d.date), [null, null]);
  for (const bad of ['2027-13', '2027', '', 'x', undefined]) assert.equal(C.month(m, bad, [], NOW), null);
  assert.equal(C.shift('2027-12', 1), '2028-01');
  assert.equal(C.shift('2027-01', -1), '2026-12');
  assert.equal(C.shift('9999-12', 1), '9999-12');
  assert.equal(C.shift('0001-01', -1), '0001-01');
});

test('tasks on their day: whole day first, then by time and priority; archived and undated left out', () => {
  const tasks = model([
    { id: 'late', due: '2027-01-05', due_time: '15:00' }, { id: 'urgent', due: '2027-01-05', priority: 'urgent' },
    { id: 'all', due: '2027-01-05' }, { id: 'early', due: '2027-01-05', due_time: '08:00', status: 'done' },
    { id: 'gone', due: '2027-01-05', archived: true }, { id: 'none' }
  ]).tasks;
  const week = C.week(m, '2027-01-07', tasks, NOW);
  assert.deepEqual(dates([week])[0], ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10']);
  assert.deepEqual(week[1].tasks.map((t) => t.id), ['urgent', 'all', 'early', 'late']);
  assert.equal(week.flatMap((d) => d.tasks).length, 4);
  assert.equal(C.week(m, '2027-02-30', tasks, NOW), null);
});

test('today is the day of the organisation', () => {
  const far = model([], { zone: 'Pacific/Kiritimati' });
  assert.equal(C.week(far, '2027-01-05', [], '2027-01-05T20:00:00Z').find((d) => d.today).date, '2027-01-06');
});

test('moving to another day: the due date, and a start that would be after it', () => {
  const t = task({ start: '2027-01-03', due: '2027-01-08' });
  assert.deepEqual(C.moveTo(t, '2027-01-10'), { due: '2027-01-10' });
  assert.deepEqual(C.moveTo(t, '2027-01-01'), { due: '2027-01-01', start: '2027-01-01' });
  assert.equal(C.moveTo(t, '2027-01-08'), null);
  assert.equal(C.moveTo(t, '2027-02-30'), null);
  assert.deepEqual(C.moveTo(task({}), '2027-01-01'), { due: '2027-01-01' });
});
