'use strict';
// What the database's foreign keys guaranteed and the services must now guarantee themselves, across the services:
// a record is deleted only when nothing that can be read now uses it, decided on the folder as it is at that moment
// (G, H of Gate B), and a link to a record whose file can't be read for now survives a save (J).
// @relation(STO-0021, scope=file)
// @relation(STO-0022, scope=file)
// @relation(STO-0023, scope=file)
// @relation(STO-0030, scope=file)
// @relation(CTR-0023, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');
const C = require('../app/js/services/common.js');
const SC = require('../app/js/services/contracts.js');
const ST = require('../app/js/services/tenders.js');
const SL = require('../app/js/services/lookups.js');
const SS = require('../app/js/services/scopes.js');

const ADMIN = { person: 'p1', role: 'admin' };
const EDITOR = { person: 'p2', role: 'editor' };

// Scopes DGA > Apps and Infra; two suppliers, two titles, three people, two procedure types.
const BASE = {
  'scopes.toml': 'schema = 1\n[[scopes]]\nid = "1"\nname = "DGA"\n[[scopes]]\nid = "2"\nname = "Apps"\nparent = "1"\n[[scopes]]\nid = "4"\nname = "Infra"\n',
  'suppliers.toml': 'schema = 1\n[[suppliers]]\nid = "5"\nname = "Adobe"\n[[suppliers]]\nid = "6"\nname = "Other"\n',
  'people.toml': 'schema = 1\n[[titles]]\nid = "t1"\nname = "Director"\n[[titles]]\nid = "t2"\nname = "Eng."\n' +
    '[[people]]\nid = "p1"\nref = "CSA"\n[[people]]\nid = "p2"\nref = "JPM"\ntitle = "t1"\n[[people]]\nid = "p3"\nref = "RMS"\n',
  'tender-types.toml': 'schema = 1\n[[types]]\nid = "y1"\ncode = "cPub"\n[[types]]\nid = "y2"\ncode = "AD"\n',
};
async function world(extra = {}) {
  let t = Date.UTC(2026, 5, 15, 10);
  const files = Object.assign({}, BASE, extra);
  Object.keys(files).forEach((k) => { if (files[k] === null) delete files[k]; });
  const repo = new Repo(new MemoryStorage(files), { now: () => (t += 1000) });
  await repo.load();
  return repo;
}
const refused = (name, re) => (e) => e.name === name && (!re || re.test(e.message));
const snapshot = (repo) => JSON.stringify(Object.keys(repo.storage.files).sort().map((p) => [p, repo.storage.files[p].text]));
const BROKEN = 'schema = 1\n<<<<<<< half written\n';
// The storage can't read `path` for now, as when a synchronisation client holds it; returns the function that lets go.
function lock(repo, path) {
  const read = repo.storage.read.bind(repo.storage);
  repo.storage.read = async (p, max) => {
    if (p === path) { const e = new Error('The file is in use'); e.name = 'NotReadableError'; throw e; }
    return read(p, max);
  };
  return () => { repo.storage.read = read; };
}

// ---- G: a file read with a part left out may use the record as much as one not read at all

// contract 1 names supplier 5, scope 2 and tender 9 without quotes: read with those fields empty, and blocked
const HALF = 'schema = 1\nnumber = "1/2026"\nsupplier = 5\nmanager = "p2"\nscope = 2\ntender = 9\n';

