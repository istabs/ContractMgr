// The report builders (app/js/domain/reports/, M8a) against what the original's builders return for the same data
// (tests/vectors/reports.json, written by tools/oracle/db_cases.py over tools/oracle/fixture.json, which converts to
// example/), and the pure rules of the reports against tests/vectors/dashboard-rules.json.
//
// The comparison translates our values into the oracle's serialisation, and nothing else:
// - a record is {$model, pk}: the builders give the record itself; its id is the fixture's key as text (the
//   conversion keeps keys as ids), so pk is Number(id), and an id field (pk, id, scope_id, tender_id...) is a number;
// - a Decimal is its digits with two places: our amounts are integer cents (U.moneyText); Python's sum() of no
//   amount, or of none but zeros, is the int 0, and is written 0;
// - an address is the original's /t/exemplo/<path>/ for our #/<path> (the hash routes of the port).
// Days, floats, texts and the order of every list are compared as they are.
// @relation(STO-0017, scope=file)
// @relation(DSH-0001, scope=file)
// @relation(GNT-0001, scope=file)
// @relation(BUD-0001, scope=file)
// @relation(FUL-0001, scope=file)
// @relation(PRI-0001, scope=file)
// @relation(DUR-0001, scope=file)
// @relation(ACT-0001, scope=file)
// @relation(WFL-0001, scope=file)
// @relation(TOD-0009, scope=file)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const U = require('../app/js/util.js');
const model = require('../app/js/model.js');
const WM = require('../app/js/domain/workflow-map.js');
const TD = require('../app/js/services/todos.js');
const R = {
  dashboard: require('../app/js/domain/reports/dashboard.js'), gantt: require('../app/js/domain/reports/gantt.js'),
  budget: require('../app/js/domain/reports/budget.js'), priority: require('../app/js/domain/reports/priority.js'),
  durations: require('../app/js/domain/reports/durations.js'), activity: require('../app/js/domain/reports/activity.js'),
  workflow: require('../app/js/domain/reports/workflow.js')
};
const { files } = require('./example.js');

const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vectors', name + '.json'), 'utf8'));
const io = require('../app/js/toml-io.js');
const C = require('../tools/migrate/convert.js');

// The two data sets: example/ (the fixture) and the tenant "synthetic" of the oracle, converted from its dump as a
// migration converts a database (tools/migrate/convert.js)
function synthetic() {
  const out = C.convert(read('reports-synthetic-dump'), { tenant: 'synthetic' });
  return Object.keys(out.files).filter((p) => io.roleOf(p) === 'toml').map((p) => io.parseFile(p, out.files[p]));
}
const SETS = {
  example: { vectors: read('reports'), model: model.build(files()), slug: 'exemplo' },
  synthetic: { vectors: read('reports-synthetic'), model: model.build(synthetic()), slug: 'synthetic' }
};

// ---- the oracle's serialisation
const pk = (id) => (id === null || id === undefined ? null : Number(id));
const ref = (name) => (rec) => (rec ? { $model: name, pk: Number(rec.id) } : null);
const CONTRACT = ref('contracts.contract'), TENDER = ref('tenders.tender');
const CENTRY = ref('contracts.contractjournalentry'), TENTRY = ref('tenders.tenderjournalentry'), HIGHLIGHT = ref('dashboard.highlight');
const dec = (cents) => (cents === null || cents === undefined ? null : U.moneyText(cents));
const sum = (cents) => (cents === 0 ? 0 : U.moneyText(cents)); // sum(..., 0) of Decimals that are all None or 0 is the int 0
const plain = (v) => JSON.parse(JSON.stringify(v));

