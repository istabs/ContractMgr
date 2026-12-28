// What a person does with a task: every action, every refusal, each role, a failed write, a change made elsewhere.
// @relation(TSK-0010, scope=file)
// @relation(TSK-0011, scope=file)
// @relation(TSK-0012, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../app/js/services/tasks.js');
const io = require('../../app/js/toml-io.js');
const { ADMIN, EDITOR, NOW, world, refused, code, form, forbidden, forcing } = require('./services.js');

const save = (w, id, fields, actor = EDITOR) => T.save_task(w.repo, actor, id, fields);
const P = (id) => 'tasks/items/' + id + '.toml';

// @relation(STO-0007, scope=function)
test('only an editor or an administrator changes a task; nothing is written otherwise', async () => {
  const w = await world({}, { a: 'due = 2027-01-05\n[[checklist]]\nid = "c"\ntext = "x"\n', d: 'status = "done"\n' });
  await forbidden(w, [(x) => T.save_task(w.repo, x, null, { title: 'x' }), (x) => T.save_task(w.repo, x, 'a', { title: 'x' }), (x) => T.quick_add(w.repo, x, 'x'),
    (x) => T.complete_task(w.repo, x, 'a'), (x) => T.undo_complete(w.repo, x, {}), (x) => T.reopen_task(w.repo, x, 'd'), (x) => T.check_item(w.repo, x, 'a', 'c', true),
    (x) => T.move_task(w.repo, x, 'a', 'doing', null), (x) => T.move_to_day(w.repo, x, 'a', '2027-01-09'), (x) => T.delete_task(w.repo, x, 'a')]);
  for (const actor of [ADMIN, EDITOR]) assert.ok(await save(w, null, { title: 'x' }, actor));
});

test('a new task: only a title is needed; who and when are kept; one file is written', async () => {
  const w = await world();
  const t = await save(w, null, { title: '  Buy <b>milk</b>\n now ' });
  assert.equal(t.title, 'Buy <b>milk</b>  now');
  assert.match(t.id, /^n[0-9a-z]{14}$/);
  assert.deepEqual([t.status, t.priority, t.created_at, t.created_by, t.repeat, t.position], ['todo', 'none', NOW, '2', null, null]);
  assert.deepEqual(w.writes, [P(t.id)]);
  assert.equal((await save(w, null, { title: 'x' }, { person: 'gone', role: 'admin' })).created_by, null);
  assert.equal((await save(w, null, { title: 'x' }, { person: null, role: 'admin' })).created_by, null);
});

test('every field, as a form sends it', async () => {
  const w = await world({}, { o: '' });
  const t = await save(w, null, {
    title: 'All', list: '1', status: 'doing', priority: 'high', start: '2027-01-04', due: ' 2027-01-31 ', due_time: '14:30:00', assignee: '1',
    repeat: { every: '2', unit: 'months', day: '31', weekdays: ['mon'], from: 'due', until: '2027-12-31' }, tags: ' legal,  Two   words, LEGAL,, ', links: 'task:o contract:7, person:1',
    notes: '  indented\r\nline\r', checklist: [{ text: 'one', done: 'on' }, { text: '  ' }, { text: 'two' }], reminders: [{ before: '60' }, { at: '2027-07-05T09:00' }, { at: '2027-01-05T09:00:00+01:00' }, {}], archived: false
  });
  assert.deepEqual(t.repeat, { every: 2, unit: 'months', weekdays: [], day: 31, from: 'due', until: '2027-12-31' });
  assert.deepEqual([t.due, t.due_time, t.start, t.list, t.assignee, t.status, t.priority], ['2027-01-31', '14:30', '2027-01-04', '1', '1', 'doing', 'high']);
  assert.deepEqual([...t.tags].sort(), ['Two words', 'legal']);
  assert.deepEqual([...t.links].sort(), ['contract:7', 'person:1', 'task:o']);
  assert.equal(t.notes, '  indented\nline\n');
  assert.deepEqual(t.checklist.map((x) => [x.text, x.done]), [['one', true], ['two', false]]);
  assert.deepEqual(t.reminders.map((x) => x.before || x.at).sort(), ['2027-01-05T08:00:00Z', '2027-07-05T08:00:00Z', 60].sort());
  assert.equal(new Set([...t.checklist, ...t.reminders].map((x) => x.id)).size, 5);
  assert.deepEqual(w.repo.model.problems, []);
});

test('fields not given stay; one emptied is emptied; nothing changed writes nothing', async () => {
  const w = await world({}, { a: 'list = "1"\npriority = "low"\ndue = 2027-01-08\ntags = ["x"]\nnotes = "n"\n' });
  const t = await save(w, 'a', { priority: 'high' });
  assert.deepEqual([t.title, t.list, t.priority, t.due, t.tags, t.notes], ['Task a', '1', 'high', '2027-01-08', ['x'], 'n']);
  const e = await save(w, 'a', { list: '', due: '', tags: '', notes: '   ', priority: '' });
  assert.deepEqual([e.list, e.due, e.tags, e.notes, e.priority], [null, null, [], '', 'none']);
  const n = w.writes.length;
  await save(w, 'a', {});
  await save(w, 'a', { priority: 'none', title: 'Task a' });
  await save(w, 'a', null);
  assert.equal(w.writes.length, n);
});

