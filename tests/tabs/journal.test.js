// The journal of a task: its file, what is noted of a change, and how a journal is joined and shown.
// @relation(TSK-0016, scope=file)
// @relation(TSK-0017, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const io = require('../../app/js/toml-io.js');
const J = require('../../app/js/domain/tasks/journal.js');
const R = require('../../app/js/domain/tasks/recurrence.js');
const D = require('../../app/js/domain/days.js');
const DD = require('../../app/js/domain/tasks/demo-dates.js');
const M = require('../../app/js/model.js');
const { task, texts } = require('./example.js');

const PATH = 'tasks/journal/9.toml', AT = '2027-01-05T10:00:00Z', WHO = { at: AT, by: '1', by_name: 'CSA' };
const NAMES = { timeZone: 'Europe/Lisbon', list: (id) => ({ 1: 'Work', 2: 'Home' })[id] || id, person: (id) => ({ 1: 'CSA', 2: 'JPM' })[id] || id };
const parse = (body) => io.parseFile(PATH, 'schema = 1\n' + body);
const where = (r, level) => r.problems.filter((p) => p.level === level).map((p) => p.where);
// the lines, short: [field, from, to]
const lines = (before, after, names = NAMES) => J.changesOf(before, after, names, WHO).map((c) => [c.field, c.from, c.to]);
const from = (fields, change) => { const a = task(fields); return [a, Object.assign({}, a, change)]; };
const change = (fields, c) => lines(...from(fields, c));
const line = (o) => Object.assign({ at: AT, by: '1', by_name: 'CSA', field: 'due', from: '', to: '' }, o);
const entry = (o) => Object.assign({ id: 'e1', at: AT, by: '1', by_name: 'CSA', text: 'x', edited_at: null, edited_by: null, edited_by_name: '' }, o);

/* ---------- the file ---------- */

test('a journal is written sorted and read back the same, whatever its texts hold', () => {
  const nasty = ['"""', '\\', 'a\nb\n', '<<<<<<< HEAD\nx\n>>>>>>> b', '<script>alert(1)</script>', '[[changes]]\nat = 1', 'é e\u0301 😀', '\u0000\u0007', "'''", '# no comment'];
  const j = { entries: nasty.map((text, i) => entry({ id: 'e' + (9 - i), text, at: '2027-01-0' + (1 + i % 3) + 'T09:00:00Z' })), changes: nasty.map((x) => line({ from: x, to: x })) };
  const text = io.serialize('journal', j), r = io.parseFile(PATH, text);
  assert.deepEqual([r.problems, r.blocked, r.kind, r.id], [[], false, 'journal', '9']);
  assert.equal(io.serialize('journal', r.data), text);
  assert.deepEqual(new Set(r.data.entries.map((e) => e.text)), new Set(nasty));
  assert.deepEqual(r.data.changes.map((c) => c.from), nasty, 'the lines of one second stay in the order they were noted');
  assert.deepEqual(r.data.entries.map((e) => e.at + e.id), r.data.entries.map((e) => e.at + e.id).sort());
});

test('who corrected an entry last: kept as written; a name of 200 characters and not 201; an entry corrected before there was a name', () => {
  const at = (more) => parse('[[entries]]\nid = "1"\nat = ' + AT + '\ntext = "x"\nedited_at = ' + AT + '\n' + more);
  const e = entry({ edited_at: AT, edited_by: '2', edited_by_name: '\u{1F600}'.repeat(200) }), r = io.parseFile(PATH, io.serialize('journal', { entries: [e], changes: [] }));
  assert.deepEqual([r.problems, r.data.entries], [[], [e]]);
  assert.deepEqual(where(at('edited_by_name = "' + 'x'.repeat(201) + '"\n'), 'warning').concat(where(at('edited_by = "../1"\n'), 'error')), ['entries[id 1].edited_by_name', 'entries[id 1].edited_by']);
  const old = at('');
  assert.deepEqual([old.problems, old.data.entries[0].edited_by, old.data.entries[0].edited_by_name], [[], null, '']);
  assert.doesNotMatch(io.serialize('journal', { entries: [entry({})], changes: [] }), /edited/, 'nothing of it for one never corrected');
});

