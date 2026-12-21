// The ports of M3b against what the original returns (tests/vectors, written by tools/oracle): the order of names
// and of the list rows, money, the plan of execution, the price chart, the budgeting of a contract, the sanitiser of
// the notes and the journal links. Vectors hold amounts as decimal text and records as {$model, pk}.
// @relation(STO-0017, scope=file)
// @relation(STO-0019, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const U = require('../app/js/util.js');
const D = require('../app/js/domain/days.js');
const names = require('../app/js/domain/names.js');
const orders = require('../app/js/domain/list-orders.js');
const sorting = require('../app/js/domain/list-sorting.js');
const money = require('../app/js/domain/money.js');
const X = require('../app/js/domain/execution.js');
const chart = require('../app/js/domain/price-chart.js');
const B = require('../app/js/domain/budgeting.js');
const RT = require('../app/js/domain/richtext.js');
const J = require('../app/js/domain/journal-links.js');

const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vectors', name + '.json'), 'utf8'));
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'oracle', 'fixture.json'), 'utf8'));
const cents = (s) => (s === null || s === undefined ? null : U.centsOf(s));
const text = (c) => (c === null || c === undefined ? null : U.moneyText(c));
const label = (c) => JSON.stringify(c.args).slice(0, 160);

test('names: both collations of the original and its lower(), forward, backward and over a random corpus', () => {
  const v = read('names');
  assert.equal(names.collation, v.constants.database_collation[0]);
  const orders_ = {
    icu_lower: (a, b) => names.compare_lower_icu(a, b) || names.compare_database(a, b), // ORDER BY lower(x) icu, x
    icu: names.compare_icu,
    database_lower: (a, b) => names.compare_lower_database(a, b) || names.compare_database(a, b),
    database: names.compare_database
  };
  for (const [kind, compare] of Object.entries(orders_)) {
    assert.ok(v.cases[kind].length >= 3, kind);
    for (const c of v.cases[kind]) assert.deepStrictEqual(c.args[0].slice().sort(compare), c.result, kind + ' ' + c.args[0].length);
  }
  for (const c of v.cases.lower_upper) for (const [x, lower] of c.result) assert.equal(names.lower(x), lower, JSON.stringify(x));
});

test('list orders: every sort of the contracts, tenders, suppliers, people and titles of the synthetic tenant', () => {
  const v = read('list-orders');
  const C = v.constants;
  const titles = new Map(C.titles.map((t) => [t.id, t.name]));
  const rows = {
    contracts: C.contracts.map((c) => ({ id: c.id, number: c.number, aka: c.aka, supplier__name: c.supplier, scope__name: c.scope,
      value: cents(c.value), contract_date: c.contract_date, starts_on: c.starts_on, archived: c.archived })),
    tenders: C.tenders.map((t) => ({ id: t.id, ref_display: orders.ref_display(t), aka: t.aka, scope__name: t.scope,
      tender_type__code: t.type, state_rank: orders.state_rank(t.state), state_due: t.state_due, price_base: cents(t.price_base) })),
    suppliers: C.suppliers,
    people: C.persons.map((p) => Object.assign({}, p, { title__name: p.title_id === null ? null : titles.get(p.title_id) })),
    titles: C.titles
  };
  const columns = { contracts: sorting.COLUMNS, tenders: sorting.TENDER_COLUMNS, suppliers: sorting.SUPPLIER_COLUMNS,
    people: sorting.PERSON_COLUMNS, titles: sorting.TITLE_COLUMNS };
  const list = { contracts: 'contracts', tenders: 'tenders', suppliers: 'suppliers', persons: 'people', titles: 'titles' };
  assert.ok(C.titles.length > 3 && C.persons.length > 10);
  for (const [kind, cases] of Object.entries(v.cases)) {
    const L = list[kind];
    for (const c of cases) {
      const got = orders.order(L, rows[L], sorting.parse_sort(c.args[0], columns[L])).map((r) => r.id);
      assert.deepStrictEqual(got, c.result, kind + ' ' + c.args[0]);
    }
  }
});

