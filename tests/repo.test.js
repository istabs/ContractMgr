// The repository (repo.js): reading the folder, conflicts with changes made outside, blocked and read-only folders,
// a write that fails half way, and reading again what changed.
// @relation(STO-0006, scope=file)
// @relation(STO-0020, scope=file)
// @relation(STO-0014, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { Repo, RepoError } = require('../app/js/repo.js');
const { MemoryStorage, FileListStorage } = require('../app/js/storage.js');
const io = require('../app/js/toml-io.js');
const M = require('../app/js/model.js');
const example = require('./example.js');

const SUPPLIERS = 'schema = 1\n\n[[suppliers]]\nid = "1"\nname = "Acme"\n';
const PEOPLE = 'schema = 1\n\n[[people]]\nid = "1"\nref = "CSA"\n';

function folder(extra = {}) {
  return new MemoryStorage(Object.assign({ 'suppliers.toml': SUPPLIERS, 'people.toml': PEOPLE }, extra));
}
// A storage whose writes fail from the nth on (1 is the first).
function failing(storage, from) {
  let n = 0;
  const write = storage.write.bind(storage);
  storage.write = async (p, t) => { if (++n >= from) throw new Error('disk full'); return write(p, t); };
  return storage;
}
const supplier = (repo, name) => ({ kind: 'suppliers', data: { suppliers: [{ id: '1', name, group: '' }] } });

test('load: the example folder gives the model the loader of the tests gives, pictures without their bytes', async () => {
  const files = example.texts();
  const storage = new MemoryStorage(files);
  let pictureRead = false;
  const read = storage.read.bind(storage);
  storage.read = async (p, max) => { if (p.startsWith('images/') && max !== 0) pictureRead = true; return read(p, max); };
  storage.files['images/1.png'] = { text: 'PNG', lastModified: 1 };
  storage.files['.DS_Store'] = { text: 'x', lastModified: 1 };
  storage.files['notes.txt'] = { text: 'x', lastModified: 1 };
  const repo = new Repo(storage);
  const m = await repo.load();
  const expected = M.build(example.files().concat([io.imageFile('images/1.png')]));
  assert.equal(m.contracts.length, expected.contracts.length);
  assert.ok(m.contracts.length >= 4 && m.tenders.length >= 1 && m.scopes.length >= 5);
  assert.deepEqual(m.problems, expected.problems);
  assert.deepEqual([...m.scope.keys()], [...expected.scope.keys()]);
  assert.ok(m.image.has('1'));
  assert.equal(pictureRead, false);
  assert.equal(repo.files.has('.DS_Store') || repo.files.has('notes.txt'), false);
});

test('load: an empty folder, a folder where a file should be, a file too large, names that are not ids', async () => {
  const empty = new Repo(new MemoryStorage());
  assert.deepEqual((await empty.load()).problems, []);
  const storage = folder({
    'contracts/sub/1.toml': 'schema = 1\n', 'contracts/.hidden': 'x', 'contracts/12 (conflicted copy).toml': 'schema = 1\n',
    'tenders/1.toml': 'schema = 1\nstate = "lead"\n' + '# ' + 'x'.repeat(io.MAX_FILE) + '\n', 'scopes.toml/x': 'y',
  });
  const m = await new Repo(storage).load();
  const messages = m.problems.map((p) => p.file + ': ' + p.message);
  assert.ok(messages.some((s) => s.startsWith('contracts/sub: is a folder')), messages.join('\n'));
  assert.ok(messages.some((s) => s.startsWith('scopes.toml: is a folder')));
  assert.ok(messages.some((s) => s.startsWith('contracts/12 (conflicted copy).toml: has a name that is not an id')));
  assert.ok(messages.some((s) => s.startsWith('tenders/1.toml: is larger than 5 MB')));
  assert.ok(!messages.some((s) => s.includes('.hidden')));
  assert.equal(m.tenders.length, 0);
  assert.ok(m.blocked.has('tenders/1.toml'));
});

test('save: writes, gives the new model and leaves the old one as it was', async () => {
  const repo = new Repo(folder());
  const before = await repo.load();
  const after = await repo.save([supplier(repo, 'Acme Lda')]);
  assert.equal(before.supplier.get('1').name, 'Acme');
  assert.equal(after.supplier.get('1').name, 'Acme Lda');
  assert.equal(repo.model, after);
  assert.equal(repo.storage.files['suppliers.toml'].text, io.serialize('suppliers', { suppliers: [{ id: '1', name: 'Acme Lda', group: '' }] }));
  assert.equal(await repo.save([]), after); // nothing to write
  // a new file, then removed
  await repo.save([{ kind: 'contract', id: 'n1', data: { number: 'X' } }]);
  assert.equal(repo.model.contract.get('n1').number, 'X');
  await repo.save([{ kind: 'contract', id: 'n1', remove: true }]);
  assert.equal(repo.model.contract.has('n1'), false);
  assert.equal(repo.storage.files['contracts/n1.toml'], undefined);
});

test('save: a file changed outside since it was read is a conflict and nothing is written; force overwrites a record\'s own file', async () => {
  const storage = folder();
  const repo = new Repo(storage);
  await repo.load();
  await storage.write('suppliers.toml', SUPPLIERS.replace('Acme', 'Other'));
  const people = storage.files['people.toml'].text;
  const change = [{ kind: 'people', data: { titles: [], people: [{ id: '1', ref: 'CSB' }] } }, supplier(repo, 'Mine')];
  await assert.rejects(repo.save(change), (e) => e instanceof RepoError && e.code === 'conflict' && e.paths.join() === 'suppliers.toml' &&
    /suppliers\.toml was changed outside the application/.test(e.message));
  assert.equal(storage.files['people.toml'].text, people); // the first file was not written either
  assert.match(storage.files['suppliers.toml'].text, /Other/);
  assert.equal(repo.model.supplier.get('1').name, 'Acme');
  // a record with a file of its own: the person may choose to write over the change
  const own = folder({ 'contracts/1.toml': 'schema = 1\nnumber = "A"\n' });
  const r2 = new Repo(own);
  await r2.load();
  await own.write('contracts/1.toml', 'schema = 1\nnumber = "Other"\n');
  const mine = [{ kind: 'contract', id: '1', data: { number: 'Mine' } }];
  await assert.rejects(r2.save(mine), (e) => e.code === 'conflict' && e.overwrite === true && /or overwrite it\.$/.test(e.message));
  await r2.save(mine, { force: true });
  assert.equal(r2.model.contract.get('1').number, 'Mine');
});

