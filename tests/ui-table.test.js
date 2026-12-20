// The sortable, filterable and paged table of the list pages.
// @relation(CTR-0003, scope=file)
// @relation(CTR-0011, scope=file)
// @relation(CTR-0020, scope=file)
// @relation(UI-0008, scope=file)
// @relation(STO-0019, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../app/js/ui/table.js');
const R = require('../app/js/ui/router.js');
const LS = require('../app/js/domain/list-sorting.js');
const { html } = require('../app/js/ui/html.js');

const route = (h) => R.parse(h);
const rows = (n) => Array.from({ length: n }, (_, i) => ({ id: String(i + 1), name: 'N' + i }));

test('state: sort, search and page from the route; up to three keys, unknown ones dropped', () => {
  assert.deepEqual(T.state(route('#/contracts/suppliers'), LS.SUPPLIER_COLUMNS), { keys: [], q: '', page: '' });
  const s = T.state(route('#/contracts/suppliers?sort=-name,bogus,group,contracts,name&q=++a++b++&page=2'), LS.SUPPLIER_COLUMNS);
  assert.deepEqual(s.keys, [['name', true], ['group', false], ['contracts', false]]);
  assert.equal(s.q, 'a b');
  assert.equal(s.page, '2');
});

test('paginate: 50 a page, as the original; none, one, exactly a page, one more', () => {
  assert.equal(T.PAGE_SIZE, 50);
  assert.deepEqual(T.paginate([], ''), { rows: [], page: 1, pages: 1, count: 0, all: false, capped: false });
  assert.equal(T.paginate(rows(1), '').rows.length, 1);
  const fifty = T.paginate(rows(50), '');
  assert.equal(fifty.pages, 1);
  const more = T.paginate(rows(51), '2');
  assert.equal(more.pages, 2);
  assert.deepEqual(more.rows.map((r) => r.id), ['51']);
});

test('paginate: a page that is not a positive number is the first; past the last, the last', () => {
  for (const p of ['', '0', '-1', 'abc', '1.5', ' 2', null, undefined, '²', '00']) assert.equal(T.paginate(rows(120), p).page, 1, String(p));
  assert.equal(T.paginate(rows(120), '٢').page, 2, 'digits of any script, as Python\'s int()');
  assert.equal(T.paginate(rows(120), '02').page, 2);
  assert.equal(T.paginate(rows(120), '99').page, 3);
  assert.equal(T.paginate(rows(120), '3').rows.length, 20);
});

test('paginate: "all" in any case shows every row, up to the most a page can hold', () => {
  for (const p of ['all', 'ALL', ' All ']) {
    const r = T.paginate(rows(120), p);
    assert.equal(r.all, true);
    assert.equal(r.rows.length, 120);
    assert.equal(r.capped, false);
  }
  const capped = T.paginate(rows(30), 'all', 10, 25);
  assert.equal(capped.rows.length, 25);
  assert.equal(capped.capped, true);
  assert.equal(capped.count, 30);
  assert.equal(T.paginate(rows(2001), 'all').rows.length, T.MAX_ALL);
});

test('search: every word must be in one of the texts, ignoring case as PostgreSQL does; blank searches keep all', () => {
  const list = [{ n: 'Adobe Systems', g: 'DGA' }, { n: 'Outsystems, S.A.', g: '' }, { n: 'Segurança & Cª', g: null }, { n: 'straße', g: 'x' }];
  const texts = (r) => [r.n, r.g];
  assert.equal(T.search(list, '', texts).length, 4);
  assert.equal(T.search(list, '   ', texts).length, 4);
  assert.equal(T.search(list, null, texts).length, 4);
  assert.deepEqual(T.search(list, 'systems', texts).map((r) => r.n), ['Adobe Systems', 'Outsystems, S.A.']);
  assert.deepEqual(T.search(list, 'ADOBE dga', texts).map((r) => r.n), ['Adobe Systems']);
  assert.deepEqual(T.search(list, 'adobe outsystems', texts), [], 'each word must match');
  assert.deepEqual(T.search(list, 'SEGURANÇA', texts).map((r) => r.n), ['Segurança & Cª']);
  assert.deepEqual(T.search(list, 'STRASSE', texts), [], "PostgreSQL's upper() keeps ß, so STRASSE does not match straße");
  assert.deepEqual(T.search(list, '<script>', texts), []);
  assert.deepEqual(T.search(list, '.*', texts), [], 'a word is text, not a pattern');
});

test('order: the original\'s order of the lists, with its collation; ties by the default order', () => {
  const sup = [{ id: '2', name: 'beta', group: '', n_contracts: 1 }, { id: '1', name: 'Alfa', group: 'x', n_contracts: 3 }, { id: '3', name: 'Ålfa', group: '', n_contracts: 1 }];
  assert.deepEqual(T.order('suppliers', sup, []).map((r) => r.id), ['1', '3', '2']);
  assert.deepEqual(T.order('suppliers', sup, [['contracts', true]]).map((r) => r.id), ['1', '3', '2']);
  assert.deepEqual(T.order('suppliers', sup, [['group', false]]).map((r) => r.id), ['1', '3', '2'], 'empty groups last');
  assert.deepEqual(T.order('suppliers', [], [['name', false]]), []);
  assert.throws(() => T.order('nothing', sup, []), /No list/);
});

