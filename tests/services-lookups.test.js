// Suppliers, people, titles and procedure types against the border conditions of the original's tests
// (contracts/tests: test_lookups, test_titles, test_delete_blockers, test_people_grid, test_unicode; the rules of
// tenders/forms.py and tenders/services.py), over a folder in memory, with each role.
// @relation(CTR-0008, scope=file)
// @relation(CTR-0023, scope=file)
// @relation(CTR-0025, scope=file)
// @relation(CTR-0027, scope=file)
// @relation(TND-0002, scope=file)
// @relation(STO-0007, scope=file)
// @relation(STO-0021, scope=file)
// @relation(STO-0022, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');
const L = require('../app/js/services/lookups.js');

const ADMIN = { person: 'p-admin', role: 'admin' };
const EDITOR = { person: 'p-editor', role: 'editor' };
const VIEWER = { person: 'p-viewer', role: 'viewer' };
const NFC = 'Formação';
const NFD = NFC.normalize('NFD');

// Acme, CSA and two titles; contracts and tenders written as files.
async function world(extra = {}) {
  let t = Date.UTC(2026, 0, 1);
  const files = Object.assign({
    'suppliers.toml': 'schema = 1\n[[suppliers]]\nid = "s1"\nname = "Acme"\n',
    'people.toml': 'schema = 1\n[[titles]]\nid = "t1"\nname = "Director"\n[[titles]]\nid = "t2"\nname = "Eng."\n' +
      '[[people]]\nid = "p1"\nref = "CSA"\nname = "Carlos"\n',
    'tender-types.toml': 'schema = 1\n[[types]]\nid = "y1"\ncode = "cPub"\ndescription = "Public tender"\n',
  }, extra);
  const repo = new Repo(new MemoryStorage(files), { now: () => (t += 1000) });
  await repo.load();
  return repo;
}
const refused = (name, re) => (e) => e.name === name && (!re || re.test(e.message));
const names = (list, key = 'name') => list.map((r) => r[key]).sort();

// ---- suppliers

test('suppliers: created with blanks tidied, unique ignoring case and blanks, empty and too long refused', async () => {
  const repo = await world();
  const s = await L.save_supplier(repo, EDITOR, null, { name: '  New   Co ', group: ' DSCI ' });
  assert.deepEqual([s.name, s.group], ['New Co', 'DSCI']);
  assert.match(s.id, /^n[0-9a-z]{14}$/);
  for (const name of ['acme', 'ACME', '  Acme  ', 'acme ', 'Ac\u00a0me'.replace('\u00a0', '')]) {
    await assert.rejects(L.save_supplier(repo, EDITOR, null, { name }), (e) => e.name === 'FormError' &&
      e.errors.name[0] === `There is already a supplier called '${name.trim()}'.`);
  }
  for (const name of ['', '   ', undefined, null]) {
    await assert.rejects(L.save_supplier(repo, EDITOR, null, { name }), (e) => e.errors.name[0] === 'Este campo é obrigatório.');
  }
  await assert.rejects(L.save_supplier(repo, EDITOR, null, { name: 'x'.repeat(201) }), (e) => e.errors.name[0] === 'Garanta que este valor tenha no máximo 200 caracteres (tem 201).');
  await assert.rejects(L.save_supplier(repo, EDITOR, null, { name: 'ok', group: 'g'.repeat(101) }), (e) => e.errors.group[0] === 'Garanta que este valor tenha no máximo 100 caracteres (tem 101).');
  await assert.rejects(L.save_supplier(repo, EDITOR, null, { name: 'a\u0000b' }), (e) => e.errors.name[0] === 'Não são permitidos caracteres nulos.');
  assert.equal((await L.save_supplier(repo, EDITOR, null, { name: 'x'.repeat(200) })).name.length, 200);
  assert.deepEqual(names(repo.model.suppliers), ['Acme', 'New Co', 'x'.repeat(200)]);
  // decomposed is stored composed and clashes with the composed form
  await L.save_supplier(repo, EDITOR, null, { name: NFD });
  assert.ok(repo.model.suppliers.some((x) => x.name === NFC));
  await assert.rejects(L.save_supplier(repo, EDITOR, null, { name: NFC }), refused('FormError', /already a supplier/));
  // markup is kept as text, for the page to escape
  assert.equal((await L.save_supplier(repo, EDITOR, null, { name: '<b>x</b>' })).name, '<b>x</b>');
});

