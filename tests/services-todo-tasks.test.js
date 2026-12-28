// Todos moved to tasks and a journal entry written with a task (T5), over folders in memory: one folder for both and two
// folders; no todo, one, many, done and open; owners that are nobody, gone or not in the tasks folder; a todo of several
// tenders; ids taken or too long; each role; a write that fails, first or second, and the move done again.
// @relation(INT-0010, scope=file)
// @relation(INT-0011, scope=file)
// @relation(INT-0009, scope=file)
// @relation(STO-0020, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const TT = require('../app/js/services/todo-tasks.js');
const CS = require('../app/js/services/contracts.js');
const TODOS = require('../app/js/services/todos.js');
const { Repo } = require('../app/js/repo.js');
const TF = require('../app/js/ui/tasks-folder.js');
const { MemoryStorage } = require('../app/js/storage.js');

const T = H.toml;
const ADMIN = { person: 'a', role: 'admin' }, EDITOR = { person: 'e', role: 'editor' }, VIEWER = { person: 'v', role: 'viewer' };
function journal(list) {
  return list.map((e) => '\n[[journal]]\n' + Object.entries(Object.assign({ created_at: '2025-01-01T09:00:00Z', author_name: 'X', kind: 'todo', date: '2025-01-01' }, e))
    .map(([k, v]) => k + ' = ' + (Array.isArray(v) ? JSON.stringify(v) : /^(date|due)$/.test(k) || /_at$/.test(k) ? v : T(v))).join('\n') + '\n').join('');
}
const contract = (list, number = '1/2025') => `number = "${number}"\naka = "Um"\n` + journal(list);
const people = [{ id: 'p1', ref: 'JPM', name: 'João' }, { id: 'p2', ref: 'ana' }];
const TASKS = { 'tasks/tasks.toml': 'schema = 1\n' };
const THERE = Object.assign({ 'settings.toml': 'schema = 1\n[roles]\n7 = "editor"\n', 'people.toml': 'schema = 1\n[[people]]\nid = "7"\nref = " jpm "\n[[people]]\nid = "8"\nref = "ADM"\n' }, TASKS);

// A storage whose write of the paths `fail` matches is refused; `writes`: the paths written, in order.
class Storage extends MemoryStorage {
  constructor(texts) { super(texts); this.fail = null; this.writes = []; }
  async write(path, ...rest) { if (this.fail && this.fail.test(path)) throw new Error('disk full'); this.writes.push(path); return super.write(path, ...rest); }
  put(path, text) { return super.write(path, text); } // another program
}
// {repo, side, data, there}: `apart` for two folders
async function world(opts = {}) {
  const clock = () => (world.t = (world.t || Date.UTC(2026, 0, 1)) + 1000);
  const data = new Storage(H.folder({ people, contracts: opts.contracts || {}, tenders: opts.tenders || {}, extra: opts.apart ? {} : Object.assign({}, TASKS, opts.tasks) }));
  const repo = new Repo(data, { now: clock });
  await repo.load();
  if (!opts.apart) return { data, there: data, repo, side: { repo, actor: ADMIN, same: true } };
  const there = new Storage(Object.assign({}, THERE, opts.tasks)), second = new Repo(there, { now: clock, only: TF.KINDS });
  await second.load();
  return { data, there, repo, side: { repo: second, actor: { person: '7', role: 'editor' }, same: false } };
}
const plan = (w) => TT.plan(w.repo.model, w.side.repo.model, w.side.same);
const keys = (w) => plan(w).map((r) => r.key);
const move = (w, which, actor = ADMIN) => TT.move(w.repo, actor, w.side, which || keys(w));
const tasks = (w) => w.side.repo.model.tasks;
const entry = (w, c, id) => w.repo.model.contract.get(c).journal.find((e) => e.id === id);
const clean = (m) => assert.deepEqual(m.problems, []);
const both = (name, fn) => { for (const apart of [false, true]) test(name + (apart ? ' (two folders)' : ' (one folder)'), () => fn(apart)); };

/* ---------- moving ---------- */

both('no todo: nothing to move, and nothing is written', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([{ id: 'n', kind: 'note', description: 'Nota' }]) } });
  assert.deepEqual(plan(w), []);
  assert.deepEqual(await move(w), { moved: [], failed: null, left: 0, gone: 0 });
  assert.deepEqual([w.data.writes, w.there.writes], [[], []]);
});

