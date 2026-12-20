// The border conditions of the M3b ports that the vectors do not reach: empty, blank, one and many, maximum and over,
// duplicates by case and space, hostile input (prototype names, markup, very long and deeply nested text), and that
// nothing given is changed.
// @relation(STO-0017, scope=file)
// @relation(STO-0019, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const names = require('../app/js/domain/names.js');
const collation = require('../app/js/domain/collation-data.js');
const entities = require('../app/js/domain/entities-data.js');
const orders = require('../app/js/domain/list-orders.js');
const money = require('../app/js/domain/money.js');
const X = require('../app/js/domain/execution.js');
const chart = require('../app/js/domain/price-chart.js');
const B = require('../app/js/domain/budgeting.js');
const RT = require('../app/js/domain/richtext.js');
const J = require('../app/js/domain/journal-links.js');
const D = require('../app/js/domain/days.js');

// ---- names (CTR-0011, SCP-0004)

test('names: empty, equal, case and accents, characters without weight, past U+FFFF', () => {
  for (const cmp of [names.compare_icu, names.compare_lower_icu, names.compare_database, names.compare_lower_database]) {
    assert.equal(cmp('', ''), 0);
    assert.equal(cmp('a', 'a'), 0);
    assert.ok(cmp('', 'a') < 0 && cmp('a', '') > 0);
    assert.ok(cmp('a', 'b') < 0);
  }
  // case and accents decide only a tie; then the code points, as PostgreSQL's deterministic collations
  assert.ok(names.compare_lower_icu('Água', 'agua 2') < 0);
  assert.equal(names.compare_lower_icu('Abc', 'abc'), 0); // the same lower(): the next key decides
  assert.ok(names.compare_icu('abc', 'Abc') < 0 && names.compare_icu('Abc', 'abc') > 0); // lowercase first, as ICU
  assert.ok(names.compare_database('a', 'A') < 0 && names.compare_database('a', 'á') < 0);
  // € and Δ have no weight in the database's collation: they sort by code point among themselves, before the rest
  assert.ok(names.compare_database('€', ' ') < 0 && names.compare_database('Δ', '€') < 0);
  assert.ok(names.compare_database('a€', 'aΔ') > 0);
  // past U+FFFF code points decide, not UTF-16 units: U+FFFD before U+1F600
  assert.ok(names.compare_database('\ufffd', '😀') < 0 && names.compare_icu('x\ufffd', 'x\ufffd') === 0);
  // Å (refused by strxfrm) sorts as an uppercase å; the Ångström sign after it
  assert.deepEqual(['Å', 'a', 'å', 'Å', 'A', 'b'].sort(names.compare_database), ['a', 'A', 'å', 'Å', 'Å', 'b']);
  // the tab: its first level weight is that of the separator, and a shorter level comes first
  assert.ok(names.compare_database('ø.\t', 'ó.') > 0);
});

test('names: lower() is PostgreSQL\'s, one character at a time', () => {
  assert.equal(names.lower(''), '');
  assert.equal(names.lower('ÁGUA Ñ'), 'água ñ');
  assert.equal(names.lower('İstanbul'), 'istanbul'); // JavaScript gives i + a combining dot
  assert.equal(names.lower('ΣΑΣ'), 'σασ'); // no final sigma
  assert.equal(names.lower('ǅ'), 'ǅ'); // titlecase is kept
  assert.equal(names.lower('ß'), 'ß');
  assert.equal(names.lower(42), '42');
});

test('names: hostile and many', () => {
  for (const s of ['__proto__', 'constructor', 'toString', '\u0000', '\ud800', 'x'.repeat(100000)]) {
    assert.equal(names.compare_database(s, s), 0);
    assert.equal(typeof names.compare_lower_icu(s, 'a'), 'number');
  }
  // more names than the cache keeps: the order is the same
  const many = Array.from({ length: 12000 }, (_, i) => 'n' + ((i * 7919) % 12000));
  const sorted = many.slice().sort(names.compare_database);
  for (let i = 1; i < sorted.length; i++) assert.ok(names.compare_database(sorted[i - 1], sorted[i]) <= 0);
});

test('names: scope paths read as the tree (SCP-0004)', () => {
  assert.equal(names.compare_name_paths([], []), 0);
  assert.ok(names.compare_name_paths(['DGA'], ['DGA', 'Apps']) < 0); // a scope before its children
  assert.ok(names.compare_name_paths(['DGA', 'Zeta'], ['DGA 2']) < 0); // and its children before the next sibling
  assert.ok(names.compare_name_paths(['Água'], ['agua 2']) < 0);
  assert.equal(names.compare_name_paths(['dga'], ['DGA']), 0); // the same name in another case is left to the caller
});

test('collation data: the generated tables read back', () => {
  assert.equal(collation.collation, 'en_US.UTF-8');
  assert.ok(collation.weights.split(' ').length > 1400 && collation.lower.split(' ').length > 100);
  assert.equal(Object.keys(entities).length, 2231);
  assert.equal(entities['amp;'], '&');
  assert.equal(entities.amp, '&');
  assert.equal(Object.getPrototypeOf(entities), Object.prototype);
  assert.ok(!Object.prototype.hasOwnProperty.call(entities, '__proto__'));
});

