// @relation(STO-0001, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
// @relation(STO-0005, scope=file)
const { MemoryStorage, FolderStorage, canPick, demoStorage } = require('../app/js/storage.js');

const notFound = () => Object.assign(new Error('no'), { name: 'NotFoundError' });
const bytesOf = (t) => (typeof t === 'string' ? new TextEncoder().encode(t) : Uint8Array.from(t));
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
        file.getFile = async () => ({ lastModified: 1, size: bytesOf(file.text).length, arrayBuffer: async () => bytesOf(file.text).buffer });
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

  // what the M0 proof page checked in a browser: a text with quotes, a "#" and accents comes back as written
  test(label + ': a text written is read back exactly', async () => {
    const s = make();
    const text = 'schema = 1\nnote = "Ação \\"quoted\\" # not a comment"\n';
    await s.write('contractmgr-check.toml', text);
    assert.equal((await s.read('contractmgr-check.toml')).text, text);
  });
}

test('the demonstration: the example folder in memory, pictures as bytes, writable, nothing else touched', async () => {
  const data = { files: { 'settings.toml': 'schema = 1\n', 'contracts/1.toml': 'schema = 1\n' }, images: { 'images/1.png': Buffer.from([137, 80, 78, 71]).toString('base64') } };
  const s = demoStorage(data);
  assert.equal(s.readOnly, false);
  assert.equal(s.demo, true);
  assert.deepEqual((await s.list('')).map((e) => e.name), ['contracts', 'images', 'settings.toml']);
  const img = await s.read('images/1.png');
  assert.equal(img.text, null);
  assert.equal(img.size, 4);
  assert.deepEqual(Array.from(s.files['images/1.png'].bytes), [137, 80, 78, 71]);
  await s.write('suppliers.toml', 'schema = 1\n');
  assert.equal((await s.read('suppliers.toml')).text, 'schema = 1\n');
  assert.equal(data.files['suppliers.toml'], undefined, 'the example itself is not changed');
  const empty = demoStorage(undefined);
  assert.deepEqual(await empty.list(''), []);
  assert.throws(() => demoStorage({ images: { '../x.png': '' } }), /Invalid path/);
});