// Found by TABS's Gate B: "Overwrite" wrote the whole of a file of many records as the page had read it.
// @relation(STO-0044, scope=function)
test('save: a file of many records changed outside is never written over, forced or not; nothing of the save is written', async () => {
  const data = {
    settings: { organisation: 'Mine', time_zone: '', counters: { 2026: 1 }, roles: {} }, scopes: { scopes: [] }, 'scopes-history': null,
    suppliers: { suppliers: [] }, people: { titles: [], people: [] }, types: { types: [] }, highlights: { highlights: [] }
  };
  for (const kind of Object.keys(data)) {
    if (!data[kind]) continue;
    const path = io.pathOf(kind);
    // changed; there now and not when read (no longer TOML, or too large: STO-0049, below)
    for (const [was, now] of [['schema = 1\n', 'schema = 1\n# theirs\n'], [undefined, 'schema = 1\n']]) {
      const storage = new MemoryStorage(Object.assign({ 'contracts/1.toml': 'schema = 1\nnumber = "A"\n' }, was ? { [path]: was } : {}));
      const repo = new Repo(storage);
      await repo.load();
      await storage.write(path, now);
      const save = [{ kind: 'contract', id: '1', data: { number: 'B' } }, { kind, data: data[kind] }];
      for (const force of [false, true]) {
        await assert.rejects(repo.save(save, { force }), (e) => e.code === 'conflict' && e.overwrite === false && e.paths.join() === path &&
          e.message === path + ' was changed outside the application since it was read. It holds many records, so it is not written over: ' +
            'reload to see the change, then make yours again.', path + ' ' + force);
        assert.equal(storage.files[path].text, now, path);
        assert.match(storage.files['contracts/1.toml'].text, /"A"/, 'the first file was not written either');
      }
    }
  }
});

// @relation(STO-0044, scope=function)
test('save: a file of many records deleted outside may be written again; with another one changed, it may not', async () => {
  const storage = folder({ 'scopes.toml': 'schema = 1\n' });
  const repo = new Repo(storage);
  await repo.load();
  await storage.remove('suppliers.toml');
  await assert.rejects(repo.save([supplier(repo, 'Mine')]), (e) => e.code === 'conflict' && e.overwrite === true);
  await repo.save([supplier(repo, 'Mine')], { force: true });
  assert.equal(repo.model.supplier.get('1').name, 'Mine');
  // two changed: both named
  await storage.write('suppliers.toml', SUPPLIERS);
  await storage.write('people.toml', PEOPLE.replace('CSA', 'X'));
  await assert.rejects(repo.save([supplier(repo, 'Again'), { kind: 'people', data: { titles: [], people: [] } }], { force: true }), (e) => e.overwrite === false &&
    /^suppliers\.toml, people\.toml were changed outside the application since they were read\. They hold many records, so they are not written over: /.test(e.message));
});

test('save: a conflict for a file created or removed outside; none for one only touched; one made too large is not written', async () => {
  const storage = folder();
  const repo = new Repo(storage);
  await repo.load();
  await storage.write('tender-types.toml', 'schema = 1\n'); // absent when read, there now
  await assert.rejects(repo.save([{ kind: 'types', data: { types: [] } }]), (e) => e.code === 'conflict');
  await storage.remove('people.toml'); // there when read, gone now
  await assert.rejects(repo.save([{ kind: 'people', data: { titles: [], people: [] } }]), (e) => e.code === 'conflict');
  await storage.write('suppliers.toml', SUPPLIERS); // the same text, a new time: not a change
  await repo.save([supplier(repo, 'Touched')]);
  assert.equal(repo.model.supplier.get('1').name, 'Touched');
  await storage.write('suppliers.toml', 'x'.repeat(io.MAX_FILE + 1));
  await assert.rejects(repo.save([supplier(repo, 'Big')]), (e) => e.code === 'blocked' && e.changed === true && /larger than 5 MB/.test(e.message));
  await storage.write('suppliers.toml', SUPPLIERS);
  await repo.refresh();
  const two = [supplier(repo, 'A'), supplier(repo, 'B')];
  await assert.rejects(repo.save(two), (e) => e.code === 'twice');
});

test('save: a file with an error is not written; nor is anything in a read-only folder', async () => {
  const storage = folder({ 'tender-types.toml': 'schema = 1\n[[types]]\nid = "1"\ncode = "cPub"\nunknown = 1\n' });
  const repo = new Repo(storage);
  await repo.load();
  await assert.rejects(repo.save([{ kind: 'types', data: { types: [] } }]),
    (e) => e.code === 'blocked' && /tender-types\.toml has a problem that must be fixed before the application writes it: types\[id 1\]\.unknown is not a field of this file\./.test(e.message));
  const ro = new Repo(new FileListStorage([{ webkitRelativePath: 'd/suppliers.toml', size: SUPPLIERS.length, lastModified: 1, arrayBuffer: async () => new TextEncoder().encode(SUPPLIERS).buffer }]));
  assert.equal(ro.readOnly, true);
  assert.equal((await ro.load()).supplier.get('1').name, 'Acme');
  await assert.rejects(ro.save([supplier(ro, 'x')]), (e) => e.code === 'read-only' && e.message === 'The folder is open for reading only.');
  // a value that would write TOML of its own is refused before anything is written
  await assert.rejects(repo.save([supplier(repo, 'ok'), { kind: 'people', data: { titles: [], people: [{ id: '1', ref: 'X', title: 'a" = 1' }] } }]), /is not an id/);
  assert.match(storage.files['suppliers.toml'].text, /Acme/);
});

