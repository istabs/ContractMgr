// @relation(STO-0013, scope=file)
// @relation(STO-0014, scope=file)
// @relation(SCP-0001, scope=file)
// @relation(SCP-0012, scope=file)
// @relation(SCP-0013, scope=file)
// @relation(CTR-0002, scope=file)
// @relation(CTR-0004, scope=file)
// @relation(CTR-0008, scope=file)
// @relation(CTR-0010, scope=file)
// @relation(CTR-0012, scope=file)
// @relation(CTR-0027, scope=file)
// @relation(TND-0002, scope=file)
// @relation(TND-0009, scope=file)
// @relation(JTD-0002, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const io = require('../app/js/toml-io.js');
const M = require('../app/js/model.js');
const { files, texts } = require('./example.js');

const example = texts();
const warnings = (m) => m.problems.filter((p) => p.level === 'warning').map((p) => p.file + ' ' + p.where + ' ' + p.message);
// the example with some files replaced (text) or removed (null)
const withFiles = (override) => M.build(files(undefined, override));
const edit = (path, from, to) => {
  assert.ok(example[path].includes(from), path + ': ' + from);
  return { [path]: example[path].replace(from, to) };
};

test('the example loads without a problem', () => {
  const m = M.build(files());
  assert.deepEqual(m.problems, []);
  assert.equal(m.blocked.size, 0);
  assert.deepEqual([m.scopes, m.suppliers, m.titles, m.people, m.types, m.highlights, m.moves, m.contracts, m.tenders, m.images].map((l) => l.length),
    [8, 3, 3, 3, 2, 2, 2, 4, 3, 1]);
  assert.equal(m.settings.organisation, 'Ministério Exemplo');
  assert.deepEqual({ ...m.settings.counters }, { 2025: 4, 2026: 1 });
  assert.equal(m.contract.get('1').value, 4500000);
  assert.equal(m.image.get('1').ext, 'png');
});

test('the scope tree is derived from the parents: paths of ids and of names, depth, children, leaves', () => {
  const m = M.build(files());
  const n = (id) => m.tree.get(id);
  assert.deepEqual(n('3'), { ancestors: ['1', '2'], depth: 2, children: [], inCycle: false, path: '/1/2/3/', namePath: '/DGA/Apps/Adobe', isLeaf: true });
  assert.deepEqual(n('1').children, ['2', '5']);
  assert.deepEqual(n('2').children, ['3', '4']);
  assert.equal(n('1').isLeaf, false);
  assert.equal(n('8').path, '/8/');
  assert.equal(n('8').depth, 0);
  assert.equal(n('7').namePath, '/DSCI/SOC "24x7"');
});

test('every reverse relation is derived', () => {
  const m = M.build(files());
  const r = m.refs;
  assert.deepEqual(r.contractsOfScope.list('3'), ['1', '3']);
  assert.deepEqual(r.contractsOfScope.list('2'), [], 'only direct members; a subtree is the work of a page');
  assert.deepEqual(r.tendersOfScope.list('4'), ['2']);
  assert.deepEqual(r.contractsOfSupplier.list('1'), ['1', '3']);
  assert.deepEqual(r.contractsOfManager.list('2'), ['2']);
  assert.deepEqual(r.tendersOfPerson.list('2'), ['1', '2', '3']);
  assert.deepEqual(r.tendersOfPerson.list('3'), ['1', '2']);
  assert.deepEqual(r.peopleOfTitle.list('1'), ['1']);
  assert.deepEqual(r.peopleOfTitle.list('3'), []);
  assert.deepEqual(r.tendersOfType.list('1'), ['1', '2']);
  assert.deepEqual(r.contractsOfTender.list('1'), ['1']);
  assert.deepEqual(r.inheritedBy.list('3'), ['1']);
  assert.deepEqual(r.lots.list('2'), ['3'], 'stored in tender 2');
  assert.deepEqual(r.lots.list('3'), ['2'], 'derived for tender 3');
  assert.deepEqual(r.journalOfTender.list('3').map((x) => [x.tender, x.entry.id]), [['2', '2']], 'the shared entry, stored in tender 2');
  assert.deepEqual(r.journalOfTender.list('2').map((x) => x.entry.id), ['2', '3']);
  assert.deepEqual(r.tendersOfEntry.get('2'), ['2', '3']);
});