test('G: a contract file only partly understood holds back the delete of anything it may name; fixed, the reference counts', async () => {
  const repo = await world({ 'contracts/1.toml': HALF, 'tenders/9.toml': 'schema = 1\nstate = "lead"\naka = "T9"\n' });
  assert.ok(repo.model.blocked.has('contracts/1.toml') && !repo.model.unread.has('contracts/1.toml'));
  assert.equal(repo.model.contract.get('1').supplier, null);
  const before = snapshot(repo);
  const partly = (re) => (e) => e.name === 'Unreadable' && /contracts\/1\.toml is only partly understood/.test(e.message) &&
    re.test(e.message) && /Fix that file first/.test(e.message) && !/try again/i.test(e.message) &&
    JSON.stringify(e.paths) === '["contracts/1.toml"]';
  await assert.rejects(SL.delete_supplier(repo, ADMIN, '5'), partly(/^'Adobe' can't be deleted while /));
  await assert.rejects(SL.delete_supplier(repo, ADMIN, '6'), partly(/'Other'/)); // any supplier: the file may name it
  await assert.rejects(ST.delete_tender(repo, ADMIN, '9'), partly(/'T9'/));
  await assert.rejects(SS.delete_scope(repo, ADMIN, '2'), partly(/'Apps'/));
  await assert.rejects(SL.delete_person(repo, ADMIN, 'p3'), partly(/'RMS'/));
  assert.equal(snapshot(repo), before);
  // a procedure type is named by tenders only, and a title by people.toml only: a contract file does not matter
  await SL.delete_type(repo, ADMIN, 'y2');
  await SL.delete_title(repo, ADMIN, 't2');
  // fixed as the message asks: the references are back and the deletes are refused for what uses them
  await repo.storage.write('contracts/1.toml', HALF.replace('supplier = 5', 'supplier = "5"').replace('scope = 2', 'scope = "2"').replace('tender = 9', 'tender = "9"'));
  await assert.rejects(SL.delete_supplier(repo, ADMIN, '5'), refused('ContractsError', /is used by 1 contract/));
  await assert.rejects(ST.delete_tender(repo, ADMIN, '9'), refused('TendersError', /is used by 1 contract/));
  await assert.rejects(SS.delete_scope(repo, ADMIN, '2'), refused('ScopeNotEmpty'));
  await SL.delete_supplier(repo, ADMIN, '6');
  assert.ok(!repo.model.supplier.has('6'));
});

test('G: a tender file only partly understood holds back types, people, scopes, tenders; not suppliers or contracts', async () => {
  const repo = await world({ 'tenders/t1.toml': 'schema = 1\nstate = "lead"\ntender_type = 1\nfocal_np = "p3"\n',
    'tenders/t2.toml': 'schema = 1\nstate = "lead"\naka = "T2"\n', 'contracts/c1.toml': 'schema = 1\nnumber = "C1"\n' });
  assert.ok(repo.model.blocked.has('tenders/t1.toml') && repo.model.tender.has('t1'));
  const partly = refused('Unreadable', /tenders\/t1\.toml is only partly understood/);
  await assert.rejects(SL.delete_type(repo, ADMIN, 'y1'), partly);
  await assert.rejects(SL.delete_person(repo, ADMIN, 'p2'), partly);
  await assert.rejects(SS.delete_scope(repo, ADMIN, '4'), partly);
  await assert.rejects(ST.delete_tender(repo, ADMIN, 't2'), partly); // it may hold t2 as a lot or share an entry with it
  await SL.delete_supplier(repo, ADMIN, '6');
  await SC.delete_contract(repo, ADMIN, 'c1');
  assert.ok(!repo.model.contract.has('c1') && !repo.model.supplier.has('6'));
});

test('G: deleting a contract is held back by another contract file, not by its own', async () => {
  // the contract's own file is blocked (an entry of its journal has an impossible date): nothing in it belongs to others
  let repo = await world({ 'contracts/a.toml': 'schema = 1\nnumber = "A"\n[[journal]]\nid = "e1"\ndate = "soon"\ndescription = "x"\n',
    'contracts/b.toml': 'schema = 1\nnumber = "B"\n' });
  assert.ok(repo.model.blocked.has('contracts/a.toml'));
  await assert.rejects(SC.delete_contract(repo, ADMIN, 'b'), refused('Unreadable', /contracts\/a\.toml is only partly understood/));
  await SC.delete_contract(repo, ADMIN, 'a');
  assert.ok(!('contracts/a.toml' in repo.storage.files));
  await SC.delete_contract(repo, ADMIN, 'b');
  assert.equal(repo.model.contracts.length, 0);
});

test('G: a person is not deleted while settings.toml, which holds the roles, is not understood, partly understood or in use', async () => {
  // blocked because of that very person's role line: read without it
  let repo = await world({ 'settings.toml': 'schema = 1\n[roles]\np2 = "Admin"\n' });
  assert.equal(repo.model.settings.roles.p2, undefined);
  let before = snapshot(repo);
  await assert.rejects(SL.delete_person(repo, ADMIN, 'p2'), (e) => e.name === 'Unreadable' &&
    /^'JPM' can't be deleted while settings\.toml is only partly understood: it may use it\./.test(e.message) && e.paths[0] === 'settings.toml');
  await assert.rejects(SL.delete_person(repo, ADMIN, 'p3'), refused('Unreadable', /settings\.toml/));
  assert.equal(snapshot(repo), before);
  // not understood at all
  repo = await world({ 'settings.toml': 'schema = 1\n[roles]\np2 = "admin"\n<<<<<<<\n' });
  await assert.rejects(SL.delete_person(repo, ADMIN, 'p2'), refused('Unreadable', /settings\.toml is not understood: it may use it\. Fix or remove that file first\./));
  // in use by another program for a moment: try again, not "fix"
  repo = await world({ 'settings.toml': 'schema = 1\n[roles]\np1 = "admin"\n' });
  const unlock = lock(repo, 'settings.toml');
  await repo.refresh();
  before = snapshot(repo);
  await assert.rejects(SL.delete_person(repo, ADMIN, 'p3'), (e) => e.name === 'Unreadable' &&
    /settings\.toml could not be read just now: it may use it\. Try again in a moment/.test(e.message) && !/Fix/.test(e.message));
  assert.equal(snapshot(repo), before);
  unlock();
  await SL.delete_person(repo, ADMIN, 'p3'); // read again before deciding (H)
  assert.ok(!repo.model.person.has('p3'));
  // readable: the role refuses, as before (STO-0021); a copy of settings.toml at the top does not hold anything back
  repo = await world({ 'settings.toml': 'schema = 1\n[roles]\np2 = "admin"\n', 'settings (1).toml': 'schema = 1\n' });
  await assert.rejects(SL.delete_person(repo, ADMIN, 'p2'), refused('ContractsError', /has the role admin/));
  await SL.delete_person(repo, ADMIN, 'p3');
  // no settings.toml at all: nobody has a role
  repo = await world();
  await SL.delete_person(repo, ADMIN, 'p3');
});

test('G: the message names each kind of file, with what to do about each; a file that is not a record holds nothing back', async () => {
  const repo = await world({
    'contracts/a.toml': BROKEN, 'contracts/b.toml': HALF.replace('1/2026', 'B'), 'contracts/c.toml': 'schema = 1\nnumber = "C"\n',
    'contracts/d (conflicted copy).toml': 'schema = 1\n',
  });
  lock(repo, 'contracts/c.toml');
  await repo.refresh();
  await assert.rejects(SL.delete_supplier(repo, ADMIN, '6'), (e) => {
    assert.equal(e.name, 'Unreadable');
    assert.deepEqual(e.paths, ['contracts/a.toml', 'contracts/b.toml', 'contracts/c.toml', 'contracts/d (conflicted copy).toml']);
    assert.equal(e.message, "'Other' can't be deleted while contracts/a.toml and contracts/d (conflicted copy).toml are not understood, " +
      'contracts/b.toml is only partly understood and contracts/c.toml could not be read just now: they may use it. ' +
      'Fix or remove the files not understood, fix the one only partly understood (its problems say what is wrong), ' +
      'and try again in a moment for the one that could not be read: another program, such as a synchronisation client, may be using it.');
    return true;
  });
  // a PDF kept beside the contracts can't name anything
  const pdf = await world({ 'contracts/signed.pdf': '%PDF-1.4' });
  assert.ok(pdf.model.unread.has('contracts/signed.pdf'));
  await SL.delete_supplier(pdf, ADMIN, '6');
  // many files: five named, the rest counted
  const many = {};
  for (let i = 1; i <= 7; i++) many['contracts/x' + i + '.toml'] = BROKEN;
  const m7 = await world(many);
  await assert.rejects(SL.delete_supplier(m7, ADMIN, '6'), (e) => /x5\.toml and 2 more are not understood/.test(e.message) && e.paths.length === 7);
});

// ---- H: a delete is decided on the folder as it is now, not as it was at the last refresh

// Each delete with a file written by somebody else after the last refresh (as a synchronisation client brings it).
test('H: a file that arrived since the last refresh is seen by every delete', async () => {
  const cases = [
    ['supplier', (r) => SL.delete_supplier(r, ADMIN, '5'), 'contracts/n1.toml', 'schema = 1\nnumber = "N1"\nsupplier = "5"\n', refused('ContractsError', /'Adobe' is used by 1 contract/)],
    ['person, a contract', (r) => SL.delete_person(r, ADMIN, 'p3'), 'contracts/n1.toml', 'schema = 1\nnumber = "N1"\nmanager = "p3"\n', refused('ContractsError', /'RMS' is used by 1 contract/)],
    ['person, a tender', (r) => SL.delete_person(r, ADMIN, 'p3'), 'tenders/n1.toml', 'schema = 1\nstate = "lead"\nfocal_umc = "p3"\n', refused('ContractsError', /still in use elsewhere/)],
    ['person, a role', (r) => SL.delete_person(r, ADMIN, 'p3'), 'settings.toml', 'schema = 1\n[roles]\np3 = "viewer"\n', refused('ContractsError', /has the role viewer/)],
    ['title', (r) => SL.delete_title(r, ADMIN, 't2'), 'people.toml', BASE['people.toml'].replace('ref = "RMS"', 'ref = "RMS"\ntitle = "t2"'), refused('ContractsError', /'Eng\.' is held by 1 person/)],
    ['type', (r) => SL.delete_type(r, ADMIN, 'y2'), 'tenders/n1.toml', 'schema = 1\nstate = "lead"\ntender_type = "y2"\n', refused('TendersError', /'AD' is used by 1 tender/)],
    ['scope, a contract', (r) => SS.delete_scope(r, ADMIN, '4'), 'contracts/n1.toml', 'schema = 1\nnumber = "N1"\nscope = "4"\n', refused('ScopeNotEmpty', /1 contracts/)],
    ['scope, a sub-scope', (r) => SS.delete_scope(r, ADMIN, '4'), 'scopes.toml', BASE['scopes.toml'] + '[[scopes]]\nid = "9"\nname = "Net"\nparent = "4"\n', refused('ScopeNotEmpty', /1 sub-scope/)],
    ['tender, a contract', (r) => ST.delete_tender(r, ADMIN, 't9'), 'contracts/n1.toml', 'schema = 1\nnumber = "N1"\ntender = "t9"\n', refused('TendersError', /is used by 1 contract/)],
  ];
  for (const [label, del, path, text, check] of cases) {
    const repo = await world({ 'tenders/t9.toml': 'schema = 1\nstate = "lead"\naka = "T9"\n' });
    await repo.storage.write(path, text);
    await assert.rejects(del(repo), check, label);
    assert.equal(repo.storage.files[path].text, text, label);
  }
});

test('H: a contract or tender that arrived since the last refresh loses its link to the one deleted', async () => {
  let repo = await world({ 'contracts/a.toml': 'schema = 1\nnumber = "A"\n' });
  await repo.storage.write('contracts/n2.toml', 'schema = 1\nnumber = "N2"\ninherits = ["a"]\n');
  await SC.delete_contract(repo, ADMIN, 'a');
  assert.deepEqual(repo.model.contract.get('n2').inherits, []);
  repo = await world({ 'tenders/t9.toml': 'schema = 1\nstate = "lead"\naka = "T9"\n' });
  await repo.storage.write('tenders/n2.toml', 'schema = 1\nstate = "lead"\nlots = ["t9"]\n[[journal]]\nid = "e1"\ndate = 2026-01-01\ndescription = "x"\nalso = ["t9"]\n');
  await ST.delete_tender(repo, ADMIN, 't9');
  assert.deepEqual(repo.model.tender.get('n2').lots, []);
  assert.deepEqual(repo.model.tender.get('n2').journal[0].also, []);
  // a record deleted elsewhere since the last refresh is gone for the delete too
  repo = await world();
  await repo.storage.write('suppliers.toml', 'schema = 1\n[[suppliers]]\nid = "6"\nname = "Other"\n');
  await assert.rejects(SL.delete_supplier(repo, ADMIN, '5'), refused('NotFound'));
});

test('H: when the folder can\'t be read again, every delete fails and writes nothing', async () => {
  const dels = [
    (r) => SL.delete_supplier(r, ADMIN, '6'), (r) => SL.delete_title(r, ADMIN, 't2'), (r) => SL.delete_person(r, ADMIN, 'p3'),
    (r) => SL.delete_type(r, ADMIN, 'y2'), (r) => SS.delete_scope(r, ADMIN, '4'), (r) => SC.delete_contract(r, ADMIN, 'c1'),
    (r) => ST.delete_tender(r, ADMIN, 't9'),
  ];
  for (const del of dels) {
    const repo = await world({ 'contracts/c1.toml': 'schema = 1\nnumber = "C1"\n', 'tenders/t9.toml': 'schema = 1\nstate = "lead"\n' });
    const before = snapshot(repo);
    repo.storage.list = async () => { throw new Error('The folder is gone'); };
    await assert.rejects(del(repo), /^ReadFailed: The data folder could not be read again, so nothing was saved: The folder is gone\.$/);
    assert.equal(snapshot(repo), before);
  }
});

// A save or a delete that reads the folder first, and can't (the browser took the permission back), says so as a
// refusal of the page, not as an error of the program (M9: a console error and the browser's bare words before);
// a folder that is gone keeps its own error (STO-0037).
// @relation(STO-0039, scope=function)
// @relation(STO-0030, scope=function)
test('H: a folder that can\'t be read again before a save or a delete is a refusal that says so; one that is gone stays gone', async () => {
  const acts = [
    (r) => SC.save_contract(r, EDITOR, 'c1', { number: 'C1', aka: 'x' }), (r) => ST.save_tender(r, EDITOR, 't9', { aka: 'x' }),
    (r) => SC.add_journal_entry(r, EDITOR, 'c1', { date: '2026-01-01', description: 'd' }), (r) => SL.delete_supplier(r, ADMIN, '6'),
    (r) => SS.delete_scope(r, ADMIN, '4'), (r) => SC.delete_contract(r, ADMIN, 'c1'), (r) => ST.delete_tender(r, ADMIN, 't9'),
  ];
  for (const act of acts) {
    const repo = await world({ 'contracts/c1.toml': 'schema = 1\nnumber = "C1"\n', 'tenders/t9.toml': 'schema = 1\nstate = "lead"\n' });
    const before = snapshot(repo);
    repo.storage.list = async () => { const e = new Error('The request is not allowed by the user agent or the platform in the current context.'); e.name = 'NotAllowedError'; throw e; };
    await assert.rejects(act(repo), (e) => e.name === 'ReadFailed' && Array.isArray(e.blockers) &&
      e.message === 'The data folder could not be read again, so nothing was saved: The request is not allowed by the user agent or the platform in the current context.');
    assert.equal(snapshot(repo), before);
    const gone = await world({ 'contracts/c1.toml': 'schema = 1\nnumber = "C1"\n', 'tenders/t9.toml': 'schema = 1\nstate = "lead"\n' });
    gone.storage.gone = true;
    await assert.rejects(act(gone), (e) => e.name === 'RepoError' && e.code === 'gone');
  }
});

test('H: the role is checked before the folder is read again', async () => {
  const repo = await world({ 'contracts/c1.toml': 'schema = 1\nnumber = "C1"\n' });
  let listed = 0;
  const list = repo.storage.list.bind(repo.storage);
  repo.storage.list = async (p) => { listed++; return list(p); };
  await assert.rejects(SL.delete_supplier(repo, EDITOR, '5'), refused('Forbidden'));
  assert.equal(listed, 0); // refused before reading anything
});

// ---- J: a link to a record whose file can't be read for now survives the save

const CONTRACT = 'schema = 1\nnumber = "1/2026"\nsupplier = "5"\nmanager = "p2"\nscope = "2"\ntender = "9"\ninherits = ["3"]\n' +
  '[[journal]]\nid = "e1"\ndate = 2026-01-01\nauthor = "p2"\nauthor_name = "JPM"\nkind = "todo"\nowner = "p3"\ndescription = "x"\n';
const TENDER = 'schema = 1\nstate = "lead"\naka = "T9"\nscope = "2"\ntender_type = "y1"\nfocal_np = "p1"\nfocal_nac = "p2"\nfocal_umc = "p3"\nlots = ["8"]\n' +
  '[[journal]]\nid = "e2"\ndate = 2026-01-01\nauthor = "p2"\nauthor_name = "JPM"\nkind = "todo"\nowner = "p3"\ndescription = "y"\n';
const RECORDS = {
  'contracts/1.toml': CONTRACT, 'contracts/3.toml': 'schema = 1\nnumber = "3/2020"\n', 'contracts/7.toml': 'schema = 1\nnumber = "7/2020"\n',
  'tenders/9.toml': TENDER, 'tenders/8.toml': 'schema = 1\nstate = "lead"\naka = "T8"\n', 'tenders/6.toml': 'schema = 1\nstate = "lead"\naka = "T6"\n',
};
const CONTRACT_FORM = { number: '1/2026', aka: 'renamed', supplier: '5', manager: 'p2', scope: '2', tender: '9', inherits: ['3'] };
const TENDER_FORM = { aka: 'renamed', scope: '2', tender_type: 'y1', focal_np: 'p1', focal_nac: 'p2', focal_umc: 'p3', lots: ['8'] };
// a list file read without the stored record (its entry has no name): blocked, the rest read
const PARTLY = {
  'suppliers.toml': 'schema = 1\n[[suppliers]]\nid = "5"\n[[suppliers]]\nid = "6"\nname = "Other"\n',
  'people.toml': 'schema = 1\n[[people]]\nid = "p1"\n[[people]]\nid = "p2"\n[[people]]\nid = "p3"\n[[people]]\nid = "p4"\nref = "ABC"\n',
  'scopes.toml': 'schema = 1\n[[scopes]]\nid = "1"\nname = "DGA"\n[[scopes]]\nid = "2"\nparent = "1"\n[[scopes]]\nid = "4"\nname = "Infra"\n',
  'tender-types.toml': 'schema = 1\n[[types]]\nid = "y1"\n[[types]]\nid = "y2"\ncode = "AD"\n',
};
// [form field, the file that would hold the record, the stored id, an id that exists in the readable file]
const CONTRACT_LINKS = [['supplier', 'suppliers.toml', '5', '6'], ['manager', 'people.toml', 'p2', 'p1'],
  ['scope', 'scopes.toml', '2', '4'], ['tender', 'tenders/9.toml', '9', '8']];
const TENDER_LINKS = [['scope', 'scopes.toml', '2', '4'], ['tender_type', 'tender-types.toml', 'y1', 'y2'],
  ['focal_np', 'people.toml', 'p1', 'p3'], ['focal_nac', 'people.toml', 'p2', 'p1'], ['focal_umc', 'people.toml', 'p3', 'p1']];

// The folder with `path` not understood, in use, or (a list file) understood without the stored record.
async function hidden(path, how) {
  if (how === 'unread') return world(Object.assign({}, RECORDS, { [path]: BROKEN }));
  if (how === 'partly') return world(Object.assign({}, RECORDS, { [path]: PARTLY[path] }));
  const repo = await world(RECORDS);
  lock(repo, path);
  await repo.refresh();
  return repo;
}
const invalid = (k) => (e) => e.name === 'FormError' && e.errors[k] && /^Selecione uma opção válida/.test(e.errors[k][0]);

test('J: a contract keeps its supplier, manager, scope and tender while their file can\'t be read; another id is still refused', async () => {
  for (const [k, path, stored] of CONTRACT_LINKS) {
    for (const how of path.startsWith('tenders/') ? ['unread', 'locked'] : ['unread', 'locked', 'partly']) {
      const label = k + ' ' + how;
      let repo = await hidden(path, how);
      assert.ok(repo.model.blocked.has(path), label);
      // the form can't offer it, so it sends none: kept
      assert.equal((await SC.save_contract(repo, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { [k]: '' }))).inherits[0], '3', label);
      assert.equal(repo.model.contract.get('1')[k], stored, label);
      // the stored id sent back: accepted
      assert.equal((await SC.save_contract(repo, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { [k]: stored, aka: 'again' })))[k], stored, label);
      // any other id that can't be checked: refused, nothing written
      const before = snapshot(repo);
      await assert.rejects(SC.save_contract(repo, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { [k]: 'zz' })), invalid(k), label);
      assert.equal(snapshot(repo), before, label);
      // a new contract has nothing stored: the id is refused
      await assert.rejects(SC.save_contract(repo, EDITOR, null, Object.assign({}, CONTRACT_FORM, { number: 'N', [k]: stored })), invalid(k), label);
    }
  }
});

