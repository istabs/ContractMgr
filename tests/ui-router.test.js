// The routes of the page: one table, hash addresses that mirror the original's paths.
// @relation(UI-0014, scope=file)
// @relation(UI-0019, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../app/js/ui/router.js');
const J = require('../app/js/domain/journal-links.js');

test('every route of the table is reached by its own address, and href builds that address', () => {
  const names = new Set();
  for (const r of R.ROUTES) {
    assert.ok(!names.has(r.name), 'one name per route: ' + r.name);
    names.add(r.name);
    const params = {};
    r.parts.filter((p) => p[0] === ':').forEach((p, i) => { params[p.slice(1)] = String(10 + i); });
    const hash = R.href(r.name, params);
    const back = R.parse(hash);
    assert.equal(back.name, r.name, hash);
    assert.deepEqual(back.params, params, hash);
    assert.match(r.milestone, /^[MST]\d+[abc]?$/);
  }
});

test('the addresses are the original\'s paths without /t/<slug>/, and its URL names', () => {
  assert.equal(R.href('contracts:suppliers'), '#/contracts/suppliers');
  assert.equal(R.href('contracts:supplier-detail', { id: '7' }), '#/contracts/suppliers/7');
  assert.equal(R.href('contracts:supplier-edit', { id: '7' }), '#/contracts/suppliers/7/edit');
  assert.equal(R.href('tenant-settings'), '#/settings');
  assert.equal(R.href('home'), '#/');
  assert.equal(R.parse('#/contracts/new').name, 'contracts:create', 'a fixed segment wins over an id');
  assert.equal(R.parse('#/contracts/suppliers').name, 'contracts:suppliers');
  assert.equal(R.parse('#/tenders/types/3/edit').name, 'tenders:type-edit');
});

test('the links of journal notes are routes', () => {
  const m = { contract: new Map([['12', { id: '12', number: 'N' }]]), tender: new Map([['3', { id: '3', internal_id: 'T' }]]) };
  for (const hash of ['#/contracts/12', '#/tenders/3', '#/contracts/people', '#/contracts/suppliers', '#/scopes', '#/gantt', '#/budget', '#/priority', '#/workflow'])
    assert.notEqual(R.parse(hash).name, 'notfound', hash);
  assert.ok(Object.keys(J.REPORTS).every((name) => R.parse('#/' + name).name !== 'notfound'), 'every report a note can name');
  assert.ok(m);
});

test('empty, "#", "#/" and a trailing slash', () => {
  for (const h of ['', '#', '#/', null, undefined]) assert.equal(R.parse(h).name, 'home', String(h));
  assert.equal(R.parse('#/settings/').name, 'tenant-settings');
  assert.equal(R.parse('#/contracts/suppliers/12/edit/').params.id, '12');
  assert.equal(R.parse('#//settings').name, 'tenant-settings', 'empty segments are ignored');
});

test('unknown routes, bad ids and malformed escapes are not found, never an error', () => {
  for (const h of ['#/nothing', '#/contracts/12/nothing', '#/contracts/ABC', '#/contracts/a b', '#/contracts/%E0%A4%A', '#/contracts/' + 'a'.repeat(41),
    '#/contracts/-1', '#settings', '#/contracts/..', '#/contracts/%2e%2e', '#/contracts/<script>', '#/constructor', '#/__proto__'])
    assert.equal(R.parse(h).name, 'notfound', h);
  assert.equal(R.parse('#/contracts/' + 'a'.repeat(40)).name, 'contracts:detail', 'an id of 40 characters');
});

test('the query: read as Django reads it, repeated names kept, "+" a space, a bad escape kept as written', () => {
  const r = R.parse('#/contracts?sort=-date,supplier&q=Ação+x&state=all&state=active&bad=%E0%A4&empty');
  assert.equal(R.get(r.query, 'sort'), '-date,supplier');
  assert.equal(R.get(r.query, 'q'), 'Ação x');
  assert.deepEqual(r.query.get('state'), ['all', 'active']);
  assert.equal(R.get(r.query, 'state'), 'active', 'the last value, as QueryDict.get');
  assert.equal(R.get(r.query, 'bad'), '%E0%A4');
  assert.equal(R.get(r.query, 'empty'), '');
  assert.equal(R.get(r.query, 'missing'), '');
  assert.equal(r.path, '/contracts');
  assert.ok(r.url.startsWith('/contracts?'));
});

test('url is what return-to keeps: a path of this application with its query', () => {
  assert.equal(R.parse('#/contracts/suppliers?sort=name').url, '/contracts/suppliers?sort=name');
  assert.equal(R.parse('#/settings').url, '/settings');
  assert.equal(R.parse('#/x').url, '/x');
  assert.equal(R.parse('').url, '/');
});

test('href: parameters escaped, a missing one refused, unknown routes refused, empty query values left out', () => {
  assert.throws(() => R.href('contracts:detail'), /needs id/);
  assert.throws(() => R.href('contracts:detail', { id: '' }), /needs id/);
  assert.throws(() => R.href('nope'), /No route/);
  assert.equal(R.href('contracts:detail', { id: 'a/b?c' }), '#/contracts/a%2Fb%3Fc');
  assert.equal(R.href('contracts:list', null, { q: 'a b&c', page: '', sort: null, state: ['all', 'x'] }), '#/contracts?q=a+b%26c&state=all&state=x');
  assert.equal(R.href('contracts:list', null, new Map([['q', ['é']]])), '#/contracts?q=%C3%A9');
});

test('withQuery: set and remove values; the page is dropped unless kept', () => {
  const r = R.parse('#/contracts/suppliers?sort=name&page=3&q=x');
  assert.equal(R.withQuery(r, { sort: '-name' }), '#/contracts/suppliers?sort=-name&q=x');
  assert.equal(R.withQuery(r, { page: 4 }, true), '#/contracts/suppliers?sort=name&page=4&q=x');
  assert.equal(R.withQuery(r, { q: '', sort: null }), '#/contracts/suppliers');
  assert.equal(R.withQuery(r, {}), '#/contracts/suppliers?sort=name&q=x');
  assert.equal(R.writeQuery(r.query), 'sort=name&page=3&q=x', 'the route is not changed');
});
