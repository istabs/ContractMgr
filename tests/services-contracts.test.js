'use strict';
// The contract services (services/contracts.js) against the border conditions of the original's contracts/tests
// (test_numbers, test_events, test_journal, test_journal_notes, test_budgeting's views and the form), over a folder in
// memory.
// @relation(CTR-0004, scope=file)
// @relation(CTR-0005, scope=file)
// @relation(CTR-0006, scope=file)
// @relation(CTR-0010, scope=file)
// @relation(CTR-0014, scope=file)
// @relation(CTR-0015, scope=file)
// @relation(CTR-0016, scope=file)
// @relation(CTR-0017, scope=file)
// @relation(CTR-0018, scope=file)
// @relation(CTR-0021, scope=file)
// @relation(CTR-0028, scope=file)
// @relation(JTD-0002, scope=file)
// @relation(JTD-0003, scope=file)
// @relation(JTD-0004, scope=file)
// @relation(JTD-0009, scope=file)
// @relation(JRN-0001, scope=file)
// @relation(JRN-0005, scope=file)
// @relation(JRN-0006, scope=file)
// @relation(STO-0020, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');
const S = require('../app/js/services/contracts.js');

const ADMIN = { person: 'p1', role: 'admin' };
const EDITOR = { person: 'p2', role: 'editor' };
const VIEWER = { person: 'p3', role: 'viewer' };
const NOBODY = { person: null, role: 'editor' };

// Two scopes (DGA with the leaf Apps), a supplier, three people; the clock starts on 2026-06-15 at 10:00 UTC (11:00
// in Lisbon) and moves one second per call.
async function world(extra = {}) {
  let t = Date.UTC(2026, 5, 15, 10);
  const repo = new Repo(new MemoryStorage(Object.assign({
    'scopes.toml': 'schema = 1\n[[scopes]]\nid = "1"\nname = "DGA"\n[[scopes]]\nid = "2"\nname = "Apps"\nparent = "1"\n',
    'suppliers.toml': 'schema = 1\n[[suppliers]]\nid = "s1"\nname = "Acme"\n',
    'people.toml': 'schema = 1\n[[people]]\nid = "p1"\nref = "CSA"\n[[people]]\nid = "p2"\nref = "JPM"\n[[people]]\nid = "p3"\nref = "RMS"\n',
  }, extra)), { now: () => (t += 1000) });
  await repo.load();
  return repo;
}
const refused = (name, re) => (e) => e.name === name && (!re || re.test(e.message));
const formError = (field, re) => (e) => e.name === 'FormError' && e.errors[field] && re.test(e.errors[field].join(' '));
const text = (repo, path) => (repo.storage.files[path] || { text: null }).text;
const snapshot = (repo) => JSON.stringify(Object.keys(repo.storage.files).sort().map((p) => [p, repo.storage.files[p].text]));
const create = (repo, fields = {}, actor = EDITOR) => S.save_contract(repo, actor, null, fields);
const counter = (repo, year) => repo.model.settings.counters[year];
function failing(storage, path) {
  const write = storage.write.bind(storage);
  storage.write = async (p, t) => { if (p === path || (path instanceof RegExp && path.test(p))) throw new Error('disk full'); return write(p, t); };
}

// ---- generated numbers (test_numbers)

test('numbers: the sequence starts at one and counts up within a year; each year has its own', async () => {
  const repo = await world();
  assert.equal((await create(repo, { contract_date: '2026-03-01' })).number, 'ctr-2026-001');
  assert.equal((await create(repo, { contract_date: '2026-12-31' })).number, 'ctr-2026-002');
  assert.equal((await create(repo, { contract_date: '2025-01-01' })).number, 'ctr-2025-001');
  assert.equal(counter(repo, '2026'), 2);
  assert.equal(counter(repo, '2025'), 1);
  assert.match(text(repo, 'settings.toml'), /\[counters\]\n2025 = 1\n2026 = 2/);
});

test('numbers: suggesting uses nothing up; the year is the contract date\'s or else today\'s; past a thousand', async () => {
  const repo = await world({ 'settings.toml': 'schema = 1\n[counters]\n2026 = 999\n' });
  assert.equal(S.suggest_number(repo.model, 2026), 'ctr-2026-1000');
  assert.equal(S.suggest_number(repo.model, 2026), 'ctr-2026-1000');
  assert.equal(S.suggest_number(repo.model, 2031), 'ctr-2031-001');
  assert.equal(S.number_year(null, '2026-06-15'), 2026);
  assert.equal(S.number_year('2019-02-03', '2026-06-15'), 2019);
  assert.equal((await create(repo, {})).number, 'ctr-2026-1000'); // no date: today's year
  assert.equal((await create(repo, { number: '   ' })).number, 'ctr-2026-1001'); // blanks are no number
  assert.equal((await create(repo, { number: '\u3000' })).number, 'ctr-2026-1002'); // nor are Python's other blanks
});

test('numbers: a real number is kept and uses nothing up; settings.toml is not written', async () => {
  const repo = await world();
  const c = await create(repo, { number: '  12/DGA/2026 ' });
  assert.equal(c.number, '12/DGA/2026');
  assert.equal(text(repo, 'settings.toml'), null);
  assert.equal(S.state(c), 'active');
  // a real number may repeat
  assert.equal((await create(repo, { number: '12/DGA/2026' })).number, '12/DGA/2026');
});