test('save: when the second write fails the first is kept, the model says so and the error names both', async () => {
  const storage = failing(folder(), 2);
  const repo = new Repo(storage);
  await repo.load();
  const change = [supplier(repo, 'First'), { kind: 'people', data: { titles: [], people: [{ id: '1', ref: 'SECOND' }] } }];
  await assert.rejects(repo.save(change), (e) => e.code === 'partial' && e.paths.join() === 'suppliers.toml' && e.failed === 'people.toml' &&
    /suppliers\.toml saved, but people\.toml could not be saved: disk full/.test(e.message));
  assert.equal(repo.model.supplier.get('1').name, 'First');
  assert.equal(repo.model.person.get('1').ref, 'CSA');
  // the next save does not see its own write as a conflict
  storage.write = MemoryStorage.prototype.write.bind(storage);
  await repo.save([supplier(repo, 'Again')]);
  assert.equal(repo.model.supplier.get('1').name, 'Again');
  // the first write failing changes nothing
  const first = new Repo(failing(folder(), 1));
  await first.load();
  await assert.rejects(first.save([supplier(first, 'x')]), (e) => e.code === 'write' && e.paths.length === 0 && /^suppliers\.toml could not be saved/.test(e.message));
  assert.equal(first.model.supplier.get('1').name, 'Acme');
});

test('refresh: reads again what changed, was added or removed outside; a file only touched is not a change', async () => {
  const storage = folder({ 'tender-types.toml': 'schema = 1\n' });
  const repo = new Repo(storage);
  await repo.load();
  assert.deepEqual(await repo.refresh(), { changed: [], added: [], removed: [] });
  const model = repo.model;
  await storage.write('suppliers.toml', SUPPLIERS.replace('Acme', 'Changed'));
  await storage.write('people.toml', PEOPLE); // touched
  await storage.write('contracts/7.toml', 'schema = 1\nnumber = "7/2026"\n');
  await storage.remove('tender-types.toml');
  storage.files['contracts/x'] = { text: '', lastModified: 1 }; // not ours: reported
  const r = await repo.refresh();
  assert.deepEqual(r, { changed: ['suppliers.toml'], added: ['contracts/7.toml', 'contracts/x'], removed: ['tender-types.toml'] });
  assert.equal(repo.model.supplier.get('1').name, 'Changed');
  assert.equal(repo.model.contract.get('7').number, '7/2026');
  assert.notEqual(repo.model, model);
  assert.ok(repo.model.problems.some((p) => p.file === 'contracts/x'));
  // after a refresh the new text is the known one: saving is no conflict
  await repo.save([supplier(repo, 'After')]);
  assert.deepEqual(await repo.refresh(), { changed: [], added: [], removed: [] });
});

test('new ids and moments come from the clock and the random source given', async () => {
  const repo = new Repo(folder(), { now: () => Date.UTC(2026, 0, 2, 9, 0, 0, 500), random: (n) => new Uint8Array(n) });
  assert.equal(repo.instant(), '2026-01-02T09:00:00Z');
  assert.match(repo.newId(), /^n[0-9a-z]{9}aaaaa$/);
  assert.match(new Repo(folder()).newId(), /^n[0-9a-z]{14}$/);
});

// Security review of M4a, finding 1: two actions at the same time (a double click) must not lose one of them.
test('save: two saves built from the same model: the second is refused as stale and writes nothing', async () => {
  const repo = new Repo(new MemoryStorage({}));
  await repo.load();
  const one = repo.save([{ kind: 'suppliers', data: { suppliers: [{ id: '1', name: 'One', group: '' }] } }]);
  const two = repo.save([{ kind: 'suppliers', data: { suppliers: [{ id: '2', name: 'Two', group: '' }] } }]);
  await one;
  await assert.rejects(two, (e) => e.code === 'stale' && /nothing was written/.test(e.message));
  assert.deepEqual(repo.model.suppliers.map((s) => s.name), ['One']);
  assert.match(repo.storage.files['suppliers.toml'].text, /One/);
  assert.doesNotMatch(repo.storage.files['suppliers.toml'].text, /Two/);
  // built from the model after the first, it goes
  await repo.save([{ kind: 'suppliers', data: { suppliers: repo.model.suppliers.concat([{ id: '2', name: 'Two', group: '' }]) } }]);
  assert.deepEqual(repo.model.suppliers.map((s) => s.name), ['One', 'Two']);
});

test('save and refresh at the same time run one after the other: no false conflict afterwards', async () => {
  const storage = new MemoryStorage({ 'suppliers.toml': 'schema = 1\n' });
  const repo = new Repo(storage);
  await repo.load();
  const write = storage.write.bind(storage);
  storage.write = async (p, t) => { await new Promise((r) => setTimeout(r, 5)); return write(p, t); };
  const saved = repo.save([{ kind: 'suppliers', data: { suppliers: [{ id: '1', name: 'One', group: '' }] } }]);
  const refreshed = repo.refresh();
  await Promise.all([saved, refreshed]);
  await repo.save([{ kind: 'suppliers', data: { suppliers: repo.model.suppliers.concat([{ id: '2', name: 'Two', group: '' }]) } }]);
  assert.deepEqual(repo.model.suppliers.map((s) => s.name), ['One', 'Two']);
});

test('save: a new picture is written as bytes; a picture already there is a conflict; a name that is not one refused', async () => {
  const repo = new Repo(new MemoryStorage({ 'images/n2.png': 'x' }));
  await repo.load();
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  await repo.save([{ kind: 'image', id: 'n1', ext: 'png', bytes: png }]);
  assert.ok(repo.model.image.has('n1'));
  assert.equal(repo.storage.files['images/n1.png'].bytes.length, 8);
  await assert.rejects(repo.save([{ kind: 'image', id: 'n2', ext: 'png', bytes: png }]), (e) => e.code === 'conflict');
  await assert.rejects(repo.save([{ kind: 'image', id: '../x', ext: 'png', bytes: png }]), /Not a picture/);
  await assert.rejects(repo.save([{ kind: 'image', id: 'n3', ext: 'svg', bytes: png }]), /Not a picture/);
  await assert.rejects(repo.save([{ kind: 'image', id: 'n3', ext: 'png', bytes: 'text' }]), /Not a picture/);
});

/* ---------- Gate B ---------- */

const C = require('../app/js/services/common.js');

