// The report builders (app/js/domain/reports/, M8a) at the borders the oracle's data sets do not reach, over folders in
// memory: nothing, one record, archived records, references to records that do not exist or can't be read, days at
// the limits of what a file holds, a "today" before and after everything, the largest amount, text written by hand to
// break things, and a folder of thousands of records (each builder timed).
// @relation(STO-0017, scope=file)
// @relation(DSH-0001, scope=file)
// @relation(GNT-0001, scope=file)
// @relation(BUD-0001, scope=file)
// @relation(PRI-0001, scope=file)
// @relation(DUR-0001, scope=file)
// @relation(ACT-0001, scope=file)
// @relation(ACT-0002, scope=file)
// @relation(WFL-0001, scope=file)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../app/js/model.js');
const io = require('../app/js/toml-io.js');
const D = require('../app/js/domain/days.js');
const TD = require('../app/js/services/todos.js');
const { files } = require('./example.js');
const R = {
  dashboard: require('../app/js/domain/reports/dashboard.js'), gantt: require('../app/js/domain/reports/gantt.js'),
  budget: require('../app/js/domain/reports/budget.js'), priority: require('../app/js/domain/reports/priority.js'),
  durations: require('../app/js/domain/reports/durations.js'), activity: require('../app/js/domain/reports/activity.js'),
  workflow: require('../app/js/domain/reports/workflow.js')
};

const q = (s) => JSON.stringify(s);
const model = (texts) => M.build(Object.entries(texts).map(([p, t]) => io.parseFile(p, t)));
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Every builder as the pages will call them, on `today`
function everything(m, today, user) {
  const out = {
    overview: R.dashboard.overview(m, today), gantt: R.gantt.build(m, today),
    budget: R.budget.build(m, today, null), fulfilment: R.budget.build(m, today, null, 'tracking'), priority: R.priority.build(m, today, null),
    durations: R.durations.build(m, null), workflow: R.workflow.build(m), users: R.activity.users(m), todos: TD.todo_rows(m, today, 'all')
  };
  out.activity = Object.keys(R.activity.PERIODS).map((key) => R.activity.build(m, today, user === undefined ? out.users[0] || '' : user, key,
    { from: '2020-01-01', to: '2030-12-31' }));
  return out;
}
// every day the reports give is a day a file can hold
function days(value, where = '') {
  if (typeof value === 'string' && /^\d{4,}-\d{2}-\d{2}$/.test(value)) assert.ok(DAY.test(value) && value >= '0001-01-01', where + ' ' + value);
  else if (Array.isArray(value)) value.forEach((v, i) => days(v, where + '[' + i + ']'));
  else if (value && typeof value === 'object' && !value.schema) for (const [k, v] of Object.entries(value)) if (!['contract', 'tender'].includes(k)) days(v, where + '.' + k);
}

test('an empty folder: every report is empty, with the defaults of the original', () => {
  const m = model({});
  for (const today of ['2026-12-10', '1990-01-01', '2100-12-31']) {
    const all = everything(m, today, '');
    const o = all.overview;
    assert.equal(o.funnel.length, 10);
    assert.ok(o.funnel.every((s) => s.count === 0 && s.height === 4));
    assert.deepEqual([o.live_count, o.live_value, o.active_count, o.ending_total, o.ending_more, o.at_risk.length], [0, 0, 0, 0, 0, 0]);
    assert.deepEqual(all.gantt, { today, scopes: [], contracts: [], tenders: [] });
    const next = D.year(today) + 1;
    assert.deepEqual([all.budget.year, all.budget.years, all.budget.contracts, all.budget.unplanned], [next, [next], [], []]);
    assert.deepEqual([all.fulfilment.year, all.fulfilment.years], [D.year(today), []]);
    assert.deepEqual([all.priority.year, all.priority.items, all.priority.awarded], [next, [], []]);
    assert.deepEqual(all.durations, { buttons: [], type: null });
    assert.deepEqual([all.workflow.total, R.workflow.counts(m)], [0, {}]);
    assert.ok(all.workflow.diagram.nodes.every((n) => n.count === 0));
    assert.deepEqual(all.users, []);
    assert.equal(R.activity.default_user([], 'csa'), '');
    assert.deepEqual(all.todos, []);
    assert.deepEqual(TD.counts(m, today), [0, 0]);
    for (const a of all.activity) {
      assert.deepEqual(a.summary, { tenders: 0, entries: 0, changes: 0, contracts: 0, contract_entries: 0, total_entries: 0 });
      assert.ok(a.bars.length > 0 && a.bars.every((b) => b.value === 0 && b.width === 0));
    }
  }
});

