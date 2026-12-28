// A folder of its own for the tasks (T4): choosing, remembering, reconnecting and disconnecting it; who the person is in
// it; what each page is given; and the two folders failing apart. The folders are FolderStorage over fake handles.
// @relation(INT-0007, scope=file)
// @relation(INT-0008, scope=file)
// @relation(INT-0009, scope=file)
// @relation(INT-0002, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ST = require('../app/js/storage.js');
const { Repo } = require('../app/js/repo.js');
const FOLDERS = require('../app/js/ui/folders.js');
const TF = require('../app/js/ui/tasks-folder.js');
const T = require('../app/js/services/tasks.js');
const SUP = require('../app/js/services/lookups.js');
const SETTINGS = require('../app/js/ui/pages/settings.js');
const SHELL = require('../app/js/ui/pages/shell-pages.js');
const { formEl, shell, H } = require('./shell-harness.js');
const { directory } = require('./fake-handle.js');
const { texts, withTasks } = require('./example.js');

const TABS_EXAMPLE = path.join(__dirname, 'tabs', 'example');
const plain = (x) => JSON.parse(JSON.stringify(x)); // of the shell's realm
const text = (x) => String(x).replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const PAGES = { today: true, 'tasks:list': true, 'tasks:edit': true };
const away = SHELL.tasksAway;
const PEOPLE = (rows) => 'schema = 1\n' + rows.map(([id, ref, name]) => `\n[[people]]\nid = "${id}"\nref = "${ref}"\n${name ? `name = "${name}"\n` : ''}`).join('');
const task = (title, more) => `schema = 1\ntitle = "${title}"\n${more || ''}`;
// A tasks folder whose people have other ids than the contracts' (there CSA is 1, JPM 2 and RMS 3)
const TASKS = {
  'settings.toml': 'schema = 1\norganisation = "Tasks"\ntime_zone = "Pacific/Kiritimati"\n\n[roles]\n7 = "editor"\n8 = "admin"\n9 = "viewer"\n',
  'people.toml': PEOPLE([['7', 'CSA', 'Carla'], ['8', 'JPM', 'João'], ['9', 'XYZ', 'Another']]),
  'tasks/tasks.toml': 'schema = 1\n',
  'tasks/items/a.toml': task('Late', 'due = 2000-01-01\nassignee = "7"\n'),
  'tasks/items/b.toml': task('Of João', 'due = 2000-01-01\nassignee = "8"\n')
};

let kept, pick;
test.beforeEach(() => {
  kept = new Map(); pick = null;
  ST.canPick = true;
  FOLDERS.get = async (k) => kept.get(k);
  FOLDERS.put = async (k, v) => { kept.set(k, v); };
  FOLDERS.drop = async (k) => { kept.delete(k); };
  globalThis.showDirectoryPicker = async (o) => {
    assert.equal(o.mode, 'readwrite');
    if (!pick) throw Object.assign(new Error('closed'), { name: 'AbortError' });
    return pick;
  };
});
// The time limit of a tasks folder does not keep Node running (tasks-folder.js answering): where a test waits for that
// alone, Node 22 ends the file there and cancels the rest.
const awake = setInterval(() => {}, 1000);
test.after(() => { clearInterval(awake); ST.canPick = false; delete globalThis.showDirectoryPicker; });

// The shell with a data folder (example/) and, `apart`, the folder of its own remembered for it
async function world(opts = {}) {
  const data = directory('contracts', opts.data || texts()), apart = opts.apart === null ? null : directory('TABS', opts.apart || TASKS);
  if (apart && opts.permission) apart.state.permission = opts.permission;
  if (apart && opts.gone) apart.state.gone = true;
  if (apart && opts.hang) apart.state.hang = true;
  kept.delete('tasks:folder:k');
  if (apart && !opts.unknown) kept.set('tasks:folder:k', { name: 'TABS', handle: apart });
  const s = await shell(null, { demo: false, remembered: { key: 'k', name: 'contracts', handle: data }, permission: 'granted', taskPages: PAGES, tabs: opts.tabs,
    pages: { 'tasks-away': away }, hash: opts.hash || '#/', local: 'who' in opts ? (opts.who ? { 'contractmgr2.whoami.folder:k': opts.who } : {}) : { 'contractmgr2.whoami.folder:k': '1' } });
  const go = async (h) => { await s.hash(h); return s.last().ctx; };
  return Object.assign(s, { data, apart, go, shell: s.w.CM.shell, menu: () => s.ids['nav-todos'].innerHTML, nav: () => text(s.ids['task-nav'].innerHTML),
    press: (name) => s.click({ 'data-action': name }), act: async (fn) => { s.behaviour.action = fn; await s.click({ 'data-action': 'act' }); s.behaviour.action = null; } });
}

/* ---------- the pure parts ---------- */

test('the key, and where one can be had', () => {
  assert.equal(TF.storeKey('folder:k'), 'tasks:folder:k');
  assert.deepEqual([TF.available({ demo: true }), TF.available({}), TF.available(null)], [true, true, false]);
  ST.canPick = false;
  assert.deepEqual([TF.available({ demo: true }), TF.available({ demo: false })], [true, false]);
});

test('me: by the reference, blanks and capitals aside; the first by id of two; nobody without one', async () => {
  const model = async (people) => { const r = new Repo(new ST.MemoryStorage({ 'people.toml': PEOPLE(people) })); await r.load(); return r.model; };
  const m = await model([['1', 'CSA'], ['2', 'A  B'], ['3', 'Éva'], ['4', 'none']]);
  const there = await model([['10', 'csa'], ['2', 'CSA'], ['5', ' a b '], ['6', 'E\u0301VA'], ['1', 'other']]);
  assert.deepEqual(['1', '2', '3', '4', null, '99', undefined].map((id) => TF.me(m, id, there)), ['2', '5', '6', null, null, null, null]);
  assert.equal(TF.me(m, '1', await model([])), null);
});