both('one open todo: its task has every field a todo has, the entry stays as a note; again: nothing', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([{ id: 'j1', description: 'Pedir [[contract:1/2025]]', owner: 'p1', due: '2025-02-01', author: 'a', author_name: 'ADM', body: '<p>Texto</p>' }]) } });
  const before = entry(w, 'c1', 'j1'), r = await move(w);
  assert.equal(r.moved.length, 1);
  const t = tasks(w)[0];
  assert.equal(t.notes, 'Pedir [[contract:1/2025]]');
  assert.deepEqual([t.id, t.title, t.status, t.due, t.assignee, t.links, t.created_at, t.created_by, t.done_at, t.archived, t.position],
    ['todo-c-j1', 'Pedir 1/2025', 'todo', '2025-02-01', apart ? '7' : 'p1', ['contract:c1'], '2025-01-01T09:00:00Z', apart ? '8' : 'a', null, false, null]);
  const after = entry(w, 'c1', 'j1');
  assert.deepEqual(after, Object.assign({}, before, { kind: 'note', owner: null, due: null, done_at: null }));
  assert.ok(w.there.writes.concat(w.data.writes)[0].startsWith('tasks/items/'), 'the task first');
  clean(w.repo.model); clean(w.side.repo.model);
  const again = new Repo(w.there, apart ? { only: TF.KINDS } : {});
  await again.load();
  assert.deepEqual(again.model.tasks, tasks(w), 'read back as written');
  assert.deepEqual(TODOS.todo_rows(w.repo.model, '2026-01-01', 'all'), []);
  const n = w.data.writes.length;
  assert.deepEqual(await move(w, ['contract:c1:j1']), { moved: [], failed: null, left: 0, gone: 1 });
  assert.equal(w.data.writes.length, n);
});

both('many, done and open, without an owner, with one who is gone or not there: only the ticked ones move', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([{ id: 'done', description: 'Feita', done_at: '2025-03-01T10:00:00Z' }, { id: 'gone', description: 'Sem pessoa', owner: 'zz' },
    { id: 'ana', description: 'Da ana', owner: 'p2' }]), c2: contract([{ id: 'stay', description: 'Fica' }], '2/2025') } });
  const rows = Object.fromEntries(plan(w).map((r) => [r.entry.id, r]));
  assert.deepEqual([rows.done.owner, rows.done.assignee, rows.gone.owner, rows.gone.assignee, rows.ana.owner, rows.ana.assignee], ['', null, 'zz', null, 'ana', apart ? null : 'p2']);
  assert.equal((await move(w, keys(w).filter((k) => !k.endsWith('stay')))).moved.length, 3);
  const done = w.side.repo.model.task.get('todo-c-done');
  assert.deepEqual([done.status, done.done_at, done.done_by], ['done', '2025-03-01T10:00:00Z', null]);
  assert.equal(entry(w, 'c1', 'done').done_at, null);
  assert.equal(entry(w, 'c2', 'stay').kind, 'todo');
  assert.equal(tasks(w).length, 3);
  clean(w.side.repo.model);
});

both('a todo of several tenders is one task that links to each, also one whose file is not there', async (apart) => {
  const w = await world({ apart, tenders: { t1: 'internal_id = "T-1"\nstate = "lead"\n' + journal([{ id: 'x', description: 'Comum', also: ['t2', 't9'] }]), t2: 'internal_id = "T-2"\nstate = "lead"\n' } });
  assert.deepEqual(keys(w), ['tender:t1:x']);
  await move(w);
  assert.deepEqual([tasks(w)[0].id, tasks(w)[0].links], ['todo-t-x', ['tender:t1', 'tender:t2', 'tender:t9']]);
  const e = w.repo.model.tender.get('t1').journal[0];
  assert.deepEqual([e.kind, e.also], ['note', ['t2', 't9']]);
  assert.deepEqual(TT.tasksOf(w.side.repo.model, 'tender', 't2').map((t) => t.id), ['todo-t-x']);
});

