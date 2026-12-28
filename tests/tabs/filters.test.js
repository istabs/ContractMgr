// Views, search, filters, sorts and groups of tasks (domain/tasks/filters.js).
// @relation(TSK-0007, scope=file)
// @relation(TSK-0008, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../../app/js/domain/tasks/filters.js');
const { model } = require('./example.js');

const NOW = '2027-01-05T12:00:00Z';
const ids = (list) => list.map((t) => t.id);
const m = model([
  { id: 'a', title: 'Relatório anual', due: '2027-01-04', priority: 'low', list: 'L1', tags: ['Legal'], assignee: 'p1' },
  { id: 'b', title: 'beta', due: '2027-01-05', due_time: '18:00', priority: 'urgent', notes: 'pay the FEES' },
  { id: 'c', title: 'Alfa', due: '2027-01-05', due_time: '09:00', status: 'doing', assignee: 'gone', list: 'gone' },
  { id: 'd', title: 'delta', due: '2027-02-01', checklist: [{ id: 'x', text: 'sign it', done: false }], links: ['contract:12'] },
  { id: 'e', title: 'no date', position: 5, created_at: '2027-01-01T00:00:00Z' },
  { id: 'f', title: 'done old', status: 'done', done_at: '2027-01-01T00:00:00Z' },
  { id: 'g', title: 'done new', status: 'done', done_at: '2027-01-03T00:00:00Z' },
  { id: 'h', title: 'hidden', archived: true, due: '2027-01-01' }
], { people: ['p1'] });
m.people = [{ id: 'p1', ref: 'abs', name: 'Ana' }];
m.lists = [{ id: 'L1', name: 'Work', position: null }];
m.list.set('L1', m.lists[0]);
m.person.set('p1', m.people[0]);
const view = (v, more) => ids(F.filter(m, Object.assign({ view: v, now: NOW }, more)));

test('the views: today holds what is overdue; done and archived are apart', () => {
  assert.deepEqual(view('today'), ['a', 'b', 'c']);
  assert.deepEqual(view('overdue'), ['a', 'c']);
  assert.deepEqual(view('upcoming'), ['d']);
  assert.deepEqual(view('done'), ['f', 'g']);
  assert.deepEqual(view('all'), ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  assert.deepEqual(view('all', { archived: true }).length, 8);
  assert.deepEqual(F.filter(model([]), { view: 'today', now: NOW }), []);
});

test('search: every word, in title, notes, tags or checklist, ignoring case and accents', () => {
  assert.deepEqual(view('all', { q: 'relatorio' }), ['a']);
  assert.deepEqual(view('all', { q: '  RELATÓRIO   anual ' }), ['a']);
  assert.deepEqual(view('all', { q: 'relatorio beta' }), []);
  assert.deepEqual(view('all', { q: 'fees' }), ['b']);
  assert.deepEqual(view('all', { q: 'sign' }), ['d']);
  assert.deepEqual(view('all', { q: 'legal' }), ['a']);
  assert.equal(view('all', { q: '   ' }).length, 7);
  assert.equal(view('all', { q: '.*' }).length, 0);
});

test('filters: list, assignee, tag, priority, status, link; "none" is also a reference to nothing', () => {
  assert.deepEqual(view('all', { list: 'L1' }), ['a']);
  assert.ok(view('all', { list: 'none' }).includes('c'));
  assert.ok(!view('all', { list: 'none' }).includes('a'));
  assert.deepEqual(view('all', { assignee: 'p1' }), ['a']);
  assert.ok(view('all', { assignee: 'none' }).includes('c'));
  assert.deepEqual(view('all', { tag: ' LEGAL' }), ['a']);
  assert.deepEqual(view('all', { priority: 'urgent' }), ['b']);
  assert.deepEqual(view('all', { status: 'doing' }), ['c']);
  assert.deepEqual(view('all', { link: 'contract:12' }), ['d']);
});

test('sorts: what has no value goes last in either direction', () => {
  const all = F.filter(m, { view: 'all', now: NOW });
  assert.deepEqual(ids(F.sort(all, 'due')).slice(0, 4), ['a', 'c', 'b', 'd']);
  assert.deepEqual(ids(F.sort(all, 'due', true)).slice(0, 4), ['d', 'b', 'c', 'a']);
  assert.deepEqual(ids(F.sort(all, 'due', true)).slice(4).sort(), ['e', 'f', 'g']);
  assert.deepEqual(ids(F.sort(all, 'priority')).slice(0, 2), ['b', 'a']);
  assert.deepEqual(ids(F.sort(all, 'title')).slice(0, 2), ['c', 'b']);
  assert.deepEqual(ids(F.sort(all, 'done')).slice(0, 2), ['g', 'f']);
  assert.equal(F.sort(all, 'position')[0].id, 'e');
  assert.equal(F.sort(all, 'created')[0].id, 'e');
  assert.deepEqual(ids(F.sort(all, 'nonsense')), ids(F.sort(all, 'due')));
  assert.deepEqual(ids(all), ['a', 'b', 'c', 'd', 'e', 'f', 'g'], 'the list given is not changed');
  assert.deepEqual(F.sort([], 'due'), []);
});

test('a due date without a time comes after the times of that day', () => {
  const t = model([{ id: 'a', due: '2027-01-05' }, { id: 'b', due: '2027-01-05', due_time: '23:59' }]).tasks;
  assert.deepEqual(ids(F.sort(t, 'due')), ['b', 'a']);
});

test('groups: in the order of the thing grouped, what has none last', () => {
  const all = F.sort(F.filter(m, { view: 'all', now: NOW }), 'due');
  const keys = (by) => F.group(m, all, by, NOW).map((g) => g.key);
  assert.deepEqual(keys('list'), ['L1', '']);
  assert.deepEqual(keys('assignee'), ['p1', '']);
  assert.equal(F.group(m, all, 'assignee', NOW)[0].name, 'abs - Ana');
  assert.deepEqual(keys('priority'), ['urgent', 'low', '']);
  assert.deepEqual(keys('status'), ['todo', 'doing', 'done']);
  assert.deepEqual(keys('due'), ['overdue', '2027-01-05', '2027-02-01', '']);
  assert.deepEqual(keys(undefined), ['']);
  assert.deepEqual(F.group(m, [], 'due', NOW), []);
  assert.equal(F.group(m, all, 'list', NOW).reduce((n, g) => n + g.tasks.length, 0), all.length);
});
