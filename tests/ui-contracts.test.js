// The contract pages drawn from a context as the shell gives it (list.html, detail.html/_detail.html, _budget.html,
// form.html) and their forms and actions run against a folder in memory: no contract, one, many, more than a page and
// more than "show all" shows; every filter alone and together; the search with accents, case and markup; each sort;
// a contract with no dates, value or supplier; inheritance with cycles and missing records; the journal with todos,
// notes and links; each role and a folder open for reading; a refused form; every refusal of the services; an id that
// is no record; hostile text from the folder.
// @relation(CTR-0002, scope=file)
// @relation(CTR-0003, scope=file)
// @relation(CTR-0004, scope=file)
// @relation(CTR-0005, scope=file)
// @relation(CTR-0006, scope=file)
// @relation(CTR-0010, scope=file)
// @relation(CTR-0011, scope=file)
// @relation(CTR-0014, scope=file)
// @relation(CTR-0017, scope=file)
// @relation(CTR-0018, scope=file)
// @relation(CTR-0019, scope=file)
// @relation(CTR-0022, scope=file)
// @relation(CTR-0031, scope=file)
// @relation(CTR-0032, scope=file)
// @relation(CTR-0033, scope=file)
// @relation(UI-0005, scope=file)
// @relation(UI-0009, scope=file)
// @relation(UI-0010, scope=file)
// @relation(UI-0014, scope=file)
// @relation(UI-0016, scope=file)
// @relation(UI-0023, scope=file)
// @relation(STO-0007, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const C = require('../app/js/ui/pages/contracts.js');
const R = require('../app/js/ui/router.js');
const { Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');

const s = (x) => String(x);
const HOSTILE = H.HOSTILE, ESCAPED = H.ESCAPED;

// a contract file: strings quoted, days, booleans and lists as TOML writes them; `extra`: more text (journal, charges)
function contract(o, extra = '') {
  return Object.entries(o).map(([k, v]) => k + ' = ' + (Array.isArray(v) ? JSON.stringify(v) : typeof v === 'boolean' || /_on$|^contract_date$/.test(k) ? v : H.toml(v))).join('\n') + '\n' + extra;
}
const scope = (id, name, parent) => ({ id, name, parent });
const fold = (o) => H.model(H.folder(o));
const listOf = (m, hash, opts) => s(C.list.render(H.ctx(m, Object.assign({ hash: hash || '#/contracts' }, opts))));
const detailOf = (m, id, opts) => s(C.detail.render(H.ctx(m, Object.assign({ hash: '#/contracts/' + id }, opts))));
const formOf = (m, id, opts) => s((id ? C.edit : C.create).render(H.ctx(m, Object.assign({ hash: id ? '#/contracts/' + id + '/edit' : '#/contracts/new' }, opts))));
const numbers = (out) => [...out.matchAll(/<td class="nowrap row-link"><a data-detail href="#\/contracts\/([^"]+)">/g)].map((x) => x[1]);
const summary = (out) => /<p class="muted">(\d+ contracts?) · total <strong>([^<]*)<\/strong>/.exec(out).slice(1).map((v) => v.replace(/\u00a0/g, ' '));
const rx = (t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

// the folder most tests share: DGA > Apps (Adobe, Outsystems) and Formação; two suppliers; people ADM, EDI, VIE, JPM
const base = (contracts, extra = {}) => Object.assign({
  scopes: [scope('1', 'DGA'), scope('2', 'Apps', '1'), scope('3', 'Adobe', '2'), scope('4', 'Outsystems', '2'), scope('5', 'Formação', '1')],
  suppliers: [{ id: 's1', name: 'Acme' }, { id: 's2', name: 'ábaco' }],
  people: [{ id: 'p1', ref: 'JPM', name: 'João' }], contracts
}, extra);
const four = () => fold(base({
  c1: contract({ number: '10/2024', contract_date: '2024-03-01', aka: 'Adobe CC', value: '1000.00', scope: '3', supplier: 's1', manager: 'p1', starts_on: '2024-04-01', ends_on: '2025-03-31' }),
  c2: contract({ number: 'ctr-2025-001', contract_date: '2025-05-01', aka: 'Outsystems', value: '3000.50', scope: '4', supplier: 's2' }),
  c3: contract({ number: '5/2022', contract_date: '2022-02-01', description: 'Formação de utilizadores', value: '500.00', scope: '5', supplier: 's1', archived: true }),
  c4: contract({ number: '', aka: 'Sem número ni data' })
}));

// ---- the list

test('list: no contract says so, counts zero and offers New contract to editors only', () => {
  const m = fold({});
  for (const who of ['a', 'e']) {
    const out = listOf(m, '#/contracts', { who });
    assert.match(out, /<h1>Contracts<\/h1>/);
    assert.match(out, /<a class="button" href="#\/contracts\/new">New contract<\/a>/);
    assert.match(out, /<p class="muted">No contracts match\.<\/p>/);
    assert.deepEqual(summary(out), ['0 contracts', '0,00 €']);
    assert.doesNotMatch(out, /<table|class="pager"|Clear sort/);
    assert.match(out, /data-detail-mode="panel"/, 'the switch of detail_mode.html');
    assert.match(out, /<div id="split-layout" class="split-layout"><div class="split-main">/);
    assert.match(out, /<aside id="detail-panel" class="detail-panel" hidden aria-label="Detail">/);
  }
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }, { who: 'e', readOnly: true }]) {
    assert.doesNotMatch(listOf(m, '#/contracts', opts), /New contract/, JSON.stringify(opts));
  }
  assert.equal(C.list.title(), 'Contracts');
  assert.deepEqual(C.listRows(m), []);
});

test('list: one contract, every cell as list.html draws it, and the empty ones as its fallbacks', () => {
  const m = fold(base({ c1: contract({ number: '10/2024', contract_date: '2024-03-01', aka: 'Adobe CC', value: '1250.50', scope: '3', supplier: 's1', starts_on: '2024-04-01', ends_on: '2025-03-31' }) }));
  const out = listOf(m, '#/contracts');
  assert.deepEqual(summary(out), ['1 contract', '1.250,50 €']);
  assert.match(out, /<td class="nowrap row-link"><a data-detail href="#\/contracts\/c1">10\/2024<\/a><\/td>/);
  assert.match(out, /<td>Adobe CC<\/td>/);
  assert.match(out, /<td><a href="#\/contracts\?state=all&amp;supplier=s1" title="All contracts of Acme">Acme<\/a><\/td>/);
  assert.match(out, /<td><a href="#\/contracts\?state=all&amp;scope=3" title="All contracts of Adobe">Adobe<\/a><\/td>/);
  assert.match(out, /<td class="num">1\.250,50[\s\u00a0]€<\/td>/);
  assert.match(out, /<td class="nowrap">2024-03-01<\/td>\s*<td class="nowrap">2024-04-01 → 2025-03-31<\/td>\s*<td><span class="badge active">active<\/span><\/td>/);
  // nothing known: a dash for the number, "(no name)", empty cells, no arrow
  const bare = listOf(fold(base({ c9: contract({ number: ' ' }) })), '#/contracts?state=all');
  assert.match(bare, /<a data-detail href="#\/contracts\/c9">—<\/a>/);
  assert.match(bare, /<td>\(no name\)<\/td>\s*<td><\/td>\s*<td><\/td>\s*<td class="num"><\/td>\s*<td class="nowrap"><\/td>\s*<td class="nowrap"><\/td>\s*<td><span class="badge planned">planned<\/span>/);
  // the short name, else the description as it is
  const desc = listOf(fold(base({ c9: contract({ number: '1', description: 'Só descrição' }) })));
  assert.match(desc, /<td>Só descrição<\/td>/);
  const onlyStart = listOf(fold(base({ c9: contract({ number: '1', ends_on: '2025-01-01' }) })));
  assert.match(onlyStart, /<td class="nowrap"> → 2025-01-01<\/td>/);
});