test('J: with every file readable a link is cleared or refused as before; a record file read in part holds its record', async () => {
  for (const [k, , stored, other] of CONTRACT_LINKS) {
    const repo = await world(RECORDS);
    await assert.rejects(SC.save_contract(repo, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { [k]: 'zz' })), invalid(k), k);
    assert.equal((await SC.save_contract(repo, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { [k]: other })))[k], other, k);
    assert.equal((await SC.save_contract(repo, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { [k]: stored })))[k], stored, k);
    assert.equal((await SC.save_contract(repo, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { [k]: '' })))[k], null, k);
  }
  // tender 9's file has an error elsewhere: the tender is read, offered by the form, and clearing it clears it
  const repo = await world(Object.assign({}, RECORDS, { 'tenders/9.toml': TENDER.replace('aka = "T9"', 'aka = 9') }));
  assert.ok(repo.model.blocked.has('tenders/9.toml') && repo.model.tender.has('9'));
  assert.equal((await SC.save_contract(repo, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { tender: '' }))).tender, null);
  // in a list file read in part, a record it does show is checked as usual
  const sup = await world(Object.assign({}, RECORDS, { 'suppliers.toml': PARTLY['suppliers.toml'] }));
  assert.equal((await SC.save_contract(sup, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { supplier: '6' }))).supplier, '6');
  assert.equal((await SC.save_contract(sup, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { supplier: '' }))).supplier, null);
});