test('numbers: a free generated number is kept and moves the counter past it, never back', async () => {
  const repo = await world({ 'settings.toml': 'schema = 1\n[counters]\n2026 = 10\n' });
  assert.equal((await create(repo, { number: 'ctr-2026-050' })).number, 'ctr-2026-050');
  assert.equal(counter(repo, '2026'), 50);
  const before = text(repo, 'settings.toml');
  assert.equal((await create(repo, { number: 'ctr-2026-020' })).number, 'ctr-2026-020');
  assert.equal(text(repo, 'settings.toml'), before);
  assert.equal(S.state(repo.model.contracts[0]), 'planned');
  // another year's number moves that year's counter, whatever the contract date
  await create(repo, { number: 'CTR-2024-007', contract_date: '2026-01-01' });
  assert.equal(counter(repo, '2024'), 7);
  // digits of another script are digits, as Python's \d; the counter's key is written in ASCII
  await create(repo, { number: 'ctr-٢٠٢٣-٠٠٩' });
  assert.equal(counter(repo, '2023'), 9);
});

test('numbers: a taken generated number, in any case, is replaced by the next free one of its year', async () => {
  const repo = await world();
  await create(repo, { number: '' , contract_date: '2026-01-01' });
  assert.equal((await create(repo, { number: 'CTR-2026-001' })).number, 'ctr-2026-002');
  assert.equal((await create(repo, { number: 'ctr-2026-001', contract_date: '2025-05-05' })).number, 'ctr-2026-003');
  assert.ok(S.number_is_taken(repo.model, 'Ctr-2026-002'));
  assert.ok(!S.number_is_taken(repo.model, 'ctr-2026-004'));
  assert.ok(!S.number_is_taken(repo.model, '12/DGA/2026')); // only generated numbers
});

test('numbers: never given again after the contract was renumbered or deleted', async () => {
  const repo = await world();
  const c = await create(repo, { contract_date: '2026-01-01' });
  await S.save_contract(repo, EDITOR, c.id, { number: '7/2026' });
  assert.equal((await create(repo, { contract_date: '2026-01-01' })).number, 'ctr-2026-002');
  await S.delete_contract(repo, ADMIN, repo.model.contracts.find((x) => x.number === 'ctr-2026-002').id);
  assert.equal((await create(repo, { contract_date: '2026-01-01' })).number, 'ctr-2026-003');
});