test('what a chosen folder is to the data folder', async () => {
  const data = directory('contracts', Object.assign(texts(), { 'TABS/tasks/tasks.toml': 'schema = 1\n' }));
  const is = (h) => TF.relation(data, h);
  assert.deepEqual([await is(data), await is(data.sub('contracts')), await is(data.sub('tasks')), await is(data.sub('tasks/items')), await is(data.sub('Tenders')), await is(data.sub('TABS')), await is(directory('x')), await is(null), await TF.relation(null, data)],
    ['same', 'inside', 'inside', 'inside', 'inside', null, null, null, null]);
});

/* ---------- what the pages are given ---------- */

test('a page of tasks is given the tasks folder and who I am in it; the others the data folder', async () => {
  const s = await world(), home = s.last().ctx;
  assert.equal(home.model.contracts.length > 0, true);
  assert.deepEqual([home.actor.person, home.actor.role, home.apart, home.tasks.same, home.tasks.connected, home.tasks.name], ['1', 'admin', null, false, true, 'TABS']);
  assert.deepEqual([home.tasks.actor.person, home.tasks.actor.role, home.tasks.can.edit, home.tasks.can.admin], ['7', 'editor', true, false]);
  assert.deepEqual(plain(home.tasks.summary), { open: 2, overdue: 2 });
  assert.equal(s.menu(), 'Tasks <span class="badge overdue" title="1 overdue, 0 due today">1</span>', 'mine, not João\'s');
  assert.equal(s.ids['nav-todos'].getAttribute('href'), '#/today');

  const t = await s.go('#/today');
  assert.deepEqual([t.model.tasks.length, t.model.contracts.length, t.actor.person, t.actor.role, t.can.admin, t.apart], [2, 0, '7', 'editor', false, 'TABS']);
  assert.equal(t.repo, home.tasks.repo);
  assert.equal(t.canEdit(t.model.task.get('a')), true);
  assert.equal(t.today(), new Intl.DateTimeFormat('sv', { timeZone: 'Pacific/Kiritimati' }).format(new Date()), 'the time zone of the tasks');
  assert.match(s.nav(), /Lists ?TABS · CSA · Editor$/);
  assert.equal(home.tasks.model.contracts.length, 0, 'nothing of the contracts is read in the tasks folder');
});

test('nobody chosen, nobody there with my reference, a person without a role, and a folder that gives none', async () => {
  for (const [who, people, roles, person, role, says] of [
    [null, null, null, null, null, 'nobody chosen · no role'],
    ['3', null, null, null, null, 'nobody there has your reference · no role'],
    ['1', [['4', 'csa']], null, '4', null, 'csa · no role'],
    ['1', [['12', 'CSA'], ['7', 'Csa']], null, '7', 'editor', 'Csa · Editor'], // twice: the first by id
    ['1', [], '', null, 'admin', 'nobody there has your reference · Administrator']
  ]) {
    const files = Object.assign({}, TASKS);
    if (people) files['people.toml'] = PEOPLE(people);
    if (roles !== null) files['settings.toml'] = 'schema = 1\n';
    const s = await world({ apart: files, who }), t = await s.go('#/today');
    assert.deepEqual([t.actor.person, t.actor.role, t.can.edit], [person, role, role === 'admin' || role === 'editor'], says);
    assert.ok(s.nav().endsWith('TABS · ' + says), s.nav());
  }
});

test('who I am changes there too, with "Who am I?"', async () => {
  const s = await world({ hash: '#/today' });
  assert.equal(s.last().ctx.actor.person, '7');
  s.w.document.activeElement = null;
  await s.change({ 'data-who': '', value: '2' }, 'SELECT');
  assert.deepEqual([s.last().ctx.actor.person, s.last().ctx.actor.role], ['8', 'admin']);
});

test('tasks/ in the data folder wins over the folder remembered, which is not even read', async () => {
  const s = await world({ data: withTasks(), gone: true }), t = s.last().ctx.tasks;
  assert.deepEqual([t.same, t.connected, s.last().ctx.tasksFolder], [true, true, 'TABS']);
  assert.equal(t.repo, s.shell.repo);
  assert.deepEqual(s.messages(), []);
});

test('tasks/ appears in the data folder while another is connected: from then on it is that one', async () => {
  const s = await world({ hash: '#/today' });
  s.data.put('tasks/items/n.toml', task('Inside'));
  await s.focus();
  assert.deepEqual(s.last().ctx.model.tasks.map((x) => x.title), ['Inside']);
  assert.equal(s.last().ctx.apart, null);
});

test('without a tasks folder, or where a folder can\'t be chosen, there are no tasks', async () => {
  const s = await world({ apart: null });
  assert.equal(s.last().ctx.tasks, null);
  assert.match(s.menu(), /^Todos/);
  ST.canPick = false;
  assert.equal(await TF.remembered('folder:k'), null);
});

/* ---------- connect, reconnect, disconnect ---------- */

test('connect: any person, remembered for this data folder; the menu changes at once', async () => {
  const s = await world({ unknown: true, who: '3', hash: '#/settings' });
  assert.match(s.menu(), /^Todos/);
  pick = s.apart;
  await s.press('connect-tasks');
  assert.match(s.menu(), /^Tasks/);
  assert.match(s.messages().join(), /The tasks are now those of the folder “TABS”/);
  assert.deepEqual([kept.get('tasks:folder:k').name, s.asked.length], ['TABS', 0]);
  assert.deepEqual(s.data.all(), texts(), 'nothing is written in the data folder');
  assert.deepEqual(s.apart.all(), TASKS, 'nor in the tasks folder');
});