test('money: parse_euro and format_euro', () => {
  const v = read('money');
  assert.equal(money.MAX_WHOLE_DIGITS, v.constants.MAX_WHOLE_DIGITS);
  for (const c of v.cases.parse_euro) {
    if (c.error) assert.throws(() => money.parse_euro(c.args[0]), (e) => e.name === 'MoneyError' && e.message === c.error.message, label(c));
    else assert.equal(text(money.parse_euro(c.args[0])), c.result, label(c));
  }
  // the original formats Decimals in euros; the port takes cents, a fraction of a cent being one of these half cents
  const inCents = (a) => {
    if (a === null || a === '') return a;
    if (typeof a === 'number') return a * 100;
    const [whole, frac = ''] = a.replace('-', '').split('.');
    const x = Number(whole) * 100 + Number((frac + '000').slice(0, 2)) + Number((frac + '000').charAt(2)) / 10;
    return a.startsWith('-') ? -x : x;
  };
  for (const c of v.cases.format_euro) assert.equal(money.format_euro(inCents(c.args[0])), c.result, label(c));
});

// @relation(CTR-0013, scope=function)
test('execution: periods, entries, spread, year_of, holidays and the forecast by year', () => {
  const v = read('execution');
  assert.deepStrictEqual(X.DISTRIBUTIONS, v.constants.DISTRIBUTIONS);
  const day = (ordinal) => (ordinal === null ? null : D.iso(D.number('0001-01-01') + ordinal - 1));
  const charges = (list) => list.map((c) => [c[0], cents(c[1]), cents(c[2]), cents(c[3])]);
  const same = (name, got, c) => assert.deepStrictEqual(JSON.parse(JSON.stringify(got)), c.result, name + ' ' + label(c));
  for (const c of v.cases.parse_key) same('parse_key', X.parse_key(c.args[0]), c);
  for (const c of v.cases.canonical_key) same('canonical_key', X.canonical_key(c.args[0]), c);
  for (const c of v.cases.entries) same('entries', X.entries(charges(c.args[0]), c.args[1]), c);
  for (const c of v.cases.spread) same('spread', X.spread(charges(c.args[0]), day(c.args[1]), day(c.args[2]), c.args[3]), c);
  for (const c of v.cases.year_of) same('year_of', X.year_of(c.args[0], c.args[1]), c);
  for (const c of v.cases.holidays) same('holidays', X.holidays(c.args[0]), c);
  for (const c of v.cases.forecast_by_year) same('forecast_by_year', X.forecast_by_year(cents(c.args[0]), c.args[1], c.args[2], c.args[3]), c);
});

test('price chart: the chart of every supplier and scope, to the last digit of its paths', () => {
  const v = read('by-year');
  const lists = read('list-orders');
  const of = (model) => fixture.filter((r) => r.model === model);
  const supplierNames = new Map(of('contracts.supplier').map((r) => [r.pk, r.fields.name]));
  const supplierOf = {
    exemplo: new Map(of('contracts.contract').map((r) => [r.pk, r.fields.supplier ? supplierNames.get(r.fields.supplier) : ''])),
    oracle: new Map(lists.constants.contracts.map((c) => [c.id, c.supplier || '']))
  };
  const contracts = {};
  for (const t of ['exemplo', 'oracle']) {
    contracts[t] = new Map(v.constants['contracts of ' + t].map((c) => [c.id, Object.assign({}, c, { value: cents(c.value),
      charges: c.charges.map(([key, f, p, r]) => ({ key, forecast: cents(f), plan: cents(p), real: cents(r) })) })]));
  }
  // a contract is written as the original's {$model, pk}
  const encode = (x) => JSON.parse(JSON.stringify(x, (k, val) =>
    (val && typeof val === 'object' && 'charges' in val && 'number' in val ? { $model: 'contracts.contract', pk: val.id } : val)));
  let charts = 0, zero = 0;
  for (const kind of ['supplier', 'scope']) {
    for (const c of v.cases[kind]) {
      const [tenant, , today, ended] = c.args;
      if (c.error) { // the original divides by zero: every priced contract of the scope is worth 0. Nothing is drawn.
        assert.equal(c.error.type, 'ZeroDivisionError');
        zero++;
        continue;
      }
      // the rows of the recorded groups, in their order: what the original gave its chart
      const rows = c.result.won.groups.flatMap((g) => g.rows).map((r) => contracts[tenant].get(r.pk));
      const got = encode(chart.build(rows, today, kind === 'scope' ? ended : null, (x) => supplierOf[tenant].get(x.id)));
      assert.deepStrictEqual(got, c.result.chart, kind + ' ' + label(c));
      if (got) charts++;
    }
  }
  assert.ok(charts >= 16 && zero === 1, charts + ' charts, ' + zero + ' divisions by zero');
});