test('numbers: on edit the number is required and a generated one of another contract is refused', async () => {
  const repo = await world();
  const a = await create(repo, {});
  const b = await create(repo, {});
  const before = snapshot(repo);
  await assert.rejects(S.save_contract(repo, EDITOR, b.id, { number: '  ' }), formError('number', /^The number can't be empty\.$/));
  await assert.rejects(S.save_contract(repo, EDITOR, b.id, { number: a.number.toUpperCase() }), formError('number', /The number CTR-2026-001 is already used by another contract\./));
  assert.equal(snapshot(repo), before);
  // its own number, a real number shared with another, and a generated number nobody has are fine; edits move no counter
  await S.save_contract(repo, EDITOR, b.id, { number: b.number });
  await S.save_contract(repo, EDITOR, a.id, { number: 'X' });
  await S.save_contract(repo, EDITOR, b.id, { number: 'X' });
  await S.save_contract(repo, EDITOR, b.id, { number: 'ctr-2026-900' });
  assert.equal(counter(repo, '2026'), 2);
});

test('numbers: one too large for the counter is refused and nothing is written', async () => {
  const repo = await world();
  const before = snapshot(repo);
  await assert.rejects(create(repo, { number: 'ctr-2026-2147483648' }), formError('number', /too large/));
  assert.equal(snapshot(repo), before);
  assert.equal((await create(repo, { number: 'ctr-2026-2147483647' })).number, 'ctr-2026-2147483647');
});

test('numbers: when the contract fails to save after the counter, the number is used up and the error names both', async () => {
  const repo = await world();
  failing(repo.storage, /^contracts\//);
  await assert.rejects(create(repo, {}), (e) => e.code === 'partial' && e.paths[0] === 'settings.toml' && /^contracts\//.test(e.failed));
  assert.equal(counter(repo, '2026'), 1);
  assert.equal(repo.model.contracts.length, 0);
});

// ---- the form (ContractForm, Contract.clean)

// @relation(CTR-0001, scope=function)
test('form: every field is saved, cleaned as the original does', async () => {
  const repo = await world();
  const other = await create(repo, { number: 'A' });
  const c = await create(repo, {
    number: ' B ', contract_date: '2026-1-5', aka: ' Adobe ', description: ' Licenças \n', value: '1.250,50 €', scope: '2', supplier: 's1',
    manager: 'p2', tender_ref: '168/UMC', starts_on: '2026-01-01', ends_on: '2026-12-31', real_starts_on: '2026-02-01', real_ends_on: '',
    inherits: [other.id, other.id], notes: 'n', archived: 'on',
  });
  assert.deepEqual([c.number, c.contract_date, c.aka, c.description, c.value, c.scope, c.supplier, c.manager, c.tender_ref],
    ['B', '2026-01-05', 'Adobe', 'Licenças', 125050, '2', 's1', 'p2', '168/UMC']);
  assert.deepEqual([c.starts_on, c.ends_on, c.real_starts_on, c.real_ends_on, c.inherits, c.notes, c.archived, c.forecast_dist],
    ['2026-01-01', '2026-12-31', '2026-02-01', null, [other.id], 'n', true, 'manual']);
  assert.match(c.created_at, /^2026-06-15T10:00:\d\dZ$/);
  assert.deepEqual(repo.model.problems, []);
});

test('form: refusals name the field with Django\'s and the original\'s messages, and write nothing', async () => {
  const repo = await world();
  const c = await create(repo, {});
  const before = snapshot(repo);
  const cases = [
    [{ aka: 'x'.repeat(301) }, 'aka', /no máximo 300 caracteres \(tem 301\)/],
    [{ tender_ref: 'x'.repeat(201) }, 'tender_ref', /no máximo 200 caracteres/],
    [{ number: 'x'.repeat(61) }, 'number', /no máximo 60 caracteres/],
    [{ value: '-1' }, 'value', /^The value can't be negative\.$/],
    [{ value: '1,234' }, 'value', /^At most two decimals\.$/],
    [{ value: 'abc' }, 'value', /^Write the value like 1\.250,50\.$/],
    [{ value: '1234567890123' }, 'value', /too large/],
    [{ scope: '1' }, 'scope', /^Selecione uma opção válida\. Esse valor não se encontra opções disponíveis\.$/], // not a leaf
    [{ scope: 'zz' }, 'scope', /Esse valor não se encontra/],
    [{ supplier: '__proto__' }, 'supplier', /Esse valor não se encontra/],
    [{ manager: 'nobody' }, 'manager', /Esse valor não se encontra/],
    [{ tender: 't9' }, 'tender', /Esse valor não se encontra/],
    [{ inherits: ['zz'] }, 'inherits', /^Selecione uma opção válida\. zz não se encontra nas opções disponíveis\.$/],
    [{ contract_date: '2026-02-30' }, 'contract_date', /^Introduza uma data válida\.$/],
    [{ starts_on: '2026-02-01', ends_on: '2026-01-31' }, 'ends_on', /^The contractual end can't be before the contractual start\.$/],
    [{ real_starts_on: '2026-02-01', real_ends_on: '2026-01-31' }, 'real_ends_on', /^The real end can't be before the real start\.$/],
    [{ notes: 'a\u0000b' }, 'notes', /Não são permitidos caracteres nulos/],
  ];
  for (const [fields, name, re] of cases) await assert.rejects(create(repo, fields), formError(name, re), JSON.stringify(fields));
  await assert.rejects(S.save_contract(repo, EDITOR, c.id, { number: c.number, inherits: [c.id] }), formError('inherits', /não se encontra nas opções disponíveis/));
  assert.equal(snapshot(repo), before);
  // the largest values are accepted
  const big = await create(repo, { aka: 'x'.repeat(300), value: '999.999.999.999,99', number: 'y'.repeat(60) });
  assert.equal(big.value, 99999999999999);
  // one day is a term
  await create(repo, { starts_on: '2026-01-01', ends_on: '2026-01-01' });
});

test('form: an edit keeps what the form does not hold; a contract deleted meanwhile is not found; roles', async () => {
  const repo = await world();
  const c = await create(repo, { value: '100,00', starts_on: '2026-01-01', ends_on: '2026-12-31' });
  await S.distribute_forecast(repo, EDITOR, c.id, 'annual');
  await S.add_journal_entry(repo, EDITOR, c.id, { date: '2026-01-02', description: 'x' });
  await S.set_archived(repo, EDITOR, c.id, true);
  const after = await S.save_contract(repo, EDITOR, c.id, { number: c.number, aka: 'renamed' });
  assert.equal(after.forecast_dist, 'annual');
  assert.equal(after.charges.length, 1);
  assert.equal(after.journal.length, 1);
  assert.equal(after.events.length, 1);
  assert.equal(after.created_at, c.created_at);
  assert.equal(after.archived, false); // the box of the form decides, without a line in the journal (as the original)
  await assert.rejects(S.save_contract(repo, EDITOR, 'gone', { number: 'x' }), refused('NotFound', /That contract no longer exists/));
  await assert.rejects(S.save_contract(repo, VIEWER, null, {}), refused('Forbidden'));
  await assert.rejects(S.save_contract(repo, null, null, {}), refused('Forbidden'));
});

// ---- archive, changes of state (test_events)

test('archive and restore write the journal with who, from and to; no change, no line', async () => {
  const repo = await world();
  const c = await create(repo, { number: '12/2026' });
  await S.set_archived(repo, EDITOR, c.id, true);
  const before = snapshot(repo);
  await S.set_archived(repo, EDITOR, c.id, true);
  assert.equal(snapshot(repo), before);
  await S.set_archived(repo, NOBODY, c.id, false);
  const events = repo.model.contract.get(c.id).events;
  assert.deepEqual(events.map((e) => [e.from_state, e.to_state, e.text, e.author]),
    [['active', 'archived', 'Archived', 'JPM'], ['archived', 'active', 'Restored', '']]);
  // a planned contract is restored to planned
  const p = await create(repo, {});
  await S.set_archived(repo, EDITOR, p.id, true);
  assert.equal(repo.model.contract.get(p.id).events[0].from_state, 'planned');
  await assert.rejects(S.set_archived(repo, VIEWER, c.id, true), refused('Forbidden'));
});

test('update_event: moment, author and text change, the states never; an empty time keeps the time', async () => {
  const repo = await world();
  const c = await create(repo, { number: '1' });
  await S.set_archived(repo, EDITOR, c.id, true);
  const ev = repo.model.contract.get(c.id).events[0];
  assert.equal(ev.at, '2026-06-15T10:00:05Z');
  let e = await S.update_event(repo, ADMIN, c.id, ev.id, { date: '2026-06-01', time: '', author: ' Ana ', text: ' Arquivado  à mão ' });
  assert.deepEqual([e.at, e.author, e.text, e.from_state, e.to_state], ['2026-06-01T10:00:05Z', 'Ana', 'Arquivado à mão', 'active', 'archived']);
  e = await S.update_event(repo, ADMIN, c.id, ev.id, { date: '2026-01-10', time: '9:05', author: '', text: 'x' });
  assert.equal(e.at, '2026-01-10T09:05:00Z'); // Lisbon is on UTC in winter
  e = await S.update_event(repo, ADMIN, c.id, ev.id, { date: '2026-07-10', time: '09:05:30', author: 'a'.repeat(150), text: 't'.repeat(300) });
  assert.equal(e.at, '2026-07-10T08:05:30Z');
});

test('update_event: refusals change nothing; only an administrator; a stale event is not found', async () => {
  const repo = await world();
  const c = await create(repo, { number: '1' });
  await S.set_archived(repo, EDITOR, c.id, true);
  const ev = repo.model.contract.get(c.id).events[0], before = snapshot(repo);
  const cases = [
    [{ date: '', text: 'x' }, formError('date', /Este campo é obrigatório/)],
    [{ date: '2026-02-30', text: 'x' }, formError('date', /Introduza uma data válida/)],
    [{ date: '2026-01-01', time: '25:00', text: 'x' }, formError('time', /Introduza uma hora válida/)],
    [{ date: '2026-01-01', text: '  ' }, formError('text', /Este campo é obrigatório/)],
    [{ date: '2026-01-01', text: 't'.repeat(301) }, formError('text', /no máximo 300 /)],
    [{ date: '2026-01-01', text: 'x', author: 'a'.repeat(151) }, formError('author', /no máximo 150 /)],
  ];
  for (const [f, check] of cases) await assert.rejects(S.update_event(repo, ADMIN, c.id, ev.id, f), check, JSON.stringify(f));
  await assert.rejects(S.update_event(repo, EDITOR, c.id, ev.id, { date: '2026-01-01', text: 'x' }), refused('Forbidden'));
  await assert.rejects(S.update_event(repo, ADMIN, c.id, 'nope', { date: '2026-01-01', text: 'x' }), refused('NotFound'));
  assert.equal(snapshot(repo), before);
});

// ---- delete (CTR-0006)

test('delete: the contracts that inherit lose the link and are written first; only an administrator', async () => {
  const repo = await world();
  const a = await create(repo, { number: 'A' });
  const b = await create(repo, { number: 'B', inherits: [a.id] });
  const c = await create(repo, { number: 'C', inherits: [a.id, b.id] });
  await assert.rejects(S.delete_contract(repo, EDITOR, a.id), refused('Forbidden'));
  failing(repo.storage, 'contracts/' + c.id + '.toml');
  await assert.rejects(S.delete_contract(repo, ADMIN, a.id), (e) => e.code === 'partial' && e.paths.length === 1);
  assert.ok(repo.model.contract.has(a.id), 'not removed when a contract that inherits could not be written');
  assert.deepEqual(repo.model.contract.get(b.id).inherits, []);
  repo.storage.write = MemoryStorage.prototype.write.bind(repo.storage);
  await S.delete_contract(repo, ADMIN, a.id);
  assert.ok(!repo.model.contract.has(a.id));
  assert.deepEqual(repo.model.contract.get(c.id).inherits, [b.id]);
  assert.deepEqual(repo.model.problems, []);
  await assert.rejects(S.delete_contract(repo, ADMIN, a.id), refused('NotFound'));
});

// ---- budgeting (the views contract_budget, contract_budget_periods, contract_budget_distribute)

test('budget: only the amounts that differ change, all or none; the next year takes what is missing', async () => {
  const repo = await world();
  const c = await create(repo, { value: '1.000,00', starts_on: '2026-01-01', ends_on: '2027-12-31' });
  assert.deepEqual(await S.set_budget(repo, EDITOR, c.id, { 'forecast-2026': '', 'other': 'x', 'plan-x': '1' }), { changed: 0, notice: 'Nothing changed.' });
  assert.equal((await S.set_budget(repo, EDITOR, c.id, { 'forecast-2026': '400,00', 'real-2026': '10' })).changed, 2);
  assert.deepEqual(repo.model.contract.get(c.id).charges, [{ key: '2026', forecast: 40000, plan: null, real: 1000 }, { key: '2027', forecast: 60000, plan: null, real: null }]);
  const before = snapshot(repo);
  await assert.rejects(S.set_budget(repo, EDITOR, c.id, { 'plan-2026': '1,00', 'real-2027': 'abc' }), refused('BudgetError', /^2027 real: Write the value like 1\.250,50\.$/));
  await assert.rejects(S.set_budget(repo, EDITOR, c.id, { 'forecast-2026': '2.000,00' }), refused('BudgetError', /above the value of the contract/));
  await assert.rejects(S.set_budget(repo, EDITOR, c.id, { 'plan-2030': '1,00' }), refused('BudgetError', /^2030 is not a year of this contract\.$/));
  await assert.rejects(S.set_budget(repo, EDITOR, c.id, { 'plan-2026': '-1' }), refused('BudgetError', /positive amount/));
  await assert.rejects(S.set_budget(repo, VIEWER, c.id, { 'plan-2026': '1' }), refused('Forbidden'));
  assert.equal(snapshot(repo), before);
});

test('periods: add, change and delete all or none; a period in another spelling is the same', async () => {
  const repo = await world();
  const c = await create(repo, { value: '1.000,00', starts_on: '2026-01-01', ends_on: '2026-12-31' });
  assert.equal((await S.set_periods(repo, EDITOR, c.id, { new_key: '2026-q2', new_plan: '100' })).notice, 'Saved the periods.');
  assert.deepEqual(repo.model.contract.get(c.id).charges, [{ key: '2026-Q2', forecast: null, plan: 10000, real: null }]);
  await S.set_periods(repo, EDITOR, c.id, { 'p:2026-Q2:real': '5', new_key: '2026-m4-E', new_real: '1' });
  assert.deepEqual(repo.model.contract.get(c.id).charges.map((x) => [x.key, x.plan, x.real]), [['2026-M04-e', null, 100], ['2026-Q2', 10000, 500]]);
  assert.equal((await S.set_periods(repo, EDITOR, c.id, {})).notice, 'Nothing changed.');
  const before = snapshot(repo);
  await assert.rejects(S.set_periods(repo, EDITOR, c.id, { delete: ['2026-Q2'], new_key: '2026-Q9', new_plan: '1' }), refused('BudgetError', /is not a period/));
  await assert.rejects(S.set_periods(repo, EDITOR, c.id, { delete: ['2026-Q2', '2026-Q2'] }), refused('BudgetError', /is not a period of this contract/));
  await assert.rejects(S.set_periods(repo, EDITOR, c.id, { new_key: '2026', new_plan: '1' }), refused('BudgetError', /is a year/));
  await assert.rejects(S.set_periods(repo, EDITOR, c.id, { 'p:2026-Q2:plan': 'x' }), refused('BudgetError', /^2026-Q2 plan: /));
  await assert.rejects(S.set_periods(repo, EDITOR, c.id, { new_plan: '1,999' }), refused('BudgetError', /^New period plan: At most two decimals\.$/));
  assert.equal(snapshot(repo), before);
  await S.set_periods(repo, EDITOR, c.id, { delete: ['2026-Q2'], 'p:2026-M04-e:real': '' });
  assert.deepEqual(repo.model.contract.get(c.id).charges, []);
});

test('distribute: the value over the years of the term, the mode kept; manual records the mode only', async () => {
  const repo = await world();
  const c = await create(repo, { value: '1.000,00', starts_on: '2026-01-01', ends_on: '2027-12-31' });
  const r = await S.distribute_forecast(repo, EDITOR, c.id, 'annual');
  assert.equal(r.notice, 'Spread the value over 2 years as forecast.');
  assert.equal(repo.model.contract.get(c.id).forecast_dist, 'annual');
  assert.equal(repo.model.contract.get(c.id).charges.reduce((s, x) => s + x.forecast, 0), 100000);
  assert.equal((await S.distribute_forecast(repo, EDITOR, c.id, 'manual')).notice, 'Forecast set to manual.');
  assert.equal(repo.model.contract.get(c.id).charges.length, 2);
  const none = await create(repo, { value: '1,00' });
  await assert.rejects(S.distribute_forecast(repo, EDITOR, none.id, 'monthly'), refused('BudgetError', /needs the value of the contract and its start and end/));
  await assert.rejects(S.distribute_forecast(repo, EDITOR, c.id, 'weekly'), refused('BudgetError', /^Unknown distribution\.$/));
});

// ---- journal (test_journal, test_journal_notes, todos/test_todos)

test('journal: an entry with its author; without one, the person of "Who am I?" signs; with nobody, no name', async () => {
  const repo = await world();
  const c = await create(repo, {});
  let e = await S.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', author: 'p3', description: '  Pedir \n faturação ' });
  assert.deepEqual([e.author, e.author_name, e.description, e.kind, e.body], ['p3', 'RMS', 'Pedir faturação', 'note', '']);
  e = await S.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', description: 'x' });
  assert.deepEqual([e.author, e.author_name], [null, 'JPM']);
  e = await S.add_journal_entry(repo, NOBODY, c.id, { date: '2026-06-01', description: 'x' });
  assert.equal(e.author_name, '');
  e = await S.add_journal_entry(repo, EDITOR, c.id, { date: '2020-01-01', description: 'd'.repeat(300) }, { modal: true });
  assert.equal(e.date, '2026-06-15'); // the Log modal: today, whatever was sent
});

test('journal: bad input writes nothing', async () => {
  const repo = await world();
  const c = await create(repo, {}), before = snapshot(repo);
  const cases = [
    [{ date: '2026-06-01', description: '' }, formError('description', /^Este campo é obrigatório\.$/)],
    [{ date: '2026-06-01', description: ' \u3000 ' }, formError('description', /^Este campo é obrigatório\.$/)],
    [{ date: '2026-06-01', description: 'd'.repeat(301) }, formError('description', /no máximo 300 /)],
    [{ description: 'x' }, formError('date', /obrigatório/)],
    [{ date: 'yesterday', description: 'x' }, formError('date', /Introduza uma data válida/)],
    [{ date: '2026-06-01', description: 'x', author: 'nobody' }, formError('author', /Esse valor não se encontra/)],
    [{ date: '2026-06-01', description: 'x', owner: 'p2' }, formError('todo', /^Tick 'This is a todo' to give an owner or a due date, or clear them\.$/)],
    [{ date: '2026-06-01', description: 'x', todo: false, due: '2026-07-01' }, formError('todo', /Tick/)],
    [{ date: '2026-06-01', description: 'x', todo: true, owner: 'zz' }, formError('owner', /Esse valor/)],
    [{ date: '2026-06-01', description: 'x', body: '<p>' + 'a'.repeat(100001) + '</p>' }, refused('ContractsError', /The notes are too long/)],
  ];
  for (const [f, check] of cases) await assert.rejects(S.add_journal_entry(repo, EDITOR, c.id, f), check, JSON.stringify(f).slice(0, 80));
  await assert.rejects(S.add_journal_entry(repo, VIEWER, c.id, { date: '2026-06-01', description: 'x' }), refused('Forbidden'));
  await assert.rejects(S.add_journal_entry(repo, EDITOR, 'gone', { date: '2026-06-01', description: 'x' }), refused('NotFound'));
  assert.equal(snapshot(repo), before);
});

test('journal: update and delete; a new author signs, none keeps the name; delete is for administrators', async () => {
  const repo = await world();
  const c = await create(repo, {});
  const e = await S.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', author: 'p3', description: 'x', body: '<p>notes</p>' });
  let u = await S.update_journal_entry(repo, EDITOR, c.id, e.id, { date: '2026-06-02', author: '', description: 'y' });
  assert.deepEqual([u.date, u.description, u.author, u.author_name, u.body], ['2026-06-02', 'y', null, 'RMS', '<p>notes</p>']);
  u = await S.update_journal_entry(repo, EDITOR, c.id, e.id, { date: '2026-06-02', author: 'p1', description: 'y' });
  assert.equal(u.author_name, 'CSA');
  await assert.rejects(S.update_journal_entry(repo, EDITOR, c.id, 'nope', { date: '2026-06-02', description: 'y' }), refused('NotFound'));
  await assert.rejects(S.delete_journal_entry(repo, EDITOR, c.id, e.id), refused('Forbidden'));
  await S.delete_journal_entry(repo, ADMIN, c.id, e.id);
  assert.deepEqual(repo.model.contract.get(c.id).journal, []);
  await assert.rejects(S.delete_journal_entry(repo, ADMIN, c.id, e.id), refused('NotFound'));
});

test('journal: an entry is reached only through its own contract', async () => {
  const repo = await world();
  const a = await create(repo, {}), b = await create(repo, {});
  const e = await S.add_journal_entry(repo, EDITOR, a.id, { date: '2026-06-01', description: 'x' });
  await assert.rejects(S.update_journal_entry(repo, EDITOR, b.id, e.id, { date: '2026-06-01', description: 'y' }), refused('NotFound'));
  await assert.rejects(S.complete_journal_todo(repo, EDITOR, b.id, e.id, true), refused('NotFound'));
  await assert.rejects(S.update_journal_notes(repo, EDITOR, b.id, e.id, 'x'), refused('NotFound'));
});

// @relation(JTD-0001, scope=function)
test('todos: kept with owner and due; turned into a note and back; done twice keeps the first time; a note is not done', async () => {
  const repo = await world();
  const c = await create(repo, {});
  let e = await S.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', description: 'x', todo: 'on', owner: 'p2', due: '2026-06-10' });
  assert.deepEqual([e.kind, e.owner, e.due], ['todo', 'p2', '2026-06-10']);
  e = await S.complete_journal_todo(repo, EDITOR, c.id, e.id, true);
  const first = e.done_at;
  const before = snapshot(repo);
  assert.equal((await S.complete_journal_todo(repo, EDITOR, c.id, e.id, true)).done_at, first);
  assert.equal(snapshot(repo), before);
  // an edit without todo keeps it as it is; an edit of a done todo keeps it done
  e = await S.update_journal_entry(repo, EDITOR, c.id, e.id, { date: '2026-06-01', description: 'y' });
  assert.deepEqual([e.kind, e.owner, e.done_at], ['todo', 'p2', first]);
  e = await S.update_journal_entry(repo, EDITOR, c.id, e.id, { date: '2026-06-01', description: 'y', todo: true, owner: '' });
  assert.deepEqual([e.kind, e.owner, e.due, e.done_at], ['todo', null, null, first]);
  // a note forgets it was done
  e = await S.update_journal_entry(repo, EDITOR, c.id, e.id, { date: '2026-06-01', description: 'y', todo: false });
  assert.deepEqual([e.kind, e.owner, e.due, e.done_at], ['note', null, null, null]);
  await assert.rejects(S.complete_journal_todo(repo, EDITOR, c.id, e.id, true), refused('ContractsError', /^Only a todo can be completed\.$/));
  e = await S.update_journal_entry(repo, EDITOR, c.id, e.id, { date: '2026-06-01', description: 'y', todo: '1' });
  assert.equal(e.done_at, null);
  e = await S.complete_journal_todo(repo, EDITOR, c.id, e.id, true);
  e = await S.complete_journal_todo(repo, EDITOR, c.id, e.id, false);
  assert.equal(e.done_at, null);
});

test('notes: cleaned before they are kept; blank empties them; the limit is kept and one over refused', async () => {
  const repo = await world();
  const c = await create(repo, {});
  const e = await S.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', description: 'x' });
  let u = await S.update_journal_notes(repo, EDITOR, c.id, e.id, '<p onclick="x()">Olá<script>alert(1)</script></p>');
  assert.equal(u.body, '<p>Olá</p>');
  u = await S.update_journal_notes(repo, EDITOR, c.id, e.id, '   ');
  assert.equal(u.body, '');
  const limit = 'a'.repeat(100000);
  u = await S.update_journal_notes(repo, EDITOR, c.id, e.id, limit);
  assert.equal(u.body.length, 100000);
  const before = snapshot(repo);
  await assert.rejects(S.update_journal_notes(repo, EDITOR, c.id, e.id, limit + 'a'), refused('ContractsError', /^The notes are too long: at most 100 000 characters  images apart\.$/));
  assert.equal(snapshot(repo), before);
  await assert.rejects(S.update_journal_notes(repo, VIEWER, c.id, e.id, ''), refused('Forbidden'));
});

test('rows: newest first, entries and changes of state together; a deleted author keeps the name; empty', async () => {
  const repo = await world();
  const c = await create(repo, { number: '1' });
  assert.deepEqual(S.journal_rows(repo.model, c.id, '2026-06-15'), []);
  await S.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-15', description: 'b today' });
  await S.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-15', description: 'a today', author: 'p3' });
  await S.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', description: 'older', todo: true, due: '2026-06-10' });
  await S.set_archived(repo, EDITOR, c.id, true);
  const rows = S.journal_rows(repo.model, c.id, '2026-06-15');
  assert.deepEqual(rows.map((r) => [r.date, r.time, r.text, r.author]),
    [['2026-06-15', '11:00', 'Archived', 'JPM'], ['2026-06-15', '', 'a today', 'RMS'], ['2026-06-15', '', 'b today', 'JPM'], ['2026-06-01', '', 'older', 'JPM']]);
  assert.deepEqual([rows[3].todo, rows[3].status, rows[1].todo], [true, 'overdue', false]);
  // the author deleted from people.toml (written by hand): the name stays
  await repo.storage.write('people.toml', 'schema = 1\n[[people]]\nid = "p1"\nref = "CSA"\n[[people]]\nid = "p2"\nref = "JPM"\n');
  await repo.refresh();
  assert.equal(S.journal_rows(repo.model, c.id, '2026-06-15')[1].author, 'RMS');
});

test('pictures: kept by their first bytes as images/<id>.<ext>; the size limit is inclusive; others refused', async () => {
  const repo = await world();
  const png = new Uint8Array(2 * 1024 * 1024); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const pic = await S.add_journal_image(repo, EDITOR, png);
  assert.equal(pic.src, 'images/' + pic.id + '.png');
  assert.equal(repo.storage.files[pic.src].bytes.length, png.length);
  assert.ok(repo.model.image.has(pic.id));
  const kinds = [[[0xff, 0xd8, 0xff, 0], 'jpg'], [[...Buffer.from('GIF89a')], 'gif'], [[...Buffer.from('RIFF....WEBP')], 'webp']];
  for (const [bytes, ext] of kinds) assert.equal((await S.add_journal_image(repo, EDITOR, new Uint8Array(bytes))).ext, ext);
  const before = snapshot(repo);
  const big = new Uint8Array(2 * 1024 * 1024 + 1); big.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  await assert.rejects(S.add_journal_image(repo, EDITOR, big), refused('ContractsError', /^The picture is too big: at most 2 MB\.$/));
  await assert.rejects(S.add_journal_image(repo, EDITOR, new Uint8Array(0)), refused('ContractsError', /^That file is empty\.$/));
  await assert.rejects(S.add_journal_image(repo, EDITOR, new Uint8Array(Buffer.from('<svg onload="x()"/>'))), refused('ContractsError', /^Use a PNG, JPEG, GIF or WebP picture\.$/));
  await assert.rejects(S.add_journal_image(repo, EDITOR, 'not bytes'), refused('ContractsError', /empty/));
  await assert.rejects(S.add_journal_image(repo, VIEWER, png), refused('Forbidden'));
  assert.equal(snapshot(repo), before);
});

test('a contract file changed outside between load and save: refused, nothing written', async () => {
  const repo = await world();
  const c = await create(repo, { number: '1' });
  await repo.storage.write('contracts/' + c.id + '.toml', 'schema = 1\nnumber = "changed outside"\n');
  const before = snapshot(repo);
  await assert.rejects(S.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', description: 'x' }), (e) => e.code === 'conflict');
  await assert.rejects(S.set_archived(repo, EDITOR, c.id, true), (e) => e.code === 'conflict');
  assert.equal(snapshot(repo), before);
});

// ---- security review of M4b
// @relation(STO-0022, scope=file)
// @relation(STO-0023, scope=file)

test('delete: refused while a contract file can\'t be read, as it may inherit from it', async () => {
  const repo = await world();
  const a = await create(repo, { number: 'A' });
  await repo.storage.write('contracts/c3.toml', 'schema = 1\ninherits = ["' + a.id + '"');
  await repo.refresh();
  await assert.rejects(S.delete_contract(repo, ADMIN, a.id), refused('Unreadable', /contracts\/c3\.toml/));
  assert.ok(repo.model.contract.has(a.id));
});

test('save: an inherited contract whose file can\'t be read for now is kept, not dropped', async () => {
  const repo = await world();
  const u = await create(repo, { number: 'U' }), a = await create(repo, { number: 'A', inherits: [u.id] });
  await repo.storage.write('contracts/' + u.id + '.toml', 'not toml =');
  await repo.refresh();
  assert.deepEqual((await S.save_contract(repo, EDITOR, a.id, { number: 'A2' })).inherits, [u.id]);
});

test('update_event: a day and time outside the years 1 to 9999 in UTC is refused with a message, nothing written', async () => {
  for (const [zone, date, time] of [['America/New_York', '9999-12-31', '23:59'], ['Asia/Tokyo', '0001-01-01', '00:00']]) {
    const repo = await world({ 'settings.toml': 'schema = 1\ntime_zone = "' + zone + '"\n' });
    const c = await create(repo, { number: '1' });
    await S.set_archived(repo, EDITOR, c.id, true);
    const ev = repo.model.contract.get(c.id).events[0], before = snapshot(repo);
    await assert.rejects(S.update_event(repo, ADMIN, c.id, ev.id, { date, time, text: 'x' }), refused('ContractsError', /years 1 to 9999/), zone);
    assert.equal(snapshot(repo), before);
  }
});

// ---- Gate B: a generated number is never one a contract already has (the original's uniq_generated_number)

test('numbers: a contract renumbered to the next generated number does not make it given twice', async () => {
  const repo = await world();
  const a = await create(repo, { contract_date: '2026-01-10' });
  assert.equal(a.number, 'ctr-2026-001');
  await S.save_contract(repo, EDITOR, a.id, { number: 'ctr-2026-002', contract_date: '2026-01-10' });
  assert.equal(counter(repo, '2026'), 1); // edits move no counter
  assert.equal(S.suggest_number(repo.model, 2026), 'ctr-2026-003'); // the suggestion skips it too
  const b = await create(repo, { contract_date: '2026-02-01' });
  assert.equal(b.number, 'ctr-2026-003');
  assert.equal(counter(repo, '2026'), 3); // the counter ends at the number given
  // typed while taken: replaced by the next free one, not by the taken one
  assert.equal((await create(repo, { number: 'ctr-2026-002' })).number, 'ctr-2026-004');
  assert.equal(counter(repo, '2026'), 4);
  assert.ok(!repo.model.problems.some((p) => /is also the number of contract/.test(p.message)));
});

test('numbers: a counter behind the contracts (settings.toml missing or older) skips every number in use', async () => {
  // the same number in another case, with blanks, with leading zeros or with the digits of another script counts as taken
  const contracts = { 'contracts/a.toml': 'schema = 1\nnumber = "ctr-2026-001"\n', 'contracts/b.toml': 'schema = 1\nnumber = " CTR-2026-002 "\n',
    'contracts/c.toml': 'schema = 1\nnumber = "ctr-2026-٠٠٣"\n', 'contracts/d.toml': 'schema = 1\nnumber = "ctr-2026-0004"\n',
    'contracts/e.toml': 'schema = 1\nnumber = "ctr-2026-007"\n', 'contracts/f.toml': 'schema = 1\nnumber = "ctr-2025-005"\n' };
  for (const settings of [undefined, 'schema = 1\n[counters]\n2026 = 1\n']) {
    const repo = await world(Object.assign({}, contracts, settings ? { 'settings.toml': settings } : {}));
    assert.equal(S.suggest_number(repo.model, 2026), 'ctr-2026-005');
    assert.equal((await create(repo, { contract_date: '2026-03-01' })).number, 'ctr-2026-005'); // another year's 005 does not count
    assert.equal(counter(repo, '2026'), 5);
    assert.equal((await create(repo, { contract_date: '2026-03-01' })).number, 'ctr-2026-006');
    assert.equal((await create(repo, { contract_date: '2026-03-01' })).number, 'ctr-2026-008');
    assert.equal(counter(repo, '2026'), 8);
  }
});

test('numbers: skipping taken numbers still stops at the largest counter', async () => {
  const repo = await world({ 'settings.toml': 'schema = 1\n[counters]\n2026 = 2147483646\n',
    'contracts/a.toml': 'schema = 1\nnumber = "ctr-2026-2147483647"\n' });
  const before = snapshot(repo);
  await assert.rejects(create(repo, { contract_date: '2026-03-01' }), formError('number', /^That number is too large\.$/));
  assert.equal(snapshot(repo), before);
  // exactly the largest is given when it is free
  const free = await world({ 'settings.toml': 'schema = 1\n[counters]\n2026 = 2147483646\n' });
  assert.equal((await create(free, { contract_date: '2026-03-01' })).number, 'ctr-2026-2147483647');
});

// M9 audit (F11): every action that changes a journal entry checks the role again; a viewer, or nobody chosen, writes
// nothing (the pages hide the controls, the services refuse all the same)
// @relation(STO-0007, scope=function)
// @relation(CTR-0018, scope=function)
test('journal: changing, completing and giving notes to an entry are refused to a viewer and to nobody; nothing written', async () => {
  const repo = await world();
  const c = await create(repo, {});
  const e = await S.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', description: 'x', todo: true });
  const before = snapshot(repo);
  for (const actor of [VIEWER, null, { person: 'p3', role: 'none' }]) {
    await assert.rejects(S.update_journal_entry(repo, actor, c.id, e.id, { date: '2026-06-02', description: 'y' }), refused('Forbidden'));
    await assert.rejects(S.update_journal_notes(repo, actor, c.id, e.id, '<p>n</p>'), refused('Forbidden'));
    await assert.rejects(S.complete_journal_todo(repo, actor, c.id, e.id, true), refused('Forbidden'));
  }
  assert.equal(snapshot(repo), before);
  assert.equal((await S.update_journal_entry(repo, EDITOR, c.id, e.id, { date: '2026-06-02', description: 'y', todo: true })).description, 'y');
});