test('each refused value names its field, and nothing is written', async () => {
  const w = await world({}, { a: 'due = 2027-01-08\n' });
  const no = (fields, errors, id = 'a') => assert.rejects(save(w, id, fields), form(errors), JSON.stringify(fields));
  for (const title of ['', '   ', null]) await no({ title }, { title: /required/ });
  await no({ title: undefined }, { title: /required/ }, null); // not given: a new task still needs one
  await no({}, { title: /required/ }, null);
  await no({ title: 'x'.repeat(301) }, { title: /At most 300 characters \(this has 301\)/ });
  await no({ title: 'a\u0000b', notes: 'c\u0000' }, { title: /Null/, notes: /Null/ });
  await no({ status: 'gone', priority: 'constructor' }, { status: /Choose/, priority: /Choose/ });
  await no({ due: '2027-02-30', start: '1/2/2027', due_time: '24:00' }, { due: /exists/, start: /exists/, due_time: /HH:MM/ });
  await no({ list: '9', assignee: '9' }, { list: /Choose/, assignee: /Choose/ });
  await no({ list: ['1'], assignee: 'constructor' }, { list: /Choose/, assignee: /Choose/ });
  await no({ tags: ['x'.repeat(51)] }, { tags: /longer than 50/ });
  await no({ tags: ['a\u0000'] }, { tags: /Null/ });
  await no({ links: ['javascript:alert(1)', 'task:a', 'task:zz', 'person:9', 'other:1', 5] }, { links: /not a link.*this task itself.*task that does not exist.*person that does not exist.*'other:1' is not a link.*'5' is not/ });
  await no({ checklist: [{ text: 'ok' }, { text: 'x'.repeat(301) }] }, { checklist: /Line 2: At most 300/ });
  await no({ reminders: [{ before: -1 }, { before: 525601 }, { before: '1.5' }, { at: '2027-02-30T09:00' }, { at: 'soon' }, { at: '2027-01-01T25:00' }] },
    { reminders: /Reminder 1: Enter a number from 0 to 525600.*Reminder 2.*Reminder 3: Enter a whole.*Reminder 4: Enter a day and a time.*Reminder 5.*Reminder 6/ });
  for (const [repeat, re] of [[{ every: 0, unit: 'days' }, /1 to 999/], [{ every: 1000, unit: 'days' }, /1 to 999/], [{ every: 1 }, /Choose days/], [{ every: 1, unit: 'hours' }, /Choose/],
    [{ every: 1, unit: 'weeks', weekdays: ['monday'] }, /Choose/], [{ every: 1, unit: 'months', day: 32 }, /1 to 31/], [{ every: 1, unit: 'days', until: 'x' }, /exists/], [{ every: 1, unit: 'days', from: 'x' }, /Choose/]]) await no({ repeat }, { repeat: re });
  assert.deepEqual(w.writes, []);
  assert.equal((await save(w, 'a', { title: 'x'.repeat(300), tags: ['y'.repeat(50)] })).title.length, 300, 'exactly the maximum');
});

test('the rules between fields are refused, but one already broken does not stop another change', async () => {
  const w = await world({}, { a: '', b: 'start = 2027-01-09\ndue = 2027-01-08\n', c: 'due_time = "10:00"\nrepeat = { every = 1, unit = "days" }\n[[reminders]]\nid = "r"\nbefore = 5\n' });
  const no = (id, fields, errors) => assert.rejects(save(w, id, fields), form(errors), JSON.stringify(fields));
  await no('a', { start: '2027-01-09', due: '2027-01-08' }, { start: /after the due date/ });
  await no('a', { due_time: '10:00', repeat: { every: 1, unit: 'days' }, reminders: [{ before: 5 }] }, { due_time: /due date/, repeat: /due date/, reminders: /due date/ });
  await no('a', { due: '2027-01-08', repeat: { every: 1, unit: 'days', until: '2027-01-07' } }, { repeat: /last day is before/ });
  assert.equal((await save(w, 'a', { repeat: { every: 1, unit: 'days', from: 'done' }, reminders: [{ at: '2027-01-08T10:00' }] })).repeat.from, 'done');
  assert.equal((await save(w, 'b', { title: 'renamed' })).start, '2027-01-09');
  await no('b', { start: '2027-01-10' }, { start: /after/ });
  assert.equal((await save(w, 'c', { title: 'renamed', due_time: '10:00' })).due_time, '10:00');
  await no('c', { due_time: '11:00' }, { due_time: /due date/ });
  assert.equal((await save(w, 'c', { due: '2027-01-08' })).due, '2027-01-08');
});

// @relation(STO-0040, scope=function)
test('what is sent back as it was is kept as written: a dead link, a long title, odd line breaks', async () => {
  const w = await world({}, { a: 'list = "9"\nassignee = "9"\nlinks = ["javascript:x", "task:zz"]\nnotes = "a\\r\\nb\\u0000"\ntags = ["  Odd  tag"]\n' });
  w.storage.files[P('a')].text = w.text('a').replace('Task a', 'x'.repeat(301));
  await w.repo.load();
  const s = w.repo.model.task.get('a');
  const t = await save(w, 'a', { title: s.title, list: '9', assignee: '9', links: s.links, notes: 'a\nb\uFFFD', tags: s.tags, priority: 'low' });
  assert.deepEqual([t.title, t.list, t.assignee, t.links, t.notes, t.tags, t.priority], [s.title, '9', '9', s.links, 'a\r\nb\u0000', s.tags, 'low']);
  assert.equal((await save(w, 'a', { notes: t.notes, priority: 'high' })).notes, 'a\r\nb\u0000', 'and exactly as stored');
  const cleared = await save(w, 'a', { list: null, assignee: '', links: [] });
  assert.deepEqual([cleared.list, cleared.assignee, cleared.links], [null, null, []]);
});