function compare(set, name, run, encode) {
  const V = set.vectors, m = set.model;
  const url = (u) => u.replace(/^#\/(.*)$/, '/t/' + set.slug + '/$1/');
  const cases = V.cases[name];
  assert.ok(cases.length > 0, name);
  cases.forEach((c, i) => {
    assert.ok('result' in c, name + ' #' + i + ' has a result');
    assert.deepStrictEqual(plain(encode(run(m, ...structuredClone(c.args)), url)), c.result, `${set.slug} ${name} #${i} ${JSON.stringify(c.args).slice(0, 200)}`);
  });
}

test('both data sets load without an error, and their ids are the keys of the original', () => {
  for (const set of Object.values(SETS)) {
    const m = set.model;
    assert.deepEqual(m.problems.filter((p) => p.level === 'error'), [], set.slug);
    for (const list of [m.contracts, m.tenders, m.scopes, m.people, m.types, m.highlights]) for (const r of list) assert.match(r.id, /^\d+$/);
  }
  assert.ok(SETS.synthetic.model.contracts.length > 40 && SETS.synthetic.model.tenders.length > 30);
});

const row = (r) => Object.assign({}, r, { contract: CONTRACT(r.contract), pk: pk(r.pk), scope_id: pk(r.scope_id), value: dec(r.value), tender_id: pk(r.tender_id) });
const budget = (b, url) => Object.assign({}, b, {
  contracts: b.contracts.map((c) => Object.assign({}, c, { id: pk(c.id), url: url(c.url) })),
  unplanned: b.unplanned.map((c) => Object.assign({}, c, { id: pk(c.id), url: url(c.url) }))
});
const pages = (encode) => (list) => list.map((page) => page.map(encode));
const id = (x) => x;

for (const [name, set] of Object.entries(SETS)) {
  test(name + ': overview, the dashboard as dashboard/services.py overview', () => {
    compare(set, 'overview', R.dashboard.overview, (o) => Object.assign({}, o, {
      live_value: sum(o.live_value), ending: o.ending.map(row),
      at_risk: o.at_risk.map((r) => Object.assign(row(r), { tender: TENDER(r.tender) }))
    }));
  });

  test(name + ': the contracts Gantt as dashboard/gantt.py build', () => {
    compare(set, 'gantt', R.gantt.build, (g, url) => ({
      today: g.today,
      scopes: g.scopes.map((s) => ({ id: pk(s.id), name: s.name, trail: s.trail.map((x) => [pk(x[0]), x[1]]) })),
      contracts: g.contracts.map((c) => Object.assign({}, c, { id: pk(c.id), url: url(c.url), scope: pk(c.scope), tender: pk(c.tender), inherits: c.inherits.map(pk) })),
      tenders: g.tenders.map((t) => Object.assign({}, t, { id: pk(t.id), url: url(t.url), scope: pk(t.scope), contracts: t.contracts.map(pk) }))
    }));
  });

  test(name + ': budget and fulfilment plan as dashboard/budget.py build, for each year asked and none', () => {
    compare(set, 'budget', (m, today, year) => R.budget.build(m, today, year), budget);
    compare(set, 'fulfilment', R.budget.build, budget);
  });

  test(name + ': the procurement priority map as dashboard/priority.py build', () => {
    compare(set, 'priority', R.priority.build, (p, url) => Object.assign({}, p, {
      items: p.items.map((i) => Object.assign({}, i, { id: pk(i.id), url: url(i.url), contracts: i.contracts.map((c) => ({ name: c.name, url: url(c.url) })) })),
      awarded: p.awarded.map((a) => ({ aka: a.aka, url: url(a.url) }))
    }));
  });

  test(name + ': the todos and their counts as todos/services.py, in the same order', () => {
    compare(set, 'todo_rows', TD.todo_rows, (rows) => rows.map((r) => Object.assign({}, r, {
      entry: r.contract ? CENTRY(r.entry) : TENTRY(r.entry), contract: CONTRACT(r.contract), tender: TENDER(r.tender)
    })));
    compare(set, 'todo_counts', TD.counts, id);
  });

  test(name + ': the counts of the workflow page and the diagram drawn from them', () => {
    compare(set, 'workflow_counts', R.workflow.counts, id);
    compare(set, 'workflow_map', (m, counts) => WM.build(counts), id);
    const page = R.workflow.build(set.model), counts = set.vectors.cases.workflow_counts[0].result;
    assert.deepStrictEqual(plain(page.diagram.nodes.map(({ query, ...n }) => n)), set.vectors.cases.workflow_map[0].result.nodes);
    assert.equal(page.total, Object.values(counts).reduce((a, b) => a + b, 0));
    for (const n of page.diagram.nodes) assert.equal(n.query, '?state=' + n.code + '&group=' + (['sucesso', 'cancelado', 'perdido'].includes(n.code) ? 'closed' : 'open'));
  });

// @relation(DUR-0002, scope=function)
  test(name + ': the durations of each procedure type, none, an empty and an unknown code', () => {
    compare(set, 'durations', R.durations.build, id);
  });

  test(name + ': activity, its users, the default user and every period of every user', () => {
    compare(set, 'activity_users', R.activity.users, id);
    compare(set, 'default_user', (m, names, login) => R.activity.default_user(names, login), id);
    compare(set, 'activity', R.activity.build, (a) => Object.assign({}, a, {
      highlights: pages(HIGHLIGHT)(a.highlights),
      contracts: a.contracts.map((r) => Object.assign({}, r, { contract: CONTRACT(r.contract), value: dec(r.value), pages: pages(CENTRY)(r.pages) })),
      contract_idle: pages((r) => Object.assign({}, r, { contract: CONTRACT(r.contract) }))(a.contract_idle),
      tenders: a.tenders.map((r) => Object.assign({}, r, { tender: TENDER(r.tender), price_base: dec(r.price_base), pages: pages(TENTRY)(r.pages) })),
      events: pages((e) => Object.assign({}, e, { tender: TENDER(e.tender) }))(a.events),
      idle: pages((r) => Object.assign({}, r, { tender: TENDER(r.tender) }))(a.idle)
    }));
    const m = set.model;
    const byId = (a, b) => U.compareIds(a.id, b.id);
    compare(set, 'contract_journal_authors', () => m.contracts.flatMap((c) => c.journal).sort(byId).map((e) => R.activity.author_of(m, e)), id);
    if (set.vectors.cases.tender_journal_authors) {
      compare(set, 'tender_journal_authors', () => m.tenders.flatMap((t) => t.journal).sort(byId).map((e) => R.activity.author_of(m, e)), id);
    }
  });
}

test('the vectors reach what the builders do: ending, at risk, deviations, risks, pro rata, every period, shared entries', () => {
  const c = SETS.synthetic.vectors.cases, all = (name) => [...SETS.example.vectors.cases[name], ...c[name]];
  assert.ok(all('overview').some((x) => x.result.ending.length) && all('overview').some((x) => x.result.at_risk.length));
  assert.ok(all('gantt').some((x) => x.result.contracts.some((r) => r.lead)) && all('gantt').some((x) => x.result.contracts.some((r) => r.gap)));
  assert.ok(all('gantt').some((x) => x.result.contracts.some((r) => r.risk)) && all('gantt').some((x) => x.result.tenders.some((t) => t.overrun)));
  assert.ok(all('activity').some((x) => x.result.tenders.length) && all('activity').some((x) => x.result.contracts.length));
  assert.ok(all('activity').some((x) => x.result.events.length) && all('activity').some((x) => x.result.highlights_count));
  assert.ok(['day', 'week', 'month'].every((g) => all('activity').some((x) => x.result.grain === g)));
  assert.ok(all('priority').some((x) => x.result.items.some((i) => i.prorata)) && all('priority').some((x) => x.result.items.some((i) => i.from_pb)));
  assert.ok(all('priority').some((x) => x.result.items.some((i) => i.go_by)) && all('priority').some((x) => x.result.awarded.length));
  assert.ok(all('budget').some((x) => x.result.contracts.some((r) => r.outside.length)) && all('budget').some((x) => x.result.unplanned.length));
  assert.ok(all('durations').some((x) => x.result.type && x.result.rows.some((r) => r.est < 0)));
  assert.ok(all('durations').some((x) => x.result.bars.some((b) => b.label === 'Aggregate estimate')));
});

// ---- the pure rules of the reports (dashboard-rules.json, pure_cases.py)

const RULES = read('dashboard-rules');
function each(name, run) {
  const cases = RULES.cases[name];
  assert.ok(cases.length > 0, name);
  cases.forEach((c, i) => {
    assert.ok('result' in c, name + ' #' + i);
    assert.deepStrictEqual(plain(run(...structuredClone(c.args))), c.result, `${name} #${i} ${JSON.stringify(c.args).slice(0, 200)}`);
  });
}
const euros = (v) => (v === null ? null : U.centsOf(v) / 100); // float(Decimal): one correctly rounded division

// @relation(GNT-0003, scope=function)
// @relation(GNT-0004, scope=function)
test('rules: the Gantt bars of contracts and tenders and the overrun of a tender', () => {
  each('contract_span', R.gantt.contract_span);
  each('tender_span', R.gantt.tender_span);
  each('overrun_days', R.gantt.overrun_days);
});

// @relation(TND-0022, scope=function)
test('rules: the estimated end of a tender, months ahead and the continuity of a contract', () => {
  each('estimate_end', R.dashboard.estimate_end);
  each('add_months', R.dashboard.add_months);
  each('continues', (row, kind, others, active) =>
    R.dashboard.continues(row, kind, new Map(Object.entries(others).map(([k, v]) => [Number(k), v])), new Set(active)));
});

// @relation(PRI-0002, scope=function)
test('rules: the pieces of a charge, what a delay loses and the two scenarios of the priority map', () => {
  each('pieces', (start, end, value) => R.priority.pieces(start, end, euros(value)));
  each('lost_in', R.priority.lost_in);
  each('scenarios', R.priority.scenarios);
});

test('rules: the periods of the activity report and its slides', () => {
  each('chunks', R.activity.chunks);
  each('choices', R.activity.choices);
  each('period', R.activity.period);
  assert.deepStrictEqual(Object.entries(R.activity.PERIODS), Object.entries(RULES.constants.PERIODS));
  assert.deepStrictEqual(plain(R.durations.PHASES), RULES.constants.DURATION_PHASES);
});