test('price chart: where the original divides by zero the port draws nothing', () => {
  // contracts whose value is 0 and whose term is whole are priced at 0 a month: the original's _nice_step(0, 4) fails
  const zero = (n, start, end) => ({ id: n, number: 'Z-' + n, value: 0, contract_date: null, starts_on: start, ends_on: end,
    real_starts_on: null, real_ends_on: null, charges: [] });
  const rows = [zero(1, '2026-01-01', '2026-12-31'), zero(2, '2026-06-01', '2027-05-31')];
  assert.ok(rows.every((c) => chart.contract_info(c).price === 0));
  assert.equal(chart.build(rows, '2026-12-10'), null);
  // with a charge of 0 in its plan as well
  rows[0].charges = [{ key: '2026', forecast: null, plan: 0, real: null }];
  assert.equal(chart.build(rows, '2026-12-10'), null);
});

test('budgeting: every change of the services, its refusals and the charges after it', () => {
  const v = read('budgeting');
  assert.deepStrictEqual(B.FORECAST_DISTS, v.constants.FORECAST_DISTS);
  const contract = (name) => {
    const c = v.constants.contracts[name];
    return { value: cents(c.value), contract_date: c.contract_date || null, starts_on: c.starts_on || null, ends_on: c.ends_on || null,
      real_starts_on: c.real_starts_on || null, real_ends_on: c.real_ends_on || null, forecast_dist: c.forecast_dist || 'manual',
      charges: c.charges.map(([key, f, p, r]) => ({ key, forecast: cents(f), plan: cents(p), real: cents(r) })) };
  };
  // an amount of the original: whole cents, or a Decimal with more decimals, which the port refuses the same way
  const amount = (a) => (a === null ? null : /\.\d{3}/.test(a) ? Number(a) * 100 : cents(a));
  const byKey = (list) => list.map((c) => [c.key, text(c.forecast), text(c.plan), text(c.real)]).sort((a, b) => D.compare(a[0], b[0]));
  const want = (list) => list.map(([k, ...xs]) => [k, ...xs.map((x) => text(cents(x)))]);
  let n = 0;
  for (const [fn, cases] of Object.entries(v.cases)) {
    for (const c of cases) {
      const [name, ...args] = c.args;
      const con = contract(name);
      const before = JSON.stringify(con);
      const r = c.result;
      const run = () => {
        switch (fn) {
          case 'term_years': return { result: B.term_years(con), charges: con.charges, forecast_dist: con.forecast_dist };
          case 'vigencia': return { result: B.vigencia(con), charges: con.charges, forecast_dist: con.forecast_dist };
          case 'budget_table': return { result: B.budget_table(con), charges: con.charges, forecast_dist: con.forecast_dist };
          case 'distribute_forecast': { const d = B.distribute_forecast(con, args[0]); return { result: d.years, charges: d.charges, forecast_dist: d.forecast_dist }; }
          case 'set_budget_amount': return { result: null, charges: B.set_budget_amount(con, args[0], args[1], amount(args[2])), forecast_dist: con.forecast_dist };
          case 'set_period': return { result: null, charges: B.set_period(con, args[0], amount(args[1]), amount(args[2]), amount(args[3])), forecast_dist: con.forecast_dist };
          case 'delete_period': return { result: null, charges: B.delete_period(con, args[0]), forecast_dist: con.forecast_dist };
          default: throw new Error(fn);
        }
      };
      const where = fn + ' ' + label(c);
      if (r.error) {
        assert.throws(run, (e) => e.name === 'BudgetError' && e.message === r.error.message, where);
        assert.deepStrictEqual(want(r.charges), byKey(con.charges), where + ': a refused change changes nothing');
      } else {
        const got = run();
        assert.deepStrictEqual(byKey(got.charges), want(r.charges), where);
        assert.equal(got.forecast_dist, r.forecast_dist, where);
        if (fn === 'budget_table') {
          const t = got.result, w = r.result;
          const amounts = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, text(x)]));
          const wanted = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, text(cents(x))])); // Decimal("0") is 0.00
          assert.deepStrictEqual(t.rows.map((x) => Object.assign({}, x, amounts({ forecast: x.forecast, plan: x.plan, real: x.real, deviation: x.deviation }))),
            w.rows.map((x) => Object.assign({}, x, wanted({ forecast: x.forecast, plan: x.plan, real: x.real, deviation: x.deviation }))), where);
          assert.deepStrictEqual(amounts(t.totals), wanted(w.totals), where);
          assert.deepStrictEqual(amounts(t.missing), wanted(w.missing), where);
          assert.deepStrictEqual(t.other.map((x) => Object.assign({}, x, amounts({ forecast: x.forecast, plan: x.plan, real: x.real }))),
            w.other.map((x) => Object.assign({}, x, wanted({ forecast: x.forecast, plan: x.plan, real: x.real }))), where);
          assert.deepStrictEqual([t.term_known, t.mode, t.modes, t.has_forecast], [w.term_known, w.mode, w.modes, w.has_forecast], where);
        } else if (fn === 'distribute_forecast') {
          assert.deepStrictEqual(Object.fromEntries(Object.entries(got.result).map(([y, x]) => [y, text(x)])), r.result, where);
        } else {
          assert.deepStrictEqual(JSON.parse(JSON.stringify(got.result)), r.result, where);
        }
      }
      assert.equal(JSON.stringify(con), before, where + ': the contract given is not changed');
      n++;
    }
  }
  assert.ok(n > 2000, n + ' cases');
});