// @relation(STO-0023, scope=function)
test('a link that can not be checked now is kept, sent back or not; another is refused', async () => {
  const w = await world({ 'people.toml': 'not TOML' }, { a: 'assignee = "1"\n' });
  assert.equal((await save(w, 'a', { assignee: '', priority: 'low' })).assignee, '1');
  assert.equal((await save(w, 'a', { assignee: '1' })).assignee, '1');
  await assert.rejects(save(w, 'a', { assignee: '2' }), form({ assignee: /Choose/ }));
});

// @relation(STO-0039, scope=function)
// @relation(STO-0006, scope=function)
test('a link is decided on the folder as it is now; the task itself is compared with what the form was drawn from', async () => {
  const w = await world({}, { a: '', b: '' });
  await w.outside('tasks/tasks.toml', 'schema = 1\n\n[[lists]]\nid = "3"\nname = "New"\n');
  await assert.rejects(save(w, 'a', { list: '1' }), form({ list: /Choose/ }), 'deleted elsewhere meanwhile');
  assert.equal((await save(w, 'a', { list: '3' })).list, '3');
  await w.outside(P('b'), 'schema = 1\ntitle = "Changed elsewhere"\n');
  for (const fields of [{ list: '3' }, { title: 'mine' }]) await assert.rejects(save(w, 'b', fields), code('conflict'));
  assert.match(w.text('b'), /Changed elsewhere/);
  w.storage.list = async () => { throw new Error('gone away'); };
  await assert.rejects(save(w, 'a', { list: '3', assignee: '1' }), refused('ReadFailed', /could not be read again, so nothing was saved: gone away\./));
});

test('a task that is gone, partly understood, in a read-only folder, or whose write fails', async () => {
  const w = await world({}, { a: 'bogus = 1\n', b: '' });
  for (const id of ['zz', 'constructor', 5]) await assert.rejects(save(w, id, { title: 'x' }), refused('NotFound'));
  await assert.rejects(save(w, 'a', { title: 'x' }), code('blocked'));
  await assert.rejects(T.complete_task(w.repo, EDITOR, 'a'), code('blocked'));
  const before = w.repo.model;
  w.storage.fail = () => true;
  await assert.rejects(save(w, 'b', { title: 'x' }), code('write'));
  await assert.rejects(save(w, null, { title: 'x' }), code('write'));
  assert.equal(w.repo.model.task.get('b').title, 'Task b');
  assert.equal(w.repo.model.tasks.length, before.tasks.length);
  w.storage.fail = null;
  w.repo.readOnly = true;
  await assert.rejects(save(w, 'b', { title: 'x' }), code('read-only'));
});

test('two saves at once (a double click): the second writes nothing', async () => {
  const w = await world();
  const both = await Promise.allSettled([save(w, null, { title: 'x' }), save(w, null, { title: 'x' })]);
  assert.deepEqual(both.map((r) => r.status), ['fulfilled', 'rejected']);
  assert.equal(both[1].reason.code, 'stale');
  assert.equal(w.repo.model.tasks.length, 1);
});

test('the ids of lines and reminders: kept when the task has them, new otherwise, never twice', async () => {
  const w = await world({}, { a: 'due = 2027-01-08\n[[checklist]]\nid = "c1"\ntext = "A"\n[[checklist]]\nid = "c2"\ntext = "B"\ndone = true\n[[reminders]]\nid = "r1"\nbefore = 5\n' });
  const t = await save(w, 'a', { checklist: [{ id: 'c2', text: 'B2', done: true }, { id: 'c1', text: 'A' }, { id: 'c1', text: 'copy' }, { id: 'made-up', text: 'new' }],
    reminders: [{ id: 'r1', before: 5, at: null }, { id: 'r1', before: 5, at: null }, { id: 'r1', before: 10 }] });
  assert.deepEqual(t.checklist.map((x) => x.text), ['B2', 'A', 'copy', 'new']);
  assert.deepEqual(t.checklist.slice(0, 2).map((x) => x.id), ['c2', 'c1']);
  assert.equal(new Set(t.checklist.map((x) => x.id)).size, 4);
  assert.ok(!t.checklist.some((x) => x.id === 'made-up'));
  assert.equal(t.reminders.length, 3);
  assert.equal(new Set(t.reminders.map((x) => x.id)).size, 3);
});

test('a new task goes last in its column', async () => {
  const w = await world({}, { a: 'position = 1024\n', b: 'position = 5000\n', c: 'status = "doing"\n', e: 'position = 90000\narchived = true\n' });
  assert.equal((await save(w, null, { title: 'x' })).position, 6024);
  assert.equal((await save(w, null, { title: 'x', status: 'doing' })).position, null, 'one without a position: the new id is last');
  assert.equal((await save(w, null, { title: 'x', status: 'waiting' })).position, null);
  const end = await world({}, { a: 'position = 9007199254740991\n' });
  assert.equal((await save(end, null, { title: 'x' })).position, null);
});

