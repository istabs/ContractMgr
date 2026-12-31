// The model of the tasks (T1): indexes, what is derived, and the rules that involve several fields or records. The tests
// are TABS's (tests/model.test.js), run on the one folder that holds contracts and tasks.
// @relation(STO-0013, scope=file)
// @relation(STO-0014, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const io = require('../app/js/toml-io.js');
const M = require('../app/js/model.js');
const example = require('./example.js');
const exampleFiles = (override) => example.files(undefined, Object.assign(example.texts(example.TASKS), override));

// The model of {path: text}; every text gets its schema line, and a task its title when it gives none
function model(texts) {
  return M.build(Object.entries(texts).map(([p, t]) => io.parseFile(p, 'schema = 1\n' + (p.startsWith('tasks/items/') && !/^title = /m.test(t) ? 'title = "x"\n' : '') + t)));
}
const task = (body, id = '9', extra = {}) => model(Object.assign({ ['tasks/items/' + id + '.toml']: body }, extra));
const said = (m) => m.problems.map((p) => p.level + ' ' + p.file + ' ' + p.where + ' ' + p.message);
const about = (m) => m.problems.map((p) => p.where);

test('the example loads without a problem', () => {
  const m = M.build(exampleFiles());
  assert.deepEqual(m.problems, []);
  assert.deepEqual([m.tasks.length, m.lists.length, m.people.length, m.titles.length, m.blocked.size, m.unread.size], [10, 4, 3, 3, 0, 0]);
  assert.equal(m.settings.organisation, 'Ministério Exemplo');
  assert.deepEqual(m.defaults, { remind_at: '09:00', remind_before: 0 });
});

test('no file, and files with only their schema, are an empty model', () => {
  for (const m of [M.build([]), model({ 'settings.toml': '', 'people.toml': '', 'tasks/tasks.toml': '' })]) {
    assert.deepEqual([m.tasks, m.lists, m.people, m.titles, m.problems], [[], [], [], [], []]);
    assert.deepEqual(m.defaults, { remind_at: '09:00', remind_before: null });
    assert.equal(m.timeZone, 'Europe/Lisbon');
    assert.deepEqual(m.refs.tasksOfList.list('1'), []);
    assert.equal(m.tags.size, 0);
    assert.equal(m.settings.roles.constructor, undefined);
  }
});

// @relation(LNK-0001, scope=function)
test('every reverse relation is derived', () => {
  const r = M.build(exampleFiles()).refs;
  assert.deepEqual(r.tasksOfList.list('2'), ['1', '2', '7']);
  assert.deepEqual(r.tasksOfPerson.list('3'), ['n0mj5d3k0b7x2qa']);
  assert.deepEqual(r.peopleOfTitle.list('1'), ['1']);
  assert.deepEqual(r.tasksOfLink.list('contract:1'), ['1', '2'], 'a contract of the same folder');
  assert.deepEqual(r.tasksOfLink.list('task:2'), ['1']);
  assert.deepEqual(r.tasksOfLink.list('person:3'), ['1']);
});

test('every relation is stored on one side only: no field names its reverse', () => {
  const names = Object.values(io.SCHEMAS).flatMap((s) => (s.top || []).concat(...(s.arrays || []).map((a) => a.fields))).map((f) => f.name);
  for (const reverse of ['tasks', 'people', 'linked_from', 'subtasks']) assert.equal(names.includes(reverse), false, reverse);
});

test('a reference to something that does not exist is reported, kept as written and left out of the relations', () => {
  const m = task('list = "7"\nassignee = "8"\nlinks = ["contract:1", "person:5", "task:6", "task:9", "note:1", "nonsense"]\n', '9', { 'people.toml': '[[people]]\nid = "1"\nref = "A"\ntitle = "4"\n' });
  assert.deepEqual(said(m).sort(), [
    'warning people.toml people[id 1].title names title 4, which does not exist',
    'warning tasks/items/9.toml assignee names person 8, which does not exist',
    'warning tasks/items/9.toml links[2] names person 5, which does not exist',
    'warning tasks/items/9.toml links[3] names task 6, which does not exist',
    'warning tasks/items/9.toml links[4] names the task itself',
    'warning tasks/items/9.toml links[5] names a note, which is not one of task, person, contract, tender, supplier, scope',
    'warning tasks/items/9.toml links[6] is "nonsense", not a link such as contract:12',
    'warning tasks/items/9.toml list names list 7, which does not exist',
  ]);
  assert.deepEqual([m.tasks[0].list, m.tasks[0].assignee, m.tasks[0].links.length], ['7', '8', 6]);
  assert.deepEqual([...m.refs.tasksOfLink.keys()], ['contract:1']);
  assert.equal(m.refs.tasksOfList.size + m.refs.tasksOfPerson.size, 0);
  assert.equal(m.blocked.size, 0, 'a warning does not stop the file from being saved');
});

