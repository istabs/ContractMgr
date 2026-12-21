// The ports of M3a against what the original returns (tests/vectors, written by tools/oracle).
// Vectors hold amounts as decimal text and records as {$model, pk}; the adapters below translate them.
// @relation(STO-0017, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const U = require('../app/js/util.js');
const workflow = require('../app/js/domain/workflow.js');
const replanning = require('../app/js/domain/replanning.js');
const forecast = require('../app/js/domain/forecast.js');
const gantt = require('../app/js/domain/tender-gantt.js');
const byYear = require('../app/js/domain/by-year.js');
const map = require('../app/js/domain/workflow-map.js');
const todos = require('../app/js/domain/todos.js');
const events = require('../app/js/domain/journal-events.js');
const sorting = require('../app/js/domain/list-sorting.js');

const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vectors', name + '.json'), 'utf8'));
const TZ = 'Europe/Lisbon';
const plain = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v));

// Runs every case of `fn`; a case with an error must throw with that message.
function each(cases, run, where) {
  assert.ok(cases.length > 0, where);
  cases.forEach((c, i) => {
    const label = `${where} #${i} ${JSON.stringify(c.args).slice(0, 200)}`;
    if (c.error) assert.throws(() => run(c), (e) => e.message === c.error.message, label);
    else assert.deepStrictEqual(plain(run(c)), c.result, label);
  });
}
const call = (fn) => (c) => fn(...structuredClone(c.args));

test('workflow: states, moves and phases as tenders/workflow.py', () => {
  const v = read('workflow');
  for (const name of ['STATES', 'CLOSED', 'INITIAL_STATE', 'PHASES', 'STATE_PHASE']) assert.deepStrictEqual(plain(workflow[name]), v.constants[name], name);
  for (const [fn, cases] of Object.entries(v.cases)) each(cases, call(workflow[fn]), fn);
});

test('replanning: push, squeeze and the changes as tenders/replanning.py', () => {
  const v = read('replanning');
  for (const [fn, cases] of Object.entries(v.cases)) each(cases, call(replanning[fn]), fn);
});

// @relation(TND-0022, scope=function)
test('forecast: phase rows and the forecast end as tenders/forecast.py', () => {
  const v = read('forecast');
  assert.deepStrictEqual(forecast.CHART_PHASES, v.constants.CHART_PHASES);
  each(v.cases.phase_rows, call(forecast.phase_rows), 'phase_rows');
  each(v.cases.forecast_end, call(forecast.forecast_end), 'forecast_end');
  each(v.cases.replay, (c) => {
    const [rows, today] = structuredClone(c.args);
    const end = forecast.replay(rows, today);
    return { end, rows };
  }, 'replay');
});

test('the workflow Gantt of a tender as tenders/gantt.py, numbers and texts', () => {
  const v = read('tender-gantt');
  for (const name of ['TICK_STEPS', 'MIN_TICK_PX', 'NOMINAL_WIDTH_PX', 'PAD_BEFORE', 'PAD_AFTER', 'PAD_AFTER_EDITING', 'MONTHS', 'STATUS_TEXT']) {
    assert.deepStrictEqual(plain(gantt[name]), v.constants[name], name);
  }
  each(v.cases.build, call(gantt.build), 'build');
});

// @relation(WFL-0002, scope=function)
test('the workflow map as dashboard/workflow_map.py, geometry included', () => {
  each(read('dashboard-rules').cases.workflow_map, call(map.build), 'workflow_map');
});

test('contracts by year as contracts/by_year.py (the price chart comes with M3b)', () => {
  const v = read('by-year');
  const contracts = (tenant) => new Map(v.constants['contracts of ' + tenant].map((c) =>
    [c.id, Object.assign({}, c, { value: c.value === null ? null : U.centsOf(c.value) })]));
  const tenants = { exemplo: contracts('exemplo'), oracle: contracts('oracle') };
  for (const [kind, includePlanned] of [['supplier', false], ['scope', true]]) {
    for (const c of v.cases[kind]) {
      if (c.error) continue; // the original's chart divides by zero there; the grouping itself is not recorded
      const [tenant] = c.args;
      // the rows are those of the recorded groups: the original's querysets choose them, the port orders and sums
      const picked = c.result.won.groups.flatMap((g) => g.rows).map((r) => tenants[tenant].get(r.pk));
      const got = byYear.by_year(picked.slice().reverse(), includePlanned);
      const want = c.result.won;
      assert.equal(got.count, want.count, kind + ' ' + c.args);
      assert.equal(got.total, U.centsOf(want.total), kind + ' total ' + c.args);
      assert.deepStrictEqual(got.groups.map((g) => [g.year, g.total]), want.groups.map((g) => [g.year, U.centsOf(g.total)]), kind + ' ' + c.args);
      // inside a year the order is by start, date and number; rows that tie may come out either way
      const keys = (rows) => rows.map((r) => [r.starts_on || r.contract_date || '', r.number]);
      assert.deepStrictEqual(got.groups.map((g) => g.rows.map((r) => r.id).sort((x, y) => x - y)),
        want.groups.map((g) => g.rows.map((r) => r.pk).sort((x, y) => x - y)), kind + ' rows ' + c.args);
      assert.deepStrictEqual(got.groups.map((g) => keys(g.rows)), want.groups.map((g) => keys(g.rows.map((r) => tenants[tenant].get(r.pk)))),
        kind + ' order ' + c.args);
    }
  }
});

test('todo status and the sort of the todo list', () => {
  const j = read('journal');
  each(j.cases.status, call(todos.status), 'status');
  const v = read('todo-sorting');
  assert.deepStrictEqual(todos.COLUMNS, v.constants.COLUMNS);
  assert.deepStrictEqual(todos.DEFAULT, v.constants.DEFAULT);
  assert.deepStrictEqual(todos.STATUS_RANK, v.constants.STATUS_RANK);
  each(v.cases.sort_rows, (c) => {
    const [rows, keys] = structuredClone(c.args);
    return todos.sort_rows(rows, keys).map((r) => r.id);
  }, 'sort_rows');
});

test('a change of state being edited as contracts/journal_events.py', () => {
  each(read('journal').cases.clean, (c) => {
    const change = structuredClone(c.kwargs);
    return events.clean(c.args[0], change, TZ);
  }, 'clean');
});

test('reading and changing the sort of a table as contracts/sorting.py', () => {
  const v = read('list-sorting');
  for (const name of ['MAX_KEYS', 'COLUMNS', 'NUMERIC', 'SUPPLIER_COLUMNS', 'PERSON_COLUMNS', 'TITLE_COLUMNS', 'LOOKUP_NUMERIC', 'TENDER_COLUMNS', 'TENDER_NUMERIC']) {
    const got = plain(sorting[name]), want = v.constants[name];
    if (Array.isArray(want)) assert.deepStrictEqual(got.slice().sort(), want.slice().sort(), name);
    else assert.deepStrictEqual(got, want, name);
  }
  for (const [fn, cases] of Object.entries(v.cases)) each(cases, call(sorting[fn]), fn);
});
