// The borders the oracle's inputs don't reach: nothing, one, a value on the limit, names of object members.
// @relation(STO-0017, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const workflow = require('../app/js/domain/workflow.js');
const gantt = require('../app/js/domain/tender-gantt.js');
const forecast = require('../app/js/domain/forecast.js');
const byYear = require('../app/js/domain/by-year.js');
const map = require('../app/js/domain/workflow-map.js');
const todos = require('../app/js/domain/todos.js');
const sorting = require('../app/js/domain/list-sorting.js');
const events = require('../app/js/domain/journal-events.js');

test('a phase finished on its planned day is on time, not late (TND-0015)', () => {
  const chart = gantt.build({ go: [null, '2026-01-01'], start: ['2026-02-01', '2026-02-01'] }, '2026-03-01', false);
  assert.deepEqual(chart.facts.find((f) => f.label === 'Deviation'), { label: 'Deviation', value: 'on time', kind: 'ok' });
  assert.equal(chart.rows[0].slip_text, '');
});

test('names of object members are not states, phases or columns', () => {
  for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.deepEqual(workflow.next_states(name), []);
    assert.equal(workflow.can_move(name, 'go'), false);
    assert.equal(workflow.phase_left_by(name), null);
    assert.deepEqual(sorting.parse_sort(name), []);
  }
  assert.equal(forecast.phase_rows({}, '2026-01-01'), null);
  assert.equal(gantt.build({}, '2026-01-01', false), null);
  assert.equal(forecast.forecast_end({}, '2026-01-01'), null);
  assert.equal(map.build({ constructor: 3 }).nodes.length, 13);
});

test('nothing gives nothing, and the inputs are not changed', () => {
  assert.deepEqual(byYear.by_year([]), { groups: [], total: 0, count: 0 });
  assert.deepEqual(todos.sort_rows([], todos.DEFAULT), []);
  assert.deepEqual(sorting.headers('', [])[1], null);
  const rows = [{ due: '2026-02-01' }, { due: null }, { due: '2026-01-01' }];
  const sorted = todos.sort_rows(rows, [['due', false]]);
  assert.deepEqual(sorted.map((r) => r.due), ['2026-01-01', '2026-02-01', null]);
  assert.equal(rows[0].due, '2026-02-01', 'the list given is left as it was');
  const keys = [['date', false]];
  sorting.set_direction(keys, 'date', true);
  assert.deepEqual(keys, [['date', false]]);
});

test('a description of 300 characters counts emoji as one, as the original (CTR-0028)', () => {
  const change = { date: '2026-01-01', time: '10:00', author: '', text: '😀'.repeat(300) };
  assert.equal(events.clean({ at: '2026-01-01T10:00:00Z' }, change, 'Europe/Lisbon')[2].length, 600);
  assert.throws(() => events.clean({}, Object.assign({}, change, { text: change.text + 'a' }), 'Europe/Lisbon'), /at most 300/);
});

test('a hostile query string is kept in the links, encoded', () => {
  const [columns] = sorting.headers('q=%3Cscript%3E&q=a&bad=%E0%A4%A', []);
  assert.equal(columns[0].href, '?q=%3Cscript%3E&q=a&bad=%25E0%25A4%25A&sort=number');
});

const D = require('../app/js/domain/days.js');
const F = require('../app/js/domain/formats.js');

test('days before 1970, years below 100 and past 9999, as the file reader allows them (security review M3a)', () => {
  assert.equal(F.weekdayDayMonth('1960-01-01'), 'Sex 01/01');
  assert.equal(F.week('1960-01-01'), 53);
  assert.equal(D.add('0050-01-01', 0), '0050-01-01');
  assert.equal(D.add('0001-01-01', 31), '0001-02-01');
  assert.equal(D.make(99, 12, 31), '0099-12-31');
  assert.equal(D.add('9999-12-31', 1), '9999-12-31', 'held at the last day, not a six-digit year');
  assert.equal(D.add('0001-01-01', -1), '0001-01-01');
  const far = forecast.forecast_end({ go: [null, '2026-01-01'], start: ['2026-02-01', null], reqs: ['9999-12-31', null],
    ismn: ['9999-12-31', null] }, '2026-03-01');
  assert.equal(far, '9999-12-31');
});