test('the state of a contract: archived wins, a generated number or none is planned', () => {
  const m = M.build(files());
  assert.deepEqual(m.contracts.map((c) => [c.id, M.contractState(c)]), [['1', 'active'], ['2', 'planned'], ['3', 'archived'], ['4', 'planned']]);
  for (const [number, state] of [['', 'planned'], ['  ', 'planned'], ['CTR-2026-7', 'planned'], [' ctr-2026-001 ', 'planned'], ['ctr-26-001', 'active'], ['12/2026', 'active']]) {
    assert.equal(M.contractState({ number, archived: false }), state, number);
    assert.equal(M.contractState({ number, archived: true }), 'archived');
  }
});

test('a reference to something that does not exist is reported, kept as written and left out of the relations', () => {
  const cases = [
    [edit('contracts/2.toml', 'scope = "4"', 'scope = "99"'), 'contracts/2.toml scope names scope 99, which does not exist'],
    [edit('contracts/2.toml', 'supplier = "2"', 'supplier = "99"'), 'contracts/2.toml supplier names supplier 99, which does not exist'],
    [edit('contracts/2.toml', 'manager = "2"', 'manager = "99"'), 'contracts/2.toml manager names person 99, which does not exist'],
    [edit('contracts/2.toml', 'tender = "2"', 'tender = "99"'), 'contracts/2.toml tender names tender 99, which does not exist'],
    [edit('contracts/1.toml', 'inherits = ["3"]', 'inherits = ["3", "99"]'), 'contracts/1.toml inherits names contract 99, which does not exist'],
    [edit('tenders/2.toml', 'scope = "4"', 'scope = "99"'), 'tenders/2.toml scope names scope 99, which does not exist'],
    [edit('tenders/2.toml', 'tender_type = "1"', 'tender_type = "99"'), 'tenders/2.toml tender_type names type 99, which does not exist'],
    [edit('tenders/2.toml', 'focal_np = "2"', 'focal_np = "99"'), 'tenders/2.toml focal_np names person 99, which does not exist'],
    [edit('tenders/2.toml', 'lots = ["3"]', 'lots = ["3", "99"]'), 'tenders/2.toml lots names tender 99, which does not exist'],
    [edit('tenders/2.toml', 'also = ["3"]', 'also = ["3", "99"]'), 'tenders/2.toml journal[id 2].also names tender 99, which does not exist'],
    [edit('people.toml', 'title = "2"', 'title = "99"'), 'people.toml people[id 2].title names title 99, which does not exist'],
    [edit('scopes.toml', 'parent = "6"', 'parent = "99"'), 'scopes.toml scopes[id 7].parent names scope 99, which does not exist'],
    [edit('settings.toml', '3 = "viewer"', '99 = "viewer"'), 'settings.toml roles.99 names person 99, which does not exist'],
  ];
  for (const [override, message] of cases) {
    const m = withFiles(override);
    assert.deepEqual(warnings(m), [message]);
    assert.equal(m.blocked.size, 0, 'a missing reference does not block writing');
  }
  const m = withFiles(edit('contracts/2.toml', 'supplier = "2"', 'supplier = "99"'));
  assert.equal(m.contract.get('2').supplier, '99', 'kept, so a supplier that arrives later through the synchronised folder is found');
  assert.deepEqual(m.refs.contractsOfSupplier.list('99'), []);
  const s = withFiles(edit('scopes.toml', 'parent = "6"', 'parent = "99"'));
  assert.equal(s.tree.get('7').path, '/7/', 'a scope whose parent is missing is shown at the top level');
});

test('a removed file leaves references behind, which are reported', () => {
  const m = withFiles({ 'tenders/3.toml': null });
  assert.deepEqual(warnings(m), ['tenders/2.toml lots names tender 3, which does not exist', 'tenders/2.toml journal[id 2].also names tender 3, which does not exist']);
});