test('one record of each kind, with nothing filled in: shown with the original\'s fallbacks', () => {
  const m = model({ 'contracts/7.toml': 'schema = 1\n', 'tenders/5.toml': 'schema = 1\nstate = "lead"\n', 'tender-types.toml': 'schema = 1\n[[types]]\nid = "1"\ncode = "X"\n' });
  const today = '2026-12-10';
  const g = R.gantt.build(m, today);
  assert.deepEqual(g.contracts.map((c) => [c.id, c.nr, c.text, c.title, c.kind, c.start]), [['7', '#7', '#7', 'Contract #7\nNo dates', 'run', null]]);
  assert.deepEqual(g.tenders.map((t) => [t.ref, t.title, t.kind, t.start]), [['#5', '#5\nState: Lead\nNo dates', 'run', null]]);
  const o = R.dashboard.overview(m, today);
  assert.deepEqual([o.lead_count, o.active_count, o.live_count], [1, 0, 0]);
  assert.deepEqual(R.budget.build(m, today, null).unplanned, []);
  const p = R.priority.build(m, today, null);
  assert.deepEqual(p.items.map((i) => [i.name, i.aka, i.need, i.value, i.go_by, i.scenario.est.proj]), [['#5', 'Tender 5', null, 0, null, null]]);
  const d = R.durations.build(m, null);
  assert.deepEqual([d.type.code, d.type.count, d.type.months, d.type.months_in_days, d.bars.length], ['X', 0, null, null, 2]);
  assert.deepEqual(d.summary.map((s) => [s.estimated, s.verified]), [[null, null], [null, null], [null, null]]);
  assert.deepEqual(R.workflow.counts(m), { lead: 1 });
});

test('archived records: out of the funnel, of the contracts in force, of the priority map and of the idle lists; in the Gantt, marked', () => {
  const m = model({
    'people.toml': 'schema = 1\n[[people]]\nid = "1"\nref = "CSA"\n',
    'contracts/1.toml': 'schema = 1\nnumber = "1/A"\nvalue = "100.00"\nstarts_on = 2026-01-01\nends_on = 2027-01-01\narchived = true\nmanager = "1"\ntender = "1"\n',
    'tenders/1.toml': 'schema = 1\nstate = "go"\narchived = true\nfocal_np = "1"\n'
  });
  const today = '2026-12-10';
  const o = R.dashboard.overview(m, today);
  assert.deepEqual([o.active_count, o.live_count, o.live_value], [0, 0, 0]);
  const g = R.gantt.build(m, today);
  assert.deepEqual([g.contracts[0].archived, g.tenders[0].archived, g.tenders[0].contracts], [true, true, ['1']]);
  assert.deepEqual(R.priority.build(m, today, null).items, []);
  assert.deepEqual(R.workflow.counts(m), {});
  const a = R.activity.build(m, today, 'CSA', 'last7', {});
  assert.deepEqual([a.idle_count, a.contract_idle_count], [0, 0]);
  assert.deepEqual(R.activity.users(m), ['CSA']);
});