test('list: the state decides what is there (active by default, an unknown state is active, archived wins over planned)', () => {
  const m = four();
  assert.deepEqual(numbers(listOf(m)), ['c1']);
  assert.deepEqual(numbers(listOf(m, '#/contracts?state=planned')).sort(), ['c2', 'c4']);
  assert.deepEqual(numbers(listOf(m, '#/contracts?state=archived')), ['c3']);
  assert.deepEqual(numbers(listOf(m, '#/contracts?state=all')).sort(), ['c1', 'c2', 'c3', 'c4']);
  for (const bad of ['bogus', '', 'ALL', 'Active ', '__proto__']) assert.deepEqual(numbers(listOf(m, '#/contracts?state=' + encodeURIComponent(bad))), ['c1'], bad);
  const m2 = fold(base({ c1: contract({ number: 'ctr-2025-009', archived: true }), c2: contract({ number: '', archived: true }) }));
  assert.deepEqual(numbers(listOf(m2, '#/contracts?state=planned')), [], 'an archived planned contract is archived, not planned');
  assert.deepEqual(numbers(listOf(m2, '#/contracts?state=archived')).sort(), ['c1', 'c2']);
  assert.match(listOf(m2, '#/contracts?state=archived'), /<span class="badge archived">archived<\/span>/);
  // the selected state in the box
  assert.match(listOf(m, '#/contracts?state=planned'), /<option value="planned" selected>Planned<\/option>/);
  assert.match(listOf(m, '#/contracts?state=nope'), /<option value="active" selected>Active<\/option>/);
});

test('list: the default order is the newest contract date first, those without a date last, the newest id first among equals', () => {
  const m = fold(base({
    a: contract({ number: '1', contract_date: '2024-01-01' }), b: contract({ number: '2', contract_date: '2025-01-01' }),
    c: contract({ number: '3' }), d: contract({ number: '4', contract_date: '2025-01-01' }), '10': contract({ number: '5' }), '9': contract({ number: '6' })
  }));
  assert.deepEqual(numbers(listOf(m, '#/contracts?state=all')), ['d', 'b', 'a', 'c', '10', '9']);
});

test('list: sorted by each header, up to three keys, value and dates absent last whichever way, unknown keys ignored', () => {
  const m = four();
  const ids = (q) => numbers(listOf(m, '#/contracts?state=all&sort=' + q));
  assert.deepEqual(ids('number'), ['c1', 'c3', 'c2', 'c4'], 'digits before letters, none last');
  assert.deepEqual(ids('-number'), ['c2', 'c3', 'c1', 'c4'], 'none last whichever way');
  assert.deepEqual(ids('value'), ['c3', 'c1', 'c2', 'c4']);
  assert.deepEqual(ids('-value'), ['c2', 'c1', 'c3', 'c4']);
  assert.deepEqual(ids('supplier,-value'), ['c2', 'c1', 'c3', 'c4'], 'ábaco before Acme; inside Acme the dearest first');
  assert.deepEqual(ids('-date'), ['c2', 'c1', 'c3', 'c4']);
  assert.deepEqual(ids('date'), ['c3', 'c1', 'c2', 'c4']);
  assert.deepEqual(ids('period'), ['c1', 'c2', 'c3', 'c4'], 'those without a start keep the default order');
  assert.deepEqual(ids('state'), ['c1', 'c2', 'c4', 'c3'], 'active, planned, archived');
  assert.deepEqual(ids('-state'), ['c3', 'c2', 'c4', 'c1']);
  assert.deepEqual(ids('name'), ['c1', 'c2', 'c4', 'c3'], 'the short name only: c3 has none');
  assert.deepEqual(ids('scope'), ['c1', 'c3', 'c2', 'c4'], 'Adobe, Formação, Outsystems, none');
  assert.deepEqual(ids('bogus,__proto__,value'), ['c3', 'c1', 'c2', 'c4']);
  assert.deepEqual(ids('value,value,-value,supplier,scope'), ['c3', 'c1', 'c2', 'c4'], 'a repeat is dropped, three keys at most');
  const out = listOf(m, '#/contracts?state=all&sort=-value');
  assert.match(out, /<p class="muted">4 contracts · total <strong>[^<]*<\/strong> · <a href="#\/contracts\?state=all">Clear sort<\/a><\/p>/);
  assert.match(out, /<th scope="col" class="num" aria-sort="descending">/);
  assert.doesNotMatch(listOf(m, '#/contracts?state=all'), /Clear sort/);
});

test('list: the search matches every word in the number, name, description, supplier or scope, ignoring case and accents as PostgreSQL does', () => {
  const m = four();
  const ids = (q) => numbers(listOf(m, '#/contracts?state=all&q=' + encodeURIComponent(q))).sort();
  assert.deepEqual(ids('ADOBE'), ['c1'], 'name, in any case');
  assert.deepEqual(ids('adobe acme'), ['c1'], 'every word, in different fields');
  assert.deepEqual(ids('adobe ábaco'), []);
  assert.deepEqual(ids('ÁBACO'), ['c2'], 'the supplier name; upper() folds the case of accents');
  assert.deepEqual(ids('abaco'), [], 'accents are not ignored by icontains');
  assert.deepEqual(ids('dga'), [], 'only the scope the contract is in, not its parents');
  assert.deepEqual(ids('formação'), ['c3'], 'description and scope name');
  assert.deepEqual(ids('2025-001'), ['c2'], 'number');
  assert.deepEqual(ids('   '), ['c1', 'c2', 'c3', 'c4'], 'blanks filter nothing');
  assert.deepEqual(ids('  adobe    cc '), ['c1']);
  for (const q of ['%', '_', '\\', "' OR 1=1 --", '<script>', '[[contract:x]]', '(', '*', '.*', 'a|b']) assert.doesNotThrow(() => ids(q), q);
  assert.deepEqual(ids('%'), [], '% is a character, not a wildcard');
  assert.deepEqual(ids('.*'), []);
  const out = listOf(m, '#/contracts?q=' + encodeURIComponent(HOSTILE));
  assert.doesNotMatch(out, /<img/);
  assert.match(out, new RegExp('<input type="search" name="q" value="' + ESCAPED.replace(/[()]/g, '\\$&') + '"'));
  assert.match(listOf(m, '#/contracts?q=%20%20adobe%20%20cc%20'), /name="q" value="adobe cc"/, 'the words are collapsed');
});

test('list: filters by scope (with its sub-scopes), supplier, manager and year, alone and together; what is no record or no year is ignored', () => {
  const m = four();
  const ids = (q) => numbers(listOf(m, '#/contracts?state=all&' + q)).sort();
  assert.deepEqual(ids('scope=3'), ['c1']);
  assert.deepEqual(ids('scope=2'), ['c1', 'c2'], 'a group: its sub-scopes');
  assert.deepEqual(ids('scope=1'), ['c1', 'c2', 'c3']);
  assert.deepEqual(ids('supplier=s1'), ['c1', 'c3']);
  assert.deepEqual(ids('person=p1'), ['c1']);
  assert.deepEqual(ids('year=2025'), ['c2']);
  assert.deepEqual(ids('year=2024&supplier=s1&scope=1&person=p1'), ['c1']);
  assert.deepEqual(ids('year=2024&supplier=s2'), []);
  for (const bad of ['scope=nope', 'scope=', 'supplier=zz', 'person=%20', 'year=abc', 'year=0', 'year=10000', 'year=-5', 'year=2025.0', 'scope=__proto__', 'supplier=constructor']) {
    assert.deepEqual(ids(bad), ['c1', 'c2', 'c3', 'c4'], bad + ' filters nothing');
  }
  assert.deepEqual(ids('year=%D9%A2%D9%A0%D9%A2%D9%A5'), ['c2'], 'the digits of any script, as isdigit() and int()');
  assert.deepEqual(ids('year=9999'), [], 'a year in range with no contract');
  // the boxes show what is chosen
  const out = listOf(m, '#/contracts?state=all&scope=3&supplier=s2&person=p1&year=2024');
  assert.match(out, /<option value="3" selected>Adobe<\/option>/);
  assert.match(out, /<option value="s2" selected>ábaco<\/option>/);
  assert.match(out, /<option value="p1" selected>JPM - João<\/option>/);
  assert.match(out, /<option value="2024" selected>2024<\/option>/);
  assert.doesNotMatch(listOf(m, '#/contracts?scope=nope&year=abc'), /<option value="[^"]+" selected>(?!Active)/);
  // a group is no choice of the box (only leaves), yet it filters
  const group = listOf(m, '#/contracts?state=all&scope=2');
  assert.doesNotMatch(group, /<option value="2"/);
  assert.equal(summary(group)[0], '2 contracts');
});

test('list: the count and the total follow every filter, a contract without a value adds nothing, the total of nothing is 0,00 €', () => {
  const m = four();
  assert.deepEqual(summary(listOf(m, '#/contracts?state=all')), ['4 contracts', '4.500,50 €']);
  assert.deepEqual(summary(listOf(m, '#/contracts?supplier=s1')), ['1 contract', '1.000,00 €']);
  assert.deepEqual(summary(listOf(m, '#/contracts?supplier=s1&state=all')), ['2 contracts', '1.500,00 €']);
  assert.match(summary(listOf(m, '#/contracts?state=planned'))[1], /^3\.000,50\s€$/);
  assert.match(summary(listOf(m, '#/contracts?q=zzz'))[1], /^0,00\s€$/);
  assert.match(listOf(m, '#/contracts?state=all'), /<td class="num"><\/td>/, 'a contract without a value shows nothing in the cell');
});