test('connect: the chooser closed, or a browser that fails, changes nothing', async () => {
  const s = await world({ unknown: true });
  await s.press('connect-tasks');
  assert.deepEqual([s.messages(), kept.size, s.last().ctx.tasks], [[], 0, null]);
  globalThis.showDirectoryPicker = async () => { throw Object.assign(new Error('not allowed here'), { name: 'SecurityError' }); };
  s.w.console = { error() {} };
  await s.press('connect-tasks');
  assert.match(s.messages().join(), /not allowed here/);
  assert.equal(kept.size, 0);
});

test('connect: a folder with no tasks is asked about', async () => {
  const s = await world({ unknown: true, apart: { 'notes.txt': 'mine' } });
  pick = s.apart;
  s.answers.push(false);
  await s.press('connect-tasks');
  assert.match(s.asked[0], /“TABS” holds no tasks yet/);
  assert.deepEqual([kept.size, s.last().ctx.tasks], [0, null]);
  s.answers.push(true);
  await s.press('connect-tasks');
  assert.equal(s.last().ctx.tasks.connected, true);
  await s.go('#/today');
  await s.act((ctx) => ctx.run((repo) => T.quick_add(repo, ctx.actor, 'First')));
  assert.deepEqual(Object.keys(s.apart.all()).map((p) => p.replace(/n[a-z0-9]+\.toml/, 'X')), ['notes.txt', 'tasks/items/X']);
});

test('connect: the data folder itself keeps its tasks in it, by an administrator only', async () => {
  const s = await world({ apart: null, who: '2', hash: '#/settings' });
  pick = s.data.sub('');
  await s.press('connect-tasks');
  assert.match(s.messages().join(), /administrator/i);
  assert.deepEqual([s.data.text('tasks/tasks.toml'), kept.size, s.last().ctx.tasks], [null, 0, null]);
  await s.change({ 'data-who': '', value: '1' }, 'SELECT');
  await s.press('connect-tasks');
  assert.match(s.messages().join(), /“contracts” is this data folder itself/);
  assert.equal(s.data.text('tasks/tasks.toml'), 'schema = 1\n');
  assert.deepEqual([kept.size, s.last().ctx.tasks.same], [0, true]);
  // and then no other is connected
  pick = directory('TABS', TASKS);
  await s.press('connect-tasks');
  assert.match(s.messages().join(), /keeps its own tasks/);
  assert.equal(kept.size, 0);
});

test('connect: a folder where the records are kept is refused; one that can\'t be read leaves the one connected', async () => {
  const s = await world({ hash: '#/settings' });
  pick = s.data.sub('contracts');
  await s.press('connect-tasks');
  assert.match(s.messages().join(), /“contracts” is one of the folders where this data folder keeps its records/);
  pick = directory('Gone', {});
  pick.state.gone = true;
  await s.press('connect-tasks');
  assert.match(s.messages().join(), /The tasks folder &quot;Gone&quot; is no longer there/);
  assert.deepEqual([s.last().ctx.tasks.name, kept.get('tasks:folder:k').name], ['TABS', 'TABS']);
});

test('the permission forgotten: the pages of tasks offer to reconnect, the menu keeps Tasks; refused, then given', async () => {
  const s = await world({ permission: 'prompt', hash: '#/today' });
  assert.equal(s.menu(), 'Tasks');
  assert.match(text(s.ids.view.innerHTML), /^Today The tasks are kept in the folder “TABS”, which is not connected now\. The browser asks again/);
  assert.match(s.ids.view.innerHTML, /data-action="reconnect-tasks"/);
  assert.match(s.nav(), /TABS: not connected$/);
  assert.equal(s.apart.state.asked, 0, 'never asked without a click');
  s.apart.state.answer = 'prompt';
  await s.press('reconnect-tasks');
  assert.match(s.messages().join(), /not allowed to use the tasks folder “TABS”/);
  const home = await s.go('#/');
  assert.deepEqual([home.tasks.connected, home.tasks.why, home.tasks.summary, home.tasks.model, home.tasks.can.edit], [false, 'permission', null, null, false]);
  s.apart.state.answer = 'granted';
  await s.press('reconnect-tasks');
  assert.match(s.menu(), /^Tasks <span/);
  assert.equal((await s.go('#/today')).model.tasks.length, 2);
});

test('gone when the data folder is opened: the contracts open, the page says so, and it is tried again', async () => {
  const s = await world({ gone: true, hash: '#/today' });
  assert.match(text(s.ids.view.innerHTML), /The tasks folder "TABS" is no longer there/);
  assert.equal((await s.go('#/contracts')).model.contracts.length > 0, true);
  await s.go('#/today');
  await s.press('reconnect-tasks');
  assert.match(text(s.ids.view.innerHTML), /is no longer there/);
  s.apart.state.gone = false;
  await s.press('reconnect-tasks');
  assert.equal(s.last().ctx.model.tasks.length, 2);
});

test('disconnect: forgotten, todos are back, no file changes, and an Undo offered before does nothing', async () => {
  const s = await world({ hash: '#/settings' });
  await s.press('disconnect-tasks');
  assert.match(s.menu(), /^Todos/);
  assert.deepEqual([kept.size, s.last().ctx.tasks, s.last().ctx.tasksFolder], [0, null, null]);
  assert.deepEqual(s.apart.all(), TASKS);
});

/* ---------- saves, conflicts and failures of each folder ---------- */

