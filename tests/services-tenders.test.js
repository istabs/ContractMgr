'use strict';
// The tender services (services/tenders.js) against the border conditions of the original's tenders/tests
// (test_services, test_workflow, test_events, test_journal, test_journal_notes) and the plan edited on the Gantt,
// over a folder in memory.
// @relation(TND-0004, scope=file)
// @relation(TND-0005, scope=file)
// @relation(TND-0006, scope=file)
// @relation(TND-0007, scope=file)
// @relation(TND-0009, scope=file)
// @relation(TND-0013, scope=file)
// @relation(TND-0014, scope=file)
// @relation(TND-0018, scope=file)
// @relation(TND-0019, scope=file)
// @relation(TND-0034, scope=file)
// @relation(JTD-0004, scope=file)
// @relation(JRN-0001, scope=file)
// @relation(STO-0020, scope=file)
// @relation(STO-0022, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');
const S = require('../app/js/services/tenders.js');
const W = require('../app/js/domain/workflow.js');

const ADMIN = { person: 'p1', role: 'admin' };
const EDITOR = { person: 'p2', role: 'editor' };
const VIEWER = { person: 'p3', role: 'viewer' };
const NOBODY = { person: null, role: 'editor' };
const TODAY = '2026-06-15';

async function world(extra = {}) {
  let t = Date.UTC(2026, 5, 15, 10);
  const repo = new Repo(new MemoryStorage(Object.assign({
    'scopes.toml': 'schema = 1\n[[scopes]]\nid = "1"\nname = "DGA"\n[[scopes]]\nid = "2"\nname = "Apps"\nparent = "1"\n',
    'people.toml': 'schema = 1\n[[people]]\nid = "p1"\nref = "CSA"\n[[people]]\nid = "p2"\nref = "JPM"\n[[people]]\nid = "p3"\nref = "RMS"\n',
    'tender-types.toml': 'schema = 1\n[[types]]\nid = "y1"\ncode = "cPub"\nphase_offsets = { go = 0, start = 10, contr = 45 }\n' +
      '[[types]]\nid = "y2"\ncode = "AD"\n[[types]]\nid = "y3"\ncode = "Big"\nphase_offsets = { handover = 2147483647 }\n',
  }, extra)), { now: () => (t += 1000) });
  await repo.load();
  return repo;
}
const refused = (name, re) => (e) => e.name === name && (!re || re.test(e.message));
const formError = (field, re) => (e) => e.name === 'FormError' && e.errors[field] && re.test(e.errors[field].join(' '));
const snapshot = (repo) => JSON.stringify(Object.keys(repo.storage.files).sort().map((p) => [p, repo.storage.files[p].text]));
const create = (repo, fields = {}) => S.save_tender(repo, EDITOR, null, Object.assign({ state: 'lead' }, fields));
const get = (repo, id) => repo.model.tender.get(id);
const phase = (repo, id, k) => get(repo, id).phases[k];
const file = (id) => 'tenders/' + id + '.toml';
function failing(storage, path) {
  const write = storage.write.bind(storage);
  storage.write = async (p, t) => { if (p === path) throw new Error('disk full'); return write(p, t); };
  return () => { storage.write = write; };
}

// ---- create and edit

test('create: starts in the state chosen with the nine phases empty; every field saved', async () => {
  const repo = await world();
  const t = await create(repo, { internal_id: ' DGA-1 ', reference: '159/UMC', aka: 'Lote 1', scope: '2', tender_type: 'y1',
    price_base: '100.000,00', state_due: '2026-12-31', focal_np: 'p1', focal_nac: 'p2', focal_umc: 'p3', notes: 'n', due_go: '2026-07-01' });
  assert.equal(t.state, 'lead');
  assert.deepEqual(Object.keys(t.phases), ['go', 'start', 'reqs', 'ismn', 'prep', 'tramit', 'contr', 'done', 'handover']);
  assert.deepEqual(t.phases.go, { due_on: '2026-07-01', real_on: null });
  assert.deepEqual([t.internal_id, t.reference, t.price_base, t.focal_umc, t.state_due], ['DGA-1', '159/UMC', 10000000, 'p3', '2026-12-31']);
  assert.equal(S.title(t), '159/UMC - Lote 1');
  assert.deepEqual(repo.model.problems, []);
  assert.equal((await create(repo, { state: 'tramitacao' })).state, 'tramitacao');
});