test('list: 50 a page, the last page short, a page out of range is the last, one that is no number is the first, "all" in any case', () => {
  const contracts = {};
  for (let i = 1; i <= 120; i++) contracts['k' + String(i).padStart(3, '0')] = contract({ number: 'N' + i, contract_date: '2024-01-01' });
  const m = fold(base(contracts));
  const page = (q) => listOf(m, '#/contracts' + (q ? '?' + q : ''));
  assert.equal(numbers(page()).length, 50);
  assert.deepEqual(numbers(page()).slice(0, 2), ['k120', 'k119'], 'equal dates: the newest id first');
  assert.match(page(), /<span>Page 1 of 3<\/span>\s*<a href="#\/contracts\?page=2">Next ›<\/a>\s*<a href="#\/contracts\?page=all">Show all 120<\/a>/);
  assert.equal(numbers(page('page=3')).length, 20);
  assert.match(page('page=3'), /<a href="#\/contracts\?page=2">‹ Previous<\/a>\s*<span>Page 3 of 3<\/span>\s*<a href="#\/contracts\?page=all">/);
  assert.doesNotMatch(page('page=3'), /Next ›/);
  assert.match(page('page=999'), /Page 3 of 3/);
  for (const bad of ['0', '-1', 'abc', '2.5', '', '%20', '1e1', 'NaN', '__proto__']) assert.match(page('page=' + bad), /Page 1 of 3/, bad);
  assert.match(page('page=%D9%A2'), /Page 2 of 3/, 'a digit of another script');
  for (const all of ['all', 'ALL', '%20All%20']) {
    const out = page('page=' + all);
    assert.equal(numbers(out).length, 120, all);
    assert.match(out, /<span>All 120 shown<\/span>\s*<a href="#\/contracts">Show in pages<\/a>/);
  }
  // the filters and the sort stay in the pager's links
  const filtered = page('state=all&sort=-value&q=N&supplier=zz');
  assert.match(filtered, /<a href="#\/contracts\?state=all&amp;sort=-value&amp;q=N&amp;supplier=zz&amp;page=2">Next ›<\/a>/);
  assert.match(page('state=all&q=N&page=all'), /<a href="#\/contracts\?state=all&amp;q=N">Show in pages<\/a>/);
  // 50 exactly and 51
  const fifty = fold(base(Object.fromEntries(Array.from({ length: 50 }, (_, i) => ['f' + i, contract({ number: 'F' + i })]))));
  assert.doesNotMatch(listOf(fifty), /class="pager"/);
  const fiftyOne = fold(base(Object.fromEntries(Array.from({ length: 51 }, (_, i) => ['f' + i, contract({ number: 'F' + i })]))));
  assert.match(listOf(fiftyOne), /Page 1 of 2/);
});

test('list: "show all" stops at 2000 and says so, with the count and the total of all of them', () => {
  const at = (n) => fold(base(Object.fromEntries(Array.from({ length: n }, (_, i) => ['k' + i, contract({ number: 'N' + i, value: '1.00' })]))));
  const over = listOf(at(2001), '#/contracts?page=all');
  assert.equal(numbers(over).length, 2000);
  assert.match(over, /All 2000 shown, the first 2000 of 2001: narrow the filters to see the others/);
  assert.deepEqual(summary(over)[0], '2001 contracts');
  assert.match(summary(over)[1], /^2\.001,00\s€$/);
  const exactly = listOf(at(2000), '#/contracts?page=all');
  assert.equal(numbers(exactly).length, 2000);
  assert.doesNotMatch(exactly, /narrow the filters/);
  assert.match(exactly, /All 2000 shown/);
});

test('list: the supplier, the scope and every name from the folder are text, in the cells, the titles and the boxes', () => {
  const m = fold({ scopes: [scope('1', HOSTILE)], suppliers: [{ id: 's1', name: HOSTILE }], people: [{ id: 'p1', ref: 'X', name: HOSTILE }],
    contracts: { c1: contract({ number: HOSTILE, aka: HOSTILE, supplier: 's1', scope: '1', manager: 'p1', contract_date: '2024-01-01' }) } });
  const out = listOf(m, '#/contracts?state=all&year=2024');
  assert.doesNotMatch(out, /<img/);
  assert.match(out, new RegExp('title="All contracts of ' + ESCAPED.replace(/[()]/g, '\\$&') + '"', 'g'));
  assert.match(out, new RegExp('<option value="s1">' + ESCAPED.replace(/[()]/g, '\\$&') + '</option>'));
  assert.match(out, new RegExp('<option value="p1">X - ' + ESCAPED.replace(/[()]/g, '\\$&') + '</option>'));
});

test('list: the choices of the boxes: leaf scopes by name, suppliers and people in their order, the years of all contracts newest first once each', () => {
  const m = four();
  const o = C.listData(m, R.parse('#/contracts?state=archived')).options;
  assert.deepEqual(o.scopes.map((x) => x.name), ['Adobe', 'Formação', 'Outsystems']);
  assert.deepEqual(o.suppliers.map((x) => x.name), ['ábaco', 'Acme'], 'Lower(name) with the collation of the database: ábaco before Acme');
  assert.deepEqual(o.years, [2025, 2024, 2022], 'the years of every contract, not only those shown');
  assert.match(listOf(m), /<option value="">Any year<\/option>\s*<option value="2025">2025<\/option><option value="2024">2024<\/option><option value="2022">2022<\/option>/);
});

test('list: Filter writes the choices to the address keeping the sort, dropping the page, leaving out the default state and empty choices', () => {
  const m = four();
  let went = null;
  const c = Object.assign(H.ctx(m, { hash: '#/contracts?sort=-value&page=3&state=all' }), { go: (h) => { went = h; } });
  C.list.forms['contract-filter'](c, { q: '  adobe   cc ', state: 'all', scope: '3', supplier: '', person: 'p1', year: '2024' });
  assert.equal(went, '#/contracts?sort=-value&state=all&q=adobe+cc&scope=3&person=p1&year=2024');
  C.list.forms['contract-filter'](c, { q: '', state: 'active', scope: '', supplier: '', person: '', year: '' });
  assert.equal(went, '#/contracts?sort=-value');
  C.list.forms['contract-filter'](Object.assign(H.ctx(m, { hash: '#/contracts' }), { go: (h) => { went = h; } }), { q: '<b>', state: 'planned' });
  assert.equal(went, '#/contracts?q=%3Cb%3E&state=planned');
});