both('a description of 300 characters, one of blanks and one with markup', async (apart) => {
  const long = '😀'.repeat(300);
  const w = await world({ apart, contracts: { c1: contract([{ id: 'long', description: long }, { id: 'blank', description: '' }, { id: 'evil', description: H.HOSTILE }]) } });
  assert.equal((await move(w)).moved.length, 3);
  const title = (id) => w.side.repo.model.task.get('todo-c-' + id).title;
  assert.deepEqual([title('long'), title('blank'), title('evil')], [long, '(todo without a description)', H.HOSTILE]);
  assert.deepEqual(w.side.repo.model.problems.filter((p) => p.file.startsWith('tasks/')), []);
});

both('the entry not written: its task is there and says so; moving again finishes, with no second task', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([{ id: 'a1', description: 'Um' }]), c2: contract([{ id: 'b1', description: 'Dois' }], '2/2025'), c3: contract([{ id: 'c1', description: 'Três' }], '3/2025') } });
  const all = ['contract:c1:a1', 'contract:c2:b1', 'contract:c3:c1'];
  w.data.fail = /contracts\/c2/;
  const r = await move(w, all);
  assert.deepEqual([r.moved.map((x) => x.title), r.failed.row.title, r.failed.half, r.left, r.gone], [['Um'], 'Dois', true, 1, 0]);
  assert.match(r.failed.message, /disk full/);
  assert.deepEqual([entry(w, 'c1', 'a1').kind, entry(w, 'c2', 'b1').kind, entry(w, 'c3', 'c1').kind, tasks(w).length], ['note', 'todo', 'todo', 2]);
  const row = plan(w).find((x) => x.entry.id === 'b1');
  assert.deepEqual([row.task.id, row.differs, row.problem], ['todo-c-b1', [], '']);
  w.data.fail = null;
  const again = await move(w, all);
  assert.deepEqual([again.moved.length, again.gone, again.failed, tasks(w).length], [2, 1, null, 3]);
  assert.deepEqual(plan(w), []);
});

both('the task not written: the entry stays a todo and nothing is half done', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([{ id: 'j1', description: 'Um' }]) } });
  w.there.fail = /tasks\/items/;
  const r = await move(w);
  assert.deepEqual([r.moved.length, r.failed.half, entry(w, 'c1', 'j1').kind, tasks(w).length, w.data.writes.length], [0, false, 'todo', 0, 0]);
});

test('one folder: a contract changed elsewhere at that moment is not written over, nor its task written', async () => {
  const w = await world({ contracts: { c1: contract([{ id: 'j1', description: 'Um' }]) } });
  const save = w.repo.save;
  w.repo.save = async function (...a) { await MemoryStorage.prototype.write.call(w.data, 'contracts/c1.toml', 'schema = 1\n' + contract([{ id: 'j1', description: 'Outro' }])); return save.apply(this, a); };
  const r = await move(w);
  assert.deepEqual([r.failed.half, w.data.writes], [false, []]);
});

test('two folders: the tasks folder that can not be read stops it before anything, and is not said to be the data folder', async () => {
  const w = await world({ apart: true, contracts: { c1: contract([{ id: 'j1', description: 'Um' }]) } });
  w.side.repo.refresh = async () => { throw Object.assign(new Error('The tasks folder is gone.'), { name: 'RepoError', code: 'gone' }); };
  await assert.rejects(move(w), (e) => e.name === 'TasksFolder' && /^Nothing was moved\. The tasks folder is gone\./.test(e.message));
  assert.deepEqual(w.data.writes, []);
});

test('who may: an administrator of the contracts who may edit tasks', async () => {
  const w = await world({ apart: true, contracts: { c1: contract([{ id: 'j1', description: 'Um' }]) } });
  for (const actor of [EDITOR, VIEWER, null, {}]) await assert.rejects(move(w, null, actor), { name: 'Forbidden' });
  w.side.actor = { person: '7', role: 'viewer' };
  await assert.rejects(move(w), { name: 'Forbidden' });
  assert.deepEqual([w.data.writes, w.there.writes], [[], []]);
});

/* ---------- the ids ---------- */

both('the same entry id in two contracts: two tasks, each of its own, also after a stop between the two files', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([{ id: 'j1', description: 'Um' }]), c2: contract([{ id: 'j1', description: 'Dois' }], '2/2025') } });
  w.data.fail = /contracts\/c2/;
  assert.equal((await move(w, ['contract:c2:j1'])).failed.half, true);
  w.data.fail = null;
  const r = await move(w);
  assert.equal(r.moved.length, 2);
  assert.deepEqual(tasks(w).map((t) => [t.title, t.links[0]]).sort(), [['Dois', 'contract:c2'], ['Um', 'contract:c1']]);
});