test('suppliers: renamed, also to itself in another case, not to another; a missing one is refused', async () => {
  const repo = await world();
  assert.equal((await L.save_supplier(repo, EDITOR, 's1', { name: 'ACME' })).name, 'ACME');
  const zed = await L.save_supplier(repo, EDITOR, null, { name: 'Zed' });
  await assert.rejects(L.save_supplier(repo, EDITOR, zed.id, { name: 'acme' }), refused('FormError', /^There is already a supplier called 'acme'\.$/));
  await assert.rejects(L.save_supplier(repo, EDITOR, 'gone', { name: 'x' }), refused('NotFound', /^That supplier no longer exists\.$/));
  await assert.rejects(L.save_supplier(repo, EDITOR, '__proto__', { name: 'x' }), refused('NotFound'));
  await assert.rejects(L.save_supplier(repo, EDITOR, 12, { name: 'x' }), refused('NotFound'));
  // a field named like a property of every object is no field
  assert.equal((await L.save_supplier(repo, EDITOR, null, Object.assign(Object.create({ name: 'inherited' }), { name: 'Own' }))).name, 'Own');
  await assert.rejects(L.save_supplier(repo, EDITOR, null, Object.create({ name: 'inherited' })), (e) => e.errors.name[0] === 'Este campo é obrigatório.');
});

test('suppliers: deleted only when unused, by an administrator; the refusal pluralises and names the contracts', async () => {
  const repo = await world({ 'contracts/c1.toml': 'schema = 1\nnumber = "1/1"\nsupplier = "s1"\n' });
  await assert.rejects(L.delete_supplier(repo, ADMIN, 's1'), (e) => e.name === 'ContractsError' &&
    e.message === "'Acme' is used by 1 contract, so it can't be deleted." && e.blockers.map((c) => c.id).join() === 'c1');
  await repo.storage.write('contracts/c2.toml', 'schema = 1\nnumber = "2/1"\nsupplier = "s1"\n');
  await repo.refresh();
  await assert.rejects(L.delete_supplier(repo, ADMIN, 's1'), refused('ContractsError', /is used by 2 contracts, so/));
  const free = await L.save_supplier(repo, EDITOR, null, { name: 'Free' });
  for (const actor of [EDITOR, VIEWER, null]) await assert.rejects(L.delete_supplier(repo, actor, free.id), refused('Forbidden', /^Only an administrator can do this\.$/));
  await L.delete_supplier(repo, ADMIN, free.id);
  assert.deepEqual(names(repo.model.suppliers), ['Acme']);
  await assert.rejects(L.delete_supplier(repo, ADMIN, free.id), refused('NotFound'));
});

// ---- people

test('people: all fields, only the reference required, unique ignoring case and blanks, a title of the folder or none', async () => {
  const repo = await world();
  const p = await L.save_person(repo, EDITOR, null, { ref: 'ABP', name: 'Angela', title: 't1', organisation: 'UMC', role: 'cd' });
  assert.deepEqual([p.ref, p.name, p.title, p.organisation, p.role], ['ABP', 'Angela', 't1', 'UMC', 'cd']);
  const x = await L.save_person(repo, EDITOR, null, { ref: 'XYZ' });
  assert.deepEqual([x.name, x.title, x.organisation], ['', null, '']);
  for (const ref of ['csa', 'CSA', ' csa ']) {
    await assert.rejects(L.save_person(repo, EDITOR, null, { ref }), (e) => e.errors.ref[0] === `There is already a person with the reference '${ref.trim()}'.`);
  }
  for (const ref of ['', '   ']) await assert.rejects(L.save_person(repo, EDITOR, null, { ref }), (e) => e.errors.ref[0] === 'Este campo é obrigatório.');
  for (const title of ['other-folders', 'abc', '-1', 7, '__proto__']) {
    await assert.rejects(L.save_person(repo, EDITOR, null, { ref: 'NEW', title }), (e) => e.errors.title[0] === 'Selecione uma opção válida. Esse valor não se encontra opções disponíveis.', String(title));
  }
  assert.equal((await L.save_person(repo, EDITOR, null, { ref: 'NEW', title: '' })).title, null);
  await assert.rejects(L.save_person(repo, EDITOR, null, { ref: 'r'.repeat(31), name: 'n'.repeat(201), organisation: 'o'.repeat(101), role: 'x'.repeat(101) }),
    (e) => Object.keys(e.errors).join() === 'ref,name,organisation,role');
  const edited = await L.save_person(repo, EDITOR, 'p1', { ref: 'CSA', name: 'Carlos Silva', role: 'dg' });
  assert.deepEqual([edited.name, edited.role], ['Carlos Silva', 'dg']);
  await L.save_person(repo, EDITOR, null, { ref: NFD });
  await assert.rejects(L.save_person(repo, EDITOR, null, { ref: NFC }), (e) => /already a person/.test(e.errors.ref[0]));
  for (const actor of [VIEWER, null, { role: 'toString' }]) await assert.rejects(L.save_person(repo, actor, null, { ref: 'V' }), refused('Forbidden', /^Only an editor or an administrator can do this\.$/));
});

