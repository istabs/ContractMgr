// The lists and the alert defaults of the folder (services/lists.js).
// @relation(LST-0003, scope=file)
// @relation(ALR-0006, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../../app/js/services/lists.js');
const B = require('../../app/js/domain/tasks/board.js');
const { ADMIN, EDITOR, NOW, LISTS, world, refused, code, form, forbidden } = require('./services.js');

const FILE = 'tasks/tasks.toml';
const order = (w) => [...w.repo.model.lists].sort(B.compare).map((l) => l.name).join(' ');

// @relation(STO-0007, scope=function)
test('who may: an editor manages lists; only an administrator deletes one or changes the defaults', async () => {
  const w = await world();
  await forbidden(w, [(x) => L.save_list(w.repo, x, null, { name: 'x' }), (x) => L.move_list(w.repo, x, '1', null), (x) => L.delete_list(w.repo, x, '1'), (x) => L.save_defaults(w.repo, x, {})]);
  await forbidden(w, [(x) => L.delete_list(w.repo, x, '1'), (x) => L.save_defaults(w.repo, x, {})], [EDITOR]);
  await L.save_list(w.repo, EDITOR, null, { name: 'x' });
  await L.delete_list(w.repo, ADMIN, '1');
});

test('a new list goes last, in a folder with none too; the hour the folder does not give is not written', async () => {
  const w = await world({ [FILE]: null });
  const l = await L.save_list(w.repo, EDITOR, null, { name: '  Two   words ' });
  assert.deepEqual([l.name, l.colour, l.archived, l.created_at, l.position], ['Two words', 'grey', false, NOW, 0]);
  await L.save_list(w.repo, EDITOR, null, { name: 'B', colour: 'red', archived: 'on' });
  assert.equal(order(w), 'Two words B');
  assert.doesNotMatch(w.storage.files[FILE].text, /remind/);
  assert.deepEqual(w.writes, [FILE, FILE]);
});

test('a name: blank, too long or of another list is refused; its own, and one already repeated by hand, are not', async () => {
  const w = await world();
  const no = (id, fields, errors) => assert.rejects(L.save_list(w.repo, EDITOR, id, fields), form(errors), JSON.stringify(fields));
  await no(null, {}, { name: /required/ });
  await no('1', { name: ' ' }, { name: /required/ });
  await no(null, { name: 'x'.repeat(101) }, { name: /At most 100/ });
  await no(null, { name: ' wORK ' }, { name: /already a list called 'wORK'/ });
  await no('2', { name: 'work', colour: 'pinkish' }, { name: /already/, colour: /Choose/ });
  assert.equal((await L.save_list(w.repo, EDITOR, '1', { name: 'WORK' })).name, 'WORK');
  assert.equal((await L.save_list(w.repo, EDITOR, null, { name: 'x'.repeat(100) })).name.length, 100);
  const twice = await world({ [FILE]: LISTS.replace('Home', 'work') });
  assert.equal((await L.save_list(twice.repo, EDITOR, '2', { name: 'work', colour: 'blue' })).colour, 'blue');
  await assert.rejects(L.save_list(w.repo, EDITOR, '9', { name: 'x' }), refused('NotFound', /That list no longer exists/));
});

test('fields not given stay', async () => {
  const w = await world();
  const l = await L.save_list(w.repo, EDITOR, '1', { archived: true });
  assert.deepEqual([l.name, l.archived, l.position], ['Work', true, 1024]);
  assert.equal((await L.save_list(w.repo, EDITOR, '1', { archived: false })).archived, false);
});

test('order: before another, last, and before one that is gone', async () => {
  const w = await world();
  await L.save_list(w.repo, EDITOR, null, { name: 'C' });
  const id = w.repo.model.lists.find((l) => l.name === 'C').id;
  await L.move_list(w.repo, EDITOR, id, '1');
  assert.equal(order(w), 'C Work Home');
  await L.move_list(w.repo, EDITOR, id, '2');
  assert.equal(order(w), 'Work C Home');
  await L.move_list(w.repo, EDITOR, '1', null);
  assert.equal(order(w), 'C Home Work');
  await L.move_list(w.repo, EDITOR, id, 'gone');
  assert.equal(order(w), 'Home Work C');
  await L.move_list(w.repo, EDITOR, id, id);
  for (const bad of ['9', null]) await assert.rejects(L.move_list(w.repo, EDITOR, bad, null), refused('NotFound'));
});

