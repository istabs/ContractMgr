// The task pages drawn in Node: none, one, many; each role; read only; a refused form; hostile values; what each
// action and form writes.
// @relation(TSK-0001, scope=file)
// @relation(TSK-0003, scope=file)
// @relation(TSK-0007, scope=file)
// @relation(TSK-0008, scope=file)
// @relation(TSK-0009, scope=file)
// @relation(TSK-0010, scope=file)
// @relation(TSK-0012, scope=file)
// @relation(UI-0005, scope=file)
// @relation(UI-0031, scope=file)
// @relation(UI-0035, scope=file)
// @relation(UI-0036, scope=file)
// @relation(LNK-0001, scope=file)
// @relation(LNK-0003, scope=file)
// @relation(STO-0040, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const lists = require('../../app/js/ui/pages/task-lists.js');
const forms = require('../../app/js/ui/pages/task-form.js');
const V = require('../../app/js/ui/pages/task-views.js');
const T = require('../../app/js/ui/table.js');
const R = require('../../app/js/ui/router.js');
const { pages, clean, HOSTILE } = require('./pages.js');

const PAGES = { today: lists.today, upcoming: lists.upcoming, overdue: lists.overdue, done: lists.done, 'tasks:list': lists.list,
  'tasks:detail': forms.detail, 'tasks:create': forms.create, 'tasks:edit': forms.edit };
const open = (tasks, files) => pages(PAGES, files, tasks);
const q = (s) => JSON.stringify(s);
const rows = (html) => (html.match(/class="tick-cell"/g) || []).length;

const SOME = {
  a: 'due = "2027-01-04"\nassignee = "1"\nlist = "1"\n',
  b: 'due = "2027-01-05"\n',
  c: 'due = "2027-01-09"\nassignee = "2"\n',
  d: 'status = "done"\ndone_at = "2027-01-02T10:00:00Z"\n',
  e: 'archived = true\ndue = "2027-01-05"\n'
};

test('days as they are written', () => {
  const t = '2027-01-05';
  assert.equal(V.dayText('2027-01-05', t), 'Today');
  assert.equal(V.dayText('2027-01-06', t), 'Tomorrow');
  assert.equal(V.dayText('2027-01-04', t), 'Yesterday');
  assert.equal(V.dayText('2027-01-09', t), 'Sat 9 Jan 2027');
  assert.equal(V.dayText('', t), '');
  assert.equal(V.repeatText(null, t), '');
  assert.equal(V.repeatText({ every: 1, unit: 'days', weekdays: [], day: null, from: 'due', until: null }, t), 'Every day');
  assert.equal(V.repeatText({ every: 2, unit: 'weeks', weekdays: ['mon', 'fri'], day: null, from: 'done', until: '2027-01-09' }, t),
    'Every 2 weeks on Mon, Fri, counted from the day it is completed, until Sat 9 Jan 2027');
  assert.equal(V.repeatText({ every: 1, unit: 'months', weekdays: [], day: 31, from: 'due', until: null }, t), 'Every month on day 31');
});

