// The repository and the tasks (T1): the folders tasks/ and tasks/items/, and what TABS's repository does that this one
// did not: nothing written where it would not be read again (STO-0048), a file no longer understood never written over
// (STO-0049), a form compared with what it was drawn from (STO-0050). The tests are TABS's (tests/repo.test.js); the
// last ones are of the folder that holds contracts and tasks, and of a repository of the tasks alone.
// @relation(STO-0014, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { Repo, RepoError } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');
const io = require('../app/js/toml-io.js');
const example = require('./example.js');

const LISTS = 'schema = 1\n\n[[lists]]\nid = "1"\nname = "Acme"\n';
const PEOPLE = 'schema = 1\n\n[[people]]\nid = "1"\nref = "CSA"\n';
const ONLY = ['settings', 'people', 'lists', 'task', 'journal'];

function folder(extra = {}) {
  return new MemoryStorage(Object.assign({ 'tasks/tasks.toml': LISTS, 'people.toml': PEOPLE }, extra));
}
const list = (repo, name) => ({ kind: 'lists', data: { lists: [{ id: '1', name }] } });

test('load: an empty folder, a folder where a file should be and the reverse, a file too large, names that are not ids', async () => {
  assert.deepEqual((await new Repo(new MemoryStorage()).load()).problems, []);
  const m = await new Repo(folder({
    'tasks/items/sub/1.toml': 'schema = 1\n', 'tasks/old/1.toml': 'schema = 1\n', 'tasks/items/.hidden': 'x', 'tasks/.git/x': 'x',
    'tasks/items/12 (conflicted copy).toml': 'schema = 1\n', 'tasks/items/<id>.toml': 'schema = 1\ntitle = "x"\n',
    'tasks/items/1.toml': 'schema = 1\ntitle = "x"\n' + '# ' + 'x'.repeat(io.MAX_FILE) + '\n', 'settings.toml/x': 'y',
  })).load();
  const messages = m.problems.map((p) => p.file + ': ' + p.message);
  const has = (start) => assert.ok(messages.some((s) => s.startsWith(start)), start + '\n' + messages.join('\n'));
  has('tasks/items/sub: is a folder: the application reads no folder inside tasks/items/');
  has('tasks/old: is a folder: the application reads no folder inside tasks/');
  has('settings.toml: is a folder, not a file');
  has('tasks/items/12 (conflicted copy).toml: has a name that is not an id');
  has('tasks/items/<id>.toml: has a name that is not an id');
  has('tasks/items/1.toml: is larger than 5 MB');
  assert.equal(messages.length, 6);
  assert.equal(m.tasks.length, 0);
  assert.ok(m.blocked.has('tasks/items/1.toml'));
  // a file named as a folder of the application
  for (const name of ['tasks', 'tasks/items']) {
    const bad = await new Repo(new MemoryStorage({ [name]: 'x' })).load();
    assert.deepEqual(bad.problems.map((p) => p.level + ' ' + p.file), ['error ' + name]);
    assert.match(bad.problems[0].message, /^is a file, not a folder/);
  }
});

// Gate A: macOS and Windows open "Tasks" when asked for "tasks", so a save would go into a folder the reading never
// lists, and the tasks would seem to vanish.
// @relation(STO-0014, scope=function)
test('load: the folder of the tasks written with other capitals is reported, not passed over in silence', async () => {
  for (const [path, folder] of [['Tasks/items/1.toml', 'Tasks'], ['TASKS/tasks.toml', 'TASKS'], ['tasks/Items/1.toml', 'tasks/Items']]) {
    const m = await new Repo(new MemoryStorage({ [path]: 'schema = 1\ntitle = "x"\n' })).load();
    assert.deepEqual(m.problems.map((p) => [p.level, p.file]), [['error', folder]], path);
    assert.equal(m.problems[0].message, 'is the folder ' + folder.toLowerCase() + ' written with other capitals, so what it holds is not read: rename it to ' + folder.toLowerCase());
    assert.equal(m.tasks.length, 0);
  }
  // the folders of the contracts too
  for (const name of ['Contracts', 'TENDERS', 'Images']) {
    const m = await new Repo(new MemoryStorage({ [name + '/1.toml']: 'schema = 1\n' })).load();
    assert.deepEqual(m.problems.map((p) => [p.level, p.file]), [['error', name]]);
  }
  // other folders at the top are not the application's, whatever their name
  assert.deepEqual((await new Repo(new MemoryStorage({ 'Tasks2/items/1.toml': 'x', 'task/items/1.toml': 'x', 'Contract/1.toml': 'x' })).load()).problems, []);
});