test('an entry id of 40 characters, which leaves no room: another id, the same each time', async () => {
  const id = 'x'.repeat(40), rec = { id: 'c1' };
  assert.deepEqual(TT.idsOf('contract', rec, { id }), TT.idsOf('contract', rec, { id }));
  assert.equal(TT.idsOf('contract', rec, { id }).length, 1);
  assert.notDeepEqual(TT.idsOf('contract', { id: 'c2' }, { id }), TT.idsOf('contract', rec, { id }));
  const w = await world({ contracts: { c1: contract([{ id, description: 'Um' }]) } });
  assert.equal((await move(w)).moved.length, 1);
  assert.match(tasks(w)[0].id, /^todo-c-[0-9a-f]{16}$/);
});

test('a task of that id that is of another record is left alone; when both ids are taken, the todo is not moved', async () => {
  const other = 'schema = 1\ntitle = "Outra"\nlinks = ["contract:c9"]\n', second = TT.idsOf('contract', { id: 'c1' }, { id: 'j1' })[1];
  const w = await world({ contracts: { c1: contract([{ id: 'j1', description: 'Um' }]) }, tasks: { 'tasks/items/todo-c-j1.toml': other } });
  assert.equal(plan(w)[0].id, second);
  const full = await world({ contracts: { c1: contract([{ id: 'j1', description: 'Um' }]) }, tasks: { 'tasks/items/todo-c-j1.toml': other, ['tasks/items/' + second + '.toml']: other } });
  assert.match(plan(full)[0].problem, /Tasks of other records/);
  assert.equal((await move(full)).failed.row.title, 'Um');
  assert.deepEqual(full.data.writes, []);
});

test('a task changed after the stop says in what it differs; a file not understood is a problem, and is not written over', async () => {
  const c = { c1: contract([{ id: 'j1', description: 'Um', due: '2025-01-05' }]) };
  const w = await world({ contracts: c, tasks: { 'tasks/items/todo-c-j1.toml': 'schema = 1\ntitle = "Outro"\nstatus = "done"\nlinks = ["contract:c1"]\n' } });
  assert.deepEqual(plan(w)[0].differs, ['title', 'due date', 'state']);
  for (const bad of ['schema = 1\ntitle = ', 'schema = 9\ntitle = "x"\n', 'schema = 1\ntitle = "x"\ncolour = 3\nlinks = 4\n']) {
    const b = await world({ contracts: c, tasks: { 'tasks/items/todo-c-j1.toml': bad } });
    assert.match(plan(b)[0].problem, /todo-c-j1\.toml is there and is not fully understood/, bad);
    assert.ok((await move(b)).failed);
    assert.equal(b.data.writes.length, 0);
  }
  const half = await world({ contracts: { c1: contract([{ id: 'j1', description: 'Um' }]) + 'colour = 3\n' } });
  assert.match(plan(half)[0].problem, /contracts\/c1\.toml is not fully understood/);
  assert.equal((await move(half)).moved.length, 0);
});

/* ---------- a journal entry with a task ---------- */

const NEW = { date: '2026-01-02', description: '  Enviar   minuta ', task: 'on', task_due: '2026-02-01' };

both('an entry with a task: the description as its title, linked, the task first', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([]) } });
  const r = await TT.add_entry('contract', w.repo, EDITOR, 'c1', Object.assign({ assignee: apart ? '7' : 'p1' }, NEW), {}, w.side);
  assert.deepEqual([r.task.title, r.task.due, r.task.assignee, r.task.links, r.entry.kind, r.entry.description], ['Enviar minuta', '2026-02-01', apart ? '7' : 'p1', ['contract:c1'], 'note', 'Enviar minuta']);
  assert.match(w.there.writes.concat(apart ? w.data.writes : [])[0], /^tasks\/items/);
  clean(w.repo.model); clean(w.side.repo.model);
  const plain = await TT.add_entry('contract', w.repo, EDITOR, 'c1', { date: '2026-01-02', description: 'Só nota', task: '', assignee: '', task_due: '' }, {}, w.side);
  assert.deepEqual([plain.task, tasks(w).length, w.repo.model.contract.get('c1').journal.length], [null, 1, 2]);
});