test('an empty journal; what is missing, wrong, twice or not known blocks the file and keeps the rest', () => {
  assert.deepEqual(parse('').data, { entries: [], changes: [], id: '9' });
  const at = 'at = ' + AT + '\n';
  assert.deepEqual(where(parse('[[entries]]\nid = "1"\n' + at), 'error'), ['entries[id 1].text']);
  assert.deepEqual(where(parse('[[entries]]\nid = "1"\ntext = "x"\n'), 'error'), ['entries[id 1].at']);
  assert.deepEqual(where(parse('[[entries]]\n' + at + 'text = "x"\n'), 'error'), ['entries[#1].id']);
  assert.deepEqual(where(parse('[[changes]]\n' + at), 'error'), ['changes[#1].field']);
  for (const bad of ['"position"', '"Due"', '"constructor"', '""', '1']) assert.deepEqual(where(parse('[[changes]]\n' + at + 'field = ' + bad + '\n'), 'error'), ['changes[#1].field'], bad);
  const twice = parse('[[entries]]\nid = "1"\n' + at + 'text = "a"\n[[entries]]\nid = "1"\n' + at + 'text = "b"\n[[changes]]\n' + at + 'field = "due"\n');
  assert.match(twice.problems[0].message, /^has the same id as another entry of this file$/);
  assert.deepEqual([twice.blocked, twice.data.entries.length, twice.data.changes.length], [true, 1, 1]);
  const later = parse('mood = "x"\n[[changes]]\n' + at + 'field = "due"\nwhy = "y"\n');
  assert.deepEqual([where(later, 'error').sort(), later.blocked, later.data.changes.length], [['changes[#1].why', 'mood'], true, 1]);
  const blank = parse('[[entries]]\nid = "1"\n' + at + 'text = " "\n');
  assert.deepEqual([where(blank, 'warning'), blank.blocked], [['entries[id 1].text'], false]);
});

test('the names of its files: an id, a copy, another type, in capitals', () => {
  const roles = { '9.toml': 'journal', 'n0mbx2k4w1a7f3q.toml': 'journal', '9 (conflicted copy).toml': 'report', 'A.toml': 'report', '9.TOML': 'report', 'notes.txt': 'report', '.DS_Store': 'ignore', '9.toml.crswap': 'ignore' };
  for (const [name, role] of Object.entries(roles)) assert.equal(io.roleOf('tasks/journal/' + name), role, name);
  assert.equal(io.roleOf('tasks/journal/x/9.toml'), 'ignore');
  assert.match(io.pathFile('tasks/journal/9 (conflicted copy).toml').problems[0].message, /compare it with the journal it copies/);
  assert.match(io.pathFile('tasks/items/9 (conflicted copy).toml').problems[0].message, /compare it with the record it copies/);
  assert.equal(io.pathOf('journal', '9'), PATH);
  assert.throws(() => io.pathOf('journal', '../9'), /Not an id/);
});

/* ---------- what is noted ---------- */

test('each field of a task gives a line, or is one of those that give none', () => {
  const next = { title: 'b', list: '2', status: 'doing', priority: 'high', start: '2027-01-02', due: '2027-01-03', due_time: '10:00', repeat: { every: 2, unit: 'weeks', weekdays: ['mon'], day: null, from: 'due', until: null },
    assignee: '2', tags: ['a'], links: ['task:2'], archived: true, notes: 'n', checklist: [{ id: 'c', text: 'x', done: false }], reminders: [{ id: 'r', before: 60, at: null }],
    position: 5, created_at: AT, created_by: '1', done_at: AT, done_by: '1', completions: [{ at: AT, by: null, due: null }] };
  const S = io.SCHEMAS.task, names = S.top.concat(S.arrays).map((f) => f.name);
  assert.deepEqual(names.filter((k) => !(k in next)), [], 'a new field of the task needs its line');
  for (const k of names) {
    const got = change({}, { [k]: next[k] }).map((x) => x[0]);
    assert.deepEqual(got, J.SILENT.includes(k) ? [] : [k], k);
    if (got.length) assert.ok(io.NOTED.includes(k), k);
  }
});

