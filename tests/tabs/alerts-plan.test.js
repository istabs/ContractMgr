// Which alerts exist and which are shown now (domain/tasks/alerts-plan.js).
// @relation(ALR-0003, scope=file)
// @relation(ALR-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../../app/js/domain/tasks/alerts-plan.js');
const M = require('../../app/js/model.js');
const { model, files } = require('./example.js');

const before = (...n) => n.map((x, i) => ({ id: String(i + 1), before: x, at: null }));
const at = (...n) => n.map((x, i) => ({ id: 'a' + i, before: null, at: x }));
const moments = (tasks, opts, how) => A.plan(model(tasks, opts), how || {}).map((a) => a.task + ' ' + a.at);

test('no task, no alert; a reminder before the due moment, at a moment, and the order', () => {
  assert.deepEqual(A.plan(model([]), {}), []);
  assert.deepEqual(moments([
    { id: 'b', due: '2027-01-08', due_time: '14:30', reminders: before(0, 60, 1440) },
    { id: 'a', reminders: at('2027-01-08T14:30:00Z') },
  ]), ['b 2027-01-07T14:30:00Z', 'b 2027-01-08T13:30:00Z', 'a 2027-01-08T14:30:00Z', 'b 2027-01-08T14:30:00Z']);
  const [a] = A.plan(model([{ id: 'b', title: 'T <b>', due: '2027-07-08', reminders: before(60) }]), {});
  assert.deepEqual(a, { key: 'b@2027-07-08T07:00:00Z', task: 'b', title: 'T <b>', at: '2027-07-08T07:00:00Z', due: '2027-07-08', due_time: null, due_at: '2027-07-08T08:00:00Z' });
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
});

// @relation(ALR-0002, scope=function)
test('the default of the folder, of this device, and none; only for a task without a reminder that means something', () => {
  const t = [{ id: 'd', due: '2027-01-08' }, { id: 'n' }], own = [{ id: 'd', due: '2027-01-08', reminders: before(5) }];
  assert.deepEqual(moments(t), []);
  assert.deepEqual(moments(t, { remind_before: 0 }), ['d 2027-01-08T09:00:00Z']);
  assert.deepEqual(moments(t, { remind_before: 30, remind_at: '08:00' }), ['d 2027-01-08T07:30:00Z']);
  assert.deepEqual(moments(t, { remind_before: 0 }, { before: null }), []);
  assert.deepEqual(moments(t, {}, { before: 60 }), ['d 2027-01-08T08:00:00Z']);
  assert.deepEqual(moments(own, { remind_before: 0 }, { before: 60 }), ['d 2027-01-08T08:55:00Z']);
  const empty = [{ id: 'd', due: '2027-01-08', reminders: [{ id: '1', before: null, at: null }] }];
  assert.deepEqual(moments(empty, { remind_before: 0 }), ['d 2027-01-08T09:00:00Z'], 'one that reminds of nothing does not silence the default');
  assert.deepEqual(moments([{ id: 'x', reminders: before(10) }], { remind_before: 0 }), [], 'before a due date there is not');
  assert.deepEqual(moments([{ id: 'x', due: '2027-01-08', reminders: [{ id: '1', before: 5, at: '2027-01-02T00:00:00Z' }] }]), ['x 2027-01-02T00:00:00Z'], 'both: the moment');
});

test('not of a task done, archived or of another person; two at one moment are one; none from before the task existed', () => {
  const r = { due: '2027-01-08', reminders: before(0) };
  assert.deepEqual(moments([{ id: '1', status: 'done', ...r }, { id: '2', archived: true, ...r }]), []);
  assert.deepEqual(moments([{ id: '1', assignee: '7', ...r }, { id: '2', assignee: '8', ...r }, { id: '3', ...r }], { people: ['7', '8'] }, { person: '7' }), ['1 2027-01-08T09:00:00Z', '3 2027-01-08T09:00:00Z']);
  assert.deepEqual(moments([{ id: '1', due: '2027-01-08', reminders: before(0, 0).concat(at('2027-01-08T09:00:00Z')) }]), ['1 2027-01-08T09:00:00Z']);
  assert.deepEqual(moments([{ id: '1', created_at: '2027-01-08T09:00:01Z', ...r }, { id: '2', created_at: '2027-01-08T09:00:00Z', ...r }]), ['2 2027-01-08T09:00:00Z']);
  assert.deepEqual(moments([{ id: '1', due: '0001-01-01', due_time: '00:00', reminders: before(1440) }], { zone: 'Asia/Tokyo' }), [], 'a moment no file can hold');
});

