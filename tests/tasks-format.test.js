// The files of the tasks (T1): tasks/tasks.toml and tasks/items/<id>.toml. The tests are TABS's (tests/toml-io.test.js),
// so that the two applications read and write the same folder alike; what differs in ContractMgr2 is said where it does.
// @relation(STO-0011, scope=file)
// @relation(STO-0014, scope=file)
// @relation(STO-0015, scope=file)
// @relation(TSK-0001, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const io = require('../app/js/toml-io.js');
const { withTasks } = require('./example.js');

const example = withTasks();
const parse = (path, text) => io.parseFile(path, text);
const errors = (r) => r.problems.filter((p) => p.level === 'error').map((p) => p.where + ' ' + p.message);
const wheres = (r) => r.problems.filter((p) => p.level === 'error').map((p) => p.where);
const warnings = (r) => r.problems.filter((p) => p.level === 'warning').map((p) => p.where + ' ' + p.message);
const PATH = 'tasks/items/9.toml';
const task = (body) => parse(PATH, 'schema = 1\n' + (/^title = /m.test(body) ? '' : 'title = "x"\n') + body);
// the kinds a repository of a folder of tasks reads: the files TABS has (INT-0001)
const ONLY = ['settings', 'people', 'lists', 'task', 'journal'];
const lists = (body) => parse('tasks/tasks.toml', 'schema = 1\n' + body);
const written = (body) => io.serialize('task', task(body).data);

test('the example has lists and tasks', () => {
  const kinds = Object.keys(example).map((p) => io.kindOf(p).kind);
  assert.deepEqual([kinds.filter((k) => k === 'lists').length, kinds.filter((k) => k === 'task').length], [1, 10]);
});

test('every example file is read without a problem and written back byte for byte', () => {
  for (const [path, text] of Object.entries(example)) {
    const r = parse(path, text);
    assert.deepEqual(r.problems, [], path);
    assert.equal(r.blocked, false);
    assert.equal(io.serialize(r.kind, r.data), text, path);
  }
});

test('reading what was written gives the same data', () => {
  for (const [path, text] of Object.entries(example)) {
    const r = parse(path, text);
    const again = parse(path, io.serialize(r.kind, r.data));
    assert.deepEqual(again.data, r.data, path);
  }
});

const HOSTILE = [
  'plain', 'with "quotes"', "it's", 'back\\slash', 'ends with a backslash\\', 'C:\\new\\table', '# not a comment', 'a = 1',
  '[[journal]]', '"""', '"""inside"""', "'''", 'ends with "', 'ends with ""', '"', '\\"', '\\u0041 literally', 'tab\there',
  'line\nbreak', 'ends with a line break\n', '\nstarts with one', '\n', '\n\n', 'windows\r\nline', 'lone\rreturn',
  'nul\u0000and\u001f\u007fcontrols\b\f', 'Ação composed', 'Ac\u0327a\u0303o decomposed', 'emoji 😀 and 中文', '  spaces  ',
  '<script>alert(1)</script>', '[[contract:ctr-2026-001|x]]', '\u2028\u2029 separators', '\ufeffbom', 'x'.repeat(5000)
];

test('any text survives exactly, in every kind of string field', () => {
  for (const s of HOSTILE) {
    const data = task('').data;
    data.title = data.notes = s;
    data.tags = [s];
    data.checklist = [{ id: '1', text: s, done: false }];
    const text = io.serialize('task', data), back = parse(PATH, text);
    assert.deepEqual(errors(back), [], JSON.stringify(s));
    assert.equal(back.data.title, s, JSON.stringify(s));
    assert.equal(back.data.notes, s);
    assert.deepEqual(back.data.tags, [s]);
    assert.equal(back.data.checklist[0].text, s);
    assert.equal(io.serialize('task', back.data), text, 'and the file is stable');
  }
});

test('composed and decomposed text stay as they were written; half of a surrogate pair becomes U+FFFD', () => {
  assert.match(written('notes = "Ac\u0327a\u0303o"\n'), /notes = "Ac\u0327a\u0303o"\n$/);
  const data = task('').data;
  data.notes = 'a\ud800b\udc00\udc00c\ud83d\ude00';
  assert.equal(parse(PATH, io.serialize('task', data)).data.notes, 'a\ufffdb\ufffd\ufffdc😀');
});

test('a file reordered and written by hand is read as the canonical one', () => {
  const handmade = ['[[reminders]]', 'at = 2027-01-05T10:00:00.7+01:00 # mine', "id = 'r3'", '[repeat]', 'unit = "weeks"', 'weekdays = ["fri", "mon", "fri"]', 'every = 2',
    '[[checklist]]', 'id = "b"', 'text = "second"', '', '[[checklist]]', 'done = false', 'text = "first"', 'id = "a"'].join('\r\n');
  const r = parse(PATH, 'due_time = 14:30:00\r\ntags = ["b", "a", "b"]\r\npriority = "none"\r\nstatus = "todo"\r\ndue = "2027-01-08"\r\ntitle = \'T\'\r\nschema = 1\r\n' + handmade + '\r\n');
  assert.deepEqual(r.problems, []);
  assert.equal(io.serialize('task', r.data), 'schema = 1\ntitle = "T"\ndue = 2027-01-08\ndue_time = "14:30"\n' +
    'repeat = { every = 2, unit = "weeks", weekdays = ["mon", "fri"] }\ntags = ["a", "b"]\n\n' +
    '[[checklist]]\nid = "b"\ntext = "second"\n\n[[checklist]]\nid = "a"\ntext = "first"\n\n[[reminders]]\nid = "r3"\nat = 2027-01-05T09:00:00Z\n');
});

// @relation(TSK-0003, scope=function)
// @relation(REC-0002, scope=function)
test('the checklist keeps the order of the person; reminders go by id, completions by moment', () => {
  const r = task('[[checklist]]\nid = "10"\ntext = "a"\n[[checklist]]\nid = "9"\ntext = "b"\ndone = true\n[[reminders]]\nid = "10"\nbefore = 0\n[[reminders]]\nid = "9"\nbefore = 5\n' +
    '[[completions]]\nat = 2027-01-02T00:00:00Z\n[[completions]]\nat = 2027-01-01T00:00:00Z\nby = "1"\ndue = 2027-01-01\n');
  assert.deepEqual(r.problems, []);
  const again = parse(PATH, io.serialize('task', r.data)).data;
  assert.deepEqual(again.checklist, [{ id: '10', text: 'a', done: false }, { id: '9', text: 'b', done: true }]);
  assert.deepEqual(again.reminders, [{ id: '9', before: 5, at: null }, { id: '10', before: 0, at: null }], 'zero minutes is not "no minutes"');
  assert.deepEqual(again.completions.map((c) => [c.at, c.by, c.due]), [['2027-01-01T00:00:00Z', '1', '2027-01-01'], ['2027-01-02T00:00:00Z', null, null]]);
});

