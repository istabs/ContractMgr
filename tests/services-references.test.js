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
    await assert.rejects(del(repo), /The folder is gone/);
    assert.equal(snapshot(repo), before);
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