test('J: an inherited contract or a lot whose file can\'t be read is kept, and accepted when the form sends it back', async () => {
  for (const how of ['unread', 'locked']) {
    let repo = await hidden('contracts/3.toml', how);
    assert.deepEqual((await SC.save_contract(repo, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { inherits: [] }))).inherits, ['3'], how);
    assert.deepEqual((await SC.save_contract(repo, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { inherits: ['3', '7'] }))).inherits, ['3', '7'], how);
    await assert.rejects(SC.save_contract(repo, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { inherits: ['zz'] })), invalid('inherits'), how);
    repo = await hidden('tenders/8.toml', how);
    assert.deepEqual((await ST.save_tender(repo, EDITOR, '9', Object.assign({}, TENDER_FORM, { lots: [] }))).lots, ['8'], how);
    assert.deepEqual((await ST.save_tender(repo, EDITOR, '9', Object.assign({}, TENDER_FORM, { lots: ['8', '6'] }))).lots, ['6', '8'], how);
    await assert.rejects(ST.save_tender(repo, EDITOR, '9', Object.assign({}, TENDER_FORM, { lots: ['zz'] })), invalid('lots'), how);
  }
});

test('J: a tender keeps its scope, procedure type and focal points while their file can\'t be read', async () => {
  for (const [k, path, stored, other] of TENDER_LINKS) {
    for (const how of ['unread', 'locked', 'partly']) {
      const label = k + ' ' + how;
      const repo = await hidden(path, how);
      await ST.save_tender(repo, EDITOR, '9', Object.assign({}, TENDER_FORM, { [k]: '' }));
      assert.equal(repo.model.tender.get('9')[k], stored, label);
      assert.equal((await ST.save_tender(repo, EDITOR, '9', Object.assign({}, TENDER_FORM, { [k]: stored, aka: 'again' })))[k], stored, label);
      await assert.rejects(ST.save_tender(repo, EDITOR, '9', Object.assign({}, TENDER_FORM, { [k]: 'zz' })), invalid(k), label);
    }
    const repo = await world(RECORDS);
    assert.equal((await ST.save_tender(repo, EDITOR, '9', Object.assign({}, TENDER_FORM, { [k]: other })))[k], other, k);
    assert.equal((await ST.save_tender(repo, EDITOR, '9', Object.assign({}, TENDER_FORM, { [k]: '' })))[k], null, k);
  }
});