test('from empty to a value, to another and back; nothing changed gives nothing', () => {
  assert.deepEqual(change({}, {}), []);
  assert.deepEqual(J.changesOf(null, task({}), NAMES, WHO), [], 'a new task');
  assert.deepEqual(change({}, { due: '2027-01-08' }), [['due', '', '2027-01-08']]);
  assert.deepEqual(change({ due: '2027-01-08' }, { due: '2027-01-15' }), [['due', '2027-01-08', '2027-01-15']]);
  assert.deepEqual(change({ due: '2027-01-08' }, { due: null }), [['due', '2027-01-08', '']]);
  assert.deepEqual(change({ list: '1', assignee: '1' }, { list: '2', assignee: null }), [['list', 'Work', 'Home'], ['assignee', 'CSA', '']]);
  assert.deepEqual(change({ list: 'gone' }, { list: null }), [['list', 'gone', '']], 'one that is gone is called by its id');
  assert.deepEqual(change({ status: 'doing' }, { status: 'done', done_at: AT, done_by: '1' }), [['status', 'doing', 'done']]);
  assert.deepEqual(change({ archived: true }, { archived: false }), [['archived', 'yes', '']]);
  assert.deepEqual(change({ notes: 'the old secret' }, { notes: '' }), [['notes', '', '']], 'not what they said');
  assert.deepEqual(change({}, { position: 1024 }), []);
  assert.deepEqual(J.changesOf(...from({}, { due: '2027-01-08' }), NAMES, { at: AT, by: null, by_name: '' }), [line({ by: null, by_name: '', to: '2027-01-08' })]);
});

test('texts at the limit and over, in characters and not in halves of an emoji', () => {
  const to = (title) => change({ title: 'a' }, { title })[0][2];
  assert.equal(to('😀'.repeat(300)), '😀'.repeat(300));
  assert.equal(to('😀'.repeat(301)), '😀'.repeat(299) + '…');
  assert.equal(to('a\r\n b'), 'a b');
  const long = J.changesOf(...from({}, { title: 'b' }), NAMES, { at: AT, by: '1', by_name: 'é'.repeat(201) })[0];
  assert.equal(long.by_name, 'é'.repeat(199) + '…');
  const tags = Array.from({ length: 40 }, (_, i) => 'tag number ' + i);
  assert.deepEqual(parse(io.serialize('journal', { entries: [], changes: J.changesOf(...from({}, { tags }), NAMES, WHO) }).replace('schema = 1\n', '')).problems, []);
});

test('tags, links and reminders: what was removed and what was added, one for one', () => {
  assert.deepEqual(change({ tags: ['a', 'b'] }, { tags: ['b', 'c', 'd'] }), [['tags', 'a', 'c, d']]);
  assert.deepEqual(change({ tags: ['a', 'b'] }, { tags: ['b', 'a'] }), [], 'they have no order');
  assert.deepEqual(change({ links: ['task:2'] }, { links: [] }), [['links', 'task:2', '']]);
  const r = (id, before, at = null) => ({ id, before, at });
  assert.deepEqual(change({ reminders: [r('1', 60)] }, { reminders: [r('1', 1440), r('2', 0), r('3', 1), r('4', 90)] }), [['reminders', '1 hour before', '1 day before, 0 minutes before, 1 minute before, 90 minutes before']]);
  assert.deepEqual(change({ reminders: [r('1', 60)] }, { reminders: [r('2', 60)] }), [], 'the same one, given again');
  assert.deepEqual(change({ reminders: [r('1', 60), r('2', 60)] }, { reminders: [r('1', 60)] }), [['reminders', '1 hour before', '']], 'two that say the same');
  assert.deepEqual(change({}, { reminders: [r('1', null, '2027-07-01T08:00:00Z')] }), [['reminders', '', '2027-07-01 09:00']], 'the clock of the organisation');
  assert.deepEqual(change({}, { reminders: [r('1', null)] }), []);
});

test('the checklist: a line for each item added, removed, changed, ticked or cleared', () => {
  const c = (id, text, done = false) => ({ id, text, done }), a = [c('1', 'one'), c('2', 'two', true), c('3', 'same'), c('4', 'same')];
  assert.deepEqual(change({ checklist: a }, { checklist: [c('1', 'one', true), c('2', 'two'), c('3', 'same'), c('5', 'new', true)] }),
    [['checklist', 'same', ''], ['ticked', '', 'one'], ['unticked', '', 'two'], ['checklist', '', 'new'], ['ticked', '', 'new']]);
  assert.deepEqual(change({ checklist: a }, { checklist: [a[1], a[0], a[3], a[2]] }), [], 'the order');
  assert.deepEqual(change({ checklist: a }, { checklist: [c('1', 'ONE')].concat(a.slice(1)) }), [['checklist', 'one', 'ONE']]);
});