test('a reference into a file that could not be read is not reported: that file is the problem', () => {
  const m = M.build([io.parseFile('tasks/items/9.toml', 'schema = 1\ntitle = "x"\nlist = "1"\nassignee = "1"\nlinks = ["task:2", "person:1"]\n'),
    io.parseFile('people.toml', 'not TOML'), io.parseFile('tasks/tasks.toml', ''), io.unreadableFile('tasks/items/2.toml', 'busy')]);
  assert.deepEqual(m.problems.map((p) => p.level + ' ' + p.file).sort(), ['error people.toml', 'error tasks/items/2.toml', 'error tasks/tasks.toml']);
  assert.deepEqual([...m.unread].sort(), ['people.toml', 'tasks/items/2.toml', 'tasks/tasks.toml']);
  assert.equal(m.refs.tasksOfPerson.size + m.refs.tasksOfLink.size, 0);
});

// Gate A: a file read with a part left out may hold what is named: its error is the problem to fix
test('a reference into a file read only in part is not reported either', () => {
  const m = M.build([io.parseFile('people.toml', 'schema = 1\n[[titles]]\nid = "1"\nname = 5\n[[people]]\nid = "1"\nref = 5\n[[people]]\nid = "2"\nref = "B"\n'),
    io.parseFile('tasks/tasks.toml', 'schema = 1\n[[lists]]\nid = "1"\nname = 5\n'), 
    io.parseFile('tasks/items/9.toml', 'schema = 1\ntitle = "x"\nlist = "1"\nassignee = "1"\nlinks = ["person:1", "task:8"]\n'), io.parseFile('tasks/items/8.toml', 'schema = 1\nbogus = 1\n')]);
  assert.deepEqual(m.problems.filter((p) => p.level === 'warning'), []);
  assert.equal(m.problems.length, 5);
  assert.deepEqual([m.unread.has('people.toml'), m.blocked.has('people.toml'), m.person.has('2')], [false, true, true]);
});

test('who created or completed a task may be a person since deleted: read as nobody, without a warning', () => {
  assert.deepEqual(task('created_by = "1"\nstatus = "done"\ndone_at = 2027-01-01T00:00:00Z\ndone_by = "2"\n[[completions]]\nat = 2027-01-01T00:00:00Z\nby = "3"\n').problems, []);
});

// @relation(LST-0001, scope=function)
// @relation(TSK-0004, scope=function)
test('names that must be unique: titles, references of people, lists; case, spaces and composition ignored', () => {
  const m = model({
    'people.toml': '[[titles]]\nid = "1"\nname = "Eng."\n[[titles]]\nid = "2"\nname = " ENG. "\n[[people]]\nid = "1"\nref = "ação"\nname = "Same"\n[[people]]\nid = "2"\nref = "AC\u0327A\u0303O"\nname = "Same"\n',
    'tasks/tasks.toml': '[[lists]]\nid = "1"\nname = "My  list"\n[[lists]]\nid = "2"\nname = "my list"\n[[lists]]\nid = "3"\nname = "my-list"\n[[lists]]\nid = "4"\nname = " "\n[[lists]]\nid = "5"\nname = ""\n',
  });
  assert.deepEqual(m.problems.filter((p) => /is the same/.test(p.message)).map((p) => p.where + ' ' + p.message), [
    'titles[id 2].name is the same as that of title 1', 'people[id 2].ref is the same as that of person 1', 'lists[id 2].name is the same as that of list 1']);
});

test('roles name people that exist', () => {
  assert.deepEqual(about(model({ 'settings.toml': '[roles]\n1 = "admin"\n2 = "viewer"\n', 'people.toml': '[[people]]\nid = "1"\nref = "A"\n' })), ['roles.2']);
});