test('J: a journal entry keeps its author and owner while people.toml can\'t be read, in both journals', async () => {
  const journals = [
    ['contract', (r, f) => SC.update_journal_entry(r, EDITOR, '1', 'e1', f), (r) => r.model.contract.get('1').journal[0]],
    ['tender', (r, f) => ST.update_journal_entry(r, EDITOR, '9', 'e2', f), (r) => r.model.tender.get('9').journal[0]],
  ];
  for (const [label, update, entry] of journals) {
    for (const how of ['unread', 'locked', 'partly']) {
      const repo = await hidden('people.toml', how), at = label + ' ' + how;
      await update(repo, { date: '2026-01-01', description: 'changed', todo: 'on', author: '', owner: '' });
      assert.deepEqual([entry(repo).author, entry(repo).author_name, entry(repo).owner, entry(repo).description], ['p2', 'JPM', 'p3', 'changed'], at);
      await update(repo, { date: '2026-01-01', description: 'again', todo: 'on', author: 'p2', owner: 'p3' });
      assert.deepEqual([entry(repo).author, entry(repo).owner], ['p2', 'p3'], at);
      await assert.rejects(update(repo, { date: '2026-01-01', description: 'x', author: 'zz' }), invalid('author'), at);
      await assert.rejects(update(repo, { date: '2026-01-01', description: 'x', todo: 'on', owner: 'p2' }), invalid('owner'), at);
      // made a note: the owner goes, as a note has none, and that is no error
      await update(repo, { date: '2026-01-01', description: 'a note', todo: '' });
      assert.deepEqual([entry(repo).kind, entry(repo).owner, entry(repo).author], ['note', null, 'p2'], at);
    }
    // a new entry has nothing stored: an author that can't be checked is refused
    const repo = await hidden('people.toml', 'unread');
    const add = label === 'contract' ? SC.add_journal_entry(repo, EDITOR, '1', { date: '2026-01-02', description: 'n', author: 'p2' })
      : ST.add_journal_entry(repo, EDITOR, '9', { date: '2026-01-02', description: 'n', author: 'p2' });
    await assert.rejects(add, invalid('author'), label);
    // readable: clearing clears, as before
    const ok = await world(RECORDS);
    await update(ok, { date: '2026-01-01', description: 'changed', todo: 'on', author: '', owner: '' });
    assert.deepEqual([entry(ok).author, entry(ok).author_name, entry(ok).owner], [null, 'JPM', null], label);
  }
});

test('J: the check itself: only an id the model does not show, held by a file that is blocked, is unknown', () => {
  const m = { blocked: new Set(['suppliers.toml', 'tenders/9.toml']), supplier: new Map([['6', {}]]), tender: new Map(), contract: new Map(),
    person: new Map(), title: new Map(), type: new Map(), scope: new Map() };
  assert.equal(C.unknown(m, 'supplier', '5'), true);
  assert.equal(C.unknown(m, 'supplier', '6'), false);
  assert.equal(C.unknown(m, 'tender', '9'), true);
  assert.equal(C.unknown(m, 'tender', '8'), false);
  assert.equal(C.unknown(m, 'person', 'p1'), false);
  for (const bad of [undefined, null, '', 5, ['9'], { id: '9' }, '../9', 'constructor', '__proto__']) assert.equal(C.unknown(m, 'tender', bad), false, String(bad));
});

// ---- K (M9): a link to a record that does not exist is kept as written by every save that does not change it
// (STO-0014: a warning, the value kept; STO-0040). The forms offer it, chosen, so sending it back keeps it and choosing
// another or none changes it; a save that has no field for it (archive, the journal, the budget) copies it.

const DANGLING = 'schema = 1\nnumber = "1/2026"\nsupplier = "999"\nmanager = "p999"\nscope = "999"\ntender = "999"\nstarts_on = 2026-01-01\nends_on = 2026-12-31\ninherits = ["3", "999"]\n' +
  '[[journal]]\nid = "e1"\ndate = 2026-01-01\nauthor = "p999"\nauthor_name = "OLD"\nkind = "todo"\nowner = "p998"\ndescription = "x"\n';
const DANGLING_TENDER = 'schema = 1\nstate = "lead"\naka = "T9"\nscope = "999"\ntender_type = "y999"\nfocal_np = "p999"\nfocal_nac = "p998"\n' +
  'focal_umc = "p997"\nlots = ["999"]\n[[journal]]\nid = "e2"\ndate = 2026-01-01\nauthor = "p999"\nauthor_name = "OLD"\nkind = "todo"\nowner = "p998"\ndescription = "y"\n';