// STO-0014 (Gate A): read leniently, "Ação" saved in Latin-1 would become "A��o" and be written back so
// @relation(STO-0014, scope=function)
test('a file that is not UTF-8 is reported, left out and not written; saved again as UTF-8 it is read', async () => {
  const storage = folder(), latin1 = (t) => Uint8Array.from([...t].map((c) => c.charCodeAt(0)));
  const text = 'schema = 1\ntitle = "A\u00e7\u00e3o"\n', path = 'tasks/items/1.toml';
  await storage.write(path, latin1(text));
  const repo = new Repo(storage), m = await repo.load();
  assert.equal(m.tasks.length, 0);
  assert.deepEqual(m.problems.map((p) => [p.level, p.file]), [['error', path]]);
  assert.match(m.problems[0].message, /^is not UTF-8 text/);
  await assert.rejects(repo.save([{ kind: 'task', id: '1', data: { title: 'x' } }]), (e) => e.code === 'blocked' && /UTF-8/.test(e.message));
  assert.deepEqual((await repo.refresh()).changed, [], 'nothing changed: not a change at every refresh');
  await storage.write(path, text);
  assert.deepEqual((await repo.refresh()).changed, [path]);
  assert.equal(repo.model.task.get('1').title, 'A\u00e7\u00e3o');
  // it becomes Latin-1 behind an open form: a change made outside, not the same text
  await storage.write(path, latin1(text));
  await assert.rejects(repo.save([{ kind: 'task', id: '1', data: { title: 'x' } }]), (e) => e.code === 'blocked' && e.changed === true && /UTF-8/.test(e.message));
  assert.ok(storage.files[path].bytes, 'nothing was written');
});

// STO-0015 (Gate A): git on Windows can give every file CRLF line endings
// @relation(STO-0015, scope=function)
test('a file whose lines end as on Windows is read as the same record, and saving it does not count as a conflict', async () => {
  const path = 'tasks/items/1.toml', data = { title: 'x', notes: 'one\ntwo\n' };
  const storage = folder({ [path]: io.serialize('task', data).replace(/\n/g, '\r\n') });
  const repo = new Repo(storage), m = await repo.load();
  assert.deepEqual(m.problems, []);
  assert.equal(m.task.get('1').notes, 'one\ntwo\n');
  await repo.save([{ kind: 'task', id: '1', data: m.task.get('1') }]);
  assert.equal(storage.files[path].text, io.serialize('task', data));
});

// ---- Gate B: what "overwrite" may never write over

// A disk that takes "People.toml" and "people.toml" for one file (macOS, Windows): the storage finds a file by its
// name in any capitals, and lists it as it is written.
function ignoringCase(storage) {
  const real = (p) => Object.keys(storage.files).find((k) => k.toLowerCase() === p.toLowerCase()) || p;
  for (const k of ['read', 'write', 'remove']) { const f = storage[k].bind(storage); storage[k] = (p, x) => f(real(p), x); }
  return storage;
}