test('references to records that do not exist, and a file that could not be read, are read as no reference', () => {
  const m = model({
    'scopes.toml': 'schema = 1\n[[scopes]]\nid = "1"\nname = "A"\n',
    'people.toml': 'schema = 1\n[[people]]\nid = "1"\nref = "CSA"\n',
    'contracts/1.toml': 'schema = 1\nnumber = "1/A"\nscope = "zz"\nsupplier = "zz"\nmanager = "zz"\ntender = "9"\ninherits = ["zz", "2"]\n' +
      'value = "10.00"\nstarts_on = 2026-01-01\nends_on = 2026-12-31\n[[charges]]\nkey = "2027"\nplan = "5.00"\n' +
      '[[journal]]\nid = "1"\ndate = 2026-12-09\nauthor = "zz"\nauthor_name = "Old"\ndescription = "x"\n',
    'contracts/2.toml': 'schema = 1\nnumber = "2/A"\nscope = "1"\ntender = "9"\nstarts_on = 2027-01-01\n',
    'tenders/1.toml': 'schema = 1\nstate = "go"\nscope = "zz"\ntender_type = "zz"\nfocal_np = "zz"\n' +
      '[[journal]]\nid = "1"\ndate = 2026-12-09\nauthor = "1"\ndescription = "y"\nalso = ["zz"]\n',
    'tenders/9.toml': 'schema = 1\nstate = "go"\nthis is not toml'
  });
  assert.ok(m.unread.has('tenders/9.toml'));
  const today = '2026-12-10';
  const all = everything(m, today, 'Old');
  const row = all.overview.ending.find((r) => r.pk === '1');
  assert.deepEqual([row.scope_id, row.scope, row.tender_id], [null, '', null]);
  const gc = all.gantt.contracts.find((c) => c.id === '1');
  assert.deepEqual([gc.scope, gc.tender, gc.inherits, gc.title.includes('Supplier')], [null, null, ['2'], false]);
  assert.deepEqual(all.gantt.scopes.map((s) => s.id), ['1']);
  assert.deepEqual(all.gantt.tenders[0].scope, null);
  assert.deepEqual(all.budget.contracts.map((c) => [c.id, c.supplier, c.levels]), [['1', '', [{ key: 'none', name: 'No scope' }]]]);
  assert.deepEqual(all.priority.items.map((i) => [i.id, i.ccp, i.owner, i.contracts]), [['1', '', '', []]]);
  assert.deepEqual(all.users, ['CSA', 'Old']);
  const week = R.activity.build(m, today, 'old', 'last7', {});
  assert.deepEqual([week.summary.contract_entries, week.contracts[0].detail], [1, '']);
  assert.deepEqual(R.activity.build(m, today, 'csa', 'last7', {}).tenders.map((t) => t.tender.id), ['1'], 'an entry whose other tender does not exist counts once');
});

test('days at the limits of a file and a "today" at either end: every builder gives a result and only days a file can hold', () => {
  const m = model({
    'scopes.toml': 'schema = 1\n[[scopes]]\nid = "1"\nname = "A"\n',
    'tender-types.toml': 'schema = 1\n[[types]]\nid = "1"\ncode = "T"\ndays_total = 30000\nphase_offsets = { go = 0, start = 2147483647 }\n',
    'people.toml': 'schema = 1\n[[people]]\nid = "1"\nref = "CSA"\n',
    'contracts/1.toml': 'schema = 1\nnumber = "1"\nscope = "1"\ntender = "1"\nvalue = "1.00"\ncontract_date = 0001-01-01\nstarts_on = 0001-01-01\nends_on = 9999-12-31\n' +
      'real_starts_on = 9999-12-31\n[[charges]]\nkey = "9999-M12-e"\nplan = "1.00"\n[[charges]]\nkey = "0001"\nreal = "1.00"\n' +
      '[[journal]]\nid = "1"\ndate = 9999-12-31\nauthor = "1"\ndescription = "x"\nkind = "todo"\ndue = 0001-01-01\n',
    'contracts/2.toml': 'schema = 1\nnumber = "2"\nscope = "1"\nstarts_on = 9999-12-31\nends_on = 9999-12-31\n',
    'contracts/3.toml': 'schema = 1\nnumber = "3"\nscope = "1"\ntender = "2"\nstarts_on = 9999-12-01\nends_on = 9999-12-31\n',
    'tenders/1.toml': 'schema = 1\nstate = "tramitacao"\ntender_type = "1"\nfocal_np = "1"\nstate_due = 9999-12-31\n[phases]\ngo = { real_on = 0001-01-01 }\n' +
      'contr = { due_on = 9999-12-31 }\n[[events]]\nid = "1"\nat = 9999-12-31T23:59:59Z\nfrom_state = "go"\nto_state = "tramitacao"\n',
    'tenders/2.toml': 'schema = 1\nstate = "go"\ntender_type = "1"\n[phases]\ngo = { due_on = 9999-12-31, real_on = 9999-12-31 }\nstart = { due_on = 9999-12-31 }\n'
  });
  for (const today of ['0001-01-01', '0001-01-31', '1990-01-01', '2026-12-10', '9999-12-01', '9999-12-31']) {
    const all = everything(m, today, 'CSA');
    days(all, today);
    assert.ok(all.activity.every((a) => a.bars.length >= 1), today);
  }
  // the whole range of a file: a bar per month, and the original's loop past the last day is not taken
  const a = R.activity.build(m, '2026-12-10', 'CSA', 'custom', { from: '0001-01-01', to: '9999-12-31' });
  assert.deepEqual([a.grain, a.bars.length, a.bars[0].label, a.bars.at(-1).label], ['month', 9999 * 12, 'Jan 0001', 'Dec 9999']);
  assert.deepEqual([a.summary.contract_entries, a.summary.changes, a.bars.at(-1).value], [1, 1, 1]);
  assert.equal(R.activity.buckets('9999-12-25', '9999-12-31', 'day').length, 7);
  assert.equal(R.activity.buckets('9999-12-01', '9999-12-31', 'week').at(-1)[0], '9999-12-27');
  assert.equal(R.dashboard.add_months('9999-12-31', 6), '9999-12-31');
  assert.equal(R.dashboard.add_months('0001-01-31', -1), '0001-01-01');
  assert.deepEqual(R.gantt.contract_span('9999-12-31', '9999-12-31', null, null, null, '2026-12-10').last, '9999-12-31');
});