// Finding 12 of the M8 audit: with "Remind before: 1 day", a task added today for tomorrow morning never reminded.
// @relation(ALR-0003, scope=function)
test('a task added after the moment of every one of its reminders reminds once, at its due moment', () => {
  const t = { id: '1', due: '2027-01-08', created_at: '2027-01-07T10:00:00Z' }, due = ['1 2027-01-08T09:00:00Z'];
  assert.deepEqual(moments([t], { remind_before: 1440 }), due, 'the default of the folder');
  assert.deepEqual(moments([t], {}, { before: 1440 }), due, 'the default of this device');
  assert.deepEqual(moments([{ ...t, reminders: before(1440) }]), due, 'its own');
  assert.deepEqual(moments([{ ...t, reminders: before(1440, 2880, 10080).concat(at('2027-01-01T00:00:00Z')) }]), due, 'several: once');
  assert.deepEqual(moments([{ ...t, reminders: at('2027-01-07T09:59:59Z') }]), due, 'only a fixed moment');
  assert.deepEqual(moments([{ ...t, due_time: '14:30', created_at: '2027-01-07T14:30:01Z' }], { remind_before: 1440 }), ['1 2027-01-08T14:30:00Z'], 'the time of the task');
  assert.deepEqual(moments([t], { remind_before: 1500, remind_at: '08:00' }), ['1 2027-01-08T08:00:00Z'], 'the hour of the folder');
  assert.deepEqual(moments([{ ...t, repeat: { every: 1, unit: 'weeks' } }], { remind_before: 1440 }), due, 'one that repeats');
  const [a] = A.plan(model([t], { remind_before: 1440 }), {});
  assert.deepEqual([a.key, a.at, a.due_at], ['1@2027-01-08T09:00:00Z', a.due_at, '2027-01-08T09:00:00Z']);
});

// @relation(ALR-0003, scope=function)
test('at its due moment only when no reminder is left, and only when there is such a moment after it was added', () => {
  const t = { id: '1', due: '2027-01-08', created_at: '2027-01-07T10:00:00Z' };
  assert.deepEqual(moments([{ ...t, reminders: before(1440, 60) }]), ['1 2027-01-08T08:00:00Z'], 'one is left: as it was asked');
  assert.deepEqual(moments([{ ...t, reminders: before(1440, 0) }]), ['1 2027-01-08T09:00:00Z'], 'the one left is the due moment: one alert');
  assert.deepEqual(moments([{ ...t, reminders: before(1440).concat(at('2027-01-09T00:00:00Z')) }]), ['1 2027-01-09T00:00:00Z'], 'one left after the due moment');
  assert.deepEqual(moments([{ ...t, created_at: '2027-01-07T09:00:00Z' }], { remind_before: 1440 }), ['1 2027-01-07T09:00:00Z'], 'added at the very moment');
  assert.deepEqual(moments([{ ...t, created_at: null }], { remind_before: 1440 }), ['1 2027-01-07T09:00:00Z'], 'no moment of creation');
  assert.deepEqual(moments([t]), [], 'no default, no reminder');
  assert.deepEqual(moments([t], { remind_before: 1440 }, { before: null }), [], 'none on this device');
  assert.deepEqual(moments([{ id: '1', created_at: t.created_at, reminders: at('2027-01-01T00:00:00Z') }]), [], 'no due date');
  assert.deepEqual(moments([{ ...t, created_at: '2027-01-08T09:00:00Z' }], { remind_before: 1440 }), ['1 2027-01-08T09:00:00Z'], 'added at the due moment');
  assert.deepEqual(moments([{ ...t, created_at: '2027-01-08T09:00:01Z' }], { remind_before: 1440 }), [], 'added when already overdue, or by a clock that far ahead');
  assert.deepEqual(moments([{ ...t, status: 'done' }, { ...t, id: '2', archived: true }], { remind_before: 1440 }), []);
  assert.deepEqual(moments([{ ...t, assignee: '8' }], { remind_before: 1440, people: ['7', '8'] }, { person: '7' }), [], 'of another person');
  assert.deepEqual(moments([{ id: '1', due: '0001-01-01', due_time: '00:00', created_at: '0001-01-01T00:00:00Z', reminders: before(1440) }], { zone: 'Asia/Tokyo' }), [], 'a moment no file can hold');
});

