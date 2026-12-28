// What a device keeps about alerts (alerts-device.js) and where (idb.js): one that decides of two that ask at once, and
// what a notification says.
// @relation(ALR-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../../app/js/alerts-device.js');
const P = require('../../app/js/domain/tasks/alerts-plan.js');
const { fakeIndexedDB } = require('./fake-idb.js');

const NOW = '2027-01-08T10:00:00Z', SINCE = '2027-01-01T00:00:00Z';
const alert = (task, at, more) => Object.assign({ key: task + '@' + at, task, title: 'T ' + task, at, due: null, due_time: null, due_at: null }, more);
// idb.js over a stand-in of IndexedDB (it reads the global when it is used)
function store() {
  const db = fakeIndexedDB();
  globalThis.indexedDB = db.indexedDB;
  return Object.assign(db, { idb: require('../../app/js/idb.js') });
}
const kept = (x) => Object.assign({ whose: 'mine', state: P.newState(SINCE) }, x);

// @relation(STO-0003, scope=function)
test('the browser\'s store: read, written, changed in one step; what fails rejects and writes nothing', async () => {
  const s = store(), { idb } = s;
  assert.equal(await idb.get('a'), undefined);
  await idb.put('a', { n: 1 });
  assert.deepEqual(await idb.get('a'), { n: 1 });
  await Promise.all(Array.from({ length: 5 }, () => idb.update('a', (v) => ({ n: v.n + 1 }))));
  assert.deepEqual(await idb.get('a'), { n: 6 }, 'five at once, none lost');
  const writes = s.writes;
  await idb.update('a', () => undefined);
  assert.equal(s.writes, writes, 'nothing to change, nothing written');
  await assert.rejects(idb.update('a', () => { throw new Error('mine'); }), /mine/);
  s.fail = 'write'; await assert.rejects(idb.put('a', 0), /full/);
  s.fail = 'open'; await assert.rejects(idb.get('a'), /refused/);
  s.fail = null; assert.deepEqual(await idb.get('a'), { n: 6 });
  s.fail = 'silent'; await assert.rejects(idb.get('a'), /did not answer/);
  delete globalThis.indexedDB; await assert.rejects(idb.get('a'), /keeps nothing/);
  const m = idb.memory();
  await m.put('a', 1); await m.update('a', (v) => v + 1); await m.update('a', () => undefined);
  assert.deepEqual([await m.get('a'), await m.get('b'), await idb.memory().get('a')], [2, undefined, undefined]);
});

test('what was kept is taken as far as it makes sense', () => {
  const fresh = { whose: 'mine', state: P.newState(NOW) };
  for (const odd of [undefined, null, 'x', 7, [], {}, { whose: 'hers', before: -1, state: 'x' }, { before: 1.5, state: {} }, { before: 525601 }, { state: { since: 4 } }]) assert.deepEqual(V.record(odd, NOW), fresh, JSON.stringify(odd));
  const whole = kept({ whose: 'all', before: null });
  assert.deepEqual(V.record(whole, NOW), whole);
  assert.deepEqual([0, 525600].map((b) => V.record({ before: b }, NOW).before), [0, 525600]);
  assert.deepEqual(V.record({ state: { since: SINCE, shown: null, snoozed: 3 } }, NOW).state, P.newState(SINCE));
});