// ---- list orders (CTR-0011, CTR-0024, TND-0008)

const row = (id, o) => Object.assign({ id, number: 'N' + id, aka: '', supplier__name: null, scope__name: null, value: null,
  contract_date: null, starts_on: null, archived: false }, o);

test('list orders: none, one, absent values last both ways, ties to the default order, input untouched', () => {
  assert.deepEqual(orders.order('contracts', [], [['name', false]]), []);
  assert.deepEqual(orders.order('contracts', [row(1)], [['name', true]]).map((r) => r.id), [1]);
  const rows = [row(1, { aka: null }), row(2, { aka: 'b' }), row(3, { aka: '' }), row(4, { aka: 'B' }), row(5, { aka: '  ' }), row(6, { aka: 'á' })];
  const before = JSON.stringify(rows);
  // '  ' is text (not absent); 'b' and 'B' tie and keep the default order (newest id first); '' before none ascending
  assert.deepEqual(orders.order('contracts', rows, [['name', false]]).map((r) => r.id), [5, 6, 4, 2, 3, 1]);
  assert.deepEqual(orders.order('contracts', rows, [['name', true]]).map((r) => r.id), [4, 2, 6, 5, 1, 3]);
  assert.equal(JSON.stringify(rows), before);
  const values = [row(1, { value: null }), row(2, { value: 0 }), row(3, { value: 100 }), row(4, { value: null })];
  assert.deepEqual(orders.order('contracts', values, [['value', false]]).map((r) => r.id), [2, 3, 4, 1]);
  assert.deepEqual(orders.order('contracts', values, [['value', true]]).map((r) => r.id), [3, 2, 4, 1]);
});

test('list orders: the state of a contract, the rank of a tender, unknown columns and lists', () => {
  const rows = [row(1, { archived: true }), row(2, { number: '' }), row(3, { number: 'CTR-2026-001' }), row(4, { number: '12/2025' })];
  assert.deepEqual(orders.order('contracts', rows, [['state', false]]).map((r) => r.id), [4, 3, 2, 1]);
  assert.equal(orders.state_rank('lead'), 0);
  assert.equal(orders.state_rank('perdido'), 12);
  for (const s of ['nope', '', null, '__proto__', 'constructor']) assert.equal(orders.state_rank(s), 99);
  assert.equal(orders.ref_display({ reference: '', internal_id: 'DGA-1' }), 'DGA-1');
  assert.equal(orders.ref_display({ reference: 'R/1', internal_id: 'DGA-1' }), 'R/1');
  // a key of no column of the list is ignored; a list that does not exist is an error
  assert.deepEqual(orders.order('contracts', rows, [['__proto__', false], ['nope', true]]).map((r) => r.id), [4, 3, 2, 1]);
  for (const list of ['nope', '__proto__', 'constructor', '']) assert.throws(() => orders.order(list, [], []), /No list/);
  // the default orders: suppliers by name in the database's collation, case ignored
  const suppliers = [{ id: 1, name: 'zebra' }, { id: 2, name: 'Ábaco' }, { id: 3, name: 'acme' }];
  assert.deepEqual(orders.order('suppliers', suppliers, []).map((r) => r.id), [2, 3, 1]);
});

// The ids of a data folder are text (STO-0012): numbers of the migration ("9", "10") and random ones of the
// application. The last tie of every list is the id, as util.compareIds orders them (numbers first, by value; then the
// others as text), so equal rows come out in one order whatever order they came in; numeric ids keep the original's.
test('list orders: the last tie is the id, for ids that are not numbers too, both ways', () => {
  const ids = ['k2x', '10', 'a1', '9'];
  const expected = ['9', '10', 'a1', 'k2x'];
  for (const input of [ids, ids.slice().reverse()]) {
    const same = (o) => input.map((id) => Object.assign({ id }, o));
    assert.deepEqual(orders.order('suppliers', same({ name: 'Acme', group: '', n_contracts: 0 }), []).map((r) => r.id), expected);
    assert.deepEqual(orders.order('suppliers', same({ name: 'Acme', group: '', n_contracts: 0 }), [['name', true]]).map((r) => r.id), expected);
    assert.deepEqual(orders.order('people', same({ ref: 'CSA' }), []).map((r) => r.id), expected);
    assert.deepEqual(orders.order('titles', same({ name: 'Eng.' }), []).map((r) => r.id), expected);
    // contracts and tenders: the newest id first
    assert.deepEqual(orders.order('contracts', input.map((id) => row(id)), [['value', false]]).map((r) => r.id), expected.slice().reverse());
    assert.deepEqual(orders.order('tenders', same({ state_due: null }), []).map((r) => r.id), expected.slice().reverse());
  }
  // numbers, as the vectors give them, keep their numeric order
  assert.deepEqual(orders.order('suppliers', [{ id: 10, name: 'a' }, { id: 9, name: 'A' }], []).map((r) => r.id), [9, 10]);
  assert.deepEqual(orders.order('contracts', [row(9), row(10)], []).map((r) => r.id), [10, 9]);
});