test('a "today" before and after every record of the example', () => {
  const m = M.build(files());
  const before = everything(m, '1990-01-01'), after = everything(m, '2100-12-31');
  assert.equal(before.overview.live_count, 0);
  assert.equal(after.overview.live_count, 0);
  assert.ok(after.gantt.contracts.filter((c) => c.start).every((c) => c.kind === 'done'));
  assert.ok(before.gantt.contracts.filter((c) => c.start).every((c) => c.kind === 'future'));
  assert.deepEqual(after.budget.years.at(-1), 2101);
  assert.deepEqual(TD.counts(m, '2100-12-31'), [1, 1]);
});

test('the largest amounts: added in integer cents, written as the original writes them', () => {
  const big = (id) => 'schema = 1\nnumber = "' + id + '"\nvalue = "999999999999.99"\nstarts_on = 2026-01-01\nends_on = 2027-12-31\ntender = "1"\n';
  const m = model({ 'contracts/1.toml': big('1'), 'contracts/2.toml': big('2'), 'tenders/1.toml': 'schema = 1\nstate = "go"\nprice_base = "999999999999.99"\n' });
  const today = '2026-12-10';
  assert.equal(R.dashboard.overview(m, today).live_value, 2 * 99999999999999);
  assert.match(R.gantt.build(m, today).contracts[0].title, /Value: 999\.999\.999\.999,99\u00a0€$/);
  assert.deepEqual(R.budget.build(m, today, 2027).unplanned.map((c) => c.value), [999999999999.99, 999999999999.99]);
  const p = R.priority.build(m, '2025-01-01', 2026).items[0];
  assert.ok(p.value > 1.9e12 && p.value < 2.1e12 && Number.isFinite(p.scenario.est.impact));
});