test('the demonstration of the real example data opens with no error', async () => {
  const { Repo } = require('../app/js/repo.js');
  global.self = global.self || globalThis;
  require('../app/js/example-data.js');
  const repo = new Repo(demoStorage(globalThis.CM.exampleData));
  const m = await repo.load();
  assert.ok(m.contracts.length >= 4);
  assert.ok(m.images.length >= 1);
  assert.deepEqual(m.problems.filter((p) => p.level === 'error'), []);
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
  const file = (path, text, lastModified = 7) => ({ webkitRelativePath: path, size: bytesOf(text).length, lastModified, arrayBuffer: async () => bytesOf(text).buffer });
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

// ---- M9: a data folder that is gone (STO-0037), a failed first write (STO-0038)

// @relation(STO-0037, scope=function)
test('folder: the data folder itself gone (moved, renamed, deleted) is "gone", never an empty folder; a missing sub-folder is empty', async () => {
  const root = directory('data');
  const s = new FolderStorage(root);
  await s.write('settings.toml', 'schema = 1\n');
  assert.deepEqual(await s.list('contracts'), [], 'no contracts/ yet: empty');
  root.entries = async function* () { throw notFound(); }; // the handle's folder is no longer there
  root.getDirectoryHandle = async () => { throw notFound(); };
  await assert.rejects(s.list(''), (e) => e.code === 'gone' && /The data folder "data" is no longer there/.test(e.message) && /choose it again/.test(e.message));
  await assert.rejects(s.list('/'), (e) => e.code === 'gone');
  assert.deepEqual(await s.list('contracts'), []);
  // any other failure is not taken for a folder gone
  root.entries = async function* () { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); };
  await assert.rejects(s.list(''), (e) => e.name === 'NotAllowedError' && e.code !== 'gone');
  const mem = new MemoryStorage({ 'settings.toml': 'schema = 1\n' }, 'm');
  mem.gone = true;
  await assert.rejects(mem.list(''), (e) => e.code === 'gone');
});

// @relation(STO-0038, scope=function)
test('folder: a new file whose write fails is removed again, empty; an existing file is never removed; the error is kept', async () => {
  const root = directory('data');
  const s = new FolderStorage(root);
  const dir = await root.getDirectoryHandle('contracts', { create: true });
  const fail = (step) => {
    const get = dir.getFileHandle;
    dir.getFileHandle = async (n, o) => {
      const h = await get(n, o);
      if (step === 'open') h.createWritable = async () => { throw Object.assign(new Error('refused'), { name: 'NotAllowedError' }); };
      if (step === 'write') h.createWritable = async () => ({ write: async () => { throw new Error('disk full'); }, close: async () => {}, abort: async () => {} });
      if (step === 'close') h.createWritable = async () => ({ write: async () => {}, close: async () => { throw new Error('disk full'); }, abort: async () => {} });
      return h;
    };
    return () => { dir.getFileHandle = get; };
  };
  for (const step of ['open', 'write', 'close']) {
    const undo = fail(step);
    await assert.rejects(s.write('contracts/n1.toml', 'schema = 1\n'), /refused|disk full/, step);
    undo();
    assert.equal(await s.read('contracts/n1.toml'), null, step + ': no empty file is left');
  }
  await s.write('contracts/n2.toml', 'schema = 1\nnumber = "A"\n');
  const undo = fail('open');
  await assert.rejects(s.write('contracts/n2.toml', 'schema = 1\nnumber = "B"\n'), /refused/);
  undo();
  assert.equal((await s.read('contracts/n2.toml')).text, 'schema = 1\nnumber = "A"\n', 'a file that was there stays as it was');
  // the clean-up itself failing leaves the file to the reader (an empty file is reported, STO-0038), with the first error
  const undo2 = fail('open');
  const remove = dir.removeEntry;
  dir.removeEntry = async () => { throw new Error('locked'); };
  await assert.rejects(s.write('contracts/n3.toml', 'x'), /refused/);
  dir.removeEntry = remove;
  undo2();
  assert.equal((await s.read('contracts/n3.toml')).text, '');
});

// M9 audit (F10): a file of the folder replaced by a folder of the same name. The browser answers TypeMismatchError
// for the file asked of it; the storage reads that as "no such file", so the repository's check before a save sees
// the folder in its place and refuses (STO-0048), and nothing is written over the folder.
// @relation(STO-0006, scope=function)
test('folder: a file replaced by a folder of the same name reads as no file; nothing is written over it', async () => {
  const mismatch = () => Object.assign(new Error('a folder'), { name: 'TypeMismatchError' });
  const root = directory('data');
  const s = new FolderStorage(root);
  await s.write('suppliers.toml', 'schema = 1\n');
  const sub = directory('suppliers.toml');
  root.children.set('suppliers.toml', Object.assign(sub, { async getFile() { throw mismatch(); } }));
  root.getFileHandle = async (n, o) => { if (root.children.get(n) === sub) throw mismatch(); return directory('x').getFileHandle(n, o); };
  assert.equal(await s.read('suppliers.toml'), null);
  assert.equal(await s.readBytes('suppliers.toml'), null);
  const { Repo, RepoError } = require('../app/js/repo.js');
  const mem = new MemoryStorage({ 'suppliers.toml': 'schema = 1\n' });
  const repo = new Repo(mem);
  await repo.load();
  // the same storage, now with the file turned into a folder
  delete mem.files['suppliers.toml'];
  mem.files['suppliers.toml/inside.toml'] = { text: 'x', lastModified: 9 };
  await assert.rejects(repo.save([{ kind: 'suppliers', data: { suppliers: [{ id: '1', name: 'A', group: '' }] } }]),
    (e) => e instanceof RepoError && e.code === 'blocked' && /suppliers\.toml is a folder, not a file/.test(e.message));
  assert.equal(mem.files['suppliers.toml'], undefined);
});

// STO-0014 (Gate A): a file saved in another encoding must not be read with its accents turned into U+FFFD, which the
// next save would then write over them
// @relation(STO-0014, scope=function)
test('a file that is not UTF-8 text gives no text and says so, in every storage; a byte order mark is left out', async () => {
  const { FileListStorage } = require('../app/js/storage.js');
  const latin1 = [0x41, 0xe7, 0xe3, 0x6f], utf16 = [0xff, 0xfe, 0x41, 0x00], bom = [0xef, 0xbb, 0xbf, 0x41];
  const replacement = [0xef, 0xbf, 0xbd]; // U+FFFD itself, well written, is text like any other
  const memory = new MemoryStorage(), chosen = new FolderStorage(directory('data'));
  for (const s of [memory, chosen]) {
    for (const [name, bytes] of Object.entries({ latin1, utf16, bom, replacement })) await s.write(name + '.toml', Uint8Array.from(bytes));
    await s.write('empty.toml', '');
  }
  const picked = new FileListStorage(Object.entries({ latin1, utf16, bom, replacement, empty: [] })
    .map(([name, bytes]) => ({ webkitRelativePath: 'd/' + name + '.toml', size: bytes.length, lastModified: 1, arrayBuffer: async () => bytesOf(bytes).buffer })));
  for (const s of [memory, chosen, picked]) {
    for (const name of ['latin1.toml', 'utf16.toml']) {
      const f = await s.read(name);
      assert.equal(f.text, null, name);
      assert.equal(f.notText, true, name);
      assert.ok(f.size > 0 && f.lastModified !== undefined);
    }
    assert.equal((await s.read('bom.toml')).text, 'A');
    assert.equal((await s.read('replacement.toml')).text, '\ufffd');
    assert.equal((await s.read('empty.toml')).text, '');
    assert.equal((await s.read('latin1.toml', 2)).notText, undefined, 'too large: not looked at');
  }
});

// STO-0020 (Gate A): the text is on the disk once close() succeeded; asking for its time afterwards may fail
// @relation(STO-0020, scope=function)
test('folder: a write that succeeded is not reported as failed when the time of the file can\'t be read after it', async () => {
  const root = directory('data'), s = new FolderStorage(root);
  await s.write('a.toml', 'x = 1\n');
  const file = root.children.get('a.toml'), getFile = file.getFile;
  file.getFile = async () => { throw new Error('held by another program'); };
  assert.equal(await s.write('a.toml', 'x = 2\n'), null);
  file.getFile = getFile;
  assert.equal((await s.read('a.toml')).text, 'x = 2\n');
});