test('an entry common to the lots: one task that links to every tender', async () => {
  const w = await world({ tenders: { t1: 'internal_id = "T-1"\nstate = "lead"\nlots = ["t2"]\n', t2: 'internal_id = "T-2"\nstate = "lead"\n' } });
  const shared = await TT.add_entry('tender', w.repo, EDITOR, 't1', Object.assign({ common: 'on' }, NEW), {}, w.side), own = await TT.add_entry('tender', w.repo, EDITOR, 't1', NEW, {}, w.side);
  assert.deepEqual([shared.task.links, shared.entry.also, own.task.links, own.entry.also], [['tender:t1', 'tender:t2'], ['t2'], ['tender:t1'], []]);
});

both('refused: nothing is written, and every message is under its field', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([]) } });
  const refused = async (fields, errors) => assert.rejects(TT.add_entry('contract', w.repo, EDITOR, 'c1', Object.assign({}, NEW, fields), {}, w.side), (e) => {
    assert.deepEqual(Object.keys(e.errors).sort(), errors, JSON.stringify(fields)); return e.name === 'FormError';
  });
  await refused({ description: ' ' }, ['description']);
  await refused({ description: 'x'.repeat(301), date: 'ontem', task_due: '2026-02-30', assignee: 'zz' }, ['assignee', 'date', 'description', 'task_due']);
  await refused({ task: '' }, ['task']);
  await refused({ task: '', task_due: '', assignee: apart ? '7' : 'p1' }, ['task']);
  if (apart) await refused({ assignee: 'p1' }, ['assignee']); // a person of the contracts, not of the tasks
  await assert.rejects(TT.add_entry('contract', w.repo, EDITOR, 'c9', NEW, {}, w.side), { name: 'NotFound' });
  await assert.rejects(TT.add_entry('contract', w.repo, VIEWER, 'c1', NEW, {}, w.side), { name: 'Forbidden' });
  w.side.actor = { person: null, role: 'viewer' };
  await assert.rejects(TT.add_entry('contract', w.repo, EDITOR, 'c1', NEW, {}, w.side), { name: 'Forbidden' });
  assert.deepEqual([w.data.writes, w.there.writes], [[], []]);
});

both('the entry can not be written: the task is taken back, and saving again gives one of each', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([]) } });
  w.data.fail = /contracts/;
  await assert.rejects(TT.add_entry('contract', w.repo, EDITOR, 'c1', NEW, {}, w.side), /disk full/);
  assert.equal(tasks(w).length, 0);
  assert.deepEqual((await w.there.list()).filter((f) => /tasks\/items/.test(f.path || f)), []);
  w.data.fail = null;
  await TT.add_entry('contract', w.repo, EDITOR, 'c1', NEW, {}, w.side);
  assert.deepEqual([tasks(w).length, w.repo.model.contract.get('c1').journal.length], [1, 1]);
});

both('nor can the task be taken back: the message says that it was added', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([]) } });
  w.data.fail = /contracts/;
  w.there.remove = async () => { throw new Error('locked'); };
  await assert.rejects(TT.add_entry('contract', w.repo, EDITOR, 'c1', NEW, {}, w.side), (e) => e.name === 'HalfAdded' && /^The task 'Enviar minuta' was added, but the journal entry was not: .*disk full/.test(e.message));
  assert.equal(tasks(w).length, 1);
});

test('two folders: the task can not be written: neither is, and it is no question to write over', async () => {
  const w = await world({ apart: true, contracts: { c1: contract([]) } });
  w.there.fail = /tasks/;
  await assert.rejects(TT.add_entry('contract', w.repo, EDITOR, 'c1', NEW, {}, w.side), (e) => e.name === 'TasksFolder' && /^The journal entry was not added, and the task may have been: look at the tasks before saving again\. .*disk full/.test(e.message));
  assert.deepEqual(w.data.writes, []);
  // refused before writing: neither is there, for sure
  w.there.fail = null; w.side.repo.readOnly = true;
  await assert.rejects(TT.add_entry('contract', w.repo, EDITOR, 'c1', NEW, {}, w.side), (e) => e.name === 'TasksFolder' && /^Neither the task nor the journal entry was added\. /.test(e.message));
  assert.deepEqual([w.data.writes, tasks(w).length], [[], 0]);
});