// @relation(STO-0049, scope=function)
test('save: a file changed outside into one that is not understood is not overwritten, asked or not; the folder is read again', async () => {
  const path = 'tasks/items/1.toml', task = 'schema = 1\ntitle = "One"\n', change = [{ kind: 'task', id: '1', data: { title: 'Mine' } }];
  const now = {
    'not UTF-8': Uint8Array.from([0x73, 0x63, 0x68, 0xe7]), 'too large': task + '#'.repeat(5 * 1024 * 1024), 'not TOML': 'title = = 1\n',
    'a newer version': 'schema = 2\ntitle = "One"\nstages = ["a"]\n', empty: '', 'partly understood': task + 'effort = 3\n'
  };
  for (const what of Object.keys(now)) for (const force of [false, true]) {
    const storage = folder({ [path]: task }), repo = new Repo(storage);
    await repo.load();
    await storage.write(path, now[what]);
    const before = JSON.stringify(storage.files[path]);
    await assert.rejects(repo.save(change, { force }), (e) => e instanceof RepoError && e.code === 'blocked' && e.changed === true && !e.busy && e.paths.join() === path &&
      /^tasks\/items\/1\.toml was changed outside the application and is no longer understood \(.+\), so nothing was saved/.test(e.message), what + ' ' + force);
    assert.equal(JSON.stringify(storage.files[path]), before, what);
    assert.ok(repo.model.blocked.has(path), what + ': the page shows the problem');
    await assert.rejects(repo.save(change, { force: true }), (e) => e.code === 'blocked', what + ': again');
    assert.equal(JSON.stringify(storage.files[path]), before, what);
  }
  // one of several: nothing is written; a file created outside, never read here, counts too
  const storage = folder({ [path]: task }), repo = new Repo(storage);
  await repo.load();
  await storage.write('settings.toml', 'schema = 2\n');
  await assert.rejects(repo.save(change.concat({ kind: 'settings', data: { organisation: 'x' } }), { force: true }), (e) => e.code === 'blocked' && e.paths.join() === 'settings.toml');
  assert.equal(storage.files[path].text, task);
  // what is understood is still overwritten when asked, and a remove follows the same rule
  const ok = folder({ [path]: task }), r = new Repo(ok);
  await r.load();
  await ok.write(path, task + 'priority = "low"\n');
  await r.save(change, { force: true });
  assert.match(ok.files[path].text, /Mine/);
  await ok.write(path, 'schema = 2\n');
  await assert.rejects(r.save([{ kind: 'task', id: '1', remove: true }], { force: true }), (e) => e.code === 'blocked' && e.changed === true);
  assert.ok(ok.files[path]);
});

// @relation(STO-0048, scope=function)
test('save: a file of the application written with other capitals is said so, and nothing is saved to its name, asked or not', async () => {
  const theirs = { 'People.toml': PEOPLE.replace('CSA', 'THEIRS'), 'SETTINGS.TOML': 'schema = 1\norganisation = "Theirs"\n', 'tasks/Tasks.toml': LISTS.replace('Acme', 'Theirs') };
  const mine = { 'People.toml': { kind: 'people', data: { titles: [], people: [{ id: '9', ref: 'MINE' }] } },
    'SETTINGS.TOML': { kind: 'settings', data: { organisation: 'Mine' } }, 'tasks/Tasks.toml': list(null, 'Mine') };
  for (const name of Object.keys(theirs)) for (const disk of ['ignores capitals', 'keeps capitals']) {
    const files = { 'tasks/items/1.toml': 'schema = 1\ntitle = "One"\n', [name]: theirs[name] };
    if (disk === 'keeps capitals') files[name.toLowerCase()] = theirs[name].replace(/T(HEIRS|heirs)/, 'Lower');
    const storage = disk === 'keeps capitals' ? new MemoryStorage(files) : ignoringCase(new MemoryStorage(files)), repo = new Repo(storage);
    const m = await repo.load(), before = JSON.stringify(storage.files);
    const said = m.problems.filter((p) => p.file === name);
    assert.deepEqual(said.map((p) => [p.level, p.message]), [['error', 'is ' + name.toLowerCase() + ' written with other capitals, so it is not read: rename it to ' + name.toLowerCase().split('/').pop()]], name);
    for (const force of [false, true]) {
      await assert.rejects(repo.save([mine[name]], { force }), (e) => e.code === 'blocked' && e.paths.join() === name &&
        e.message === name.toLowerCase() + " can't be saved: " + name + ' is the same file written with other capitals, and a disk that ignores capitals would write over it. Rename it first.', name + ' ' + disk + ' ' + force);
    }
    assert.equal(JSON.stringify(storage.files), before, name + ' ' + disk);
    await repo.save([{ kind: 'task', id: '1', data: { title: 'Another file is saved' } }]);
  }
});