test('the smallest task: only its title is written; defaults and empty values are left out', () => {
  const r = task('');
  assert.deepEqual(r.data, { title: 'x', list: null, status: 'todo', priority: 'none', start: null, due: null, due_time: null,
    repeat: null, assignee: null, tags: [], links: [], position: null, archived: false,
    created_at: null, created_by: null, done_at: null, done_by: null, notes: '', checklist: [], reminders: [], completions: [], id: '9' });
  assert.equal(io.serialize('task', r.data), 'schema = 1\ntitle = "x"\n');
  assert.equal(io.serialize('task', { title: 'x' }), 'schema = 1\ntitle = "x"\n', 'a service may leave fields out');
  assert.equal(io.serialize('lists', lists('').data), 'schema = 1\n');
});

test('what can not be read: the file is reported, nothing is taken, the file is blocked', () => {
  const cases = [
    [PATH, 'schema = 1\ntitle = "unterminated\n', /not valid TOML/],
    [PATH, 'schema = 1\ntitle = "x"\nposition = 9007199254740993\n', /not valid TOML/],
    [PATH, 'schema = 1\ntitle = "x"\ndue_time = 25:00:00\n', /not valid TOML/],
    [PATH, '<<<<<<< HEAD\nschema = 1\n=======\n', /marks of a git merge/],
    [PATH, 'schema = 2\ntitle = "x"\n', /reads only schema = 1/],
    [PATH, 'schema = 1\n', /title is missing/],
    [PATH, 'schema = 1\ntitle = 5\n', /title is 5, not text/],
    [PATH, 'schema = 1\ntitle = "x"\n[[checklist]]\nid = "1"\ntext = "a"\n[checklist]\n', /not valid TOML/],
    [PATH, 'schema = 1\nnotes = "' + 'x'.repeat(io.MAX_FILE) + '"\n', /larger than 5 MB/],
    ['tasks/items/9 (conflicted copy).toml', 'schema = 1\ntitle = "x"\n', /not an id/],
    ['tasks/items/A9.toml', 'schema = 1\ntitle = "x"\n', /not an id/],
    ['tasks/notes.txt', 'x', /not a file of the application/],
  ];
  for (const [path, text, message] of cases) {
    const r = parse(path, text);
    assert.equal(r.data, null, path + ' ' + text.slice(0, 40));
    assert.equal(r.blocked, true);
    assert.match(errors(r).join('\n'), message);
  }
});

test('an impossible day is refused wherever it is a date, and is plain text in strings and comments', () => {
  for (const text of ['due = 2027-02-29\n', 'created_at = 2027-02-30T10:00:00Z\n', 'repeat = { every = 1, unit = "days", until = 2027-04-31 }\n',
    '[[completions]]\nat = 2027-01-01T00:00:00Z\ndue=2027-02-30 # x\n']) {
    const r = task(text);
    assert.equal(r.data, null, text);
    assert.match(errors(r).join(), /is not a day of the calendar/, text);
  }
  const fine = task('title = "2027-02-30 = 2027-02-30"\n# 2027-02-30\nnotes = """\na "" 2027-02-30\n\\\n2027-02-30 """"\ndue = 2028-02-29\n');
  assert.deepEqual(fine.problems, []);
  assert.equal(fine.data.due, '2028-02-29');
  assert.equal(fine.data.notes, 'a "" 2027-02-30\n2027-02-30 "');
  assert.deepEqual(io.impossibleDate('a = 1\n\n b = [2026-01-01, 2026-02-29]'), { line: 3, date: '2026-02-29' });
});

test('a missing schema is reported but the file is read', () => {
  const r = parse(PATH, 'title = "A"\n');
  assert.deepEqual(errors(r), ['schema is missing (schema = 1)']);
  assert.equal(r.blocked, true);
  assert.equal(r.data.title, 'A');
});

test('a value of the wrong type or format is dropped and reported; the rest of the record is kept', () => {
  const cases = [
    ['due = "2027-02-30"', 'due'], ['due = "1/2/2027"', 'due'], ['due = 2027-01-01T10:00:00Z', 'due'], ['start = 10:00:00', 'start'],
    ['due_time = "9:00"', 'due_time'], ['due_time = "24:00"', 'due_time'], ['due_time = 14:30:05', 'due_time'], ['due_time = 14:30:00.5', 'due_time'],
    ['due_time = 1430', 'due_time'], ['due_time = 2027-01-01', 'due_time'], ['due_time = ""', 'due_time'],
    ['created_at = 2027-01-01T10:00:00', 'created_at'], ['created_at = 2027-01-01', 'created_at'],
    ['position = 1.5', 'position'], ['position = "1"', 'position'], ['position = nan', 'position'], ['archived = "yes"', 'archived'],
    ['list = "A1"', 'list'], ['list = 3', 'list'], ['assignee = "' + 'a'.repeat(41) + '"', 'assignee'],
    ['tags = "a"', 'tags'], ['tags = ["a", 1]', 'tags'], ['tags = [["a"]]', 'tags'], ['links = { a = 1 }', 'links'],
    ['status = "Todo"', 'status'], ['priority = "highest"', 'priority'], ['priority = ""', 'priority'], ['bogus = 1', 'bogus'],
  ];
  for (const [line, field] of cases) {
    const r = task('notes = "kept"\n' + line + '\n');
    assert.equal(r.blocked, true, line);
    assert.equal(r.data.notes, 'kept', line);
    assert.deepEqual(wheres(r), [field], line);
    if (field !== 'bogus') assert.deepEqual(r.data[field], io.emptyOf(io.SCHEMAS.task.top.find((f) => f.name === field)), line);
  }
});