const SENT_BACK = { number: '1/2026', aka: 'renamed', supplier: '999', manager: 'p999', scope: '999', tender: '999', inherits: ['3', '999'] };

// @relation(STO-0040, scope=function)
test('K: a contract keeps a supplier, manager, scope, tender and inherited contract that do not exist when the form sends them back', async () => {
  const repo = await world({ 'contracts/1.toml': DANGLING, 'contracts/3.toml': 'schema = 1\nnumber = "3/2020"\n', 'tenders/9.toml': TENDER });
  const warnings = repo.model.problems.filter((p) => p.file === 'contracts/1.toml').map((p) => p.where);
  assert.ok(['supplier', 'manager', 'scope', 'tender'].every((k) => warnings.includes(k)), warnings.join());
  const c = await SC.save_contract(repo, EDITOR, '1', SENT_BACK);
  assert.deepEqual([c.aka, c.supplier, c.manager, c.scope, c.tender, c.inherits], ['renamed', '999', 'p999', '999', '999', ['3', '999']]);
  assert.match(repo.storage.files['contracts/1.toml'].text, /supplier = "999"\nmanager = "p999"\ntender = "999"/);
  // the person chooses another, or none: changed, as for any link
  const d = await SC.save_contract(repo, EDITOR, '1', Object.assign({}, SENT_BACK, { supplier: '5', manager: '', scope: '2', tender: '', inherits: ['3'] }));
  assert.deepEqual([d.supplier, d.manager, d.scope, d.tender, d.inherits], ['5', null, '2', null, ['3']]);
  // once changed, the missing id is no longer stored: sending it is refused as any id that does not exist
  await assert.rejects(SC.save_contract(repo, EDITOR, '1', Object.assign({}, SENT_BACK, { supplier: '999' })), invalid('supplier'));
  await assert.rejects(SC.save_contract(repo, EDITOR, '1', Object.assign({}, SENT_BACK, { inherits: ['999'] })), invalid('inherits'));
  // another id that does not exist is refused; a new contract has nothing stored
  const again = await world({ 'contracts/1.toml': DANGLING });
  await assert.rejects(SC.save_contract(again, EDITOR, '1', Object.assign({}, SENT_BACK, { supplier: '998' })), invalid('supplier'));
  await assert.rejects(SC.save_contract(again, EDITOR, null, Object.assign({}, SENT_BACK, { number: 'N' })), invalid('supplier'));
  // a scope that exists but has sub-scopes (a warning) is kept the same way
  const parent = await world({ 'contracts/1.toml': 'schema = 1\nnumber = "1/2026"\nscope = "1"\n' });
  assert.equal((await SC.save_contract(parent, EDITOR, '1', { number: '1/2026', scope: '1', aka: 'x' })).scope, '1');
  await assert.rejects(SC.save_contract(parent, EDITOR, null, { number: 'N', scope: '1' }), invalid('scope'));
});

// @relation(STO-0040, scope=function)
test('K: the saves without the field keep a missing link: archive, restore, a journal entry, a todo done, the notes, the budget', async () => {
  const repo = await world({ 'contracts/1.toml': DANGLING, 'contracts/3.toml': 'schema = 1\nnumber = "3/2020"\n' });
  const links = () => { const c = repo.model.contract.get('1'); return [c.supplier, c.manager, c.scope, c.tender, c.inherits.join()]; };
  const want = ['999', 'p999', '999', '999', '3,999'];
  await SC.set_archived(repo, EDITOR, '1', true);
  assert.deepEqual(links(), want);
  await SC.set_archived(repo, EDITOR, '1', false);
  await SC.add_journal_entry(repo, EDITOR, '1', { date: '2026-02-01', description: 'n' });
  await SC.complete_journal_todo(repo, EDITOR, '1', 'e1', true);
  await SC.update_journal_notes(repo, EDITOR, '1', 'e1', '<p>x</p>');
  await SC.set_budget(repo, EDITOR, '1', { 'plan-2026': '10,00' });
  assert.deepEqual(links(), want);
});

// @relation(STO-0040, scope=function)
test('K: a tender keeps a missing scope, procedure type, focal points and lot when the form sends them back', async () => {
  const repo = await world({ 'tenders/9.toml': DANGLING_TENDER });
  const form = { aka: 'renamed', scope: '999', tender_type: 'y999', focal_np: 'p999', focal_nac: 'p998', focal_umc: 'p997', lots: ['999'] };
  const t = await ST.save_tender(repo, EDITOR, '9', form);
  assert.deepEqual([t.aka, t.scope, t.tender_type, t.focal_np, t.focal_nac, t.focal_umc, t.lots], ['renamed', '999', 'y999', 'p999', 'p998', 'p997', ['999']]);
  const u = await ST.save_tender(repo, EDITOR, '9', Object.assign({}, form, { scope: '', tender_type: 'y1', focal_np: 'p1', lots: [] }));
  assert.deepEqual([u.scope, u.tender_type, u.focal_np, u.lots], [null, 'y1', 'p1', []]);
  await assert.rejects(ST.save_tender(repo, EDITOR, '9', Object.assign({}, form, { tender_type: 'y998' })), invalid('tender_type'));
  await ST.set_archived(repo, EDITOR, '9', true);
  assert.equal(repo.model.tender.get('9').focal_nac, 'p998');
});

// @relation(STO-0040, scope=function)
test('K: a journal entry keeps an author and owner who are not in the folder (they read as nobody) when the form sends none', async () => {
  const journals = [
    ['contract', { 'contracts/1.toml': DANGLING }, (r, f) => SC.update_journal_entry(r, EDITOR, '1', 'e1', f), (r) => r.model.contract.get('1').journal[0]],
    ['tender', { 'tenders/9.toml': DANGLING_TENDER }, (r, f) => ST.update_journal_entry(r, EDITOR, '9', 'e2', f), (r) => r.model.tender.get('9').journal[0]],
  ];
  for (const [label, files, update, entry] of journals) {
    const repo = await world(files);
    await update(repo, { date: '2026-01-01', description: 'changed', todo: 'on', author: '', owner: '' });
    assert.deepEqual([entry(repo).author, entry(repo).author_name, entry(repo).owner, entry(repo).description], ['p999', 'OLD', 'p998', 'changed'], label);
    // another person chosen: changed; made a note: no owner
    await update(repo, { date: '2026-01-01', description: 'changed', todo: 'on', author: 'p1', owner: 'p2' });
    assert.deepEqual([entry(repo).author, entry(repo).owner], ['p1', 'p2'], label);
    const back = await world(files);
    await update(back, { date: '2026-01-01', description: 'a note', todo: '' });
    assert.deepEqual([entry(back).kind, entry(back).owner, entry(back).author], ['note', null, 'p999'], label);
    await assert.rejects(update(back, { date: '2026-01-01', description: 'x', author: 'p998' }), invalid('author'), label);
  }
});