// @relation(STO-0050, scope=function)
test('save({seen}): the text a form was drawn from; another text known now is a conflict that may be overwritten', async () => {
  const one = 'tasks/items/1.toml', storage = folder({ [one]: 'schema = 1\ntitle = "One"\n' }), repo = new Repo(storage);
  await repo.load();
  const seen = repo.seen('task', '1'), change = [{ kind: 'task', id: '1', data: { title: 'Mine' } }];
  assert.deepEqual([seen, repo.seen('task', '2'), repo.seen('settings'), repo.seen('lists')], [storage.files[one].text, null, null, LISTS]);
  await repo.save(change, { seen: { [one]: seen } });
  await assert.rejects(repo.save(change, { seen: { [one]: seen } }), (e) => e.code === 'conflict' && e.overwrite === true && e.paths.join() === one && /changed outside the application since it was read/.test(e.message));
  await repo.save([{ kind: 'task', id: '1', data: { title: 'Forced' } }], { seen: { [one]: seen }, force: true });
  assert.equal(repo.model.task.get('1').title, 'Forced');
  // a file that was not there when the form was drawn, and is known now; a path that is not written is not looked at
  await assert.rejects(repo.save([{ kind: 'settings', data: { organisation: 'x' } }], { seen: { 'settings.toml': 'schema = 1\n' } }), (e) => e.code === 'conflict');
  await repo.save([{ kind: 'settings', data: { organisation: 'x' } }], { seen: { 'settings.toml': null, [one]: 'other', constructor: 'x' } });
  // changed on the disk as well: the rules of the disk come first
  await storage.write('settings.toml', 'schema = 1\norganisation = "Theirs"\n');
  await assert.rejects(repo.save([{ kind: 'settings', data: { organisation: 'y' } }], { seen: { 'settings.toml': 'old' }, force: true }), (e) => e.code === 'conflict' && e.overwrite === false);
});

// @relation(STO-0048, scope=function)
test('save: a folder problem that appeared since the last reading stops a new file too', async () => {
  const storage = folder(), repo = new Repo(storage);
  await repo.load();
  storage.files['Tasks/Items/x.toml'] = { text: 'schema = 1\ntitle = "x"\n', lastModified: 1 };
  const before = Object.keys(storage.files).length;
  await assert.rejects(repo.save([{ kind: 'task', id: 'n1', data: { title: 'New' } }]), (e) => e.code === 'blocked' && e.paths.join() === 'Tasks' && /written with other capitals/.test(e.message));
  assert.equal(Object.keys(storage.files).length, before);
  assert.ok(repo.model.problems.some((p) => p.file === 'Tasks'), 'and the page shows it');
});

/* ---------- contracts and tasks in one folder, and the tasks alone ---------- */

// A storage that notes what is read, and refuses the reading of some paths
function watched(storage) {
  const read = storage.read.bind(storage);
  storage.reads = [];
  storage.read = (p, max) => { storage.reads.push(p); return read(p, max); };
  return storage;
}

// @relation(INT-0001, scope=function)
test('the example with its tasks loads without a problem; a folder without tasks/ is as it was', async () => {
  const m = await new Repo(new MemoryStorage(example.withTasks())).load();
  assert.deepEqual([m.problems, m.tasks.length, m.lists.length, m.contracts.length > 0], [[], 10, 4, true]);
  const plain = await new Repo(new MemoryStorage(example.texts())).load();
  assert.deepEqual([plain.problems, plain.tasks, plain.lists, plain.tags.size], [[], [], [], 0]);
  // what the tasks add to the model changes nothing of what the contracts have
  for (const k of ['contracts', 'tenders', 'scopes', 'people', 'suppliers', 'settings']) assert.deepEqual(plain[k], m[k], k);
});

// @relation(INT-0001, scope=function)
test('every record of the example saved again as read leaves the folder byte for byte', async () => {
  const storage = new MemoryStorage(example.withTasks()), repo = new Repo(storage), m = await repo.load();
  const changes = [...repo.files].filter(([, f]) => f.text !== null).map(([, f]) => ({ kind: f.parsed.kind, id: f.parsed.id, data: f.parsed.data }));
  assert.ok(changes.length > 20 && m.tasks.length);
  await repo.save(changes);
  const now = Object.fromEntries(Object.entries(storage.files).map(([p, f]) => [p, f.text]));
  assert.deepEqual(now, example.withTasks());
});