test('text written to break things is data: returned as it is, never a key or a property of an object', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const m = model({
    'scopes.toml': 'schema = 1\n[[scopes]]\nid = "1"\nname = "__proto__"\n[[scopes]]\nid = "2"\nname = "constructor"\nparent = "1"\n',
    'people.toml': 'schema = 1\n[[people]]\nid = "1"\nref = "__proto__"\n',
    'highlights.toml': 'schema = 1\n[[highlights]]\nid = "1"\nuser = "toString"\ndate = 2026-12-09\ntext = ' + q(evil) + '\n',
    'tender-types.toml': 'schema = 1\n[[types]]\nid = "1"\ncode = "__proto__"\n',
    'contracts/1.toml': 'schema = 1\nnumber = ' + q(evil) + '\naka = ' + q(evil) + '\nscope = "2"\nmanager = "1"\nstarts_on = 2026-01-01\nends_on = 2026-12-31\n' +
      '[[charges]]\nkey = "__proto__"\nplan = "1.00"\n[[charges]]\nkey = "2026"\nplan = "1.00"\n',
    'tenders/1.toml': 'schema = 1\nstate = "go"\naka = ' + q(evil) + '\ntender_type = "1"\nfocal_np = "1"\n'
  });
  const today = '2026-12-10';
  const all = everything(m, today, '__proto__');
  assert.equal(all.gantt.contracts[0].nr, evil);
  assert.deepEqual(all.gantt.scopes[0].trail, [['1', '__proto__']]);
  assert.deepEqual(all.overview.ending[0].scope, '__proto__ › constructor');
  assert.deepEqual(R.budget.build(m, today, 2026).contracts[0].levels.map((l) => l.name), ['__proto__', 'constructor']);
  assert.deepEqual(all.durations.buttons.map((b) => b.code), ['__proto__']);
  assert.deepEqual(all.users, ['__proto__', 'toString']);
  assert.equal(R.activity.build(m, today, 'tostring', 'last7', {}).highlights_count, 1);
  assert.equal(R.activity.default_user(all.users, 'constructor'), '__proto__');
  // the choices of the address: anything that is not one of the original's is the default
  const sel = JSON.parse('{"__proto__": {"month": "1999-01"}, "month": ["2026-11"], "quarter": 3, "year": "２０２６", "from": "2026W495xy", "to": null}');
  assert.deepEqual(R.activity.period('month', today, sel), ['2026-12-01', '2026-12-31']);
  assert.deepEqual(R.activity.period('quarter', today, sel), ['2026-10-01', '2026-12-31']);
  assert.deepEqual(R.activity.period('year', today, sel), ['2026-01-01', '2026-12-31']);
  assert.deepEqual(R.activity.period('custom', today, sel), ['2026-12-04', '2026-12-10']);
  for (const key of ['__proto__', 'constructor', 'toString', '', null, undefined]) assert.equal(R.activity.build(m, today, 'x', key, sel).key, 'last7');
  assert.equal(R.durations.build(m, '__proto__').type.code, '__proto__');
  assert.equal(R.durations.build(m, 'constructor').type.code, '__proto__');
});

test('the days of the address as Python\'s date.fromisoformat reads them (checked against Python 3.13)', () => {
  const cases = {
    '2026-12-01': '2026-12-01', 20261201: null, '20261201': '2026-12-01', '20261201xx': '2026-12-01', '20261201é': '2026-12-01',
    '2026W495xy': '2026-12-04', '2026W49': '2026-11-30', '2026-W49': '2026-11-30', '2026-W49-1': '2026-11-30', '2026W53': '2026-12-28',
    '2020W53': '2020-12-28', '2027W53': null, '2026-W00': null, '2026W497': '2026-12-06', '2026W490': null, '0000-01-01': null,
    '0000W011': null, '0001W011': '0001-01-01', '9998W537': '9999-01-03', '9999W527': null, '2026-02-30': null, '2026-W49-': null,
    '202612-1': null, '2026-1201': null, '2026-12x01': null, '2026-W49x1': null, '2026é01': null, '２０２６-12-01': null,
    '2026-12-1': null, '2026-12-01T00:00': null, '': null, '\ud800026-12-01': null
  };
  for (const [text, want] of Object.entries(cases)) assert.equal(R.activity.fromisoformat(text), want, JSON.stringify(text));
  assert.equal(R.activity.fromisoformat(20261201), null);
  assert.equal(R.activity.fromisoformat('x'.repeat(1e6)), null);
});

test('the year of the address, as the views read ?year=', () => {
  const Y = R.budget.year_param;
  assert.deepEqual(['2026', '2000', '2100', '1999', '2101', '', ' 2026', '2026 ', '-2026', '２０２６', '²', '20.26', null, undefined, '0002026'].map(Y),
    [2026, 2000, 2100, null, null, null, null, null, null, 2026, null, null, null, null, 2026]);
});