/* ---------- completing ---------- */

test('complete: who and when; again is refused; reopen takes it back', async () => {
  const w = await world({}, { a: 'due = 2027-01-08\nstatus = "doing"\n' });
  const r = await T.complete_task(w.repo, EDITOR, 'a');
  assert.deepEqual([r.task.status, r.task.done_at, r.task.done_by, r.next], ['done', NOW, '2', null]);
  await assert.rejects(T.complete_task(w.repo, EDITOR, 'a'), refused('TaskError', /'Task a' is already done/));
  const o = await T.reopen_task(w.repo, EDITOR, 'a');
  assert.deepEqual([o.status, o.done_at, o.done_by], ['todo', null, null]);
  await assert.rejects(T.reopen_task(w.repo, EDITOR, 'a'), refused('TaskError', /is not done/));
  for (const f of [T.complete_task, T.reopen_task]) await assert.rejects(f(w.repo, EDITOR, 'zz'), refused('NotFound'));
});

// @relation(REC-0004, scope=function)
test('complete: a repeating task moves on in one file, the same from the button, the form and the board', async () => {
  const body = 'due = 2027-01-01\nstatus = "doing"\nposition = 7\nrepeat = { every = 1, unit = "days" }\n[[checklist]]\nid = "c"\ntext = "x"\ndone = true\n';
  const w = await world({}, { a: body, b: body, c: body, d: 'status = "done"\n' });
  const r = await T.complete_task(w.repo, EDITOR, 'a');
  assert.deepEqual(r.next, { due: '2027-01-06', skipped: 4 });
  assert.deepEqual([r.task.status, r.task.due, r.task.checklist[0].done, r.task.completions], ['todo', '2027-01-06', false, [{ at: NOW, by: '2', due: '2027-01-01' }]]);
  await save(w, 'b', { status: 'done' });
  const moved = await T.move_task(w.repo, EDITOR, 'c', 'done', 'd');
  assert.deepEqual(moved.next, r.next);
  assert.deepEqual(w.writes, [P('a'), P('b'), P('c')]);
  for (const id of ['b', 'c']) assert.equal(w.text(id).replace('Task ' + id, 'Task a'), w.text('a'));
});

test('undo: the whole task as it was; refused once it changed, here or elsewhere', async () => {
  const w = await world({}, { a: 'due = 2027-01-31\nstart = 2027-01-30\nrepeat = { every = 1, unit = "months" }\n[[checklist]]\nid = "c"\ntext = "x"\ndone = true\n' });
  await save(w, 'a', { priority: 'low' });
  const before = w.text('a'), r = await T.complete_task(w.repo, EDITOR, 'a');
  assert.notEqual(w.text('a'), before);
  await T.undo_complete(w.repo, EDITOR, r.undo);
  assert.equal(w.text('a'), before);
  await assert.rejects(T.undo_complete(w.repo, EDITOR, r.undo), refused('TaskError', /has changed since/));
  const again = await T.complete_task(w.repo, EDITOR, 'a');
  await w.outside(P('a'), w.text('a') + '# by hand\n');
  await assert.rejects(T.undo_complete(w.repo, EDITOR, again.undo), code('conflict'));
  await assert.rejects(T.undo_complete(w.repo, EDITOR, null), refused('NotFound'));
});