// @relation(INT-0002, scope=function)
test('a repository of the tasks alone neither reads, reports nor writes the files of the contracts', async () => {
  const others = { 'suppliers.toml': 'not TOML', 'suppliers (1).toml': 'x', 'Suppliers.toml': 'x', 'scopes.toml': 'schema = 9\n', 'contracts/1.toml': 'x', 'tenders/A 1.toml': 'x', 'images/1.png': 'x', 'random.toml': 'x', 'Contracts/2.toml': 'x', 'highlights.toml/x': 'y' };
  const storage = watched(folder(others)), repo = new Repo(storage, { only: ONLY }), m = await repo.load();
  assert.deepEqual(m.problems, []);
  assert.deepEqual([...repo.files.keys()].sort(), ['people.toml', 'tasks/tasks.toml']);
  await repo.save([{ kind: 'task', id: 'n1', data: { title: 'First' } }]);
  assert.deepEqual(await repo.refresh(), { changed: [], added: [], removed: [] });
  assert.deepEqual(storage.reads.filter((p) => p in others), []);
  for (const p of Object.keys(others)) assert.equal(storage.files[p].text, others[p]);
  await assert.rejects(repo.save([{ kind: 'contract', id: '1', data: {} }]), /Not a file of this folder: contract/);
  await assert.rejects(repo.save([{ kind: 'image', id: '1', ext: 'png', bytes: Uint8Array.from([1]) }]), /Not a file of this folder: image/);
  // its own problems are still said
  const bad = await new Repo(folder({ 'people (1).toml': 'x', 'Tasks/x': 'y', 'tasks/x.pdf': 'z' }), { only: ONLY }).load();
  assert.deepEqual(bad.problems.map((p) => p.file).sort(), ['Tasks', 'people (1).toml', 'tasks/x.pdf']);
  // a folder with nothing of the tasks in it is an empty one, not one that is gone
  const contracts = new Repo(new MemoryStorage({ 'contracts/1.toml': 'schema = 1\n' }), { only: ONLY });
  assert.deepEqual((await contracts.load()).problems, []);
  await contracts.save([list(contracts, 'New')]);
  assert.equal(contracts.model.lists.length, 1);
});

// The calendar the alerts will write (T6): never over what is not the application's, nor into a folder that is not as it should be.
// @relation(STO-0048, scope=function)
// @relation(STO-0027, scope=function)
test('saveCalendar: written, not written again when the same, refused over another file; each failure is said', async () => {
  const path = io.CALENDAR, text = 'BEGIN:VCALENDAR\r\nPRODID:-//TABS//EN\r\nEND:VCALENDAR\r\n', same = (a, b) => a === b;
  const refused = (repo, code, re) => assert.rejects(repo.saveCalendar(text, same), (e) => e instanceof RepoError && e.code === code && re.test(e.message));
  const storage = folder(), repo = new Repo(storage);
  await repo.load();
  assert.equal(await repo.saveCalendar(text, same), true);
  assert.equal(await repo.saveCalendar(text, same), false);
  assert.equal(await repo.saveCalendar(text + ' ', same), true);
  const model = repo.model;
  assert.deepEqual(await repo.refresh(), { changed: [], added: [], removed: [] });
  assert.equal(repo.model, model, 'the file is no part of the records');
  for (const other of ['BEGIN:VCALENDAR\nPRODID:-//Other//EN\n', 'x', Uint8Array.from([0xe7])]) {
    await storage.write(path, other);
    await refused(repo, 'blocked', /is not a calendar of the tasks that this application wrote/);
    assert.deepEqual(storage.files[path].bytes || storage.files[path].text, other);
  }
  await storage.write(path, ' \n'); // left empty by a synchronisation
  assert.equal(await repo.saveCalendar(text, same), true);
  const { read, write } = storage;
  storage.read = (p, max) => (p === path ? Promise.reject(new Error('busy.')) : read.call(storage, p, max));
  await refused(repo, 'write', /could not be read to check it before saving, so nothing was saved: busy$/);
  storage.read = read;
  await storage.remove(path);
  storage.write = async () => { throw new Error('disk full'); };
  await refused(repo, 'write', /could not be saved: disk full/);
  storage.write = write;
  storage.files['Tasks/x.toml'] = { text: '', lastModified: 1 };
  await refused(repo, 'blocked', /other capitals/);
  storage.files = {};
  await refused(repo, 'gone', /./);
  const locked = new Repo(folder(), { lock: () => Promise.reject(new Error('no lock')) });
  await refused(locked, 'lock', /no lock/);
  locked.readOnly = true;
  await refused(locked, 'read-only', /reading only/);
});