// A storage that fails reading `path` (any read, or only the text: `only` 'text') while `on()` says so.
function unreadable(storage, paths, on = () => true, only = 'any') {
  const read = storage.read.bind(storage);
  storage.reads = [];
  storage.read = async (p, max) => {
    storage.reads.push([p, max]);
    if (paths.includes(p) && on() && (only === 'any' || max !== 0)) {
      const e = new Error('The requested file could not be read');
      e.name = 'NotReadableError';
      throw e;
    }
    return read(p, max);
  };
  return storage;
}
const snapshot = (repo) => ({
  files: [...repo.files].map(([p, f]) => [p, f.text, f.size, f.lastModified]),
  problems: repo.folderProblems, model: repo.model, map: repo.files,
});
const errorsOf = (m, path) => m.problems.filter((p) => p.file === path && p.level === 'error').map((p) => p.message);
// the folder of these tests: first, middle and last of the files read are contracts/1.toml, suppliers.toml, tender-types.toml
const B_FOLDER = () => folder({ 'contracts/1.toml': 'schema = 1\nnumber = "1/2026"\n', 'contracts/2.toml': 'schema = 1\nnumber = "2/2026"\n',
  'tender-types.toml': 'schema = 1\n[[types]]\nid = "y1"\ncode = "cPub"\n' });
const OUTSIDE = { 'contracts/1.toml': 'schema = 1\nnumber = "1/2026"\naka = "outside"\n', 'suppliers.toml': SUPPLIERS.replace('Acme', 'Outside'),
  'tender-types.toml': 'schema = 1\n[[types]]\nid = "y1"\ncode = "outside"\n' };
const writeOf = (path) => (path === 'suppliers.toml' ? supplier(null, 'Mine')
  : path === 'tender-types.toml' ? { kind: 'types', data: { types: [{ id: 'y1', code: 'mine' }] } }
    : { kind: 'contract', id: '1', data: { number: 'mine' } });

// Gate B A: a refresh or a load that fails half way changes nothing at all, so the next save still sees the change.
// @relation(STO-0024, scope=function)
test('refresh: a failure half way (first, middle, last file) changes nothing; the next save is a conflict, the next refresh sees it', async () => {
  for (const failing of ['contracts/1.toml', 'suppliers.toml', 'tender-types.toml']) {
    const storage = B_FOLDER();
    const repo = new Repo(storage);
    await repo.load();
    for (const [p, t] of Object.entries(OUTSIDE)) await storage.write(p, t);
    const before = snapshot(repo);
    const parse = io.parseFile;
    io.parseFile = (p, t) => { if (p === failing) throw new Error('boom'); return parse(p, t); };
    try { await assert.rejects(repo.refresh(), /boom/); } finally { io.parseFile = parse; }
    assert.deepEqual(snapshot(repo).files, before.files, failing);
    assert.equal(repo.files, before.map);
    assert.equal(repo.folderProblems, before.problems);
    assert.equal(repo.model, before.model);
    // the change outside is not lost: saving over it is a conflict
    await assert.rejects(repo.save([writeOf(failing)]), (e) => e.code === 'conflict' && e.paths.join() === failing, failing);
    assert.equal(storage.files[failing].text, OUTSIDE[failing]);
    assert.deepEqual(await repo.refresh(), { changed: Object.keys(OUTSIDE).sort(), added: [], removed: [] }, failing);
    assert.equal(repo.model.supplier.get('1').name, 'Outside');
  }
});

// @relation(STO-0024, scope=function)
test('load: a load that fails changes nothing; a list that fails rejects load and refresh, and changes nothing', async () => {
  const storage = B_FOLDER();
  const repo = new Repo(storage);
  await repo.load();
  await storage.write('suppliers.toml', OUTSIDE['suppliers.toml']);
  const before = snapshot(repo);
  const build = M.build;
  M.build = () => { throw new Error('boom'); };
  try { await assert.rejects(repo.load(), /boom/); } finally { M.build = build; }
  assert.deepEqual(snapshot(repo).files, before.files);
  assert.equal(repo.model, before.model);
  const list = storage.list.bind(storage);
  storage.list = async (d) => { if (d === 'tenders' || d === 'contracts') throw new Error('The folder could not be listed'); return list(d); };
  await assert.rejects(repo.refresh(), /could not be listed/);
  await assert.rejects(repo.load(), /could not be listed/);
  assert.deepEqual(snapshot(repo).files, before.files);
  assert.equal(repo.model, before.model);
  assert.equal(repo.folderProblems, before.problems);
  storage.list = list;
  await assert.rejects(repo.save([supplier(repo, 'Mine')]), (e) => e.code === 'conflict');
});

// Gate B B: one file the storage can't read (a sync client or an antivirus holds it) doesn't stop the folder opening.
// @relation(STO-0025, scope=function)
test('load: a file that cannot be read (first, middle, last) is reported, blocked and unread; the rest of the folder is read', async () => {
  for (const failing of ['contracts/1.toml', 'suppliers.toml', 'tender-types.toml']) {
    const repo = new Repo(unreadable(B_FOLDER(), [failing]));
    const m = await repo.load();
    assert.deepEqual(errorsOf(m, failing), ['could not be read (The requested file could not be read): another program, such as a synchronisation client, may be using it. It is read again when the window gets the focus'], failing);
    assert.ok(m.blocked.has(failing));
    assert.ok(m.unread.has(failing));
    assert.equal(m.problems.filter((p) => p.level === 'error').length, 1, failing);
    assert.equal(m.contract.has('2'), true);
    assert.equal(m.person.get('1').ref, 'CSA');
    assert.equal(m.contract.has('1'), failing !== 'contracts/1.toml');
    assert.equal(m.supplier.has('1'), failing !== 'suppliers.toml');
    assert.equal(repo.files.get(failing).text, null);
    await assert.rejects(repo.save([writeOf(failing)]), (e) => e.code === 'blocked' && /could not be read/.test(e.message), failing);
  }
  // a contract that can't be read: deletes wait (STO-0022)
  const repo = new Repo(unreadable(B_FOLDER(), ['contracts/1.toml']));
  await repo.load();
  assert.throws(() => C.needReadable(repo, repo.model, ['contract'], "'Acme'"), (e) => e.name === 'Unreadable' && e.paths.join() === 'contracts/1.toml');
  // every file failing, and an empty folder
  const all = new Repo(unreadable(B_FOLDER(), ['contracts/1.toml', 'contracts/2.toml', 'people.toml', 'suppliers.toml', 'tender-types.toml']));
  assert.equal((await all.load()).unread.size, 5);
  assert.deepEqual((await new Repo(unreadable(new MemoryStorage(), ['x'])).load()).problems, []);
});

