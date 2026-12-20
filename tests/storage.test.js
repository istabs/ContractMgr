// @relation(STO-0001, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { MemoryStorage, FolderStorage, canPick } = require('../app/js/storage.js');
const { roundTrip, FILE } = require('../app/js/proof.js');

// smol-toml is a browser build that declares `var TOML`
const TOML = new Function(require('node:fs').readFileSync(__dirname + '/../vendor/smol-toml/smol-toml.js', 'utf8') + '\nreturn TOML;')();

const notFound = () => Object.assign(new Error('no'), { name: 'NotFoundError' });
// A minimal FileSystemDirectoryHandle over objects
function directory(name, children = new Map()) {
  return {
    name, kind: 'directory', children,
    async getDirectoryHandle(n, o) {
      if (!children.has(n)) { if (!o || !o.create) throw notFound(); children.set(n, directory(n)); }
      return children.get(n);
    },
    async getFileHandle(n, o) {
      if (!children.has(n)) {
        if (!o || !o.create) throw notFound();
        const file = { kind: 'file', text: '' };
        file.getFile = async () => ({ lastModified: 1, size: new TextEncoder().encode(file.text).length, text: async () => file.text });
        file.createWritable = async () => ({ write: async (t) => { file.text = t; }, close: async () => {} });
        children.set(n, file);
      }
      return children.get(n);
    },
    async removeEntry(n) { if (!children.delete(n)) throw notFound(); },
    async *entries() { yield* children.entries(); },
  };
}

for (const [label, make] of [['memory', () => new MemoryStorage()], ['folder', () => new FolderStorage(directory('data'))]]) {
  test(label + ': writes, reads back, lists and removes, creating folders', async () => {
    const s = make();
    assert.equal(await s.read('a/b.toml'), null);
    assert.deepEqual(await s.list('a'), []);
    await s.write('a/b.toml', 'x = 1\n');
    await s.write('a/b.toml', 'x = 2\n');
    assert.equal((await s.read('a/b.toml')).text, 'x = 2\n');
    assert.deepEqual(await s.list(''), [{ name: 'a', kind: 'dir' }]);
    assert.deepEqual(await s.list('a'), [{ name: 'b.toml', kind: 'file' }]);
    await s.remove('a/b.toml');
    await s.remove('a/b.toml');
    assert.equal(await s.read('a/b.toml'), null);
  });

  test(label + ': empty paths and paths that leave the folder are refused', async () => {
    const s = make();
    for (const p of ['', '/', '..', '../x', 'a/../b', './x']) {
      await assert.rejects(() => s.write(p, 'x'), /Invalid path/, p);
      await assert.rejects(() => s.read(p), /Invalid path/, p);
    }
  });

  test(label + ': the proof round trip succeeds', async () => {
    const s = make();
    const r = await roundTrip(s, TOML, '2026-12-20T10:00:00.000Z');
    assert.equal(r.ok, true);
    assert.equal((await s.read(FILE)).text, r.text);
  });
}

test('the round trip reports a folder that gives back something else', async () => {
  const s = { write: async () => 1, read: async () => ({ text: 'other = 1\n' }) };
  assert.equal((await roundTrip(s, TOML, 'x')).ok, false);
  s.read = async () => null;
  assert.equal((await roundTrip(s, TOML, 'x')).ok, false);
});

test('other errors of the folder are not swallowed', async () => {
  const handle = directory('data');
  handle.getFileHandle = async () => { throw Object.assign(new Error('denied'), { name: 'NotAllowedError' }); };
  await assert.rejects(() => new FolderStorage(handle).read('x'), /denied/);
});

test('outside a browser there is no folder chooser', () => assert.equal(canPick, false));

test('a file larger than the limit is not read into memory (security review)', async () => {
  for (const s of [new MemoryStorage({ 'big.toml': 'x'.repeat(100), 'small.toml': 'x = 1\n' }), new FolderStorage(directory('data'))]) {
    if (s instanceof FolderStorage) { await s.write('big.toml', 'x'.repeat(100)); await s.write('small.toml', 'x = 1\n'); }
    const big = await s.read('big.toml', 99);
    assert.equal(big.text, null);
    assert.equal(big.size, 100);
    assert.equal((await s.read('big.toml', 100)).text.length, 100);
    assert.equal((await s.read('small.toml', 99)).text, 'x = 1\n');
    assert.equal((await s.read('big.toml')).text.length, 100, 'no limit given: read');
  }
  assert.equal((await new MemoryStorage({ 'a.toml': 'é'.repeat(50) }).read('a.toml', 99)).text, null, 'the limit is in bytes');
});

// STO-0004: a folder chosen with <input type="file" webkitdirectory> in a browser that cannot write one
// @relation(STO-0004, scope=function)
test('file list: reads the chosen folder, refuses to write, leaves out what is not in it', async () => {
  const { FileListStorage } = require('../app/js/storage.js');
  const file = (path, text, lastModified = 7) => ({ webkitRelativePath: path, size: new TextEncoder().encode(text).length, lastModified, text: async () => text });
  const s = new FileListStorage([
    file('data/settings.toml', 'schema = 1\n'), file('data/contracts/1.toml', 'número = "é"\n'), file('data/images/1.png', 'xxxxxxxx'),
    file('other/x.toml', 'x'), file('data/../x.toml', 'x'), file('data//y.toml', 'y'), file('loose.toml', 'z'), { webkitRelativePath: undefined },
  ]);
  assert.equal(s.readOnly, true);
  assert.equal(s.name, 'data');
  assert.deepEqual(await s.list(''), [{ name: 'contracts', kind: 'dir' }, { name: 'images', kind: 'dir' }, { name: 'settings.toml', kind: 'file' }]);
  assert.deepEqual(await s.list('contracts'), [{ name: '1.toml', kind: 'file' }]);
  assert.deepEqual(await s.list('nothing'), []);
  assert.deepEqual(await s.read('contracts/1.toml'), { text: 'número = "é"\n', size: 15, lastModified: 7 });
  assert.deepEqual(await s.read('images/1.png', 0), { text: null, size: 8, lastModified: 7 }); // the bytes are not read
  assert.equal(await s.read('x.toml'), null);
  assert.equal(await s.read('constructor'), null);
  await assert.rejects(s.read('../x.toml'), /Invalid path/);
  await assert.rejects(s.write('settings.toml', 'x'), (e) => e.code === 'read-only');
  await assert.rejects(s.remove('settings.toml'), (e) => e.code === 'read-only');
  assert.equal(new FileListStorage([]).name, 'folder');
  assert.deepEqual(await new FileListStorage(null).list(''), []);
});

test('MemoryStorage: the bytes of a picture are kept as bytes, with their size', async () => {
  const s = new MemoryStorage({});
  await s.write('images/n1.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
  assert.deepEqual(Array.from(s.files['images/n1.png'].bytes), [0x89, 0x50, 0x4e, 0x47]);
  const r = await s.read('images/n1.png', 0);
  assert.deepEqual([r.text, r.size], [null, 4]);
});
