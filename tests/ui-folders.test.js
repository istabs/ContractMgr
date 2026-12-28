// The folders the browser remembers, and a key for each that two folders of the same name do not share.
// @relation(STO-0003, scope=file)
// @relation(STO-0007, scope=file)
// @relation(STO-0033, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../app/js/ui/folders.js');

const h = (name, id) => ({ name, id });
const same = async (a, b) => a.id === b.id;
let n = 0;
const fresh = () => 'k' + (++n);

test('the first folder: remembered with a new key', async () => {
  for (const list of [[], null, undefined, 'junk', {}]) {
    const r = await F.remember(list, h('data', 1), same, () => 'new');
    assert.equal(r.key, 'new');
    assert.deepEqual(r.list.map((e) => [e.key, e.name]), [['new', 'data']]);
  }
});

test('the same folder again keeps its key and goes first; another of the same name gets its own', async () => {
  let r = await F.remember([], h('data', 1), same, fresh);
  const first = r.key;
  r = await F.remember(r.list, h('other', 2), same, fresh);
  r = await F.remember(r.list, h('data', 3), same, fresh);
  assert.notEqual(r.key, first, 'a second folder called "data"');
  r = await F.remember(r.list, h('data', 1), same, fresh);
  assert.equal(r.key, first);
  assert.deepEqual(r.list.map((e) => e.handle.id), [1, 3, 2]);
});

test('at most MAX folders; entries that are not ours are dropped; a handle that fails to compare is not the folder', async () => {
  let list = [];
  for (let i = 0; i < F.MAX + 5; i++) list = (await F.remember(list, h('f' + i, i), same, fresh)).list;
  assert.equal(list.length, F.MAX);
  assert.equal(list[0].name, 'f' + (F.MAX + 4));
  const r = await F.remember([null, { key: 1 }, { handle: h('x', 9) }, { key: 'ok', handle: h('y', 8) }], h('z', 7), async () => { throw new Error('gone'); }, () => 'z');
  assert.deepEqual(r.list.map((e) => e.key), ['z', 'ok']);
});

test('new keys are different and made of letters and digits', () => {
  global.crypto = global.crypto || require('node:crypto').webcrypto;
  const keys = new Set(Array.from({ length: 200 }, () => F.newKey()));
  assert.equal(keys.size, 200);
  for (const k of keys) assert.match(k, /^[a-z0-9]{9}$/);
});

test('outside a browser nothing is remembered and nothing fails', async () => {
  assert.deepEqual(await F.load(), []);
  await F.save([{ key: 'a' }]);
});

// @relation(SYN-0011, scope=function)
test('the WABS folders remembered for data folders no longer in the list are forgotten', () => {
  const list = [{ key: 'k1' }, { key: 'k2' }];
  assert.deepEqual(F.staleKeys(['folders', 'wabs:folder:k1', 'wabs:folder:k3', 'wabs:folder:k2', 'wabs:files:x', 'other', 3], list),
    ['wabs:folder:k3', 'wabs:files:x']);
  assert.deepEqual(F.staleKeys(['tasks:folder:k1', 'tasks:folder:k3', 'tasks:files:x', 'tasks', 'other:folder:k3'], list), ['tasks:folder:k3', 'tasks:files:x']); // INT-0007
  assert.deepEqual(F.staleKeys([], list), []);
  assert.deepEqual(F.staleKeys(['wabs:folder:k1'], []), ['wabs:folder:k1']);
});