test('a folder of thousands of records: every builder in time that grows with the records, not with their square', () => {
  const texts = { 'scopes.toml': 'schema = 1\n' + Array.from({ length: 50 }, (_, i) => `[[scopes]]\nid = "${i + 1}"\nname = "S${i}"\n`).join(''),
    'people.toml': 'schema = 1\n' + Array.from({ length: 20 }, (_, i) => `[[people]]\nid = "${i + 1}"\nref = "P${i}"\n`).join(''),
    'tender-types.toml': 'schema = 1\n[[types]]\nid = "1"\ncode = "cPub"\ndays_total = 210\nphase_offsets = { go = 0, start = 17, contr = 180 }\n' };
  const N = 4000, T = 600;
  for (let i = 1; i <= T; i++) {
    texts[`tenders/${i}.toml`] = `schema = 1\nstate = "${['go', 'tramitacao', 'preparacao', 'contrato', 'lead'][i % 5]}"\nscope = "1"\ntender_type = "1"\n` +
      `focal_np = "${i % 20 + 1}"\nprice_base = "1000.00"\n[phases]\ngo = { due_on = 2026-01-0${i % 9 + 1}, real_on = 2026-01-0${i % 9 + 1} }\n` +
      `start = { due_on = 2026-02-01 }\ncontr = { due_on = 2027-06-01 }\n` +
      `[[journal]]\nid = "${i}"\ndate = 2026-12-0${i % 9 + 1}\nauthor = "${i % 20 + 1}"\ndescription = "Entry"\nkind = "todo"\nalso = ["${i % T + 1}"]\n` +
      `[[events]]\nid = "${i}"\nat = 2026-12-0${i % 9 + 1}T10:00:00Z\nfrom_state = "go"\nto_state = "start"\n`;
  }
  for (let i = 1; i <= N; i++) {
    // every contract in one scope and ending within six months: the continuity of each is looked for among all
    texts[`contracts/${i}.toml`] = `schema = 1\nnumber = "${i}/A"\nscope = "1"\nmanager = "${i % 20 + 1}"\nvalue = "${i}.00"\n` +
      `starts_on = 2026-0${i % 9 + 1}-01\nends_on = 2027-0${i % 5 + 1}-01\ntender = "${i % 7 === 0 ? 1 : i % T + 1}"\n` +
      `[[charges]]\nkey = "2027"\nplan = "100.00"\n[[charges]]\nkey = "2027-Q1"\nforecast = "10.00"\n[[charges]]\nkey = "2026-M12-e"\nreal = "5.00"\n` +
      `[[journal]]\nid = "${i}"\ndate = 2026-12-0${i % 9 + 1}\nauthor = "${i % 20 + 1}"\ndescription = "Nota ${i % 3}"\nkind = "todo"\n`;
  }
  const m = model(texts);
  assert.equal(m.contracts.length, N);
  const today = '2026-12-10', timings = {};
  const time = (name, fn) => { const t0 = process.hrtime.bigint(); const r = fn(); timings[name] = Number(process.hrtime.bigint() - t0) / 1e6; return r; };
  const o = time('overview', () => R.dashboard.overview(m, today));
  time('gantt', () => R.gantt.build(m, today));
  time('budget', () => R.budget.build(m, today, null));
  time('fulfilment', () => R.budget.build(m, today, null, 'tracking'));
  const p = time('priority', () => R.priority.build(m, today, null));
  time('durations', () => R.durations.build(m, null));
  time('workflow', () => R.workflow.build(m));
  const users = time('activity users', () => R.activity.users(m));
  time('activity week', () => R.activity.build(m, today, 'P1', 'last7', {}));
  time('activity all', () => R.activity.build(m, today, 'P1', 'custom', { from: '0001-01-01', to: '9999-12-31' }));
  time('todo rows', () => TD.todo_rows(m, today, 'all'));
  assert.ok(o.live_count > 0 && p.items.length > 0 && users.length === 20);
  console.log('# report builders over ' + N + ' contracts and ' + T + ' tenders (ms): ' +
    Object.entries(timings).map(([k, v]) => k + ' ' + v.toFixed(0)).join(', '));
  for (const [name, ms] of Object.entries(timings)) assert.ok(ms < 4000, name + ' took ' + ms + ' ms');
});