// @relation(REC-0001, scope=function)
test('a repetition with anything wrong in it is left out whole, and the message says where', () => {
  const cases = [
    ['5', 'repeat'], ['[]', 'repeat'], ['{}', 'repeat.every repeat.unit'], ['{ every = 1 }', 'repeat.unit'], ['{ unit = "days" }', 'repeat.every'],
    ['{ every = 0, unit = "days" }', 'repeat.every'], ['{ every = -1, unit = "days" }', 'repeat.every'], ['{ every = 1000, unit = "days" }', 'repeat.every'],
    ['{ every = 1.5, unit = "days" }', 'repeat.every'], ['{ every = 1, unit = "week" }', 'repeat.unit'], ['{ every = 1, unit = "weeks", weekdays = ["Mon"] }', 'repeat.weekdays'],
    ['{ every = 1, unit = "weeks", weekdays = "mon" }', 'repeat.weekdays'], ['{ every = 1, unit = "months", day = 0 }', 'repeat.day'], ['{ every = 1, unit = "months", day = 32 }', 'repeat.day'],
    ['{ every = 1, unit = "days", from = "start" }', 'repeat.from'], ['{ every = 1, unit = "days", until = "soon" }', 'repeat.until'], ['{ every = 1, unit = "days", constructor = 1 }', 'repeat.constructor'],
  ];
  for (const [value, where] of cases) {
    const r = task('due = 2027-01-01\nrepeat = ' + value + '\n');
    assert.equal(wheres(r).join(' '), where, value);
    assert.equal(r.data.repeat, null, value);
    assert.equal(r.data.due, '2027-01-01');
    assert.equal(r.blocked, true);
  }
  assert.match(errors(task('repeat = { every = 0, unit = "days" }\n')).join(), /repeat\.every is 0, not a whole number from 1 to 999/);
  for (const every of [1, 999]) assert.equal(task('repeat = { every = ' + every + ', unit = "years", day = 31 }\n').data.repeat.every, every);
  // Gate A: a task that does not repeat has no repetition at all, not a table of nothing that code could take for one
  assert.equal(task('').data.repeat, null);
  assert.deepEqual(task('repeat = { every = 2, unit = "weeks" }\n').data.repeat, { every: 2, unit: 'weeks', weekdays: [], day: null, from: 'due', until: null });
  for (const none of [null, undefined, { every: null, unit: null, weekdays: [], day: null, from: 'due', until: null }]) assert.equal(io.serialize('task', { title: 'x', repeat: none }), 'schema = 1\ntitle = "x"\n');
});

test('an entry that lacks what it needs is left out and reported; a repeated id too', () => {
  const r = task('[[checklist]]\nid = "1"\n[[checklist]]\ntext = "no id"\n[[checklist]]\nid = "2"\ntext = "kept"\n[[checklist]]\nid = "2"\ntext = "again"\n' +
    '[[reminders]]\nid = "1"\nbefore = -1\n[[reminders]]\nid = "2"\nbefore = 525601\n[[reminders]]\nid = "3"\nbefore = 525600\n[[completions]]\nby = "1"\n');
  assert.deepEqual(r.data.checklist.map((c) => c.text), ['kept']);
  assert.deepEqual(r.data.reminders.map((x) => x.before), [null, null, 525600]);
  assert.deepEqual(r.data.completions, []);
  assert.deepEqual(wheres(r), ['checklist[id 1].text', 'checklist[#2].id', 'checklist[id 2]', 'reminders[id 1].before', 'reminders[id 2].before', 'completions[#1].at']);
  assert.equal(task('checklist = 5\n').data.checklist.length, 0);
  assert.deepEqual(wheres(task('checklist = [1]\n')), ['checklist[#1]']);
});

// @relation(LST-0001, scope=function)
// @relation(ALR-0002, scope=function)
test('the lists and the defaults of the alerts', () => {
  const r = lists('remind_at = "08:30"\nremind_before = 0\n[[lists]]\nid = "1"\nname = "A"\ncolour = "teal"\nposition = -5\narchived = true\n[[lists]]\nid = "2"\nname = "B"\n');
  assert.deepEqual(r.problems, []);
  assert.deepEqual([r.data.remind_at, r.data.remind_before], ['08:30', 0]);
  assert.deepEqual(r.data.lists, [{ id: '1', name: 'A', colour: 'teal', position: -5, archived: true, created_at: null }, { id: '2', name: 'B', colour: 'grey', position: null, archived: false, created_at: null }]);
  assert.deepEqual(wheres(lists('remind_at = "9h"\nremind_before = -1\n[[lists]]\nid = "1"\nname = "A"\ncolour = "#ff0000"\n')), ['remind_at', 'remind_before', 'lists[id 1].colour']);
});

test('tables of checked keys refuse anything else, without polluting objects', () => {
  const s = parse('settings.toml', 'schema = 1\n[counters]\n2026 = 3\n26 = 1\n2025 = -1\n__proto__ = 5\n[roles]\n1 = "admin"\nA = "editor"\n2 = "boss"\n"__proto__" = "admin"\n');
  assert.deepEqual({ ...s.data.counters }, { 2026: 3 });
  assert.deepEqual({ ...s.data.roles }, { 1: 'admin' });
  assert.equal(Object.getPrototypeOf(s.data.roles), null, 'keys come from the file: no inherited ones');
  assert.equal(s.data.roles.constructor, undefined);
  assert.equal({}.admin, undefined);
  assert.equal(errors(s).length, 6);
});

test('keys named like JavaScript object members are unknown keys like any other', () => {
  for (const name of ['constructor', 'valueOf', 'toString', 'hasOwnProperty', '__proto__']) {
    assert.deepEqual(wheres(task(name + ' = "x"\n')), [name], name);
    assert.deepEqual(wheres(task('[[checklist]]\nid = "1"\ntext = "a"\n' + name + ' = "x"\n')), ['checklist[id 1].' + name], name);
  }
  assert.deepEqual(parse('people.toml', 'schema = 1\n[[people]]\nid = "constructor"\nref = "A"\n').problems, []);
});

// @relation(TSK-0002, scope=function)
test('the rule of each field is a warning and the value is kept: maximum length and blank, at the limit and over', () => {
  let checked = 0;
  for (const [kind, schema] of Object.entries(io.SCHEMAS).filter(([k]) => ONLY.includes(k))) { // the others: toml-io.test.js
    const groups = [{ fields: schema.top || [], array: null }].concat((schema.arrays || []).map((a) => ({ fields: a.fields, array: a.name })));
    for (const { fields, array } of groups) {
      const sample = { id: '"1"', str: '"x"', datetime: '2026-01-01T00:00:00Z', enum: '"title"' };
      const read = (name, value) => parse(schema.path.replace('<id>', '9'), 'schema = 1\n' + (array && kind === 'task' ? 'title = "x"\n' : '') + (array ? '[[' + array + ']]\n' : '') +
        fields.filter((f) => f.required && f.name !== name).map((f) => f.name + ' = ' + sample[f.type] + '\n').join('') + name + ' = ' + value + '\n');
      for (const f of fields.filter((x) => x.max || x.nonblank)) {
        const list = f.type === 'strs', value = (s) => (list ? '["' + s + '"]' : '"' + s + '"'), at = (array ? array + (fields[0].name === 'id' ? '[id 1].' : '[#1].') : '') + f.name + (list ? '[1]' : '');
        assert.deepEqual(read(f.name, value('é'.repeat(f.max))).problems, [], kind + ' ' + at + ' at the maximum');
        const over = read(f.name, value('😀'.repeat(f.max + 1)));
        assert.deepEqual(warnings(over), [at + ' is longer than ' + f.max + ' characters']);
        assert.equal(over.blocked, false);
        if (f.nonblank) assert.deepEqual(warnings(read(f.name, value(' \\t '))), [at + ' is blank'], kind);
        checked++;
      }
    }
  }
  assert.equal(checked, 17, 'every field with a rule');
});