// @relation(ALR-0004, scope=function)
test('claim: of two pages that look at once, one shows; when nothing can be shown nothing counts as shown', async () => {
  const s = store(), list = [alert('a', '2027-01-08T09:00:00Z'), alert('a', NOW), alert('b', '2027-01-09T00:00:00Z')];
  s.data.set('alerts:f', kept());
  const blind = await V.claim(s.idb, 'f', list, NOW, { can: false });
  assert.deepEqual([blind.show, blind.next, s.writes], [[], '2027-01-09T00:00:00Z', 0]);
  const two = await Promise.all([1, 2].map(() => V.claim(s.idb, 'f', list, NOW, { can: true })));
  assert.deepEqual(two.map((x) => x.show.map((a) => a.key)), [['a@' + NOW], []]);
  assert.deepEqual(Object.keys(two[1].record.state.shown).sort(), ['a@2027-01-08T09:00:00Z', 'a@' + NOW], 'the one passed over is not shown later');
  assert.equal(s.writes, 1);
  // the first time a folder is seen, nothing from before
  assert.deepEqual((await V.claim(s.idb, 'new', list, '2027-01-08T10:00:01Z', { can: true })).show, []);
  assert.equal(s.data.get('alerts:new').state.since, '2027-01-08T10:00:01Z');
});

test('claim forgets only when it is given every alert of the folder: the worker, which has not, forgets nothing', async () => {
  const s = store(), state = Object.assign(P.newState(SINCE), { shown: { 'gone@2026-12-01T00:00:00Z': SINCE }, missing: { 'gone@2026-12-01T00:00:00Z': '2026-12-02T00:00:00Z' } });
  s.data.set('alerts:f', kept({ state }));
  await V.claim(s.idb, 'f', [], NOW, { can: true });
  assert.deepEqual(s.data.get('alerts:f').state, state);
  await V.claim(s.idb, 'f', [], NOW, { can: true, all: [] });
  assert.deepEqual(s.data.get('alerts:f').state, P.newState(SINCE));
});

// @relation(ALR-0007, scope=function)
test('put off: covers the task, whatever is known of its alerts', () => {
  const list = [alert('a', '2027-01-08T08:00:00Z'), alert('a', '2027-01-08T09:00:00Z')];
  const r = V.putOff(kept(), list[1].key, '2027-01-08T10:10:00Z', NOW);
  assert.deepEqual(P.waiting(list, r.state, NOW), []);
  assert.deepEqual(P.check(list, r.state, '2027-01-08T10:10:00Z').show.map((a) => a.key), [list[1].key]);
});

// @relation(SEC-0006, scope=function)
test('the snapshot for the worker: only what is not shown yet, at most 1 000, nothing but the alerts', () => {
  const list = [alert('old', '2026-12-31T00:00:00Z'), alert('seen', '2027-01-08T08:00:00Z'), alert('done', '2027-01-08T08:00:00Z'), alert('put', '2027-01-08T08:00:00Z'), alert('due', NOW), alert('next', '2027-01-09T00:00:00Z')];
  const state = Object.assign(P.newState(SINCE), { shown: { [list[1].key]: NOW, [list[3].key]: NOW }, dismissed: { done: NOW, put: NOW }, snoozed: { [list[3].key]: '2027-01-08T11:00:00Z' } });
  const got = V.snapshot('f', list, state);
  assert.deepEqual([got.folder, got.alerts.map((a) => a.task)], ['f', ['put', 'due', 'next']]);
  assert.deepEqual(Object.keys(got), ['folder', 'alerts']);
  assert.deepEqual(Object.keys(got.alerts[0]).sort(), ['at', 'due', 'due_at', 'due_time', 'key', 'task', 'title']);
  assert.equal(V.snapshot('f', Array.from({ length: 1001 }, (_, i) => alert('t' + i, NOW)), P.newState(SINCE)).alerts.length, 1000);
});

