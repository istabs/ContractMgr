// The tasks of TABS as pages of this application: on or off by what the folder holds, turning them on, the menubar, the
// dashboard, the links to records, and the demonstration.
// @relation(INT-0001, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { MemoryStorage } = require('../app/js/storage.js');
const { Repo } = require('../app/js/repo.js');
const S = require('../app/js/services/settings.js');
const model = require('../app/js/model.js');
const router = require('../app/js/ui/router.js');
const who = require('../app/js/ui/who.js');
const { shell, H } = require('./shell-harness.js');
const { texts } = require('./example.js');

const ADMIN = { person: '1', role: 'admin' };
const open = async (files) => { const storage = new MemoryStorage(files), repo = new Repo(storage); await repo.load(); return { storage, repo }; };
const TASK = 'schema = 1\ntitle = "Sign"\ndue = "2000-01-01"\n';

test('tasks are on with a file of lists or a task, and off without either', async () => {
  for (const [files, on] of [[{}, false], [{ 'tasks/tasks.toml': 'schema = 1\n' }, true], [{ 'tasks/items/1.toml': TASK }, true], [{ 'tasks/calendar.ics': 'x' }, false]]) {
    const { repo } = await open(Object.assign(texts(), files));
    assert.equal(S.tasks_on(repo), on, Object.keys(files).join());
  }
});

test('keep tasks: an administrator, once; the file has no list and the folder then keeps tasks', async () => {
  const { repo, storage } = await open(texts());
  for (const actor of [{ person: '2', role: 'editor' }, { person: '3', role: 'viewer' }, { person: null, role: null }, null]) {
    await assert.rejects(S.keep_tasks(repo, actor), { name: 'Forbidden' });
  }
  assert.equal(S.tasks_on(repo), false);
  await S.keep_tasks(repo, ADMIN);
  assert.equal(S.tasks_on(repo), true);
  assert.deepEqual([repo.model.lists, repo.model.tasks, repo.model.problems.filter((p) => /tasks/.test(p.file))], [[], [], []]);
  await assert.rejects(S.keep_tasks(repo, ADMIN), /already keeps tasks/);
  assert.ok('tasks/tasks.toml' in storage.files);
});

test('keep tasks: a file of lists made elsewhere meanwhile, also one that is not TOML, is not written over', async () => {
  for (const theirs of ['schema = 1\n\n[[lists]]\nid = "1"\nname = "Work"\nposition = 1\n', 'not toml [']) {
    const { repo, storage } = await open(texts());
    await storage.write('tasks/tasks.toml', theirs);
    await assert.rejects(S.keep_tasks(repo, ADMIN), /already keeps tasks/);
    assert.equal(storage.files['tasks/tasks.toml'].text, theirs);
  }
});

test('a task or a list of the model may be changed by who may edit; one that is gone by nobody', async () => {
  const { repo } = await open(Object.assign(texts(), { 'tasks/items/1.toml': TASK }));
  const m = repo.model, t = m.task.get('1');
  assert.equal(who.canEdit(m, ADMIN, false, [], t), true);
  assert.equal(who.canEdit(m, ADMIN, true, [], t), false);
  assert.equal(who.canEdit(m, { person: '3', role: 'viewer' }, false, [], t), false);
  assert.equal(who.canEdit(m, ADMIN, false, [], { id: '1' }), false);
  assert.equal(who.canEdit(m, ADMIN, false, [], null), true);
});

test('one folder: the paths of records', async () => {
  const { repo } = await open(Object.assign(texts(), { 'tasks/items/1.toml': TASK }));
  const m = repo.model;
  assert.deepEqual([model.folderOf(m, 'task', '1'), model.pathOf(m, 'task', '1'), model.pathOf(m, 'lists', '')], ['', 'tasks/items/1.toml', 'tasks/tasks.toml']);
});