// @relation(STO-0044, scope=function)
test('the lists are a file of many records: changed outside, they are not written over; a task may be, when asked', async () => {
  const path = 'tasks/items/1.toml', storage = folder({ [path]: 'schema = 1\ntitle = "One"\n' }), repo = new Repo(storage);
  await repo.load();
  await storage.write('tasks/tasks.toml', LISTS.replace('Acme', 'Theirs'));
  await storage.write(path, 'schema = 1\ntitle = "Theirs"\n');
  for (const force of [false, true]) await assert.rejects(repo.save([list(repo, 'Mine')], { force }), (e) => e.code === 'conflict' && e.overwrite === false);
  const mine = [{ kind: 'task', id: '1', data: { title: 'Mine' } }];
  await assert.rejects(repo.save(mine), (e) => e.code === 'conflict' && e.overwrite === true);
  await repo.save(mine, { force: true });
  assert.equal(repo.model.task.get('1').title, 'Mine');
  assert.match(storage.files['tasks/tasks.toml'].text, /Theirs/);
});

// @relation(STO-0049, scope=function)
test('a contract changed outside into one that is not understood is not overwritten either', async () => {
  const path = 'contracts/1.toml', storage = new MemoryStorage({ [path]: 'schema = 1\nnumber = "A"\n' }), repo = new Repo(storage);
  await repo.load();
  const theirs = 'schema = 1\nnumber = "B"\na_field_of_the_next_version = 1\n';
  await storage.write(path, theirs);
  for (const force of [false, true]) {
    await assert.rejects(repo.save([{ kind: 'contract', id: '1', data: { number: 'Mine' } }], { force }), (e) => e.code === 'blocked' && /a_field_of_the_next_version is not a field|has a problem/.test(e.message));
    assert.equal(storage.files[path].text, theirs);
  }
});

// ---- the security review of T1

// @relation(STO-0048, scope=function)
test('names that a disk folds and lower case does not (the long s, the sharp s) are other capitals too', async () => {
  const r = new Repo(new MemoryStorage({ 'ta\u017Fks/items/b2.toml': 'schema = 1\ntitle = "x"\n' }));
  await r.load();
  assert.match(r.model.problems.map((p) => p.message).join(), /is the folder tasks written with other capitals/);
  await assert.rejects(r.save([{ kind: 'task', id: 'n1', data: { title: 'New' } }]), (e) => e.code === 'blocked');
  const f = new Repo(new MemoryStorage({ '\u017Fettings.toml': 'schema = 1\n' }));
  await f.load();
  assert.match(f.model.problems.map((p) => p.message).join(), /is settings\.toml written with other capitals/);
  await assert.rejects(f.save([{ kind: 'settings', data: { organisation: 'x' } }]), (e) => e.code === 'blocked');
});

// @relation(STO-0048, scope=function)
test('a problem of the folder found while saving: the folder was read again, and the page is told to show it', async () => {
  const s = new MemoryStorage({ 'settings.toml': 'schema = 1\n' }), r = new Repo(s);
  await r.load();
  s.files['Tasks/items/1.toml'] = { text: 'schema = 1\ntitle = "x"\n', lastModified: ++s.clock };
  await assert.rejects(r.save([{ kind: 'task', id: 'n1', data: { title: 'New' } }]), (e) => e.code === 'blocked' && e.changed === true && require('../app/js/ui/errors.js').describe(e, r.model).reload === true);
  assert.equal(r.model.problems.length, 1);
});

/* ---------- the journals of the tasks: known by their names (TABS's tests/journal-repo.test.js and gate-d.test.js) ---------- */

const TP = (id) => 'tasks/items/' + id + '.toml', JP = (id) => 'tasks/journal/' + id + '.toml';
const JOURNAL = 'schema = 1\n\n[[changes]]\nat = 2027-01-05T10:00:00Z\nfield = "title"\nto = "x"\n';
const TASK = 'schema = 1\ntitle = "x"\n';
const said = (m) => m.problems.map((p) => p.level + ' ' + p.file);