// ---- money (CTR-0004)

test('money: empty, blank, maximum and over, negative, hostile', () => {
  for (const x of [null, undefined, '', ' ', '\u00a0', ' € ']) assert.equal(money.parse_euro(x), null);
  assert.equal(money.parse_euro('999.999.999.999,99'), 99999999999999);
  assert.throws(() => money.parse_euro('1.000.000.000.000'), /too large/);
  assert.equal(money.parse_euro('0,01'), 1);
  assert.throws(() => money.parse_euro('0,001'), /two decimals/);
  assert.equal(money.parse_euro('-5'), -500);
  assert.equal(money.parse_euro(12), 1200);
  for (const x of [{}, [], '__proto__', '1e3', 'NaN', 'Infinity', '0x1f', '1_000', '²', '½', '<b>1</b>']) {
    assert.throws(() => money.parse_euro(x), (e) => e instanceof Error && e.name === 'MoneyError', String(x));
  }
  assert.equal(money.format_euro(null), '');
  assert.equal(money.format_euro(undefined), '');
  assert.equal(money.format_euro(''), '');
  assert.equal(money.format_euro(0), '0,00\u00a0€');
  assert.equal(money.format_euro(-0), '-0,00\u00a0€');
  assert.equal(money.format_euro(99999999999999), '999.999.999.999,99\u00a0€');
  assert.equal(money.format_euro(-123456), '-1.234,56\u00a0€');
  for (const x of [NaN, Infinity, 'abc']) assert.throws(() => money.format_euro(x), /1\.250,50/);
});

test('money: what is written reads back', () => {
  for (const c of [0, 1, 99, 100, 123456, 100000000, 99999999999999]) assert.equal(money.parse_euro(money.format_euro(c)), c);
});

// ---- execution (CTR-0012, CTR-0013, CTR-0015)

test('execution: keys, blank and hostile', () => {
  assert.equal(X.parse_key(' 2026-q2 ').first, 4);
  assert.equal(X.parse_key('2026-M4-E').effort, true);
  assert.equal(X.parse_key('٢٠٢٦').year, 2026); // Python's \d and int() read any decimal digits
  for (const k of ['', ' ', '2026-Q0', '2026-Q5', '2026-M13', '2026-M00', '26', '20260', '2026-', '2026\ufeff', '__proto__', 'constructor']) {
    assert.equal(X.parse_key(k), null, k);
  }
  assert.equal(X.canonical_key(X.parse_key('2026-m4-E')), '2026-M04-e');
  const [items, invalid] = X.spread([['__proto__', 100, null, null], ['2026', null, null, null]], '2026-01-01', '2026-12-31', 'budget');
  assert.deepEqual(invalid, ['__proto__']);
  assert.equal(items.length, 1);
  assert.deepEqual(items[0].months.map((m) => m[2]), new Array(12).fill(0)); // no amount: every month gets 0
});

test('execution: the forecast adds up to the value to the cent', () => {
  const spans = [['2026-01-01', '2026-12-31'], ['2026-07-01', '2028-06-30'], ['2024-02-29', '2029-02-28'], ['2026-12-31', '2027-01-01'],
    ['2026-12-25', '2026-12-26']];
  for (const value of [1, 3, 100, 99999, 1234567, 99999999999999]) {
    for (const [a, b] of spans) {
      for (const mode of X.DISTRIBUTIONS) {
        const years = X.forecast_by_year(value, a, b, mode);
        if (years === null) continue;
        const total = Object.values(years).reduce((t, x) => t + Math.round(x * 100), 0);
        assert.equal(total, value, `${value} ${a} ${b} ${mode}`);
      }
    }
  }
  assert.equal(X.forecast_by_year(100, '2026-03-01', '2026-02-01', '24x7'), null); // an end before the start
  assert.equal(X.forecast_by_year(100, '2026-12-26', '2026-12-27', '9x5'), null); // a weekend with no working day
});

test('execution: Lisbon holidays, one year', () => {
  assert.deepEqual(X.holidays(2026), ['2026-01-01', '2026-04-03', '2026-04-05', '2026-04-25', '2026-05-01', '2026-06-04', '2026-06-10',
    '2026-06-13', '2026-08-15', '2026-10-05', '2026-11-01', '2026-12-01', '2026-12-08', '2026-12-25']);
});

// ---- price chart (CTR-0030)

const contract = (id, o) => Object.assign({ id, number: 'C-' + id, value: 120000, contract_date: null, starts_on: '2026-01-01', ends_on: '2026-12-31',
  real_starts_on: null, real_ends_on: null, charges: [] }, o);