test('undo: what is given back is the task as it was read from its own file, and nothing else', async () => {
  const w = await world({}, { a: 'due = 2027-01-05\n', b: '' });
  const r = await T.complete_task(w.repo, EDITOR, 'a');
  assert.deepEqual(Object.keys(r.undo).sort(), ['after', 'before', 'id']);
  assert.equal(typeof r.undo.before, 'string');
  const files = () => JSON.stringify(w.storage.files);
  const was = files();
  const other = w.text('b').replace('Task b', 'Forged');
  for (const before of [null, undefined, 5, {}, { id: 'zz', title: 'Forged' }, '', 'not TOML', 'schema = 2\ntitle = "x"\n', 'schema = 1\n', other + 'bogus = 1\n']) {
    await assert.rejects(T.undo_complete(w.repo, EDITOR, { id: 'a', before, after: r.undo.after }), refused('TaskError', /can't be undone/), JSON.stringify(before));
  }
  for (const undo of [{}, { id: 'zz' }, { id: {} }, 'a', 5]) await assert.rejects(T.undo_complete(w.repo, EDITOR, undo), refused('NotFound'));
  await assert.rejects(T.undo_complete(w.repo, EDITOR, { id: 'a', before: r.undo.before }), refused('TaskError'));
  assert.equal(files(), was);
  // the text of another task, given for this one, is written to this one's file only
  await T.undo_complete(w.repo, EDITOR, { id: 'a', before: other, after: r.undo.after });
  assert.equal(w.text('a'), other);
  assert.deepEqual(Object.keys(w.storage.files).filter((k) => /items/.test(k)), [P('a'), P('b')]);
});

// @relation(REC-0002, scope=function)
test('reopen after the last date of a repetition: that completion is taken out, the others stay', async () => {
  const w = await world({}, { a: 'due = 2027-01-05\nrepeat = { every = 1, unit = "days", until = 2027-01-05 }\n[[completions]]\nat = 2027-01-04T10:00:00Z\ndue = 2027-01-04\n' });
  const r = await T.complete_task(w.repo, EDITOR, 'a');
  assert.deepEqual([r.task.status, r.task.completions.length, r.next], ['done', 2, null]);
  assert.equal((await T.reopen_task(w.repo, EDITOR, 'a')).completions.length, 1);
});

/* ---------- the smaller actions ---------- */

// @relation(TSK-0009, scope=function)
test('quick add: the fields of the line, what was not understood, and a line without a title', async () => {
  const w = await world();
  const r = await T.quick_add(w.repo, EDITOR, 'Call !high #legal @csa ^work due:tomorrow 14:00 @who');
  assert.deepEqual([r.task.title, r.task.priority, r.task.tags, r.task.assignee, r.task.list, r.task.due, r.task.due_time], ['Call @who', 'high', ['legal'], '1', '1', '2027-01-06', '14:00']);
  assert.equal(r.unknown.length, 1);
  for (const line of ['', '  ', '!high', null]) await assert.rejects(T.quick_add(w.repo, EDITOR, line), form({ title: /required/ }));
});

// @relation(TSK-0003, scope=function)
test('one line of the checklist', async () => {
  const w = await world({}, { a: '[[checklist]]\nid = "c1"\ntext = "A"\n[[checklist]]\nid = "c2"\ntext = "B"\n' });
  assert.deepEqual((await T.check_item(w.repo, EDITOR, 'a', 'c2', true)).checklist.map((x) => x.done), [false, true]);
  assert.deepEqual((await T.check_item(w.repo, EDITOR, 'a', 'c2', false)).checklist.map((x) => x.done), [false, false]);
  await assert.rejects(T.check_item(w.repo, EDITOR, 'a', 'c9', true), refused('NotFound', /line/));
});

// @relation(CAL-0002, scope=function)
test('another day: the due date and a start that would be after it; a day after the last of a repetition is refused', async () => {
  const w = await world({}, { a: 'start = 2027-01-07\ndue = 2027-01-08\nrepeat = { every = 1, unit = "days", until = 2027-01-10 }\n' });
  const t = await T.move_to_day(w.repo, EDITOR, 'a', '2027-01-06');
  assert.deepEqual([t.due, t.start], ['2027-01-06', '2027-01-06']);
  await assert.rejects(T.move_to_day(w.repo, EDITOR, 'a', '2027-01-11'), form({ repeat: /last day/ }));
  await assert.rejects(T.move_to_day(w.repo, EDITOR, 'a', '2027-02-30'), refused('TaskError', /exists/));
  const n = w.writes.length;
  await T.move_to_day(w.repo, EDITOR, 'a', '2027-01-06');
  assert.equal(w.writes.length, n);
});

// @relation(BRD-0002, scope=function)
const order = (w, status) => require('../../app/js/domain/tasks/board.js').columns(w.repo.model.tasks).find((c) => c.status === status).tasks.map((t) => t.id).join('');
test('the board: before a neighbour, last, in another column; only the task is written when there is room', async () => {
  const w = await world({}, { a: 'position = 1024\n', b: 'position = 2048\n', c: 'position = 3072\n', d: 'status = "doing"\n' });
  const move = (id, status, before) => T.move_task(w.repo, EDITOR, id, status, before);
  await move('c', 'todo', 'a');
  assert.equal(order(w, 'todo'), 'cab');
  await move('c', 'todo', null);
  assert.equal(order(w, 'todo'), 'abc');
  await move('c', 'todo', 'gone');
  assert.equal(order(w, 'todo'), 'abc');
  assert.deepEqual(new Set(w.writes), new Set([P('c')]));
  await move('a', 'doing', 'd');
  assert.deepEqual([order(w, 'todo'), order(w, 'doing')], ['bc', 'ad']);
  const n = w.writes.length;
  await move('b', 'todo', 'b');
  await move('b', 'todo', 'c');
  assert.equal(w.writes.length, n, 'where it already is');
  const done = await move('b', 'done', null);
  assert.deepEqual([done.task.done_at, done.task.done_by], [NOW, '2']);
  await T.undo_complete(w.repo, EDITOR, done.undo);
  assert.equal(order(w, 'todo'), 'bc');
  await move('b', 'done', null);
  assert.deepEqual([(await move('b', 'waiting', null)).task.done_at, order(w, 'waiting')], [null, 'b']);
  await assert.rejects(move('b', 'gone', null), refused('TaskError', /column/));
});

// @relation(STO-0020, scope=function)
test('the board without room: the task first, then as few neighbours as needed; a write that fails half-way is said', async () => {
  const bodies = { a: 'position = 1\n', b: 'position = 2\n', c: 'position = 5000\n', m: 'position = 9000\n' };
  const w = await world({}, bodies);
  await T.move_task(w.repo, EDITOR, 'm', 'todo', 'b');
  assert.equal(order(w, 'todo'), 'ambc');
  assert.deepEqual(w.writes, [P('m'), P('b')]);
  const half = await world({}, bodies);
  half.storage.fail = (p, n) => n === 1;
  await assert.rejects(T.move_task(half.repo, EDITOR, 'm', 'todo', 'b'), code('partial'));
  assert.deepEqual(half.writes, [P('m')]);
});

// @relation(BRD-0003, scope=function)
test('the board: a neighbour changed elsewhere keeps that change and takes its new place; "overwrite" writes over the task moved only', async () => {
  const bodies = { a: 'position = 1\n', b: 'position = 2\n', c: 'position = 5000\n', m: 'position = 9000\n' };
  const w = await world({}, bodies);
  await w.outside(P('b'), w.text('b') + 'priority = "low"\n');
  await T.move_task(w.repo, EDITOR, 'm', 'todo', 'b');
  assert.equal(order(w, 'todo'), 'ambc');
  assert.equal(w.repo.model.task.get('b').priority, 'low');
  // the task moved was changed elsewhere: asked; overwritten, the neighbour changed meanwhile still keeps its change
  const o = await world({}, bodies);
  await o.outside(P('m'), o.text('m') + 'priority = "high"\n');
  await assert.rejects(T.move_task(o.repo, EDITOR, 'm', 'todo', 'b'), code('conflict'));
  assert.deepEqual(o.writes, []);
  await o.outside(P('b'), o.text('b') + 'priority = "low"\n');
  await T.move_task(forcing(o.repo), EDITOR, 'm', 'todo', 'b');
  assert.equal(order(o, 'todo'), 'ambc');
  assert.deepEqual([o.repo.model.task.get('m').priority, o.repo.model.task.get('b').priority], ['none', 'low']);
  // a neighbour that is gone meanwhile is not written again, and one no longer understood stops the move before any write
  const g = await world({}, bodies);
  delete g.storage.files[P('b')];
  await T.move_task(g.repo, EDITOR, 'm', 'todo', 'b');
  assert.equal(order(g, 'todo'), 'acm');
  assert.equal(g.storage.files[P('b')], undefined);
  const u = await world({}, bodies);
  await u.outside(P('b'), u.text('b') + 'bogus = 1\n');
  await assert.rejects(T.move_task(u.repo, EDITOR, 'm', 'todo', 'b'), code('blocked'));
  assert.deepEqual(u.writes, []);
  // without a neighbour to write, the folder is not read again
  const quick = await world({}, bodies);
  let lists = 0;
  const list = quick.storage.list.bind(quick.storage);
  quick.storage.list = (d) => { lists++; return list(d); };
  await T.move_task(quick.repo, EDITOR, 'm', 'todo', 'c');
  assert.equal(lists, 0);
});

// @relation(STO-0006, scope=function)
// @relation(STO-0049, scope=function)
test('overwrite after a conflict: the action run again on a repository that forces; never over a file no longer understood', async () => {
  const w = await world({}, { a: 'notes = "mine"\n', b: 'due = 2027-01-05\nrepeat = { every = 1, unit = "days" }\n' });
  await w.outside(P('a'), w.text('a').replace('mine', 'theirs'));
  await assert.rejects(save(w, 'a', { title: 'New', assignee: '1' }), code('conflict'));
  const t = await T.save_task(forcing(w.repo), EDITOR, 'a', { title: 'New', assignee: '1' });
  assert.deepEqual([t.title, t.notes, t.assignee], ['New', 'mine', '1']);
  await w.outside(P('b'), w.text('b') + 'priority = "low"\n');
  await assert.rejects(T.complete_task(w.repo, EDITOR, 'b'), code('conflict'));
  const r = await T.complete_task(forcing(w.repo), EDITOR, 'b');
  assert.deepEqual([r.task.due, r.task.priority, r.task.completions.length], ['2027-01-06', 'none', 1]);
  // a list is not a task: its file holds them all, and is read again rather than written over (STO-0044)
  const L = require('../../app/js/services/lists.js');
  await w.outside('tasks/tasks.toml', w.storage.files['tasks/tasks.toml'].text + '\n[[lists]]\nid = "3"\nname = "Added elsewhere"\n');
  await assert.rejects(L.save_list(forcing(w.repo), EDITOR, '1', { name: 'Renamed' }), (e) => code('conflict')(e) && e.overwrite === false);
  await w.repo.refresh();
  await L.save_list(w.repo, EDITOR, '1', { name: 'Renamed' });
  assert.deepEqual(w.repo.model.lists.map((l) => l.name), ['Renamed', 'Home', 'Added elsewhere']);
  await w.outside(P('a'), 'schema = 2\ntitle = "From a newer version"\n');
  await assert.rejects(T.save_task(forcing(w.repo), EDITOR, 'a', { title: 'x' }), (e) => code('blocked')(e) && e.changed === true);
  assert.match(w.text('a'), /newer version/);
  // read again, it is said to be there and not understood, not gone
  for (const f of [() => save(w, 'a', { title: 'x' }), () => T.complete_task(w.repo, EDITOR, 'a'), () => T.delete_task(w.repo, EDITOR, 'a'), () => T.move_task(w.repo, EDITOR, 'a', 'doing', null)]) {
    await assert.rejects(f(), (e) => refused('Unreadable', /^That task can't be changed while tasks\/items\/a\.toml is not understood: what it holds is not known\. Fix or remove that file first\.$/)(e) && e.paths.join() === P('a'));
  }
});

/* ---------- deleting ---------- */

// @relation(STO-0030, scope=function)
test('delete: refused while another task links to it, also one that arrived meanwhile; not held by a broken file', async () => {
  const w = await world({}, { a: '', b: 'links = ["task:a"]\n', c: '', d: 'not TOML' });
  await assert.rejects(T.delete_task(w.repo, EDITOR, 'a'), (e) => refused('InUse', /'Task a' is linked from 1 task, so it can't be deleted/)(e) && e.blockers[0].id === 'b');
  await w.outside(P('e'), 'schema = 1\ntitle = "E"\nlinks = ["task:c"]\n');
  await assert.rejects(T.delete_task(w.repo, EDITOR, 'c'), refused('InUse'));
  await T.delete_task(w.repo, EDITOR, 'b');
  await T.delete_task(w.repo, EDITOR, 'a');
  assert.deepEqual(w.writes, ['-' + P('b'), '-' + P('a')]);
  assert.equal(w.repo.model.task.has('a'), false);
  await assert.rejects(T.delete_task(w.repo, EDITOR, 'a'), refused('NotFound'));
  w.storage.fail = () => true;
  await assert.rejects(T.delete_task(w.repo, EDITOR, 'e'), code('write'));
  assert.ok(w.repo.model.task.has('e'));
});

// @relation(STO-0048, scope=function)
test('with the folder Tasks, or a file named tasks, no task is saved; the settings are', async () => {
  const S = require('../../app/js/services/settings.js');
  for (const path of ['Tasks/items/1.toml', 'tasks/Items/1.toml', 'tasks']) {
    const w = await world({ [path]: 'schema = 1\ntitle = "x"\n', 'tasks/tasks.toml': path.startsWith('tasks/') ? 'schema = 1\n' : null });
    await assert.rejects(save(w, null, { title: 'x' }), (e) => code('blocked')(e) && /can't be saved: \S+ is /.test(e.message), path);
    assert.deepEqual(w.writes, []);
    await S.save_settings(w.repo, ADMIN, { organisation: 'X' });
    assert.deepEqual(w.writes, ['settings.toml']);
  }
});

test('whatever a service saves is read back without a problem', async () => {
  const w = await world();
  const nasty = ['"""', "'''", 'a\\', 'a\u2028b', '\ud800', '[[x]]', '#', '= 1', '😀'.repeat(300)];
  for (const s of nasty) {
    const t = await save(w, null, { title: s, notes: s + '\n' + s, tags: [s.slice(0, 40)], checklist: [{ text: s }] });
    const r = io.parseFile(P(t.id), w.text(t.id));
    assert.deepEqual(r.problems, [], JSON.stringify(s));
  }
  await assert.rejects(save(w, null, { title: 'x', notes: 'x'.repeat(io.MAX_FILE) }), code('too-large'));
});

/* ---------- Gate B: what the separate review found ---------- */

// @relation(STO-0050, scope=function)
test('a form is compared with what it was drawn from, though another action read the folder again meanwhile', async () => {
  for (const between of ['a delete', 'a quick add with a list', 'the focus', 'nothing']) {
    const w = await world({}, { a: 'notes = "mine"\ndue = 2027-01-05\n', z: '' });
    const seen = w.repo.seen('task', 'a');
    assert.equal(seen, w.text('a'));
    await w.outside(P('a'), w.text('a').replace('mine', 'theirs'));
    if (between === 'a delete') await T.delete_task(w.repo, EDITOR, 'z');
    if (between === 'a quick add with a list') await T.quick_add(w.repo, EDITOR, 'Call ^Work');
    if (between === 'the focus') await w.repo.refresh();
    const n = w.writes.length, form = { title: 'New', notes: 'mine', due: '2027-01-05' };
    await assert.rejects(T.save_task(w.repo, EDITOR, 'a', form, seen), (e) => code('conflict')(e) && e.overwrite === true && e.paths.join() === P('a'), between);
    assert.equal(w.writes.length, n, between);
    assert.match(w.text('a'), /theirs/, between);
    await assert.rejects(T.save_task(w.repo, EDITOR, 'a', Object.assign({ assignee: '1' }, form), seen), code('conflict'), between + ', with a link');
    assert.equal((await T.save_task(forcing(w.repo), EDITOR, 'a', form, seen)).notes, 'mine', between);
  }
  // drawn from the file as it is: saved; and what was read again for another reason is not a change
  const w = await world({}, { a: '', z: '' });
  const seen = w.repo.seen('task', 'a');
  await T.delete_task(w.repo, EDITOR, 'z');
  assert.equal((await T.save_task(w.repo, EDITOR, 'a', { title: 'New' }, seen)).title, 'New');
  assert.equal(w.repo.seen('task', 'nope'), null);
  // a task that is new was drawn from no file
  await T.save_task(w.repo, EDITOR, null, { title: 'x' }, null);
});

// @relation(TSK-0010, scope=function)
test('a field given as undefined is not given; an empty status keeps the one it has; a checklist must be a list', async () => {
  const w = await world({}, { a: 'status = "done"\ndone_at = 2027-01-01T10:00:00Z\ndue = 2027-01-05\ntags = ["x"]\nlinks = ["contract:1"]\nnotes = "n"\n[[checklist]]\nid = "c"\ntext = "l"\n[[reminders]]\nid = "r"\nbefore = 5\n' });
  const before = w.text('a'), none = {};
  for (const k of ['title', 'list', 'status', 'priority', 'start', 'due', 'due_time', 'repeat', 'assignee', 'tags', 'links', 'notes', 'checklist', 'reminders', 'archived']) none[k] = undefined;
  await save(w, 'a', none);
  await save(w, 'a', { status: '' });
  await save(w, 'a', { status: null });
  assert.equal(w.text('a'), before);
  assert.deepEqual(w.writes, []);
  for (const bad of ['[{"text":"x"}]', 5, { 0: { text: 'x' } }]) {
    await assert.rejects(save(w, 'a', { checklist: bad }), form({ checklist: /list/ }));
    await assert.rejects(save(w, 'a', { reminders: bad }), form({ reminders: /list/ }));
  }
  assert.deepEqual((await save(w, 'a', { checklist: null, reminders: '' })).checklist, []);
  // a value that can't be compared is no error of the language
  const round = {}; round.self = round;
  for (const fields of [{ repeat: round }, { links: [round] }, { tags: [10n] }, { title: 10n }, { list: round }, { checklist: [round] }]) {
    await save(w, 'a', fields).catch((e) => assert.ok(e.name === 'FormError', String(e.stack)));
  }
});

// @relation(STO-0040, scope=function)
test('what the task holds against a rule does not stop another change to the same list: a long tag, an empty line', async () => {
  const long = 'x'.repeat(60);
  const w = await world({}, { a: 'tags = ["' + long + '"]\n[[checklist]]\nid = "c"\ntext = ""\n' });
  const t = await save(w, 'a', { tags: [long, 'new'], checklist: [{ id: 'c', text: '' }, { text: 'second' }] });
  assert.deepEqual([t.tags, t.checklist.map((x) => x.text)], [['new', long], ['', 'second']]);
  await assert.rejects(save(w, 'a', { tags: [long + 'y'] }), form({ tags: /50/ }));
});

// @relation(REC-0002, scope=function)
test('reopen takes back the completion it made, wherever the clock of another computer put the others', async () => {
  const w = await world({}, { a: 'due = 2027-01-05\nrepeat = { every = 1, unit = "days", until = 2027-01-05 }\n[[completions]]\nat = 2027-06-01T10:00:00Z\ndue = 2027-01-04\n' });
  const done = (await T.complete_task(w.repo, EDITOR, 'a')).task;
  assert.deepEqual([done.status, done.completions.length], ['done', 2]);
  const open = await T.reopen_task(w.repo, EDITOR, 'a');
  assert.deepEqual(open.completions.map((c) => c.at), ['2027-06-01T10:00:00Z']);
});

// @relation(BRD-0002, scope=function)
// @relation(STO-0020, scope=function)
test('the board: dropped on itself in another column it goes there; a write that fails half-way leaves the others in their order', async () => {
  const w = await world({}, { a: 'position = 1\n', m: 'status = "doing"\n' });
  assert.equal((await T.move_task(w.repo, EDITOR, 'm', 'todo', 'm')).task.status, 'todo');
  assert.equal(order(w, 'todo'), 'am');
  // every way a neighbour can move: up, down, and from no position
  const columns = [{ a: 10, b: 10, c: 11, d: 12 }, { a: 10, b: 11, c: 12, d: 12 }, { a: 10, b: 10, c: 10, d: 10 }, { a: 5, b: null, c: null, d: null }, { a: 9007199254740989, b: 9007199254740990, c: 9007199254740991, d: null }];
  for (const column of columns) for (const before of ['a', 'b', 'c', 'd', null]) for (let stop = 1; stop < 6; stop++) {
    const bodies = { m: 'status = "doing"\n' };
    for (const k of Object.keys(column)) bodies[k] = (column[k] === null ? '' : 'position = ' + column[k] + '\n') + 'created_at = 2027-01-01T00:00:0' + 'abcd'.indexOf(k) + 'Z\n';
    const x = await world({}, bodies);
    x.storage.fail = (p, n) => n === stop;
    await T.move_task(x.repo, EDITOR, 'm', 'todo', before).catch((e) => code(stop ? 'partial' : 'write')(e));
    await x.repo.load();
    assert.equal(order(x, 'todo').replace('m', ''), 'abcd', JSON.stringify([column, before, stop, x.writes]));
    if (x.writes.length) assert.equal(x.writes[0], P('m'), 'the task moved is written first');
  }
});

// @relation(STO-0023, scope=function)
test('a link to a task whose file is not understood is said to be that, not to name nothing', async () => {
  const w = await world({}, { a: '', b: 'bogus = 1\n' });
  await w.outside(P('c'), 'not TOML');
  await w.repo.refresh();
  await assert.rejects(save(w, 'a', { links: ['task:c', 'task:nope'] }), (e) => form({ links: /./ })(e) &&
    /'task:c' names a task that can't be checked now: its file is not understood\./.test(e.errors.links[0]) && /'task:nope' names a task that does not exist\./.test(e.errors.links[1]));
  assert.deepEqual((await save(w, 'a', { links: ['task:b'] })).links, ['task:b']);
});
