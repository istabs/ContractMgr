// The scope tree's services against the border conditions of the original's tests (scopes/tests: test_services,
// test_move_many, test_undo, test_ordering, test_unicode, test_name_path, test_scope_dates), over a folder in memory,
// plus what a folder adds: roles, a file changed outside, a write that fails half way, hand-written files.
// @relation(SCP-0001, scope=file)
// @relation(SCP-0002, scope=file)
// @relation(SCP-0004, scope=file)
// @relation(SCP-0009, scope=file)
// @relation(SCP-0010, scope=file)
// @relation(SCP-0012, scope=file)
// @relation(SCP-0013, scope=file)
// @relation(SCP-0014, scope=file)
// @relation(STO-0019, scope=file)
// @relation(STO-0020, scope=file)
// @relation(STO-0022, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');
const S = require('../app/js/services/scopes.js');
const N = require('../app/js/domain/names.js');

const ADMIN = { person: 'p1', role: 'admin' };
const OTHER = { person: 'p2', role: 'admin' };
const NOBODY = { person: null, role: 'admin' }; // an administrator not recorded: nothing goes to the history
const NFC = 'Formação';
const NFD = NFC.normalize('NFD');

// A folder in memory with a clock that moves one second per call.
function repoOf(files = {}) {
  let t = Date.UTC(2026, 0, 1);
  return new Repo(new MemoryStorage(files), { now: () => (t += 1000) });
}

//   DGA
//     Apps
//       Outsystems
//     Formação
//   DSCI
//     Infra
async function tree() {
  const repo = repoOf();
  await repo.load();
  const w = { repo };
  w.dga = (await S.create_scope(repo, ADMIN, { name: 'DGA' })).id;
  w.apps = (await S.create_scope(repo, ADMIN, { name: 'Apps', parent: w.dga })).id;
  w.outsystems = (await S.create_scope(repo, ADMIN, { name: 'Outsystems', parent: w.apps })).id;
  w.formacao = (await S.create_scope(repo, ADMIN, { name: 'Formação', parent: w.dga })).id;
  w.dsci = (await S.create_scope(repo, ADMIN, { name: 'DSCI' })).id;
  w.infra = (await S.create_scope(repo, ADMIN, { name: 'Infra', parent: w.dsci })).id;
  w.get = (id) => repo.model.scope.get(id);
  w.parent = (id) => repo.model.scope.get(id).parent || null;
  w.parents = () => Object.fromEntries(repo.model.scopes.map((s) => [s.name, s.parent || null]));
  w.snapshot = () => repo.storage.files['scopes.toml'].text + (repo.storage.files['scopes-history.toml'] || { text: '' }).text;
  w.path = (id) => S.name_path(repo.model, id);
  return w;
}
const refused = (name, re) => (e) => e.name === name && (!re || re.test(e.message));

// ---- create, rename (test_services, test_unicode)