// @relation(STO-0025, scope=function)
test('refresh: a file that could not be read is read again though its time and size are the same; then it is a change', async () => {
  let fail = true;
  const storage = unreadable(B_FOLDER(), ['suppliers.toml'], () => fail);
  const repo = new Repo(storage);
  await repo.load();
  assert.equal(repo.model.supplier.size, 0);
  assert.deepEqual(await repo.refresh(), { changed: [], added: [], removed: [] }); // failed again, for the same reason: no change
  assert.ok(storage.reads.filter(([p]) => p === 'suppliers.toml').length >= 2); // but it was tried
  assert.ok(repo.model.blocked.has('suppliers.toml'));
  fail = false;
  storage.reads = [];
  assert.deepEqual(await repo.refresh(), { changed: ['suppliers.toml'], added: [], removed: [] });
  assert.ok(storage.reads.some(([p, max]) => p === 'suppliers.toml' && max === io.MAX_FILE));
  assert.equal(repo.model.supplier.get('1').name, 'Acme');
  assert.equal(repo.model.blocked.has('suppliers.toml'), false);
  assert.equal(repo.model.unread.has('suppliers.toml'), false);
  assert.deepEqual(await repo.refresh(), { changed: [], added: [], removed: [] });
  await repo.save([supplier(repo, 'Mine')]);
  assert.equal(repo.model.supplier.get('1').name, 'Mine');
});

// @relation(STO-0025, scope=function)
test('refresh: a known file whose read now fails is not kept as current; the change outside is not overwritten', async () => {
  for (const only of ['any', 'text']) { // the size and time can't be had either, or only the text can't be read
    let fail = false;
    const storage = unreadable(B_FOLDER(), ['suppliers.toml'], () => fail, only);
    const repo = new Repo(storage);
    await repo.load();
    await storage.write('suppliers.toml', OUTSIDE['suppliers.toml']);
    fail = true;
    const r = await repo.refresh();
    assert.deepEqual(r, { changed: ['suppliers.toml'], added: [], removed: [] }, only);
    assert.equal(repo.model.supplier.size, 0, only);
    assert.ok(repo.model.blocked.has('suppliers.toml') && repo.model.unread.has('suppliers.toml'));
    assert.equal(repo.files.get('suppliers.toml').text, null);
    await assert.rejects(repo.save([supplier(repo, 'Mine')]), (e) => e.code === 'blocked');
    fail = false;
    assert.deepEqual(await repo.refresh(), { changed: ['suppliers.toml'], added: [], removed: [] });
    assert.equal(repo.model.supplier.get('1').name, 'Outside');
    await repo.save([supplier(repo, 'Mine')]);
    assert.equal(repo.model.supplier.get('1').name, 'Mine');
  }
  // the reproduction of the review: one other file unreadable while a change arrives; then a save of the changed file
  let fail = true;
  const storage = unreadable(B_FOLDER(), ['people.toml'], () => fail);
  const repo = new Repo(storage);
  fail = false;
  await repo.load();
  await storage.write('suppliers.toml', OUTSIDE['suppliers.toml']);
  storage.files['people.toml'].lastModified++;
  fail = true;
  await repo.refresh();
  fail = false;
  assert.equal(repo.model.supplier.get('1').name, 'Outside');
  await repo.refresh();
  assert.equal(repo.model.person.get('1').ref, 'CSA');
  assert.match(storage.files['suppliers.toml'].text, /Outside/);
});

// Gate B C: the application never writes a file it would then refuse to read.
// @relation(STO-0026, scope=function)
test('save: a file over 5 MB in UTF-8 bytes is refused before anything is written; exactly 5 MB is written', async () => {
  // notes that make contracts/1.toml exactly `bytes` long, with `fill` (1, 2 or 4 bytes) and ASCII for the rest
  const overhead = Buffer.byteLength(io.serialize('contract', { number: 'X', notes: 'a' })) - 1;
  const notes = (bytes, fill) => {
    const size = Buffer.byteLength(fill), n = Math.floor((bytes - overhead) / size);
    return fill.repeat(n) + 'a'.repeat(bytes - overhead - n * size);
  };
  for (const fill of ['a', 'é', '😀']) {
    const storage = B_FOLDER();
    const repo = new Repo(storage);
    await repo.load();
    const before = storage.files['contracts/1.toml'].text;
    const over = [supplier(repo, 'First'), { kind: 'contract', id: '1', data: { number: 'X', notes: notes(io.MAX_FILE + 1, fill) } }];
    assert.equal(Buffer.byteLength(io.serialize('contract', over[1].data)), io.MAX_FILE + 1);
    await assert.rejects(repo.save(over), (e) => e instanceof RepoError && e.code === 'too-large' && e.paths.join() === 'contracts/1.toml' &&
      e.message === 'contracts/1.toml would be larger than 5 MB, the most a file of the data folder can hold, so nothing was saved. Make the notes or the journal entries of this record shorter, or delete entries that are no longer needed.', fill);
    assert.match(storage.files['suppliers.toml'].text, /Acme/); // the first file of the action was not written either
    assert.equal(storage.files['contracts/1.toml'].text, before);
    assert.equal(repo.model.supplier.get('1').name, 'Acme');
    const exact = { kind: 'contract', id: '1', data: { number: 'X', notes: notes(io.MAX_FILE, fill) } };
    assert.equal(Buffer.byteLength(io.serialize('contract', exact.data)), io.MAX_FILE);
    await repo.save([exact]);
    assert.equal(repo.model.contract.get('1').notes.length, exact.data.notes.length, fill);
    assert.deepEqual(repo.model.problems.filter((p) => p.level === 'error'), []);
    assert.deepEqual(await new Repo(storage).load().then((m) => m.contract.has('1')), true); // read back by a new load
  }
  // fewer characters than the limit, more bytes
  const repo = new Repo(B_FOLDER());
  await repo.load();
  const accented = 'é'.repeat(io.MAX_FILE / 2 + 1);
  assert.ok(accented.length < io.MAX_FILE);
  await assert.rejects(repo.save([{ kind: 'contract', id: '1', data: { number: 'X', notes: accented } }]), (e) => e.code === 'too-large');
});