test('the author and the owner may be a person since deleted: read as nobody, without a warning', () => {
  const m = withFiles(Object.assign(edit('contracts/1.toml', 'owner = "2"', 'owner = "98"'),
    { 'contracts/1.toml': example['contracts/1.toml'].replace('owner = "2"', 'owner = "98"').replace('author = "1"', 'author = "97"') }));
  assert.deepEqual(m.problems, []);
});

test('a cycle of parents is reported and its scopes are shown at the top level', () => {
  const m = withFiles({ 'scopes.toml': 'schema = 1\n\n[[scopes]]\nid = "1"\nname = "A"\nparent = "2"\n\n[[scopes]]\nid = "2"\nname = "B"\nparent = "1"\n\n' +
    '[[scopes]]\nid = "3"\nname = "C"\nparent = "1"\n\n[[scopes]]\nid = "4"\nname = "D"\nparent = "4"\n' });
  assert.deepEqual(warnings(m).filter((w) => w.startsWith('scopes.toml')), ["scopes.toml parent scopes 1, 2 are each other's parents; they are shown at the top level",
    'scopes.toml parent scope 4 is its own parent; it is shown at the top level']);
  assert.deepEqual(['1', '2', '3', '4'].map((id) => [m.tree.get(id).path, m.tree.get(id).inCycle]), [['/1/', true], ['/2/', true], ['/1/3/', false], ['/4/', true]]);
  assert.deepEqual(m.tree.get('1').children, ['3']);
});

// A scope that names itself is not one of "each other's parents" (M9 audit): one, and several, said as they are.
// @relation(STO-0014, scope=function)
test('a scope that is its own parent is said so, alone and with others', () => {
  const scope = (id, parent) => '\n[[scopes]]\nid = "' + id + '"\nname = "S' + id + '"\nparent = "' + parent + '"\n';
  const said = (body) => warnings(withFiles({ 'scopes.toml': 'schema = 1\n' + body })).filter((w) => w.startsWith('scopes.toml'));
  assert.deepEqual(said(scope('5', '5')), ['scopes.toml parent scope 5 is its own parent; it is shown at the top level']);
  assert.deepEqual(said(scope('5', '5') + scope('6', '6')), ['scopes.toml parent scopes 5, 6 are each their own parent; they are shown at the top level']);
  assert.deepEqual(said(scope('5', '6') + scope('6', '5')), ["scopes.toml parent scopes 5, 6 are each other's parents; they are shown at the top level"]);
  assert.deepEqual(said(scope('5', '6') + scope('6', '7') + scope('7', '7')), ['scopes.toml parent scope 7 is its own parent; it is shown at the top level'],
    'what hangs under it is not in a cycle');
});

test('names that must be unique: suppliers, titles, people, procedure types, sibling scopes', () => {
  const cases = [
    [edit('suppliers.toml', 'name = "Outsystems, S.A."', 'name = " adobe  SYSTEMS ireland "'), 'suppliers.toml suppliers[id 2].name is the same as that of supplier 1'],
    [edit('suppliers.toml', 'name = "Outsystems, S.A."', 'name = "Segurança & Cª, Lda."'), 'suppliers.toml suppliers[id 3].name is the same as that of supplier 2'],
    [edit('suppliers.toml', 'name = "Outsystems, S.A."', 'name = "Segurança & Cª, Lda."'.normalize('NFD')), 'suppliers.toml suppliers[id 3].name is the same as that of supplier 2'],
    [edit('people.toml', 'name = "Eng."', 'name = "director"'), 'people.toml titles[id 2].name is the same as that of title 1'],
    [edit('people.toml', 'ref = "JPM"', 'ref = "csa"'), 'people.toml people[id 2].ref is the same as that of person 1'],
    [edit('tender-types.toml', 'code = "AD"', 'code = "CPUB"'), 'tender-types.toml types[id 2].code is the same as that of type 1'],
    [edit('scopes.toml', 'name = "Outsystems"', 'name = "adobe"'), 'scopes.toml scopes[id 4].name is the same as that of scope 3 under the same parent'],
    [edit('scopes.toml', 'name = "Comunicações"', 'name = "dsci"'), 'scopes.toml scopes[id 8].name is the same as that of scope 6 under the same parent'],
  ];
  for (const [override, message] of cases) assert.deepEqual(warnings(withFiles(override)), [message]);
  assert.deepEqual(warnings(withFiles(edit('scopes.toml', 'name = "Formação"', 'name = "Adobe"'))), [], 'the same name under different parents');
  assert.deepEqual(warnings(withFiles(edit('suppliers.toml', 'name = "Outsystems, S.A."', 'name = " "'))), ['suppliers.toml suppliers[id 2].name is blank'],
    'blank names are reported once, by their own rule');
});