test('headers: the addresses of list-sorting.js become the route\'s, the page is dropped, the search kept', () => {
  const r = route('#/contracts/suppliers?q=a&page=3&sort=name');
  const [cols, clear] = T.headers(r, [['name', false]], LS.SUPPLIER_COLUMNS, LS.LOOKUP_NUMERIC);
  assert.equal(clear, '#/contracts/suppliers?q=a');
  const name = cols.find((c) => c.key === 'name'), count = cols.find((c) => c.key === 'contracts');
  assert.equal(name.href, '#/contracts/suppliers?q=a&sort=-name');
  assert.equal(name.direction, 'asc');
  assert.equal(name.remove_href, '#/contracts/suppliers?q=a');
  assert.equal(count.num, true);
  assert.equal(count.asc_href, '#/contracts/suppliers?q=a&sort=name%2Ccontracts');
  const [, none] = T.headers(route('#/contracts/suppliers'), [], LS.SUPPLIER_COLUMNS);
  assert.equal(none, null);
  const [plain] = T.headers(route('#/contracts/suppliers'), [['name', false]], LS.SUPPLIER_COLUMNS);
  assert.equal(plain[0].remove_href, '#/contracts/suppliers');
});

test('sortHeader: the markup of _sort_header.html, with the key number when sorted by several', () => {
  const [cols] = T.headers(route('#/x'), [['group', true], ['name', false]], LS.SUPPLIER_COLUMNS, LS.LOOKUP_NUMERIC);
  const group = String(T.sortHeader(cols.find((c) => c.key === 'group')));
  assert.match(group, /^<th scope="col" aria-sort="descending">/);
  assert.match(group, /<a class="sort-down is-on" href="#\/x\?sort=-group%2Cname" title="Group descending" aria-label="Group descending">&#9662;<\/a>/);
  assert.match(group, /<span class="sort-mark" title="Descending, key 1">▼<sup>1<\/sup><\/span>/);
  assert.match(group, /title="Remove group from the sort"/);
  const name = String(T.sortHeader(cols.find((c) => c.key === 'name')));
  assert.doesNotMatch(name, /aria-sort/, 'only the first key is announced');
  assert.match(name, /<sup>2<\/sup>/);
  const count = String(T.sortHeader(cols.find((c) => c.key === 'contracts')));
  assert.match(count, /^<th scope="col" class="num">/);
  assert.match(count, /title="Contracts ascending, added to the sort"/);
  assert.doesNotMatch(count, /sort-mark|sort-remove/);
});

test('filterBox, pager and table: escaped values, nothing when one page, the original\'s wording', () => {
  const r = route('#/contracts/suppliers?q=%22%3E%3Cscript%3E');
  const box = String(T.filterBox(r, { q: '"><script>', placeholder: 'Search name' }));
  assert.match(box, /value="&quot;&gt;&lt;script&gt;"/);
  assert.match(box, /data-form="table-filter"/);
  assert.match(box, /<a href="#\/contracts\/suppliers">Clear<\/a>/);
  assert.equal(String(T.pager(r, T.paginate(rows(50), ''))), '');
  const p2 = String(T.pager(route('#/l?sort=name'), T.paginate(rows(120), '2')));
  assert.match(p2, /href="#\/l\?sort=name&amp;page=1">‹ Previous/);
  assert.match(p2, /Page 2 of 3/);
  assert.match(p2, /href="#\/l\?sort=name&amp;page=3">Next ›/);
  assert.match(p2, /href="#\/l\?sort=name&amp;page=all">Show all 120/);
  const first = String(T.pager(route('#/l'), T.paginate(rows(120), '1')));
  assert.doesNotMatch(first, /Previous/);
  const last = String(T.pager(route('#/l'), T.paginate(rows(120), '3')));
  assert.doesNotMatch(last, /Next/);
  const all = String(T.pager(route('#/l?page=all&sort=name'), T.paginate(rows(30), 'all', 10, 25), 25));
  assert.match(all, /All 25 shown, the first 25 of 30: narrow the filters to see the others/);
  assert.match(all, /href="#\/l\?sort=name">Show in pages/);
  const [cols] = T.headers(route('#/l'), [], LS.SUPPLIER_COLUMNS);
  assert.equal(String(T.table({ columns: cols, rows: [], row: () => html`` })), '<p class="muted">Nothing here yet.</p>');
  assert.equal(String(T.table({ columns: cols, rows: [], row: () => html``, empty: '<none>' })), '<p class="muted">&lt;none&gt;</p>');
  const t = String(T.table({ columns: cols, rows: [{ name: '<b>' }], row: (x) => html`<tr><td>${x.name}</td></tr>`, after: html`<th></th>`, id: 'sup' }));
  assert.match(t, /^<table class="data" id="sup">/);
  assert.match(t, /<td>&lt;b&gt;<\/td>/);
  assert.match(t, /<th><\/th>/);
});
