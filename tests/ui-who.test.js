// "Who am I?", roles and what the page may show; the key of the choice per data folder.
// @relation(STO-0004, scope=file)
// @relation(STO-0007, scope=file)
// @relation(STO-0031, scope=file)
// @relation(STO-0033, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../app/js/ui/who.js');
const M = require('../app/js/model.js');
const io = require('../app/js/toml-io.js');
const N = require('../app/js/domain/names.js');

const PEOPLE = 'schema = 1\n[[people]]\nid = "1"\nref = "CSA"\nname = "Carla"\n[[people]]\nid = "2"\nref = "jpm"\n[[people]]\nid = "3"\nref = "Ana"\n[[people]]\nid = "4"\nref = "constructor"\n';
const model = (settings, people = PEOPLE) => M.build([io.parseFile('people.toml', people)].concat(settings === null ? [] : [io.parseFile('settings.toml', settings)]));
const WITH_ROLES = 'schema = 1\n[roles]\n1 = "admin"\n2 = "editor"\n3 = "viewer"\n';

test('a folder with roles: each person has the role settings.toml gives; one without has none', () => {
  const m = model(WITH_ROLES);
  assert.equal(W.hasRoles(m), true);
  assert.equal(W.roleOf(m, '1'), 'admin');
  assert.equal(W.roleOf(m, '2'), 'editor');
  assert.equal(W.roleOf(m, '3'), 'viewer');
  assert.equal(W.roleOf(m, '4'), null, 'no role');
  assert.equal(W.roleOf(m, null), null, 'nobody chosen');
  assert.equal(W.roleOf(m, '99'), null, 'a person that does not exist');
  assert.equal(W.roleOf(m, 'constructor'), null);
  assert.equal(W.roleOf(m, '__proto__'), null);
});

test('a folder with no role at all: everyone is an administrator, also with nobody chosen (STO-0031)', () => {
  for (const settings of [null, 'schema = 1\n', 'schema = 1\n[roles]\n']) {
    const m = model(settings);
    assert.equal(W.hasRoles(m), false, String(settings));
    for (const id of ['1', '4', null, '99']) assert.equal(W.roleOf(m, id), 'admin', String(id));
  }
  const empty = M.build([]);
  assert.deepEqual(W.actor(empty, null), { person: null, role: 'admin' }, 'an empty folder can be started');
});

test('a role given to a person that does not exist still counts as "the folder gives roles"', () => {
  const m = model('schema = 1\n[roles]\n99 = "admin"\n');
  assert.equal(W.hasRoles(m), true);
  assert.equal(W.roleOf(m, '1'), null);
});

test('while settings.toml is not fully read, its roles are not known: nobody becomes administrator for that', () => {
  const partly = model('schema = 1\n[roles]\n1 = "admin"\n2 = "boss"\n');
  assert.ok(partly.blocked.has('settings.toml'));
  assert.equal(W.hasRoles(partly), true);
  assert.equal(W.roleOf(partly, '1'), 'admin', 'what was read applies');
  assert.equal(W.roleOf(partly, '2'), null);
  const unread = model('not toml at all [[[');
  assert.ok(unread.blocked.has('settings.toml'));
  assert.equal(W.roleOf(unread, '1'), null);
});

test('actor: the person kept in the browser only when the folder has that person', () => {
  const m = model(WITH_ROLES);
  assert.deepEqual(W.actor(m, '2'), { person: '2', role: 'editor' });
  for (const raw of [null, undefined, '', '99', 1, {}, 'constructor ', '1 ']) assert.deepEqual(W.actor(m, raw), { person: null, role: null }, String(raw));
  assert.deepEqual(W.actor(m, 'constructor'), { person: null, role: null }, 'a key of every object is no person');
});

test('permissions: by role; nothing at all in a folder open for reading only, whatever the role (STO-0004)', () => {
  assert.deepEqual(W.permissions({ role: 'admin' }, false), { edit: true, admin: true });
  assert.deepEqual(W.permissions({ role: 'editor' }, false), { edit: true, admin: false });
  assert.deepEqual(W.permissions({ role: 'viewer' }, false), { edit: false, admin: false });
  assert.deepEqual(W.permissions({ role: null }, false), { edit: false, admin: false });
  assert.deepEqual(W.permissions(null, false), { edit: false, admin: false });
  assert.deepEqual(W.permissions({ role: 'root' }, false), { edit: false, admin: false });
  for (const role of ['admin', 'editor', 'viewer', null]) assert.deepEqual(W.permissions({ role }, true), { edit: false, admin: false }, String(role));
});

test('the key of the choice is per folder: two folders, a read-only copy and the demonstration never share one', () => {
  const keys = ['demo', 'files:data', 'folder:abc', 'folder:abd', 'files:Data'].map(W.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.every((k) => k.startsWith(W.PREFIX)));
});

test('labels and the menu: the roles of the original; people by reference, then id', () => {
  assert.equal(W.label('admin'), 'Administrator');
  assert.equal(W.label('editor'), 'Editor');
  assert.equal(W.label('viewer'), 'Viewer');
  for (const x of [null, undefined, 'constructor', 'toString', '']) assert.equal(W.label(x), 'no role');
  const m = model(WITH_ROLES);
  assert.deepEqual(W.options(m, N.compare_lower_icu).map((o) => o.label), ['Ana', 'constructor', 'CSA - Carla', 'jpm']);
  assert.deepEqual(W.options(M.build([]), N.compare_lower_icu), []);
});