// @relation(ALR-0008, scope=function)
test('a notification: the title as text, the due date, its buttons, one tag for each alert; more than three are one', () => {
  assert.deepEqual(V.notices([], 'f'), []);
  const [[title, o]] = V.notices([alert('a', NOW, { title: '<b>x</b>', due: '2027-01-08', due_time: '14:30' })], 'f', true);
  assert.deepEqual([title, o.body, o.tag, o.timestamp], ['<b>x</b>', 'Due Fri 8 Jan 2027, 14:30', 'tabs:f:a@' + NOW, Date.parse(NOW)]);
  assert.deepEqual(o.data, { folder: 'f', demo: true, hash: '#/tasks/a', key: 'a@' + NOW, alert: alert('a', NOW, { title: '<b>x</b>', due: '2027-01-08', due_time: '14:30' }) });
  assert.equal(o.renotify, true, 'put off and shown again, it calls again');
  assert.deepEqual(o.actions.map((a) => a.action), ['open', 'snooze']);
  assert.equal(V.notices([alert('a', NOW, { title: '' })], 'f')[0][0], '(no title)');
  const n = (k) => V.notices(Array.from({ length: k }, (_, i) => alert('t' + i, NOW)), 'f');
  assert.equal(new Set(n(3).map((x) => x[1].tag)).size, 3);
  assert.equal(n(4).length, 1);
  assert.deepEqual([n(4)[0][0], n(4)[0][1].body, n(4)[0][1].data], ['4 reminders', 'T t0\nT t1\nT t2\n…', { folder: 'f', demo: false, hash: '#/alerts', folders: [''] }]);
});

// @relation(ALR-0004, scope=function)
test('what was noted while the clock was ahead is brought back to now; a snooze to come stays', () => {
  const ahead = '2027-01-15T10:00:00Z', state = { since: ahead, shown: { a: ahead, b: SINCE }, dismissed: { a: ahead, constructor: ahead }, snoozed: { a: ahead }, missing: { a: ahead }, folders: { r: ahead, s: SINCE } };
  for (const now of [NOW, new Date(NOW)]) assert.deepEqual(V.record({ state }, now).state, { since: NOW, shown: { a: NOW, b: SINCE }, dismissed: { a: NOW, constructor: NOW }, snoozed: { a: ahead }, missing: { a: NOW }, folders: { r: NOW, s: SINCE } });
});

// @relation(ALR-0004, scope=function)
test('merge: nothing that either showed, dismissed or put off is lost; the choices kept stay unless changed here', () => {
  const mine = { whose: 'all', before: 0, state: { since: NOW, shown: { a: NOW, b: SINCE }, snoozed: { a: NOW }, dismissed: { constructor: NOW }, missing: {} } };
  const has = { whose: 'assigned', before: 10, state: { since: SINCE, shown: { a: SINCE, b: NOW, c: NOW }, snoozed: {}, dismissed: {}, missing: {} } };
  const both = V.merge(has, mine, NOW, false);
  assert.deepEqual([both.whose, both.before, both.state.since], ['assigned', 10, SINCE]);
  assert.deepEqual([both.state.shown, both.state.snoozed, both.state.dismissed], [{ a: NOW, b: NOW, c: NOW }, { a: NOW }, { constructor: NOW }]);
  assert.deepEqual([V.merge(has, mine, NOW, true).whose, V.merge(has, mine, NOW, true).before], ['all', 0]);
  assert.equal('before' in V.merge(has, { whose: 'mine', state: mine.state }, NOW, true), false);
  for (const none of [undefined, null]) assert.equal(V.merge(none, mine, NOW, false), mine);
});

// @relation(ALR-0007, scope=function)
test('the alert of a notification put off goes back to the snapshot of its folder, once', () => {
  const a = alert('a', NOW), b = alert('b', NOW), kept = { folder: 'f', alerts: [b] };
  assert.deepEqual(V.withAlert(kept, 'f', a), { folder: 'f', alerts: [a, b] });
  for (const args of [[kept, 'f', b], [kept, 'g', a], [kept, 'f', undefined], [null, 'f', a], [{ folder: 'f' }, 'f', a]]) assert.equal(V.withAlert(...args), undefined);
});

// ---- restricted folders (M9)

