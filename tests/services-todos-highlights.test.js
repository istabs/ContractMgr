'use strict';
// The todos seen together (services/todos.js, todos/test_todos) and the highlights of the Activity report
// (services/highlights.js, dashboard/test_highlights), over a folder in memory.
// @relation(TOD-0009, scope=file)
// @relation(TOD-0013, scope=file)
// @relation(JTD-0005, scope=file)
// @relation(ACT-0008, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');
const CS = require('../app/js/services/contracts.js');
const TS = require('../app/js/services/tenders.js');
const TD = require('../app/js/services/todos.js');
const H = require('../app/js/services/highlights.js');

const ADMIN = { person: 'p1', role: 'admin' };
const EDITOR = { person: 'p2', role: 'editor' };
const VIEWER = { person: 'p3', role: 'viewer' };
const TODAY = '2026-06-15';

async function world() {
  let t = Date.UTC(2026, 5, 15, 10);
  const repo = new Repo(new MemoryStorage({
    'people.toml': 'schema = 1\n[[people]]\nid = "p1"\nref = "CSA"\n[[people]]\nid = "p2"\nref = "JPM"\n[[people]]\nid = "p3"\nref = "RMS"\n',
  }), { now: () => (t += 1000) });
  await repo.load();
  return repo;
}
const refused = (name, re) => (e) => e.name === name && (!re || re.test(e.message));
const formError = (field, re) => (e) => e.name === 'FormError' && e.errors[field] && re.test(e.errors[field].join(' '));
const snapshot = (repo) => JSON.stringify(Object.keys(repo.storage.files).sort().map((p) => [p, repo.storage.files[p].text]));

test('todos: rows and counts cover both journals and skip notes; a todo common to the lots is listed once', async () => {
  const repo = await world();
  assert.deepEqual(TD.todo_rows(repo.model, TODAY, 'all'), []);
  assert.deepEqual(TD.counts(repo.model, TODAY), [0, 0]);
  const c = await CS.save_contract(repo, EDITOR, null, { number: '1/2026', aka: 'Adobe' });
  await CS.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', description: 'a note' });
  await CS.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', description: 'overdue', todo: true, owner: 'p3', due: '2026-06-14' });
  await CS.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', description: 'due today', todo: true, due: TODAY });
  const done = await CS.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', description: 'done', todo: true, due: '2026-01-01' });
  await CS.complete_journal_todo(repo, EDITOR, c.id, done.id, true);
  const a = await TS.save_tender(repo, EDITOR, null, { state: 'lead', aka: 'A' });
  const b = await TS.save_tender(repo, EDITOR, null, { state: 'lead', aka: 'B', lots: [a.id] });
  await TS.add_journal_entry(repo, EDITOR, b.id, { date: '2026-06-01', description: 'common', todo: true, common: true });
  const rows = TD.todo_rows(repo.model, TODAY, 'all');
  assert.deepEqual(rows.map((r) => [r.title, r.status, r.owner, r.source_name]).sort(),
    [['common', 'open', '', [a, b].sort((x, y) => (x.id < y.id ? -1 : 1))[0].aka], ['done', 'done', '', '1/2026 - Adobe'],
      ['due today', 'open', '', '1/2026 - Adobe'], ['overdue', 'overdue', 'RMS', '1/2026 - Adobe']].sort());
  assert.deepEqual(TD.todo_rows(repo.model, TODAY, 'open').map((r) => r.title).sort(), ['common', 'due today', 'overdue']);
  assert.deepEqual(TD.todo_rows(repo.model, TODAY, 'overdue').map((r) => r.title), ['overdue']);
  assert.deepEqual(TD.todo_rows(repo.model, TODAY, 'done').map((r) => r.title), ['done']);
  assert.deepEqual(TD.counts(repo.model, TODAY), [3, 1]);
  assert.equal(rows.find((r) => r.title === 'overdue').status_rank, 0);
});