test('every route the pages of tasks ask for is there', () => {
  const fs = require('node:fs'), path = require('node:path');
  const dir = path.join(__dirname, '..', 'app', 'js', 'ui', 'pages');
  const names = new Set();
  for (const f of ['task-views', 'task-lists', 'task-form', 'board', 'calendar', 'lists']) {
    for (const [, n] of fs.readFileSync(path.join(dir, f + '.js'), 'utf8').matchAll(/\bhref\('([a-z:-]+)'/g)) names.add(n);
  }
  assert.ok(names.size > 8);
  for (const n of names) assert.doesNotThrow(() => router.href(n, { id: '1' }), n);
  assert.equal(router.href('people:edit', { id: '2' }), '#/contracts/people/2/edit');
});

test('in the shell: Todos without tasks; Tasks with its count where they are on, and ctx.tasks', async () => {
  const off = await shell(texts());
  assert.equal(off.ids['nav-todos'].getAttribute('href'), '#/todos');
  assert.match(off.ids['nav-todos'].innerHTML, /^Todos/);
  assert.equal(off.last().ctx.tasks, null);

  const on = await shell(Object.assign(texts(), { 'tasks/items/1.toml': TASK }));
  assert.equal(on.ids['nav-todos'].getAttribute('href'), '#/today');
  assert.match(on.ids['nav-todos'].innerHTML, /^Tasks <span class="badge overdue" title="1 overdue, 0 due today">1<\/span>$/);
  assert.equal(JSON.stringify(on.last().ctx.tasks.summary), JSON.stringify({ open: 1, overdue: 1 })); // of the other realm
});

// @relation(LNK-0006, scope=function)
test('the links of a task and of its notes: records of this application are opened, people and tasks are left to the task code', async () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const own = require('../app/js/domain/tasks/links.js');
  const taskLinks = { target: own.target };
  const CM = { pages: {}, router, journalLinks: require('../app/js/domain/journal-links.js') };
  const self = { CM, TABS: { pages: {}, taskLinks } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'js', 'tabs-pages.js'), 'utf8'), { self });
  const { repo } = await open(Object.assign(texts(), { 'tasks/items/1.toml': TASK }));
  const m = repo.model, to = (kind, key) => { const x = taskLinks.target(m, kind, key); return x && (x.external ? 'external' : router.href(x.name, x.params)); };
  const c = m.contract.get('1');
  assert.deepEqual([to('contract', '1'), to('contract', c.number), to('contract', c.number.toLowerCase()), to('tender', m.tenders[0].id), to('supplier', m.suppliers[0].id), to('scope', m.scopes[0].id)],
    ['#/contracts/1', '#/contracts/1', '#/contracts/1', '#/tenders/' + m.tenders[0].id, '#/contracts/suppliers', '#/scopes']);
  assert.deepEqual([to('contract', 'none'), to('tender', '999'), to('supplier', '<x>'), to('scope', '999')], [null, null, null, null]);
  assert.equal(to('person', m.people[0].ref), '#/contracts/people/' + m.people[0].id + '/edit');
  assert.deepEqual([to('task', '1'), to('task', '999'), to('person', 'nobody'), to('report', 'gantt')], ['#/tasks/1', null, null, 'external']);
});

// @relation(INT-0006, scope=function)
test('a person named by a task is not deleted: assigned, linked, or in a task file that is not understood', async () => {
  const L = require('../app/js/services/lookups.js'), E = require('../app/js/ui/errors.js');
  const people = 'schema = 1\n\n[[people]]\nid = "1"\nref = "A"\n\n[[people]]\nid = "2"\nref = "B"\n';
  const world = (task) => open(Object.assign({ 'people.toml': people }, task ? { 'tasks/items/t.toml': task } : {}));
  for (const [line, n] of [['assignee = "2"', 1], ['links = ["person:2"]', 1], ['assignee = "2"\nlinks = ["person:2"]', 1], ['assignee = "2"\narchived = true', 1], ['status = "done"\nassignee = "2"', 1]]) {
    const { repo, storage } = await world('schema = 1\ntitle = "Sign"\n' + line + '\n');
    const before = storage.files['people.toml'].text;
    await assert.rejects(L.delete_person(repo, ADMIN, '2'), (e) => {
      assert.match(e.message, new RegExp("^'B' is assigned or linked in " + n + ' task, so it can'), line);
      assert.deepEqual(E.describe(e, repo.model).links, [{ href: '#/tasks/t', label: 'Task Sign' }]);
      return true;
    });
    assert.equal(storage.files['people.toml'].text, before);
  }
  const broken = await world('not toml [');
  await assert.rejects(L.delete_person(broken.repo, ADMIN, '2'), /can't be deleted/);
  const free = await world('schema = 1\ntitle = "Sign"\nassignee = "1"\n');
  await L.delete_person(free.repo, ADMIN, '2');
  assert.equal(free.repo.model.people.length, 1);
});