test('claim: a folder attached is noted with its moment, once; forgotten only when missing for 30 days', async () => {
  const s = store(), list = [alert('old', '2027-01-07T00:00:00Z', { folder: 'r' }), alert('now', NOW, { folder: 'r' }), alert('base', '2027-01-07T00:00:00Z')];
  s.data.set('alerts:f', kept());
  const got = await V.claim(s.idb, 'f', list, NOW, { can: true, all: list, folders: ['r'] });
  assert.deepEqual(got.show.map((a) => a.task), ['base', 'now'], 'nothing of the folder from before it was attached');
  assert.deepEqual(s.data.get('alerts:f').state.folders, { r: NOW });
  const at = async (now, folders) => { await V.claim(s.idb, 'f', list, now, { can: true, all: list, folders }); return s.data.get('alerts:f').state.folders; };
  assert.deepEqual(await at('2027-01-09T00:00:00Z', ['r', 's']), { r: NOW, s: '2027-01-09T00:00:00Z' });
  assert.deepEqual(await at('2027-01-10T00:00:00Z', []), { r: NOW, s: '2027-01-09T00:00:00Z' }, 'another page may have them');
  assert.deepEqual(await at('2027-02-08T00:00:00Z', ['r']), { r: NOW, s: '2027-01-09T00:00:00Z' });
  assert.deepEqual(await at('2027-02-10T00:00:00Z', ['r']), { r: NOW });
  const before = s.data.get('alerts:f');
  await V.claim(s.idb, 'f', list, '2027-02-10T00:00:00Z', { can: true });
  assert.deepEqual(s.data.get('alerts:f'), before, 'the worker, which is not told them, notes none');
});

// @relation(ALR-0004, scope=function)
test('claim: after a task called `constructor` loses its reminders, what is noted can still be saved', async () => {
  const s = store(), a = alert('constructor', NOW);
  s.data.set('alerts:f', kept());
  await V.claim(s.idb, 'f', [a], NOW, { can: true, all: [a] });
  await V.change(s.idb, 'f', NOW, (r) => { r.state = P.dismiss(r.state, 'constructor', NOW); return r; });
  await V.claim(s.idb, 'f', [], NOW, { can: true, all: [] });
  assert.equal(s.data.get('alerts:f').state.missing.constructor, NOW);
});

test('merge: a folder attached counts from the earlier moment', () => {
  const st = (folders) => Object.assign(P.newState(SINCE), { folders }), rec = (f) => ({ whose: 'mine', state: st(f) });
  assert.deepEqual(V.merge(rec({ a: NOW, b: SINCE, c: NOW }), rec({ a: SINCE, b: NOW, d: NOW }), NOW, false).state.folders, { a: SINCE, b: SINCE, c: NOW, d: NOW });
});

// @relation(SEC-0006, scope=function)
test('the snapshot goes on having the alerts of a folder that is away, in order, and none of one detached', () => {
  const a = alert('a', '2027-01-10T00:00:00Z'), r = alert('r', '2027-01-09T00:00:00Z', { folder: 'r' }), seen = alert('seen', NOW, { folder: 'r' }), g = alert('g', '2027-01-11T00:00:00Z', { folder: 'gone' });
  const state = Object.assign(P.newState(SINCE), { dismissed: { seen: NOW } }), was = { folder: 'f', alerts: [r, seen, g, null, alert('b', '2027-01-12T00:00:00Z')] };
  const got = (...x) => V.snapshot('f', [a], state, ...x).alerts.map((x) => x.task);
  assert.deepEqual(got(was, ['r']), ['r', 'a']);
  for (const none of [[was, []], [was, undefined], [null, ['r']], [undefined, ['r']], [{ folder: 'other', alerts: [r] }, ['r']], [{ folder: 'f' }, ['r']]]) assert.deepEqual(got(...none), ['a']);
  assert.deepEqual(V.snapshot('f', [alert('r', NOW)], state, was, ['r']).alerts.map((x) => x.at), [NOW], 'the copy in the base is shown meanwhile: once');
  const many = { folder: 'f', alerts: Array.from({ length: 1000 }, (_, i) => alert('m' + i, '2027-01-09T00:00:00Z', { folder: 'r' })) };
  assert.equal(V.snapshot('f', [a], state, many, ['r']).alerts.length, 1000);
});