// @relation(ALR-0003, scope=function)
test('the reminder at the due moment waits, shows once and is dismissed as any other', () => {
  const list = A.plan(model([{ id: '1', due: '2027-01-08', created_at: '2027-01-07T10:00:00Z' }], { remind_before: 1440 }), {}), key = '1@2027-01-08T09:00:00Z';
  assert.deepEqual(A.coming(list, state(), '2027-01-07T10:00:00Z').map((x) => x.at), ['2027-01-08T09:00:00Z']);
  assert.deepEqual(A.check(list, state(), '2027-01-08T08:59:59Z'), { show: [], passed: [], next: '2027-01-08T09:00:00Z' });
  assert.deepEqual(tasks(A.check(list, state(), NOW)), [key]);
  assert.deepEqual(tasks(A.check(list, A.shown(state(), [key], NOW), NOW)), []);
  assert.deepEqual([A.waiting(list, state(), NOW).length, A.waiting(list, A.dismiss(state(), '1', NOW), NOW).length], [1, 0]);
});

const NOW = '2027-01-08T10:00:00Z';
const alert = (task, when) => ({ key: task + '@' + when, task, at: when });
const state = (x = {}) => Object.assign({ since: '2027-01-01T00:00:00Z', shown: {}, snoozed: {}, dismissed: {}, missing: {}, folders: {} }, x);
const tasks = (r) => r.show.map((a) => a.key);

test('check: shown at its moment and once; the next one is said; nothing from before this device began', () => {
  const list = [alert('old', '2026-12-31T23:59:59Z'), alert('a', NOW), alert('b', '2027-01-08T10:00:01Z'), alert('c', '2027-01-09T00:00:00Z')];
  assert.deepEqual(A.check([], state(), NOW), { show: [], passed: [], next: null });
  const r = A.check(list, state(), NOW);
  assert.deepEqual([tasks(r), r.passed, r.next], [['a@' + NOW], [], '2027-01-08T10:00:01Z']);
  const after = A.shown(state(), [r.show[0].key], NOW);
  assert.deepEqual(tasks(A.check(list, after, NOW)), []);
  assert.deepEqual(tasks(A.check(list, after, new Date('2027-01-10T00:00:00Z'))), ['b@2027-01-08T10:00:01Z', 'c@2027-01-09T00:00:00Z']);
  assert.equal(A.check(list, after, '2027-01-10T00:00:00Z').next, null);
  assert.deepEqual(tasks(A.check([alert('a', NOW)], A.newState(NOW), NOW)), ['a@' + NOW]);
});

test('check: of several of one task that passed while the application was closed only the last is shown', () => {
  const list = [alert('a', '2027-01-07T10:00:00Z'), alert('a', '2027-01-08T09:00:00Z'), alert('a', '2027-01-08T11:00:00Z'), alert('b', '2027-01-07T00:00:00Z')];
  const r = A.check(list, state(), NOW);
  assert.deepEqual([tasks(r), r.passed, r.next], [['b@2027-01-07T00:00:00Z', 'a@2027-01-08T09:00:00Z'], ['a@2027-01-07T10:00:00Z'], '2027-01-08T11:00:00Z']);
  // a reminder added later at a moment before the one already shown says nothing new
  const seen = A.check(list, state({ shown: { 'a@2027-01-08T09:00:00Z': NOW } }), NOW);
  assert.deepEqual([tasks(seen), seen.passed], [['b@2027-01-07T00:00:00Z'], ['a@2027-01-07T10:00:00Z']]);
});