test('price chart: none, one, without a value or a term, worth zero', () => {
  assert.equal(chart.build([], '2026-12-10'), null);
  assert.equal(chart.build([contract(1, { value: null })]), null);
  assert.equal(chart.build([contract(1, { ends_on: null })]), null);
  assert.equal(chart.build([contract(1, { starts_on: null })]), null);
  assert.equal(chart.build([contract(1, { ends_on: '2025-12-31' })]), null); // ends before it starts
  assert.equal(chart.build([contract(1, { value: 0 })]), null); // the original divides by zero
  const one = chart.build([contract(1)], '2026-12-10', null, () => 'Acme <b>');
  assert.equal(one.steps.length, 1);
  assert.equal(one.sums.length, 0);
  assert.equal(one.steps[0].info.price, 100); // 1.200 € over 12 months
  assert.match(one.steps[0].title, /^Contract C-1\nAcme <b>\n2026-01-01 → 2026-12-31 · 12,0 months\n1\.200,00\u00a0€ · 100,00\u00a0€\/month$/);
  assert.equal(one.summary.value, '1.200,00\u00a0€');
  assert.equal(one.ended, null);
});

test('price chart: calendar months, the end of a month and leap years', () => {
  assert.equal(chart.add_months('2026-01-31', 1), '2026-02-28');
  assert.equal(chart.add_months('2024-01-31', 1), '2024-02-29');
  assert.equal(chart.add_months('2026-03-31', -1), '2026-02-28');
  assert.equal(chart.add_months('2026-12-15', 1), '2027-01-15');
  assert.equal(chart.months_between('2026-01-01', '2027-01-01'), 12);
  assert.equal(chart.months_between('2026-01-31', '2026-02-28'), 1);
  assert.equal(chart.months_between('2026-01-01', '2026-01-16'), 15 / 31);
});

// ---- budgeting (CTR-0014, CTR-0015, CTR-0016)

const budget = (o) => Object.assign({ value: 1000000, starts_on: '2026-01-01', ends_on: '2027-12-31', contract_date: null, real_starts_on: null,
  real_ends_on: null, forecast_dist: 'manual', charges: [] }, o);
const keyed = (charges) => Object.fromEntries(charges.map((c) => [c.key, [c.forecast, c.plan, c.real]]));
const listed = (charges) => charges.map((c) => [c.key, c.forecast, c.plan, c.real]);

test('budgeting: refusals change nothing, whatever was written before them', () => {
  const c = budget({ value: 100000, charges: [{ key: '2026', forecast: 90000, plan: null, real: null }, { key: '2027', forecast: 30000, plan: null, real: null }] });
  const before = JSON.stringify(c);
  // setting 2027 writes it, then finds that 2026 and 2027 pass the value when balancing into 2028: nothing is kept
  const term = budget(Object.assign({}, c, { ends_on: '2028-12-31' }));
  assert.throws(() => B.set_budget_amount(term, 2027, 'forecast', 20000), /forecast of the other years is 100\.00 above the value of the contract, so 2028 would need a negative forecast/);
  assert.equal(JSON.stringify(c), before);
  for (const [field, amount, message] of [['value', 1, /Unknown amount/], ['__proto__', 1, /Unknown amount/], ['forecast', -1, /positive amount/],
    ['forecast', 0.5, /two decimals/], ['forecast', NaN, /positive amount/], ['forecast', '100', /positive amount/], ['forecast', 2 ** 53, /positive amount/]]) {
    assert.throws(() => B.set_budget_amount(c, 2026, field, amount), (e) => e.name === 'BudgetError' && message.test(e.message), field + ' ' + amount);
  }
  assert.throws(() => B.set_budget_amount(c, 2030, 'plan', 1), /2030 is not a year of this contract/);
  assert.equal(JSON.stringify(c), before);
});

test('budgeting: zero, one and many years; the rest goes to the next year', () => {
  const c = budget({});
  assert.deepEqual(keyed(B.set_budget_amount(c, 2026, 'plan', 400000)), { 2026: [null, 400000, null], 2027: [null, 600000, null] });
  assert.deepEqual(keyed(B.set_budget_amount(c, 2026, 'plan', 0)), { 2026: [null, 0, null], 2027: [null, 1000000, null] });
  assert.deepEqual(keyed(B.set_budget_amount(c, 2027, 'plan', 5)), { 2027: [null, 5, null] }); // the last year: no next one
  assert.deepEqual(keyed(B.set_budget_amount(c, 2026, 'real', 5)), { 2026: [null, null, 5] }); // the real is not balanced
  const cleared = B.set_budget_amount(budget({ charges: [{ key: '2026', forecast: 5, plan: null, real: null }] }), 2026, 'forecast', null);
  assert.deepEqual(keyed(cleared), { 2027: [1000000, null, null] }); // an empty year is dropped
  assert.deepEqual(B.term_years(budget({ ends_on: null })), []);
  assert.deepEqual(B.term_years(budget({ starts_on: '2026-05-01', ends_on: '2026-04-01' })), []);
  assert.deepEqual(B.term_years(budget({ starts_on: null, contract_date: '2025-11-15' })), [2025, 2026, 2027]);
  assert.deepEqual(B.term_years(budget({ real_ends_on: '2029-01-31' })), [2026, 2027, 2028, 2029]);
});