// @relation(STO-0040, scope=function)
test('K: a person keeps a title that is not in the folder when the form sends it back; the grid keeps it too', async () => {
  const people = BASE['people.toml'].replace('id = "p3"\nref = "RMS"\n', 'id = "p3"\nref = "RMS"\ntitle = "t9"\n');
  const repo = await world({ 'people.toml': people });
  assert.equal((await SL.save_person(repo, EDITOR, 'p3', { ref: 'RMS', name: 'Renamed', title: 't9' })).title, 't9');
  await SL.set_person_field(repo, EDITOR, 'name', { p3: 'Again' });
  assert.equal(repo.model.person.get('p3').title, 't9');
  await assert.rejects(SL.save_person(repo, EDITOR, 'p3', { ref: 'RMS', title: 't8' }), (e) => e.name === 'FormError' && !!e.errors.title);
  await assert.rejects(SL.save_person(repo, EDITOR, null, { ref: 'NEW', title: 't9' }), (e) => e.name === 'FormError' && !!e.errors.title);
  assert.equal((await SL.save_person(repo, EDITOR, 'p3', { ref: 'RMS', title: '' })).title, null);
});

// ---- L (M9): a save decides its links and its generated number on the folder as it is now (STO-0039)

// Another tab (or a synchronisation client) writes the folder; `repo` has not read it since.
// A text the form can't hold as written (a NUL, written \u0000 in the file, which the browser shows as U+FFFD, and a CR,
// which it shows as a new line) comes back changed though the person did not touch it: it is kept as written. A text
// the person does change is cleaned and refused as before (a NUL typed: "Null characters are not allowed.").
// @relation(STO-0040, scope=function)
test('K: a text the browser can\'t show as written is kept by a save that did not change it', async () => {
  const contract = 'schema = 1\nnumber = "1/2026"\naka = "Adobe\\u0000CC"\ndescription = "a\\r\\nb\\rc"\ntender_ref = "R\\u0000"\n';
  const tender = 'schema = 1\nstate = "lead"\ninternal_id = "I\\u0000"\nreference = "R\\u0000"\naka = "T\\u0000"\ndescription = "d\\r\\n"\n';
  const repo = await world({ 'contracts/1.toml': contract, 'tenders/9.toml': tender });
  const c0 = repo.model.contract.get('1');
  assert.deepEqual([c0.aka, c0.description, c0.tender_ref], ['Adobe\u0000CC', 'a\r\nb\rc', 'R\u0000']);
  const shown = (t) => t.replace(/\u0000/g, '\uFFFD').replace(/\r\n?/g, '\n');
  const c = await SC.save_contract(repo, EDITOR, '1', { number: '1/2026', aka: shown(c0.aka), description: shown(c0.description), tender_ref: shown(c0.tender_ref), notes: 'n' });
  assert.deepEqual([c.aka, c.description, c.tender_ref, c.notes], ['Adobe\u0000CC', 'a\r\nb\rc', 'R\u0000', 'n']);
  assert.match(repo.storage.files['contracts/1.toml'].text, /aka = "Adobe\\u0000CC"/);
  // changed: cleaned as any text; a NUL typed is refused; a U+FFFD typed where there was none is the person's
  const d = await SC.save_contract(repo, EDITOR, '1', { number: '1/2026', aka: ' Adobe\uFFFDCC 2 ', description: 'a\nb' });
  assert.deepEqual([d.aka, d.description, d.tender_ref], ['Adobe\uFFFDCC 2', 'a\nb', '']);
  await assert.rejects(SC.save_contract(repo, EDITOR, '1', { number: '1/2026', aka: 'x\u0000' }), (e) => e.name === 'FormError' && !!e.errors.aka);
  // a text without such characters is cleaned as before, even when sent back as stored
  const e = await SC.save_contract(repo, EDITOR, '1', { number: '1/2026', aka: 'Adobe\uFFFDCC 2' });
  assert.equal(e.aka, 'Adobe\uFFFDCC 2');
  const t0 = repo.model.tender.get('9');
  const t = await ST.save_tender(repo, EDITOR, '9', { internal_id: shown(t0.internal_id), reference: shown(t0.reference), aka: shown(t0.aka), description: shown(t0.description) });
  assert.deepEqual([t.internal_id, t.reference, t.aka, t.description], ['I\u0000', 'R\u0000', 'T\u0000', 'd\r\n']);
  // a one-line field drops every line break: a stored one comes back without it, and is kept
  await repo.storage.write('contracts/1.toml', 'schema = 1\nnumber = "1/2026"\naka = "two\\nlines\\r\\nhere"\n');
  await repo.refresh();
  assert.equal((await SC.save_contract(repo, EDITOR, '1', { number: '1/2026', aka: 'twolineshere' })).aka, 'two\nlines\r\nhere');
  // a journal description too (the entry form)
  await SC.add_journal_entry(repo, EDITOR, '1', { date: '2026-02-01', description: 'd' });
  const id = repo.model.contract.get('1').journal[0].id;
  const text = repo.storage.files['contracts/1.toml'].text.replace('description = "d"', 'description = "d\\u0000e"');
  await repo.storage.write('contracts/1.toml', text);
  await repo.refresh();
  await SC.update_journal_entry(repo, EDITOR, '1', id, { date: '2026-02-01', description: 'd\uFFFDe' });
  assert.equal(repo.model.contract.get('1').journal[0].description, 'd\u0000e');
  // a new record has nothing stored: a NUL is refused, U+FFFD kept
  await assert.rejects(SC.save_contract(repo, EDITOR, null, { number: 'N', aka: 'x\u0000' }), (e) => e.name === 'FormError' && !!e.errors.aka);
});

const outside = async (repo, path, text) => { if (text === null) await repo.storage.remove(path); else await repo.storage.write(path, text); };

