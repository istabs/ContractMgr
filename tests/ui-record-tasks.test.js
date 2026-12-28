// The pages where tasks take the place of todos (T5), drawn from a context as the shell gives it, with one folder and
// with two: the block of a contract and of a tender, the journal's forms, the Todos page and the page that moves them,
// the questions before a delete; each role; the tasks folder away; hostile text; and without tasks, nothing changed.
// @relation(INT-0010, scope=file)
// @relation(INT-0011, scope=file)
// @relation(INT-0012, scope=file)
// @relation(INT-0013, scope=file)
// @relation(TOD-0009, scope=file)
// @relation(JTD-0002, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const J = require('../app/js/ui/pages/journal.js');
const C = require('../app/js/ui/pages/contracts.js');
const TN = require('../app/js/ui/pages/tenders.js');
const S = require('../app/js/ui/pages/suppliers.js');
const SC = require('../app/js/ui/pages/scopes.js');
const P = require('../app/js/ui/pages/todos.js');
const TK = require('../app/js/ui/pages/record-tasks.js');
const ST = require('../app/js/ui/pages/settings.js');
const W = require('../app/js/ui/who.js');
const TF = require('../app/js/ui/tasks-folder.js');
const { Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');

const s = (x) => String(x), T = H.toml;
const text = (x) => s(x).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const todo = (id, description, more = '') => `\n[[journal]]\nid = "${id}"\ndate = 2025-01-01\nkind = "todo"\nauthor_name = "X"\ncreated_at = 2025-01-01T09:00:00Z\ndescription = ${T(description)}\n${more}`;
const task = (title, links, more = '') => `schema = 1\ntitle = ${T(title)}\nlinks = ${JSON.stringify(links)}\n${more}`;
const ITEMS = {
  'tasks/tasks.toml': 'schema = 1\n',
  'tasks/items/k1.toml': task('Segunda', ['contract:c1'], 'due = 2026-07-02\n'),
  'tasks/items/k2.toml': task('Primeira', ['contract:c1', 'supplier:s1'], 'due = 2026-07-01\n'),
  'tasks/items/k3.toml': task('Arquivada', ['contract:c1', 'tender:t1'], 'archived = true\n'),
  'tasks/items/k4.toml': task('Feita', ['contract:c1'], 'status = "done"\ndone_at = 2026-01-01T10:00:00Z\n'),
  'tasks/items/k5.toml': task('De outra', ['contract:c2', 'scope:x1'])
};
const folder = (extra = {}, c1 = '', t1 = '') => H.folder({ suppliers: [{ id: 's1', name: 'Forn' }], scopes: [{ id: 'x1', name: 'Obras' }],
  contracts: { c1: 'number = "1/2025"\naka = "Um"\n' + c1, c2: 'number = "2/2025"\n' }, tenders: { t1: 'internal_id = "T-1"\nstate = "lead"\n' + t1 }, extra });

// A shell of m6a-helpers with the tasks as main.js gives them. opts: apart, away, who, there (the role in the tasks folder)
async function world(texts, opts = {}) {
  const w = await H.shell(texts, opts), plain = w.make;
  const apart = opts.apart ? new Repo(new MemoryStorage(Object.assign({ 'settings.toml': 'schema = 1\n[roles]\n7 = "' + (opts.there || 'editor') + '"\n', 'people.toml': 'schema = 1\n[[people]]\nid = "7"\nref = "ADM"\n' }, opts.apart)), { only: TF.KINDS }) : null;
  if (apart) await apart.load();
  const make = (hash) => {
    const ctx = plain(hash), repo = apart || w.repo, m = repo.model, actor = apart ? { person: '7', role: opts.there || 'editor' } : ctx.actor;
    if (opts.off) return Object.assign(ctx, { tasks: null });
    const connected = !opts.away, can = connected ? W.permissions(actor, false) : { edit: false, admin: false };
    ctx.tasks = { repo: connected ? repo : null, model: connected ? m : null, actor, can, same: !apart && connected, connected, name: 'TABS', why: null,
      context: () => Object.assign({}, ctx, { repo, model: m, actor, can, canEdit: () => can.edit, now: '2026-06-01T10:00:00Z', href: require('../app/js/ui/router.js').href, shown: () => undefined,
        run: async (fn) => { try { return await fn(repo); } catch (e) { w.log.messages.push(e); return false; } } }) };
    return ctx;
  };
  return Object.assign(w, { make, tasks: apart || w.repo, draw: (page, hash) => s(page.render(make(hash))) });
}
const block = (out) => out.slice(out.indexOf('id="record-tasks"'), out.indexOf('Budget'));

/* ---------- the block ---------- */

test('the block of a contract: the open tasks by day, then the done ones; not the archived nor another record’s', async () => {
  for (const apart of [null, ITEMS]) {
    const w = await world(folder(apart ? {} : ITEMS), { apart }), out = block(w.draw(C.detail, '#/contracts/c1'));
    assert.deepEqual([...out.matchAll(/data-detail href="#\/tasks\/(k\d)"/g)].map((x) => x[1]), ['k2', 'k1', 'k4']);
    assert.match(out, /Tasks <span class="muted">\(2 open\)<\/span>/);
    assert.match(out, /<a class="button" href="#\/tasks\/new\?link=contract%3Ac1">\+ Task<\/a>/);
    assert.match(out, /<a href="#\/tasks\?link=contract%3Ac1">All<\/a>/);
    assert.match(out, /<input type="checkbox" class="tick" id="done-k2" data-action="toggle" data-id="k2" aria-label="Complete Primeira">/);
  }
});

test('the block of a tender with none, for a viewer, and with more done than are shown', async () => {
  const w = await world(folder(ITEMS)), none = w.draw(TN.detail, '#/tenders/t1');
  assert.match(text(none), /Tasks \(0 open\) \+ Task No task links to this tender\./, 'its only task is archived');
  const v = await world(folder(ITEMS), { who: 'v' }), out = block(v.draw(C.detail, '#/contracts/c1'));
  assert.doesNotMatch(out, /\+ Task/);
  assert.match(out, /data-id="k2" disabled/);
  const many = {};
  for (let i = 0; i < 8; i++) many['tasks/items/d' + i + '.toml'] = task('Feita ' + i, ['tender:t1'], `status = "done"\ndone_at = 2026-01-0${i + 1}T10:00:00Z\n`);
  const m = await world(folder(many)), shown = m.draw(TN.detail, '#/tenders/t1');
  assert.deepEqual([...shown.matchAll(/data-detail href="#\/tasks\/(d\d)"/g)].map((x) => x[1]), ['d7', 'd6', 'd5', 'd4', 'd3']);
  assert.match(shown, /And 3 more completed\./);
});

test('the block when the tasks folder is not connected offers to reconnect it', async () => {
  const w = await world(folder(), { away: true }), out = w.draw(C.detail, '#/contracts/c1');
  assert.match(text(out), /Tasks The tasks are kept in the folder “TABS”, which is not connected now\. Reconnect the tasks folder/);
  assert.match(out, /data-action="reconnect-tasks"/);
});

test('the tick of the block completes the task in its own folder', async () => {
  for (const apart of [null, ITEMS]) {
    const w = await world(folder(apart ? {} : ITEMS), { apart });
    const el = (checked) => ({ checked, getAttribute: () => 'k2' });
    await C.detail.actions.toggle(w.make('#/contracts/c1'), el(true));
    assert.equal(w.tasks.model.task.get('k2').status, 'done');
    assert.equal(w.log.done[0][0], "Completed 'Primeira'.");
    await TN.detail.actions.toggle(w.make('#/tenders/t1'), el(false));
    assert.equal(w.tasks.model.task.get('k2').status, 'todo');
    assert.deepEqual(w.log.messages, []);
  }
  const away = await world(folder(), { away: true });
  assert.equal(await C.detail.actions.toggle(away.make('#/contracts/c1'), {}), undefined);
});

test('hostile titles, names of people and of the folder are text', async () => {
  const bad = { 'tasks/items/k9.toml': task(H.HOSTILE, ['contract:c1']), 'people.toml': `schema = 1\n[[people]]\nid = "7"\nref = ${T(H.HOSTILE)}\n` };
  const w = await world(folder({}, todo('j1', H.HOSTILE)), { apart: bad });
  for (const [page, hash] of [[C.detail, '#/contracts/c1'], [J.add, '#/contracts/c1/journal/new'], [P.list, '#/todos'], [P.move, '#/todos/move']]) {
    const out = w.draw(page, hash);
    assert.ok(!out.includes(H.HOSTILE) && !out.includes('<img src=x'), hash);
    assert.ok(out.includes(H.ESCAPED), hash);
  }
});

/* ---------- the journal ---------- */

const names = (out) => [...out.matchAll(/name="(\w+)"/g)].map((x) => x[1]).filter((n) => !['kind', 'q'].includes(n));

test('a new entry offers a task in place of a todo, in the form and in the Log window, with the people of the tasks', async () => {
  const w = await world(folder(), { apart: ITEMS }), ctx = w.make('#/contracts/c1/journal/new');
  const form = s(J.add.render(ctx)), modal = s(J.modalHtml(ctx, 'contract', ctx.model.contract.get('c1'), {}, {}));
  assert.deepEqual(names(form), ['date', 'author', 'description', 'task', 'assignee', 'task_due']);
  assert.deepEqual(names(modal).sort(), ['assignee', 'author', 'date', 'description', 'task', 'task_due']);
  const people = form.slice(form.indexOf('name="assignee"'), form.indexOf('name="task_due"'));
  assert.deepEqual([...people.matchAll(/<option value="([^"]*)"/g)].map((x) => x[1]), ['', '7']);
});

test('no task is offered to a viewer of the tasks, nor with their folder away, which is said', async () => {
  const v = await world(folder(), { apart: ITEMS, there: 'viewer' });
  assert.deepEqual(names(v.draw(J.add, '#/contracts/c1/journal/new')), ['date', 'author', 'description']);
  const w = await world(folder(), { away: true }), out = w.draw(J.add, '#/contracts/c1/journal/new');
  assert.deepEqual(names(out), ['date', 'author', 'description']);
  assert.match(text(out), /not connected now/);
  await J.add.forms['journal-entry'](w.make('#/contracts/c1/journal/new'), { date: '2026-01-01', description: 'Só nota' });
  assert.deepEqual(w.log.done[0], ['Journal entry added.', '#/contracts/c1']);
});

test('an entry that is a todo is edited as one; a note is not turned into one', async () => {
  const w = await world(folder(ITEMS, todo('j1', 'Um', 'due = 2025-02-01\n') + todo('n1', 'Nota').replace('kind = "todo"\n', '')));
  assert.deepEqual(names(w.draw(J.edit, '#/contracts/c1/journal/j1/edit')), ['date', 'author', 'description', 'todo', 'owner', 'due']);
  assert.deepEqual(names(w.draw(J.edit, '#/contracts/c1/journal/n1/edit')), ['date', 'author', 'description']);
  await J.edit.forms['journal-entry'](w.make('#/contracts/c1/journal/n1/edit'), { date: '2025-01-01', description: 'Outra' });
  await J.edit.forms['journal-entry'](w.make('#/contracts/c1/journal/j1/edit'), { date: '2025-01-01', description: 'Um', todo: 'on', due: '2025-03-01' });
  assert.deepEqual(w.repo.model.contract.get('c1').journal.map((e) => [e.id, e.kind, e.description, e.due]).sort(), [['j1', 'todo', 'Um', '2025-03-01'], ['n1', 'note', 'Outra', null]]);
});

test('Save with a task, from the form and from the Log window; a refusal shows under its field', async () => {
  for (const apart of [null, ITEMS]) {
    const w = await world(folder(apart ? {} : ITEMS), { apart });
    const send = { date: '2026-01-01', description: 'Ligar', task: 'on', task_due: '2026-02-01', assignee: '' };
    await J.add.forms['journal-entry'](w.make('#/contracts/c1/journal/new'), send);
    assert.deepEqual(w.log.done[0], ['Journal entry and task added.', '#/contracts/c1']);
    const r = await J.modalSubmit(w.make('#/tenders/t1'), send, null);
    assert.deepEqual([r.errors, r.saved.description, w.log.done[1][0]], [null, 'Ligar', 'Journal entry and task added.']);
    assert.deepEqual(w.tasks.model.tasks.filter((t) => t.title === 'Ligar').map((t) => t.links[0]).sort(), ['contract:c1', 'tender:t1']);
    const bad = await J.modalSubmit(w.make('#/tenders/t1'), Object.assign({}, send, { task: undefined }), null);
    assert.deepEqual(Object.keys(bad.errors), ['task']);
    await J.add.forms['journal-entry'](w.make('#/contracts/c1/journal/new'), Object.assign({}, send, { task_due: 'amanhã' }));
    assert.deepEqual(Object.keys(w.log.form.errors), ['task_due']);
    assert.equal(w.tasks.model.tasks.filter((t) => t.title === 'Ligar').length, 2);
  }
});

/* ---------- the todos ---------- */

test('the Todos page leads to the tasks; the button for an administrator; nothing left says so', async () => {
  const texts = folder(ITEMS, todo('j1', 'Um'));
  const admin = (await world(texts)).draw(P.list, '#/todos');
  assert.match(admin, /<a class="button" href="#\/todos\/move">Move todos to tasks…<\/a>/);
  assert.match(admin, /now kept as <a href="#\/today">tasks<\/a>/);
  assert.doesNotMatch(admin, /This is a todo/);
  assert.doesNotMatch((await world(texts, { who: 'e' })).draw(P.list, '#/todos'), /todos\/move/);
  const done = (await world(folder(ITEMS, todo('j1', 'Um', 'done_at = 2025-02-01T10:00:00Z\n')))).draw(P.list, '#/todos');
  assert.match(done, /Nothing here[\s\S]*$/);
  assert.match(done, /todos\/move/, 'a completed one is still to move');
  assert.match(text((await world(folder(ITEMS))).draw(P.list, '#/todos')), /^Todos There are no todos in the journals: what is to be done is kept as tasks \.$/);
});

test('the page that moves them: what each becomes, and who may', async () => {
  const extra = { 'tasks/items/todo-c-j2.toml': task('Dois', ['contract:c1']), 'tasks/items/todo-c-j3.toml': task('Outro', ['contract:c1']), 'tasks/items/todo-c-j4.toml': 'schema = 9\n' };
  const w = await world(folder({}, todo('j1', 'Um', 'owner = "e"\ndue = 2025-02-01\n') + todo('j2', 'Dois') + todo('j3', 'Três') + todo('j4', 'Quatro')), { apart: Object.assign({}, ITEMS, extra) });
  const out = w.draw(P.move, '#/todos/move'), box = (id) => out.match(new RegExp('<input type="checkbox" name="pick:contract:c1:' + id + '"[^>]*>'))[0];
  assert.deepEqual(['j1', 'j2', 'j3', 'j4'].map((id) => [/ checked/.test(box(id)), / disabled/.test(box(id))]), [[true, false], [true, false], [false, false], [false, true]]);
  assert.match(text(out), /\(EDI is not among the people of the tasks: the notes will name them\) 2025-02-01 To do/);
  assert.match(text(out), /Três Already a task , which differs in its title: only its journal entry changes\./);
  assert.match(text(out), /todo-c-j4\.toml is there and is not fully understood/);
  const page = async (texts, opts) => text((await world(texts, opts)).draw(P.move, '#/todos/move'));
  const texts = folder(ITEMS, todo('j1', 'Um'));
  assert.match(await page(texts, { who: 'e' }), /^403|Forbidden/i);
  assert.match(await page(texts, { who: 'v' }), /^403|Forbidden/i);
  assert.match(await page(texts, { off: true }), /Not Found/);
  assert.match(await page(folder({}, todo('j1', 'Um')), { apart: ITEMS, there: 'viewer' }), /Only an editor or an administrator of the tasks \(the folder “TABS”\) can do this/);
  assert.match(await page(folder({}, todo('j1', 'Um')), { away: true }), /not connected now/);
  assert.match(await page(folder(ITEMS)), /nothing to move/);
});

test('Settings says how many todos are still in the journals and leads to them, as the menu no longer does', async () => {
  const said = async (n, opts, more) => {
    const w = await world(folder(ITEMS, Array.from({ length: n }, (_, i) => todo('e' + i, 'Uma ' + i, i % 2 ? 'done_at = 2025-02-01T10:00:00Z\n' : '')).join('')), opts);
    return s(ST.render(Object.assign(w.make('#/settings'), { problems: [], notes: [] }, more)));
  };
  assert.doesNotMatch(await said(0), /#\/todos/);
  assert.match(await said(1), /1 todo is still in the journals: <a href="#\/todos">see it<\/a>/);
  assert.match(await said(3), /3 todos are still in the journals: <a href="#\/todos">see them<\/a>/);
  for (const o of [{ apart: ITEMS }, { apart: ITEMS, away: true }, { who: '3' }]) assert.match(await said(2, o), /2 todos are still/, JSON.stringify(o));
  assert.doesNotMatch(await said(2, { off: true }), /still in the journals/);
});

test('moving the ticked ones, and what is said', async () => {
  const w = await world(folder(ITEMS, todo('j1', 'Um') + todo('j2', 'Dois'))), send = P.move.forms['todos-move'];
  await send(w.make('#/todos/move'), {});
  assert.deepEqual([w.log.say[0][0], w.log.done.length], ['Tick the todos to move.', 0]);
  await send(w.make('#/todos/move'), { 'pick:contract:c1:j1': 'new', other: 'on' });
  assert.deepEqual(w.log.done[0], ['Moved 1 todo to tasks.', null]);
  assert.deepEqual(w.repo.model.contract.get('c1').journal.map((e) => e.kind), ['note', 'todo']);
  await send(w.make('#/todos/move'), { 'pick:contract:c1:j1': 'new', 'pick:contract:c1:j2': 'new' });
  assert.equal(w.log.done[1][0], 'Moved 1 todo to tasks. 1 was no longer a todo.');
  const row = (title) => ({ title });
  assert.equal(P.movedText({ moved: [row('A'), row('B')], failed: { row: row('C'), message: 'Disk full.', half: true }, left: 2, gone: 0 }),
    "Moved 'A', 'B'. 'C' was not: Disk full. Its task is written and its journal entry is still a todo: move it again to finish. 2 others were not tried.");
  assert.equal(P.movedText({ moved: [], failed: { row: row('C'), message: 'Disk full.', half: false }, left: 1, gone: 0 }), "No todo was moved. 'C' was not: Disk full. 1 other was not tried.");
  const e = await world(folder(ITEMS, todo('j1', 'Um')), { who: 'e' });
  await send(e.make('#/todos/move'), { 'pick:contract:c1:j1': 'new' });
  assert.deepEqual([e.log.done.length, e.repo.model.contract.get('c1').journal[0].kind], [0, 'todo']);
});

test('the page sends what it showed of each todo; a task that came meanwhile stops the move and draws it again', async () => {
  const w = await world(folder(ITEMS, todo('j1', 'Um')));
  const value = /name="pick:contract:c1:j1"[^>]* value="([^"]*)"/.exec(w.draw(P.move, '#/todos/move'))[1];
  assert.ok(value);
  await w.repo.storage.write('tasks/items/todo-c-j1.toml', task('Outra coisa', ['contract:c1'], 'archived = true\n'));
  await P.move.forms['todos-move'](w.make('#/todos/move'), { 'pick:contract:c1:j1': value });
  assert.match(w.log.done[0][0], /^No todo was moved\. 'Um' was not: .*changed since the page was drawn/);
  assert.equal(w.repo.model.contract.get('c1').journal[0].kind, 'todo');
  const after = w.draw(P.move, '#/todos/move'), box = /<input type="checkbox" name="pick:contract:c1:j1"[^>]*>/.exec(after)[0];
  assert.doesNotMatch(box, / checked/);
  assert.match(text(after), /which differs in its title and is archived/);
  await P.move.forms['todos-move'](w.make('#/todos/move'), { 'pick:contract:c1:j1': / value="([^"]*)"/.exec(box)[1] });
  assert.equal(w.repo.model.contract.get('c1').journal[0].kind, 'note');
});

/* ---------- the questions, and tasks off ---------- */

test('the question before a delete says how many tasks link to the record', async () => {
  const w = await world(folder(ITEMS)), asked = (page, hash) => [...w.draw(page, hash).matchAll(/data-confirm="(Delete [^"]*)"/g)].map((x) => x[1]).filter((q) => !/journal/.test(q));
  const many = 'Delete this contract? 4 tasks link to it: they stay, and their links will no longer open anything.', one = ' 1 task links to it: it stays, and its link will no longer open anything.';
  assert.deepEqual([asked(C.detail, '#/contracts/c1'), asked(C.edit, '#/contracts/c1/edit')], [[many], [many]]);
  assert.deepEqual([asked(TN.detail, '#/tenders/t1'), asked(TN.edit, '#/tenders/t1/edit')], [['Delete this tender?' + one], ['Delete this tender?' + one]]);
  const L = require('../app/js/ui/pages/suppliers.js');
  assert.deepEqual([asked(L.list, '#/suppliers'), asked(L.edit, '#/contracts/suppliers/s1/edit')], [['Delete Forn?' + one], ['Delete this record?' + one]]);
  assert.deepEqual(asked(SC.tree, '#/scopes'), ["Delete 'Obras'?" + one]);
  assert.equal(TK.question(w.make('#/'), 'contract', undefined, 'Q?'), 'Q?');
  assert.equal(TK.question(w.make('#/'), 'contract', 'zz', 'Q?'), 'Q?');
  assert.equal(TK.question((await world(folder(), { away: true })).make('#/'), 'contract', 'c1', 'Q?'), 'Q?');
});

test('without tasks, no page has anything of them', async () => {
  const texts = folder(ITEMS, todo('j1', 'Um')), w = await world(texts, { off: true });
  const ctx = w.make('#/contracts/c1/journal/new');
  assert.deepEqual(names(s(J.add.render(ctx))), ['date', 'author', 'description', 'todo', 'owner', 'due']);
  for (const [page, hash] of [[C.detail, '#/contracts/c1'], [TN.detail, '#/tenders/t1'], [P.list, '#/todos'], [S.list, '#/contracts/suppliers'], [SC.tree, '#/scopes']]) {
    assert.doesNotMatch(w.draw(page, hash), /tasks?\b/i, hash);
  }
  await J.add.forms['journal-entry'](ctx, { date: '2026-01-01', description: 'Com todo', todo: 'on', due: '2026-02-02', task: 'on' });
  assert.deepEqual([w.repo.model.contract.get('c1').journal[1].kind, w.repo.model.tasks.length], ['todo', 5]);
});

test('the tasks moved to another folder after the page was drawn: nothing is written, and the assignee is chosen again', async () => {
  const w = await world(folder({}, todo('j1', 'Um')), { apart: ITEMS });
  const make = (hash) => Object.assign(w.make(hash), { sameTasks: () => false }), before = w.tasks.model;
  await C.detail.actions.toggle(make('#/contracts/c1'), { checked: true, getAttribute: () => 'k2' });
  await P.move.forms['todos-move'](make('#/todos/move'), { 'pick:contract:c1:j1': 'new' });
  assert.deepEqual([w.log.say.length, w.log.renders], [2, 2]);
  assert.match(w.log.say[0][0], /another folder than the one this page was drawn from, so nothing was saved/);
  const values = { date: '2026-01-01', description: 'Ligar', task: 'on', assignee: '7' };
  await J.add.forms['journal-entry'](make('#/contracts/c1/journal/new'), values);
  assert.deepEqual([Object.keys(w.log.form.errors), w.log.form.values.assignee], [['task'], '']);
  assert.deepEqual(Object.keys((await J.modalSubmit(make('#/contracts/c1'), values, null)).errors), ['task']);
  assert.equal(w.tasks.model, before);
  assert.equal(w.repo.model.contract.get('c1').journal.length, 1);
  await J.add.forms['journal-entry'](make('#/contracts/c1/journal/new'), { date: '2026-01-01', description: 'Só nota', task: '' });
  assert.equal(w.repo.model.contract.get('c1').journal.length, 2, 'an entry without a task has nothing of them');
});