test('the dates of a scope: between 1990 and 2100, the end not before the start', () => {
  const at = (from, to) => warnings(withFiles(edit('scopes.toml', from, to)));
  assert.deepEqual(at('ended = 2025-12-31', 'ended = 2021-02-28'), ['scopes.toml scopes[id 8].ended is before the start']);
  assert.deepEqual(at('ended = 2025-12-31', 'ended = 2021-03-01'), [], 'the same day');
  assert.deepEqual(at('started = 2021-03-01', 'started = 1989-12-31'), ['scopes.toml scopes[id 8].started is not between 1990 and 2100']);
  assert.deepEqual(at('started = 2021-03-01', 'started = 1990-01-01'), []);
  assert.deepEqual(at('ended = 2025-12-31', 'ended = 2101-01-01'), ['scopes.toml scopes[id 8].ended is not between 1990 and 2100']);
  assert.deepEqual(at('ended = 2025-12-31', 'ended = 2100-12-31'), []);
});

test('the rules of a contract', () => {
  const at = (path, from, to) => warnings(withFiles(edit(path, from, to)));
  const c1 = 'contracts/1.toml';
  assert.deepEqual(at(c1, 'ends_on = 2027-03-31', 'ends_on = 2025-03-31'), ['contracts/1.toml ends_on the contractual end is before the contractual start']);
  assert.deepEqual(at(c1, 'ends_on = 2027-03-31', 'ends_on = 2025-04-01'), [], 'the same day');
  assert.deepEqual(at('contracts/3.toml', 'real_ends_on = 2025-03-31', 'real_ends_on = 2022-03-31'), ['contracts/3.toml real_ends_on the real end is before the real start']);
  assert.deepEqual(at(c1, 'scope = "3"', 'scope = "2"'), ['contracts/1.toml scope is a scope with sub-scopes']);
  assert.deepEqual(at(c1, 'inherits = ["3"]', 'inherits = ["1", "3"]'), ["contracts/1.toml inherits a contract can't inherit from itself"]);
  assert.deepEqual(at(c1, 'value = "45000.00"', 'value = "-1.00"'), ["contracts/1.toml value can't be negative"]);
  // generated numbers (CTR-0010): one contract each, whatever the case and blanks, and the counter of their year past them
  assert.deepEqual(at('contracts/4.toml', 'number = "ctr-2025-004"', 'number = " CTR-2026-001 "'), ['contracts/4.toml number is also the number of contract 2']);
  assert.deepEqual(at('settings.toml', '2026 = 1', '2026 = 0'), ['settings.toml counters.2026 is 0, but contract 2 has the number ctr-2026-001, which could be given again']);
  assert.deepEqual(at('settings.toml', '2025 = 4\n', ''), ['settings.toml counters.2025 is missing, but contract 4 has the number ctr-2025-004, which could be given again']);
  assert.deepEqual(at('contracts/1.toml', 'number = "12/DGA/2025"', 'number = "ctr-2026-001x"'), [], 'not a generated number');
  // charges (CTR-0012): a key is a period, given once whatever its case
  assert.deepEqual(at(c1, 'key = "2026-Q2"', 'key = "2026-Q5"'), ['contracts/1.toml charges[key 2026-Q5] is not a period (YYYY, YYYY-Qn or YYYY-Mnn, with -e for effort)']);
  assert.deepEqual(at(c1, 'key = "2026-Q2"', 'key = "2026-m04-E"'), ['contracts/1.toml charges[key 2026-m04-E] is the same period as 2026-M04-e']);
  assert.deepEqual(at(c1, 'key = "2026-Q2"', 'key = "2026-M4"'), [], 'M4 is accepted as a month');
  assert.deepEqual(at(c1, 'plan = "4500.00"', 'plan = "-4500.00"'), [], 'a charge may be negative in the file; the form refuses it');
  // journal (CTR-0018, JTD-0002)
  assert.deepEqual(at(c1, 'description = "Arranque do contrato"', 'description = "  "'), ['contracts/1.toml journal[id 1].description is blank']);
  assert.deepEqual(at(c1, 'kind = "todo"\nowner = "2"', 'owner = "2"'), ['contracts/1.toml journal[id 2] is a note with an owner, a due date or a completion; only a todo has them']);
  assert.deepEqual(at(c1, 'from_state = "archived"', 'from_state = "gone"'), ['contracts/1.toml events[id 2].from_state is not a state: gone']);
  // ids of entries and events are unique among all the contracts
  assert.deepEqual(at('contracts/3.toml', 'id = "3"\nat', 'id = "2"\nat'), ['contracts/3.toml events[id 2] has the same id as one of contract 1']);
  assert.deepEqual(warnings(withFiles({ 'contracts/4.toml': example['contracts/4.toml'] + '\n[[journal]]\nid = "1"\ndate = 2026-01-01\ndescription = "x"\n' })),
    ['contracts/4.toml journal[id 1] has the same id as one of contract 1']);
});