test('values chosen to make a builder slow (review of M8a): each in time that grows with the folder, not with the value', () => {
  const timings = {};
  const time = (name, fn) => { const t0 = process.hrtime.bigint(); const r = fn(); timings[name] = Number(process.hrtime.bigint() - t0) / 1e6; return r; };
  // contracts in force from year 1 to 9999: one piece of charge per year each, but only two years can be lost
  const texts = { 'scopes.toml': 'schema = 1\n[[scopes]]\nid = "1"\nname = "' + '/'.repeat(200000) + '"\n',
    'tenders/1.toml': 'schema = 1\nstate = "go"\nscope = "1"\nfocal_np = "1"\n', 'people.toml': 'schema = 1\n[[people]]\nid = "1"\nref = "P"\n' };
  for (let i = 1; i <= 1000; i++) {
    texts[`contracts/${i}.toml`] = `schema = 1\nscope = "1"\ntender = "1"\nvalue = "1.00"\nstarts_on = 0001-01-01\nends_on = 9999-12-31\n` +
      `[[journal]]\nid = "${i}"\ndate = 2026-12-01\nauthor = "1"\ndescription = "${'d'.repeat(3000)}${i}"\nkind = "todo"\n`;
  }
  const m = model(texts);
  const p = time('priority', () => R.priority.build(m, '2026-12-10', 2027));
  const item = p.items[0];
  // 1000 x 1.00 euros in force over 3,652,059 days: what the days of 2026 and 2027 hold, the value whole
  assert.equal(item.value, 1000);
  assert.equal(item.prorata, true);
  const o = time('overview', () => R.dashboard.overview(m, '2026-12-10'));
  assert.equal(o.live_count, 1000);
  time('todo rows', () => TD.todo_rows(m, '2026-12-10', 'all'));
  const long = 'p'.repeat(1000000);
  time('activity, a user a million letters long', () => R.activity.build(m, '2026-12-10', long, 'custom', { from: '0001-01-01', to: '9999-12-31' }));
  const a = R.activity.build(m, '2026-12-10', 'P', 'custom', { from: '0001-01-01', to: '9999-12-31' });
  assert.equal(a.bars.length, 119988);
  assert.equal(a.summary.contract_entries, 1000);
  console.log('# hostile values (ms): ' + Object.entries(timings).map(([k, v]) => k + ' ' + v.toFixed(0)).join(', '));
  for (const [name, ms] of Object.entries(timings)) assert.ok(ms < 4000, name + ' took ' + ms + ' ms');
});

// ---- M9 (audit F8): the borders of the dashboard and the activity report that no data set of the oracle reaches.
// The expected values follow the original's rules as written in ../ContractMgr/code/dashboard/services.py and
// dashboard/activity.py (lines named at each test).

// AHEAD_MAX = 8 (services.py:19): nine contracts ending within the horizon, none continued, list the first eight by
// their end and count the ninth in "… and 1 more" (services.py:130)
// @relation(DSH-0004, scope=function)
test('dashboard: of nine contracts ending without continuity, eight are listed by their end and one is "more"', () => {
  const texts = {};
  for (let i = 1; i <= 9; i++) texts['contracts/' + i + '.toml'] = 'schema = 1\nnumber = "' + i + '/A"\nstarts_on = 2026-01-01\nends_on = 2027-0' + (i < 6 ? 1 : 2) + '-' + String(10 + i) + '\n';
  const o = R.dashboard.overview(model(texts), '2026-12-10');
  assert.equal(R.dashboard.AHEAD_MAX, 8);
  assert.deepEqual([o.ending.length, o.ending_total, o.ending_more], [8, 9, 1]);
  assert.deepEqual(o.ending.map((r) => r.pk), ['1', '2', '3', '4', '5', '6', '7', '8']);
  delete texts['contracts/9.toml'];
  const eight = R.dashboard.overview(model(texts), '2026-12-10');
  assert.deepEqual([eight.ending.length, eight.ending_more], [8, 0]);
});

// continuity is judged on the contractual and on the real span, either one sufficing (services.py:101-103, the
// `any(... for k in ("contract", "real"))`)
// @relation(DSH-0004, scope=function)
test('dashboard: a contract continued by the real dates of the next one, or by its contractual ones, is not "ending"', () => {
  const base = 'schema = 1\nscope = "s"\nstarts_on = 2026-01-01\nends_on = 2027-01-31\n';
  const scopes = 'schema = 1\n[[scopes]]\nid = "s"\nname = "S"\n';
  // by the real span only: A really ends 2027-02-01 and B really starts 2027-02-15 (within 30 days); by contract B
  // starts 2027-06-01, four months after A's contractual end
  const real = model({ 'scopes.toml': scopes, 'contracts/a.toml': base + 'number = "A"\nreal_ends_on = 2027-02-01\n',
    'contracts/b.toml': 'schema = 1\nnumber = "B"\nscope = "s"\nstarts_on = 2027-06-01\nends_on = 2028-12-31\nreal_starts_on = 2027-02-15\n' });
  assert.deepEqual(R.dashboard.overview(real, '2026-12-10').ending.map((r) => r.pk), []);
  // by the contractual span only: B starts by contract 2027-02-15, really only in 2027-06
  const contract = model({ 'scopes.toml': scopes, 'contracts/a.toml': base + 'number = "A"\nreal_ends_on = 2027-01-31\n',
    'contracts/b.toml': 'schema = 1\nnumber = "B"\nscope = "s"\nstarts_on = 2027-02-15\nends_on = 2028-12-31\nreal_starts_on = 2027-06-01\n' });
  assert.deepEqual(R.dashboard.overview(contract, '2026-12-10').ending.map((r) => r.pk), []);
  // by neither: A is ending
  const neither = model({ 'scopes.toml': scopes, 'contracts/a.toml': base + 'number = "A"\n',
    'contracts/b.toml': 'schema = 1\nnumber = "B"\nscope = "s"\nstarts_on = 2027-06-01\nends_on = 2028-12-31\n' });
  assert.deepEqual(R.dashboard.overview(neither, '2026-12-10').ending.map((r) => r.pk), ['a']);
});