test('list: the number opens the detail (a panel link), row-link and every role may read', () => {
  const m = four();
  for (const opts of [{ who: 'a' }, { who: 'e' }, { who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) {
    const out = listOf(m, '#/contracts?state=all', opts);
    assert.equal(numbers(out).length, 4, JSON.stringify(opts));
    assert.match(out, /<td class="nowrap row-link"><a data-detail href="#\/contracts\/c1">10\/2024<\/a>/);
  }
});

// ---- the detail

const J_CONTRACT = contract({ number: '10/2024', contract_date: '2024-03-01', aka: 'Adobe CC', description: 'Linha um\r\n<b>dois</b>', notes: 'n1\nn2', value: '1250.50',
  scope: '3', supplier: 's1', manager: 'p1', tender: 't1', tender_ref: '168/UMC/2024', starts_on: '2024-04-01', ends_on: '2025-03-31', real_starts_on: '2024-04-15',
  inherits: ['c2', 'gone', 'c1'] }, '');
const withTender = (extra = {}) => Object.assign(base({
  c1: J_CONTRACT, c2: contract({ number: '5/2022', aka: 'Antes', contract_date: '2022-02-01' }), c3: contract({ number: '9/2025', inherits: ['c1'], contract_date: '2025-01-01' }),
  c4: contract({ number: '8/2025', inherits: ['c1'], contract_date: '2026-01-01' })
}), { tenders: { t1: 'internal_id = "T-1"\nreference = "168/UMC/2024"\naka = "Concurso"\nstate = "lead"\n' } }, extra);

test('detail: every section as _detail.html draws it, for an editor', () => {
  const m = fold(withTender());
  const out = detailOf(m, 'c1', { who: 'e' });
  assert.match(out, /^<p><a data-back href="#\/contracts">‹ Back<\/a><\/p>\s*<div id="detail-body">/);
  assert.match(out, /<h1>10\/2024 - Adobe CC <span class="badge active">active<\/span><\/h1>/);
  assert.match(out, /<a class="button" href="#\/contracts\/c1\/edit">Edit<\/a>/);
  assert.match(out, /<form method="post" class="inline" data-form="archive"><input type="hidden" name="archived" value="1"><button type="submit">Archive<\/button><\/form>/);
  assert.doesNotMatch(out, /data-form="delete"/, 'an editor has no Delete');
  assert.match(out, /<dt>Number<\/dt><dd>10\/2024<\/dd>/);
  assert.match(out, /<dt>Contract date<\/dt><dd>2024-03-01<\/dd>/);
  assert.match(out, /<dt>Value<\/dt><dd>1\.250,50\s€<\/dd>/);
  assert.match(out, /<dd>\/<a href="#\/contracts\?state=all&amp;scope=1" title="All contracts of DGA and its sub-scopes">DGA<\/a>\/<a href="#\/contracts\?state=all&amp;scope=2" title="All contracts of Apps and its sub-scopes">Apps<\/a>\/<a href="#\/contracts\?state=all&amp;scope=3" title="All contracts of Adobe">Adobe<\/a><\/dd>/);
  assert.match(out, /<dt>Supplier<\/dt><dd><a href="#\/contracts\?state=all&amp;supplier=s1" title="All contracts of Acme">Acme<\/a><\/dd>/);
  assert.match(out, /<dt>Manager<\/dt><dd>JPM - João<\/dd>/);
  assert.match(out, /<dt>Tender<\/dt><dd><a href="#\/tenders\/t1">168\/UMC\/2024 - Concurso<\/a><\/dd>/, 'the free reference is not repeated when it is the tender\'s own');
  assert.match(out, /<dt>Contractual period<\/dt><dd>2024-04-01 → 2025-03-31<\/dd>/);
  assert.match(out, /<dt>Real period<\/dt><dd>2024-04-15 → …<\/dd>/);
  assert.match(out, /<dt>Description<\/dt><dd>Linha um<br>&lt;b&gt;dois&lt;\/b&gt;<\/dd>/, 'linebreaksbr: escaped, one <br> for CRLF');
  assert.match(out, /<dt>Notes<\/dt><dd>n1<br>n2<\/dd>/);
  assert.match(out, /<dt>Inherits from<\/dt>\s*<dd><a href="#\/contracts\/c2">5\/2022 - Antes<\/a><\/dd>/, 'a missing contract and itself are left out');
  assert.match(out, /<dt>Inherited by<\/dt>\s*<dd><a href="#\/contracts\/c4">8\/2025<\/a>, <a href="#\/contracts\/c3">9\/2025<\/a><\/dd>/, 'newest contract date first');
  assert.match(out, /<details class="collapsible" id="journal">\s*<summary><h2>Journal<\/h2> <span class="muted">\(0\)<\/span>\s*<a class="button" href="#\/contracts\/c1\/journal\/new" data-journal-log data-action="journal-log" title="Log an entry" aria-label="Log an entry">\+<\/a><\/summary>\s*<p class="muted">No journal entries yet\.<\/p>/);
  assert.match(out, /<section id="budget" class="budget">\s*<h2>Budgeting<\/h2>/);
  assert.equal(C.detail.title(H.ctx(m, { hash: '#/contracts/c1' })), '10/2024 - Adobe CC');
});

test('detail: a tender with another free reference shows it; with none, only the free reference; with neither, a dash', () => {
  const m = fold(withTender({ contracts: undefined }));
  const t = (tender, ref, tenders) => detailOf(fold(base({ c1: contract(Object.assign({ number: 'X' }, tender ? { tender } : {}, ref ? { tender_ref: ref } : {})) }, tenders ? { tenders } : {})), 'c1');
  const tenders = { t1: 'internal_id = "T-1"\nreference = "R/1"\nstate = "lead"\n' };
  assert.match(t('t1', 'other', tenders), /<dd><a href="#\/tenders\/t1">R\/1<\/a> <span class="muted">\(other\)<\/span><\/dd>/);
  assert.match(t('t1', '', tenders), /<dd><a href="#\/tenders\/t1">R\/1<\/a><\/dd>/);
  assert.match(t('', 'free text', null), /<dt>Tender<\/dt><dd>free text<\/dd>/);
  assert.match(t('', '', null), /<dt>Tender<\/dt><dd>—<\/dd>/);
  assert.match(t('gone', 'kept', null), /<dt>Tender<\/dt><dd>kept<\/dd>/, 'a tender that is not there is the free reference');
  assert.ok(m);
});

test('detail: nothing known shows dashes, "— (planned)" and a planned badge; the budget asks for the term', () => {
  const m = fold(base({ c1: contract({ number: '' }) }));
  const out = detailOf(m, 'c1');
  assert.match(out, /<h1>Contract c1 <span class="badge planned">planned<\/span><\/h1>/);
  assert.match(out, /<dt>Number<\/dt><dd>— \(planned\)<\/dd>/);
  for (const label of ['Contract date', 'Value', 'Scope', 'Supplier', 'Manager', 'Tender', 'Description', 'Inherits from', 'Inherited by', 'Notes']) {
    assert.match(out, new RegExp('<dt>' + label + '</dt>\\s*<dd>—</dd>'), label);
  }
  assert.match(out, /<dt>Contractual period<\/dt><dd>… → …<\/dd>/);
  const viewer = detailOf(m, 'c1', { who: 'v' });
  assert.match(viewer, /<p class="muted">The years follow the start and end of the contract; set them to get the years\.<\/p>\s*<p class="muted">Forecast distribution: Manual<\/p>/);
  assert.doesNotMatch(viewer, /Missing to the value|<table/);
  // an editor gets the buttons of the distribution and the row to add a period, but no table of the years
  assert.match(out, /set them to get the years\.<\/p>\s*<form method="post" class="budget-dist" data-form="budget-distribute">/);
  assert.doesNotMatch(out, /Missing to the value|data-form="budget"[ >]|forecast-/);
  assert.match(out, /<input name="new_key" maxlength="12"/);
});

test('detail: an id that is no contract, or not an id, is Not Found; in the side panel the body alone is drawn', () => {
  const m = fold(withTender());
  for (const id of ['nope', 'C1', '__proto__', 'constructor']) {
    const c = H.ctx(m, { hash: '#/contracts/c1' });
    c.route = { name: 'contracts:detail', params: { id }, query: new Map(), path: '/contracts/' + id, url: '/contracts/' + id };
    assert.match(s(C.detail.render(c)), /<h1>Not Found<\/h1>/, id);
    assert.equal(C.detail.title(c), 'Not Found');
  }
  assert.equal(C.detailData(m, 'nope'), null);
  assert.equal(C.detailData(m, 5), null);
  const c = Object.assign(H.ctx(m, { hash: '#/contracts/c1' }), { panel: true });
  const out = s(C.detail.render(c));
  assert.doesNotMatch(out, /data-back|‹ Back/);
  assert.match(out, /^<div id="detail-body">/);
});

test('detail: the buttons of each role; an archived contract offers Restore; a viewer, nobody and a folder open for reading see none', () => {
  const m = fold(base({ c1: contract({ number: '1' }), c2: contract({ number: '2', archived: true }) }));
  const admin = detailOf(m, 'c1', { who: 'a' });
  assert.match(admin, /<form method="post" class="inline" data-form="delete" data-confirm="Delete this contract\?"><button type="submit" class="danger">Delete<\/button><\/form>/);
  assert.match(detailOf(m, 'c2', { who: 'a' }), /<input type="hidden" name="archived" value="0"><button type="submit">Restore<\/button>/);
  assert.match(detailOf(m, 'c2', { who: 'a' }), /<span class="badge archived">archived<\/span>/);
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }, { who: 'e', readOnly: true }]) {
    const out = detailOf(m, 'c1', opts);
    assert.doesNotMatch(out, /Edit<|data-form=|Archive|Delete|data-journal-log/, JSON.stringify(opts));
    assert.match(out, /<dt>Number<\/dt>/);
  }
  assert.doesNotMatch(detailOf(m, 'c1', { who: 'e' }), /data-form="delete"/);
});

test('detail: the scope as a path whose levels lead to their contracts; a scope that is not in the tree is a dash', () => {
  const m = fold(base({ c1: contract({ number: '1', scope: '1' }), c2: contract({ number: '2', scope: 'nope' }) }));
  assert.match(detailOf(m, 'c1'), /<dd>\/<a href="#\/contracts\?state=all&amp;scope=1" title="All contracts of DGA">DGA<\/a><\/dd>/);
  assert.match(detailOf(m, 'c2'), /<dt>Scope<\/dt>\s*<dd>—<\/dd>/);
  assert.deepEqual(C.detailData(m, 'c2').trail, []);
});

