// The example's dates moved to today (the demonstration).
// @relation(STO-0046, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const DD = require('../../app/js/domain/tasks/demo-dates.js');
const S = require('../../app/js/domain/tasks/status.js');
const io = require('../../app/js/toml-io.js');
const M = require('../../app/js/model.js');
const { texts } = require('./example.js');

const model = (f) => M.build(Object.keys(f).map((p) => io.parseFile(p, f[p])));

test('on any day of two years there is something overdue, due today and to come, and no problem', () => {
  for (let i = 0; i < 800; i++) {
    const now = new Date(Date.UTC(2026, 0, 1 + i, 11)), m = model(DD.shift(texts(), now));
    assert.deepEqual(m.problems, [], now.toISOString());
    assert.deepEqual(S.counts(m, '1', now), { overdue: 2, today: 1 }, now.toISOString());
    assert.ok(m.tasks.some((t) => S.dueState(m, t, now) === 'upcoming'));
  }
});

test('the days move by one number, the clock times stay, a repetition follows', () => {
  const given = texts(), before = JSON.stringify(given), f = DD.shift(given, '2027-07-10T12:00:00Z'); // 185 days on, a Saturday
  assert.equal(JSON.stringify(given), before, 'what is given is not changed');
  const m = model(f), t = (id) => m.task.get(id);
  assert.deepEqual([t('1').start, t('1').due, t('1').due_time], ['2027-07-08', '2027-07-12', '14:30']);
  assert.equal(t('1').reminders.find((r) => r.at).at, '2027-07-09T08:00:00Z', 'nine o\'clock in Lisbon, in summer');
  assert.deepEqual([t('3').due, t('3').repeat.day, t('3').repeat.until], ['2027-08-04', 4, '2028-07-03']);
  assert.deepEqual([t('4').due, t('4').repeat.weekdays], ['2027-07-09', ['mon', 'fri']]);
  assert.equal(t('5').repeat.day, null, 'counted from the completion: no day');
});

test('the same day changes nothing; no settings, a file not understood, a file of nobody', () => {
  const same = texts();
  assert.deepEqual(DD.shift(same, DD.DAY + 'T12:00:00Z'), same);
  assert.deepEqual(DD.shift({}, '2027-02-01T00:00:00Z'), {});
  const partly = 'schema = 1\ntitle = "a"\ndue = 2027-01-06\nbogus = 1\n';
  assert.equal(DD.shift({ 'tasks/items/1.toml': partly }, '2027-01-08T00:00:00Z')['tasks/items/1.toml'], partly, 'what is not understood is not dropped');
  const out = DD.shift({ 'tasks/items/1.toml': 'not toml', 'notes.txt': 'x', 'tasks/items/2.toml': 'schema = 1\ntitle = "a"\ndue = 2027-01-06\n' }, '2027-01-08T00:00:00Z');
  assert.equal(out['tasks/items/1.toml'], 'not toml');
  assert.equal(out['notes.txt'], 'x');
  assert.match(out['tasks/items/2.toml'], /^due = 2027-01-08$/m);
});