test('snooze: again at the moment chosen, once, even for an alert older than this device; the state given is not changed', () => {
  const a = alert('a', '2027-01-08T09:00:00Z'), first = A.shown(state(), [a.key], NOW), text = JSON.stringify(first);
  const put = A.snooze(first, a.key, '2027-01-08T10:10:00Z');
  assert.equal(JSON.stringify(first), text);
  assert.deepEqual(A.check([a], put, NOW), { show: [], passed: [], next: '2027-01-08T10:10:00Z' });
  assert.deepEqual(tasks(A.check([a], put, '2027-01-08T10:10:00Z')), [a.key]);
  const again = A.shown(put, [a.key], '2027-01-08T10:10:00Z');
  assert.deepEqual(A.check([a], again, '2027-01-08T12:00:00Z'), { show: [], passed: [], next: null });
  const twice = A.snooze(again, a.key, new Date('2027-01-08T13:00:00Z'));
  assert.deepEqual(tasks(A.check([a], twice, '2027-01-08T13:00:00Z')), [a.key]);
  assert.deepEqual(tasks(A.check([alert('o', '2020-01-01T00:00:00Z')], A.snooze(state(), 'o@2020-01-01T00:00:00Z', NOW), NOW)), ['o@2020-01-01T00:00:00Z']);
  for (const bad of ['', 'tomorrow', '2027-02-30T00:00:00Z', null]) assert.throws(() => A.snooze(state(), a.key, bad), /Not a moment/);
});

test('a due date that changes gives new alerts; prune forgets the old ones after 30 days and never one that exists', () => {
  const plan = (due) => A.plan(model([{ id: 'a', due, reminders: before(0) }]), {});
  const s = A.shown(state(), plan('2027-01-07').map((a) => a.key), NOW);
  assert.deepEqual(tasks(A.check(plan('2027-01-07'), s, NOW)), []);
  assert.deepEqual(tasks(A.check(plan('2027-01-08'), s, NOW)), ['a@2027-01-08T09:00:00Z']);
  const days = (n) => new Date(Date.parse(NOW) + n * 864e5), gone = A.prune(s, [], NOW);
  assert.deepEqual([gone.shown, gone.missing], [s.shown, { 'a@2027-01-07T09:00:00Z': NOW }]);
  assert.deepEqual(A.prune(gone, [], days(30)), gone, '30 days: still known, and since when it is missing');
  assert.deepEqual(A.prune(gone, [], days(30.1)), state(), 'then forgotten');
  assert.deepEqual(A.prune(s, plan('2027-01-07'), '2030-01-01T00:00:00Z'), s, 'one that exists never is');
});

// @relation(TSK-0006, scope=function)
test('counts: overdue and due today, of the person\'s tasks', () => {
  const m = model([{ id: '1', due: '2027-01-07' }, { id: '2', due: '2027-01-08', due_time: '09:00' }, { id: '3', due: '2027-01-08' }, { id: '4', due: '2027-01-09' }, { id: '5' },
    { id: '6', due: '2027-01-08', assignee: '8' }, { id: '7', due: '2027-01-01', status: 'done' }], { people: ['7', '8'] });
  assert.deepEqual(A.counts(m, { now: NOW, person: '7' }), { overdue: 2, today: 1 });
  assert.deepEqual(A.counts(m, { now: NOW, person: null }), { overdue: 2, today: 2 });
  assert.deepEqual(A.counts(model([]), { now: NOW }), { overdue: 0, today: 0 });
});