// The axis of the workflow Gantt near the last day a file holds: its months once went past 9999-12 as "10000-01-01",
// which is before "9999-12-31" as text, and the page never finished drawing (M6c). The original fails there
// (OverflowError). Run in a child process, so that a loop fails the test instead of stopping the suite.
// @relation(TND-0015, scope=function)
test('the workflow Gantt of a tender whose dates reach the year 9999, or start in the year 1, is drawn and ends (M6c)', () => {
  const { spawnSync } = require('node:child_process');
  const script = "const G = require(" + JSON.stringify(require.resolve('../app/js/domain/tender-gantt.js')) + ");" +
    "const a = G.build({ go: [null, '9999-12-01'], start: ['9999-12-31', null] }, '2026-06-01', true);" +
    "const b = G.build({ go: [null, '0001-01-02'], start: ['0001-01-05', null], handover: ['9999-12-31', '9999-12-31'] }, '2026-06-01', false);" +
    "process.stdout.write(JSON.stringify([a.ticks, b.ticks.length, a.t0, b.t0]));";
  const run = spawnSync(process.execPath, ['-e', script], { timeout: 10000, encoding: 'utf8' });
  assert.equal(run.signal, null, 'the axis must end');
  assert.equal(run.status, 0, run.stderr);
  const [ticks, n, t0a, t0b] = JSON.parse(run.stdout);
  // the axis runs from before today (2026) to the end of the year 9999, a label every two years at most
  assert.ok(ticks.every((t) => t.left >= 0 && t.left <= 100 && /^\d{1,4}$/.test(t.label)), 'every tick is a year on the axis');
  assert.match(ticks.at(-1).label, /^999[89]$/);
  assert.ok(n > 0 && n <= 5000, String(n));
  assert.equal(t0b, '0001-01-01');
  assert.equal(t0a, '1866-12-11');
});

test('a change of state with an impossible or far date is refused with a message, never a RangeError (security review M3a)', () => {
  const event = { at: '2026-01-01T10:00:00Z' };
  const change = (date) => ({ date, time: '10:00', author: '', text: 'x' });
  for (const date of ['275760-09-13', '2026-02-30', '2026-1-1', 'tomorrow']) {
    assert.throws(() => events.clean(event, change(date), 'Europe/Lisbon'), { name: 'JournalError', message: 'The entry needs a date.' }, date);
  }
  assert.equal(events.clean(event, change('0002-01-01'), 'Europe/Lisbon')[0].slice(0, 4), '0002');
  assert.equal(events.clean(event, change('9999-12-31'), 'Europe/Lisbon')[0].slice(0, 4), '9999');
});

test('a half of a character in the query is written as the replacement character; an unknown state has no name (security review M3a)', () => {
  assert.equal(sorting.headers('a=\uD800', [])[0][0].href, '?a=%EF%BF%BD&sort=number');
  assert.equal(workflow.label('constructor'), '');
  assert.equal(workflow.label('nope'), '');
});

test('a supplier\'s list leaves out the planned contracts: no number, blank, or a generated one (CTR-0029, CTR-0002)', () => {
  const c = (number, value) => ({ number, value, starts_on: '2026-01-01' });
  const all = [c('12/2026', 100), c('', 1), c('  ', 2), c(undefined, 3), c('ctr-2026-001', 4), c('CTR-2026-002', 5)];
  const won = byYear.by_year(all, false);
  assert.deepEqual([won.count, won.total], [1, 100]);
  assert.equal(byYear.by_year(all).count, 6);
  assert.equal(byYear.by_year([{ number: 'x', value: null, contract_date: null }]).groups[0].year, null);
});