// Gate B D: the conflict check and the writes of a save are one step for every tab of the browser.
function mutex() {
  let tail = Promise.resolve();
  const lock = (fn) => {
    const run = tail.then(() => fn());
    tail = run.then(() => {}, () => {});
    return run;
  };
  return lock;
}
function slow(storage) { // reads and writes take a moment, as on a disk, so that two saves interleave
  const read = storage.read.bind(storage), write = storage.write.bind(storage);
  storage.read = async (p, m) => { await new Promise((r) => setTimeout(r, 2)); return read(p, m); };
  storage.write = async (p, t) => { await new Promise((r) => setTimeout(r, 2)); return write(p, t); };
  return storage;
}
const within = (promise, ms = 1000) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error('still waiting for the lock')), ms))]);

// @relation(STO-0027, scope=function)
test('save: two tabs save the same file at the same instant: the first is written, the second is a conflict', async () => {
  const storage = slow(folder());
  const lock = mutex();
  const a = new Repo(storage, { lock }), b = new Repo(storage, { lock });
  await a.load();
  await b.load();
  const r = await Promise.allSettled([a.save([supplier(a, 'From tab A')]), b.save([supplier(b, 'From tab B')])]);
  assert.equal(r[0].status, 'fulfilled');
  assert.equal(r[1].status, 'rejected');
  assert.equal(r[1].reason.code, 'conflict');
  assert.match(storage.files['suppliers.toml'].text, /From tab A/);
  // tab B reloads and saves
  await b.refresh();
  await b.save([supplier(b, 'From tab B')]);
  assert.match(storage.files['suppliers.toml'].text, /From tab B/);
});

// @relation(STO-0027, scope=function)
test('save: a lock that fails writes nothing and says so; a save that fails inside the lock releases it', async () => {
  const storage = folder();
  const refused = new Repo(storage, { lock: () => Promise.reject(new Error('The lock was refused')) });
  await refused.load();
  await assert.rejects(refused.save([supplier(refused, 'x')]), (e) => e instanceof RepoError && e.code === 'lock' && e.paths.length === 0 &&
    e.message === 'The other tabs of this folder could not be held back while saving, so nothing was written: The lock was refused. Try again.');
  assert.match(storage.files['suppliers.toml'].text, /Acme/);
  assert.equal(refused.model.supplier.get('1').name, 'Acme');
  await refused.refresh(); // the queue goes on
  const throwing = new Repo(storage, { lock: () => { throw new Error('No locks here'); } });
  await throwing.load();
  await assert.rejects(throwing.save([supplier(throwing, 'x')]), (e) => e.code === 'lock');
  // a write that fails inside the lock: reported as before, and the lock is free for the next save of another tab
  const lock = mutex();
  const a = new Repo(failing(folder(), 1), { lock });
  await a.load();
  await assert.rejects(a.save([supplier(a, 'x')]), (e) => e.code === 'write');
  const b = new Repo(a.storage, { lock });
  await b.load();
  a.storage.write = MemoryStorage.prototype.write.bind(a.storage);
  await within(b.save([supplier(b, 'After')]));
  assert.equal(b.model.supplier.get('1').name, 'After');
  // a conflict inside the lock releases it too
  await assert.rejects(within(a.save([supplier(a, 'Late')])), (e) => e.code === 'conflict');
  await within(b.save([supplier(b, 'Again')]));
});

// @relation(STO-0027, scope=function)
test('save: by default the lock is the browser\'s, by a fixed name; without one the save runs directly', async () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const names = [];
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: (name, fn) => { names.push(name); return fn(); } } } });
    const repo = new Repo(folder());
    await repo.load();
    await repo.refresh();
    assert.deepEqual(names, []); // reading takes no lock
    await repo.save([supplier(repo, 'Locked')]);
    assert.deepEqual(names, ['contractmgr2-save']);
    assert.equal(repo.model.supplier.get('1').name, 'Locked');
    for (const value of [undefined, {}, { locks: {} }]) { // Node and browsers without the Web Locks API
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value });
      const plain = new Repo(folder());
      await plain.load();
      await plain.save([supplier(plain, 'Direct')]);
      assert.equal(plain.model.supplier.get('1').name, 'Direct');
    }
  } finally {
    if (had) Object.defineProperty(globalThis, 'navigator', had); else delete globalThis.navigator;
  }
});

// Gate B E: what the application doesn't use is reported from its path; only its size and time are asked.
// @relation(STO-0028, scope=function)
test('load and refresh: a file the application does not use is not read, only its size and time; touching it is no change', async () => {
  const others = { 'contracts/signed.pdf': 'x'.repeat(1000000), 'contracts/12 (conflicted copy).toml': 'schema = 1\n', 'tenders/notes.txt': 'x',
    'images/1.svg': '<svg/>', 'tenders/A1.toml': 'schema = 1\n' };
  const storage = unreadable(folder(others), []);
  const repo = new Repo(storage);
  const m = await repo.load();
  for (const p of Object.keys(others)) {
    assert.deepEqual(storage.reads.filter(([x]) => x === p), [[p, 0]], p);
    assert.equal(repo.files.get(p).text, null, p);
    assert.deepEqual(m.problems.filter((x) => x.file === p), io.parseFile(p, 'schema = 1\n').problems, p);
    assert.ok(m.blocked.has(p) && m.unread.has(p), p);
  }
  assert.equal(repo.files.get('contracts/signed.pdf').size, 1000000);
  // touched or changed outside: not a change of the model, not read
  storage.files['contracts/signed.pdf'] = { text: 'y'.repeat(2000000), lastModified: 99999 };
  storage.files['tenders/notes.txt'].lastModified++;
  storage.reads = [];
  assert.deepEqual(await repo.refresh(), { changed: [], added: [], removed: [] });
  assert.ok(storage.reads.every(([, max]) => max === 0));
  assert.equal(repo.files.get('contracts/signed.pdf').size, 2000000);
  assert.deepEqual(await repo.refresh(), { changed: [], added: [], removed: [] });
  await repo.save([supplier(repo, 'Mine')]);
  // removed outside: a change
  await storage.remove('contracts/signed.pdf');
  assert.deepEqual(await repo.refresh(), { changed: [], added: [], removed: ['contracts/signed.pdf'] });
  assert.equal(repo.model.problems.some((p) => p.file === 'contracts/signed.pdf'), false);
});