// @relation(STO-0039, scope=function)
test('L: a supplier, person, scope, tender or contract deleted meanwhile elsewhere is refused by the save that picks it', async () => {
  const cases = [
    ['supplier', '6', 'suppliers.toml', BASE['suppliers.toml'].replace('[[suppliers]]\nid = "6"\nname = "Other"\n', '')],
    ['manager', 'p3', 'people.toml', BASE['people.toml'].replace('[[people]]\nid = "p3"\nref = "RMS"\n', '')],
    ['scope', '4', 'scopes.toml', BASE['scopes.toml'].replace('[[scopes]]\nid = "4"\nname = "Infra"\n', '')],
    ['tender', '8', 'tenders/8.toml', null],
    ['inherits', '7', 'contracts/7.toml', null],
  ];
  for (const [k, id, path, text] of cases) {
    const repo = await world(RECORDS);
    await outside(repo, path, text);
    const before = snapshot(repo);
    await assert.rejects(SC.save_contract(repo, EDITOR, '1', Object.assign({}, CONTRACT_FORM, { [k]: k === 'inherits' ? ['3', id] : id })), invalid(k), k);
    assert.equal(snapshot(repo), before, k + ': nothing written');
    assert.ok(!repo.model.problems.some((p) => p.file === 'contracts/1.toml' && p.level === 'warning'), k);
  }
  // a tender's type, focal point and lot; a journal entry's owner; a person given a role
  const t = await world(RECORDS);
  await outside(t, 'tender-types.toml', BASE['tender-types.toml'].replace('[[types]]\nid = "y2"\ncode = "AD"\n', ''));
  await assert.rejects(ST.save_tender(t, EDITOR, '9', Object.assign({}, TENDER_FORM, { tender_type: 'y2' })), invalid('tender_type'));
  await outside(t, 'tenders/6.toml', null);
  await assert.rejects(ST.save_tender(t, EDITOR, '9', Object.assign({}, TENDER_FORM, { tender_type: 'y1', lots: ['8', '6'] })), invalid('lots'));
  const j = await world(RECORDS);
  await outside(j, 'people.toml', BASE['people.toml'].replace('[[people]]\nid = "p1"\nref = "CSA"\n', ''));
  await assert.rejects(SC.update_journal_entry(j, EDITOR, '1', 'e1', { date: '2026-01-01', description: 'x', todo: 'on', owner: 'p1' }), invalid('owner'));
  await assert.rejects(SC.add_journal_entry(j, EDITOR, '1', { date: '2026-01-01', description: 'x', author: 'p1' }), invalid('author'));
  await assert.rejects(ST.add_journal_entry(j, EDITOR, '9', { date: '2026-01-01', description: 'x', author: 'p1' }), invalid('author'));
  const SE = require('../app/js/services/settings.js');
  const r = await world(Object.assign({}, RECORDS, { 'settings.toml': 'schema = 1\n[roles]\np1 = "admin"\n' }));
  await outside(r, 'people.toml', BASE['people.toml'].replace('[[people]]\nid = "p3"\nref = "RMS"\n', ''));
  await assert.rejects(SE.set_roles(r, ADMIN, { p3: 'editor' }), (e) => e.name === 'FormError' && /no longer exists/.test(e.errors.role_p3[0]));
});

// @relation(STO-0039, scope=function)
test('L: the file a save writes is still compared with the text its form was drawn from: changed elsewhere, it asks', async () => {
  const repo = await world(RECORDS);
  await outside(repo, 'contracts/1.toml', CONTRACT.replace('number = "1/2026"', 'number = "Colleague"'));
  await outside(repo, 'suppliers.toml', BASE['suppliers.toml'].replace('Other', 'Renamed'));
  await assert.rejects(SC.save_contract(repo, EDITOR, '1', CONTRACT_FORM), (e) => e.code === 'conflict' && e.paths.join() === 'contracts/1.toml');
  assert.match(repo.storage.files['contracts/1.toml'].text, /Colleague/);
  assert.equal(repo.model.supplier.get('6').name, 'Renamed', 'the rest of the folder was read again');
  await assert.rejects(SC.update_journal_entry(repo, EDITOR, '1', 'e1', { date: '2026-01-01', description: 'x' }), (e) => e.code === 'conflict');
  const t = await world(RECORDS);
  await outside(t, 'tenders/9.toml', TENDER.replace('aka = "T9"', 'aka = "Colleague"'));
  await assert.rejects(ST.save_tender(t, EDITOR, '9', TENDER_FORM), (e) => e.code === 'conflict');
  await assert.rejects(ST.update_journal_entry(t, EDITOR, '9', 'e2', { date: '2026-01-01', description: 'x' }), (e) => e.code === 'conflict');
  // the folder can't be read again: the save fails, nothing written
  const g = await world(RECORDS);
  g.storage.gone = true;
  const before = snapshot(g);
  await assert.rejects(SC.save_contract(g, EDITOR, '1', CONTRACT_FORM), (e) => e.code === 'gone');
  assert.equal(snapshot(g), before);
  // the role is checked before the folder is read
  let listed = 0;
  const list = g.storage.list.bind(g.storage);
  g.storage.list = async (p) => { listed++; return list(p); };
  await assert.rejects(SC.save_contract(g, { person: 'p3', role: 'viewer' }, '1', CONTRACT_FORM), refused('Forbidden'));
  assert.equal(listed, 0);
});

// CTR-0010 (reqs F3): a contract that arrived with the next generated number, settings.toml unchanged
// @relation(STO-0039, scope=function)
// @relation(CTR-0010, scope=function)
test('L: a generated number is not given twice when a contract arrived meanwhile with it and settings.toml did not change', async () => {
  let t = Date.UTC(2026, 5, 15, 10);
  const storage = new MemoryStorage(Object.assign({}, BASE, { 'settings.toml': 'schema = 1\n[counters]\n2026 = 1\n', 'contracts/a.toml': 'schema = 1\nnumber = "ctr-2026-001"\n' }));
  const repo = new Repo(storage, { now: () => (t += 1000) });
  await repo.load();
  await storage.write('contracts/b.toml', 'schema = 1\nnumber = "ctr-2026-002"\n'); // a synchronisation that brought the contract first
  const c = await SC.save_contract(repo, EDITOR, null, { number: '', aka: 'new' });
  assert.equal(c.number, 'ctr-2026-003');
  const offered = await SC.save_contract(repo, EDITOR, null, { number: 'ctr-2026-004', aka: 'typed' });
  assert.equal(offered.number, 'ctr-2026-004');
  await storage.write('contracts/x.toml', 'schema = 1\nnumber = "ctr-2026-005"\n');
  // the form offered ctr-2026-005 before it arrived: the next free one is given, as for any number taken
  assert.equal((await SC.save_contract(repo, EDITOR, null, { number: 'ctr-2026-005', aka: 'late' })).number, 'ctr-2026-006');
  const numbers = repo.model.contracts.map((x) => x.number).sort();
  assert.deepEqual(numbers, ['ctr-2026-001', 'ctr-2026-002', 'ctr-2026-003', 'ctr-2026-004', 'ctr-2026-005', 'ctr-2026-006']);
  assert.ok(!repo.model.problems.some((p) => /also the number/.test(p.message)));
  assert.match(storage.files['settings.toml'].text, /2026 = 6/);
});