test('detail: inheritance with a cycle, a missing contract and itself: each contract shows the others, none loops', () => {
  const m = fold(base({ a: contract({ number: 'A', inherits: ['b', 'a', 'zz'] }), b: contract({ number: 'B', inherits: ['a'] }) }));
  const a = detailOf(m, 'a'), b = detailOf(m, 'b');
  assert.match(a, /<dt>Inherits from<\/dt>\s*<dd><a href="#\/contracts\/b">B<\/a><\/dd>/);
  assert.match(a, /<dt>Inherited by<\/dt>\s*<dd><a href="#\/contracts\/b">B<\/a><\/dd>/);
  assert.match(b, /<dt>Inherits from<\/dt>\s*<dd><a href="#\/contracts\/a">A<\/a><\/dd>/);
  assert.equal(C.detailData(m, 'a').inherits.length, 1);
});

test('detail: the journal: lines newest first with their links, a todo with its box, notes cleaned, controls by role', () => {
  const journal = '\n[[journal]]\nid = "j1"\ndate = 2025-01-10\nauthor = "p1"\nauthor_name = "JPM"\ncreated_at = 2025-01-10T09:00:00Z\ndescription = "Ver [[contract:5/2022]] e [[contract:nope]] <b>x</b>"\n' +
    'body = "<p>Notas <strong>fortes</strong> <script>alert(1)</script><a href=\\"javascript:alert(1)\\">x</a> [[supplier:s1]] [[report:gantt]]</p><img src=\\"images/1.png\\" alt=\\"Q\\"><img src=\\"http://evil/x.png\\">"\n' +
    '\n[[journal]]\nid = "j2"\ndate = 2025-02-01\nauthor_name = "RMS"\nkind = "todo"\nowner = "p1"\ndue = 2025-03-01\ncreated_at = 2025-02-01T09:00:00Z\ndescription = "Fazer"\n' +
    '\n[[journal]]\nid = "j3"\ndate = 2025-02-02\nauthor_name = "RMS"\nkind = "todo"\nowner = "p1"\ndue = 2026-12-31\ndone_at = 2025-07-03T23:30:00Z\ncreated_at = 2025-02-02T09:00:00Z\ndescription = "Feito"\n' +
    '\n[[events]]\nid = "e1"\nat = 2025-03-05T10:00:00Z\nauthor = "JPM"\nfrom_state = "active"\nto_state = "archived"\ntext = "Archived"\n';
  const m = fold(base({ c1: contract({ number: '1', aka: 'Um' }, journal), c2: contract({ number: '5/2022', aka: 'Dois' }) }));
  const admin = detailOf(m, 'c1', { who: 'a' });
  assert.match(admin, /\(4\)<\/span>/, 'entries and changes of state');
  const dates = [...admin.matchAll(/<td class="nowrap">(\d{4}-\d\d-\d\d)<\/td>/g)].map((x) => x[1]);
  assert.deepEqual(dates, ['2025-03-05', '2025-02-02', '2025-02-01', '2025-01-10']);
  assert.match(admin, /<a class="jlink jlink-contract" href="#\/contracts\/c2">5\/2022 - Dois<\/a>/);
  assert.match(admin, /<span class="jlink jlink-missing" title="Not found">contract:nope<\/span> &lt;b&gt;x&lt;\/b&gt;/);
  assert.doesNotMatch(admin, /<script|javascript:|<b>x|evil|\ssrc="/);
  assert.match(admin, /<details><summary>Notes<\/summary><div class="journal-body rt-content"><p>Notas <strong>fortes<\/strong>/);
  assert.match(admin, /<img data-folder-src="images\/1\.png" alt="Q">/, 'a picture of the folder, not asked of the server');
  assert.match(admin, /<a class="jlink jlink-report" href="#\/gantt">Gantt<\/a>/);
  // the todo box: a form for editors, a disabled box for the others
  assert.match(admin, /<form method="post" class="inline todo-check" data-form="todo-done"><input type="hidden" name="entry" value="j2"><input type="hidden" name="done" value="1"><input type="checkbox" data-todo-check id="todo-j2" aria-label="Done"><\/form>\nFazer/, 'a line break between the box and the text, as _journal_todo.html ends (M9, visual F2, JTD-0006)');
  assert.match(admin, /<input type="hidden" name="entry" value="j3"><input type="hidden" name="done" value="0"><input type="checkbox" data-todo-check id="todo-j3" checked aria-label="Done">/);
  assert.match(admin, /Todo · overdue · owner: JPM · due 2025-03-01<\/span>/);
  assert.match(admin, /Todo · done · owner: JPM · due 2026-12-31 · done 2025-07-04<\/span>/, 'the day of completion in the organisation\'s zone');
  // controls
  assert.match(admin, /<a href="#\/contracts\/c1\/journal\/j1\/edit">Edit<\/a>\s*<a href="#\/contracts\/c1\/journal\/j1\/notes">Notes<\/a>\s*<form method="post" class="inline" data-form="journal-delete" data-confirm="Delete this journal entry\?"><input type="hidden" name="entry" value="j1"><button type="submit" class="link danger">Delete<\/button>/);
  assert.match(admin, /<span class="actions-row"><a href="#\/contracts\/c1\/journal\/event\/e1\/edit">Edit<\/a><\/span>/);
  const editor = detailOf(m, 'c1', { who: 'e' });
  assert.match(editor, /journal\/j1\/notes">Notes<\/a>/);
  assert.doesNotMatch(editor, /journal-delete|journal\/event/, 'only administrators delete an entry or correct a change of state');
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) {
    const out = detailOf(m, 'c1', opts);
    assert.doesNotMatch(out, /data-form=|data-todo-check|journal\/j1|data-journal-log/, JSON.stringify(opts));
    assert.match(out, /<input type="checkbox" disabled aria-label="Done">\nFazer/);
    assert.match(out, /<input type="checkbox" disabled checked aria-label="Done">\nFeito/);
    assert.match(out, /<summary>Notes<\/summary>/);
  }
});

test('detail: hostile text in every field is text; the journal\'s too', () => {
  const m = fold({ scopes: [scope('1', HOSTILE)], suppliers: [{ id: 's1', name: HOSTILE }], people: [{ id: 'p1', ref: 'X', name: HOSTILE }],
    tenders: { t1: 'internal_id = ' + H.toml(HOSTILE) + '\nstate = "lead"\n' },
    contracts: { c1: contract({ number: HOSTILE, aka: HOSTILE, description: HOSTILE, notes: HOSTILE, tender_ref: HOSTILE, scope: '1', supplier: 's1', manager: 'p1', tender: 't1' },
      '\n[[journal]]\nid = "j"\ndate = 2025-01-10\nauthor_name = ' + H.toml(HOSTILE) + '\ncreated_at = 2025-01-10T09:00:00Z\ndescription = ' + H.toml(HOSTILE) + '\n'),
    c2: contract({ number: '2', inherits: ['c1'] }) } });
  for (const id of ['c1', 'c2']) {
    const out = detailOf(m, id, { who: 'a' });
    assert.doesNotMatch(out, /<img|onerror=alert\(1\)>/, id);
  }
  const out = detailOf(m, 'c1', { who: 'a' });
  assert.ok(out.split(ESCAPED).length > 10, 'the text is there, escaped');
});

test('detail: the budget shows the years of the term, the totals, what is missing to the value and the periods; without a value there is no "missing" row', () => {
  const charges = '\n[[charges]]\nkey = "2024"\nforecast = "300.00"\nplan = "200.00"\nreal = "250.00"\n\n[[charges]]\nkey = "2030"\nplan = "5.00"\n\n[[charges]]\nkey = "2025-Q2"\nplan = "100.00"\n\n[[charges]]\nkey = "2025-M13-e"\nplan = "1.00"\n';
  const m = fold(base({ c1: contract({ number: '1', value: '1000.00', starts_on: '2024-05-01', ends_on: '2025-12-31', forecast_dist: 'monthly' }, charges),
    c2: contract({ number: '2', starts_on: '2024-05-01', ends_on: '2024-12-31' }) }));
  const out = detailOf(m, 'c1', { who: 'v' });
  assert.match(out, /Forecast distribution: Monthly<\/p>/);
  assert.match(out, /<tr>\s*<td>2024<\/td>\s*<td class="num">300,00\s€<\/td><td class="num">200,00\s€<\/td><td class="num">250,00\s€<\/td>\s*<td class="num">50,00\s€<\/td>/);
  assert.match(out, /<td>2030 <span title="Outside the term of the contract" aria-label="Outside the term">⚠<\/span><\/td>/);
  assert.match(out, /<td>Missing to the value \(1\.000,00\s€\)<\/td>/);
  assert.match(out, /<h3>Quarters, months and effort<\/h3>/);
  assert.match(out, /<td>2025-Q2<\/td>/);
  assert.doesNotMatch(detailOf(m, 'c2', { who: 'v' }), /Missing to the value|Quarters, months/);
  assert.match(detailOf(m, 'c2', { who: 'v' }), /<td>2024<\/td>/);
});

// ---- the form

test('form: a new contract has the original\'s fields, labels, help texts and widgets, with the next number suggested', () => {
  const m = fold(base({ c1: contract({ number: 'ctr-2026-004' }) }));
  const out = formOf(m, null, { today: '2026-06-01' });
  assert.match(out, /<p><a data-back href="#\/contracts">‹ Back<\/a><\/p>\s*<h1>New contract<\/h1>/);
  assert.match(out, /<form method="post" class="stack" id="record-form" data-form="contract">/);
  const labels = [...out.matchAll(/<label for="id_([a-z_]+)">([^<]*)<\/label>/g)].map((x) => x[1] + '=' + x[2]);
  assert.deepEqual(labels, ['number=Number', 'contract_date=Contract date', 'aka=Short name', 'description=Description', 'value=Value (EUR)', 'scope=Scope',
    'supplier=Supplier', 'manager=Manager', 'tender=Tender', 'tender_ref=Tender', 'starts_on=Contractual start', 'ends_on=Contractual end',
    'real_starts_on=Real start', 'real_ends_on=Real end', 'inherits=Inherits from', 'notes=Notes', 'archived=Archived']);
  assert.match(out, /<input type="text" name="number" value="ctr-2026-001" maxlength="60" id="id_number">/, 'not required while creating');
  assert.match(out, /<small class="muted">Free text\. Starts as ctr-YYYY-xxx, which means the contract is still only planned<\/small>/);
  assert.match(out, /<input type="date" name="contract_date" value="" id="id_contract_date">/);
  assert.match(out, /<input type="text" name="aka" value="" maxlength="300" id="id_aka">/);
  assert.match(out, /<textarea name="description" cols="40" rows="2" id="id_description">\n<\/textarea>/);
  assert.match(out, /<textarea name="notes" cols="40" rows="3" id="id_notes">\n<\/textarea>/);
  assert.match(out, /<input type="text" name="value" value="" id="id_value">\s*<small class="muted">e\.g\. 10\.000,50<\/small>/);
  assert.match(out, /<input type="text" name="tender_ref" value="" maxlength="200" id="id_tender_ref">\s*<small class="muted">Free text, e\.g\. 168\/UMC\/2022<\/small>/);
  assert.match(out, /<small class="muted">The tender it came from, if it is kept as one<\/small>/);
  assert.match(out, /<small class="muted">Contracts this one continues<\/small>/);
  assert.match(out, /<select name="inherits" id="id_inherits" multiple>\s*<option value="c1">ctr-2026-004<\/option>/);
  assert.match(out, /<input type="checkbox" name="archived" id="id_archived">/);
  assert.match(out, /<button type="submit" form="record-form">Save<\/button>/);
  assert.doesNotMatch(out, /record-delete-form|Delete/);
  assert.equal(C.create.title(H.ctx(m)), 'New contract');
});

test('form: the suggestion is that of the year of today, and moves on with the counter and with numbers taken by hand', () => {
  assert.equal(C.formValues(H.ctx(fold({}), { today: '2027-01-05' }), null).number, 'ctr-2027-001');
  const m = fold(Object.assign(base({ c1: contract({ number: 'ctr-2026-002' }), c2: contract({ number: ' CTR-2026-003 ' }) }), { extra: { 'settings.toml': 'schema = 1\n[roles]\na = "admin"\n[counters]\n2026 = 1\n' } }));
  assert.equal(C.formValues(H.ctx(m, { today: '2026-06-01' }), null).number, 'ctr-2026-004');
});

test('form: the choices: scopes without sub-scopes by their whole location in tree order, suppliers, managers, tenders and other contracts in the orders of the models', () => {
  const m = fold(withTender());
  const out = formOf(m, 'c1');
  const options = (name) => [...new RegExp('<select name="' + name + '"[^>]*>([\\s\\S]*?)</select>').exec(out)[1].matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map((x) => x[1] + '|' + x[2]);
  assert.deepEqual(options('scope'), ['|---------', '3|/DGA/Apps/Adobe', '4|/DGA/Apps/Outsystems', '5|/DGA/Formação']);
  assert.deepEqual(options('supplier'), ['|---------', 's2|ábaco', 's1|Acme']);
  assert.deepEqual(options('manager'), ['|---------', 'a|ADM', 'e|EDI', 'p1|JPM - João', 'v|VIE']);
  assert.deepEqual(options('tender'), ['|---------', 't1|168/UMC/2024 - Concurso']);
  // not itself, newest contract date first; then what c1 stores that the choices do not hold (a contract not in the
  // folder, itself), kept as written by a save that leaves them (STO-0040)
  assert.deepEqual(options('inherits'), ['c4|8/2025', 'c3|9/2025', 'c2|5/2022 - Antes', 'gone|gone (not found)', 'c1|10/2024 - Adobe CC'], 'not itself; newest contract date first');
  assert.match(out, /<option value="gone" selected>gone \(not found\)<\/option>\n  <option value="c1" selected>/);
  assert.match(out, /<option value="t1" selected>/);
  assert.match(out, /<option value="c2" selected>5\/2022 - Antes<\/option>/);
});

test('form: editing shows what the contract holds, the value as euros, the number required, Delete only for administrators', () => {
  const m = fold(withTender());
  const out = formOf(m, 'c1', { who: 'a' });
  assert.match(out, /<p><a data-back href="#\/contracts\/c1">‹ Back<\/a><\/p>\s*<h1>Edit 10\/2024 - Adobe CC<\/h1>/);
  assert.match(out, /<input type="text" name="number" value="10\/2024" maxlength="60" required id="id_number">/);
  assert.match(out, /<input type="date" name="contract_date" value="2024-03-01" id="id_contract_date">/);
  assert.match(out, /<input type="text" name="value" value="1\.250,50\s€" id="id_value">/);
  assert.match(out, /<textarea name="description" cols="40" rows="2" id="id_description">\nLinha um/);
  assert.match(out, /<option value="s1" selected>Acme<\/option>/);
  assert.match(out, /<input type="text" name="tender_ref" value="168\/UMC\/2024"/);
  assert.match(out, /<button type="submit" form="record-delete-form" class="danger">Delete<\/button>/);
  assert.match(out, /<form id="record-delete-form" method="post" data-form="delete" data-confirm="Delete this contract\?"><\/form>/);
  assert.doesNotMatch(formOf(m, 'c1', { who: 'e' }), /record-delete-form/);
  const archived = formOf(fold(base({ c1: contract({ number: '1', archived: true }) })), 'c1');
  assert.match(archived, /<input type="checkbox" name="archived" id="id_archived" checked>/);
  assert.equal(C.edit.title(H.ctx(m, { hash: '#/contracts/c1/edit' })), 'Edit 10/2024 - Adobe CC');
});

test('form: a refused form is drawn again with what was typed and the message under each field', () => {
  const m = fold(withTender());
  const form = { name: 'contract', values: { number: '', value: '-5', aka: HOSTILE, inherits: ['c2'], scope: '4', archived: 'on' },
    errors: { number: ["The number can't be empty."], value: ["The value can't be negative."] } };
  const out = s(C.edit.render(H.ctx(m, { hash: '#/contracts/c1/edit', form })));
  assert.match(out, /<p class="field has-error">\s*<label for="id_number">Number<\/label><input type="text" name="number" value="" maxlength="60" required id="id_number">[\s\S]*?<span class="field-error">The number can(?:'|&#39;)t be empty\.<\/span>/);
  assert.match(out, /name="value" value="-5"[\s\S]*?<span class="field-error">The value can(?:'|&#39;)t be negative\.<\/span>/);
  assert.match(out, new RegExp('name="aka" value="' + ESCAPED.replace(/[()]/g, '\\$&') + '"'));
  assert.match(out, /<option value="4" selected>/);
  assert.match(out, /<option value="c2" selected>/);
  assert.doesNotMatch(out, /<option value="c3" selected>|value="10\/2024"/);
  assert.match(out, /id="id_archived" checked>/);
  // a refused form of another name is not drawn
  const other = s(C.edit.render(H.ctx(m, { hash: '#/contracts/c1/edit', form: { name: 'other', values: { number: 'zzz' }, errors: {} } })));
  assert.match(other, /value="10\/2024"/);
});

test('form: 403 for a role that may not edit, Not Found for an unknown id, in the page and its title', () => {
  const m = fold(withTender());
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }, { who: 'e', readOnly: true }]) {
    for (const [page, hash] of [[C.create, '#/contracts/new'], [C.edit, '#/contracts/c1/edit']]) {
      const c = H.ctx(m, Object.assign({ hash }, opts));
      assert.match(s(page.render(c)), /<h1>403 Forbidden<\/h1>/, JSON.stringify(opts));
      assert.equal(page.title(c), '403 Forbidden');
    }
  }
  const c = H.ctx(m, { hash: '#/contracts/nope/edit' });
  assert.match(s(C.edit.render(c)), /<h1>Not Found<\/h1>/);
  assert.equal(C.edit.title(c), 'Not Found');
});

// ---- what the forms do

const back = (h) => (h === '#/contracts' ? '#/contracts?sort=-value&state=all' : h);
const world = (extra = {}) => H.shell(H.folder(base({
  c1: contract({ number: '10/2024', aka: 'Um', contract_date: '2024-03-01' }), c2: contract({ number: 'ctr-2024-001', aka: 'Dois', inherits: ['c1'] }), c3: contract({ number: '3/2020', inherits: ['c1'], archived: true })
}, extra)), { who: 'a', backTo: back });

test('save: a new contract gets the number suggested, "Saved \'<title>\'." and its page; the counter moves with it', async () => {
  const w = await world();
  const form = H.ctx(w.repo.model);
  assert.equal(C.formValues(Object.assign(form, { today: () => '2026-06-01' }), null).number, 'ctr-2026-001');
  await C.create.forms.contract(w.make('#/contracts/new'), { number: 'ctr-2026-001', aka: 'Novo', value: '10.000,50', scope: '3', supplier: 's1', manager: 'p1', contract_date: '2026-02-03', inherits: ['c1'] });
  assert.equal(w.log.done.length, 1, JSON.stringify(w.log));
  const made = w.repo.model.contracts.find((c) => c.aka === 'Novo');
  assert.deepEqual(w.log.done[0], ["Saved 'ctr-2026-001 - Novo'.", '#/contracts/' + made.id]);
  assert.equal(made.value, 1000050);
  assert.deepEqual([made.scope, made.supplier, made.manager, made.inherits], ['3', 's1', 'p1', ['c1']]);
  assert.equal(made.contract_date, '2026-02-03');
  assert.equal(w.repo.model.settings.counters['2026'], 1);
  assert.equal(C.formValues(Object.assign(H.ctx(w.repo.model), { today: () => '2026-06-01' }), null).number, 'ctr-2026-002', 'the next one is suggested');
  // left empty: a generated number of the year of the contract date
  await C.create.forms.contract(w.make('#/contracts/new'), { number: '  ', contract_date: '2024-01-01' });
  assert.equal(w.repo.model.contracts.filter((c) => /^ctr-2024-/.test(c.number)).length, 2, 'ctr-2024-001 is taken by c2, so the next is 002');
});

test('save: an edit keeps the page of the contract; a real number makes it a contract; blanks in the number are collapsed', async () => {
  const w = await world();
  await C.edit.forms.contract(w.make('#/contracts/c2/edit'), { number: '  15/2024  ', aka: 'Dois', inherits: [] });
  assert.deepEqual(w.log.done, [["Saved '15/2024 - Dois'.", '#/contracts/c2']]);
  assert.equal(w.repo.model.contract.get('c2').number, '15/2024');
  assert.deepEqual(w.repo.model.contract.get('c2').inherits, []);
  await C.edit.forms.contract(w.make('#/contracts/c2/edit'), { number: '15/2024', archived: 'on' });
  assert.equal(w.repo.model.contract.get('c2').archived, true, 'the Archived box');
});

test('save: every refusal goes back to the form with Django\'s message under its field and nothing is written', async () => {
  const w = await world();
  const before = JSON.stringify(Object.keys(w.repo.storage.files).sort().map((p) => w.repo.storage.files[p].text));
  const bad = async (hash, values, field, re) => {
    w.log.form = null;
    await C[hash.endsWith('/edit') ? 'edit' : 'create'].forms.contract(w.make(hash), values);
    assert.ok(w.log.form, JSON.stringify(values));
    assert.equal(w.log.form.name, 'contract');
    assert.ok(w.log.form.errors[field] && re.test(w.log.form.errors[field].join(' ')), field + ': ' + JSON.stringify(w.log.form.errors));
    assert.deepEqual(w.log.form.values, values, 'what was typed comes back');
  };
  const edit = '#/contracts/c1/edit', create = '#/contracts/new';
  await bad(edit, { number: '' }, 'number', /The number can't be empty\./);
  await bad(edit, { number: '   ' }, 'number', /The number can't be empty\./);
  await bad(edit, { number: 'CTR-2024-001' }, 'number', /The number CTR-2024-001 is already used by another contract\./);
  await bad(edit, { number: ' ctr-2024-001 ' }, 'number', /already used/);
  await bad(edit, { number: 'x'.repeat(61) }, 'number', /no máximo 60 caracteres \(tem 61\)/);
  await bad(create, { number: 'x'.repeat(61) }, 'number', /no máximo 60/);
  await bad(create, { aka: 'x'.repeat(301) }, 'aka', /no máximo 300/);
  await bad(create, { tender_ref: 'x'.repeat(201) }, 'tender_ref', /no máximo 200/);
  await bad(create, { value: '-5' }, 'value', /negative/);
  await bad(create, { value: 'abc' }, 'value', /./);
  await bad(create, { value: '1,234' }, 'value', /./);
  await bad(create, { contract_date: '2024-02-30' }, 'contract_date', /data válida/);
  await bad(create, { contract_date: 'ontem' }, 'contract_date', /data válida/);
  await bad(create, { starts_on: '2025-05-01', ends_on: '2025-01-01' }, 'ends_on', /contractual end can't be before the contractual start/);
  await bad(create, { real_starts_on: '2025-05-01', real_ends_on: '2025-01-01' }, 'real_ends_on', /real end can't be before the real start/);
  await bad(create, { scope: '2' }, 'scope', /Selecione uma opção válida/);
  await bad(create, { scope: 'nope' }, 'scope', /Selecione uma opção válida/);
  await bad(create, { supplier: 'nope' }, 'supplier', /Selecione uma opção válida/);
  await bad(create, { manager: '__proto__' }, 'manager', /Selecione uma opção válida/);
  await bad(create, { tender: 'nope' }, 'tender', /Selecione uma opção válida/);
  await bad(edit, { number: '1', inherits: ['c1'] }, 'inherits', /Selecione uma opção válida/);
  await bad(create, { number: '1', inherits: ['nope'] }, 'inherits', /Selecione uma opção válida/);
  assert.equal(w.log.done.length, 0);
  assert.equal(before, JSON.stringify(Object.keys(w.repo.storage.files).sort().map((p) => w.repo.storage.files[p].text)), 'nothing was written');
});

test('save: a viewer and nobody are refused with a message; a second write that fails says so and leaves the counter used', async () => {
  const v = await H.shell(H.folder(base({})), { who: 'v' });
  await C.create.forms.contract(v.make('#/contracts/new'), { number: 'x' });
  assert.equal(v.log.done.length, 0);
  assert.match(v.log.messages[0].text, /Only an editor or an administrator can do this\./);
  const storage = new MemoryStorage(H.folder(base({})));
  const write = storage.write.bind(storage);
  storage.write = async (p, t) => { if (/^contracts\//.test(p)) throw new Error('disk full'); return write(p, t); };
  const w = await H.shell(null, { who: 'a', storage });
  await C.create.forms.contract(w.make('#/contracts/new'), { number: '', contract_date: '2026-01-01' });
  assert.equal(w.log.done.length, 0);
  assert.match(w.log.messages[0].text, /disk full|settings\.toml/);
  assert.equal(w.repo.model.contracts.length, 0);
  assert.equal(w.repo.model.settings.counters['2026'], 1, 'the number was used up, as the original\'s');
});

test('archive and restore act in place: the same view drawn again, "Archived \'<title>\'." and "Restored …", the history gets a line', async () => {
  const w = await world();
  await C.detail.forms.archive(w.make('#/contracts/c1'), { archived: '1' });
  assert.deepEqual(w.log.done, [["Archived '10/2024 - Um'.", null]]);
  assert.equal(w.repo.model.contract.get('c1').archived, true);
  assert.equal(w.repo.model.contract.get('c1').events.at(-1).text, 'Archived');
  await C.detail.forms.archive(w.make('#/contracts/c1'), { archived: '0' });
  assert.deepEqual(w.log.done[1], ["Restored '10/2024 - Um'.", null]);
  assert.equal(w.repo.model.contract.get('c1').archived, false);
  await C.detail.forms.archive(w.make('#/contracts/c1'), { archived: 'anything' });
  assert.equal(w.log.done[2][0], "Restored '10/2024 - Um'.", 'any value but 1 restores, as the original');
  assert.equal(w.repo.model.contract.get('c1').events.length, 2, 'restoring what is not archived writes nothing');
  await C.detail.forms.archive(w.make('#/contracts/nope'), { archived: '1' });
  assert.match(w.log.messages[0].text, /no longer exists/);
  const v = await H.shell(H.folder(base({ c1: contract({ number: '1' }) })), { who: 'v' });
  await C.detail.forms.archive(v.make('#/contracts/c1'), { archived: '1' });
  assert.equal(v.repo.model.contract.get('c1').archived, false);
  assert.equal(v.log.done.length, 0);
});

test('delete: administrators only; the contracts that inherit lose the link, the others stay; from the form the list as it was left', async () => {
  const w = await world();
  await C.detail.forms.delete(w.make('#/contracts/c1'));
  assert.deepEqual(w.log.done, [["Deleted '10/2024 - Um'.", '#/contracts?sort=-value&state=all']]);
  assert.equal(w.repo.model.contract.has('c1'), false);
  assert.deepEqual(w.repo.model.contract.get('c2').inherits, []);
  assert.deepEqual(w.repo.model.contract.get('c3').inherits, []);
  assert.equal(w.repo.model.contracts.length, 2);
  await C.edit.forms.delete(w.make('#/contracts/c2/edit'));
  assert.equal(w.log.done[1][0], "Deleted 'ctr-2024-001 - Dois'.");
  await C.detail.forms.delete(w.make('#/contracts/c2'));
  assert.match(w.log.messages.at(-1).text, /no longer exists/);
  for (const who of ['e', 'v']) {
    const o = await H.shell(H.folder(base({ c1: contract({ number: '1' }) })), { who });
    await C.detail.forms.delete(o.make('#/contracts/c1'));
    assert.equal(o.repo.model.contract.has('c1'), true, who);
    assert.match(o.log.messages[0].text, /Only an administrator can do this\./);
  }
  const unread = await H.shell(H.folder(base({ c1: contract({ number: '1' }) }, { extra: { 'contracts/c9.toml': 'bad =' } })), { who: 'a' });
  await C.detail.forms.delete(unread.make('#/contracts/c1'));
  assert.match(unread.log.messages[0].text, /contracts\/c9\.toml/);
  assert.equal(unread.repo.model.contract.has('c1'), true, 'nothing is deleted while another contract file can\'t be read');
});

test('journal on the page: ticking the box of a todo and deleting an entry change the contract and draw it again', async () => {
  const journal = '\n[[journal]]\nid = "j1"\ndate = 2025-01-10\nauthor_name = "X"\nkind = "todo"\ncreated_at = 2025-01-10T09:00:00Z\ndescription = "Fazer"\n' +
    '\n[[journal]]\nid = "j2"\ndate = 2025-01-11\nauthor_name = "X"\ncreated_at = 2025-01-10T09:00:00Z\ndescription = "Nota"\n';
  const w = await H.shell(H.folder(base({ c1: contract({ number: '1' }, journal) })), { who: 'a' });
  await C.detail.forms['todo-done'](w.make('#/contracts/c1'), { entry: 'j1', done: '1' });
  assert.deepEqual(w.log.done, [[null, null]]);
  assert.ok(w.repo.model.contract.get('c1').journal.find((e) => e.id === 'j1').done_at);
  await C.detail.forms['todo-done'](w.make('#/contracts/c1'), { entry: 'j1', done: '0' });
  assert.equal(w.repo.model.contract.get('c1').journal.find((e) => e.id === 'j1').done_at, null);
  await C.detail.forms['todo-done'](w.make('#/contracts/c1'), { entry: 'zz', done: '1' });
  assert.match(w.log.messages.at(-1).text, /no longer exists/);
  await C.detail.forms['journal-delete'](w.make('#/contracts/c1'), { entry: 'j2' });
  assert.deepEqual(w.log.done.at(-1), ['Journal entry deleted.', null]);
  assert.deepEqual(w.repo.model.contract.get('c1').journal.map((e) => e.id), ['j1']);
  const e = await H.shell(H.folder(base({ c1: contract({ number: '1' }, journal) })), { who: 'e' });
  await C.detail.forms['journal-delete'](e.make('#/contracts/c1'), { entry: 'j2' });
  assert.equal(e.repo.model.contract.get('c1').journal.length, 2, 'an editor does not delete an entry');
  const v = await H.shell(H.folder(base({ c1: contract({ number: '1' }, journal) })), { who: 'v' });
  await C.detail.forms['todo-done'](v.make('#/contracts/c1'), { entry: 'j1', done: '1' });
  assert.equal(v.repo.model.contract.get('c1').journal[0].done_at || null, null);
});

// ---- the backlinks: every link of the other pages reaches the list, the page or the form built here

test('backlinks: the links of suppliers, people and scopes land on pages that exist and show what they promise', () => {
  const m = four();
  const sup = require('../app/js/ui/pages/suppliers.js'), ppl = require('../app/js/ui/pages/people.js');
  const links = [...s(sup.list.render(H.ctx(m, { hash: '#/contracts/suppliers' }))).matchAll(/href="(#\/contracts\?[^"]+)"/g)].map((x) => x[1].replace(/&amp;/g, '&'));
  assert.ok(links.length);
  for (const l of links) {
    const route = R.parse(l);
    assert.equal(route.name, 'contracts:list', l);
    const out = listOf(m, l);
    const id = R.get(route.query, 'supplier');
    assert.equal(numbers(out).length, m.refs.contractsOfSupplier.list(id).length, l);
  }
  for (const p of ppl.personRows(m)) for (const b of p.backlinks.filter((x) => x.kind === 'Contract')) {
    const r = R.parse(b.href);
    assert.equal(r.name, 'contracts:detail');
    assert.doesNotMatch(detailOf(m, r.params.id), /Not Found/);
  }
  // the detail's own links
  const out = detailOf(m, 'c1');
  for (const l of [...out.matchAll(/href="(#\/contracts[^"]*)"/g)].map((x) => x[1].replace(/&amp;/g, '&'))) {
    const r = R.parse(l);
    assert.ok(['contracts:list', 'contracts:detail', 'contracts:edit', 'contracts:journal-add'].includes(r.name), l);
  }
  // a person's contracts, any state
  assert.deepEqual(numbers(listOf(m, '#/contracts?state=all&person=p1')), ['c1']);
});

// M9: a link the contract holds to a record that is not in the folder (or a scope with sub-scopes) is offered, chosen
// @relation(STO-0040, scope=function)
test('form: a supplier, manager, scope, tender and inherited contract that are not in the folder are offered, chosen, as not found', () => {
  const m = fold(base({
    c1: contract({ number: '10/2024', scope: '999', supplier: 'gone', manager: 'p9', tender: 't9', inherits: ['c2', 'c404'] }),
    c2: contract({ number: '2/2020' }),
    c3: contract({ number: '3/2020', scope: '2' }) // Apps has sub-scopes
  }));
  const out = formOf(m, 'c1', { who: 'e' });
  for (const [k, id] of [['scope', '999'], ['supplier', 'gone'], ['manager', 'p9'], ['tender', 't9']]) {
    assert.match(out, new RegExp('<select name="' + k + '" id="id_' + k + '">[\\s\\S]*?<option value="' + id + '" selected>' + id + ' \\(not found\\)</option>\\n</select>'), k);
  }
  assert.match(out, /<option value="c2" selected>2\/2020<\/option>[\s\S]*<option value="c404" selected>c404 \(not found\)<\/option>\n<\/select>/);
  const parent = formOf(m, 'c3', { who: 'e' });
  assert.match(parent, /<option value="2" selected>\/DGA\/Apps \(has sub-scopes\)<\/option>/);
  // nothing added to a contract whose links are all there, nor to a new one
  assert.doesNotMatch(formOf(m, 'c2', { who: 'e' }), /not found|has sub-scopes/);
  assert.doesNotMatch(formOf(m, null, { who: 'e' }), /not found|has sub-scopes/);
});