test('todos: deleting the owner keeps the todo; deleting the entry removes it', async () => {
  const repo = await world();
  const c = await CS.save_contract(repo, EDITOR, null, { number: '1' });
  const e = await CS.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', description: 'x', todo: true, owner: 'p3' });
  await repo.storage.write('people.toml', 'schema = 1\n[[people]]\nid = "p1"\nref = "CSA"\n[[people]]\nid = "p2"\nref = "JPM"\n');
  await repo.refresh();
  assert.deepEqual(TD.todo_rows(repo.model, TODAY, 'all').map((r) => [r.title, r.owner]), [['x', '']]);
  await CS.delete_journal_entry(repo, ADMIN, c.id, e.id);
  assert.deepEqual(TD.todo_rows(repo.model, TODAY, 'all'), []);
});

test('highlights: added with spaces tidied; only that user\'s, in the period, ignoring case, by date', async () => {
  const repo = await world();
  await H.save_highlight(repo, EDITOR, null, { user: '  Ana   Silva ', date: '2026-06-03', text: ' Fechou \n o lote ' });
  await H.save_highlight(repo, EDITOR, null, { user: 'ANA SILVA', date: '2026-06-01', text: 'first' });
  await H.save_highlight(repo, EDITOR, null, { user: 'Rui', date: '2026-06-02', text: 'other user' });
  await H.save_highlight(repo, EDITOR, null, { user: 'Ana Silva', date: '2026-05-31', text: 'before the period' });
  const rows = H.highlight_rows(repo.model, 'ana silva', '2026-06-01', '2026-06-30');
  assert.deepEqual(rows.map((h) => [h.date, h.user, h.text]), [['2026-06-01', 'ANA SILVA', 'first'], ['2026-06-03', 'Ana Silva', 'Fechou o lote']]);
  assert.deepEqual(H.highlight_rows(repo.model, 'STRASSE', '2026-01-01', '2026-12-31'), []);
  await H.save_highlight(repo, EDITOR, null, { user: 'Straße', date: '2026-06-01', text: 'x' });
  assert.equal(H.highlight_rows(repo.model, 'STRASSE', '2026-01-01', '2026-12-31').length, 1); // Python's casefold
  assert.deepEqual(H.highlight_rows(repo.model, '', '2026-01-01', '2026-12-31'), []);
});

test('highlights: refusals change nothing; the longest values are accepted; roles', async () => {
  const repo = await world();
  const before = snapshot(repo);
  const cases = [
    [{ user: '', date: '2026-06-01', text: 'x' }, 'user', /^Este campo é obrigatório\.$/],
    [{ user: 'u'.repeat(151), date: '2026-06-01', text: 'x' }, 'user', /no máximo 150 /],
    [{ user: 'a', date: '', text: 'x' }, 'date', /obrigatório/],
    [{ user: 'a', date: '2026-02-30', text: 'x' }, 'date', /Introduza uma data válida/],
    [{ user: 'a', date: '2026-06-01', text: '   ' }, 'text', /^Este campo é obrigatório\.$/],
    [{ user: 'a', date: '2026-06-01', text: 't'.repeat(501) }, 'text', /no máximo 500 /],
  ];
  for (const [f, name, re] of cases) await assert.rejects(H.save_highlight(repo, EDITOR, null, f), formError(name, re), JSON.stringify(f).slice(0, 60));
  await assert.rejects(H.save_highlight(repo, VIEWER, null, { user: 'a', date: '2026-06-01', text: 'x' }), refused('Forbidden'));
  assert.equal(snapshot(repo), before);
  const h = await H.save_highlight(repo, EDITOR, null, { user: 'u'.repeat(150), date: '2026-06-01', text: 't'.repeat(500) });
  const e = await H.save_highlight(repo, EDITOR, h.id, { user: 'Ana', date: '2026-06-02', text: 'edited' });
  assert.deepEqual([e.id, e.user, e.text, e.created_at], [h.id, 'Ana', 'edited', h.created_at]);
  await assert.rejects(H.delete_highlight(repo, EDITOR, h.id), refused('Forbidden'));
  await H.delete_highlight(repo, ADMIN, h.id);
  assert.deepEqual(repo.model.highlights, []);
  await assert.rejects(H.delete_highlight(repo, ADMIN, h.id), refused('NotFound', /That highlight no longer exists/));
  await assert.rejects(H.save_highlight(repo, EDITOR, h.id, { user: 'a', date: '2026-06-01', text: 'x' }), refused('NotFound'));
});