// in force: start <= today <= end, both days included (services.py:92)
// @relation(DSH-0003, scope=function)
test('dashboard: a contract that starts today, or ends today, is in force; one that starts tomorrow or ended yesterday is not', () => {
  const c = (start, end) => 'schema = 1\nnumber = "N"\nvalue = "10.00"\nstarts_on = ' + start + '\nends_on = ' + end + '\n';
  const m = model({ 'contracts/1.toml': c('2026-12-10', '2027-12-31'), 'contracts/2.toml': c('2025-01-01', '2026-12-10'),
    'contracts/3.toml': c('2026-12-11', '2027-12-31'), 'contracts/4.toml': c('2025-01-01', '2026-12-09') });
  const o = R.dashboard.overview(m, '2026-12-10');
  assert.deepEqual([o.live_count, o.live_value], [2, 2000]);
});

// at risk: a contract of an active tender, not archived, not started, whose planned start comes before the tender's
// estimated end (services.py:118-122); the estimated end without a forecast is the due date of the visas (`done`)
// @relation(DSH-0005, scope=function)
test('dashboard: an archived contract is never at risk; the same contract not archived is, with its delay', () => {
  const tender = 'schema = 1\nstate = "tramitacao"\n[phases]\ndone = { due_on = 2027-03-01 }\n';
  const ctr = (archived) => 'schema = 1\nnumber = "C"\ntender = "t"\nstarts_on = 2027-01-01\nends_on = 2027-12-31\n' + (archived ? 'archived = true\n' : '');
  const at = (archived) => R.dashboard.overview(model({ 'tenders/t.toml': tender, 'contracts/c.toml': ctr(archived) }), '2026-12-10').at_risk;
  const live = at(false);
  assert.equal(live.length, 1);
  assert.equal(live[0].pk, 'c');
  assert.equal(live[0].delay, D.between('2027-01-01', live[0].estimated));
  assert.ok(live[0].delay > 0);
  assert.deepEqual(at(true), []);
});

// DAY_MAX, WEEK_MAX = 31, 120 (activity.py:35, :101): days counted with both ends
// @relation(ACT-0003, scope=function)
test('activity: a custom period of 31 days has a bar per day, 32 and 120 a bar per week, 121 a bar per month', () => {
  const m = model({});
  const grain = (to) => R.activity.build(m, '2026-12-10', '', 'custom', { from: '2026-01-01', to }).grain;
  assert.equal(grain('2026-01-31'), 'day');
  assert.equal(grain('2026-02-01'), 'week');
  assert.equal(grain('2026-04-30'), 'week'); // 31 + 28 + 31 + 30 = 120 days
  assert.equal(grain('2026-05-01'), 'month');
});

// the people offered: authors of entries, focal points NP of tenders, managers of contracts, users of highlights
// (activity.py:137-145)
// @relation(ACT-0001, scope=function)
// @relation(ACT-0006, scope=function)
test('activity: a focal point NP with no entry, and a manager with no entry, are each offered as a user', () => {
  const people = 'schema = 1\n[[people]]\nid = "1"\nref = "FOC"\n[[people]]\nid = "2"\nref = "MAN"\n[[people]]\nid = "3"\nref = "NOBODY"\n';
  assert.deepEqual(R.activity.users(model({ 'people.toml': people, 'tenders/1.toml': 'schema = 1\nstate = "go"\nfocal_np = "1"\n' })), ['FOC']);
  assert.deepEqual(R.activity.users(model({ 'people.toml': people, 'contracts/1.toml': 'schema = 1\nnumber = "1"\nmanager = "2"\n' })), ['MAN']);
});