// @relation(LST-0002, scope=function)
test('tags: one tag however it is written, shown as most tasks write it', () => {
  const m = model({ 'tasks/items/1.toml': 'tags = ["legal", "Urgente"]\n', 'tasks/items/2.toml': 'tags = [" Legal"]\n', 'tasks/items/3.toml': 'tags = ["Legal", "LEGAL", " "]\n', 'tasks/items/4.toml': '' });
  assert.deepEqual([...m.tags.values()], [{ name: 'Legal', tasks: ['1', '2', '3'] }, { name: 'Urgente', tasks: ['1'] }]);
  assert.deepEqual(said(m), ['warning tasks/items/3.toml tags[3] is blank', 'warning tasks/items/3.toml tags[2] is the same tag as "Legal"']);
  const tie = model({ 'tasks/items/1.toml': 'tags = ["b"]\n', 'tasks/items/2.toml': 'tags = ["B"]\n' });
  assert.deepEqual([...tie.tags.values()], [{ name: 'B', tasks: ['1', '2'] }], 'of equals, the first by its characters');
  assert.equal(task('tags = ["constructor", "__proto__"]\n').tags.size, 2);
});

// @relation(TSK-0002, scope=function)
test('the rules between the dates and the state of a task', () => {
  const cases = [
    ['start = 2027-01-02\ndue = 2027-01-01\n', ['start']], ['start = 2027-01-01\ndue = 2027-01-01\n', []], ['start = 2027-01-02\n', []],
    ['due_time = "10:00"\n', ['due_time']], ['due = 2027-01-01\ndue_time = "00:00"\n', []],
    ['done_at = 2027-01-01T00:00:00Z\ndone_by = "1"\n', ['done_at', 'done_by']], ['status = "done"\n', []],
  ];
  for (const [body, where] of cases) assert.deepEqual(about(task(body)), where, body);
});

// @relation(REC-0001, scope=function)
test('the rules of a repetition', () => {
  const cases = [
    ['', []], ['due = 2027-01-01\nrepeat = { every = 1, unit = "weeks", weekdays = ["mon"], from = "done" }\n', ['repeat.weekdays']],
    ['repeat = { every = 1, unit = "months", day = 31, from = "done" }\n', ['repeat.day']], ['due = 2027-01-01\nrepeat = { every = 1, unit = "months", from = "done", until = 2027-06-01 }\n', []],
    ['repeat = { every = 1, unit = "days" }\n', ['repeat']], ['repeat = { every = 1, unit = "days", from = "done" }\n', []],
    ['due = 2027-01-01\nrepeat = { every = 1, unit = "days", weekdays = ["mon"] }\n', ['repeat.weekdays']], ['due = 2027-01-01\nrepeat = { every = 1, unit = "weeks", weekdays = ["mon"] }\n', []],
    ['due = 2027-01-01\nrepeat = { every = 1, unit = "weeks", day = 5 }\n', ['repeat.day']], ['due = 2027-01-01\nrepeat = { every = 1, unit = "months", day = 31 }\n', []], ['due = 2027-01-01\nrepeat = { every = 1, unit = "years", day = 29 }\n', []],
    ['due = 2027-01-02\nrepeat = { every = 1, unit = "days", until = 2027-01-01 }\n', ['repeat.until']], ['due = 2027-01-01\nrepeat = { every = 1, unit = "days", until = 2027-01-01 }\n', []],
  ];
  for (const [body, where] of cases) assert.deepEqual(about(task(body)), where, body);
});

// @relation(ALR-0001, scope=function)
test('a reminder is minutes before the due date or a moment, one of the two', () => {
  const reminder = (x, due = 'due = 2027-01-01\n') => about(task(due + '[[reminders]]\nid = "r"\n' + x));
  assert.deepEqual(reminder('before = 0\n'), []);
  assert.deepEqual(reminder('at = 2027-01-01T00:00:00Z\n', ''), []);
  for (const x of ['', 'before = 5\nat = 2027-01-01T00:00:00Z\n']) assert.deepEqual(reminder(x), ['reminders[id r]']);
  assert.deepEqual(reminder('before = 5\n', ''), ['reminders[id r]']);
});

// @relation(STO-0029, scope=function)
test('a copy of a task whose name is still an id is reported; ids made by hand that start alike are not', () => {
  const m = model({ 'tasks/items/n0mbx2k4w1a7f3q.toml': '', 'tasks/items/n0mbx2k4w1a7f3q-macbook.toml': '', 'tasks/items/n0mbx2k4w1a7f3r-macbook.toml': '', 'tasks/items/legal.toml': '', 'tasks/items/legal-2.toml': '' });
  assert.equal(m.problems.length, 1);
  assert.match(said(m)[0], /^warning tasks\/items\/n0mbx2k4w1a7f3q-macbook\.toml {2}looks like a copy of tasks\/items\/n0mbx2k4w1a7f3q\.toml/);
});