// @relation(STO-0022, scope=function)
// @relation(STO-0030, scope=function)
test('delete: not with a task in it, done or archived too, nor one that arrived meanwhile, nor while a task is not understood', async () => {
  const w = await world({}, { a: 'list = "1"\nstatus = "done"\narchived = true\n' });
  await assert.rejects(L.delete_list(w.repo, ADMIN, '1'), (e) => refused('InUse', /'Work' has 1 task, so it can't be deleted/)(e) && e.blockers[0].id === 'a');
  await w.outside('tasks/items/b.toml', 'schema = 1\ntitle = "B"\nlist = "2"\n');
  await assert.rejects(L.delete_list(w.repo, ADMIN, '2'), refused('InUse'));
  await w.outside('tasks/items/b.toml', 'schema = 1\ntitle = "B"\nlist = 2\n');
  await assert.rejects(L.delete_list(w.repo, ADMIN, '2'), (e) => refused('Unreadable', /'Home' can't be deleted while tasks\/items\/b\.toml is only partly understood: it may use it/)(e) && e.paths[0] === 'tasks/items/b.toml');
  await w.outside('tasks/items/b.toml', 'schema = 1\ntitle = "B"\n');
  await L.delete_list(w.repo, ADMIN, '2');
  assert.equal(w.repo.model.list.has('2'), false);
  for (const bad of ['2', null, undefined]) await assert.rejects(L.delete_list(w.repo, ADMIN, bad), refused('NotFound'));
});

test('the defaults: given, emptied, refused; the lists stay', async () => {
  const w = await world();
  assert.deepEqual(await L.save_defaults(w.repo, ADMIN, { remind_at: '08:30', remind_before: '15' }), { remind_at: '08:30', remind_before: 15 });
  assert.deepEqual(await L.save_defaults(w.repo, ADMIN, { remind_before: 0 }), { remind_at: '08:30', remind_before: 0 });
  assert.deepEqual(await L.save_defaults(w.repo, ADMIN, { remind_at: '', remind_before: '' }), { remind_at: '09:00', remind_before: null });
  assert.equal(w.storage.files[FILE].text, LISTS);
  for (const [fields, errors] of [[{ remind_at: '9' }, { remind_at: /HH:MM/ }], [{ remind_before: -1 }, { remind_before: /0 to 525600/ }], [{ remind_before: 525601 }, { remind_before: /0 to/ }], [{ remind_before: 'x' }, { remind_before: /whole/ }]]) {
    await assert.rejects(L.save_defaults(w.repo, ADMIN, fields), form(errors));
  }
  assert.equal((await L.save_defaults(w.repo, ADMIN, { remind_before: 525600 })).remind_before, 525600);
});

test('a change made elsewhere, a broken file and a failed write', async () => {
  const w = await world();
  await w.outside(FILE, LISTS + '# by hand\n');
  await assert.rejects(L.save_list(w.repo, EDITOR, '1', { name: 'x' }), code('conflict'));
  await w.outside(FILE, LISTS + 'bogus = 1\n');
  await w.repo.refresh();
  await assert.rejects(L.save_list(w.repo, EDITOR, '1', { name: 'x' }), code('blocked'));
  const f = await world();
  f.storage.fail = () => true;
  await assert.rejects(L.save_list(f.repo, EDITOR, '1', { name: 'x' }), code('write'));
  assert.equal(f.repo.model.list.get('1').name, 'Work');
});

// @relation(STO-0049, scope=function)
// @relation(STO-0050, scope=function)
test('a list in a file that is not understood is not said to be gone; a form is compared with what it was drawn from', async () => {
  const w = await world();
  const seen = w.repo.seen('lists');
  await w.outside(FILE, 'not TOML');
  await w.repo.refresh();
  for (const f of [() => L.save_list(w.repo, EDITOR, '1', { name: 'x' }), () => L.move_list(w.repo, EDITOR, '1', null), () => L.delete_list(w.repo, ADMIN, '1')]) {
    await assert.rejects(f(), (e) => refused('Unreadable', /^That list can't be changed while tasks\/tasks\.toml is not understood: what it holds is not known\. Fix or remove that file first\.$/)(e) && e.paths.join() === FILE);
  }
  await assert.rejects(L.save_list(w.repo, EDITOR, 'nope!', { name: 'x' }), refused('NotFound'));
  // read again by another action since the form was drawn
  await w.outside(FILE, LISTS.replace('Home', 'Renamed elsewhere'));
  await w.repo.refresh();
  await assert.rejects(L.save_list(w.repo, EDITOR, '1', { name: 'x' }, seen), (e) => code('conflict')(e) && e.overwrite === true);
  await assert.rejects(L.save_defaults(w.repo, ADMIN, { remind_before: 5 }, seen), code('conflict'));
  await L.save_list(w.repo, EDITOR, '1', { name: 'x', colour: undefined, archived: undefined }, w.repo.seen('lists'));
  assert.deepEqual(w.repo.model.lists.map((l) => l.name), ['x', 'Renamed elsewhere']);
  await L.save_defaults(w.repo, ADMIN, { remind_at: undefined, remind_before: 5 }, w.repo.seen('lists'));
  assert.equal(w.repo.model.defaults.remind_before, 5);
});