// @relation(LNK-0001, scope=function)
test('a link is kind:id; another text is a warning and is kept', () => {
  assert.deepEqual(task('links = ["contract:12", "task:n0mbx2k4w1a7f3q", "person:a-b"]\n').problems, []);
  for (const bad of ['', 'contract', 'contract:', ':12', 'Contract:12', 'contract:A1', 'contract:12 ', 'contract:../x', 'javascript:alert(1)', 'contract:' + 'a'.repeat(41), 'x'.repeat(21) + ':1', 'contract:1\\ntask:2']) {
    const r = task('links = ["' + bad + '"]\n');
    assert.match(warnings(r).join(), /^links\[1\] is .*, not a link such as contract:12$/, bad);
    assert.equal(r.blocked, false);
    assert.equal(r.data.links.length, 1);
  }
});

test('paths, and what each file of the folder is', () => {
  assert.equal(io.pathOf('task', 'k3f9aq7z'), 'tasks/items/k3f9aq7z.toml');
  assert.equal(io.pathOf('lists'), 'tasks/tasks.toml');
  assert.throws(() => io.pathOf('task', '../x'), /Not an id/);
  assert.throws(() => io.pathOf('task'), /Not an id/);
  assert.throws(() => io.pathOf('nothing'), /Unknown kind/);
  assert.throws(() => io.serialize('nothing', {}), /Unknown kind/);
  const roles = { 'settings.toml': 'toml', 'people.toml': 'toml', 'tasks/tasks.toml': 'toml', 'tasks/items/a-1.toml': 'toml', 'tasks/items/1 (copy).toml': 'report', 'tasks/items/<id>.toml': 'report',
    'tasks/items/1.TOML': 'report', 'tasks/items/notes.txt': 'report', 'tasks/readme.md': 'report', 'tasks/calendar.ics': 'ignore', 'tasks/calendar (1).ics': 'report', 'tasks/items/.DS_Store': 'ignore',
    'tasks/.x': 'ignore', 'tasks/items/1.toml.crswap': 'ignore', 'tasks/tasks.toml.crswap': 'ignore', 'tasks/items/crswap': 'report', 'tasks/journal/1.toml': 'journal', 'tasks/journal/1 (copy).toml': 'report', 'tasks/journal/x.pdf': 'report', 'tasks/journal/x/1.toml': 'ignore', 'tasks/items/1.crswap.toml': 'report', '.git/config': 'ignore', 'README.md': 'ignore', 'backup/settings.toml': 'ignore', 'backup/tasks/tasks.toml': 'ignore',
    '': 'ignore' };
  for (const [path, role] of Object.entries(roles)) for (const only of [undefined, ONLY]) assert.equal(io.roleOf(path, only), role, path);
  // files of the contracts, which a repository of the tasks alone does not look at, as TABS does not
  const contracts = { 'suppliers.toml': 'toml', 'scopes (1).toml': 'report', 'contracts/1.toml': 'toml', 'contracts/a b.toml': 'report', 'images/1.png': 'image', 'random.toml': 'report', 'peoples.toml': 'report', 'wabs-sync.toml': 'toml' };
  for (const [path, role] of Object.entries(contracts)) assert.deepEqual([io.roleOf(path), io.roleOf(path, ONLY)], [role, 'ignore'], path);
  // and the reverse: the kinds of the contracts alone
  for (const path of ['tasks/tasks.toml', 'tasks/items/1.toml', 'tasks/x.pdf', 'tasks/journal/1.toml', 'tasks/journal/x.pdf']) assert.equal(io.roleOf(path, ['settings', 'contract']), 'ignore', path);
});

// @relation(STO-0028, scope=function)
// @relation(STO-0029, scope=function)
test('a file reported from its path alone; a copy names the file it copies', () => {
  const copies = {
    "people (Ana's conflicted copy 2026-12-20).toml": 'people.toml', 'people-DESKTOP-7QK.toml': 'people.toml', 'settings (1).toml': 'settings.toml',
    'people.sync-conflict-20261220-101500-ABCDEFG.toml': 'people.toml', 'settings 2.toml': 'settings.toml', 'People (1).toml': 'people.toml', 'SETTINGS-2.Toml': 'settings.toml',
    'tasks/tasks (1).toml': 'tasks/tasks.toml', 'tasks/Tasks 2.toml': 'tasks/tasks.toml', 'tasks/tasks-MAC.toml': 'tasks/tasks.toml',
  };
  for (const [name, original] of Object.entries(copies)) {
    assert.equal(io.roleOf(name), 'report', name);
    const r = io.pathFile(name);
    assert.deepEqual([r.blocked, r.data, r.problems.length, r.problems[0].level], [true, null, 1, 'error'], name);
    assert.ok(r.problems[0].message.startsWith('looks like a copy of ' + original + ', '), r.problems[0].message);
    assert.deepEqual(io.parseFile(name, 'schema = 1\n'), r, 'parseFile gives the same');
  }
  // the same name in other capitals is the same file on a disk that ignores them: said so (STO-0048)
  for (const [name, original] of [['People.toml', 'people.toml'], ['SETTINGS.Toml', 'settings.toml'], ['tasks/Tasks.toml', 'tasks/tasks.toml']]) {
    assert.equal(io.roleOf(name), 'report', name);
    assert.equal(io.pathFile(name).problems[0].message, 'is ' + original + ' written with other capitals, so it is not read: rename it to ' + original.split('/').pop());
  }
  assert.match(io.pathFile('tasks/items/signed.pdf').problems[0].message, /^is not a file of the application and is not read/);
  assert.match(io.pathFile('tasks/items/12 (conflicted copy).toml').problems[0].message, /^has a name that is not an id/);
  assert.equal(io.pathFile('tasks/items/12 (conflicted copy).toml').kind, 'task');
});