test('a repetition in words', () => {
  const rep = (o) => Object.assign({ every: 1, unit: 'weeks', weekdays: [], day: null, from: 'due', until: null }, o);
  assert.equal(J.repeatText(null), '');
  assert.deepEqual(change({ repeat: { unit: 'months', day: 30 } }, { repeat: rep({ unit: 'months', day: 31 }) }), [['repeat', 'every month on day 30', 'every month on day 31']], 'the day alone');
  assert.equal(J.repeatText(rep({})), 'every week');
  assert.equal(J.repeatText(rep({ every: 2, weekdays: ['mon', 'thu'], until: '2027-12-31' })), 'every 2 weeks on mon, thu until 2027-12-31');
  assert.equal(J.repeatText(rep({ unit: 'months', day: 31, from: 'done' })), 'every month on day 31 from the completion');
});

// Whatever repeats: completing gives one line and undoing it one more, though dates, ticks and reminders moved.
test('a repeating task completed, and that undone, in 3 000 cases: one line each', () => {
  let seed = 7, moved = 0;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  const day = (n) => D.add('2027-01-31', n);
  for (let i = 0; i < 3000; i++) {
    const unit = io.UNITS[rnd(4)], due = rnd(5) ? day(rnd(90) - 45) : null, by = rnd(2) ? 'done' : 'due';
    const t = task({ due, start: rnd(3) ? D.add(due || day(0), -rnd(20)) : null, status: ['todo', 'doing', 'waiting'][rnd(3)],
      repeat: { every: 1 + rnd(3), unit, from: due ? by : 'done', weekdays: unit === 'weeks' && by === 'due' && rnd(2) ? ['tue', 'fri'] : [], until: rnd(6) ? null : day(rnd(60) - 20) },
      checklist: [{ id: '1', text: 'x', done: !!rnd(2) }], reminders: [{ id: '1', before: 60, at: null }, { id: '2', before: null, at: day(-3) + 'T08:00:00Z' }],
      completions: rnd(2) ? [{ at: '2026-12-01T10:00:00Z', by: '1', due: '2026-12-01' }] : [] });
    const r = R.complete(t, day(rnd(40) - 20) + 'T10:00:00Z', rnd(2) ? '1' : null, 'Europe/Lisbon');
    if (!r.next) { assert.deepEqual(lines(t, r.task), [['status', t.status, 'done']]); assert.deepEqual(lines(r.task, t), [['status', 'done', t.status]]); continue; }
    moved++;
    assert.deepEqual(lines(t, r.task), [['completed', due || '', r.task.due]], JSON.stringify(t));
    assert.deepEqual(lines(r.task, t), [['undone', r.task.due, due || '']], JSON.stringify(t));
  }
  assert.ok(moved > 2000);
});

test('what else was changed in the save that completed a repeating task is noted too', () => {
  const rep = { every: 1, unit: 'weeks' }, item = { id: '1', text: 'x', done: true }, before = task({ due: '2027-01-08', start: '2027-01-06', repeat: rep, checklist: [item], reminders: [{ id: '1', before: 60, at: null }] });
  const form = Object.assign({}, before, { title: 'New', due: '2027-01-11', start: '2027-01-07', checklist: [Object.assign({}, item, { text: 'y' })], reminders: [] });
  const after = R.complete(form, '2027-01-08T10:00:00Z', '1', 'Europe/Lisbon').task;
  assert.deepEqual(lines(before, after), [['title', 'Task t', 'New'], ['due', '2027-01-08', '2027-01-11'], ['completed', '2027-01-11', '2027-01-18'], ['start', '2027-01-06', '2027-01-14'],
    ['reminders', '1 hour before', ''], ['checklist', 'x', 'y']]);
  // made to repeat and completed in one save
  const once = task({ due: '2027-01-08' }), now = R.complete(Object.assign({}, once, { repeat: before.repeat }), '2027-01-08T10:00:00Z', '1', 'Europe/Lisbon').task;
  assert.deepEqual(lines(once, now), [['completed', '2027-01-08', '2027-01-15'], ['repeat', '', 'every week']]);
});