test('people: deleted only when unused: a manager, a focal point (every tender named, sorted), a role in the folder', async () => {
  const repo = await world({
    'contracts/c1.toml': 'schema = 1\nnumber = "1/2024"\naka = "C"\nmanager = "p1"\n',
    'tenders/t2.toml': 'schema = 1\nstate = "lead"\naka = "Second"\nfocal_umc = "foc"\nfocal_np = "foc"\n',
    'tenders/t1.toml': 'schema = 1\nstate = "lead"\naka = "<b>Big</b>"\nfocal_np = "foc"\n',
    'settings.toml': 'schema = 1\n[roles]\nboss = "admin"\n',
  });
  await L.save_person(repo, ADMIN, null, { ref: 'FOC', name: 'Focal' }).then((p) => p);
  // the focal person must have the id the tenders name: written by hand
  const people = repo.storage.files['people.toml'].text + '\n[[people]]\nid = "foc"\nref = "FOC2"\nname = "Focal"\n\n[[people]]\nid = "boss"\nref = "BOSS"\n\n[[people]]\nid = "free"\nref = "FRE"\n';
  await repo.storage.write('people.toml', people);
  await repo.refresh();
  await assert.rejects(L.delete_person(repo, ADMIN, 'p1'), (e) => e.message === "'CSA - Carlos' is used by 1 contract, so it can't be deleted." && e.blockers[0].id === 'c1');
  await assert.rejects(L.delete_person(repo, ADMIN, 'foc'), (e) => e.message === "'FOC2 - Focal' is still in use elsewhere, so it can't be deleted." &&
    e.blockers.map((t) => t.id).join() === 't1,t2');
  await assert.rejects(L.delete_person(repo, ADMIN, 'boss'), refused('ContractsError', /^'BOSS' has the role admin in this folder, so it can't be deleted\./));
  await assert.rejects(L.delete_person(repo, EDITOR, 'free'), refused('Forbidden'));
  await L.delete_person(repo, ADMIN, 'free');
  assert.equal(repo.model.person.has('free'), false);
  // once the blocker changes, the person can go
  await repo.storage.write('tenders/t1.toml', 'schema = 1\nstate = "lead"\n');
  await repo.storage.write('tenders/t2.toml', 'schema = 1\nstate = "lead"\n');
  await repo.refresh();
  await L.delete_person(repo, ADMIN, 'foc');
  assert.equal(repo.model.person.has('foc'), false);
});

// ---- titles

test('titles: created, blank and too long refused, unique ignoring case and blanks, renamed and people follow', async () => {
  const repo = await world();
  assert.equal((await L.save_title(repo, EDITOR, null, { name: '  Dr.  ' })).name, 'Dr.');
  for (const name of ['', '   ']) await assert.rejects(L.save_title(repo, EDITOR, null, { name }), (e) => e.errors.name[0] === 'Este campo é obrigatório.');
  for (const name of ['director', ' DIRECTOR ', 'Director']) await assert.rejects(L.save_title(repo, EDITOR, null, { name }), (e) => /^There is already a title '/.test(e.errors.name[0]));
  await assert.rejects(L.save_title(repo, EDITOR, null, { name: 'x'.repeat(51) }), (e) => e.errors.name[0] === 'Garanta que este valor tenha no máximo 50 caracteres (tem 51).');
  await L.save_title(repo, EDITOR, null, { name: 'x'.repeat(50) });
  await L.save_person(repo, EDITOR, 'p1', { ref: 'CSA', title: 't1' });
  await L.save_title(repo, EDITOR, 't1', { name: 'Chief' });
  assert.equal(repo.model.title.get(repo.model.person.get('p1').title).name, 'Chief');
  await assert.rejects(L.save_title(repo, EDITOR, 't1', { name: 'eng.' }), refused('FormError', /^There is already a title 'eng\.'\.$/));
  assert.equal((await L.save_title(repo, EDITOR, 't1', { name: 'CHIEF' })).name, 'CHIEF');
  await assert.rejects(L.save_title(repo, VIEWER, null, { name: 'x' }), refused('Forbidden'));
  await assert.rejects(L.save_title(repo, EDITOR, 'gone', { name: 'x' }), refused('NotFound', /^That title no longer exists\.$/));
  // people.toml holds both lists: the people are written unchanged
  assert.equal(repo.model.person.get('p1').ref, 'CSA');
});

test('titles: deleted only when nobody holds one, by an administrator; a second delete is refused', async () => {
  const repo = await world();
  await assert.rejects(L.delete_title(repo, EDITOR, 't2'), refused('Forbidden'));
  await L.delete_title(repo, ADMIN, 't2');
  assert.deepEqual(names(repo.model.titles), ['Director']);
  await assert.rejects(L.delete_title(repo, ADMIN, 't2'), refused('NotFound'));
  const a = await L.save_person(repo, EDITOR, null, { ref: 'A', title: 't1' });
  await assert.rejects(L.delete_title(repo, ADMIN, 't1'), (e) => e.message === "'Director' is held by 1 person, so it can't be deleted." && e.blockers[0].id === a.id);
  await L.save_person(repo, EDITOR, null, { ref: 'B', title: 't1' });
  await assert.rejects(L.delete_title(repo, ADMIN, 't1'), (e) => /held by 2 people/.test(e.message) && e.blockers.length === 2);
  await L.set_person_field(repo, EDITOR, 'title', { [a.id]: '', [repo.model.people.find((p) => p.ref === 'B').id]: ' ' });
  await L.delete_title(repo, ADMIN, 't1');
  assert.deepEqual(repo.model.titles, []);
});

// ---- the people grid (CTR-0025, test_people_grid)

async function grid() {
  const repo = await world({
    'people.toml': 'schema = 1\n' + ['Old', 'Dir', 'T', 'New'].map((n, i) => `[[titles]]\nid = "t${i}"\nname = "${n}"\n`).join('') +
      ['AAA', 'BBB', 'CCC'].map((r, i) => `[[people]]\nid = "${'abc'[i]}"\nref = "${r}"\nname = "${'Ann Bob Cy'.split(' ')[i]}"\ntitle = "t0"\n`).join(''),
  });
  const title = (id) => (repo.model.person.get(id).title ? repo.model.title.get(repo.model.person.get(id).title).name : null);
  return { repo, title, value: (id, f) => repo.model.person.get(id)[f] };
}

test('grid: one value on several people, values per person, one cell, a blank title clears it, a title found by its name', async () => {
  const { repo, title, value } = await grid();
  const changed = await L.set_person_field(repo, EDITOR, 'title', { a: 'Dir', b: 'Dir', c: 'Dir' });
  assert.deepEqual(changed.map((p) => p.id), ['a', 'b', 'c']);
  assert.deepEqual(['a', 'b', 'c'].map(title), ['Dir', 'Dir', 'Dir']);
  await L.set_person_field(repo, EDITOR, 'name', { a: 'X', b: 'Y' });
  assert.deepEqual([value('a', 'name'), value('b', 'name')], ['X', 'Y']);
  await L.set_person_field(repo, EDITOR, 'role', { a: 'Boss' });
  assert.equal(value('a', 'role'), 'Boss');
  assert.equal(title('a'), 'Dir'); // other fields leave the title alone
  await L.set_person_field(repo, EDITOR, 'title', { a: '  ' });
  assert.equal(title('a'), null);
  await L.set_person_field(repo, EDITOR, 'title', { a: '  dIr ' });
  assert.equal(title('a'), 'Dir');
  assert.deepEqual((await L.set_person_field(repo, EDITOR, 'title', { b: 'T', a: 't' })).map((p) => p.id), ['a', 'b']);
  await L.set_person_field(repo, EDITOR, 'title', { a: 'Dir' });
  await L.set_person_field(repo, EDITOR, 'title', { a: 'Dir' }); // the same twice is harmless
  assert.equal(title('a'), 'Dir');
});

test('grid: every refusal changes nothing (unknown title, blank or taken reference, too long, unknown field, a stale id)', async () => {
  const { repo, title, value } = await grid();
  const before = repo.storage.files['people.toml'].text;
  const cases = [
    ['title', { a: 'Dir', b: 'Nobody' }, /^BBB: There is no title 'Nobody'\. Add it on the Titles page first\.$/],
    ['ref', { a: '  ', b: 'NEW' }, /^AAA: Este campo é obrigatório\.$/],
    ['ref', { a: 'SAME', b: 'SAME' }, /^BBB: There is already a person with the reference 'SAME'\.$/],
    ['ref', { a: 'bbb' }, /already/],
    ['ref', { a: 'ZZZ', b: 'ccc' }, /^BBB: There is already a person with the reference 'ccc'\.$/],
    ['role', { a: 'x'.repeat(101) }, /^AAA: Garanta que este valor tenha no máximo 100 caracteres \(tem 101\)\.$/],
    ['title', { a: 'New', gone: 'New' }, /^A person no longer exists; reload the page and try again\.$/],
    ['title', { a: 'New', __proto__: { x: 1 }, constructor: 'New' }, /no longer exists/],
    ['title', {}, /^Nothing to change\.$/], ['title', null, /^Nothing to change\.$/], ['title', [], /^Nothing to change\.$/],
  ];
  for (const f of ['tenant', 'legacy_path', 'id', '', 'constructor']) cases.push([f, { a: 'x' }, new RegExp(`^'${f}' is not a field of a person\\.$`)]);
  for (const [f, values, re] of cases) await assert.rejects(L.set_person_field(repo, EDITOR, f, values), refused('ContractsError', re), f + ' ' + JSON.stringify(values));
  const many = Object.fromEntries(Array.from({ length: L.MAX_BATCH + 1 }, (_, i) => ['p' + i, 'x']));
  await assert.rejects(L.set_person_field(repo, EDITOR, 'role', many), refused('ContractsError', /^At most 500 people can be changed at once\.$/));
  assert.equal(repo.storage.files['people.toml'].text, before);
  assert.deepEqual([title('a'), value('a', 'ref'), value('b', 'ref')], ['Old', 'AAA', 'BBB']);
  // the limits themselves are accepted, and a reference may be "changed" into its own value
  await L.set_person_field(repo, EDITOR, 'role', { a: 'x'.repeat(100) });
  await L.set_person_field(repo, EDITOR, 'ref', { a: 'AAA' });
  for (const actor of [VIEWER, null]) await assert.rejects(L.set_person_field(repo, actor, 'role', { a: 'x' }), refused('Forbidden'));
  await L.set_person_field(repo, ADMIN, 'role', { a: 'by admin' });
});

// ---- procedure types (TND-0002)

test('types: an administrator creates and edits them; code unique ignoring case; numbers, money and offsets checked', async () => {
  const repo = await world();
  for (const actor of [EDITOR, VIEWER]) {
    await assert.rejects(L.save_type(repo, actor, null, { code: 'x' }), refused('Forbidden', /^Only an administrator can do this\.$/));
    await assert.rejects(L.delete_type(repo, actor, 'y1'), refused('Forbidden'));
  }
  const t = await L.save_type(repo, ADMIN, null, {
    code: ' aDir ', description: 'Direct award', max_price: '20.000,00 €', min_entities: '1', days_go_to_ismn: ' 30 ', days_prep_to_done: '',
    days_total: '120.0', months: '+3', phase_offsets: { go: '0', start: '10', contr: '45', handover: '', bogus: '7' },
  });
  assert.deepEqual([t.code, t.description, t.max_price, t.min_entities, t.days_go_to_ismn, t.days_prep_to_done, t.days_total, t.months],
    ['aDir', 'Direct award', 2000000, 1, 30, null, 120, 3]);
  assert.deepEqual(t.phase_offsets, { go: 0, start: 10, contr: 45 });
  await assert.rejects(L.save_type(repo, ADMIN, null, { code: 'CPUB' }), (e) => e.errors.code[0] === "There is already a type with the code 'CPUB'.");
  assert.equal((await L.save_type(repo, ADMIN, 'y1', { code: 'CPUB', description: '' })).code, 'CPUB');
  const bad = await L.save_type(repo, ADMIN, null, {
    code: '', max_price: '-5', min_entities: '-1', days_go_to_ismn: '32768', days_total: 'ten', months: ' ', phase_offsets: { go: '-1', start: '1.5' },
  }).catch((e) => e);
  assert.deepEqual(bad.errors, {
    code: ['Este campo é obrigatório.'], max_price: ["The value can't be negative."], min_entities: ['Garanta que este valor seja maior ou igual a 0.'],
    days_go_to_ismn: ['Garanta que este valor seja menor ou igual a 32767.'], days_total: ['Introduza um número inteiro.'], months: ['Introduza um número inteiro.'],
    offset_go: ['Garanta que este valor seja maior ou igual a 0.'], offset_start: ['Introduza um número inteiro.'],
  });
  const money = await L.save_type(repo, ADMIN, null, { code: 'm', max_price: '1,234' }).catch((e) => e);
  assert.deepEqual(money.errors, { max_price: ['At most two decimals.'] });
  assert.equal((await L.save_type(repo, ADMIN, null, { code: 'zero', max_price: '0', months: '0', phase_offsets: { go: '2147483647' } })).max_price, 0);
  await assert.rejects(L.save_type(repo, ADMIN, null, { code: 'big', phase_offsets: { go: '2147483648' } }), (e) => /menor ou igual a 2147483647/.test(e.errors.offset_go[0]));
  await assert.rejects(L.save_type(repo, ADMIN, null, { code: 'c'.repeat(31) }), (e) => /no máximo 30 caracteres/.test(e.errors.code[0]));
  assert.equal((await L.save_type(repo, ADMIN, null, { code: '٣x', min_entities: '٣' })).min_entities, 3); // Python's int() reads any digits
});

test('types: deleted only when no tender uses one', async () => {
  const repo = await world({ 'tenders/1.toml': 'schema = 1\nstate = "lead"\ntender_type = "y1"\n' });
  await assert.rejects(L.delete_type(repo, ADMIN, 'y1'), (e) => e.name === 'TendersError' && e.message === "'cPub - Public tender' is used by 1 tender, so it can't be deleted.");
  const t = await L.save_type(repo, ADMIN, null, { code: 'free' });
  await L.delete_type(repo, ADMIN, t.id);
  assert.equal(repo.model.type.has(t.id), false);
  await assert.rejects(L.delete_type(repo, ADMIN, t.id), refused('NotFound', /^That procedure type no longer exists\.$/));
});

test('a file changed outside or written by hand with an error: nothing is written', async () => {
  const repo = await world();
  await repo.storage.write('people.toml', repo.storage.files['people.toml'].text.replace('Carlos', 'Carla'));
  await assert.rejects(L.save_title(repo, EDITOR, null, { name: 'New' }), (e) => e.code === 'conflict');
  assert.doesNotMatch(repo.storage.files['people.toml'].text, /New/);
  const broken = await world({ 'suppliers.toml': 'schema = 1\n[[suppliers]]\nid = "s1"\nname = "Acme"\nextra = 1\n' });
  await assert.rejects(L.save_supplier(broken, EDITOR, null, { name: 'New' }), (e) => e.code === 'blocked');
});

// ---- security review of M4a

test('deletes are refused while a contract or tender file can\'t be read: it may use the record', async () => {
  const bad = { 'contracts/c1.toml': 'bad =', 'contracts/c2 (conflicted copy).toml': 'schema = 1\n' };
  let repo = await world(bad);
  const before = repo.storage.files['suppliers.toml'].text;
  await assert.rejects(L.delete_supplier(repo, ADMIN, 's1'), (e) => e.name === 'Unreadable' &&
    /contracts\/c1\.toml/.test(e.message) && /contracts\/c2 \(conflicted copy\)\.toml/.test(e.message) && /'Acme'/.test(e.message));
  assert.equal(repo.storage.files['suppliers.toml'].text, before);
  await assert.rejects(L.delete_person(repo, ADMIN, 'p1'), refused('Unreadable'));
  // a tender that can't be read blocks a person and a type, not a supplier
  repo = await world({ 'tenders/t1.toml': 'schema = 99\n' });
  await assert.rejects(L.delete_type(repo, ADMIN, 'y1'), refused('Unreadable', /tenders\/t1\.toml/));
  await assert.rejects(L.delete_person(repo, ADMIN, 'p1'), refused('Unreadable'));
  await L.delete_supplier(repo, ADMIN, 's1');
  // a title is in people.toml itself: no other file matters
  repo = await world(bad);
  await L.delete_title(repo, ADMIN, 't2');
  assert.ok(!repo.model.title.has('t2'));
});

test('grid: 500 people changed at once in a folder of 20 000 takes well under a second', async () => {
  let text = 'schema = 1\n';
  for (let i = 0; i < 20000; i++) text += `[[people]]\nid = "p${i}"\nref = "R${i}"\n`;
  const repo = await world({ 'people.toml': text });
  const values = {};
  for (let i = 0; i < 500; i++) values['p' + i] = 'X' + i;
  const t0 = Date.now();
  await L.set_person_field(repo, EDITOR, 'ref', values);
  const ms = Date.now() - t0;
  assert.equal(repo.model.person.get('p499').ref, 'X499');
  assert.ok(ms < 1500, ms + ' ms');
  // a reference taken by a later one in the same batch, and one swapped in, still refused / allowed as before
  await assert.rejects(L.set_person_field(repo, EDITOR, 'ref', { p1: 'R600', p2: 'r600' }), refused('ContractsError', /r600|R600/));
});

// M9 audit (F12): "whatever its state" — an archived contract, and a planned one (no number, or a generated one), each
// alone, still keeps its manager from being deleted; nothing is written
// @relation(CTR-0022, scope=function)
test('people: a manager of only an archived or only a planned contract can\'t be deleted either', async () => {
  for (const [label, contract] of [['archived', 'number = "1/2024"\narchived = true\n'], ['planned, no number', ''],
    ['planned, generated number', 'number = "ctr-2026-001"\n']]) {
    const repo = await world({ 'contracts/c1.toml': 'schema = 1\naka = "C"\nmanager = "p1"\n' + contract });
    const before = repo.storage.files['people.toml'].text;
    assert.equal(repo.model.contract.has('c1'), true, label);
    await assert.rejects(L.delete_person(repo, ADMIN, 'p1'), (e) => e.message === "'CSA - Carlos' is used by 1 contract, so it can't be deleted." &&
      e.blockers[0].id === 'c1', label);
    assert.equal(repo.storage.files['people.toml'].text, before, label);
  }
});

// ---- "Overwrite" (the shell runs the service again with every save forced) and the records others added

// @relation(STO-0044, scope=function)
test('Overwrite never loses a record added elsewhere to the same file: people, suppliers, types', async () => {
  const { Repo } = require('../app/js/repo.js');
  const cases = [
    ['suppliers.toml', (r, name) => L.save_supplier(r, EDITOR, null, { name })],
    ['people.toml', (r, name) => L.save_title(r, EDITOR, null, { name })],
    ['tender-types.toml', (r, name) => L.save_type(r, ADMIN, null, { code: name })]
  ];
  for (const [file, add] of cases) {
    const here = await world(), there = new Repo(here.storage);
    await there.load();
    await add(there, 'Theirs');
    const forcing = Object.create(here);
    forcing.save = (c, o) => here.save(c, Object.assign({}, o, { force: true }));
    forcing.refresh = (o) => here.refresh(o);
    await add(forcing, 'Mine').catch((e) => assert.equal(e.code + e.overwrite, 'conflictfalse', file));
    assert.match(here.storage.files[file].text, /Theirs/, file);
    await here.refresh();
    await add(here, 'Mine');
    assert.match(here.storage.files[file].text, /Theirs[\s\S]*Mine|Mine[\s\S]*Theirs/, file);
  }
});