test('budgeting: periods by any spelling, hostile keys, delete', () => {
  const c = budget({ charges: [{ key: '2026-m4', forecast: 7, plan: null, real: null }, { key: '__proto__', forecast: 1, plan: null, real: null }] });
  assert.deepEqual(listed(B.set_period(c, ' 2026-M04 ', 1, 2, 3)), [['2026-m4', 1, 2, 3], ['__proto__', 1, null, null]]); // keeps its key
  assert.deepEqual(listed(B.set_period(c, '2026-q2', 5, null, null))[2], ['2026-Q2', 5, null, null]); // a new one is canonical
  assert.deepEqual(listed(B.set_period(c, '2026-M4', null, null, null)), [['__proto__', 1, null, null]]); // none left: deleted
  assert.throws(() => B.set_period(c, '2026', 1, null, null), /2026 is a year/);
  assert.throws(() => B.set_period(c, '__proto__', 1, null, null), /'__proto__' is not a period/);
  assert.throws(() => B.set_period(c, '2026-Q2', -1, null, null), /positive amounts/);
  assert.deepEqual(listed(B.delete_period(c, '__proto__')), [['2026-m4', 7, null, null]]); // not a year: a period of the contract
  assert.throws(() => B.delete_period(c, '2026-M04'), /'2026-M04' is not a period of this contract/); // the key as written
  assert.throws(() => B.delete_period(budget({ charges: [{ key: '2026', forecast: 1, plan: null, real: null }] }), '2026'), /not a period/);
  const table = B.budget_table(c);
  assert.deepEqual(table.other.map((o) => o.key), ['2026-m4', '__proto__']);
  assert.equal(table.totals.forecast, 0);
  assert.equal(table.missing.forecast, 1000000);
});

test('budgeting: the distribution of the forecast', () => {
  const d = B.distribute_forecast(budget({ charges: [{ key: '2026', forecast: 5, plan: 7, real: null }] }), 'monthly');
  assert.deepEqual(d.years, { 2026: 458333, 2027: 541667 }); // 11 and 13 of 24 months: December of 2026 is paid in 2027
  assert.deepEqual(keyed(d.charges), { 2026: [458333, 7, null], 2027: [541667, null, null] });
  assert.equal(d.forecast_dist, 'monthly');
  assert.deepEqual(B.distribute_forecast(budget({}), 'manual'), { years: {}, charges: [], forecast_dist: 'manual' });
  for (const mode of ['', 'weekly', '__proto__', null]) assert.throws(() => B.distribute_forecast(budget({}), mode), /Unknown distribution/);
  assert.throws(() => B.distribute_forecast(budget({ value: null }), '24x7'), /needs the value/);
  assert.throws(() => B.distribute_forecast(budget({ starts_on: '2026-12-26', ends_on: '2026-12-27' }), '9x5'), /nothing to count/);
});

// ---- the sanitiser (JRN-0002, JRN-0003, JRN-0005, JRN-0006)