test('saves go to the folder of the page; standalone TABS opens the folder afterwards with no problem', async () => {
  const s = await world({ apart: texts(TABS_EXAMPLE), hash: '#/today' }), before = s.apart.all();
  await s.act(async (ctx) => { assert.ok(await ctx.run((repo) => T.quick_add(repo, ctx.actor, 'Call @CSA !high due:2030-01-02'))); });
  await s.act((ctx) => ctx.run((repo) => T.complete_task(repo, ctx.actor, '1', ctx.shown('task', '1'))));
  assert.deepEqual(s.messages(), []);
  await s.go('#/contracts');
  await s.act(async (ctx) => { assert.ok(await ctx.run((repo) => SUP.save_supplier(repo, ctx.actor, null, { name: 'New supplier' }))); });
  assert.match(s.data.text('suppliers.toml'), /New supplier/);
  assert.equal(Object.keys(s.data.all()).some((p) => p.startsWith('tasks/')), false);
  const after = s.apart.all(), changed = Object.keys(after).filter((p) => after[p] !== before[p]);
  assert.deepEqual(changed.map((p) => (p === 'tasks/items/1.toml' ? p : 'new')).sort(), ['new', 'tasks/items/1.toml']);
  const alone = new Repo(new ST.FolderStorage(s.apart)); // as TABS: every kind of file
  await alone.load();
  assert.deepEqual(alone.model.problems, []);
  const made = alone.model.tasks.find((x) => x.title === 'Call');
  assert.deepEqual([made.assignee, made.created_by, made.priority], ['1', '1', 'high']);
});

test('Undo pressed on a page of contracts takes back the task, in its folder', async () => {
  const s = await world({ hash: '#/today' });
  await s.act(async (ctx) => {
    const r = await ctx.run((repo) => T.complete_task(repo, ctx.actor, 'a'));
    ctx.done('Completed.', null, 'success', { label: 'Undo', run: async (c) => { if (await c.run((repo) => T.undo_complete(repo, c.actor, r.undo))) c.done('Undone.'); } });
  });
  assert.match(s.apart.text('tasks/items/a.toml'), /status = "done"/);
  const n = /data-offer="(\d+)"/.exec(s.messages().join())[1];
  await s.go('#/contracts');
  await s.click({ 'data-action': 'offer', 'data-offer': n });
  assert.match(s.messages().join(), /Undone/);
  assert.equal(s.apart.text('tasks/items/a.toml'), TASKS['tasks/items/a.toml']);
});

test('a conflict in the tasks folder: asked, reloaded from it, or written over in it', async () => {
  for (const choice of ['reload', 'overwrite']) {
    const s = await world({ hash: '#/today' });
    s.apart.put('tasks/items/a.toml', task('Theirs'));
    s.choices.push(choice);
    await s.act((ctx) => ctx.run((repo) => T.complete_task(repo, ctx.actor, 'a')));
    assert.equal(s.conflicts.length, 1);
    if (choice === 'reload') {
      assert.equal(s.last().ctx.model.task.get('a').title, 'Theirs');
      assert.equal(s.apart.text('tasks/items/a.toml'), task('Theirs'));
    } else assert.match(s.apart.text('tasks/items/a.toml'), /title = "Late"[^]*status = "done"/);
    assert.deepEqual(s.data.all(), texts());
  }
});

test('a form of a task keeps the text it was drawn from in the tasks folder', async () => {
  const s = await world({ hash: '#/tasks/a/edit' });
  s.behaviour.render = (ctx) => { if (ctx.route.name === 'tasks:edit') ctx.seen('task', 'a'); return H.html``; };
  await s.go('#/tasks/a/edit');
  s.apart.put('tasks/items/a.toml', task('Theirs'));
  // read by another action: the form is not drawn again
  await s.last().ctx.repo.refresh();
  s.behaviour.form = (ctx, values) => ctx.run((repo) => T.save_task(repo, ctx.actor, 'a', { title: values.title }, ctx.seen('task', 'a')), { form: 'f', values, fields: ['title'] });
  await s.submit(formEl('f', { title: ['Late', 'Mine'] }));
  assert.equal(s.conflicts.length, 1);
  assert.equal(s.apart.text('tasks/items/a.toml'), task('Theirs'));
});

test('a write refused in one folder leaves the other as it was, and usable', async () => {
  const s = await world({ hash: '#/today' });
  s.apart.state.failWrite = true;
  await s.act((ctx) => ctx.run((repo) => T.complete_task(repo, ctx.actor, 'a')));
  assert.match(s.messages().join(), /tasks\/items\/a\.toml could not be saved: the disk refuses it/);
  assert.deepEqual([s.apart.all(), s.data.all()], [TASKS, texts()]);
  assert.equal(s.shell.apart.repo.model.task.get('a').status, 'todo');
  await s.go('#/contracts');
  await s.act(async (ctx) => { assert.ok(await ctx.run((repo) => SUP.save_supplier(repo, ctx.actor, null, { name: 'N1' }))); });
  s.apart.state.failWrite = null;
  s.data.state.failWrite = true;
  await s.act(async (ctx) => { assert.equal(await ctx.run((repo) => SUP.save_supplier(repo, ctx.actor, null, { name: 'N2' })), false); });
  await s.go('#/today');
  await s.act(async (ctx) => { assert.ok(await ctx.run((repo) => T.complete_task(repo, ctx.actor, 'a'))); });
  assert.match(s.apart.text('tasks/items/a.toml'), /status = "done"/);
});