// @relation(STO-0025, scope=function)
test('a file the storage could not read is an error that names it and gives the reason; nothing of it is taken', () => {
  for (const path of ['people.toml', 'tasks/items/1.toml']) {
    const r = io.unreadableFile(path, 'The requested file could not be read');
    assert.deepEqual([r.path, r.kind, r.data, r.blocked, r.problems.length], [path, io.kindOf(path).kind, null, true, 1]);
    assert.match(r.problems[0].message, /^could not be read \(The requested file could not be read\): another program/);
  }
  assert.match(io.unreadableFile('people.toml', '').problems[0].message, /^could not be read: another program/);
});

// @relation(STO-0026, scope=function)
test('the size of a text is counted in UTF-8 bytes: at the limit it fits, one byte over it does not', () => {
  assert.equal(io.overLimit(''), false);
  assert.equal(io.overLimit('a'.repeat(io.MAX_FILE)), false);
  assert.equal(io.overLimit('a'.repeat(io.MAX_FILE + 1)), true);
  assert.equal(io.overLimit('é'.repeat(io.MAX_FILE / 2)), false);
  assert.equal(io.overLimit('é'.repeat(io.MAX_FILE / 2) + 'a'), true);
  assert.equal(io.overLimit('😀'.repeat(io.MAX_FILE / 4)), false);
  assert.equal(io.overLimit('😀'.repeat(io.MAX_FILE / 4) + 'a'), true);
});

test('a text ending in a carriage return or a line break keeps it, also for a standard TOML reader', () => {
  for (const s of ['a\nb\r', '\n\r', 'x\r\n\r', 'a\r', '\r\n', 'abc\n', 'two\nlines']) {
    const data = task('').data;
    data.notes = s;
    const text = io.serialize('task', data);
    assert.equal(parse(PATH, text).data.notes, s, JSON.stringify(s));
    assert.equal(require('../vendor/smol-toml/smol-toml.js').parse(text).notes, s);
  }
});

test('an empty required text is written, so the record is not lost on the next save', () => {
  for (const [kind, path, text] of [['task', PATH, 'schema = 1\ntitle = ""\n[[checklist]]\nid = "1"\ntext = ""\n'], ['lists', 'tasks/tasks.toml', 'schema = 1\n[[lists]]\nid = "1"\nname = ""\n'],
    ['people', 'people.toml', 'schema = 1\n[[people]]\nid = "1"\nref = ""\n']]) {
    const r = parse(path, text), again = parse(path, io.serialize(kind, r.data));
    assert.equal(r.blocked, false, path);
    assert.deepEqual(again.data, r.data, path);
  }
});