test('no side of the tasks: as the journal services do, whatever is sent', async () => {
  const w = await world({ contracts: { c1: contract([]) } });
  const r = await TT.add_entry('contract', w.repo, EDITOR, 'c1', NEW, { modal: true }, null);
  assert.deepEqual([r.task, tasks(w).length, r.entry.kind], [null, 0, 'note']);
  assert.equal(typeof CS.add_journal_entry, 'function');
});

test('the links of a description are words in the title and links in the notes', async () => {
  const w = await world({ contracts: { c1: contract([]) }, tenders: { t1: 'internal_id = "T-1"\naka = "Obra"\nstate = "lead"\n' } });
  const add = async (description) => { const r = await TT.add_entry('contract', w.repo, EDITOR, 'c1', { date: '2026-01-02', description, task: 'on' }, {}, w.side); return [r.task.title, r.task.notes]; };
  for (const [text, title] of [['Falar com [[person:JPM]] e [[person:ana|a Ana]]', 'Falar com JPM e a Ana'], ['Ver [[tender:t1]] e [[tender:zz]]', 'Ver T-1 - Obra e zz'],
    ['[[report:budget]] [[report:constructor]]', 'Budget constructor']]) assert.deepEqual(await add(text), [title, text]);
  assert.deepEqual(await add('Sem [[nada:1]] nem <b>'), ['Sem [[nada:1]] nem <b>', '']);
  assert.deepEqual(await add('[[person: ]]'), ['[[person: ]]', '']);
  // a name that would make the title longer than it may be is not used
  const long = await world({ contracts: { c1: contract([]) }, tenders: { t1: 'internal_id = "T-1"\naka = "' + 'y'.repeat(300) + '"\nstate = "lead"\n' } });
  const r = await TT.add_entry('contract', long.repo, EDITOR, 'c1', { date: '2026-01-02', description: '[[tender:t1]]', task: 'on' }, {}, long.side);
  assert.equal(r.task.title, 't1');
});

/* ---------- what the security review of T5 found ---------- */

test('the tasks came to be in another folder since the page was drawn, and only the reading of the save sees it: nothing is written', async () => {
  const c = { c1: contract([{ id: 'j1', description: 'Um' }]) };
  // tasks/ arrives in the data folder while the tasks are in one of their own
  const a = await world({ apart: true, contracts: c }), row = keys(a);
  await a.data.put('tasks/tasks.toml', 'schema = 1\n');
  await assert.rejects(move(a, row), (e) => e.name === 'SideChanged' && /now kept in another folder/.test(e.message));
  await a.repo.refresh();
  await assert.rejects(TT.add_entry('contract', a.repo, EDITOR, 'c1', NEW, {}, a.side), (e) => e.name === 'FormError' && !!e.errors.task);
  const b = await world({ apart: true, contracts: c });
  await b.data.put('tasks/tasks.toml', 'schema = 1\n');
  await assert.rejects(TT.add_entry('contract', b.repo, EDITOR, 'c1', NEW, {}, b.side), (e) => e.name === 'FormError' && !!e.errors.task);
  // tasks/ goes away from the data folder that kept them: it is not made again
  const g = await world({ contracts: c }), h = await world({ contracts: c });
  for (const w of [g, h]) await w.data.remove('tasks/tasks.toml');
  await assert.rejects(move(g, row), { name: 'SideChanged' });
  await assert.rejects(TT.add_entry('contract', h.repo, EDITOR, 'c1', NEW, {}, h.side), { name: 'FormError' });
  for (const w of [a, b, g, h]) assert.deepEqual([w.data.writes, w.there.writes], [[], []]);
  assert.equal((await TT.add_entry('contract', h.repo, EDITOR, 'c1', { date: '2026-01-02', description: 'Só nota' }, {}, h.side)).task, null, 'an entry alone is not held back');
});