test('names: a list and a person by what they are called, by the id when they are gone', () => {
  const lists = (id, name) => 'schema = 1\n[[lists]]\nid = "' + id + '"\nname = "' + name + '"\n';
  const file = (folder, text) => Object.assign(io.parseFile('tasks/tasks.toml', text), { folder });
  const m = M.build([file('', lists('1', 'Work')), io.parseFile('people.toml', 'schema = 1\n[[people]]\nid = "1"\nref = "CSA"\n')]);
  assert.deepEqual(['1', '4'].map(J.namesOf(m, '').list), ['Work', '4']);
  assert.deepEqual(lines(...from({ list: '3' }, { list: null }), J.namesOf(m, '')), [['list', '3', '']], 'that it changed is still said');
  assert.deepEqual(['1', '9'].map(J.namesOf(m, '').person), ['CSA', '9']);
});

/* ---------- joined and shown ---------- */

test('join: an entry in both once, as corrected last; a change in both once; twice in one stays twice', () => {
  const a = { entries: [entry({ text: 'old' }), entry({ id: 'e2' })], changes: [line({ to: '1' }), line({ to: '1' }), line({ to: '2' })] };
  const b = { entries: [entry({ text: 'new', edited_at: '2027-01-06T10:00:00Z', edited_by: '2', edited_by_name: 'JPM' }), entry({ id: 'e3' })], changes: [line({ to: '1' }), line({ to: '3' })] };
  for (const j of [J.join(a, b), J.join(b, a)]) {
    assert.deepEqual(j.entries.map((e) => e.id + e.text).sort(), ['e1new', 'e2x', 'e3x']);
    assert.deepEqual(j.entries.filter((e) => e.id === 'e1').map((e) => e.edited_by_name), ['JPM'], 'with who corrected it');
    assert.deepEqual(j.changes.map((c) => c.to).sort(), ['1', '1', '2', '3']);
  }
  assert.deepEqual(J.join(a, J.empty()), a);
  assert.ok(J.isEmpty(J.empty()) && J.isEmpty(null) && !J.isEmpty(a));
});

test('rows: the newest first, what one save changed together, the creation last', () => {
  const later = '2027-01-06T10:00:00Z';
  const j = { entries: [entry({}), entry({ id: 'e2', at: later })], changes: [line({ at: later, to: 'c' }), line({ to: 'a' }), line({ to: 'b' }), line({ by: '2', by_name: 'JPM', to: 'd' })] };
  const rows = J.rows(j, task({ created_at: '2027-01-09T00:00:00Z', created_by: '2' }));
  assert.deepEqual(rows.map((r) => [r.kind, r.at, r.by, (r.changes || []).map((c) => c.to).join('')]), [['entry', later, '1', ''], ['changes', later, '1', 'c'], ['entry', AT, '1', ''], ['changes', AT, '2', 'd'], ['changes', AT, '1', 'ab'], ['created', '2027-01-09T00:00:00Z', '2', '']]);
  const two = J.rows({ entries: [], changes: [line({ by: null }), line({}), line({ by_name: 'CS' })] }, null);
  assert.deepEqual(two.map((r) => [r.by, r.by_name]), [['1', 'CS'], ['1', 'CSA'], [null, 'CSA']], 'another person, or one called otherwise then');
  assert.deepEqual([J.rows(J.empty(), task({})), J.rows(J.empty(), null)], [[], []]);
});

// @relation(STO-0046, scope=function)
test('the demonstration: the moments and the days of a journal move with the example', () => {
  const given = { 'settings.toml': texts()['settings.toml'], 'tasks/journal/1.toml': texts()['tasks/journal/1.toml'] };
  const j = io.parseFile('tasks/journal/1.toml', DD.shift(given, '2027-01-08T12:00:00Z')['tasks/journal/1.toml']).data;
  assert.deepEqual([j.changes[0].at, j.changes[0].from, j.changes[0].to, j.changes[1].to], ['2026-12-20T11:25:00Z', '2027-01-08', '2027-01-10', 'JPM']);
  assert.equal(j.entries[1].edited_at, '2027-01-07T16:52:00Z');
  const odd = 'schema = 1\n\n[[changes]]\nat = 2027-01-01T00:00:00Z\nfield = "title"\nfrom = "2027-02-30 and 12027-01-01"\nto = "2027-01-01"\n';
  assert.match(DD.shift({ 'tasks/journal/1.toml': odd }, '2027-01-07T12:00:00Z')['tasks/journal/1.toml'], /from = "2027-02-30 and 12027-01-01"\nto = "2027-01-02"/);
});