// @relation(TSK-0016, scope=function)
test('5 000 journals: the folder opens and is read again without reading one; what their names tell is said', async () => {
  const files = {};
  for (let i = 0; i < 5000; i++) { files[TP('n' + i)] = TASK; files[JP('n' + i)] = 'not even TOML'; }
  Object.assign(files, { [JP('gone')]: JOURNAL, 'tasks/journal/n1 (conflicted copy).toml': 'x', 'tasks/journal/notes.txt': 'x', [TP('bad')]: 'not TOML', [JP('bad')]: JOURNAL });
  for (const only of [undefined, ONLY]) {
    const storage = watched(folder(files)), repo = new Repo(storage, { only }), m = await repo.load();
    assert.deepEqual(await repo.refresh(), { changed: [], added: [], removed: [] });
    assert.deepEqual(storage.reads.filter((p) => io.roleOf(p) === 'journal'), []);
    assert.deepEqual(said(m).sort(), ['error tasks/items/bad.toml', 'error tasks/journal/n1 (conflicted copy).toml', 'error tasks/journal/notes.txt', 'warning tasks/journal/gone.toml'], 'the journal of a task not understood waits for it');
    assert.deepEqual([repo.journals.size, [...repo.files.keys()].filter((p) => io.roleOf(p) === 'journal')], [5002, []]);
  }
});

// @relation(TSK-0016, scope=function)
test('a journal that comes or goes elsewhere: its problem comes and goes with it, and with its task', async () => {
  const storage = folder({ [TP('a')]: TASK, [JP('a')]: JOURNAL }), repo = new Repo(storage), now = async () => { await repo.refresh(); return said(repo.model); };
  const put = (p, text) => { storage.files[p] = { text, lastModified: 9 }; };
  await repo.load();
  assert.deepEqual([said(repo.model), [...repo.journals]], [[], ['a']]);
  put(JP('gone'), JOURNAL);
  assert.deepEqual(await now(), ['warning ' + JP('gone')]);
  assert.match(repo.model.problems[0].message, /^is the journal of a task that is not here/);
  put(TP('gone'), TASK);
  assert.deepEqual(await now(), []);
  delete storage.files[TP('gone')];
  assert.deepEqual(await now(), ['warning ' + JP('gone')]);
  delete storage.files[JP('gone')];
  assert.deepEqual([await now(), [...repo.journals]], [[], ['a']]);
});

// @relation(TSK-0016, scope=function)
// @relation(STO-0048, scope=function)
test('a tasks/journal that is a file, in capitals or can\'t be listed is a problem, and the tasks are read and saved all the same', async () => {
  const save = async (storage, why) => {
    const repo = new Repo(storage), m = await repo.load();
    assert.deepEqual(m.problems.map((p) => p.level), ['error']);
    assert.match(m.problems[0].message, why);
    assert.equal(repo.journals.size, 0);
    await repo.save([{ kind: 'task', id: 'a', data: Object.assign({}, m.task.get('a'), { title: 'One' }) }]);
    assert.match(storage.files[TP('a')].text, /"One"/);
    return repo;
  };
  await save(folder({ [TP('a')]: TASK, 'tasks/journal': 'x' }), /is a file, not a folder: no journal of a task can be kept there/);
  await save(folder({ [TP('a')]: TASK, 'tasks/Journal/a.toml': JOURNAL }), /is the folder tasks\/journal written with other capitals/);
  const storage = folder({ [TP('a')]: TASK, [JP('gone')]: JOURNAL }), list = storage.list.bind(storage);
  const fail = (e) => { storage.list = async (d) => { if (d === 'tasks/journal') throw e; return list(d); }; };
  fail(new Error('permission denied'));
  const repo = await save(storage, /^could not be listed \(permission denied\): the journals of the tasks are not read or written until it can be$/);
  storage.list = list;
  await repo.refresh();
  assert.deepEqual(said(repo.model), ['warning ' + JP('gone')]);
  // the whole folder gone is still that, and any other folder that can't be listed still stops the reading
  fail(Object.assign(new Error('gone'), { code: 'gone' }));
  await assert.rejects(repo.refresh(), /gone/);
  storage.list = async (d) => { if (d === 'tasks/items') throw new Error('permission denied'); return list(d); };
  await assert.rejects(repo.refresh(), /permission denied/);
  assert.deepEqual([said(repo.model), repo.model.tasks.length], [['warning ' + JP('gone')], 1], 'a reading that failed changes nothing');
});

// @relation(STO-0037, scope=function)
test('a folder left with journals alone is one that is gone, not a folder without tasks', async () => {
  const storage = folder({ [TP('a')]: TASK, [JP('a')]: JOURNAL }), repo = new Repo(storage);
  await repo.load();
  for (const p of Object.keys(storage.files)) if (p !== JP('a')) delete storage.files[p];
  await assert.rejects(repo.refresh(), (e) => e.code === 'gone');
  assert.equal(repo.model.tasks.length, 1);
});