// Gate B F: a sync client's copy of a file at the top of the folder is reported, not ignored.
// @relation(STO-0029, scope=function)
test('load: a copy of a file of the folder at its top is reported, not read, and blocks neither the real file nor a delete', async () => {
  const copies = ["suppliers (Ana's conflicted copy 2026-12-20).toml", 'suppliers-DESKTOP-7Q.toml', 'settings (1).toml',
    'scopes.sync-conflict-20261220-101500-ABCDEFG.toml', 'people 2.toml', 'random.toml'];
  const extra = { 'notes.txt': 'x', 'README.md': 'x', 'contracts/1.toml': 'schema = 1\nnumber = "1/2026"\nsupplier = "1"\n' };
  copies.forEach((p) => { extra[p] = 'schema = 1\n[[suppliers]]\nid = "9"\nname = "Only in the copy"\n'; });
  const storage = unreadable(folder(extra), []);
  const repo = new Repo(storage);
  const m = await repo.load();
  for (const p of copies) {
    assert.deepEqual(m.problems.filter((x) => x.file === p), io.pathFile(p).problems, p);
    assert.equal(m.problems.filter((x) => x.file === p)[0].level, 'error');
    assert.deepEqual(storage.reads.filter(([x]) => x === p), [[p, 0]], p);
    assert.ok(m.unread.has(p), p);
  }
  assert.match(errorsOf(m, 'settings (1).toml')[0], /^looks like a copy of settings\.toml/);
  assert.match(errorsOf(m, 'random.toml')[0], /^is not a file of the application/);
  assert.equal(m.problems.some((x) => x.file === 'notes.txt' || x.file === 'README.md'), false);
  assert.equal(repo.files.has('notes.txt'), false);
  assert.equal(m.supplier.has('9'), false);
  // the real file is written; a delete does not wait for a copy at the top (only for contracts/ and tenders/)
  await repo.save([supplier(repo, 'Mine')]);
  assert.equal(repo.model.supplier.get('1').name, 'Mine');
  C.needReadable(repo, repo.model, ['contract', 'tender'], "'Acme'");
  // a copy that appears later is found by refresh, and its removal too
  await storage.write('people (1).toml', 'schema = 1\n');
  assert.deepEqual(await repo.refresh(), { changed: [], added: ['people (1).toml'], removed: [] });
  await storage.remove('people (1).toml');
  assert.deepEqual(await repo.refresh(), { changed: [], added: [], removed: ['people (1).toml'] });
});

// Gate B: a save that would write a file merely in use says to try again, and trying again works once it is free.
// @relation(STO-0025, scope=function)
test('save: a file in use by another program is not written; the message says to try again, which works once it is free', async () => {
  for (const failing of ['suppliers.toml', 'contracts/1.toml']) {
    let locked = true;
    const storage = unreadable(B_FOLDER(), [failing], () => locked);
    const repo = new Repo(storage);
    await repo.load();
    const before = JSON.stringify(storage.files);
    await assert.rejects(repo.save([writeOf(failing)]), (e) => e.code === 'blocked' && e.busy === true &&
      e.message === failing + ' could not be read just now, so nothing was saved: another program, such as a synchronisation client, ' +
        'may be using it. Try again in a moment.' && e.paths.join() === failing && !/must be fixed/.test(e.message), failing);
    assert.equal(JSON.stringify(storage.files), before, failing);
    // still held: the same answer; let go: the save made again from the model read meanwhile is written
    await assert.rejects(repo.save([writeOf(failing)]), (e) => e.busy === true, failing);
    locked = false;
    await assert.rejects(repo.save([writeOf(failing)]), (e) => e.busy === true, failing); // the refresh it made reads it again
    assert.ok(!repo.model.blocked.has(failing), failing);
    await repo.save([writeOf(failing)]);
    assert.match(storage.files[failing].text, /Mine|mine/);
  }
  // a file with a real problem keeps the message that says to fix it
  const repo = new Repo(folder({ 'tender-types.toml': 'schema = 1\n[[types]]\nid = "y1"\ncode = 5\n' }));
  await repo.load();
  await assert.rejects(repo.save([writeOf('tender-types.toml')]), (e) => e.code === 'blocked' && !e.busy && /must be fixed/.test(e.message));
});

// ---- M9: a data folder that is no longer there (STO-0037); a refresh that holds the files a save writes (STO-0039)

// @relation(STO-0037, scope=function)
test('load, refresh and save: a data folder that is gone is "gone", never an empty folder; nothing changes, nothing is written', async () => {
  const gone = folder();
  gone.gone = true;
  await assert.rejects(new Repo(gone).load(), (e) => e instanceof RepoError && e.code === 'gone' && /no longer there/.test(e.message));
  const storage = folder();
  const repo = new Repo(storage);
  await repo.load();
  const before = repo.model, files = repo.files;
  storage.gone = true;
  await assert.rejects(repo.refresh(), (e) => e.code === 'gone');
  assert.equal(repo.model, before, 'the page keeps what it read');
  assert.equal(repo.files, files);
  assert.equal(repo.model.suppliers.length, 1);
  // a save whose file is gone with the folder: the folder is said to be gone, not the file deleted
  const writes = [];
  const write = storage.write.bind(storage);
  storage.write = async (p, t) => { writes.push(p); return write(p, t); };
  delete storage.files['suppliers.toml'];
  await assert.rejects(repo.save([supplier(repo, 'Mine')]), (e) => e.code === 'gone');
  await assert.rejects(repo.save([supplier(repo, 'Mine')], { force: true }), (e) => e.code === 'gone');
  assert.deepEqual(writes, []);
  storage.gone = false;
  storage.files['suppliers.toml'] = { text: SUPPLIERS, lastModified: 1 };
  await repo.refresh();
  await repo.save([supplier(repo, 'Back')]);
  assert.equal(repo.model.supplier.get('1').name, 'Back');
});