test('files that could not be read are reported and listed as blocked; the others load', () => {
  const m = M.build(exampleFiles({ 'tasks/items/1.toml': 'x', 'tasks/items/2.toml': 'schema = 1\ntitle = "kept"\nbogus = 1\n', 'people.toml': null }));
  assert.deepEqual([...m.blocked].sort(), ['tasks/items/1.toml', 'tasks/items/2.toml']);
  assert.deepEqual([...m.unread], ['tasks/items/1.toml']);
  assert.equal(m.task.get('2').title, 'kept');
  assert.equal(m.tasks.length, 9);
});

// @relation(STO-0016, scope=function)
test('the time zone of the organisation, Lisbon when none or not one', () => {
  assert.equal(model({ 'settings.toml': 'time_zone = "America/New_York"\n' }).timeZone, 'America/New_York');
  const m = model({ 'settings.toml': 'time_zone = "Lisboa"\n' });
  assert.equal(m.timeZone, 'Europe/Lisbon');
  assert.deepEqual(about(m), ['time_zone']);
});

test('ten thousand tasks load in a moment, and nothing of a record is changed', () => {
  const files = Array.from({ length: 10000 }, (_, i) => io.parseFile('tasks/items/t' + i + '.toml', 'schema = 1\ntitle = "T' + i + '"\ntags = ["a", "b' + i + '"]\nlinks = ["task:t' + ((i + 1) % 10000) + '"]\n'));
  const before = JSON.stringify(files), started = Date.now(), m = M.build(files);
  assert.ok(Date.now() - started < 2000, 'took ' + (Date.now() - started) + ' ms');
  assert.equal(m.refs.tasksOfLink.size, 10000);
  assert.equal(JSON.stringify(files), before);
});

// STO-0014 (Gate A): one file of 5 MB could give half a million problems and a page no browser draws
// @relation(STO-0014, scope=function)
test('the warnings across records are at most 100 for one file, with how many more there are; other files keep theirs', () => {
  const links = Array.from({ length: 250 }, (_, i) => '"task:none' + i + '"').join(', ');
  const files = [['tasks/items/1.toml', 'schema = 1\ntitle = "x"\nlinks = [' + links + ']\n'], ['tasks/items/2.toml', 'schema = 1\ntitle = "x"\nassignee = "nobody"\n']]
    .map(([path, text]) => require('../app/js/toml-io.js').parseFile(path, text));
  const m = require('../app/js/model.js').build(files);
  const of = (p) => m.problems.filter((x) => x.file === p);
  assert.equal(of('tasks/items/1.toml').length, 101);
  assert.deepEqual(of('tasks/items/1.toml')[100], { level: 'warning', file: 'tasks/items/1.toml', where: '', message: 'has 150 more warnings, not listed' });
  assert.equal(of('tasks/items/2.toml').length, 1);
});

// @relation(ALR-0002, scope=function)
test('the hour of the reminders is kept as the file gives it too, so that a save writes no default', () => {
  assert.equal(model({}).remind_at_given, null);
  assert.equal(model({ 'tasks/tasks.toml': '' }).remind_at_given, null);
  const m = model({ 'tasks/tasks.toml': 'remind_at = "08:00"\n' });
  assert.deepEqual([m.remind_at_given, m.defaults.remind_at], ['08:00', '08:00']);
});

// @relation(TSK-0016, scope=function)
test('a journal is of the task of its name: one without a task is said, one of a task not understood waits for it', () => {
  const files = [io.parseFile('tasks/items/1.toml', 'schema = 1\ntitle = "x"\n'), io.parseFile('tasks/items/2.toml', 'not TOML'), io.parseFile('tasks/items/3.toml', 'schema = 1\nbogus = 1\ntitle = "x"\n')];
  const of = (...ids) => said(M.build(files, new Set(ids))).filter((x) => /journal/.test(x));
  assert.deepEqual([of(), of('1', '2', '3'), said(M.build(files, null)).filter((x) => /journal/.test(x))], [[], [], []]);
  const lost = of('n9', '10', '9', '1');
  assert.deepEqual(lost.map((x) => x.split(' ')[1]), ['tasks/journal/9.toml', 'tasks/journal/10.toml', 'tasks/journal/n9.toml']);
  assert.match(lost[0], /^warning tasks\/journal\/9\.toml {2}is the journal of a task that is not here/);
});