test('one folder gone: said once, by its name, with a way to choose it; the other is still refreshed; back, the message goes', async () => {
  const s = await world();
  s.apart.state.gone = true;
  await s.focus();
  await s.minute();
  assert.equal(s.messages().length, 1);
  assert.match(s.messages()[0], /The tasks folder &quot;TABS&quot; is no longer there[^]*nothing can be saved in it until[^]*data-action="connect-tasks">Choose the tasks folder again…/);
  s.data.put('suppliers.toml', 'schema = 1\n\n[[suppliers]]\nid = "1"\nname = "Outside"\n');
  await s.focus();
  assert.equal(s.shell.repo.model.supplier.get('1').name, 'Outside');
  assert.match(s.messages().join(), /The data folder changed outside/);
  s.apart.state.gone = false;
  await s.focus();
  assert.doesNotMatch(s.messages().join(), /no longer there/);

  const o = await world({ hash: '#/today' });
  o.data.state.gone = true;
  o.apart.put('tasks/items/c.toml', task('New'));
  await o.focus();
  assert.match(o.messages().join(), /The data folder &quot;contracts&quot; is no longer there[^]*data-action="choose-folder"/);
  assert.match(o.messages().join(), /The tasks folder changed outside/);
  assert.equal(o.last().ctx.model.tasks.length, 3);
  await o.act((ctx) => ctx.run((repo) => T.complete_task(repo, ctx.actor, 'c')));
  assert.match(o.apart.text('tasks/items/c.toml'), /status = "done"/);
});

test('gone while saving a task: the message offers the tasks folder, not the data folder', async () => {
  const s = await world({ hash: '#/today' });
  s.apart.state.gone = true;
  await s.act((ctx) => ctx.run((repo) => T.complete_task(repo, ctx.actor, 'a')));
  assert.match(s.messages().join(), /The tasks folder &quot;TABS&quot;[^]*connect-tasks/);
});

test('changed outside in the tasks folder: read each minute, and what is typed is not lost', async () => {
  const s = await world({ hash: '#/today' });
  s.apart.put('tasks/items/a.toml', task('Theirs'));
  await s.minute();
  assert.equal(s.last().ctx.model.task.get('a').title, 'Theirs');
  assert.match(s.messages().join(), /The tasks folder changed outside the application; the page shows it now/);
  const drawn = s.pageCalls.length;
  await s.minute();
  assert.equal(s.pageCalls.length, drawn, 'nothing changed: not drawn again');
});

test('another data folder has its own tasks folder, or none', async () => {
  const s = await world();
  assert.equal(await TF.remembered('folder:other'), null);
  await s.press('close-folder');
  assert.equal(s.shell.apart, null);
});

/* ---------- the pages ---------- */

test('Problems: those of the tasks folder apart, under its name; the menubar counts both', async () => {
  const s = await world({ apart: Object.assign({}, TASKS, { 'tasks/items/x.toml': 'not toml [' }) });
  assert.match(s.ids['problems-link'].textContent, /1 problem$/);
  assert.match(s.ids['problems-link'].title, /in the data folder and the tasks folder/);
  const page = String(SHELL.problems.render(s.last().ctx));
  assert.match(page, /The data folder has no problems[^]*<h2>The tasks folder “TABS”<\/h2>[^]*1 error, 0 warnings[^]*tasks\/items\/x\.toml/);
  assert.match(text(SHELL.problems.render((await world()).last().ctx)), /“TABS” It has no problems\.$/);
  assert.match(text(SHELL.problems.render((await world({ permission: 'prompt' })).last().ctx)), /not connected, so its problems are not known\.$/);
  assert.doesNotMatch(String(SHELL.problems.render((await world({ apart: null })).last().ctx)), /tasks folder/);
});

test('Settings: what can be done in each state, for each role', async () => {
  const section = async (o) => { const s = await world(Object.assign({ hash: '#/settings' }, o)), h = String(SETTINGS.render(s.last().ctx)); return h.slice(h.indexOf('<h2>Tasks</h2>')); };
  const buttons = (h) => [...h.matchAll(/data-action="([a-z-]+-tasks)"/g)].map((x) => x[1]);
  assert.deepEqual(buttons(await section({ apart: null })), ['keep-tasks', 'connect-tasks']);
  assert.deepEqual(buttons(await section({ apart: null, who: '3' })), ['connect-tasks']);
  assert.deepEqual(buttons(await section({ permission: 'prompt' })), ['reconnect-tasks', 'connect-tasks', 'disconnect-tasks']);
  assert.deepEqual(buttons(await section({ data: withTasks(), apart: null })), []);
  const both = await section({ data: withTasks() });
  assert.deepEqual(buttons(both), ['disconnect-tasks']);
  assert.match(text(both), /“TABS” was connected before; it is not used/);
  const on = await section({});
  assert.deepEqual(buttons(on), ['connect-tasks', 'disconnect-tasks']);
  assert.match(text(on), /There you are CSA - Carla, the person with the same reference: Editor\./);
  assert.match(text(await section({ who: '3' })), /Nobody there has your reference: no role\./);
  assert.match(text(await section({ who: null })), /Choose yourself in “Who am I\?” to be known there: no role\./);
  ST.canPick = false;
  assert.equal(String(SETTINGS.render(Object.assign({}, (await world({ apart: null, who: '3' })).last().ctx, { canConnect: false }))).includes('<h2>Tasks</h2>'), false);
});

test('403 of a page of tasks says whose roles they are; the contracts\' as before', async () => {
  const s = await world({ who: '3' });
  assert.match(text(SHELL.forbidden.render(await s.go('#/today'))), /kept in the folder “TABS”, with its own people and roles[^]*nobody has it/);
  assert.match(text(SHELL.forbidden.render(await s.go('#/contracts'))), /Choose yourself in "Who am I\?"/);
});