// Everything the writer accepts is read back: a value it would write and the reader refuse would block the file.
test('the writer refuses what could not be read back, and a value that would write TOML of its own', () => {
  const bad = [
    [{ title: null }, /title is required/], [{ title: undefined }, /title is required/],
    [{ due: '2027-01-01\n[[checklist]]\nid = "9"' }, /due is not a day/], [{ due: '2027-02-30' }, /due is not a day/],
    [{ due_time: '14:30"\nx = "1' }, /due_time is not a time/], [{ due_time: '24:00' }, /due_time is not a time/], [{ due_time: 14 }, /due_time is not a time/],
    [{ created_at: '2027-01-01T00:00:00Z\nnotes = "x"' }, /created_at is not a moment/], [{ created_at: '2027-01-01T00:00:00+01:00' }, /created_at is not a moment/],
    [{ position: '1\nx = 2' }, /position is not a whole number/], [{ position: 1.5 }, /position is not/], [{ position: NaN }, /position is not/], [{ position: 2 ** 60 }, /position is not/],
    [{ archived: 'yes' }, /archived is not yes or no/], [{ list: 'a" = 1' }, /list is not an id/], [{ status: 'started' }, /status is not one of todo, doing/],
    [{ tags: 'a' }, /tags is not a list of texts/], [{ tags: [1] }, /tags is not a list of texts/],
    [{ repeat: { every: 0, unit: 'days' } }, /repeat\.every is not a whole number from 1/], [{ repeat: { every: 1 } }, /repeat\.unit is required/],
    [{ repeat: { every: 1, unit: 'weeks', weekdays: ['monday'] } }, /repeat\.weekdays is not a list of texts among mon/],
    [{ checklist: [{ id: '1', text: null }] }, /checklist\[id 1\]\.text is required/], [{ checklist: [{ text: 'x' }] }, /checklist\[#1\]\.id is required/],
    [{ reminders: [{ id: '1', before: -1 }] }, /reminders\[id 1\]\.before is not/], [{ completions: [{ at: null }] }, /completions\[#1\]\.at is required/],
  ];
  for (const [data, message] of bad) assert.throws(() => io.serialize('task', Object.assign({ title: 'x' }, data)), message, JSON.stringify(data));
  const map = (o) => Object.assign(Object.create(null), o);
  assert.throws(() => io.serialize('settings', { counters: map({ 2026: '3\n[roles]\n5 = "admin"' }) }), /counters\.2026 is not a whole number/);
  assert.equal(io.serialize('settings', { counters: map({ 2026: 0 }) }), 'schema = 1\n\n[counters]\n2026 = 0\n');
  assert.throws(() => io.serialize('settings', { roles: map({ 1: 'boss' }) }), /roles\.1 is not one of admin/);
});

// Gate A: a misspelt or outdated name in the code that saves would otherwise lose its value in silence
// @relation(STO-0026, scope=function)
test('the writer refuses a property that is no field, instead of leaving it out without a word', () => {
  const bad = [
    ['task', { title: 'x', titel: 'y' }, /Error: titel is not a field of this file$/], ['task', { title: 'x', updated_at: '2027-01-01T00:00:00Z' }, /Error: updated_at is not a field/],
    ['task', { title: 'x', checklist: [{ id: '1', text: 'a', checked: true }] }, /Error: checklist\[id 1\]\.checked is not a field/],
    ['task', { title: 'x', repeat: { every: 1, unit: 'days', count: 3 } }, /Error: repeat\.count is not a field/],
    ['task', { title: 'x', completions: [{ at: '2027-01-01T00:00:00Z', id: '1' }] }, /Error: completions\[id 1\]\.id is not a field/],
    ['lists', { lists: [], id: '1' }, /Error: id is not a field/],
  ];
  for (const [kind, data, message] of bad) assert.throws(() => io.serialize(kind, data), message, JSON.stringify(data));
  // the files of the contracts are written as before (1.11.1): what is no field is left out
  assert.equal(io.serialize('settings', { organization: 'x' }), 'schema = 1\n');
  // what the reader gives is written: the id of a task (its file name) is not a field, and is not written
  assert.equal(io.serialize('task', task('').data), 'schema = 1\ntitle = "x"\n');
  for (const [path, text] of Object.entries(example)) io.serialize(io.kindOf(path).kind, parse(path, text).data);
});

test('a position holds any safe whole number, and zero', () => {
  for (const n of [0, 1, -1, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER]) assert.equal(parse(PATH, io.serialize('task', { title: 'x', position: n })).data.position, n);
  assert.ok(Object.is(task('position = -0\n').data.position, 0));
});

test('long lists of tags are read and written in linear time', () => {
  const started = Date.now();
  const r = task('tags = [' + Array.from({ length: 100000 }, (_, i) => '"a' + i + '"').join(', ') + ', "a5"]\n');
  assert.equal(r.data.tags.length, 100000);
  io.serialize('task', r.data);
  assert.ok(Date.now() - started < 3000, 'took ' + (Date.now() - started) + ' ms');
});

// Gate A: the same content always gives the same file, whatever order it came in
// @relation(STO-0011, scope=function)
test('completions of the same moment, and tags that become the same text when written, have one order and no repeat', () => {
  const at = '2027-01-01T00:00:00Z', c = [{ at, by: '2', due: '2027-01-02' }, { at, by: '1', due: '2027-01-02' }, { at, by: '9', due: '2027-01-01' }, { at }];
  const one = io.serialize('task', { title: 'x', completions: c });
  assert.equal(io.serialize('task', { title: 'x', completions: c.slice().reverse() }), one);
  assert.deepEqual(parse(PATH, one).data.completions.map((x) => [x.due, x.by]), [[null, null], ['2027-01-01', '9'], ['2027-01-02', '1'], ['2027-01-02', '2']]);
  const text = io.serialize('task', { title: 'x', tags: ['\ud800', '\udc00x', '\udc00'], links: ['\ud800', '\udc00'] });
  assert.equal(text, 'schema = 1\ntitle = "x"\ntags = ["\ufffd", "\ufffdx"]\nlinks = ["\ufffd"]\n');
  assert.equal(io.serialize('task', parse(PATH, text).data), text);
});

// Gate A: what lets two people's changes to one task be merged line by line (a git clone each)
// @relation(TSK-0005, scope=function)
test('a change to one field changes only the lines of that field; no line is rewritten by every save', () => {
  const base = parse('tasks/items/1.toml', example['tasks/items/1.toml']).data, before = example['tasks/items/1.toml'].split('\n');
  const changes = { title: 'Outro', list: '3', status: 'waiting', priority: 'low', start: '2027-01-05', due: '2027-01-09', due_time: '09:00', assignee: '1', tags: base.tags.concat(['novo']),
    links: ['task:2'], position: 5, archived: true, created_by: '2', repeat: { every: 1, unit: 'weeks', weekdays: [], day: null, from: 'due', until: null } };
  for (const [field, value] of Object.entries(changes)) {
    const after = io.serialize('task', Object.assign({}, base, { [field]: value })).split('\n');
    const changed = after.filter((l) => !before.includes(l)).concat(before.filter((l) => !after.includes(l)));
    assert.ok(changed.length >= 1 && changed.length <= 2, field);
    for (const line of changed) assert.ok(line.startsWith(field + ' = '), field + ': ' + line);
  }
  // a line more in the checklist, a reminder less, a completion: only their own blocks
  const more = io.serialize('task', Object.assign({}, base, { checklist: base.checklist.concat([{ id: 'c9', text: 'Mais uma', done: false }]), reminders: base.reminders.slice(1), completions: [{ at: '2027-01-08T15:00:00Z', by: '2', due: '2027-01-08' }] }));
  const head = (text) => text.split('\n\n')[0];
  assert.equal(head(more), head(example['tasks/items/1.toml']));
  assert.deepEqual(io.SCHEMAS.task.top.map((f) => f.name).filter((n) => /updated|modified|changed|version|revision/.test(n)), []);
});

// Gate A: a field of a later version is an unknown key: the task is read, and not written by this version
test('a field this version does not know blocks the file, so a save never loses it', () => {
  const r = task('updated_at = 2027-01-01T00:00:00Z\nestimate = 3\n');
  assert.deepEqual(wheres(r), ['updated_at', 'estimate']);
  assert.equal(r.data.title, 'x');
  assert.equal(r.blocked, true);
});

// a failed first write, or a synchronisation client caught half-way, can leave an empty file
// @relation(STO-0038, scope=function)
test('an empty file (no byte, or only blanks and comments) is an error and is left out whole: it is no record', () => {
  for (const path of [PATH, 'settings.toml', 'people.toml', 'tasks/tasks.toml']) {
    for (const text of ['', '\n', '  \r\n\t', '# a comment\n', '\ufeff']) {
      const r = parse(path, text);
      assert.equal(r.data, null, path + ' ' + JSON.stringify(text));
      assert.equal(r.blocked, true);
      assert.match(errors(r).join(), /^ is empty: a save interrupted/);
    }
  }
});

/* ---------- the findings of the separate reviewer (Gate A) ---------- */

test('Windows line endings of the file are not part of its texts; a carriage return a person wrote is', () => {
  for (const notes of ['one\ntwo', 'one\ntwo\n', '\n', 'a\r\nb', 'a\rb\n', 'ends with \r\n', 'back\\\nslash']) {
    const text = io.serialize('task', { title: 'x', notes });
    const r = parse(PATH, text.replace(/\n/g, '\r\n'));
    assert.deepEqual(r.problems, [], JSON.stringify(notes));
    assert.equal(r.data.notes, notes, JSON.stringify(notes));
    assert.equal(io.serialize('task', r.data), text);
  }
  assert.deepEqual(wheres(parse(PATH, 'schema = 1\r\ntitle = "x"\r\ndue = 2026-02-30\r\n')), ['line 3']);
});

test('an id that looks like a day that does not exist is an id where it is a key, and a wrong day where it is a value', () => {
  const settings = (body) => parse('settings.toml', 'schema = 1\n' + body);
  const data = settings('').data;
  data.roles = { '2026-02-30': io.ROLES[0], '2026-13-01': io.ROLES[1] };
  const text = io.serialize('settings', data), back = settings(text.slice('schema = 1\n'.length));
  assert.deepEqual(back.problems, []);
  assert.deepEqual({ ...back.data.roles }, data.roles);
  assert.equal(io.impossibleDate('2026-02-30\t = "x"\n'), null);
  assert.deepEqual(io.impossibleDate('2026-02-30 = 2026-02-31\n'), { line: 1, date: '2026-02-31' });
  assert.deepEqual(io.impossibleDate('a = [\n  2026-02-30,\n]\n'), { line: 2, date: '2026-02-30' });
  assert.deepEqual(io.impossibleDate('a = 2026-02-30 # = \n'), { line: 1, date: '2026-02-30' });
});

test('the writer refuses what the reader would: a moment that does not exist, a key that is not one, an id twice, a text that is not text', () => {
  const refuses = (kind, data, pattern) => assert.throws(() => io.serialize(kind, data), pattern, JSON.stringify(data));
  const base = task('').data;
  for (const at of ['2026-01-01T25:00:00Z', '2026-01-01T24:00:00Z', '2026-01-01T10:60:00Z', '2026-01-01T10:00:60Z', '2026-02-30T10:00:00Z', '0000-01-01T00:00:00Z', '2026-01-01T10:00:00+01:00']) {
    refuses('task', { ...base, created_at: at }, /created_at is not a moment/);
  }
  assert.match(io.serialize('task', { ...base, created_at: '9999-12-31T23:59:59Z' }), /created_at = 9999-12-31T23:59:59Z/);
  for (const id of ['', 'A', 'a b', '-a', 'x'.repeat(41)]) refuses('settings', { roles: { [id]: io.ROLES[0] } }, /is not a valid key/);
  refuses('settings', { counters: { x: 1 } }, /is not a valid key/);
  refuses('lists', { lists: [{ id: '1', name: 'A' }, { id: '1', name: 'B' }] }, /has the same id as another/);
  refuses('task', { ...base, checklist: [{ id: '1', text: 'a', done: false }, { id: '1', text: 'b', done: true }] }, /has the same id as another/);
  for (const v of [123, true, {}, ['x']]) {
    refuses('task', { ...base, notes: v }, /notes is not text/);
    refuses('task', { ...base, title: v }, /title is not text/);
  }
});

test('a moment whose year in UTC is not one of the calendar is an error, not a value that can never be saved', () => {
  for (const at of ['9999-12-31T23:59:59-01:00', '0001-01-01T00:00:00+01:00']) {
    const r = task('created_at = ' + at + '\n');
    assert.deepEqual(wheres(r), ['created_at'], at);
    assert.equal(r.data.created_at, null);
  }
  assert.equal(task('created_at = 0001-01-01T00:00:00Z\n').data.created_at, '0001-01-01T00:00:00Z');
  assert.equal(task('created_at = 9999-12-31T23:59:59Z\n').data.created_at, '9999-12-31T23:59:59Z');
});

test('one file gives at most 100 errors and 100 warnings, and says how many more there are', () => {
  const unknown = (n) => task(Array.from({ length: n }, (_, i) => 'k' + i + ' = 1').join('\n') + '\n');
  assert.equal(unknown(100).problems.length, 100);
  const one = unknown(101);
  assert.equal(one.problems.length, 101);
  assert.deepEqual(one.problems[100], { level: 'error', file: PATH, where: '', message: 'has 1 more error, not listed' });
  assert.equal(unknown(5000).problems.length, 101);
  assert.match(unknown(5000).problems[100].message, /has 4900 more errors, not listed/);
  assert.equal(unknown(5000).blocked, true);
  // warnings do not hide an error that comes after them
  const long = task('tags = [' + Array.from({ length: 300 }, (_, i) => '"' + 'x'.repeat(60) + i + '"').join(', ') + ']\nzzz = 1\n');
  assert.deepEqual(errors(long), ['zzz is not a field of this file']);
  assert.equal(warnings(long).length, 101);
  assert.match(warnings(long)[100], /has 200 more warnings, not listed/);
});

// @relation(STO-0052, scope=function)
test('the marks of a git merge: reported with their line, also inside a text where the file is still valid TOML', () => {
  const why = (text) => errors(parse(PATH, text)).join();
  assert.match(why('schema = 1\ntitle = "x"\nnotes = """\n<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> origin/main\n"""\n'), /^line 4 has the marks of a git merge/);
  assert.match(why('schema = 1\ntitle = "x"\nnotes = """\r\nmine\r\n>>>>>>> a\r\n"""\r\n'), /^line 5 has the marks/, 'one mark left, Windows line ends');
  assert.match(why('schema = 1\ntitle = "x"\nnotes = """\n<<<<<<<\n"""\n'), /marks/);
  for (const fine of ['=======', '<<<<<<<x', '<<<<<< six', ' <<<<<<< indented', 'a >>>>>>> b']) assert.equal(why('schema = 1\ntitle = "x"\nnotes = """\n' + fine + '\n"""\n'), '', fine);
  assert.equal(why('schema = 1\ntitle = "<<<<<<< in a title"\n'), '');
});

// @relation(STO-0052, scope=function)
test('a text that looks like a merge mark is written so that it is not one, and read back as typed', () => {
  const data = parse(PATH, 'schema = 1\ntitle = "x"\n').data;
  for (const notes of ['<<<<<<< HEAD\nmine\n>>>>>>> theirs', '>>>>>>>\n<<<<<<< ', 'a\n>>>>>>> b\\c"""', '<<<<<<<']) {
    const out = io.serialize('task', Object.assign({}, data, { notes }));
    assert.doesNotMatch(out, /^(<{7}|>{7})( |$)/m, notes);
    const back = parse(PATH, out);
    assert.deepEqual([errors(back), back.data.notes], [[], notes]);
  }
});

/* ---------- what the merge brings to every file of the folder ---------- */

// @relation(STO-0052, scope=function)
test('a journal text with a line like a merge mark no longer blocks the file of its contract; every kind of file says a mark', () => {
  const contract = parse('contracts/1.toml', example['contracts/1.toml']).data;
  contract.notes = '<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> x';
  const text = io.serialize('contract', contract), back = parse('contracts/1.toml', text);
  assert.deepEqual([errors(back), back.data.notes], [[], contract.notes]);
  for (const [path, was] of Object.entries(example)) {
    const r = parse(path, was + '<<<<<<< HEAD\n');
    assert.deepEqual([r.data, r.blocked, r.problems.length], [null, true, 1], path);
    assert.match(errors(r)[0], /has the marks of a git merge/, path);
  }
});

// @relation(STO-0014, scope=function)
test('a key of more than 4 parts is refused before the parser makes a table of each; dots elsewhere are not parts', () => {
  const key = (n) => Array(n).fill('a').join('.');
  assert.match(errors(task(key(5) + ' = 1\n')).join(), /^line 3 has a key of more than 4 parts/);
  assert.match(errors(task('[' + key(40) + ']\n')).join(), /^line 3 has a key/);
  assert.match(errors(task('repeat = { ' + key(33) + ' = 1 }\n')).join(), /has a key/);
  assert.deepEqual(errors(task(key(4) + ' = 1\n')), ['a is not a field of this file']);
  const dots = '.'.repeat(100);
  assert.deepEqual(task('title = "' + dots + '"\n# ' + dots + '\nnotes = """\n' + dots + '\n"""\n').problems, []);
  assert.deepEqual(task("title = '" + dots + "'\nnotes = '''\n" + dots + "'''''\n").problems, []);
  const started = Date.now();
  parse(PATH, 'schema = 1\ntitle = "x"\n' + key(2000000) + ' = 1\n');
  assert.ok(Date.now() - started < 2000);
});

test('Windows line endings: a contract read from such a file is the same record, and is written with its own', () => {
  for (const path of Object.keys(example)) {
    const r = parse(path, example[path].replace(/\n/g, '\r\n'));
    assert.deepEqual(r.problems, [], path);
    assert.equal(io.serialize(r.kind, r.data), example[path], path);
  }
});

// The files both applications read must mean the same to both (documentation/Data Format.md). Skipped without ../TABS.
const TABS = require('node:path').join(__dirname, '..', '..', 'TABS');
const beside = require('node:fs').existsSync(TABS + '/app/js/toml-io.js');
// (`strict` and `orNull` are how ContractMgr2 says for the files of the tasks alone what TABS does for all of its own.)
test('settings, people, lists, tasks and journals are declared as TABS declares them; each opens the other\'s example', { skip: beside ? false : 'TABS is not beside this project' }, () => {
  const theirs = require(TABS + '/app/js/toml-io.js'), { texts } = require('./example.js');
  const plain = (schema) => JSON.parse(JSON.stringify(schema, (k, v) => (v instanceof RegExp ? String(v) : typeof v === 'function' ? v.name : k === 'strict' || k === 'orNull' ? undefined : v)));
  for (const kind of ONLY) assert.deepEqual(plain(io.SCHEMAS[kind]), plain(theirs.SCHEMAS[kind]), kind);
  for (const [path, text] of Object.entries(texts(TABS + '/example'))) {
    const r = parse(path, text), t = theirs.parseFile(path, text);
    assert.deepEqual([r.problems, r.data], [[], t.data], path);
    assert.equal(io.serialize(r.kind, r.data), text, path);
  }
  for (const [path, text] of Object.entries(example).filter(([p]) => ONLY.includes(io.kindOf(p).kind))) assert.deepEqual(theirs.parseFile(path, text).problems, [], path);
});

/* ---------- the security review of T1 ---------- */

// @relation(STO-0052, scope=function)
test('a contract written by a version before this one, with a line like a mark of a merge in its notes, is still read; an unfinished merge is not', () => {
  const file = (notes, path) => errors(parse(path || 'contracts/1.toml', 'schema = 1\nnumber = "1"\nnotes = """\n' + notes + '\\\n"""\n'));
  for (const notes of ['Re: thread\n>>>>>>> as you said\nfine', '<<<<<<< a', '>>>>>>>\n=======\n<<<<<<<', '<<<<<<<\n>>>>>>>', '<<<<<<<\n>>>>>>>\n=======']) {
    assert.deepEqual(file(notes), [], notes);
    const text = io.serialize('contract', parse('contracts/1.toml', 'schema = 1\nnumber = "1"\nnotes = """\n' + notes + '\\\n"""\n').data);
    assert.doesNotMatch(text, /^(<{7}|>{7})( |$)/m, 'escaped by the next save');
    assert.equal(parse('contracts/1.toml', text).data.notes, notes);
  }
  // the three marks in their order are a merge, also where the file is still valid TOML; so is any one where it is not
  assert.match(file('<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> x').join(), /^line 4 has the marks of a git merge.*put a space before it/);
  assert.match(errors(parse('contracts/1.toml', 'schema = 1\n>>>>>>> x\nnumber = "1"\n')).join(), /^line 2 has the marks of a git merge/);
  // the files of the tasks have had no older version: one mark is enough, as in TABS
  assert.match(errors(parse(PATH, 'schema = 1\ntitle = "x"\nnotes = """\n>>>>>>> x\n"""\n')).join(), /marks of a git merge/);
});

// @relation(STO-0014, scope=function)
test('the problems of many files that each have more than a file lists are counted in a time that grows with the files', () => {
  const list = [];
  for (let i = 0; i < 40000; i++) for (const level of ['error', 'warning']) list.push({ level, file: 'tasks/items/' + i + '.toml', where: '', message: 'has 7 more ' + level + 's, not listed' }, { level, file: 'tasks/items/' + i + '.toml', where: 'a', message: 'is wrong' });
  const from = process.hrtime.bigint(), found = io.problemList(list);
  assert.ok(Number(process.hrtime.bigint() - from) / 1e6 < 1500);
  assert.equal(list.length, 80000);
  found.add('error', 'tasks/items/0.toml', 'b', 'is wrong');
  assert.equal(list.length, 80001, 'the ones already there are counted: 9 of 100');
});

// @relation(STO-0026, scope=function)
test('the writer of the tasks refuses a value of another type instead of leaving it out', () => {
  const base = parse(PATH, 'schema = 1\ntitle = "x"\n').data, w = (more) => () => io.serialize('task', Object.assign({}, base, more));
  for (const v of ['weekly', [], 5, true, '']) assert.throws(w({ repeat: v }), /repeat is not a table/, String(v));
  for (const v of ['', false, []]) assert.throws(w({ position: v }), /position is not a whole number/, String(v));
  for (const v of ['', 0]) assert.throws(w({ archived: v }), /archived is not yes or no/, String(v));
  for (const v of ['', false]) assert.throws(w({ status: v }), /status is not one of/, String(v));
  for (const v of ['', {}, false]) assert.throws(w({ tags: v }), /tags is not a list/, String(v));
  for (const more of [{ repeat: null }, { position: undefined }, { archived: false }, { status: null }, { tags: [] }, { due: '' }]) assert.equal(w(more)(), 'schema = 1\ntitle = "x"\n');
});