test('the rules of a tender', () => {
  const at = (path, from, to) => warnings(withFiles(edit(path, from, to)));
  assert.deepEqual(at('tenders/2.toml', 'scope = "4"', 'scope = "1"'), ['tenders/2.toml scope is a scope with sub-scopes']);
  assert.deepEqual(at('tenders/2.toml', 'price_base = "100000.00"', 'price_base = "-0.01"'), ["tenders/2.toml price_base can't be negative"]);
  assert.deepEqual(at('tenders/2.toml', 'lots = ["3"]', 'lots = ["2", "3"]'), ["tenders/2.toml lots a tender can't be a lot of itself"]);
  assert.deepEqual(at('tenders/2.toml', 'also = ["3"]', 'also = ["2", "3"]'), ['tenders/2.toml journal[id 2].also names the tender of this file']);
  assert.deepEqual(at('tenders/2.toml', 'from_state = "lead"', 'from_state = "Lead"'), ['tenders/2.toml events[id 2].from_state is not a state: Lead']);
  assert.deepEqual(at('tender-types.toml', 'max_price = "20000.00"', 'max_price = "-1.00"'), ["tender-types.toml types[id 2].max_price can't be negative"]);
  // a pair of lots stored on both sides counts once
  const both = withFiles(edit('tenders/3.toml', 'focal_np = "2"', 'focal_np = "2"\nlots = ["2"]'));
  assert.deepEqual(both.problems, []);
  assert.deepEqual(both.refs.lots.list('2'), ['3']);
  // a shared entry found in two files (a move between files that was interrupted): the first is used
  const twice = withFiles({ 'tenders/3.toml': example['tenders/3.toml'] + '\n[[journal]]\nid = "2"\ndate = 2026-02-01\ndescription = "copy"\n' });
  assert.deepEqual(warnings(twice), ['tenders/3.toml journal[id 2] is also in tenders/2.toml; the copy in this file is ignored']);
  assert.deepEqual(twice.refs.journalOfTender.list('3').map((x) => x.entry.description), ['Requisitos enviados à UMC']);
  assert.equal(twice.tender.get('3').journal.length, 1, 'the record keeps what its file holds, so nothing is lost when it is saved');
  assert.deepEqual(warnings(withFiles({ 'tenders/3.toml': example['tenders/3.toml'] + '\n[[events]]\nid = "2"\nat = 2026-02-01T00:00:00Z\n' })),
    ['tenders/3.toml events[id 2] has the same id as one of tender 2']);
});