// @relation(STO-0037, scope=function)
test('refresh and save: a folder that had files and has none at all is gone (another folder put in its place); loading it opens it empty', async () => {
  const storage = folder({ 'contracts/1.toml': 'schema = 1\nnumber = "A"\n' });
  const repo = new Repo(storage);
  await repo.load();
  const before = repo.model;
  for (const p of Object.keys(storage.files)) delete storage.files[p];
  await assert.rejects(repo.refresh(), (e) => e.code === 'gone' && /has no file any more/.test(e.message));
  assert.equal(repo.model, before);
  await assert.rejects(repo.save([supplier(repo, 'Mine')], { force: true }), (e) => e.code === 'gone');
  assert.deepEqual(Object.keys(storage.files), [], 'nothing written into the empty folder');
  // files the application does not read (what Finder or Explorer put in a new folder) leave it as empty as before
  storage.files['.DS_Store'] = { text: 'x', lastModified: 1 };
  storage.files['desktop.ini'] = { text: 'x', lastModified: 1 };
  storage.files['notes.txt'] = { text: 'x', lastModified: 1 };
  await assert.rejects(repo.refresh(), (e) => e.code === 'gone');
  await assert.rejects(repo.save([supplier(repo, 'Mine')], { force: true }), (e) => e.code === 'gone');
  assert.deepEqual(Object.keys(storage.files).sort(), ['.DS_Store', 'desktop.ini', 'notes.txt'], 'nothing written there');
  // one file of the application left is no longer "no file at all": a removal is a question, said as a deletion
  storage.files['scopes.toml'] = { text: 'schema = 1\n', lastModified: 1 };
  await assert.rejects(repo.save([supplier(repo, 'Mine')]), (e) => e.code === 'conflict' &&
    /^suppliers\.toml was deleted outside the application since it was read\. Reload to see it gone, or overwrite to write it again\.$/.test(e.message));
  // an empty folder opened as such is a new, empty folder (STO-0001)
  const fresh = new Repo(new MemoryStorage());
  await fresh.load();
  await fresh.refresh();
  await fresh.save([supplier(fresh, 'First')]);
  assert.equal(fresh.model.suppliers.length, 1);
});

// A save that only creates files (the first supplier, a picture) is not written into a folder put in the place of the
// data folder, nor into one that is gone (security review of M9).
// @relation(STO-0037, scope=function)
test('save: a save of new files only checks too that the folder is still there and not emptied', async () => {
  const storage = new MemoryStorage({ 'people.toml': PEOPLE });
  const repo = new Repo(storage);
  await repo.load();
  delete storage.files['people.toml'];
  storage.files['.DS_Store'] = { text: 'x', lastModified: 1 };
  await assert.rejects(repo.save([supplier(repo, 'First')]), (e) => e.code === 'gone' && /has no file any more/.test(e.message));
  assert.deepEqual(Object.keys(storage.files), ['.DS_Store']);
  storage.gone = true;
  await assert.rejects(repo.save([supplier(repo, 'First')]), (e) => e.code === 'gone');
  // with the folder as it was, the new file is written
  storage.gone = false;
  storage.files['people.toml'] = { text: PEOPLE, lastModified: 2 };
  await repo.refresh();
  await repo.save([supplier(repo, 'First')]);
  assert.ok(storage.files['suppliers.toml']);
});

// F10: a file deleted outside is said so; changed and deleted together keep the old words
test('save: the question for files deleted outside says deleted; for one changed and one deleted, changed', async () => {
  const storage = folder({ 'scopes.toml': 'schema = 1\n' });
  const repo = new Repo(storage);
  await repo.load();
  await storage.remove('suppliers.toml');
  await storage.remove('people.toml');
  const both = [supplier(repo, 'Mine'), { kind: 'people', data: { titles: [], people: [] } }];
  await assert.rejects(repo.save(both), (e) => e.code === 'conflict' && /^suppliers\.toml, people\.toml were deleted outside the application since they were read\. Reload to see them gone, or overwrite to write them again\.$/.test(e.message));
  await storage.write('people.toml', PEOPLE.replace('CSA', 'X'));
  await assert.rejects(repo.save(both), (e) => e.code === 'conflict' && e.overwrite === false && e.paths.join() === 'people.toml' && /^people\.toml was changed outside/.test(e.message));
});

// @relation(STO-0039, scope=function)
test('refresh({hold}): the files held keep the text last read (a save still sees their change outside); the others are read again', async () => {
  const storage = folder({ 'contracts/1.toml': 'schema = 1\nnumber = "A"\n' });
  const repo = new Repo(storage);
  await repo.load();
  await storage.write('contracts/1.toml', 'schema = 1\nnumber = "Colleague"\n');
  await storage.write('suppliers.toml', SUPPLIERS.replace('Acme', 'Renamed'));
  await storage.write('contracts/2.toml', 'schema = 1\nnumber = "Arrived"\n');
  const out = await repo.refresh({ hold: ['contracts/1.toml', 'contracts/9.toml'] });
  assert.deepEqual(out, { changed: ['suppliers.toml'], added: ['contracts/2.toml'], removed: [] });
  assert.equal(repo.model.supplier.get('1').name, 'Renamed');
  assert.equal(repo.model.contract.get('1').number, 'A', 'held: as the form was drawn from it');
  const c1 = { kind: 'contract', id: '1', data: { number: 'Mine' } };
  await assert.rejects(repo.save([c1]), (e) => e.code === 'conflict' && e.paths.join() === 'contracts/1.toml');
  // held and removed outside: still known, so the save asks; held and not known: never read, so a new file there asks
  await storage.remove('contracts/1.toml');
  await storage.write('contracts/9.toml', 'schema = 1\n');
  await repo.refresh({ hold: ['contracts/1.toml', 'contracts/9.toml'] });
  assert.ok(repo.files.has('contracts/1.toml'));
  assert.equal(repo.files.has('contracts/9.toml'), false);
  await assert.rejects(repo.save([{ kind: 'contract', id: '9', data: { number: 'N' } }]), (e) => e.code === 'conflict');
  // a plain refresh then sees them
  const later = await repo.refresh();
  assert.deepEqual(later.removed, ['contracts/1.toml']);
  assert.deepEqual(later.added, ['contracts/9.toml']);
});
