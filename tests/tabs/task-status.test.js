// Where a task stands at a moment, in the time zone of the organisation (domain/tasks/status.js).
// @relation(TSK-0006, scope=file)
// @relation(STO-0016, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../app/js/domain/tasks/status.js');
const { task, model } = require('./example.js');

const state = (fields, now, opts) => S.dueState(model([], opts), task(fields), now);

test('due today, overdue and upcoming, with and without a time, to the second', () => {
  const day = { due: '2027-01-08' }, time = { due: '2027-01-08', due_time: '14:30' };
  assert.equal(state(day, '2027-01-07T23:59:59Z'), 'upcoming');
  assert.equal(state(day, '2027-01-08T00:00:00Z'), 'today');
  assert.equal(state(day, '2027-01-08T23:59:59Z'), 'today', 'without a time the whole day counts, whatever the hour of the folder');
  assert.equal(state(day, '2027-01-09T00:00:00Z'), 'overdue');
  assert.equal(state(time, '2027-01-08T14:30:00Z'), 'today');
  assert.equal(state(time, '2027-01-08T14:30:01Z'), 'overdue');
  assert.equal(state(time, new Date('2027-01-08T00:00:00Z')), 'today', 'a Date is a moment too');
});

test('a task that is done, archived or without a due date is none of them', () => {
  for (const f of [{ status: 'done' }, { archived: true }, { due: null }, { due: null, due_time: '10:00' }]) assert.equal(state({ due: '2020-01-01', ...f }, '2027-01-01T00:00:00Z'), null);
  for (const status of ['todo', 'doing', 'waiting']) assert.equal(state({ due: '2020-01-01', status }, '2027-01-01T00:00:00Z'), 'overdue');
});

test('the day and the due time are those of the organisation, also at the edges of the world and when the clock changes', () => {
  const t = { due: '2027-07-08', due_time: '00:30' };
  assert.equal(state(t, '2027-07-07T23:29:00Z'), 'today', 'Lisbon in summer is an hour ahead');
  assert.equal(state(t, '2027-07-07T23:31:00Z'), 'overdue');
  assert.equal(state({ due: '2027-07-08' }, '2027-07-07T10:00:00Z', { zone: 'Pacific/Kiritimati' }), 'today');
  assert.equal(state({ due: '2027-07-08' }, '2027-07-09T11:59:59Z', { zone: 'Etc/GMT+12' }), 'today');
  const due = (day, time, zone) => S.dueMoment(model([], { zone }), task({ due: day, due_time: time }));
  assert.equal(due('2027-03-28', '01:30'), '2027-03-28T01:30:00Z', 'an hour that does not exist: as if the clock had not changed');
  assert.equal(due('2027-10-31', '01:30'), '2027-10-31T00:30:00Z', 'an hour that happens twice: the first');
  assert.equal(due('2027-01-08', '09:00', 'Asia/Kathmandu'), '2027-01-08T03:15:00Z');
  assert.equal(S.dueMoment(model([], { remind_at: '08:15' }), task({ due: '2027-01-08' })), '2027-01-08T08:15:00Z');
  assert.equal(due(null, '09:00'), null);
  assert.equal(due('0001-01-01', '00:00', 'Asia/Tokyo'), null, 'a moment no file can hold');
});

// @relation(ALR-0001, scope=function)
test('some days before is the same clock time, some hours before is so many hours', () => {
  const m = model([]);
  // the clock goes forward on 28 March 2027 at 01:00
  assert.equal(S.momentBefore(m, '2027-03-28', '09:00', 1440), '2027-03-27T09:00:00Z');
  assert.equal(S.momentBefore(m, '2027-03-28', '09:00', 1439), '2027-03-27T08:01:00Z');
  assert.equal(S.momentBefore(m, '2027-03-29', '09:00', 2 * 1440 + 60), '2027-03-27T08:00:00Z');
  assert.equal(S.momentBefore(m, '2027-01-08', '00:00', 1), '2027-01-07T23:59:00Z');
  assert.equal(S.momentBefore(m, '2027-01-08', '09:00', 525600), '2026-01-08T09:00:00Z');
});

// @relation(ALR-0003, scope=function)
test('whose a task is: mine and of nobody, only mine, everybody\'s; nobody chosen; a person who does not exist', () => {
  const m = model([], { people: ['1', '2'] }), of = (whose, person = '1') => ['1', '2', null, 'gone'].map((assignee) => S.concerns(m, task({ assignee }), person, whose));
  assert.deepEqual(of('mine'), [true, false, true, true]);
  assert.deepEqual(of(undefined), [true, false, true, true]);
  assert.deepEqual(of('assigned'), [true, false, false, false]);
  assert.deepEqual(of('all'), [true, true, true, true]);
  assert.deepEqual(of('mine', null), [true, true, true, true]);
});

// @relation(UI-0031, scope=function)
test('counts: overdue and due today, of the person and of nobody; done, archived, undated and later ones are not', () => {
  const now = '2027-01-08T10:00:00Z';
  assert.deepEqual(S.counts(model([]), null, now), { overdue: 0, today: 0 });
  const m = model([{ id: 'a', due: '2027-01-07', assignee: '1' }, { id: 'b', due: '2027-01-08' }, { id: 'c', due: '2027-01-08', due_time: '09:59', assignee: '2' },
    { id: 'd', due: '2027-01-09' }, { id: 'e' }, { id: 'f', due: '2027-01-07', status: 'done' }, { id: 'g', due: '2027-01-07', archived: true },
    { id: 'h', due: '2027-01-08', assignee: 'gone' }], { people: ['1', '2'] });
  assert.deepEqual(S.counts(m, null, now), { overdue: 2, today: 2 });
  assert.deepEqual(S.counts(m, '1', now), { overdue: 1, today: 2 });
  assert.deepEqual(S.counts(m, '2', now), { overdue: 1, today: 2 });
});
