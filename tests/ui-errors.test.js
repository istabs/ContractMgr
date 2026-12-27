// One function decides how every refusal is shown.
// @relation(UI-0003, scope=file)
// @relation(STO-0006, scope=file)
// @relation(STO-0020, scope=file)
// @relation(STO-0025, scope=file)
// @relation(CTR-0023, scope=file)
// @relation(UI-0021, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../app/js/ui/errors.js');
const { RepoError, Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');
const C = require('../app/js/services/common.js');
const L = require('../app/js/services/lookups.js');
const M = require('../app/js/model.js');
const { files } = require('./example.js');

// @relation(STO-0044, scope=function)
test('conflict: a question, Reload or Overwrite, with the files; no Overwrite when the conflict does not allow it', () => {
  const d = E.describe(RepoError('conflict', 'suppliers.toml was changed outside', { paths: ['suppliers.toml'] }));
  assert.deepEqual(d, { show: 'conflict', text: 'suppliers.toml was changed outside', paths: ['suppliers.toml'], overwrite: true });
  assert.equal(E.describe(RepoError('conflict', 'x', { overwrite: false })).overwrite, false);
  assert.deepEqual(E.describe(RepoError('conflict', 'x')).paths, []);
});

test('the other codes of the repository: a message that stays; drawn again when the folder was read or partly written', () => {
  const cases = { stale: false, 'too-large': false, lock: false, 'read-only': false, write: false, twice: false, partial: true, unknown: false };
  for (const [code, reload] of Object.entries(cases)) {
    const d = E.describe(RepoError(code, 'msg ' + code));
    assert.equal(d.show, 'message', code);
    assert.equal(d.text, 'msg ' + code);
    assert.equal(d.reload, reload, code);
  }
  assert.equal(E.describe(RepoError('blocked', 'has a problem')).reload, false, 'a file to fix: nothing was read again');
  assert.equal(E.describe(RepoError('blocked', 'has a problem')).keep, false);
  // the folder was read again: a busy file, and one changed into what is no longer understood (STO-0049); the form keeps what was typed
  for (const why of [{ busy: true }, { changed: true }]) {
    const d = E.describe(RepoError('blocked', 'x', why));
    assert.deepEqual([d.show, d.reload, d.keep], ['message', true, true], JSON.stringify(why));
  }
});

test('a FormError goes back to its form, with the message of each field', () => {
  const e = C.formError({ name: ['Este campo é obrigatório.'], group: ['Too long.', 'Bad.'] });
  const d = E.describe(e);
  assert.equal(d.show, 'form');
  assert.deepEqual(d.errors, { name: ['Este campo é obrigatório.'], group: ['Too long.', 'Bad.'] });
  assert.equal(E.leftOver(d.errors, ['name', 'group']), '');
  assert.equal(E.leftOver(d.errors, ['name']), 'Too long. Bad.', 'what no field shows is one message');
  assert.equal(E.leftOver({}, []), '');
  assert.equal(E.leftOver(undefined, []), '');
  assert.equal(E.describe(C.ServiceError('x', { name: 'FormError' })).show, 'message', 'a FormError without fields is a message');
});

test('the refusals of the services are messages; a deletion refused links to what uses the record (CTR-0023)', async () => {
  let t = 0;
  const repo = new Repo(new MemoryStorage({
    'suppliers.toml': 'schema = 1\n[[suppliers]]\nid = "1"\nname = "Acme"\n',
    'people.toml': 'schema = 1\n[[people]]\nid = "1"\nref = "CSA"\nname = "Carla"\n',
    'contracts/7.toml': 'schema = 1\nnumber = "12/X/2025"\naka = "<b>Adobe</b>"\nsupplier = "1"\nmanager = "1"\n',
  }), { now: () => (t += 1000) });
  await repo.load();
  const admin = { person: '1', role: 'admin' };
  let err;
  try { await L.delete_supplier(repo, admin, '1'); } catch (e) { err = e; }
  const d = E.describe(err, repo.model);
  assert.equal(d.show, 'message');
  assert.match(d.text, /'Acme' is used by 1 contract/);
  assert.deepEqual(d.links, [{ href: '#/contracts/7/edit', label: 'Contract 12/X/2025 - <b>Adobe</b>' }], 'the label is text: escaped when shown');
  err = null;
  try { await L.delete_person(repo, admin, '1'); } catch (e) { err = e; }
  assert.deepEqual(E.describe(err, repo.model).links, [{ href: '#/contracts/7/edit', label: 'Contract 12/X/2025 - <b>Adobe</b>' }]);
  const p = repo.model.person.get('1');
  assert.deepEqual(E.blockerLink(repo.model, p), { href: '#/contracts/people/1/edit', label: 'Person CSA - Carla' });
  const example = M.build(files());
  assert.deepEqual(E.blockerLink(example, example.tender.get('3')), { href: '#/tenders/3/edit', label: 'Tender DGA-2026-002 - Outsystems — lote 2 (formação)' });
  assert.equal(E.blockerLink(repo.model, { id: '7', number: 'copy' }), null, 'only the model\'s own records');
  assert.equal(E.blockerLink(repo.model, null), null);
  assert.equal(E.blockerLink(null, p), null);
  for (const name of ['Forbidden', 'NotFound', 'Unreadable', 'ScopeNotEmpty']) {
    const x = E.describe(C.ServiceError('refused ' + name, { name, paths: ['contracts/1.toml'] }));
    assert.deepEqual([x.show, x.text, x.links, x.unexpected], ['message', 'refused ' + name, [], undefined], name);
  }
});

test('anything else is a message too, and marked unexpected (a bug, logged)', () => {
  const d = E.describe(new TypeError('x is undefined'));
  assert.deepEqual([d.show, d.text, d.unexpected], ['message', 'x is undefined', true]);
  assert.equal(E.describe(null).text, 'Something went wrong: null');
  assert.equal(E.describe('boom').text, 'Something went wrong: boom');
  assert.equal(E.describe({ name: 'AbortError' }).text, 'Something went wrong: AbortError');
});

// M9: a save written in part keeps the typed values of its form (STO-0020); a folder gone is said so (STO-0037)
// @relation(STO-0037, scope=function)
test('partial: the form drawn again keeps what was typed; gone: says so, nothing saved, offers to choose the folder again', () => {
  const partial = E.describe(RepoError('partial', 'settings.toml saved, but contracts/n1.toml could not be saved: refused', { paths: ['settings.toml'] }));
  assert.equal(partial.keep, true);
  assert.equal(partial.reload, true);
  for (const code of ['stale', 'too-large', 'lock', 'read-only', 'write', 'twice', 'blocked', 'conflict']) assert.ok(!E.describe(RepoError(code, 'x')).keep, code);
  const gone = E.describe(RepoError('gone', 'The data folder "d" is no longer there: … Put it back, or choose it again where it is now.'));
  assert.deepEqual(gone, { show: 'message', text: 'The data folder "d" is no longer there: … Put it back, or choose it again where it is now. Nothing was saved.', links: [], reload: false, gone: true });
});

// @relation(STO-0035, scope=function)
// @relation(STO-0037, scope=function)
test('readFailed: opening and reading again; a folder gone is never "could not be read" alone', () => {
  const gone = Object.assign(new Error('The data folder "d" is no longer there: x. Put it back, or choose it again where it is now.'), { code: 'gone' });
  assert.deepEqual(E.readFailed(gone, 'd', 'load'), { text: gone.message, gone: true });
  assert.deepEqual(E.readFailed(RepoError('gone', gone.message), 'd', 'refresh'),
    { text: gone.message + ' The page shows what it read before, and nothing can be saved until the folder is back.', gone: true });
  const other = Object.assign(new Error('The request is not allowed.'), { name: 'NotAllowedError' });
  assert.deepEqual(E.readFailed(other, 'd', 'load'), { text: 'The folder "d" could not be read: The request is not allowed.', gone: false });
  assert.deepEqual(E.readFailed(other, 'd', 'refresh'), { text: 'The data folder could not be read again (The request is not allowed). The page shows what it read before.', gone: false });
  assert.equal(E.readFailed('boom', '<b>', 'load').text, 'The folder "<b>" could not be read: Something went wrong: boom', 'escaped by the shell when shown');
});

// @relation(STO-0047, scope=function)
test('describe: an action refused because the page showed an older record draws the page again; other refusals do not', () => {
  const of = (name) => E.describe(C.ServiceError('x', { name }), M.build(files())).reload;
  assert.deepEqual(['Changed', 'Forbidden', 'NotFound', 'Unreadable'].map(of), [true, false, false, false]);
});