test('files that could not be read are reported and listed as blocked; the others load', () => {
  const m = withFiles({ 'suppliers.toml': 'schema = 1\n[[suppliers]]\nid = "1"\nname = "A"\ncolour = "red"\n', 'contracts/4.toml': 'schema = 1\nnumber = "unterminated\n',
    'contracts/12 (conflicted copy).toml': 'schema = 1\n' });
  assert.deepEqual([...m.blocked].sort(), ['contracts/12 (conflicted copy).toml', 'contracts/4.toml', 'suppliers.toml']);
  assert.equal(m.contract.has('4'), false);
  assert.equal(m.supplier.get('1').name, 'A', 'what could be read is shown');
  assert.ok(m.problems.some((p) => p.level === 'error' && p.file === 'contracts/4.toml'));
  assert.ok(warnings(m).includes('contracts/2.toml supplier names supplier 2, which does not exist'));
});

test('an empty folder is an empty model', () => {
  const m = M.build([]);
  assert.deepEqual(m.problems, []);
  assert.deepEqual(m.settings, M.emptySettings());
  assert.equal(m.contracts.length, 0);
  assert.equal(m.tree.size, 0);
});

test('every relation is stored on one side only: no field names its reverse', () => {
  const names = Object.values(io.SCHEMAS).flatMap((s) => (s.top || []).concat(...(s.arrays || []).map((a) => a.fields)).map((f) => f.name));
  for (const reverse of ['contracts', 'tenders', 'children', 'inherited_by', 'people', 'journal_of', 'path']) assert.ok(!names.includes(reverse), reverse);
});

/* ---------- Gate A and security review of M1 ---------- */

test('the days of the organisation are in its time zone, Lisbon unless settings.toml says otherwise (Gate A 4)', () => {
  assert.equal(M.build(files()).timeZone, 'Europe/Lisbon');
  assert.equal(withFiles(edit('settings.toml', 'time_zone = "Europe/Lisbon"', 'time_zone = "Atlantic/Azores"')).timeZone, 'Atlantic/Azores');
  assert.equal(withFiles(edit('settings.toml', 'time_zone = "Europe/Lisbon"\n', '')).timeZone, 'Europe/Lisbon');
  const bad = withFiles(edit('settings.toml', 'time_zone = "Europe/Lisbon"', 'time_zone = "Lisbon"'));
  assert.deepEqual(warnings(bad), ['settings.toml time_zone is not a time zone (such as Europe/Lisbon); Europe/Lisbon is used']);
  assert.equal(bad.timeZone, 'Europe/Lisbon');
});

test('a note that still points at an address of the ContractMgr server is reported (Gate A 5)', () => {
  for (const [from, to] of [['<p><img src="images/1.png" alt="Quadro"></p>', '<p><img src="/t/mne/contracts/images/12/" alt="x"></p>'],
    ['sobre [[tender:1|o concurso]]', 'sobre <a href="/t/mne/tenders/1/">o concurso</a>']]) {
    assert.deepEqual(warnings(withFiles(edit('contracts/1.toml', from, to))),
      ['contracts/1.toml journal[id 1].body points at an address of the ContractMgr server (/t/...); it opens nothing here']);
  }
  assert.deepEqual(warnings(withFiles(edit('tenders/2.toml', '<p>Comum aos dois lotes.</p>', "<p><a href='/t/x/'>x</a></p>"))),
    ['tenders/2.toml journal[id 2].body points at an address of the ContractMgr server (/t/...); it opens nothing here']);
  assert.deepEqual(warnings(withFiles(edit('tenders/2.toml', '<p>Comum aos dois lotes.</p>', "<p><a href='#/tenders/3'>x</a> /t/ as text</p>"))), []);
});