test('form: refusals with Django\'s and the original\'s messages; nothing written', async () => {
  const repo = await world();
  const t = await create(repo), before = snapshot(repo);
  const cases = [
    [{ state: '' }, 'state', /^Este campo é obrigatório\.$/],
    [{ state: 'done' }, 'state', /^Selecione uma opção válida\. done não se encontra nas opções disponíveis\.$/],
    [{ state: 'constructor' }, 'state', /não se encontra nas opções disponíveis/],
    [{ internal_id: 'x'.repeat(61) }, 'internal_id', /no máximo 60 /],
    [{ reference: 'x'.repeat(81) }, 'reference', /no máximo 80 /],
    [{ aka: 'x'.repeat(301) }, 'aka', /no máximo 300 /],
    [{ price_base: '-5' }, 'price_base', /can't be negative/],
    [{ scope: '1' }, 'scope', /Esse valor não se encontra/],
    [{ tender_type: 'y9' }, 'tender_type', /Esse valor não se encontra/],
    [{ focal_np: 'p9' }, 'focal_np', /Esse valor não se encontra/],
    [{ lots: ['t9'] }, 'lots', /t9 não se encontra nas opções disponíveis/],
    [{ due_reqs: '2026-13-01' }, 'due_reqs', /Introduza uma data válida/],
    [{ real_handover: 'x' }, 'real_handover', /Introduza uma data válida/],
  ];
  for (const [f, name, re] of cases) await assert.rejects(create(repo, f), formError(name, re), JSON.stringify(f));
  await assert.rejects(S.save_tender(repo, EDITOR, t.id, { lots: [t.id] }), formError('lots', /não se encontra nas opções disponíveis/));
  await assert.rejects(S.save_tender(repo, VIEWER, null, { state: 'lead' }), refused('Forbidden'));
  await assert.rejects(S.save_tender(repo, EDITOR, 'gone', {}), refused('NotFound'));
  assert.equal(snapshot(repo), before);
});

test('edit: the state changes only through the workflow; the phases are those of the form; history and journal stay', async () => {
  const repo = await world();
  const t = await create(repo, { real_go: '2026-01-01' });
  await S.change_state(repo, EDITOR, t.id, 'go');
  await S.add_journal_entry(repo, EDITOR, t.id, { date: '2026-06-01', description: 'x' });
  const u = await S.save_tender(repo, EDITOR, t.id, { state: 'sucesso', aka: 'renamed', due_start: '2026-02-01' });
  assert.equal(u.state, 'go');
  assert.deepEqual(u.phases.go, { due_on: null, real_on: null }); // the form holds the nine phases: one left empty is emptied
  assert.equal(u.phases.start.due_on, '2026-02-01');
  assert.equal(u.events.length, 1);
  assert.equal(u.journal.length, 1);
  assert.equal(u.created_at, t.created_at);
});

test('lots: symmetrical; a pair stored by the other tender is not stored twice; one removed leaves both files', async () => {
  const repo = await world();
  const a = await create(repo, { aka: 'A' }), b = await create(repo, { aka: 'B' }), c = await create(repo, { aka: 'C' });
  await S.save_tender(repo, EDITOR, b.id, { lots: [a.id, c.id] });
  assert.deepEqual(repo.model.refs.lots.list(a.id), [b.id]);
  assert.deepEqual(repo.model.refs.lots.list(b.id), [a.id, c.id].sort());
  await S.save_tender(repo, EDITOR, a.id, { lots: [b.id] }); // B already stores the pair
  assert.deepEqual(get(repo, a.id).lots, []);
  assert.deepEqual(repo.model.refs.lots.list(a.id), [b.id]);
  // C drops B: B's file, which holds the pair, is written after C's
  const restore = failing(repo.storage, file(b.id));
  await assert.rejects(S.save_tender(repo, EDITOR, c.id, { lots: [] }), (e) => e.code === 'partial' && e.paths[0] === file(c.id) && e.failed === file(b.id));
  assert.deepEqual(repo.model.refs.lots.list(c.id), [b.id], 'the pair is still in B\'s file');
  restore();
  await S.save_tender(repo, EDITOR, c.id, { lots: [] });
  assert.deepEqual(repo.model.refs.lots.list(c.id), []);
  assert.deepEqual(get(repo, b.id).lots, [a.id]);
  assert.deepEqual(repo.model.problems, []);
});

// ---- the workflow (TND-0005, TND-0006)

test('workflow: every allowed move works and every other is refused without a trace', async () => {
  for (const from of Object.keys(W.STATES)) {
    for (const to of Object.keys(W.STATES)) {
      const repo = await world();
      const t = await create(repo, { state: from }), before = snapshot(repo);
      if (W.can_move(from, to)) {
        assert.equal((await S.change_state(repo, EDITOR, t.id, to)).state, to);
      } else {
        await assert.rejects(S.change_state(repo, EDITOR, t.id, to), refused('TendersError', /^A tender in .* can't go to .*\. Allowed: .*\.$/));
        assert.equal(snapshot(repo), before);
      }
    }
  }
});

test('workflow: the refusal says what is allowed; a closed tender says it is closed; unknown states', async () => {
  const repo = await world();
  const t = await create(repo, { state: 'lead' });
  await assert.rejects(S.change_state(repo, EDITOR, t.id, 'sucesso'), refused('TendersError', /^A tender in Lead can't go to Sucesso\. Allowed: Go, Cancelado\.$/));
  const closed = await create(repo, { state: 'perdido' });
  await assert.rejects(S.change_state(repo, EDITOR, closed.id, 'lead'), refused('TendersError', /Allowed: none \(it is closed\)\.$/));
  for (const bad of ['nope', '', null, '__proto__', 'toString']) {
    await assert.rejects(S.change_state(repo, EDITOR, t.id, bad), refused('TendersError', /^That is not a state of the workflow\.$/));
  }
  await assert.rejects(S.change_state(repo, VIEWER, t.id, 'go'), refused('Forbidden'));
});

test('workflow: leaving a state sets the real date of its phase to today when empty, keeps one already there', async () => {
  const repo = await world();
  const t = await create(repo, { state: 'go', real_go: '2026-01-02' });
  await S.change_state(repo, EDITOR, t.id, 'start');
  assert.equal(phase(repo, t.id, 'go').real_on, '2026-01-02');
  await S.change_state(repo, EDITOR, t.id, 'modelacao');
  assert.equal(phase(repo, t.id, 'start').real_on, TODAY);
  // states without a phase fill nothing; tdc and base both close the done phase
  const lead = await create(repo, { state: 'lead' });
  await S.change_state(repo, EDITOR, lead.id, 'go');
  assert.ok(Object.values(get(repo, lead.id).phases).every((p) => p.real_on === null));
  for (const via of ['tdc', 'base']) {
    const x = await create(repo, { state: via });
    await S.change_state(repo, EDITOR, x.id, via === 'tdc' ? 'base' : 'sucesso');
    assert.equal(phase(repo, x.id, 'done').real_on, TODAY);
  }
});

test('workflow: each change is recorded with who, from and to, in Lisbon\'s today; without a person too', async () => {
  const repo = await world();
  const t = await create(repo, { state: 'lead' });
  await S.change_state(repo, EDITOR, t.id, 'go');
  await S.change_state(repo, NOBODY, t.id, 'start');
  assert.deepEqual(get(repo, t.id).events.map((e) => [e.from_state, e.to_state, e.text, e.author]),
    [['lead', 'go', 'Lead → Go', 'JPM'], ['go', 'start', 'Go → Start', '']]);
  // late in the evening of the 15th in UTC is already the 16th in Lisbon in summer
  let t2 = Date.UTC(2026, 5, 15, 23, 30);
  const late = new Repo(repo.storage, { now: () => (t2 += 1000) });
  await late.load();
  await S.change_state(late, EDITOR, t.id, 'modelacao');
  assert.equal(late.model.tender.get(t.id).phases.start.real_on, '2026-06-16');
});

// ---- replanning (TND-0007)

test('replan: the due dates are the real Go date plus the offsets of the type; the others and real dates untouched', async () => {
  const repo = await world();
  const t = await create(repo, { tender_type: 'y1', real_go: '2024-02-28', due_reqs: '2024-05-05', due_start: '2000-01-01', real_start: '2024-03-01' });
  assert.equal(await S.replan(repo, EDITOR, t.id), 3);
  const p = get(repo, t.id).phases;
  assert.deepEqual([p.go.due_on, p.start.due_on, p.contr.due_on, p.reqs.due_on, p.start.real_on], ['2024-02-28', '2024-03-09', '2024-04-13', '2024-05-05', '2024-03-01']);
  const before = snapshot(repo);
  await S.replan(repo, EDITOR, t.id); // twice gives the same dates
  assert.equal(snapshot(repo).replace(/T10:00:\d\dZ/g, ''), before.replace(/T10:00:\d\dZ/g, ''));
  // across a year end
  await S.save_tender(repo, EDITOR, t.id, { tender_type: 'y1', real_go: '2025-12-31' });
  await S.replan(repo, EDITOR, t.id);
  assert.equal(phase(repo, t.id, 'start').due_on, '2026-01-10');
});

test('replan: refusals change nothing', async () => {
  const repo = await world();
  const none = await create(repo, {}), empty = await create(repo, { tender_type: 'y2', real_go: '2026-01-01' });
  const nogo = await create(repo, { tender_type: 'y1' }), far = await create(repo, { tender_type: 'y3', real_go: '2026-01-01' });
  const before = snapshot(repo);
  await assert.rejects(S.replan(repo, EDITOR, none.id), refused('TendersError', /^Choose the procedure type first\.$/));
  await assert.rejects(S.replan(repo, EDITOR, empty.id), refused('TendersError', /^The procedure type AD has no phase offsets\.$/));
  await assert.rejects(S.replan(repo, EDITOR, nogo.id), refused('TendersError', /^Set the real date of the Go phase first: the due dates count from it\.$/));
  await assert.rejects(S.replan(repo, EDITOR, far.id), refused('TendersError', /after the year 9999/));
  await assert.rejects(S.replan(repo, VIEWER, nogo.id), refused('Forbidden'));
  assert.equal(snapshot(repo), before);
});

// ---- the plan edited on the Gantt (TND-0018)

test('plan: preview and apply a push; the base must be the dates as read; nothing to change; refusals', async () => {
  const repo = await world();
  const t = await create(repo, { real_go: '2026-01-01', due_start: '2026-01-11', due_reqs: '2026-02-10' });
  const base = S.plan_base(get(repo, t.id));
  assert.equal(base, '2026-01-11,2026-02-10,,,,,,');
  const rows = S.plan_preview(repo.model, t.id, 'push', 'start', '2026-01-21', base);
  assert.deepEqual(rows.map((r) => [r[1], r[2], r[3], r[4]]), [['Início', '2026-01-11', '2026-01-21', 10], ['Requisitos', '2026-02-10', '2026-02-20', 10]]);
  assert.equal(await S.apply_plan(repo, EDITOR, t.id, 'push', 'start', '2026-01-21', base), 2);
  assert.equal(phase(repo, t.id, 'reqs').due_on, '2026-02-20');
  const before = snapshot(repo);
  await assert.rejects(S.apply_plan(repo, EDITOR, t.id, 'push', 'start', '2026-01-21', base), refused('TendersError', /changed by someone else meanwhile/));
  await assert.rejects(S.apply_plan(repo, EDITOR, t.id, 'push', 'start', '2026-01-21'), refused('TendersError', /^Nothing to change: the dates are the same\.$/));
  await assert.rejects(S.apply_plan(repo, EDITOR, t.id, 'pull', 'start', '2026-01-21'), refused('TendersError', /^Choose Push or Squeeze\.$/));
  await assert.rejects(S.apply_plan(repo, EDITOR, t.id, 'push', 'go', '2026-01-21'), refused('TendersError', /^Choose a phase of the plan\.$/));
  for (const end of ['2026-02-30', '21/01/2026', '', null]) {
    await assert.rejects(S.apply_plan(repo, EDITOR, t.id, 'squeeze', 'start', end), refused('TendersError', /^The date must be a day, YYYY-MM-DD\.$/));
  }
  await assert.rejects(S.apply_plan(repo, VIEWER, t.id, 'push', 'start', '2026-01-30'), refused('Forbidden'));
  assert.equal(snapshot(repo), before);
});

test('plan: a due date pushed past the year 9999 or before the year 1 is refused, as the original fails (OverflowError); nothing is written', async () => {
  const repo = await world();
  const far = await create(repo, { real_go: '9999-01-01', due_start: '9999-01-20', due_reqs: '9999-02-20', due_ismn: '9999-03-20' });
  const base = S.plan_base(get(repo, far.id));
  assert.throws(() => S.plan_preview(repo.model, far.id, 'push', 'reqs', '9999-12-31', base), refused('TendersError', /^The due date of ISMN would be after the year 9999\.$/));
  // up to the last day is a day
  assert.deepEqual(S.plan_preview(repo.model, far.id, 'push', 'ismn', '9999-12-31', base).map((r) => r[3]), ['9999-12-31']);
  // a later due date before an earlier one, pushed back: it would fall before the year 1
  const early = await create(repo, { real_go: '0001-01-01', due_start: '0001-01-10', due_reqs: '0001-01-05' });
  const before = snapshot(repo);
  await assert.rejects(S.apply_plan(repo, EDITOR, early.id, 'push', 'start', '0001-01-02'), refused('TendersError', /^The due date of Requisitos would be before the year 1\.$/));
  await assert.rejects(S.apply_plan(repo, EDITOR, far.id, 'push', 'start', '9999-12-31'), refused('TendersError', /^The due date of Requisitos would be after the year 9999\.$/));
  assert.equal(snapshot(repo), before);
});

test('plan and replan read the folder again first: a due date changed outside refuses the plan; a Go date changed outside is the one replanned from', async () => {
  const repo = await world();
  const t = await create(repo, { tender_type: 'y1', real_go: '2026-01-01', due_start: '2026-01-11', due_reqs: '2026-02-10' });
  const base = S.plan_base(get(repo, t.id));
  const other = new Repo(repo.storage, { now: () => Date.UTC(2026, 0, 2) });
  await other.load();
  await S.save_tender(other, EDITOR, t.id, { tender_type: 'y1', real_go: '2026-01-01', due_start: '2026-01-12', due_reqs: '2026-02-10' });
  await assert.rejects(S.apply_plan(repo, EDITOR, t.id, 'push', 'start', '2026-01-21', base), refused('TendersError', /changed by someone else meanwhile/));
  assert.equal(phase(repo, t.id, 'start').due_on, '2026-01-12', 'the model is the folder as it is now');
  await S.save_tender(other, EDITOR, t.id, { tender_type: 'y1', real_go: '2026-03-01', due_start: '2026-01-12' });
  assert.equal(await S.replan(repo, EDITOR, t.id), 3);
  assert.equal(phase(repo, t.id, 'go').due_on, '2026-03-01');
});

// ---- the real dates of the grid (TND-0034)

const cell = (from, to) => ({ from, to });
test('real dates: one and many tenders, several phases, set, changed and emptied; the rest of the tender stays', async () => {
  const repo = await world();
  const a = await create(repo, { aka: 'A', state: 'go', real_go: '2026-01-01', due_go: '2026-01-01', due_start: '2026-02-01', notes: 'n' }), b = await create(repo, { aka: 'B' });
  const was = get(repo, a.id), bText = repo.storage.files[file(b.id)].text;
  assert.deepEqual(await S.set_real_dates(repo, EDITOR, { [a.id]: { start: cell('', '2026-02-03') } }), [a.id]);
  assert.equal(repo.storage.files[file(b.id)].text, bText, 'only the tender changed is written');
  assert.deepEqual(phase(repo, a.id, 'start'), { due_on: '2026-02-01', real_on: '2026-02-03' });
  assert.deepEqual(await S.set_real_dates(repo, ADMIN, { [b.id]: { go: cell('', '2028-02-29'), handover: cell('', '9999-12-31') }, [a.id]: { go: cell('2026-01-01', ''), start: cell('2026-02-03', '0001-01-01') } }), [a.id, b.id]);
  assert.equal(phase(repo, a.id, 'go').real_on, null);
  assert.equal(phase(repo, a.id, 'go').due_on, '2026-01-01');
  assert.equal(phase(repo, a.id, 'start').real_on, '0001-01-01');
  assert.equal(phase(repo, b.id, 'go').real_on, '2028-02-29');
  assert.equal(phase(repo, b.id, 'handover').real_on, '9999-12-31');
  const now = get(repo, a.id);
  assert.deepEqual([now.state, now.notes, now.events, now.journal], [was.state, was.notes, was.events, was.journal]);
});

test('real dates: a date that is already the one asked writes nothing', async () => {
  const repo = await world();
  const t = await create(repo, { real_go: '2026-01-01' }), before = snapshot(repo);
  assert.deepEqual(await S.set_real_dates(repo, EDITOR, { [t.id]: { go: cell('', '2026-01-01'), start: cell('', '') } }), []);
  assert.equal(snapshot(repo), before);
});

test('real dates: refused whole, writing nothing: roles, nothing asked, no phase, no day, a tender gone, too many, a request not understood', async () => {
  const repo = await world();
  const t = await create(repo, { aka: 'A' }), good = { start: cell('', '2026-02-03') }, before = snapshot(repo);
  const no = async (cells, re, actor = EDITOR, name = 'TendersError') => {
    await assert.rejects(S.set_real_dates(repo, actor, cells), refused(name, re));
    assert.equal(snapshot(repo), before);
  };
  await no({ [t.id]: good }, /Only an editor/, VIEWER, 'Forbidden');
  await no({ [t.id]: good }, /Only an editor/, null, 'Forbidden');
  for (const c of [{}, null, undefined, [], 'x']) await no(c, /^Nothing to change\.$/);
  await no({ [t.id]: { nothing: cell('', '2026-02-03') } }, /Choose a phase/);
  await no({ [t.id]: Object.assign({ constructor: cell('', '2026-02-03') }, good) }, /Choose a phase/);
  for (const d of ['2026-02-30', '03/02/2026', '0000-01-01', 'x', '<b>', ' ']) {
    await no({ [t.id]: Object.assign({ go: cell('', d) }, good) }, /^The real date of Go of 'A' must be a day/);
  }
  for (const c of [null, 'x', [], { to: '2026-01-01' }, { from: '', to: null }, { from: 1, to: '2026-01-01' }]) await no({ [t.id]: { go: c } }, /not understood/);
  for (const c of [null, 'x', []]) await no({ [t.id]: c }, /not understood/);
  for (const id of ['gone', 'constructor', '../x']) await no({ [t.id]: good, [id]: good }, /A tender no longer exists, so nothing was saved/);
  await no(Object.fromEntries(Array.from({ length: 501 }, (_, i) => ['n' + i, good])), /At most 500 tenders/);
});

test('real dates: the folder is read again first: a date changed outside refuses all, another change outside is kept, a tender deleted outside refuses', async () => {
  const repo = await world();
  const a = await create(repo, { aka: 'A' }), b = await create(repo, { aka: 'B' });
  const other = new Repo(repo.storage, { now: () => Date.UTC(2026, 0, 2) });
  await other.load();
  await S.save_tender(other, EDITOR, a.id, { aka: 'A2', real_go: '2026-01-07' });
  const before = snapshot(repo);
  await assert.rejects(S.set_real_dates(repo, EDITOR, { [b.id]: { go: cell('', '2026-01-01') }, [a.id]: { go: cell('', '2026-01-01') } }),
    refused('TendersError', /Go of 'A2' was changed elsewhere meanwhile, and is now 2026-01-07/));
  assert.equal(snapshot(repo), before);
  await S.save_tender(other, EDITOR, a.id, { aka: 'A3', real_go: '2026-01-07' });
  await S.set_real_dates(repo, EDITOR, { [a.id]: { start: cell('', '2026-01-09') } });
  assert.equal(get(repo, a.id).aka, 'A3');
  assert.equal(phase(repo, a.id, 'go').real_on, '2026-01-07');
  assert.equal(phase(repo, a.id, 'start').real_on, '2026-01-09');
  await other.refresh();
  await S.delete_tender(other, ADMIN, b.id);
  await assert.rejects(S.set_real_dates(repo, EDITOR, { [b.id]: { go: cell('', '2026-01-01') } }), refused('TendersError', /no longer exists/));
});

test('real dates: the second of two files fails: the first is saved and said, and the model is the folder', async () => {
  const repo = await world();
  const a = await create(repo), b = await create(repo);
  const mend = failing(repo.storage, file(b.id)), cells = { [a.id]: { go: cell('', '2026-01-01') }, [b.id]: { go: cell('', '2026-01-02') } };
  await assert.rejects(S.set_real_dates(repo, EDITOR, cells), (e) => e.code === 'partial' && e.paths[0] === file(a.id) && e.failed === file(b.id));
  assert.equal(phase(repo, a.id, 'go').real_on, '2026-01-01');
  assert.equal(phase(repo, b.id, 'go').real_on, null);
  mend();
  assert.deepEqual(await S.set_real_dates(repo, EDITOR, cells), [b.id], 'tried again, only what was missing is written');
});

test('real dates: a tender whose file has a problem is not written, nor the others with it', async () => {
  const repo = await world({ 'tenders/x.toml': 'schema = 1\nstate = "go"\naka = "X"\nprice_base = "abc"\n' });
  const a = await create(repo), before = snapshot(repo);
  await assert.rejects(S.set_real_dates(repo, EDITOR, { [a.id]: { go: cell('', '2026-01-01') }, x: { go: cell('', '2026-01-01') } }), (e) => e.code === 'blocked');
  assert.equal(snapshot(repo), before);
});

// ---- archive and the changes of state (test_events)

test('archive: a line without states; no change, no line; corrections by an administrator keep the states', async () => {
  const repo = await world();
  const t = await create(repo, { state: 'lead' });
  await S.set_archived(repo, EDITOR, t.id, true);
  const before = snapshot(repo);
  await S.set_archived(repo, EDITOR, t.id, true);
  assert.equal(snapshot(repo), before);
  await S.set_archived(repo, EDITOR, t.id, false);
  await S.change_state(repo, EDITOR, t.id, 'go');
  assert.deepEqual(get(repo, t.id).events.map((e) => [e.from_state, e.to_state, e.text]), [['', '', 'Archived'], ['', '', 'Restored'], ['lead', 'go', 'Lead → Go']]);
  const ev = get(repo, t.id).events[2];
  const u = await S.update_event(repo, ADMIN, t.id, ev.id, { date: '2026-06-01', time: '08:30', author: 'X', text: 'Decidido' });
  assert.deepEqual([u.at, u.author, u.text, u.from_state, u.to_state], ['2026-06-01T07:30:00Z', 'X', 'Decidido', 'lead', 'go']);
  await assert.rejects(S.update_event(repo, EDITOR, t.id, ev.id, { date: '2026-06-01', text: 'x' }), refused('Forbidden'));
  await assert.rejects(S.update_event(repo, ADMIN, t.id, ev.id, { date: '2026-06-01', text: '' }), formError('text', /obrigatório/));
  await assert.rejects(S.update_event(repo, ADMIN, t.id, 'nope', { date: '2026-06-01', text: 'x' }), refused('NotFound'));
});

// ---- delete (TND-0009)

test('delete: a tender a contract comes from can\'t be deleted, and the refusal names the contracts', async () => {
  const repo = await world();
  const t = await create(repo, { aka: 'T' });
  await repo.storage.write('contracts/c1.toml', 'schema = 1\nnumber = "1"\ntender = "' + t.id + '"\n');
  await repo.storage.write('contracts/c2.toml', 'schema = 1\nnumber = "2"\ntender = "' + t.id + '"\n');
  await repo.refresh();
  await assert.rejects(S.delete_tender(repo, ADMIN, t.id), (e) => e.name === 'TendersError' &&
    e.message === "'T' is used by 2 contracts, so it can't be deleted." && e.blockers.length === 2);
  await repo.storage.remove('contracts/c2.toml');
  await repo.storage.write('contracts/c1.toml', 'bad =');
  await repo.refresh();
  await assert.rejects(S.delete_tender(repo, ADMIN, t.id), refused('Unreadable', /contracts\/c1\.toml/));
  await assert.rejects(S.delete_tender(repo, EDITOR, t.id), refused('Forbidden'));
  assert.ok(repo.model.tender.has(t.id));
});

test('delete: its lot links go, its shared entries move to the next tender, entries elsewhere forget it', async () => {
  const repo = await world();
  const a = await create(repo, { aka: 'A' }), b = await create(repo, { aka: 'B', lots: [a.id] }), c = await create(repo, { aka: 'C', lots: [a.id] });
  const own = await S.add_journal_entry(repo, EDITOR, a.id, { date: '2026-06-01', description: 'only A' });
  const shared = await S.add_journal_entry(repo, EDITOR, a.id, { date: '2026-06-02', description: 'A, B and C', common: true, todo: true });
  const elsewhere = await S.add_journal_entry(repo, EDITOR, b.id, { date: '2026-06-03', description: 'B and A', common: true });
  assert.deepEqual(shared.also, [b.id, c.id].sort());
  // the first write fails: nothing is removed
  const first = [b.id, c.id].sort()[0];
  const restore = failing(repo.storage, file(first));
  await assert.rejects(S.delete_tender(repo, ADMIN, a.id), (e) => e.code === 'write' || e.code === 'partial');
  assert.ok(repo.model.tender.has(a.id));
  restore();
  await S.delete_tender(repo, ADMIN, a.id);
  assert.ok(!repo.model.tender.has(a.id));
  assert.deepEqual([get(repo, b.id).lots, get(repo, c.id).lots], [[], []]);
  const holder = get(repo, first), other = [b.id, c.id].find((x) => x !== first);
  const moved = holder.journal.find((e) => e.id === shared.id);
  assert.deepEqual(moved.also, [other]);
  assert.equal(moved.kind, 'todo');
  assert.deepEqual(repo.model.refs.tendersOfEntry.get(shared.id), [first, other]);
  assert.deepEqual(get(repo, b.id).journal.find((e) => e.id === elsewhere.id).also, []);
  assert.ok(!repo.model.refs.tendersOfEntry.has(own.id));
  assert.deepEqual(repo.model.problems, []);
});

// ---- the journal of a tender (test_journal)

test('journal: an entry common to the lots goes to them too and says so; without lots or unticked, only here', async () => {
  const repo = await world();
  const a = await create(repo, { aka: 'A', state: 'contrato' }), b = await create(repo, { aka: 'B', lots: [a.id] }), solo = await create(repo, { aka: 'S' });
  assert.equal(S.common_default(get(repo, a.id)), false);
  assert.equal(S.common_default(get(repo, b.id)), true);
  const e = await S.add_journal_entry(repo, EDITOR, a.id, { date: '2026-06-01', description: 'x', common: 'on' });
  assert.deepEqual(e.also, [b.id]);
  const rows = S.journal_rows(repo.model, b.id, TODAY);
  assert.deepEqual(rows.map((r) => [r.text, r.shared.map((t) => t.id)]), [['x', [a.id]]]);
  assert.deepEqual((await S.add_journal_entry(repo, EDITOR, a.id, { date: '2026-06-01', description: 'y' })).also, []);
  assert.deepEqual((await S.add_journal_entry(repo, EDITOR, solo.id, { date: '2026-06-01', description: 'z', common: true })).also, []);
});

test('journal: a shared entry is changed, completed, given notes and deleted from any of its tenders, for all', async () => {
  const repo = await world();
  const a = await create(repo, { aka: 'A' }), b = await create(repo, { aka: 'B', lots: [a.id] }), c = await create(repo, { aka: 'C' });
  const e = await S.add_journal_entry(repo, EDITOR, a.id, { date: '2026-06-01', description: 'x', common: true, todo: true });
  await S.update_journal_entry(repo, EDITOR, b.id, e.id, { date: '2026-06-02', description: 'changed from B' });
  assert.equal(get(repo, a.id).journal[0].description, 'changed from B');
  assert.equal(get(repo, a.id).journal[0].kind, 'todo');
  await S.complete_journal_todo(repo, EDITOR, b.id, e.id, true);
  await S.update_journal_notes(repo, EDITOR, b.id, e.id, '<p>shared notes</p>');
  assert.equal(S.journal_rows(repo.model, a.id, TODAY)[0].body, '<p>shared notes</p>');
  assert.equal(S.journal_rows(repo.model, a.id, TODAY)[0].status, 'done');
  await assert.rejects(S.update_journal_entry(repo, EDITOR, c.id, e.id, { date: '2026-06-02', description: 'y' }), refused('NotFound'));
  await assert.rejects(S.delete_journal_entry(repo, EDITOR, b.id, e.id), refused('Forbidden'));
  await S.delete_journal_entry(repo, ADMIN, b.id, e.id);
  assert.deepEqual([get(repo, a.id).journal, S.journal_rows(repo.model, b.id, TODAY)], [[], []]);
});

test('journal: refusals write nothing; entries and changes of state together, newest first', async () => {
  const repo = await world();
  const t = await create(repo, {}), before = snapshot(repo);
  await assert.rejects(S.add_journal_entry(repo, EDITOR, t.id, { date: '2026-06-01', description: '  ' }), formError('description', /obrigatório/));
  await assert.rejects(S.add_journal_entry(repo, EDITOR, t.id, { date: '2026-06-01', description: 'x', author: 'p9' }), formError('author', /Esse valor/));
  await assert.rejects(S.add_journal_entry(repo, EDITOR, t.id, { date: '2026-06-01', description: 'x', body: 'a'.repeat(100001) }), refused('TendersError', /too long/));
  await assert.rejects(S.add_journal_entry(repo, VIEWER, t.id, { date: '2026-06-01', description: 'x' }), refused('Forbidden'));
  assert.equal(snapshot(repo), before);
  assert.deepEqual(S.journal_rows(repo.model, t.id, TODAY), []);
  await S.add_journal_entry(repo, EDITOR, t.id, { date: '2026-06-14', description: 'yesterday' });
  await S.change_state(repo, EDITOR, t.id, 'go');
  await S.add_journal_entry(repo, EDITOR, t.id, { date: '2026-06-15', description: 'today' });
  assert.deepEqual(S.journal_rows(repo.model, t.id, TODAY).map((r) => [r.date, r.time, r.text]),
    [['2026-06-15', '11:00', 'Lead → Go'], ['2026-06-15', '', 'today'], ['2026-06-14', '', 'yesterday']]);
});

// M9 (uat-b F1): moments are kept to the second; two changes of the same second are listed as they were made, the
// later first, as the original (whose clock has microseconds) lists them; ids of new records sort in the order made
// @relation(TND-0013, scope=function)
// @relation(CTR-0017, scope=function)
test('journal: Archive and Restore in the same second are listed newest first, whatever their texts', async () => {
  const repo = await world();
  const t = await create(repo, {});
  const now = repo.instant.bind(repo), frozen = now();
  repo.instant = () => frozen;
  for (const step of [true, false, true, false]) await S.set_archived(repo, ADMIN, t.id, step);
  repo.instant = now;
  assert.deepEqual(S.journal_rows(repo.model, t.id, TODAY).map((r) => r.text), ['Restored', 'Archived', 'Restored', 'Archived']);
  // migrated ids (numbers) of the same second: by value, the larger first; an entry of the day after them (no clock)
  const ev = (id, text) => ({ id, at: '2026-06-15T10:00:00Z', author: 'X', from_state: '', to_state: '', text });
  const J = require('../app/js/services/journal.js');
  const rows = J.rows(repo.model, [{ id: 'e', date: '2026-06-15', description: 'note' }], [ev('9', 'B'), ev('10', 'A'), ev('2', 'C')], TODAY);
  assert.deepEqual(rows.map((r) => r.text), ['A', 'B', 'C', 'note']);
});

// ---- security review of M4b
// @relation(STO-0022, scope=file)
// @relation(STO-0023, scope=file)

test('delete: retried after its last step failed, no entry is written twice; nor with a copy written by hand', async () => {
  const repo = await world();
  const a = await create(repo, { aka: 'A' }), b = await create(repo, { aka: 'B', lots: [a.id] });
  const e = await S.add_journal_entry(repo, EDITOR, a.id, { date: '2026-06-01', description: 'shared', common: true });
  const remove = repo.storage.remove.bind(repo.storage);
  repo.storage.remove = async () => { throw new Error('locked'); };
  await assert.rejects(S.delete_tender(repo, ADMIN, a.id), (x) => x.code === 'partial');
  repo.storage.remove = remove;
  await S.delete_tender(repo, ADMIN, a.id);
  assert.ok(!repo.model.blocked.size, JSON.stringify(repo.model.problems));
  assert.deepEqual(get(repo, b.id).journal.map((x) => x.id), [e.id]);
  // a copy of a shared entry in another file, as a synchronisation client may leave one
  const c = await create(repo, { aka: 'C' }), d = await create(repo, { aka: 'D', lots: [c.id] });
  const f = await S.add_journal_entry(repo, EDITOR, c.id, { date: '2026-06-01', description: 'shared', common: true });
  const copy = repo.storage.files[file(c.id)].text.match(/\[\[journal\]\][\s\S]*$/)[0].replace(/also = \[[^\]]*\]\n/, '');
  await repo.storage.write(file(d.id), repo.storage.files[file(d.id)].text + '\n' + copy);
  await repo.refresh();
  await S.delete_tender(repo, ADMIN, c.id);
  assert.ok(!repo.model.blocked.size, JSON.stringify(repo.model.problems));
  assert.deepEqual(get(repo, d.id).journal.map((x) => x.id), [f.id]);
});

test('delete: refused while another tender file can\'t be read, as it may share entries or lots with it', async () => {
  const repo = await world();
  const a = await create(repo, { aka: 'A' });
  await repo.storage.write('tenders/u.toml', 'schema = 1\nlots = ["' + a.id + '"]\n'); // no state: not read
  await repo.refresh();
  await assert.rejects(S.delete_tender(repo, ADMIN, a.id), refused('Unreadable', /tenders\/u\.toml/));
  assert.ok(repo.model.tender.has(a.id));
});

test('save: a lot whose file can\'t be read for now is kept, not dropped', async () => {
  const repo = await world();
  const a = await create(repo, { aka: 'A' }), u = await create(repo, { aka: 'U' });
  await S.save_tender(repo, EDITOR, a.id, { lots: [u.id] });
  await repo.storage.write(file(u.id), 'not toml =');
  await repo.refresh();
  const after = await S.save_tender(repo, EDITOR, a.id, { aka: 'A2' });
  assert.deepEqual(after.lots, [u.id]);
});

// ---- Gate B: deleting a tender and the entries common to the lots, while files can't be read

// @relation(TND-0023, scope=function)
test('delete: retried after its removal failed, the receiving tender gets the entry as it is now, not the older copy', async () => {
  const repo = await world({
    'tenders/a1.toml': 'schema = 1\nstate = "lead"\naka = "A"\n[[journal]]\nid = "e1"\ndate = 2026-01-01\ndescription = "shared"\nkind = "todo"\nalso = ["b1", "c1"]\n',
    'tenders/b1.toml': 'schema = 1\nstate = "lead"\naka = "B"\n', 'tenders/c1.toml': 'schema = 1\nstate = "lead"\naka = "C"\n',
  });
  const remove = repo.storage.remove.bind(repo.storage);
  repo.storage.remove = async () => { throw new Error('file in use'); };
  await assert.rejects(S.delete_tender(repo, ADMIN, 'a1'), (x) => x.code === 'partial');
  repo.storage.remove = remove;
  // the model reads a1's copy (its file sorts first); the change and the completion are written there
  await S.update_journal_entry(repo, EDITOR, 'b1', 'e1', { date: '2026-01-02', description: 'shared, corrected' });
  await S.complete_journal_todo(repo, EDITOR, 'c1', 'e1', true);
  assert.equal(get(repo, 'a1').journal[0].description, 'shared, corrected');
  await S.delete_tender(repo, ADMIN, 'a1');
  const entry = get(repo, 'b1').journal;
  assert.equal(entry.length, 1);
  assert.deepEqual([entry[0].description, entry[0].date, !!entry[0].done_at, entry[0].also], ['shared, corrected', '2026-01-02', true, ['c1']]);
  assert.deepEqual(S.journal_rows(repo.model, 'c1', TODAY).map((r) => r.text), ['shared, corrected']);
  assert.deepEqual(repo.model.problems, []);
});

// @relation(TND-0023, scope=function)
test('delete: a copy the model ignores in the tender deleted still does not move over the one it uses', async () => {
  // b1 holds the entry the model uses (its file sorts first); a1... is z1 here, with an older copy of it
  const repo = await world({
    'tenders/b1.toml': 'schema = 1\nstate = "lead"\naka = "B"\n[[journal]]\nid = "e1"\ndate = 2026-01-01\ndescription = "current"\nalso = ["z1"]\n',
    'tenders/z1.toml': 'schema = 1\nstate = "lead"\naka = "Z"\n[[journal]]\nid = "e1"\ndate = 2026-01-01\ndescription = "older"\nalso = ["b1"]\n',
  });
  await S.delete_tender(repo, ADMIN, 'z1');
  assert.deepEqual(get(repo, 'b1').journal.map((e) => [e.description, e.also]), [['current', []]]);
});

// @relation(TND-0024, scope=function)
test('delete: refused while the tender\'s own file has a problem, as an entry it shares may have been left out', async () => {
  for (const entry of ['date = "soon"', 'date = 2026-01-01\nnote = "x"']) {
    const repo = await world({
      'tenders/a1.toml': 'schema = 1\nstate = "lead"\naka = "A"\n[[journal]]\nid = "e1"\n' + entry + '\ndescription = "shared"\nalso = ["b1"]\n',
      'tenders/b1.toml': 'schema = 1\nstate = "lead"\naka = "B"\n',
    });
    assert.ok(repo.model.blocked.has('tenders/a1.toml') && repo.model.tender.has('a1'));
    const before = snapshot(repo);
    await assert.rejects(S.delete_tender(repo, ADMIN, 'a1'), (e) => e.name === 'Unreadable' && e.paths[0] === 'tenders/a1.toml' &&
      /^'A' can't be deleted while its own file, tenders\/a1\.toml, is only partly understood: what was left out of it may be shared with other tenders\. Fix that file first/.test(e.message));
    assert.equal(snapshot(repo), before);
  }
});

// @relation(TND-0013, scope=function)
// @relation(TND-0023, scope=function)
test('delete: a moved entry keeps the tenders whose file is not there yet, which the reader shows it on when it arrives', async () => {
  const repo = await world({
    'tenders/a1.toml': 'schema = 1\nstate = "lead"\naka = "A"\n[[journal]]\nid = "e1"\ndate = 2026-01-01\ndescription = "shared"\nalso = ["b1", "c1", "zz"]\n',
    'tenders/c1.toml': 'schema = 1\nstate = "lead"\naka = "C"\n',
  });
  // b1's and zz's files have not arrived: the first tender that is there receives the entry, the others stay in `also`
  await S.delete_tender(repo, ADMIN, 'a1');
  assert.deepEqual(get(repo, 'c1').journal.map((e) => e.also), [['b1', 'zz']]);
  assert.ok(repo.model.problems.some((p) => p.level === 'warning' && /names tender zz, which does not exist/.test(p.message)));
  await repo.storage.write('tenders/zz.toml', 'schema = 1\nstate = "lead"\naka = "Z"\n');
  await repo.refresh();
  assert.deepEqual(S.journal_rows(repo.model, 'zz', TODAY).map((r) => [r.text, r.shared.map((t) => t.id)]), [['shared', ['c1']]]);
  // none of the others is there: nothing can receive it, and it goes with the tender
  const alone = await world({ 'tenders/a1.toml': 'schema = 1\nstate = "lead"\n[[journal]]\nid = "e1"\ndate = 2026-01-01\ndescription = "x"\nalso = ["zz"]\n' });
  await S.delete_tender(alone, ADMIN, 'a1');
  assert.deepEqual(Object.keys(alone.storage.files).filter((p) => p.startsWith('tenders/')), []);
});

// @relation(TND-0025, scope=function)
test('journal: an entry common to all the lots waits while a tender file may hide a lot; one for this tender only does not', async () => {
  const lots = { 'tenders/a1.toml': 'schema = 1\nstate = "lead"\naka = "A"\nlots = ["b1"]\n', 'tenders/b1.toml': 'schema = 1\nstate = "lead"\naka = "B"\n' };
  const common = { date: '2026-06-01', description: 'for all lots', common: 'on' };
  // not understood, a lot list not understood, in use for a moment
  const cases = [
    ['unread', { 'tenders/c1.toml': 'schema = 1\nstate = "lead"\nlots = ["a1"]\n<<<<<<<\n' }, /tenders\/c1\.toml is not understood: it may hold a lot of this tender\. Fix or remove that file first\./],
    ['no state', { 'tenders/c1.toml': 'schema = 1\nlots = ["a1"]\n' }, /tenders\/c1\.toml is not understood/],
    ['lots not understood', { 'tenders/c1.toml': 'schema = 1\nstate = "lead"\nlots = "a1"\n' }, /tenders\/c1\.toml is only partly understood: it may hold a lot of this tender/],
    ['own lots not understood', { 'tenders/a1.toml': 'schema = 1\nstate = "lead"\naka = "A"\nlots = ["b1", 5]\n' }, /tenders\/a1\.toml is only partly understood/],
  ];
  for (const [label, extra, re] of cases) {
    const repo = await world(Object.assign({}, lots, extra));
    const before = snapshot(repo);
    await assert.rejects(S.add_journal_entry(repo, EDITOR, 'a1', common), (e) => e.name === 'Unreadable' &&
      /^An entry common to all the lots can't be written while /.test(e.message) && re.test(e.message), label);
    assert.equal(snapshot(repo), before, label);
    // for this tender only, it is written (unless the tender's own file is the one with the problem: then nothing is)
    if (!extra['tenders/a1.toml']) assert.deepEqual((await S.add_journal_entry(repo, EDITOR, 'a1', { date: '2026-06-01', description: 'here' })).also, [], label);
  }
  // in use by another program for a moment: try again
  const repo = await world(Object.assign({}, lots, { 'tenders/c1.toml': 'schema = 1\nstate = "lead"\nlots = ["a1"]\n' }));
  const read = repo.storage.read.bind(repo.storage);
  repo.storage.read = async (p, max) => { if (p === 'tenders/c1.toml') { const e = new Error('busy'); e.name = 'NotReadableError'; throw e; } return read(p, max); };
  await repo.refresh();
  await assert.rejects(S.add_journal_entry(repo, EDITOR, 'a1', common), (e) => e.name === 'Unreadable' &&
    /tenders\/c1\.toml could not be read just now: it may hold a lot of this tender\. Try again in a moment/.test(e.message));
  repo.storage.read = read;
  await repo.refresh();
  assert.deepEqual((await S.add_journal_entry(repo, EDITOR, 'a1', common)).also, ['b1', 'c1']);
  // a tender file blocked for a reason that can't hide a lot holds nothing back; nor does a contract file
  const other = await world(Object.assign({}, lots, { 'tenders/c1.toml': 'schema = 1\nstate = "lead"\naka = 5\n', 'contracts/x.toml': 'bad =' }));
  assert.ok(other.model.blocked.has('tenders/c1.toml'));
  assert.deepEqual((await S.add_journal_entry(other, EDITOR, 'a1', common)).also, ['b1']);
});

// M9 audit (F11): every action that changes a journal entry checks the role again; a viewer, or nobody chosen, writes
// nothing (the pages hide the controls, the services refuse all the same)
// @relation(STO-0007, scope=function)
// @relation(TND-0014, scope=function)
test('journal: changing, completing and giving notes to an entry are refused to a viewer and to nobody; nothing written', async () => {
  const repo = await world();
  const t = await create(repo, {});
  const e = await S.add_journal_entry(repo, EDITOR, t.id, { date: '2026-06-01', description: 'x', todo: true });
  const before = snapshot(repo);
  for (const actor of [VIEWER, null, { person: 'p3', role: 'none' }]) {
    await assert.rejects(S.update_journal_entry(repo, actor, t.id, e.id, { date: '2026-06-02', description: 'y' }), refused('Forbidden'));
    await assert.rejects(S.update_journal_notes(repo, actor, t.id, e.id, '<p>n</p>'), refused('Forbidden'));
    await assert.rejects(S.complete_journal_todo(repo, actor, t.id, e.id, true), refused('Forbidden'));
  }
  assert.equal(snapshot(repo), before);
  assert.equal((await S.update_journal_entry(repo, EDITOR, t.id, e.id, { date: '2026-06-02', description: 'y', todo: true })).description, 'y');
});