// What clean() may write: these tags, these attributes and nothing else; text has no < or > left
const ALLOWED = [
  /<\/?(?:p|br|strong|em|u|s|code|pre|blockquote|hr|ul|ol|li|table|thead|tbody|tr|h2|h3|h4)>/g,
  /<\/(?:td|th|a)>/g,
  /<(?:td|th)(?: colspan="[1-9]\p{Nd}?")?(?: rowspan="[1-9]\p{Nd}?")?>/gu,
  /<a href="(?:https?:\/\/|mailto:|\/(?!\/)|#)[^"<>\s]*"(?: rel="noopener noreferrer" target="_blank")?>/gi,
  /<img src="images\/[a-z0-9][a-z0-9-]{0,39}\.(?:png|jpg|gif|webp)" alt="[^"<>]*">/g
];
function assertSafe(out, input) {
  let rest = out;
  for (const re of ALLOWED) rest = rest.replace(re, '');
  assert.ok(!/[<>]/.test(rest), 'markup left in ' + JSON.stringify(out) + ' from ' + JSON.stringify(input));
  // the links themselves (an escaped "<a href=…" in the text is only text)
  assert.ok(!/javascript:|vbscript:|data:/i.test(out.match(/<a href="[^"]*"/g)?.join('') || ''), JSON.stringify(out));
}

test('richtext: pictures of the data folder only', () => {
  assert.equal(RT.clean('<img src="images/12.png" alt="a&quot;b">'), '<img src="images/12.png" alt="a&quot;b">');
  assert.equal(RT.clean('<img src=" images/a-1.webp ">'), '<img src="images/a-1.webp" alt="">');
  for (const src of ['images/12.svg', 'images/12.PNG', '../images/1.png', 'images/1.png?x', 'images/_x.png', 'images/.png', '/images/1.png',
    'images/1.png/', 'IMAGES/1.png', 'images/' + 'a'.repeat(41) + '.png', '/t/exemplo/contracts/images/12/', 'https://x/images/1.png',
    'data:image/png;base64,AAAA', 'blob:https://x/1', 'images/1.png\'', 'images/1.png\u0000', 'javascript:alert(1)//images/1.png']) {
    assert.equal(RT.clean(`<img src="${src}">`), '', src);
  }
  assert.equal(RT.clean('<img src="images/1.png" alt="' + 'é'.repeat(250) + '">'), '<img src="images/1.png" alt="' + 'é'.repeat(200) + '">');
});

test('richtext: empty, blank, the maximum and over', () => {
  for (const x of [null, undefined, '', ' ', '<p> </p>', '<p>&nbsp;</p>', '<br><hr>', '<!-- x -->']) assert.equal(RT.clean(x), '');
  const at = (n) => '<p>' + 'x'.repeat(n - 7) + '</p>';
  assert.equal(RT.checked(at(RT.NOTES_MAX)).length, RT.NOTES_MAX);
  assert.throws(() => RT.checked(at(RT.NOTES_MAX + 1)), (e) => e.name === 'RichtextError' && /100 000 characters/.test(e.message));
  // characters, not UTF-16 units
  assert.equal(RT.checked('<p>' + '😀'.repeat(RT.NOTES_MAX - 7) + '</p>').length, 2 * (RT.NOTES_MAX - 7) + 7);
});

test('richtext: prototype names as tags, attributes and entities', () => {
  for (const html of ['<constructor>a</constructor>', '<__proto__ x=1>b', '<toString>c', '<p __proto__="x" constructor=y>d</p>',
    '<a href="https://x" __proto__="javascript:1">e</a>', '&__proto__; &constructor; &toString;', '<hasOwnProperty>f']) {
    const out = RT.clean(html);
    assertSafe(out, html);
  }
  assert.equal(RT.clean('<p __proto__="x">d</p>'), '<p>d</p>');
  assert.equal(RT.clean('&__proto__; &constructor;'), '&amp;__proto__; &amp;constructor;');
});

test('richtext: a fuzz of hostile fragments keeps only the allow-list, and cleaning again changes nothing', () => {
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pieces = ['<p>', '</p>', '<b>', '</b>', "<a href='https://x'>", '<a href="javascript:x">', '<a href=" java\nscript:x">', '</a>',
    "<img src='images/1.png' alt='\"><script>'>", '<img src=x onerror=y>', '<script>', '</script>', '<style>', '</style>', '<!--', '-->',
    '--!>', '<!', '<?', '>', '<', '</', '&', '&amp;', '&lt', '&#60;', '&#x3c', '&eacute', '&notin;', "'", '"', '=', ' ', '\n', '\t', '/', 'x',
    'é', '😀', '<li>', '<ul>', '</ul>', '<td colspan=2>', '<table>', '</table>', '<xmp>', '</xmp>', '<textarea>', '</textarea>', '<svg>',
    '</svg>', '<br/>', '<hr>', '<pre>', '</pre>', '<code>', '<h1>', '<div>', '</div>', '<P>', '<A HREF=#X>', '<![CDATA[', ']]>',
    '<!DOCTYPE x>', 'onclick=', '<p x=', '<p\u0000>', "<a href='/x' onclick='y'>", "<td rowspan='99'>", '<plaintext>', '<noscript>',
    '</noscript>', '<iframe>', '&#0;', '&#x110000;', "<a href='#&quot;>'>", '<a href="&#106;avascript:x">', '<a href="//evil">',
    '<IMG SRC="images/1.png">', '<math>', '<template>', '<object>', '<embed>', '<base href=x>', '<form>', '<input onfocus=x>', '[[tender:1]]'];
  for (let n = 0; n < 5000; n++) {
    let html = '';
    for (let k = 1 + Math.floor(random() * 24); k > 0; k--) html += pieces[Math.floor(random() * pieces.length)];
    const out = RT.clean(html);
    assertSafe(out, html);
    assert.equal(RT.clean(out), out, 'cleaning again changes ' + JSON.stringify(html));
    assertSafe(RT.render(html, (t) => t), html);
  }
});

test('richtext: very long and deeply nested notes take linear time', () => {
  for (const html of ['<b>'.repeat(33000) + 'x' + '</i>'.repeat(16000), '<p>' + '<b>x'.repeat(20000), '</a'.repeat(30000), '<!--'.repeat(25000),
    "<a href='".repeat(14000), '&'.repeat(100000), '<' + 'a"'.repeat(50000), '<td colspan='.repeat(8000), '&#x3c;'.repeat(16000)]) {
    const t = Date.now();
    assertSafe(RT.clean(html), html.slice(0, 40));
    RT.render(html, (s) => s);
    assert.ok(Date.now() - t < 2000, html.slice(0, 20) + ' took ' + (Date.now() - t) + ' ms');
  }
});

test('richtext: links in text only, never inside a link, pre or code', () => {
  const link = (t) => t.replace('[[x]]', '<a href="#/x">x</a>');
  assert.equal(RT.render('<p>[[x]]</p>', link), '<p><a href="#/x">x</a></p>');
  for (const html of ['<pre>[[x]]</pre>', '<code>[[x]]</code>', '<a href="#y">[[x]]</a>', '<pre><b>[[x]]</b></pre>']) {
    assert.ok(!RT.render(html, link).includes('#/x'), html);
  }
  assert.ok(RT.render('<pre>a</pre>[[x]]', link).includes('#/x')); // once closed, links are made again
  assert.equal(RT.render('<script>[[x]]</script>', link), '');
});

test('richtext: plain text as notes', () => {
  assert.equal(RT.from_plain(null), '');
  assert.equal(RT.from_plain(' \n\n '), '');
  assert.equal(RT.from_plain('a\n\nb\nc'), '<p>a</p><p>b<br>c</p>');
  assert.equal(RT.from_plain('<script>x</script> & "q"'), '<p>&lt;script&gt;x&lt;/script&gt; &amp; "q"</p>');
});

// ---- journal links (CTR-0019)

const lookup = {
  contract: (k) => (k.toUpperCase() === '12/DGA/2025' ? { id: 'c1', title: '12/DGA/2025 - <b>"x"</b>', archived: false } : null),
  person: (k) => (k.toLowerCase() === 'csa' ? { label: "CSA - O'Neil" } : null),
  tender: (id) => (id === '1' ? { title: 'T & <i>', archived: true } : null),
  supplier: (id) => (id === '7' ? { name: '<script>alert(1)</script>' } : null),
  scope: (id) => (id === '3' ? { name: 'Scope' } : null)
};

test('journal links: labels and names are escaped, addresses are this application\'s', () => {
  assert.equal(J.link_tokens('[[contract:12/dga/2025]]', lookup),
    '<a class="jlink jlink-contract" href="#/contracts/c1">12/DGA/2025 - &lt;b&gt;&quot;x&quot;&lt;/b&gt;</a>');
  assert.equal(J.link_tokens('[[person:CSA]]', lookup), '<a class="jlink jlink-person" href="#/contracts/people">CSA - O&#x27;Neil</a>');
  assert.equal(J.link_tokens('[[supplier:7]]', lookup), '<a class="jlink jlink-supplier" href="#/contracts/suppliers">&lt;script&gt;alert(1)&lt;/script&gt;</a>');
  assert.equal(J.link_tokens('[[tender:0001]]', lookup),
    '<a class="jlink jlink-tender" href="#/tenders/1">T &amp; &lt;i&gt;</a> <span class="badge archived">archived</span>');
  assert.equal(J.link_tokens('[[report:Workflow|o mapa]]', lookup), '<a class="jlink jlink-report" href="#/workflow">o mapa</a>');
  assert.equal(J.render('<b>\r\n[[scope:3]]</b>', lookup), '&lt;b&gt;<br><a class="jlink jlink-scope" href="#/scopes">Scope</a>&lt;/b&gt;');
  assert.equal(J.render(null, lookup), '');
});

test('journal links: missing, hostile and the borders of a token', () => {
  const missing = (s) => `<span class="jlink jlink-missing" title="Not found">${s}</span>`;
  for (const k of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'nope']) {
    assert.equal(J.link_tokens(`[[report:${k}]]`, lookup), missing('report:' + k));
  }
  assert.equal(J.link_tokens('[[tender:123456789]]', lookup), missing('tender:123456789')); // 9 digits: looked up
  assert.equal(J.link_tokens('[[tender:1234567890]]', lookup), missing('tender:1234567890')); // 10: never
  assert.equal(J.link_tokens('[[tender:²]]', lookup), missing('tender:²')); // the original fails on it
  assert.equal(J.link_tokens('[[tender:١]]', lookup).includes('href="#/tenders/1"'), true); // a decimal digit of any script
  assert.equal(J.link_tokens('[[tender:x|<b>]]', lookup), missing('&lt;b&gt;'));
  assert.equal(J.link_tokens('[[tender:1|' + 'y'.repeat(81) + ']]', lookup), '[[tender:1|' + 'y'.repeat(81) + ']]');
  assert.equal(J.link_tokens('[[tender:1|' + '😀'.repeat(80) + ']]', lookup).startsWith('<a '), true); // 80 characters, not units
  assert.equal(J.link_tokens('[[other:1]] [[tender:]] [[tender:1|]] [[tender:1\n]]', lookup), '[[other:1]] [[tender:]] [[tender:1|]] [[tender:1\n]]');
  let calls = 0;
  const counting = Object.assign({}, lookup, { tender: (id) => { calls++; return lookup.tender(id); } });
  J.link_tokens('[[tender:1]] [[tender:1|a]] [[tender:1]]', counting);
  assert.equal(calls, 1); // looked up once per text
});

// ---- findings of the security review of M3b

// Python's str.strip() is linear; the port's first strip was quadratic in a run of white space that does not end the
// text, which a hostile note, attribute or charge key reached.
test('strip: a long run of white space inside a value takes linear time', () => {
  const run = ' '.repeat(100000);
  const time = (f) => { const t = Date.now(); f(); return Date.now() - t; };
  assert.ok(time(() => RT.render('<a href="x' + run + 'y">z</a>', (t) => t)) < 500);
  assert.ok(time(() => RT.render('<img src="images/a.png' + run + 'y"><td rowspan="1' + run + '2">', (t) => t)) < 500);
  assert.ok(time(() => RT.clean('<p>' + run + 'x</p>')) < 500);
  assert.ok(time(() => RT.from_plain(run + 'x' + run + 'y')) < 500);
  assert.ok(time(() => assert.equal(X.parse_key('x' + run + 'y'), null)) < 500);
  assert.ok(time(() => assert.throws(() => B.set_period({ charges: [] }, 'x' + run + 'y', 1, null, null), B.BudgetError)) < 500);
  // still Python's strip: its white space at both ends, the inside kept
  assert.equal(D.strip(' \t\x1c\x85\u3000a b\u2029\n'), 'a b');
  assert.equal(D.strip('\ufeffa\ufeff'), '\ufeffa\ufeff'); // U+FEFF is not white space in Python
  assert.equal(D.strip(''), '');
  assert.equal(D.strip(' \n '), '');
});

// A tick or a month past 9999 was written with five digits and compared as text, before every day of 9999: the chart
// of a contract that ends in 9999 never stopped. It runs in another process so that a hang fails instead of stopping
// the tests.
test('price chart: a contract that ends in 9999 is drawn and the chart ends', () => {
  const { spawnSync } = require('node:child_process');
  const code = `const chart = require(${JSON.stringify(require.resolve('../app/js/domain/price-chart.js'))});
    for (const end of ['9999-12-31', '9999-12-30', '9999-01-01']) {
      const c = chart.build([{ id: 1, number: 'C-1', value: 120000, contract_date: null, starts_on: '2020-01-01', ends_on: end,
        real_starts_on: null, real_ends_on: null, charges: [] }], '2026-12-10');
      if (!c || c.steps.length !== 1 || !(c.ticks.length < 2000)) throw new Error(end); // a tick every 5 years at most
    }`;
  const r = spawnSync(process.execPath, ['--max-old-space-size=200', '-e', code], { timeout: 10000, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || 'did not end');
});

test('execution: December of 9999 is inside a term that reaches it', () => {
  const [items] = X.spread([['9999-M12', 10000, null, null], ['9999-Q4', 30000, null, null]],
    '9999-01-01', '9999-12-31', 'budget');
  assert.equal(items.find((e) => e.key === '9999-M12').outside, false);
  assert.deepEqual(items.find((e) => e.key === '9999-Q4').months.map((m) => m[1]), [10, 11, 12]);
  assert.equal(D.number('10000-01-01'), D.number('9999-12-31') + 1);
});

// The original keeps a path link "/\host", which a browser reads as "//host": another site, or a network share under
// file://. The port keeps no path with a backslash.
test('richtext: a path link cannot leave the application', () => {
  for (const href of ['/\\evil.com/x', '&#x2F;&#x5C;evil.com', '/\\\\evil', '/x\\y', '//evil.com', '/\t/evil.com', ' /\\evil.com']) {
    assert.equal(RT.clean('<a href="' + href + '">x</a>'), 'x', href);
    assert.ok(!/<a /.test(RT.render('<a href="' + href + '">x</a>', (t) => t)), href);
  }
  assert.equal(RT.clean('<a href="/contracts/1">x</a>'), '<a href="/contracts/1">x</a>');
  assert.equal(RT.clean('<a href="#/contracts/1">x</a>'), '<a href="#/contracts/1">x</a>');
});

// digits() reads decimal digits only: anything else is not a number, as Python's int() refuses it.
test('days: digits of any script, and nothing else', () => {
  assert.equal(D.digits('2026'), 2026);
  assert.equal(D.digits('٢٠٢٦'), 2026);
  assert.equal(D.digits('𝟐𝟎'), 20);
  for (const x of ['', 'a1', '1 ', '\0', '\0' + '1', '²', '-1']) assert.ok(Number.isNaN(D.digits(x)), JSON.stringify(x));
});

// The original drops tags with re.sub("<[^>]*>"), which retries from every "<" when no ">" follows: quadratic over a
// run of "<" without an end. The port gives the same text in linear time.
test('richtext: the text of a note with many unclosed "<" takes linear time', () => {
  const t = Date.now();
  assert.equal(RT.text_of('<'.repeat(100000)), '<'.repeat(100000));
  assert.equal(RT.text_of('a<b'.repeat(50000) + '>c'), 'a c');
  assert.ok(Date.now() - t < 500);
  assert.equal(RT.text_of('<p>a</p><<b>c>d<'), 'a c>d<');
  assert.equal(RT.text_of('x<>y<'), 'x y<');
});
