// The vectors written by the oracle (tools/oracle/oracle.py) from the original's Python: the ports of M3 and M8 are
// tested against them. This test checks that they are complete and well formed, without Python.
// @relation(STO-0017, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, 'vectors');
const ORACLE = ['workflow', 'replanning', 'forecast', 'tender-gantt', 'execution', 'money', 'journal', 'todo-sorting', 'list-sorting',
  'richtext', 'dashboard-rules', 'names', 'journal-links', 'reports', 'list-orders', 'by-year', 'reports-synthetic'];
const read = (name) => JSON.parse(fs.readFileSync(path.join(DIR, name + '.json'), 'utf8'));

test('the oracle wrote every file of vectors, for the same day', () => {
  for (const name of ORACLE) {
    const v = read(name);
    assert.equal(v.generated_by, 'tools/oracle/oracle.py', name);
    assert.equal(v.today, '2026-12-10', name);
    assert.ok(v.module && typeof v.note === 'string', name);
    assert.ok(Object.keys(v.cases).length > 0, name + ' has no cases');
  }
});

test('every case has its arguments and either a result or an error with a message', () => {
  for (const name of ORACLE) {
    for (const [fn, cases] of Object.entries(read(name).cases)) {
      assert.ok(cases.length > 0, `${name} ${fn}`);
      for (const c of cases) {
        assert.ok(Array.isArray(c.args), `${name} ${fn}: args`);
        assert.notEqual('result' in c, 'error' in c, `${name} ${fn}: a result or an error`);
        if (c.error) assert.ok(c.error.type && typeof c.error.message === 'string', `${name} ${fn}: the error`);
      }
    }
  }
});

test('the vectors reach the branches that matter: errors, every state, the border amounts, both collations', () => {
  const states = read('workflow').cases.next_states.map((c) => c.args[0]);
  assert.equal(states.length, 16, '13 states, the empty one, an unknown one and one in capitals');
  const money = read('money').cases.parse_euro;
  assert.ok(money.some((c) => c.error && c.error.message === 'At most two decimals.'));
  assert.ok(money.some((c) => c.error && c.error.message === 'That value is too large.'));
  assert.ok(money.some((c) => c.result === '999999999999.99'));
  const push = read('replanning').cases.push;
  assert.ok(push.some((c) => c.error) && push.some((c) => c.result));
  const holidays = read('execution').cases.holidays;
  assert.deepEqual([holidays[0].args[0], holidays.at(-1).args[0]], [1990, 2100]);
  const names = read('names');
  assert.deepEqual(names.constants.database_collation, ['en_US.UTF-8', 'c']);
  assert.notDeepEqual(names.cases.icu_lower[0].result, names.cases.database[0].result);
  const reports = read('reports').cases;
  for (const fn of ['overview', 'gantt', 'budget', 'fulfilment', 'priority', 'todo_rows', 'workflow_map', 'durations', 'activity']) {
    assert.ok(reports[fn].every((c) => 'result' in c), fn + ' ran without an error');
  }
});

test('the vectors hold no data of a person: they are made from the fixture and from synthetic records only', () => {
  const fixture = fs.readFileSync(path.join(__dirname, '..', 'tools', 'oracle', 'fixture.json'), 'utf8');
  const slugs = new Set(JSON.parse(fixture).filter((r) => r.model === 'tenants.tenant').map((r) => r.fields.slug));
  assert.deepEqual([...slugs], ['exemplo']);
  for (const name of ['reports', 'journal-links', 'by-year', 'reports-synthetic']) {
    const text = fs.readFileSync(path.join(DIR, name + '.json'), 'utf8');
    for (const slug of text.matchAll(/\/t\/([a-z0-9-]+)\//g)) assert.ok(['exemplo', 'oracle', 'synthetic'].includes(slug[1]), name + ': ' + slug[0]);
  }
  // the dump of the synthetic tenant of the reports (M8a) holds that tenant only, made by the oracle's generator
  const dump = JSON.parse(fs.readFileSync(path.join(DIR, 'reports-synthetic-dump.json'), 'utf8'));
  assert.deepEqual(dump.filter((r) => r.model === 'tenants.tenant').map((r) => r.fields.slug), ['synthetic']);
  assert.ok(!dump.some((r) => r.model === 'auth.user' || r.model === 'tenants.membership'));
});