test('Today, Upcoming, Overdue and Done: none, then the tasks of the person and of nobody', async () => {
  const none = await open({});
  assert.match(none.open('#/today').html, /Nothing is overdue or due today\./);
  assert.match(none.open('#/upcoming').html, /Nothing is due after today\./);
  assert.match(none.open('#/overdue').html, /Nothing is overdue\./);
  assert.match(none.open('#/done').html, /No task is done yet\./);

  const p = await open(SOME);
  const today = p.open('#/today').html;
  assert.equal(rows(today), 2);
  assert.match(today, /<h2>Overdue <span class="badge">1<\/span>/);
  assert.match(today, /<h2>Today <span class="badge">1<\/span>/);
  assert.match(today, /Show everyone&#x27;s|Show everyone&#39;s|Show everyone's/);
  assert.equal(rows(p.open('#/upcoming').html), 0, 'another person\'s is not shown');
  assert.equal(rows(p.open('#/upcoming?whose=all').html), 1);
  assert.equal(rows(p.open('#/upcoming', { person: '2' }).html), 1);
  assert.equal(rows(p.open('#/overdue').html), 1);
  assert.equal(rows(p.open('#/overdue', { person: '2' }).html), 0);
  assert.equal(rows(p.open('#/today', { person: null }).html), 2, 'nobody chosen: everyone\'s');
  assert.equal(rows(p.open('#/done').html), 1);
});

test('the box that adds a task and the ticks: only for who may write', async () => {
  const p = await open(SOME);
  for (const [person, readOnly, may] of [['1', false, true], ['2', false, true], ['3', false, false], ['1', true, false]]) {
    const html = p.open('#/tasks', { person, readOnly }).html;
    assert.equal(/data-form="quick"/.test(html), may, person + ' ' + readOnly);
    assert.equal(/class="tick" id="done-a"[^>]* disabled/.test(html), !may);
  }
});

test('the list: filters kept in the address, sorting, groups, pages, a link filter', async () => {
  const none = await open({});
  assert.match(none.open('#/tasks').html, /No tasks yet\./);
  const p = await open(SOME);
  const all = p.open('#/tasks').html;
  assert.equal(rows(all), 4, 'archived only when asked');
  assert.match(all, /4 tasks/);
  assert.equal(rows(p.open('#/tasks?archived=on').html), 5);
  assert.match(p.open('#/tasks?q=zzz').html, /No task matches\.[\s\S]*|0 tasks/);
  assert.equal(rows(p.open('#/tasks?list=1').html), 1);
  assert.equal(rows(p.open('#/tasks?list=none&assignee=none&status=todo').html), 1);
  assert.match(p.open('#/tasks?list=1').html, /<option value="1" selected>Work<\/option>/);
  assert.match(p.open('#/tasks?group=status').html, /<h2>To do/);
  assert.equal(lists.queryOf(R.parse('#/tasks?group=nothing&sort=constructor&down=on')).group, '');
  assert.equal(lists.queryOf(R.parse('#/tasks?group=nothing&sort=constructor&down=on')).sort, '');
  assert.match(p.open('#/tasks?link=person%3A1').html, /linked to person:1/);
});

test('pages of a long list', () => {
  const list = Array.from({ length: 120 }, (_, i) => i);
  assert.deepEqual([T.paginate(list, '', 50).rows.length, T.paginate(list, '3', 50).rows.length, T.paginate(list, '99', 50).page], [50, 20, 3]);
  for (const bad of ['0', '-1', 'x', '1.5']) assert.equal(T.paginate(list, bad, 50).page, 1, bad);
  assert.equal(T.paginate(list, ' ALL ', 50, 100).capped, true);
  assert.equal(T.paginate([], '2').page, 1);
  const route = R.parse('#/tasks?q=a');
  assert.equal(T.pager(route, T.paginate([1], '1')).text, '');
  assert.match(T.pager(route, T.paginate(list, '2', 50)).text, /Page 2 of 3[\s\S]*Show all 120/);
  assert.match(T.pager(route, T.paginate(list, 'all', 50, 100)).text, /the first 100 of 120/);
});

test('one line adds a task; what was not understood is said and stays in the title; an empty line does nothing', async () => {
  const p = await open({});
  const v = p.open('#/today');
  await v.send('quick', { line: '   ' });
  assert.deepEqual(p.w.writes, []);
  assert.deepEqual(v.said, [], 'nothing to say about an empty box');
  await v.send('quick', { line: 'Call them ^nowhere due:today' });
  assert.equal(v.reset, true);
  assert.match(v.said.join(), /Added 'Call them \^nowhere'\. Kept in the title: '\^nowhere'/);
  assert.equal(p.w.repo.model.tasks[0].due, '2027-01-05');
  const viewer = p.open('#/today', { person: '3' });
  await viewer.send('quick', { line: 'x' });
  assert.equal(viewer.refused.name, 'Forbidden');
  assert.equal(viewer.reset, undefined, 'the line stays');
});

test('the tick completes and reopens; a repeating task says the next date and can be undone', async () => {
  const p = await open({ a: 'due = "2027-01-04"\nrepeat = {every = 1, unit = "weeks"}\n', b: '' });
  const v = p.open('#/tasks');
  await v.act('toggle', { 'data-id': 'b' }, { checked: true });
  assert.equal(p.w.repo.model.task.get('b').status, 'done');
  assert.match(v.said.join(), /Completed 'Task b'\./);
  await v.act('toggle', { 'data-id': 'b' }, { checked: false });
  assert.equal(p.w.repo.model.task.get('b').status, 'todo');
  await v.act('toggle', { 'data-id': 'a' }, { checked: true });
  assert.match(v.said.at(-1), /Next: Mon 11 Jan 2027\./);
  assert.equal(v.button.label, 'Undo');
  await v.button.run(v.ctx());
  assert.equal(p.w.repo.model.task.get('a').due, '2027-01-04');
  await v.act('toggle', { 'data-id': 'zz' }, { checked: true });
  assert.ok(v.refused);
});

const FULL = 'title = ' + q(HOSTILE) + '\nnotes = ' + q(HOSTILE + ' [[task:b]] [[person:CSA|me]] [[person:nobody]] [[contract:12]]') +
  '\nlist = "9"\nassignee = "99"\ntags = [' + q(HOSTILE) + ']\nlinks = ["task:b", "person:1", "person:99", "contract:12"]\n' +
  'due = "2027-01-04"\ndue_time = "14:30"\nstart = "2027-01-01"\npriority = "high"\nstatus = "waiting"\n' +
  'checklist = [{id = "c1", text = ' + q(HOSTILE) + ', done = true}]\nreminders = [{id = "r1", before = 1500}, {id = "r2", at = "2027-01-04T09:00:00Z"}]\n' +
  'completions = [{at = "2027-01-01T10:00:00Z", by = "1", due = "2027-01-01"}]\ncreated_at = "2027-01-01T10:00:00Z"\ncreated_by = "1"\n';

test('the page of a task: everything of it, links, hostile values as text; missing records say so', async () => {
  const p = await open({ b: '' }, { 'tasks/items/a.toml': 'schema = 1\n' + FULL });
  const v = p.open('#/tasks/a');
  const html = v.html;
  clean(assert, html);
  assert.match(html, /9 \(not found\)/);
  assert.match(html, /99 \(not found\)/);
  assert.match(html, /25 hours before/);
  assert.match(html, /at Yesterday, 09:00/);
  assert.match(html, /href="#\/tasks\/b">Task b<\/a>/);
  assert.match(html, /href="#\/contracts\/people\/1\/edit">me<\/a>/);
  assert.match(html, /class="jlink-missing">person:99</);
  assert.match(html, /class="jlink-missing">person:nobody</);
  assert.match(html, /<span class="">contract:12<\/span>/);
  assert.match(html, /data-action="delete" data-confirm=/);
  const viewer = p.open('#/tasks/a', { person: '3' }).html;
  assert.doesNotMatch(viewer, /data-action="delete"|\/edit"/);
  assert.match(viewer, /data-item="c1" checked disabled/);
  assert.match(p.open('#/tasks/zz').html, /<h1>Not Found<\/h1>/);
  assert.match(p.open('#/tasks/zz', { panel: true }).html, /no longer there/);
  const panel = p.open('#/tasks/a', { panel: true }).html;
  assert.doesNotMatch(panel, /data-back/);
  assert.match(panel, /id="panel-a"/);
});

test('on the page of a task: tick a line, archive, delete', async () => {
  const p = await open({ a: 'checklist = [{id = "c1", text = "x", done = false}]\n' });
  const v = p.open('#/tasks/a');
  await v.act('check', { 'data-id': 'a', 'data-item': 'c1' }, { checked: true });
  assert.equal(p.w.repo.model.task.get('a').checklist[0].done, true);
  await v.act('archive', { 'data-id': 'a' });
  assert.equal(p.w.repo.model.task.get('a').archived, true);
  await v.act('archive', { 'data-id': 'a' });
  assert.match(v.said.at(-1), /Unarchived/);
  await v.act('delete');
  assert.equal(p.w.repo.model.tasks.length, 0);
  assert.equal(v.went.at(-1), '#/tasks');
});

test('the forms of a task open only for who may write', async () => {
  const p = await open({ a: '' });
  for (const hash of ['#/tasks/new', '#/tasks/a/edit']) {
    assert.match(p.open(hash).html, /data-form="task"/);
    for (const o of [{ person: '3' }, { readOnly: true }]) {
      const v = p.open(hash, o);
      assert.match(v.html, /<h1>403 Forbidden<\/h1>/);
      assert.equal(v.title, '403 Forbidden');
    }
  }
  assert.match(p.open('#/tasks/zz/edit').html, /Not Found/);
  assert.match(p.open('#/tasks/new?list=2&due=2027-02-01&assignee=2').html, /<option value="2" selected>[\s\S]*value="2027-02-01"/);
});

test('saving the edit form without a change writes the task as it was; stored links that do not exist are kept', async () => {
  const p = await open({ b: '' }, { 'tasks/items/a.toml': 'schema = 1\n' + FULL });
  const before = p.w.text('a');
  const t = p.w.repo.model.task.get('a');
  const v = p.open('#/tasks/a/edit');
  clean(assert, v.html);
  assert.match(v.html, /<option value="9" selected>9 \(not found\)/);
  const values = forms.valuesOf(p.w.repo.model, t);
  await v.send('task', values);
  assert.equal(v.refused, undefined, v.said.join());
  const strip = (s) => s.replace(/^updated_(at|by).*\n/gm, '');
  assert.equal(strip(p.w.text('a')), strip(before));
});

test('a new task from the form, with checklist, reminders and repetition; refused, it keeps what was typed', async () => {
  const p = await open({});
  const v = p.open('#/tasks/new');
  const values = { title: '', notes: '', list: '1', status: 'todo', priority: 'none', assignee: '', start: '', due: '', due_time: '', tags: 'a, b',
    links: '', rep_every: '', rep_unit: 'weeks', rep_day: '', rep_from: 'due', rep_until: '', check_text_n_1: 'first', check_text_n_2: '  ',
    rem_n_n_1: '2', rem_unit_n_1: '60', rem_at_n_1: '' };
  await v.send('task', values);
  assert.equal(v.refused.name, 'FormError');
  const again = v.render();
  assert.match(again, /class="field has-error"/);
  assert.match(again, /value="first"/);
  assert.deepEqual(p.w.writes, []);
  await v.send('task', Object.assign({}, values, { title: 'New one', due: '2027-01-08', rep_every: '1', rep_wd_fri: 'on' }));
  assert.equal(v.refused, undefined, v.said.join());
  const t = p.w.repo.model.tasks[0];
  assert.deepEqual([t.title, t.list, t.tags, t.checklist.map((x) => x.text), t.reminders.map((x) => x.before), t.repeat.weekdays],
    ['New one', '1', ['a', 'b'], ['first'], [120], ['fri']]);
  assert.equal(v.went.at(-1), '#/tasks/' + t.id);
});

test('a task changed elsewhere while its form is open is not written over', async () => {
  const p = await open({ a: '' });
  const v = p.open('#/tasks/a/edit');
  await p.w.outside('tasks/items/a.toml', 'schema = 1\ntitle = "Theirs"\n');
  await v.send('task', Object.assign(forms.valuesOf(p.w.repo.model, p.w.repo.model.task.get('a')), { title: 'Mine' }));
  assert.equal(v.refused.code, 'conflict');
  assert.match(p.w.text('a'), /Theirs/);
});

test('a task changed elsewhere and read again meanwhile is still not written over (STO-0050)', async () => {
  const p = await open({ a: '' });
  const v = p.open('#/tasks/a/edit');
  const values = forms.valuesOf(p.w.repo.model, p.w.repo.model.task.get('a'));
  await p.w.outside('tasks/items/a.toml', 'schema = 1\ntitle = "Theirs"\n');
  await p.w.repo.refresh();
  await v.send('task', Object.assign(values, { title: 'Mine' }));
  assert.equal(v.refused.code, 'conflict');
  assert.match(p.w.text('a'), /Theirs/);
});

test('what a task holds stays chosen: an archived list, a person who is not there; a reminder with seconds is not rounded', async () => {
  const p = await open({ a: 'list = "3"\nassignee = "99"\nreminders = [{id = "r1", at = "2027-01-04T09:00:30Z"}]\n' },
    { 'tasks/tasks.toml': 'schema = 1\n\n[[lists]]\nid = "3"\nname = "Old"\nposition = 1\narchived = true\n' });
  const v = p.open('#/tasks/a/edit');
  assert.match(v.html, /<option value="3" selected>Old</);
  assert.match(v.html, /<option value="99" selected>99 \(not found\)/);
  assert.doesNotMatch(p.open('#/tasks/new').html, />Old</);
  await v.send('task', Object.assign(forms.valuesOf(p.w.repo.model, p.w.repo.model.task.get('a')), { title: 'Renamed' }));
  assert.equal(v.refused, undefined, v.said.join());
  assert.match(p.w.text('a'), /2027-01-04T09:00:30Z/);
});

// @relation(ALR-0012, scope=function)
test('a reminder emptied in the form is removed, and the form says so', async () => {
  const p = await open({ a: 'due = 2027-01-08\nreminders = [{id = "r1", before = 60}, {id = "r2", at = 2027-01-04T09:00:00Z}, {id = "r3", before = 0}]\n' });
  const v = p.open('#/tasks/a/edit');
  assert.match(v.html, /Add a reminder<\/button> <span class="muted">A reminder left empty is removed\.<\/span>/);
  const values = forms.valuesOf(p.w.repo.model, p.w.repo.model.task.get('a'));
  await v.send('task', Object.assign(values, { rem_n_r1: '', rem_at_r2: '  ', rem_n_n_1: '', rem_unit_n_1: '1440', rem_at_n_1: '' }));
  assert.equal(v.refused, undefined, v.said.join());
  assert.deepEqual(p.w.repo.model.task.get('a').reminders.map((x) => x.id), ['r3'], 'zero minutes is not empty');
});

test('delete from the edit form', async () => {
  const p = await open({ a: '' });
  const v = p.open('#/tasks/a/edit');
  await v.send('delete', {});
  assert.equal(p.w.repo.model.tasks.length, 0);
  assert.equal(v.went.at(-1), '#/tasks');
});

test('a new empty line is numbered after those there', () => {
  const t = { checklist: [{ id: 'c1' }], reminders: [] };
  assert.deepEqual(forms.keys(t, {}, 'checklist', 'check_text_'), ['c1', 'n_1']);
  assert.deepEqual(forms.keys(t, { check_text_n_4: 'x' }, 'checklist', 'check_text_'), ['c1', 'n_4']);
  assert.deepEqual([forms.amount(null), forms.amount(0), forms.amount(2880), forms.amount(90)], [['', '1'], ['0', '1'], ['2', '1440'], ['90', '1']]);
});

// @relation(TSK-0015, scope=function)
test('a new task asked for by the address starts with its title and link; nothing is written until it is saved', async () => {
  const p = await open({});
  const v = p.open('#/tasks/new?title=Renew+the+licence&link=contract%3A12');
  clean(assert, v.html);
  assert.match(v.html, /name="title"[^>]*value="Renew the licence"/);
  assert.match(v.html, /name="links"[^>]*value="contract:12"/);
  assert.equal(p.w.repo.model.tasks.length, 0);

  const none = p.open('#/tasks/new').html;
  assert.match(none, /name="title"[^>]*value=""/);
  assert.match(none, /name="links"[^>]*value=""/);

  const hostile = p.open('#/tasks/new?title=' + encodeURIComponent(HOSTILE) + '&link=' + encodeURIComponent(HOSTILE)).html;
  clean(assert, hostile);

  // an edit is the task's own, whatever the address says
  const q2 = await open({ a: '' });
  assert.match(q2.open('#/tasks/a/edit?title=Other&link=contract%3A1').html, /name="title"[^>]*value="Task a"/);
});

// @relation(LNK-0006, scope=function)
test('a stored link of another kind is followed when the resolver knows it, and is text when it does not', async () => {
  const K = require('../../app/js/domain/tasks/links.js');
  const p = await open({}, { 'tasks/items/a.toml': 'schema = 1\ntitle = "a"\nlinks = ["contract:12", "tender:7", "scope:x", "other:1"]\n' });
  const real = K.target;
  K.target = (m, kind, key) => (kind === 'contract' ? { name: 'tasks:detail', params: { id: 'a' }, title: HOSTILE } : kind === 'tender' ? null : real(m, kind, key));
  try {
    const html = p.open('#/tasks/a').html;
    clean(assert, html);
    assert.match(html, /<a href="#\/tasks\/a">&lt;/);
    assert.match(html, /class="jlink-missing">tender:7</);
    assert.match(html, /<span class="">scope:x<\/span>/);
    assert.match(html, /<span>other:1<\/span>/);
  } finally { K.target = real; }
});