test('richtext: clean, text_of, checked and from_plain, hostile corpus and fuzz included', () => {
  const v = read('richtext');
  assert.equal(RT.NOTES_MAX, v.constants.NOTES_MAX);
  const original = { image_src: RT.ORIGINAL_IMAGE_SRC }; // the vectors hold the original's addresses of pictures
  assert.ok(v.cases.clean.length > 600);
  // Where the port is stricter than the original (Differences from ContractMgr): a path link with a backslash, which a
  // browser reads as another site, loses its link and keeps its text.
  const stricter = (html) => /href="\/[^"]*\\/.test(html);
  let kept = 0;
  for (const c of v.cases.clean) {
    if (stricter(c.args[0])) { kept++; assert.ok(!/<a /.test(RT.clean(c.args[0], original)), label(c)); continue; }
    assert.equal(RT.clean(c.args[0], original), c.result, label(c));
  }
  assert.ok(kept >= 1 && kept < 5, String(kept));
  for (const c of v.cases.text_of) assert.equal(RT.text_of(c.args[0]), c.result, label(c));
  for (const c of v.cases.from_plain) assert.equal(RT.from_plain(c.args[0]), c.result, label(c));
  for (const c of v.cases.checked) {
    const [open, x, n, close] = c.args[0].$repeat;
    const html = open + x.repeat(n) + close;
    if (c.error) assert.throws(() => RT.checked(html, original), (e) => e.name === 'RichtextError' && e.message === c.error.message);
    else assert.equal(RT.checked(html, original).length, c.result.$length);
  }
});

test('journal links: tokens, the text of an entry and the notes, to this application\'s addresses', () => {
  const v = read('journal-links');
  const of = (model) => fixture.filter((r) => r.model === model).map((r) => Object.assign({ id: r.pk }, r.fields));
  const contracts = of('contracts.contract'), tenders = of('tenders.tender'), people = of('contracts.keyperson');
  const suppliers = of('contracts.supplier'), scopes = of('scopes.scope');
  const newest = (a, b) => D.compare(b.contract_date || '', a.contract_date || '') || b.id - a.id; // the default order
  const lookup = {
    contract: (k) => { const c = contracts.filter((x) => x.number.toUpperCase() === k.toUpperCase()).sort(newest)[0]; return c ? { id: c.id, title: J.contract_title(c), archived: c.archived } : null; },
    person: (k) => { const p = people.find((x) => x.ref.toUpperCase() === k.toUpperCase()); return p ? { label: J.person_label(p) } : null; },
    tender: (id) => { const t = tenders.find((x) => String(x.id) === id); return t ? { title: J.tender_title(t), archived: t.archived } : null; },
    supplier: (id) => { const s = suppliers.find((x) => String(x.id) === id); return s ? { name: s.name } : null; },
    scope: (id) => { const s = scopes.find((x) => String(x.id) === id); return s ? { name: s.name } : null; }
  };
  // the original's /t/<tenant>/<path>/ is #/<path> here, as the migration writes it
  const port = (html) => html.replace(/\/t\/[^/"]+\/([^"?#]*?)\/?([?#][^"]*)?"/g, (all, p, q) => `#/${p}${q || ''}"`);
  for (const c of v.cases.link_tokens) assert.equal(J.link_tokens(c.args[0], lookup), port(c.result), label(c));
  for (const c of v.cases.render) assert.equal(J.render(c.args[0], lookup), port(c.result), label(c));
  for (const c of v.cases.richtext_render) {
    assert.equal(RT.render(c.args[0], (t) => J.link_tokens(t, lookup)), port(c.result), label(c));
  }
});