test('create: ids and locations, the name cleaned, unique among siblings ignoring case and spacing', async () => {
  const w = await tree();
  assert.equal(w.path(w.dga), '/DGA');
  assert.equal(w.path(w.outsystems), '/DGA/Apps/Outsystems');
  assert.equal(w.repo.model.tree.get(w.outsystems).depth, 2);
  assert.match(w.dga, /^n[0-9a-z]{14}$/);
  assert.equal(w.get(w.dga).created_at, '2026-01-01T00:00:02Z'); // the clock: once for the id, once for the moment
  await assert.rejects(S.create_scope(w.repo, ADMIN, { name: '  apps ', parent: w.dga }), refused('ScopeError', /^There is already a scope called 'apps' there\.$/));
  await assert.rejects(S.create_scope(w.repo, ADMIN, { name: 'dsci' }), refused('ScopeError')); // the top level counts too
  await S.create_scope(w.repo, ADMIN, { name: 'Apps', parent: w.dsci }); // under another parent
  for (const bad of ['', '   ', '\t\n', 'x'.repeat(201), null, undefined]) {
    await assert.rejects(S.create_scope(w.repo, ADMIN, { name: bad }), refused('ScopeError', /^The name can't be (empty|longer than 200 characters)\.$/), String(bad));
  }
  assert.equal((await S.create_scope(w.repo, ADMIN, { name: 'x'.repeat(200) })).name.length, 200);
  assert.equal((await S.create_scope(w.repo, ADMIN, { name: '  New \t  one\x85' })).name, 'New one');
  await assert.rejects(S.create_scope(w.repo, ADMIN, { name: 'Z', parent: 'missing' }), refused('ScopeError', /^That scope no longer exists\.$/));
  await assert.rejects(S.create_scope(w.repo, ADMIN, { name: 'Z', parent: '__proto__' }), refused('ScopeError'));
});

test('names: stored composed, the two forms clash, other text untouched, a slash shown as written', async () => {
  const w = await tree();
  const s = await S.create_scope(w.repo, ADMIN, { name: NFD, parent: w.dsci });
  assert.equal(s.name, NFC);
  await assert.rejects(S.create_scope(w.repo, ADMIN, { name: NFC, parent: w.dsci }), refused('ScopeError'));
  await assert.rejects(S.create_scope(w.repo, ADMIN, { name: NFD.toUpperCase(), parent: w.dsci }), refused('ScopeError'));
  assert.equal((await S.create_scope(w.repo, ADMIN, { name: 'Plain ASCII' })).name, 'Plain ASCII');
  assert.equal((await S.create_scope(w.repo, ADMIN, { name: '日本語 ✓' })).name, '日本語 ✓');
  await S.rename_scope(w.repo, ADMIN, w.apps, NFD + ' 2');
  assert.equal(w.get(w.apps).name, NFC + ' 2');
  const io = await S.create_scope(w.repo, ADMIN, { name: 'I/O', parent: w.dsci });
  assert.equal(w.path(io.id), '/DSCI/I/O');
  // names that differ only in a final sigma are the same for upper(), as for the original
  await S.create_scope(w.repo, ADMIN, { name: 'οδος' });
  await assert.rejects(S.create_scope(w.repo, ADMIN, { name: 'ΟΔΟΣ' }), refused('ScopeError'));
  await assert.rejects(S.create_scope(w.repo, ADMIN, { name: 'οδοσ' }), refused('ScopeError'));
});

test('rename: the tree stays, a sibling name is refused, its own name in another case is fine, no change writes nothing', async () => {
  const w = await tree();
  await S.rename_scope(w.repo, ADMIN, w.apps, 'Aplicações');
  assert.equal(w.get(w.apps).name, 'Aplicações');
  assert.equal(w.path(w.outsystems), '/DGA/Aplicações/Outsystems');
  await assert.rejects(S.rename_scope(w.repo, ADMIN, w.apps, 'formação'), refused('ScopeError'));
  await S.rename_scope(w.repo, ADMIN, w.apps, 'APLICAÇÕES');
  assert.equal(w.get(w.apps).name, 'APLICAÇÕES');
  const before = w.repo.storage.files['scopes.toml'].lastModified;
  assert.equal((await S.rename_scope(w.repo, ADMIN, w.apps, '  APLICAÇÕES ')).name, 'APLICAÇÕES');
  assert.equal(w.repo.storage.files['scopes.toml'].lastModified, before);
  await S.rename_scope(w.repo, ADMIN, w.dga, 'Direção-Geral');
  assert.equal(w.path(w.outsystems), '/Direção-Geral/APLICAÇÕES/Outsystems');
  await assert.rejects(S.rename_scope(w.repo, ADMIN, 'gone', 'x'), refused('ScopeError', /no longer exists/));
  await assert.rejects(S.rename_scope(w.repo, ADMIN, w.apps, ' '), refused('ScopeError', /empty/));
});

// ---- dates (test_scope_dates)

test('dates: set, change and clear; only an end; one day; the end before the start; years out of range', async () => {
  const w = await tree();
  const set = (a, b) => S.set_scope_dates(w.repo, ADMIN, w.dga, a, b);
  let s = await set('2022-01-05', '2026-12-31');
  assert.deepEqual([s.started, s.ended], ['2022-01-05', '2026-12-31']);
  s = await set('2023-01-01', null);
  assert.deepEqual([s.started, s.ended], ['2023-01-01', null]);
  s = await set('', '');
  assert.deepEqual([s.started, s.ended], [null, null]);
  assert.equal((await set(null, '2025-05-05')).ended, '2025-05-05');
  assert.equal((await set('2025-05-05', '2025-05-05')).started, '2025-05-05');
  assert.equal(w.get(w.apps).started, null); // sub-scopes keep their own
  await set('2022-01-01', '2022-06-01');
  await assert.rejects(set('2023-01-01', '2022-01-01'), refused('ScopeError', /^The end can't be before the start\.$/));
  await assert.rejects(set('1989-12-31', null), refused('ScopeError', /^The start date must be between 1990 and 2100\.$/));
  await assert.rejects(set(null, '2101-01-01'), refused('ScopeError', /^The end date must be between 1990 and 2100\.$/));
  for (const bad of ['05/01/2022', '2022-02-30', '2022-1-5', 20220105, ' 2022-01-05']) {
    await assert.rejects(set(bad, null), refused('ScopeError', /^The start date must be written like 2026-01-31\.$/), String(bad));
  }
  s = w.get(w.dga);
  assert.deepEqual([s.started, s.ended], ['2022-01-01', '2022-06-01']);
  s = await set('1990-01-01', '2100-12-31');
  assert.deepEqual([s.started, s.ended], ['1990-01-01', '2100-12-31']);
  await S.delete_scope(w.repo, ADMIN, w.outsystems);
  await assert.rejects(S.set_scope_dates(w.repo, ADMIN, w.outsystems, null, null), refused('ScopeError', /no longer exists/));
});

// ---- move (test_services, test_move_many)

test('move: carries the subtree, to the top level, siblings untouched, same parent is no move', async () => {
  const w = await tree();
  await S.move_scope(w.repo, ADMIN, w.apps, w.dsci);
  assert.equal(w.parent(w.apps), w.dsci);
  assert.equal(w.path(w.outsystems), '/DSCI/Apps/Outsystems');
  assert.equal(w.path(w.formacao), '/DGA/Formação');
  await S.move_scope(w.repo, ADMIN, w.apps, null);
  assert.equal(w.parent(w.apps), null);
  assert.equal(w.path(w.outsystems), '/Apps/Outsystems');
  const text = w.snapshot();
  const same = await S.move_scope(w.repo, ADMIN, w.formacao, w.dga);
  assert.equal(same.id, w.formacao);
  assert.equal(w.snapshot(), text);
});

test('move: never into itself or a sub-scope, nor onto a name taken there; nothing changes', async () => {
  const w = await tree();
  const before = w.snapshot();
  for (const target of [w.dga, w.apps, w.outsystems]) {
    await assert.rejects(S.move_scope(w.repo, ADMIN, w.dga, target), refused('ScopeError', /^A scope can't be moved into itself or into one of its own sub-scopes\.$/));
    await assert.rejects(S.move_scopes(w.repo, ADMIN, [w.infra, w.dga], target), refused('ScopeError'));
  }
  await assert.rejects(S.move_scopes(w.repo, ADMIN, [w.infra, w.apps], w.outsystems), refused('ScopeError'));
  assert.equal(w.snapshot(), before);
  await S.create_scope(w.repo, ADMIN, { name: 'Apps', parent: w.dsci });
  const after = w.snapshot();
  await assert.rejects(S.move_scope(w.repo, ADMIN, w.apps, w.dsci), refused('ScopeError', /already a scope called 'Apps'/));
  assert.equal(w.parent(w.apps), w.dga);
  assert.equal(w.snapshot(), after);
});

test('move many: under one parent, from different parents, to the top level, an ancestor carries its selected descendants', async () => {
  const w = await tree();
  let moved = await S.move_scopes(w.repo, NOBODY, [w.apps, w.formacao], w.dsci);
  assert.deepEqual(moved.map((s) => s.id).sort(), [w.apps, w.formacao].sort());
  assert.equal(w.path(w.outsystems), '/DSCI/Apps/Outsystems');
  await S.move_scopes(w.repo, NOBODY, [w.outsystems, w.infra], w.formacao);
  assert.equal(w.parent(w.outsystems), w.formacao);
  assert.equal(w.parent(w.infra), w.formacao);
  await S.move_scopes(w.repo, NOBODY, [w.apps, w.infra], null);
  assert.equal(w.parent(w.apps), null);
  assert.equal(w.parent(w.infra), null);
  moved = await S.move_scopes(w.repo, NOBODY, [w.formacao, w.outsystems, w.dsci], w.dga);
  assert.deepEqual(moved.map((s) => s.id), [w.dsci]); // only the top-most moved on its own
  assert.equal(w.parent(w.outsystems), w.formacao);
  assert.equal(w.path(w.outsystems), '/DGA/DSCI/Formação/Outsystems');
});

test('move many: what is already there stays, duplicates count once, nothing to move writes nothing', async () => {
  const w = await tree();
  const apps = w.get(w.apps);
  const moved = await S.move_scopes(w.repo, ADMIN, [w.apps, w.infra], w.dga);
  assert.deepEqual(moved.map((s) => s.id), [w.infra]);
  assert.equal(w.get(w.apps), apps === w.get(w.apps) ? apps : w.get(w.apps));
  assert.deepEqual(w.get(w.apps), apps);
  assert.equal((await S.move_scopes(w.repo, ADMIN, [w.apps, w.apps, w.apps], w.dsci)).length, 1);
  const before = w.snapshot();
  assert.deepEqual(await S.move_scopes(w.repo, ADMIN, [w.apps], w.dsci), []);
  assert.deepEqual(await S.move_scopes(w.repo, ADMIN, [w.dga], null), []);
  assert.equal(w.snapshot(), before);
  assert.equal(w.repo.model.moves.length, 2);
});

test('move many: refusals change nothing (empty, a name clash on a later scope, two of the same name, a scope deleted)', async () => {
  const w = await tree();
  await assert.rejects(S.move_scopes(w.repo, ADMIN, [], w.dsci), refused('ScopeError', /^Select at least one scope to move\.$/));
  await assert.rejects(S.move_scopes(w.repo, ADMIN, null, w.dsci), refused('ScopeError'));
  await S.create_scope(w.repo, ADMIN, { name: 'infra', parent: w.dga });
  let before = w.snapshot();
  await assert.rejects(S.move_scopes(w.repo, ADMIN, [w.outsystems, w.infra], w.dga), refused('ScopeError'));
  assert.equal(w.snapshot(), before);
  const other = (await S.create_scope(w.repo, ADMIN, { name: 'Apps', parent: w.dsci })).id;
  before = w.snapshot();
  await assert.rejects(S.move_scopes(w.repo, ADMIN, [w.apps, other], null), refused('ScopeError', /^'Apps' and 'Apps' would have the same name under the destination\.$/));
  assert.equal(w.snapshot(), before);
  await S.create_scope(w.repo, ADMIN, { name: 'Formação', parent: w.dsci });
  before = w.snapshot();
  await assert.rejects(S.move_scopes(w.repo, ADMIN, [w.apps, w.formacao], w.dsci), refused('ScopeError'));
  assert.equal(w.snapshot(), before);
  await S.delete_scope(w.repo, ADMIN, w.outsystems);
  await assert.rejects(S.move_scopes(w.repo, ADMIN, [w.apps, w.outsystems], w.dsci), refused('ScopeError', /no longer exists/));
  await assert.rejects(S.move_scopes(w.repo, ADMIN, [w.apps], 'gone'), refused('ScopeError', /no longer exists/));
  assert.equal(w.parent(w.apps), w.dga);
  // the same name by casefold, not by upper(): refused as by the original
  const a = (await S.create_scope(w.repo, ADMIN, { name: 'Straße', parent: w.dga })).id;
  const b = (await S.create_scope(w.repo, ADMIN, { name: 'STRASSE', parent: w.dsci })).id;
  await assert.rejects(S.move_scopes(w.repo, ADMIN, [a, b], null), refused('ScopeError', /same name/));
});

// ---- history and undo (test_move_many, test_undo)

test('history: one move of a person is one batch, one entry per scope; none without a person; a refused move records nothing', async () => {
  const w = await tree();
  await S.move_scopes(w.repo, NOBODY, [w.apps], w.dsci);
  assert.equal(w.repo.model.moves.length, 0);
  await assert.rejects(S.move_scopes(w.repo, ADMIN, [w.dsci], w.outsystems), refused('ScopeError')); // Outsystems is in DSCI now
  assert.equal(w.repo.model.moves.length, 0);
  await S.move_scopes(w.repo, ADMIN, [w.formacao, w.infra], w.apps);
  const [batch] = w.repo.model.moves;
  assert.equal(batch.by, 'p1');
  assert.equal(batch.undone_at, null);
  assert.deepEqual(batch.entries.map((e) => [e.scope, e.name, e.from, e.to]),
    [[w.formacao, 'Formação', w.dga, w.apps], [w.infra, 'Infra', w.dsci, w.apps]]);
  assert.match(batch.id, /^n[0-9a-z]{14}$/);
  assert.match(batch.created_at, /^2026-01-01T00:00:\d\dZ$/);
});

test('history: the summary says what moved and where', async () => {
  const w = await tree();
  await S.move_scopes(w.repo, ADMIN, [w.apps], w.dsci);
  await S.move_scopes(w.repo, ADMIN, [w.apps, w.formacao], null);
  await S.move_scopes(w.repo, ADMIN, [w.infra], w.dga);
  assert.deepEqual(w.repo.model.moves.map((b) => b.summary),
    ["moved 'Apps' into 'DSCI'", 'moved 2 scopes to the top level', "moved 'Infra' into 'DGA'"]);
});

test('history: the latest fifty moves of each person are kept; a scope in the history can be deleted', async () => {
  const w = await tree();
  await S.move_scopes(w.repo, OTHER, [w.formacao], w.dsci);
  for (let i = 0; i < S.MAX_UNDO + 5; i++) await S.move_scopes(w.repo, ADMIN, [w.apps], i % 2 === 0 ? w.dsci : w.dga);
  const mine = w.repo.model.moves.filter((b) => b.by === 'p1');
  assert.equal(mine.length, S.MAX_UNDO);
  assert.equal(w.repo.model.moves.filter((b) => b.by === 'p2').length, 1);
  assert.equal(S.next_undo(w.repo.model, 'p1').id, mine.map((b) => b.id).sort().pop()); // the newest
  await S.move_scopes(w.repo, ADMIN, [w.outsystems], w.dsci);
  assert.deepEqual(S.blocking_references(w.repo.model, w.outsystems), []);
  await S.delete_scope(w.repo, ADMIN, w.outsystems);
  assert.equal(w.repo.model.scope.has(w.outsystems), false);
});

test('undo: nothing at first; one scope back; a group back each under its own parent; to and from the top level', async () => {
  const w = await tree();
  assert.equal(S.next_undo(w.repo.model, 'p1'), null);
  assert.equal(S.next_undo(w.repo.model, null), null);
  await assert.rejects(S.undo_last_move(w.repo, ADMIN), refused('NothingToUndo', /^There is nothing to undo\.$/));
  await assert.rejects(S.undo_last_move(w.repo, NOBODY), refused('NothingToUndo'));
  let before = w.parents();
  await S.move_scope(w.repo, ADMIN, w.apps, w.dsci);
  assert.equal(await S.undo_last_move(w.repo, ADMIN), "moved 'Apps' into 'DSCI'");
  assert.deepEqual(w.parents(), before);
  assert.equal(w.path(w.outsystems), '/DGA/Apps/Outsystems');
  const landing = (await S.create_scope(w.repo, ADMIN, { name: 'Landing' })).id;
  before = w.parents();
  await S.move_scopes(w.repo, ADMIN, [w.outsystems, w.infra, w.formacao], landing);
  await S.undo_last_move(w.repo, ADMIN);
  assert.deepEqual(w.parents(), before);
  await S.move_scope(w.repo, ADMIN, w.dsci, w.dga);
  await S.undo_last_move(w.repo, ADMIN);
  assert.equal(w.parent(w.dsci), null);
  await S.move_scope(w.repo, ADMIN, w.apps, null);
  await S.undo_last_move(w.repo, ADMIN);
  assert.equal(w.parent(w.apps), w.dga);
});

test('undo: walks back in reverse; an undone move is not offered again and is not a new move; each person has their own', async () => {
  const w = await tree();
  const start = w.parents();
  await S.move_scope(w.repo, ADMIN, w.apps, w.dsci);
  const afterFirst = w.parents();
  await S.move_scope(w.repo, ADMIN, w.formacao, w.dsci);
  await S.move_scope(w.repo, OTHER, w.infra, w.dga);
  assert.equal(S.next_undo(w.repo.model, 'p1').summary, "moved 'Formação' into 'DSCI'");
  await S.undo_last_move(w.repo, ADMIN);
  assert.deepEqual({ ...w.parents(), Infra: w.dsci }, afterFirst);
  await S.undo_last_move(w.repo, ADMIN);
  assert.deepEqual({ ...w.parents(), Infra: w.dsci }, start);
  await assert.rejects(S.undo_last_move(w.repo, ADMIN), refused('NothingToUndo'));
  assert.equal(w.parent(w.infra), w.dga); // theirs was not touched
  assert.ok(S.next_undo(w.repo.model, 'p2'));
  assert.equal(w.repo.model.moves.length, 3);
  assert.ok(w.repo.model.moves.filter((b) => b.by === 'p1').every((b) => /^2026-01-01T00:00:\d\dZ$/.test(b.undone_at)));
  assert.equal(w.repo.model.moves.find((b) => b.by === 'p2').undone_at, null);
});

test('undo: impossible when a scope was deleted or moved elsewhere, or its old parent is gone; the move is dropped', async () => {
  const w = await tree();
  await S.move_scope(w.repo, ADMIN, w.outsystems, w.dsci);
  await S.delete_scope(w.repo, ADMIN, w.outsystems);
  await assert.rejects(S.undo_last_move(w.repo, ADMIN),
    refused('UndoImpossible', /^Can't undo \(moved 'Outsystems' into 'DSCI'\): 'Outsystems' no longer exists\. It was removed from the history\.$/));
  assert.equal(w.repo.model.moves.length, 0);

  await S.move_scope(w.repo, ADMIN, w.apps, w.dsci);
  await S.move_scope(w.repo, NOBODY, w.apps, w.formacao); // by someone not recorded
  const before = w.parents();
  await assert.rejects(S.undo_last_move(w.repo, ADMIN), refused('UndoImpossible', /has been moved elsewhere since/));
  assert.deepEqual(w.parents(), before);

  const x = (await S.create_scope(w.repo, ADMIN, { name: 'X', parent: w.infra })).id;
  await S.move_scope(w.repo, ADMIN, x, w.dsci);
  await S.delete_scope(w.repo, ADMIN, w.infra); // empty now
  await assert.rejects(S.undo_last_move(w.repo, ADMIN), refused('UndoImpossible', /the place 'X' came from no longer exists/));
});

test('undo: an impossible one does not block the one before; a group is not half restored; a name taken refuses but keeps it', async () => {
  const w = await tree();
  await S.move_scope(w.repo, ADMIN, w.formacao, w.dsci);
  await S.move_scope(w.repo, ADMIN, w.outsystems, w.dsci);
  await S.delete_scope(w.repo, ADMIN, w.outsystems);
  await assert.rejects(S.undo_last_move(w.repo, ADMIN), refused('UndoImpossible'));
  await S.undo_last_move(w.repo, ADMIN);
  assert.equal(w.parent(w.formacao), w.dga);

  const v = await tree();
  await S.move_scopes(v.repo, ADMIN, [v.apps, v.formacao], v.dsci);
  await S.delete_scope(v.repo, ADMIN, v.formacao);
  await assert.rejects(S.undo_last_move(v.repo, ADMIN), refused('UndoImpossible'));
  assert.equal(v.parent(v.apps), v.dsci);

  const u = await tree();
  await S.move_scope(u.repo, ADMIN, u.apps, u.dsci);
  const clash = (await S.create_scope(u.repo, ADMIN, { name: 'Apps', parent: u.dga })).id;
  await assert.rejects(S.undo_last_move(u.repo, ADMIN), (e) => e.name === 'ScopeError' && /already a scope called 'Apps'/.test(e.message));
  assert.equal(u.parent(u.apps), u.dsci);
  assert.ok(S.next_undo(u.repo.model, 'p1')); // still there to retry
  await S.rename_scope(u.repo, ADMIN, clash, 'Apps (new)');
  await S.undo_last_move(u.repo, ADMIN);
  assert.equal(u.parent(u.apps), u.dga);
});

// ---- delete (test_services)

// @relation(CTR-0007, scope=function)
test('delete: a leaf goes; sub-scopes or records using it refuse; a deleted name can be used again', async () => {
  const w = await tree();
  await S.delete_scope(w.repo, ADMIN, w.outsystems);
  assert.equal(w.repo.model.scope.has(w.outsystems), false);
  await assert.rejects(S.delete_scope(w.repo, ADMIN, w.dga), refused('ScopeNotEmpty', /^'DGA' still has 2 sub-scopes\.$/));
  await assert.rejects(S.delete_scope(w.repo, ADMIN, w.apps).then(() => S.delete_scope(w.repo, ADMIN, w.dga)), refused('ScopeNotEmpty', /^'DGA' still has 1 sub-scope\.$/));
  await w.repo.storage.write('contracts/c1.toml', `schema = 1\nscope = "${w.infra}"\n`);
  await w.repo.storage.write('contracts/c2.toml', `schema = 1\nscope = "${w.infra}"\n`);
  await w.repo.storage.write('tenders/t1.toml', `schema = 1\nstate = "lead"\nscope = "${w.infra}"\n`);
  await w.repo.refresh();
  assert.deepEqual(S.blocking_references(w.repo.model, w.infra), [['contracts', 2], ['tenders', 1]]);
  await assert.rejects(S.delete_scope(w.repo, ADMIN, w.infra), refused('ScopeNotEmpty', /^'Infra' is still used by 2 contracts, 1 tenders\.$/));
  assert.ok(w.repo.model.scope.has(w.infra));
  await S.delete_scope(w.repo, ADMIN, w.formacao);
  await S.create_scope(w.repo, ADMIN, { name: 'Formação', parent: w.dga });
  await assert.rejects(S.delete_scope(w.repo, ADMIN, w.formacao), refused('ScopeError', /no longer exists/));
});

// ---- the tree in order (test_services TreeRows, test_ordering, test_name_path, LeafChoices)

test('tree rows: depth first, siblings by name ignoring case and accents, the subtree of a scope left out', async () => {
  const w = await tree();
  assert.deepEqual(S.tree_rows(w.repo.model).map((r) => [r.depth, r.scope.name, r.child_count]),
    [[0, 'DGA', 2], [1, 'Apps', 1], [2, 'Outsystems', 0], [1, 'Formação', 0], [0, 'DSCI', 1], [1, 'Infra', 0]]);
  await S.create_scope(w.repo, ADMIN, { name: 'Ética', parent: w.dga });
  await S.create_scope(w.repo, ADMIN, { name: 'Zebra', parent: w.dga });
  assert.deepEqual(S.tree_rows(w.repo.model).filter((r) => r.depth === 1 && r.scope.parent === w.dga).map((r) => r.scope.name), ['Apps', 'Ética', 'Formação', 'Zebra']);
  assert.deepEqual(S.tree_rows(w.repo.model, { skip_subtree_of: w.apps }).map((r) => r.scope.name), ['DGA', 'Ética', 'Formação', 'Zebra', 'DSCI', 'Infra']);
  assert.deepEqual(S.tree_rows({ scopes: [], tree: new Map() }), []);
});

test('tree rows: accents in the middle, decomposed names, ties kept stable, and the same order as the lists (ICU)', async () => {
  const w = await tree();
  for (const name of ['Eva', 'Ética', 'Etica 2', 'Évora', 'Ega']) await S.create_scope(w.repo, ADMIN, { name, parent: w.infra });
  const under = (id) => S.tree_rows(w.repo.model).filter((r) => r.scope.parent === id).map((r) => r.scope.name);
  assert.deepEqual(under(w.infra), ['Ega', 'Ética', 'Etica 2', 'Eva', 'Évora']);
  const leaf = (await S.create_scope(w.repo, ADMIN, { name: 'leaf', parent: w.outsystems })).id;
  for (const name of ['resume', 'Résumé']) await S.create_scope(w.repo, ADMIN, { name, parent: leaf });
  assert.deepEqual(under(leaf), under(leaf));
  assert.deepEqual(under(leaf), ['resume', 'Résumé']);
  await S.create_scope(w.repo, ADMIN, { name: 'beta', parent: w.formacao });
  await S.create_scope(w.repo, ADMIN, { name: 'Alpha', parent: w.formacao });
  await S.create_scope(w.repo, ADMIN, { name: 'GAMMA', parent: w.formacao });
  assert.deepEqual(under(w.formacao), ['Alpha', 'beta', 'GAMMA']);
  await S.create_scope(w.repo, ADMIN, { name: 'DGA 2' });
  await S.create_scope(w.repo, ADMIN, { name: 'apps', parent: w.dsci });
  // the lists order scopes by the names of their path in ICU (scopes/models.py): the same order here
  const m = w.repo.model;
  const byPath = m.scopes.slice().sort((a, b) => N.compare_name_paths(m.tree.get(a.id).namePath.slice(1).split('/'), m.tree.get(b.id).namePath.slice(1).split('/')))
    .map((s) => s.id);
  assert.deepEqual(S.tree_rows(m).map((r) => r.scope.id), byPath);
  const paths = S.tree_rows(m).map((r) => S.name_path(m, r.scope.id));
  assert.ok(paths.indexOf('/DGA/Formação/GAMMA') < paths.indexOf('/DGA 2')); // a subtree is not split by "DGA 2"
});

test('name path and leaf choices: names only, every ancestor, after a rename or a move; leaves in tree order', async () => {
  const w = await tree();
  assert.equal(S.name_path(w.repo.model, 'missing'), '/');
  for (const s of w.repo.model.scopes) assert.doesNotMatch(S.name_path(w.repo.model, s.id), /n[0-9a-z]{14}/);
  assert.deepEqual(S.leaf_choices(w.repo.model), [[w.outsystems, '/DGA/Apps/Outsystems'], [w.formacao, '/DGA/Formação'], [w.infra, '/DSCI/Infra']]);
  const deep = (await S.create_scope(w.repo, ADMIN, { name: 'Deep', parent: w.infra })).id;
  assert.equal(S.leaf_choices(w.repo.model).pop()[1], '/DSCI/Infra/Deep');
  assert.ok(!S.leaf_choices(w.repo.model).some((c) => c[1] === '/DSCI/Infra'));
  await S.create_scope(w.repo, ADMIN, { name: 'árvore' });
  await S.create_scope(w.repo, ADMIN, { name: 'Zeta' });
  assert.deepEqual(S.leaf_choices(w.repo.model).map((c) => c[1]), ['/árvore', '/DGA/Apps/Outsystems', '/DGA/Formação', '/DSCI/Infra/Deep', '/Zeta']);
  assert.ok(deep);
});

// ---- what a folder adds: roles, conflicts, failed writes, hand-written files

test('roles: only an administrator manages scopes; reading needs no role', async () => {
  const w = await tree();
  const before = w.snapshot();
  for (const actor of [{ person: 'p3', role: 'editor' }, { person: 'p3', role: 'viewer' }, { person: null, role: null }, null, undefined, { role: 'constructor' }, { role: 'Admin' }]) {
    const calls = [
      S.create_scope(w.repo, actor, { name: 'X' }), S.rename_scope(w.repo, actor, w.apps, 'X'), S.set_scope_dates(w.repo, actor, w.apps, null, null),
      S.move_scopes(w.repo, actor, [w.apps], null), S.move_scope(w.repo, actor, w.apps, null), S.undo_last_move(w.repo, actor), S.delete_scope(w.repo, actor, w.outsystems),
    ];
    for (const call of calls) await assert.rejects(call, refused('Forbidden', /^Only an administrator can do this\.$/), JSON.stringify(actor));
  }
  assert.equal(w.snapshot(), before);
  assert.equal(S.tree_rows(w.repo.model).length, 6);
});

test('a file changed outside: the change is refused, nothing written; after a reload it goes', async () => {
  const w = await tree();
  const text = w.repo.storage.files['scopes.toml'].text;
  await w.repo.storage.write('scopes.toml', text.replace('name = "DSCI"', 'name = "DSCI (theirs)"'));
  await assert.rejects(S.rename_scope(w.repo, ADMIN, w.apps, 'Mine'), (e) => e.code === 'conflict');
  assert.match(w.repo.storage.files['scopes.toml'].text, /DSCI \(theirs\)/);
  assert.doesNotMatch(w.repo.storage.files['scopes.toml'].text, /Mine/);
  await w.repo.refresh();
  await S.rename_scope(w.repo, ADMIN, w.apps, 'Mine');
  assert.match(w.repo.storage.files['scopes.toml'].text, /DSCI \(theirs\)/);
  assert.match(w.repo.storage.files['scopes.toml'].text, /Mine/);
  // a move checks both files before writing either
  await w.repo.storage.write('scopes-history.toml', 'schema = 1\n');
  const scopes = w.repo.storage.files['scopes.toml'].text;
  await assert.rejects(S.move_scope(w.repo, ADMIN, w.apps, w.dsci), (e) => e.code === 'conflict' && e.paths.join() === 'scopes-history.toml');
  assert.equal(w.repo.storage.files['scopes.toml'].text, scopes);
});

test('a move whose history fails to save is made but can\'t be undone; the error says so', async () => {
  const w = await tree();
  const write = w.repo.storage.write.bind(w.repo.storage);
  w.repo.storage.write = async (p, t) => { if (p === 'scopes-history.toml') throw new Error('disk full'); return write(p, t); };
  await assert.rejects(S.move_scope(w.repo, ADMIN, w.apps, w.dsci), (e) => e.code === 'partial' && e.failed === 'scopes-history.toml');
  assert.equal(w.parent(w.apps), w.dsci);
  assert.equal(S.next_undo(w.repo.model, 'p1'), null);
  // and an undo whose history fails: the scopes are back, the move still looks undoable, and undoing it again finds it stale
  w.repo.storage.write = write;
  await S.move_scope(w.repo, ADMIN, w.apps, w.dga);
  w.repo.storage.write = async (p, t) => { if (p === 'scopes-history.toml') throw new Error('disk full'); return write(p, t); };
  await assert.rejects(S.undo_last_move(w.repo, ADMIN), (e) => e.code === 'partial');
  assert.equal(w.parent(w.apps), w.dsci);
  w.repo.storage.write = write;
  await assert.rejects(S.undo_last_move(w.repo, ADMIN), refused('UndoImpossible', /moved elsewhere/));
});

test('hand-written files: a cycle of parents and a missing parent do not hang; a broken history blocks moves, not renames', async () => {
  const repo = repoOf({
    'scopes.toml': 'schema = 1\n[[scopes]]\nid = "1"\nname = "A"\nparent = "2"\n[[scopes]]\nid = "2"\nname = "B"\nparent = "1"\n' +
      '[[scopes]]\nid = "3"\nname = "C"\nparent = "9"\n[[scopes]]\nid = "4"\nname = "a"\n',
    'scopes-history.toml': 'schema = 1\n[[moves]]\nid = "1"\nwhat = 1\n',
  });
  await repo.load();
  // "A" and "a" tie on the key: the database's collation decides, lower case first
  assert.deepEqual(S.tree_rows(repo.model).map((r) => [r.depth, r.scope.name]), [[0, 'a'], [0, 'A'], [0, 'B'], [0, 'C']]);
  await assert.rejects(S.move_scope(repo, ADMIN, '4', '3'), (e) => e.code === 'blocked' && /scopes-history\.toml/.test(e.message));
  assert.equal(repo.model.scope.get('4').parent, null);
  await assert.rejects(S.move_scope(repo, ADMIN, '2', '1'), refused('ScopeError', /into itself/)); // the stored parents make a cycle
  await assert.rejects(S.move_scope(repo, NOBODY, '1', null), refused('ScopeError', /already a scope called 'A'/)); // "a" is there
  await S.move_scope(repo, NOBODY, '2', null); // breaks the cycle
  assert.equal(repo.model.scope.get('2').parent, null);
  assert.deepEqual(S.tree_rows(repo.model).map((r) => [r.depth, r.scope.name]), [[0, 'a'], [0, 'B'], [1, 'A'], [0, 'C']]);
  await S.rename_scope(repo, ADMIN, '3', 'C2');
  // names are unique among the scopes of the same stored parent, as the model checks them: C's parent is missing
  await S.rename_scope(repo, ADMIN, '3', 'a');
  await assert.rejects(S.rename_scope(repo, ADMIN, '4', 'b'), refused('ScopeError', /already a scope called 'b'/));
  // a long chain is walked once
  const chain = ['schema = 1'].concat(Array.from({ length: 3000 }, (_, i) => `[[scopes]]\nid = "${i + 1}"\nname = "s${i + 1}"${i ? `\nparent = "${i}"` : ''}`)).join('\n') + '\n';
  const long = repoOf({ 'scopes.toml': chain });
  await long.load();
  const t = Date.now();
  await assert.rejects(S.move_scope(long, NOBODY, '1', '3000'), refused('ScopeError', /into itself/));
  assert.equal(S.tree_rows(long.model).length, 3000);
  assert.ok(Date.now() - t < 2000);
});

// ---- security review of M4a

test('two actions at once: one is saved, the other refused, nothing lost silently', async () => {
  const w = await tree();
  const r = await Promise.allSettled([S.create_scope(w.repo, ADMIN, { name: 'One' }), S.create_scope(w.repo, ADMIN, { name: 'Two' })]);
  assert.equal(r[0].status, 'fulfilled');
  assert.equal(r[1].status, 'rejected');
  assert.equal(r[1].reason.code, 'stale');
  assert.ok(w.repo.model.scopes.some((s) => s.name === 'One'));
  assert.ok(!w.repo.model.scopes.some((s) => s.name === 'Two'));
  assert.doesNotMatch(w.repo.storage.files['scopes.toml'].text, /Two/);
});

test('undo: refused, and dropped, when the old parent is now inside the scope (no cycle is written)', async () => {
  const w = await tree();
  await S.move_scope(w.repo, ADMIN, w.apps, w.dsci); // p1: Apps from DGA into DSCI
  await S.move_scope(w.repo, OTHER, w.dga, w.apps); // p2: DGA into Apps, allowed
  const before = w.repo.storage.files['scopes.toml'].text;
  await assert.rejects(S.undo_last_move(w.repo, ADMIN), refused('UndoImpossible', /'DGA' is now inside 'Apps'/));
  assert.equal(w.repo.storage.files['scopes.toml'].text, before);
  assert.equal(S.next_undo(w.repo.model, 'p1'), null);
  assert.ok(!w.repo.model.problems.some((p) => /parent/.test(p.message)));
  // a history written by hand whose old parent is the scope itself
  await w.repo.save([{ kind: 'history', data: { moves: [{ id: 'h1', by: 'p1', summary: 'x', created_at: '2026-01-01T00:00:00Z', undone_at: null,
    entries: [{ scope: w.infra, name: 'Infra', from: w.infra, to: w.dsci }] }] } }]);
  await assert.rejects(S.undo_last_move(w.repo, ADMIN), refused('UndoImpossible', /'Infra' would be inside itself/));
  assert.equal(w.parent(w.infra), w.dsci);
});

test('move many: two names that differ only in how accents are written are the same name', async () => {
  const w = await tree();
  const cafe = (await S.create_scope(w.repo, ADMIN, { name: 'Café', parent: w.dga })).id;
  const other = (await S.create_scope(w.repo, ADMIN, { name: 'Other', parent: w.dsci })).id;
  // written by hand, decomposed
  await w.repo.save([{ kind: 'scopes', data: { scopes: w.repo.model.scopes.map((s) => (s.id === other ? Object.assign({}, s, { name: 'Cafe\u0301' }) : s)) } }]);
  const before = w.snapshot();
  await assert.rejects(S.move_scopes(w.repo, ADMIN, [cafe, other], w.formacao), refused('ScopeError', /would have the same name/));
  assert.equal(w.snapshot(), before);
});

test('history: a summary of long names is cut to the 300 characters of the file', async () => {
  const w = await tree();
  const a = (await S.create_scope(w.repo, ADMIN, { name: 'a'.repeat(200) })).id;
  const b = (await S.create_scope(w.repo, ADMIN, { name: '\u{1F600}'.repeat(200) })).id;
  await S.move_scope(w.repo, ADMIN, a, b);
  const summary = S.next_undo(w.repo.model, 'p1').summary;
  assert.equal(Array.from(summary).length, 300);
  assert.ok(summary.endsWith('…'));
  assert.ok(summary.startsWith("moved 'aaa"));
  assert.ok(!w.repo.model.problems.some((p) => /summary/.test(p.where + p.message)));
});

test('delete: refused while a contract or tender file can\'t be read, since it may use the scope', async () => {
  const w = await tree();
  await w.repo.storage.write('tenders/t1.toml', 'not toml =');
  await w.repo.refresh();
  const before = w.snapshot();
  await assert.rejects(S.delete_scope(w.repo, ADMIN, w.infra), refused('Unreadable', /tenders\/t1\.toml/));
  assert.equal(w.snapshot(), before);
});

// ---- Gate B: no scope deeper than the reader accepts (model.MAX_DEPTH levels)
// @relation(SCP-0016, scope=file)

// A chain of `n` scopes from the top, L0 > L1 > ... ; their ids in order.
async function chain(repo, n, parent = null) {
  const ids = [];
  for (let i = 0; i < n; i++) ids.push(parent = (await S.create_scope(repo, ADMIN, { name: 'L' + i, parent })).id);
  return ids;
}
const DEEP = /^A scope can't be more than 32 levels deep: /;

test('depth: a scope is created at the deepest level the tree holds, not one deeper', async () => {
  const repo = repoOf();
  await repo.load();
  const ids = await chain(repo, 32); // depths 0 to 31
  assert.equal(repo.model.tree.get(ids[31]).depth, 31);
  assert.deepEqual(repo.model.problems, []);
  const before = repo.storage.files['scopes.toml'].text;
  await assert.rejects(S.create_scope(repo, ADMIN, { name: 'L32', parent: ids[31] }), refused('ScopeError', /^A scope can't be more than 32 levels deep: 'L31' is at the deepest level\.$/));
  assert.equal(repo.storage.files['scopes.toml'].text, before);
  await S.create_scope(repo, ADMIN, { name: 'Side', parent: ids[30] }); // one level up is fine
  assert.deepEqual(repo.model.problems, []);
});

test('depth: a move is refused when the deepest scope it carries would pass the deepest level; the border works', async () => {
  const repo = repoOf();
  await repo.load();
  const ids = await chain(repo, 31); // depths 0 to 30
  const x = (await S.create_scope(repo, ADMIN, { name: 'X' })).id;
  const y = (await S.create_scope(repo, ADMIN, { name: 'Y', parent: x })).id;
  const before = repo.storage.files['scopes.toml'].text;
  // under L30 (depth 30): X at 31, Y at 32
  await assert.rejects(S.move_scopes(repo, ADMIN, [x], ids[30]), refused('ScopeError', /^A scope can't be more than 32 levels deep: 'Y' would be below the deepest level\.$/));
  // several at once: all or none
  const z = (await S.create_scope(repo, ADMIN, { name: 'Z' })).id;
  const before2 = repo.storage.files['scopes.toml'].text;
  await assert.rejects(S.move_scopes(repo, ADMIN, [z, x], ids[30]), refused('ScopeError', DEEP));
  assert.equal(repo.storage.files['scopes.toml'].text, before2);
  assert.notEqual(before, before2);
  // under L29 (depth 29): Y at 31, the deepest level
  await S.move_scopes(repo, ADMIN, [x], ids[29]);
  assert.equal(repo.model.tree.get(y).depth, 31);
  assert.deepEqual(repo.model.problems, []);
  // a scope of the chain moved one level down: what it carries goes one level down too, Y below the deepest
  const w = (await S.create_scope(repo, ADMIN, { name: 'W', parent: z })).id;
  await assert.rejects(S.move_scopes(repo, ADMIN, [ids[1]], w), refused('ScopeError', /'Y' would be below the deepest level\.$/));
  await S.move_scopes(repo, ADMIN, [ids[1]], z); // the same depth: fine
});

test('depth: undoing a move that would put scopes below the deepest level is refused and kept for later', async () => {
  const repo = repoOf();
  await repo.load();
  const ids = await chain(repo, 30); // depths 0 to 29
  const x = (await S.create_scope(repo, ADMIN, { name: 'X', parent: ids[29] })).id; // 30
  await S.create_scope(repo, ADMIN, { name: 'Y', parent: x }); // 31
  await S.move_scope(repo, ADMIN, x, null); // X to the top (p1's move)
  const top = (await S.create_scope(repo, ADMIN, { name: 'Top' })).id;
  await S.move_scope(repo, OTHER, ids[0], top); // the chain one level down: L29 at 30
  const before = repo.storage.files['scopes.toml'].text + repo.storage.files['scopes-history.toml'].text;
  await assert.rejects(S.undo_last_move(repo, ADMIN), refused('ScopeError', /^Can't undo \(moved 'X' to the top level\): A scope can't be more than 32 levels deep: 'Y' would be below the deepest level\.$/));
  assert.equal(repo.storage.files['scopes.toml'].text + repo.storage.files['scopes-history.toml'].text, before);
  assert.ok(S.next_undo(repo.model, 'p1'));
  // once the chain is back up, the undo works
  await S.undo_last_move(repo, OTHER);
  assert.equal(await S.undo_last_move(repo, ADMIN), "moved 'X' to the top level");
  assert.deepEqual(repo.model.problems, []);
});

test('depth: a tree written by hand with scopes too deep does not stop other changes', async () => {
  let text = 'schema = 1\n';
  for (let i = 0; i < 34; i++) text += `[[scopes]]\nid = "s${i}"\nname = "S${i}"\n` + (i ? `parent = "s${i - 1}"\n` : '');
  const repo = repoOf({ 'scopes.toml': text });
  await repo.load();
  assert.ok(repo.model.problems.some((p) => /levels deep/.test(p.message)));
  await S.create_scope(repo, ADMIN, { name: 'Elsewhere' });
  await S.rename_scope(repo, ADMIN, 's3', 'Renamed');
  // the scope the reader put at the top (s32) holds a child at its depth there
  assert.equal(repo.model.tree.get('s33').depth, 1);
  await S.create_scope(repo, ADMIN, { name: 'Under', parent: 's33' });
});