test('a name of the folder and a reference with markup are shown as text', async () => {
  const bad = '<img src=x onerror=alert(1)>';
  const s = await world({ unknown: true, hash: '#/settings', data: Object.assign(texts(), { 'people.toml': PEOPLE([['1', bad, bad]]) }) });
  pick = directory(bad, Object.assign({}, TASKS, { 'people.toml': PEOPLE([['7', bad, bad]]) }));
  await s.press('connect-tasks');
  const settings = String(SETTINGS.render(s.last().ctx)), problems = String(SHELL.problems.render(s.last().ctx)), said = s.messages().join();
  await s.go('#/today');
  for (const h of [settings, problems, s.ids['task-nav'].innerHTML, said, String(SHELL.forbidden.render(Object.assign({}, s.last().ctx, { actor: { person: null, role: null } })))]) {
    assert.ok(h.includes('&lt;img'), h.slice(0, 200));
    assert.ok(!h.includes('<img'));
  }
});

/* ---------- links and the demonstration ---------- */

// @relation(LNK-0006, scope=function)
test('links of a task: a contract is of the data folder, a person of the tasks folder has no page', async () => {
  const fs = require('node:fs'), vm = require('node:vm'), router = require('../app/js/ui/router.js');
  const s = await world(), taskLinks = { target: require('../app/js/domain/tasks/links.js').target };
  const CM = { pages: {}, router, journalLinks: require('../app/js/domain/journal-links.js'), shell: s.shell };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'js', 'tabs-pages.js'), 'utf8'), { self: { CM, TABS: { pages: {}, taskLinks } } });
  const m = s.shell.apart.repo.model, to = (kind, key) => { const x = taskLinks.target(m, kind, key); return x && (x.external ? 'text' : router.href(x.name, x.params)); };
  assert.deepEqual([to('contract', '1'), to('tender', '1'), to('contract', 'none'), to('task', 'a'), to('task', 'z'), to('person', 'csa'), to('person', 'RMS')],
    ['#/contracts/1', '#/tenders/1', null, '#/tasks/a', null, 'text', null]);
});

// @relation(INT-0005, scope=function)
test('the demonstration with the tasks in a folder of their own, connected from the start or from Settings', async () => {
  const exampleData = { files: texts(), images: {}, tasks: texts(path.join(__dirname, '..', 'example-tasks')) };
  const demoStorage = (d) => new ST.MemoryStorage(d.files, 'demonstration');
  const start = (search) => shell(null, { search, exampleData, demoStorage, taskPages: PAGES, pages: { 'tasks-away': away } });
  const apart = await start('?demo&tasks=apart'), t = apart.last().ctx.tasks;
  assert.deepEqual([t.same, t.connected, t.name, t.model.tasks.length > 5, t.model.problems.length], [false, true, 'tasks demonstration', true, 0]);
  const off = await start('?demo&tasks=off');
  assert.equal(off.last().ctx.tasks, null);
  await off.click({ 'data-action': 'connect-tasks' });
  assert.equal(off.last().ctx.tasks.same, false);
  await off.click({ 'data-action': 'disconnect-tasks' });
  assert.equal(off.last().ctx.tasks, null);
  assert.equal(kept.size, 0, 'nothing of a demonstration is remembered');
});

/* ---------- the findings of the security review of T4 ---------- */

// The cursor is in a field: the view is not drawn again when the folder is read
const typing = (s) => { s.w.document.activeElement = { tagName: 'INPUT', type: 'text', id: 't', classList: { contains: () => false }, closest: () => null, isContentEditable: false, focus() {} }; };

test('tasks/ appears in the data folder while a form of a task is open: it is written in neither folder, and that is said', async () => {
  const inside = task('Another task, of the data folder', 'notes = "important"\n');
  for (const by of ['form', 'tick']) {
    const s = await world({ hash: '#/tasks/a/edit' });
    typing(s);
    s.data.put('tasks/items/a.toml', inside);
    await s.focus();
    assert.match(s.messages().join(), /The tasks of this data folder are now kept in it, and no longer in “TABS”/);
    let ran = 0;
    s.behaviour.form = s.behaviour.action = () => { ran++; };
    if (by === 'form') await s.submit(formEl('f', { title: ['', 'Lost'] })); else await s.click({ 'data-action': 'act' });
    assert.match(s.messages().join(), /another folder than the one this page was drawn from, so nothing was saved/);
    assert.deepEqual([ran, s.data.text('tasks/items/a.toml'), s.last().ctx.apart], [0, inside, null], 'the page is now that of the data folder');
    assert.deepEqual(s.apart.all(), TASKS);
  }
  // what is typed stays, and is still not saved
  const t = await world({ hash: '#/tasks/a/edit' });
  typing(t);
  t.data.put('tasks/items/a.toml', inside);
  await t.focus();
  const form = formEl('f', { title: ['', 'Typed'] }), drawn = t.last();
  await t.input(form);
  await t.submit(form);
  assert.match(t.messages().join(), /so nothing was saved\. Copy what you typed/);
  assert.deepEqual([t.shell.dirty, t.last() === drawn, t.data.text('tasks/items/a.toml')], [true, true, inside]);
});

test('an Undo offered before the tasks moved to the data folder does nothing', async () => {
  const s = await world({ hash: '#/today' });
  let ran = 0;
  await s.act(async (ctx) => ctx.done('Done.', null, 'success', { label: 'Undo', run: async () => { ran++; } }));
  const n = /data-offer="(\d+)"/.exec(s.messages().join())[1];
  s.data.put('tasks/tasks.toml', 'schema = 1\n');
  await s.focus();
  await s.click({ 'data-action': 'offer', 'data-offer': n });
  assert.equal(ran, 0);
});

