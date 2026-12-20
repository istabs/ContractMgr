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

test('save: a file changed outside since it was read is a conflict and nothing is written; force overwrites', async () => {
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
  await repo.save(change, { force: true });
  assert.equal(repo.model.supplier.get('1').name, 'Mine');
  assert.equal(repo.model.person.get('1').ref, 'CSB');
});

test('save: a conflict for a file created, removed or made too large outside; none for one only touched', async () => {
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
  await assert.rejects(repo.save([supplier(repo, 'Big')]), (e) => e.code === 'conflict');
  const two = [supplier(repo, 'A'), supplier(repo, 'B')];
  await assert.rejects(repo.save(two), (e) => e.code === 'twice');
});

test('save: a file with an error is not written; nor is anything in a read-only folder', async () => {
  const storage = folder({ 'tender-types.toml': 'schema = 1\n[[types]]\nid = "1"\ncode = "cPub"\nunknown = 1\n' });
  const repo = new Repo(storage);
  await repo.load();
  await assert.rejects(repo.save([{ kind: 'types', data: { types: [] } }]),
    (e) => e.code === 'blocked' && /tender-types\.toml has a problem that must be fixed before the application writes it: types\[id 1\]\.unknown is not a field of this file\./.test(e.message));
  const ro = new Repo(new FileListStorage([{ webkitRelativePath: 'd/suppliers.toml', size: SUPPLIERS.length, lastModified: 1, text: async () => SUPPLIERS }]));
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