both('a task already there that is archived, or of another person, or with other notes says so', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([{ id: 'j1', description: 'Um', owner: 'p1' }]) },
    tasks: { 'tasks/items/todo-c-j1.toml': 'schema = 1\ntitle = "Um"\narchived = true\nassignee = "' + (apart ? '8' : 'p2') + '"\nnotes = "outra"\nlinks = ["contract:c1"]\n' } });
  assert.deepEqual(plan(w)[0].differs, ['assignee', 'notes', 'archived']);
});

both('what a todo becomes is no longer what the page showed: it is not moved, and the page is to be looked at again', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([{ id: 'j1', description: 'Um' }, { id: 'j2', description: 'Dois' }]) } });
  const shown = Object.fromEntries(plan(w).map((r) => [r.key, TT.mark(r)]));
  await w.there.put('tasks/items/todo-c-j1.toml', 'schema = 1\ntitle = "Nada disto"\nstatus = "done"\narchived = true\nlinks = ["contract:c1"]\n');
  const go = () => TT.move(w.repo, ADMIN, w.side, ['contract:c1:j2', 'contract:c1:j1'], shown), r = await go();
  assert.deepEqual([r.moved.map((x) => x.entry.id), r.failed.row.entry.id, r.failed.half, /changed since the page was drawn/.test(r.failed.message)], [['j2'], 'j1', false, true]);
  assert.equal(entry(w, 'c1', 'j1').kind, 'todo');
  // seen as it is now, and ticked: only the entry changes
  const now = Object.fromEntries(plan(w).map((x) => [x.key, TT.mark(x)]));
  assert.equal((await TT.move(w.repo, ADMIN, w.side, ['contract:c1:j1'], now)).moved.length, 1);
  assert.equal(entry(w, 'c1', 'j1').kind, 'note');
});

both('two contracts with the same entry id: the task of the second is found again also after that of the first is deleted', async (apart) => {
  const w = await world({ apart, contracts: { c1: contract([{ id: 'j1', description: 'Um' }]), c2: contract([{ id: 'j1', description: 'Dois' }], '2/2025') } });
  await move(w, ['contract:c1:j1']);
  w.data.fail = /c2/;
  if (apart) assert.equal((await move(w, ['contract:c2:j1'])).failed.half, true);
  else { // one save would leave no task: the state is made by hand
    const id = plan(w)[0].id;
    await w.data.put('tasks/items/' + id + '.toml', 'schema = 1\ntitle = "Dois"\nlinks = ["contract:c2"]\n');
  }
  w.data.fail = null;
  await w.there.remove('tasks/items/todo-c-j1.toml');
  assert.equal((await move(w, ['contract:c2:j1'])).moved.length, 1);
  assert.deepEqual(tasks(w).map((t) => t.title), ['Dois']);
});

both('a description too long for a title, written by hand: the title is cut, the notes have it whole', async (apart) => {
  const long = '😀'.repeat(400);
  const w = await world({ apart, contracts: { c1: contract([{ id: 'j1', description: long }]) } });
  await move(w);
  assert.deepEqual([tasks(w)[0].title, tasks(w)[0].notes], ['😀'.repeat(299) + '…', long]);
  assert.deepEqual(w.side.repo.model.problems.filter((p) => /tasks/.test(p.file)), []);
});

test('two folders: an owner who is not among the people of the tasks is named in the notes', async () => {
  const w = await world({ apart: true, contracts: { c1: contract([{ id: 'j1', description: 'Um', owner: 'p2' }, { id: 'j2', description: 'Ver [[contract:1/2025]]', owner: 'p2' }, { id: 'j3', description: 'De quem já não há', owner: 'zz' }]) } });
  await move(w);
  assert.deepEqual(['j1', 'j2', 'j3'].map((id) => w.side.repo.model.task.get('todo-c-' + id).notes), ['Owner: ana', 'Ver [[contract:1/2025]]\n\nOwner: ana', '']);
});

test('two folders, one for reading only: nothing is begun', async () => {
  for (const which of ['data', 'there']) {
    const w = await world({ apart: true, contracts: { c1: contract([{ id: 'j1', description: 'Um' }]) } });
    (which === 'data' ? w.repo : w.side.repo).readOnly = true;
    await assert.rejects(move(w), /reading only/);
    await assert.rejects(TT.add_entry('contract', w.repo, EDITOR, 'c1', NEW, {}, w.side), /reading only/);
    assert.deepEqual([w.data.writes, w.there.writes], [[], []]);
  }
});