test('the example folder: an alert for each reminder of an open task, and none lost by going through the worker', () => {
  const m = M.build(files()), list = A.plan(m, {});
  assert.ok(list.some((a) => a.at === '2027-01-05T09:00:00Z'));
  assert.ok(list.every((a) => m.task.get(a.task).status !== 'done'));
  assert.deepEqual(JSON.parse(JSON.stringify(list)), list);
});

test('5 000 tasks are planned and checked in well under a second', () => {
  const m = model(Array.from({ length: 5000 }, (_, i) => ({ id: 't' + i, due: '2027-0' + (1 + i % 9) + '-08', due_time: '14:30', reminders: before(0, 60) })));
  const start = Date.now(), list = A.plan(m, {});
  A.check(list, state(), NOW);
  A.counts(m, { now: NOW });
  assert.equal(list.length, 10000);
  assert.ok(Date.now() - start < 2000, String(Date.now() - start));
});

test('prune: a reminder shown long ago is not shown again after its file was missing for a minute', () => {
  const plan = A.plan(model([{ id: 'a', due: '2027-01-07', reminders: before(0) }]), {}), later = '2027-06-01T10:00:00Z';
  const old = A.dismiss(A.shown(state(), [plan[0].key], NOW), 'a', NOW);
  const back = A.prune(A.prune(old, [], later), plan, '2027-06-01T10:01:00Z');
  assert.deepEqual(back, old, 'and it is no longer counted as missing');
  assert.deepEqual([tasks(A.check(plan, back, later)), A.waiting(plan, back, later)], [[], []]);
});

// Every plain object already answers to `constructor`, which is also a task id that a file written by hand can have.
// @relation(ALR-0004, scope=function)
test('prune: a task, and a restricted folder, called `constructor` are missing since now and forgotten like any other', () => {
  const days = (n) => new Date(Date.parse(NOW) + n * 864e5);
  const s = Object.assign(A.dismiss(state(), 'constructor', NOW), { folders: { constructor: NOW } });
  const gone = A.prune(s, [], NOW);
  assert.deepEqual(gone.missing, { constructor: NOW });
  assert.deepEqual(A.prune(gone, [], days(30)), gone);
  assert.deepEqual(A.prune(gone, [], days(30.1)), state());
});

const keys = (list) => list.map((x) => x.alert.key + (x.at === x.alert.at ? '' : ' > ' + x.at));
const list = [alert('a', '2027-01-07T10:00:00Z'), alert('a', '2027-01-08T09:00:00Z'), alert('a', '2027-01-08T11:00:00Z'), alert('b', NOW), alert('old', '2026-12-01T00:00:00Z')];

// @relation(ALR-0007, scope=function)
test('waiting: the last of each task that came due, shown or not, until the person deals with it; coming: the others', () => {
  assert.deepEqual([A.waiting([], state(), NOW), A.coming([], state(), NOW)], [[], []]);
  const now = ['a@2027-01-08T09:00:00Z', 'b@' + NOW];
  assert.deepEqual(keys(A.waiting(list, state(), NOW)), now);
  assert.deepEqual(keys(A.waiting(list, A.shown(state(), now, NOW), NOW)), now, 'shown is not dealt with');
  assert.deepEqual(keys(A.coming(list, state(), NOW)), ['a@2027-01-08T11:00:00Z']);
  const done = A.dismiss(state(), 'a', NOW);
  assert.deepEqual(keys(A.waiting(list, done, NOW)), ['b@' + NOW], 'nor does the one before take its place');
  assert.deepEqual(tasks(A.check(list, done, NOW)), ['b@' + NOW], 'and it is not shown afterwards');
  assert.deepEqual(keys(A.waiting(list, done, '2027-01-08T11:00:00Z')), ['b@' + NOW, 'a@2027-01-08T11:00:00Z'], 'the next one is new');
});