test('a chain of scopes as deep as a file can hold loads in linear time; past 32 levels it is cut (security review)', () => {
  const n = 30000;
  let text = 'schema = 1\n';
  for (let i = 1; i <= n; i++) text += '\n[[scopes]]\nid = "' + i + '"\nname = "s' + i + '"\n' + (i > 1 ? 'parent = "' + (i - 1) + '"\n' : '');
  const started = Date.now();
  const m = M.build([io.parseFile('scopes.toml', text)]);
  assert.ok(Date.now() - started < 3000, 'took ' + (Date.now() - started) + ' ms');
  assert.equal(m.tree.get('32').depth, 31);
  assert.equal(m.tree.get('33').depth, 0, 'cut: shown at the top level');
  assert.equal(m.tree.get('34').path, '/33/34/');
  assert.equal(Math.max(...[...m.tree.values()].map((x) => x.depth)), 31);
  assert.deepEqual(warnings(m), ['scopes.toml parent ' + Math.floor(n / 32) + ' scopes are more than 32 levels deep (33, 65, 97, ...); they are shown at the top level']);
});

// The model reports two names as the same exactly when the services refuse them (SCP-0012, CTR-0008): PostgreSQL's
// upper() of the names in composed Unicode with blanks collapsed, as the original's iexact compares them.
test('duplicate names: the same rule as the services (PostgreSQL upper, composed, blanks collapsed)', () => {
  const io = require('../app/js/toml-io.js');
  const M = require('../app/js/model.js');
  const suppliers = (...names) => M.build([io.parseFile('suppliers.toml', 'schema = 1\n' + names.map((n, i) => `[[suppliers]]\nid = "${i + 1}"\nname = ${JSON.stringify(n)}\n`).join(''))])
    .problems.filter((p) => /is the same as/.test(p.message)).length;
  assert.equal(suppliers('ΟΔΟΣ', 'οδοσ'), 1); // upper() makes both ΟΔΟΣ; JavaScript's lower case would not
  assert.equal(suppliers('\u212a', 'k'), 1); // composed Unicode turns the Kelvin sign into K, as the original stores it
  assert.equal(suppliers('\ufb01', 'FI'), 0); // upper() keeps the ligature; JavaScript's upper case would make it FI
  assert.equal(suppliers(' Acme ', 'acme'), 1);
  assert.equal(suppliers('Formação', 'Formac\u0327a\u0303o'), 1);
  assert.equal(suppliers('ß', 'SS'), 0);
});

// A lot pair stored in both files counts once (TND-0013); found while writing the tender services of M4b.
test('lots: a pair stored in both tenders\' files is listed once', () => {
  const io = require('../app/js/toml-io.js');
  const M = require('../app/js/model.js');
  const m = M.build([io.parseFile('tenders/1.toml', 'schema = 1\nstate = "lead"\nlots = ["2"]\n'),
    io.parseFile('tenders/2.toml', 'schema = 1\nstate = "lead"\nlots = ["1"]\n')]);
  assert.deepEqual(m.refs.lots.list('1'), ['2']);
  assert.deepEqual(m.refs.lots.list('2'), ['1']);
});

// A generated number with the digits of another script is generated, as Python's \d reads it (CTR-0010).
test('generated numbers: any script\'s decimal digits; the counter of the year is found by its ASCII key', () => {
  const io = require('../app/js/toml-io.js');
  const M = require('../app/js/model.js');
  assert.deepEqual(M.generated(' CTR-٢٠٢٦-٠٠٧ '), { year: 2026, seq: 7 });
  assert.equal(M.generated('ctr-26-001'), null);
  assert.equal(M.generated('ctr-2026-²'), null); // a superscript is a digit to isdigit, not to \d
  assert.equal(M.contractState({ number: 'ctr-٢٠٢٦-٠٠٧', archived: false }), 'planned');
  const m = M.build([io.parseFile('settings.toml', 'schema = 1\n[counters]\n2026 = 7\n'), io.parseFile('contracts/1.toml', 'schema = 1\nnumber = "ctr-٢٠٢٦-٠٠٧"\n')]);
  assert.deepEqual(m.problems, []);
});