test('a tasks folder that does not answer: the contracts open, are read again and are saved', async () => {
  const limit = TF.limits.answer;
  try {
    const s = await world({ hang: true, hash: '#/contracts' });
    assert.equal(s.last().ctx.model.contracts.length > 0, true);
    assert.deepEqual([s.last().ctx.tasks.connected, s.last().ctx.tasks.why], [false, 'reading']);
    const save = (name) => s.act((ctx) => ctx.run((repo) => SUP.save_supplier(repo, ctx.actor, null, { name })));
    await save('While it opens');
    assert.match(s.data.text('suppliers.toml'), /While it opens/);
    await s.go('#/today');
    assert.match(text(s.ids.view.innerHTML), /It is being read/);

    const w = await world({ hash: '#/contracts' });
    w.apart.state.hang = true;
    w.focus();
    await w.act((ctx) => ctx.run((repo) => SUP.save_supplier(repo, ctx.actor, null, { name: 'While it is read again' })));
    assert.match(w.data.text('suppliers.toml'), /While it is read again/);
    w.data.put('contracts/zz.toml', 'schema = 1\nnumber = "zz"\n');
    await w.focus();
    assert.ok(w.last().ctx.model.contract.has('zz'), 'and the data folder is still read again');
  } finally { TF.limits.answer = limit; }
});

test('a tasks folder that does not answer is given up after a while, and can be tried again', async () => {
  const limit = TF.limits.answer;
  TF.limits.answer = 20;
  try {
    const s = await world({ hang: true, hash: '#/today' });
    await new Promise((r) => setTimeout(r, 60));
    assert.match(text(s.ids.view.innerHTML), /did not answer/);
    s.apart.state.hang = false;
    await s.press('reconnect-tasks');
    assert.equal(s.last().ctx.model.tasks.length, 2);
    s.apart.state.hang = true;
    await s.focus();
    await new Promise((r) => setTimeout(r, 60));
    assert.match(s.messages().join(), /The tasks folder .*could not be read again .*did not answer/);
  } finally { TF.limits.answer = limit; }
});

test('a folder kept for tasks only whose last task is deleted elsewhere is empty of tasks, not gone', async () => {
  const s = await world({ apart: { 'notes.txt': 'mine', 'tasks/items/a.toml': task('Only') }, hash: '#/today' });
  s.apart.drop('tasks/items/a.toml');
  await s.focus();
  assert.doesNotMatch(s.messages().join(), /has no file any more/);
  assert.equal(s.last().ctx.model.tasks.length, 0);
  await s.act((ctx) => ctx.run((repo) => T.quick_add(repo, ctx.actor, 'Next')));
  assert.deepEqual([s.messages(), Object.keys(s.apart.all()).length], [[], 2]);
  for (const p of Object.keys(s.apart.all())) s.apart.drop(p);
  await s.focus();
  assert.match(s.messages().join(), /has no file any more/, 'with nothing at all in it, it is gone');
});

test('a tick that waits while another tasks folder is connected does not act on that one', async () => {
  const s = await world({ hash: '#/today' });
  pick = directory('Other', { 'tasks/items/a.toml': task('Same id, of another folder') });
  let ran = 0;
  s.behaviour.action = () => { ran++; };
  let tick;
  const other = pick;
  globalThis.showDirectoryPicker = async () => { tick = s.change({ 'data-action': 'act' }, 'INPUT'); return other; };
  await s.press('connect-tasks');
  await tick;
  assert.equal(s.last().ctx.tasks.name, 'Other');
  assert.equal(ran, 0);
});

test('"Lose them", then the chooser closed: the form is still not saved, and is asked about again', async () => {
  const s = await world({ hash: '#/tasks/a/edit' });
  await s.input(formEl('f', { title: ['Late', 'Typed'] }));
  assert.equal(s.shell.dirty, true);
  s.answers.push(true);
  await s.press('connect-tasks');
  assert.equal(s.shell.dirty, true);
});

test('another data folder opened while the tasks folder is chosen: nothing is remembered nor connected', async () => {
  const s = await world({ unknown: true, hash: '#/settings' });
  const chosen = s.apart;
  globalThis.showDirectoryPicker = async () => { s.shell.repo = Object.assign(Object.create(Object.getPrototypeOf(s.shell.repo)), s.shell.repo); return chosen; };
  await s.press('connect-tasks');
  assert.deepEqual([kept.size, s.shell.apart], [0, null]);
});

test('what fails in the tasks folder is not said to be the data folder', async () => {
  const s = await world({ hash: '#/today' }), repo = s.last().ctx.repo;
  await assert.rejects(repo.save([{ kind: 'task', id: 'a', remove: true }], { base: {} }), /^RepoError: The tasks folder was read again|^Error: The tasks folder was read again/);
  repo.storage.list = async () => { throw new Error('denied'); };
  await s.act((ctx) => ctx.run((r) => T.delete_task(r, ctx.actor, 'a')));
  assert.match(s.messages().join(), /The tasks folder could not be read again, so nothing was saved: denied/);
  const C = require('../app/js/services/common.js');
  await assert.rejects(C.reread(repo), /The tasks folder could not be read again/);
});

/* ---------- the tasks on the pages of the contracts (T5) ---------- */