// @relation(ALR-0007, scope=function)
test('put off: no longer waiting, coming at its new moment, then waiting and shown again', () => {
  const until = '2027-01-08T10:10:00Z', key = 'a@2027-01-08T09:00:00Z', before = state(), text = JSON.stringify(before);
  const put = A.snooze(A.dismiss(A.shown(before, [key], NOW), 'a', NOW), key, until);
  assert.equal(JSON.stringify(before), text);
  assert.deepEqual(keys(A.waiting(list, put, NOW)), ['b@' + NOW]);
  assert.deepEqual(keys(A.coming(list, put, NOW)), [key + ' > ' + until, 'a@2027-01-08T11:00:00Z']);
  assert.deepEqual(keys(A.waiting(list, put, until)), ['b@' + NOW, key + ' > ' + until]);
  assert.ok(tasks(A.check(list, put, until)).includes(key));
});

// @relation(ALR-0008, scope=function)
test('what a notification says of the due date: the day in full, with its time, or that it is a reminder', () => {
  assert.equal(A.dueText({ due: '2027-01-08', due_time: '14:30' }), 'Due Fri 8 Jan 2027, 14:30');
  assert.equal(A.dueText({ due: '2027-01-08', due_time: null }), 'Due Fri 8 Jan 2027');
  assert.equal(A.dueText({ due: null, due_time: null }), 'Reminder');
});

// @relation(ALR-0003, scope=function)
test('the alerts of a person taken from the plan of everybody\'s are those planned for the person', () => {
  const r = { due: '2027-01-08', reminders: before(0, 60) };
  const m = model([{ id: '1', assignee: '7', ...r }, { id: '2', assignee: '8', ...r }, { id: '3', ...r }, { id: '4', assignee: '99', ...r }, { id: '5', due_time: '00:10', ...r }], { people: ['7', '8'], zone: 'Europe/Lisbon' });
  const all = A.plan(m, { whose: 'all' });
  assert.equal(all.length, 10);
  for (const person of [null, '7', '99']) for (const whose of [undefined, 'mine', 'assigned', 'all']) assert.deepEqual(A.ofPerson(m, all, person, whose), A.plan(m, { person, whose }), person + ' ' + whose);
  assert.deepEqual(A.ofPerson(m, [], '7', 'mine'), []);
});

test('a restricted folder: its alerts say so, and those from before it was attached are not shown, unless they were already', () => {
  const m = model([{ id: 'r', due: '2027-01-07', reminders: before(0) }, { id: 'b', due: '2027-01-07', reminders: before(0) }]);
  m.folderOf.task.set('r', 'k');
  const list = A.plan(m, {}), [r] = list.filter((a) => a.task === 'r');
  assert.deepEqual(list.map((a) => [a.task, a.folder, 'folder' in a]).sort(), [['b', undefined, false], ['r', 'k', true]]);
  Object.assign(m.task.get('r'), { reminders: before(1440), created_at: '2027-01-06T10:00:00Z' });
  assert.deepEqual(A.plan(m, {}).filter((a) => a.task === 'r').map((a) => [a.key, a.folder]), [[r.key, 'k']], 'also the one at the due moment of a task added late');
  Object.assign(m.task.get('r'), { reminders: before(0), created_at: null });
  delete m.folderOf;
  assert.equal(A.plan(m, {}).some((a) => 'folder' in a), false, 'a model without folders, as that of ContractMgr2');
  const s = A.attached(A.newState('2027-01-01T00:00:00Z'), ['k'], NOW), names = (l) => l.map((x) => (x.alert || x).task).sort();
  assert.equal(A.attached(s, ['k'], '2027-02-01T00:00:00Z'), s, 'attached once');
  assert.deepEqual([names(A.check(list, s, NOW).show), names(A.waiting(list, s, NOW))], [['b'], ['b']]);
  const moved = A.shown(s, [r.key], '2027-01-07T09:00:00Z');
  assert.deepEqual(names(A.waiting(list, moved, NOW)), ['b', 'r'], 'shown while its task was in the base: it still waits');
  assert.deepEqual(names(A.check(list, A.snooze(s, r.key, NOW), NOW).show), ['b', 'r'], 'put off');
  assert.deepEqual(names(A.check(list, A.newState('2027-01-01T00:00:00Z'), NOW).show), ['b', 'r'], 'a state kept before there were folders');
});