test('a page of a contract acts on its tasks in their folder: what it showed of them, Undo, and a change made meanwhile', async () => {
  const s = await world({ hash: '#/contracts/1' }), tick = (fn) => s.act((ctx) => fn(ctx.tasks.context(), ctx));
  await tick(async (there, ctx) => {
    assert.deepEqual([ctx.repo === s.shell.repo, there.repo === ctx.tasks.repo, there.actor.person, ctx.actor.person, there.can.admin], [true, true, '7', '1', false]);
    const r = await there.run((repo) => T.complete_task(repo, there.actor, 'a', there.shown('task', 'a')));
    there.done('Completed.', null, 'success', { label: 'Undo', run: async (c) => { await c.run((repo) => T.undo_complete(repo, c.actor, r.undo)); } });
  });
  assert.match(s.apart.text('tasks/items/a.toml'), /status = "done"/);
  await s.click({ 'data-action': 'offer', 'data-offer': /data-offer="(\d+)"/.exec(s.messages().join())[1] });
  assert.equal(s.apart.text('tasks/items/a.toml'), TASKS['tasks/items/a.toml']);
  assert.deepEqual(s.data.all(), texts());
  // changed and read again without the view being drawn: the tick was decided on what it showed
  typing(s);
  s.apart.put('tasks/items/a.toml', task('Theirs'));
  await s.last().ctx.tasks.repo.refresh();
  await tick((there) => there.run((repo) => T.complete_task(repo, there.actor, 'a', there.shown('task', 'a'))));
  assert.equal(s.apart.text('tasks/items/a.toml'), task('Theirs'));
  // and tasks/ in the data folder: the page can tell
  let same = [];
  await s.act((ctx) => { same.push(ctx.sameTasks()); });
  s.data.put('tasks/tasks.toml', 'schema = 1\n');
  await s.focus();
  await s.act((ctx) => { same.push(ctx.sameTasks()); });
  assert.deepEqual(same, [true, false]);
});

test('tasks/ arrives in the data folder and only the save sees it: no todo is moved to the folder that is no longer read, and the page is drawn again', async () => {
  const s = await world({ hash: '#/todos/move' }), MOVE = require('../app/js/ui/pages/todos.js').move.forms['todos-move'];
  s.data.put('tasks/tasks.toml', 'schema = 1\n');
  const before = [s.data.all(), s.apart.all()], drawn = s.last();
  const picks = Object.fromEntries(require('../app/js/services/todos.js').todo_rows(s.shell.repo.model, null, 'all').map((r) => ['pick:' + (r.contract ? 'contract:' + r.contract.id : 'tender:' + r.tender.id) + ':' + r.entry.id, 'new']));
  assert.ok(Object.keys(picks).length);
  await s.act((ctx) => MOVE(ctx, picks));
  assert.deepEqual([s.data.all(), s.apart.all()], before);
  assert.match(s.messages().join(), /now kept in another folder/);
  assert.notEqual(s.last(), drawn);
  assert.equal(s.last().ctx.tasks.same, true);
});

/* ---------- the alerts (T6) ---------- */

// Stand-ins of TABS.alerts, TABS.idb and TABS.alertsDevice: what the shell asks of them
function alarms() {
  const calls = [], dropped = [];
  let env = null;
  const view = { waiting: [], coming: [] };
  return { calls, dropped, view, env: () => env,
    tabs: {
      alerts: { create: (e) => { env = e; return { open: (f) => { calls.push(['open', f]); }, close: () => { calls.push(['close']); e.changed(0); }, look: () => { calls.push(['look']); }, view: () => view }; } },
      idb: { here: () => true, update: async (k, fn) => {
        const next = fn(k === 'alerts' ? { folder: 'folder:k', alerts: [] } : { whose: 'all', state: {} });
        if (next !== undefined) dropped.push([k, next]);
      } }, alertsDevice: { SNAPSHOT: 'alerts', keyOf: (f) => 'alerts:' + f }
    } };
}
const opened = (a) => a.calls.filter((c) => c[0] === 'open').map((c) => c[1]);

// @relation(INT-0015, scope=line)
test('alerts: opened over the tasks of the folder of their own, under the key of the data folder, with the person there; the bell is shown', async () => {
  const a = alarms(), s = await world({ tabs: a.tabs });
  assert.equal(s.ids.bell.hidden, false);
  assert.equal(opened(a).length, 1);
  const f = opened(a)[0];
  assert.deepEqual([f.key, f.repo === s.shell.apart.repo, f.person(), f.demo], ['folder:k', true, '7', false]);
  await s.focus();
  assert.equal(opened(a).length, 1, 'the same folder is only looked at again');
  a.env().changed(2);
  assert.match(s.w.document.title, /^\(2\) /);
  assert.match(s.ids['bell-count'].innerHTML, />2</);
  assert.equal(s.ids.bell.getAttribute('aria-label'), 'Alerts: 2 reminders wait');
});

// @relation(INT-0015, scope=line)
test('alerts: tasks off, no bell and nothing opened', async () => {
  const a = alarms(), s = await world({ tabs: a.tabs, apart: null });
  assert.equal(s.ids.bell.hidden, true);
  assert.deepEqual(opened(a), []);
});

// @relation(INT-0015, scope=line)
test('alerts: disconnecting closes them and takes away what was left for the worker', async () => {
  const a = alarms(), s = await world({ tabs: a.tabs, hash: '#/settings' });
  a.calls.length = 0;
  await s.press('disconnect-tasks');
  assert.ok(a.calls.some((c) => c[0] === 'close'));
  assert.deepEqual(JSON.parse(JSON.stringify(a.dropped)), [['alerts:folder:k', { whose: 'all' }], ['alerts', null]]);
  assert.equal(s.ids.bell.hidden, true);
});

// @relation(INT-0015, scope=line)
test('alerts: tasks/ arriving in the data folder moves them to it', async () => {
  const a = alarms(), s = await world({ tabs: a.tabs });
  s.data.put('tasks/tasks.toml', 'schema = 1\n');
  await s.focus();
  assert.equal(opened(a).at(-1).repo, s.shell.repo);
  assert.ok(a.dropped.length >= 1);
});

// @relation(INT-0015, scope=line)
test('alerts: looked at when the window gets the focus, also with nothing changed, and while something is typed', async () => {
  const a = alarms(), s = await world({ tabs: a.tabs, hash: '#/tasks/a/edit' });
  const looks = () => a.calls.filter((c) => c[0] === 'look').length;
  let n = looks();
  await s.focus();
  assert.ok(looks() > n);
  s.shell.dirty = true;
  n = looks();
  await s.focus();
  assert.ok(looks() > n);
});
