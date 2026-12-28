// Alerts while the application is open (alerts.js), over a stand-in of the window, the worker's registration and the
// clock, with the real planner and tasks of the model.
// @relation(ALR-0008, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../../app/js/alerts.js');
const { fakeIndexedDB } = require('./fake-idb.js');
const { model } = require('./example.js');

const tick = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
const START = '2027-01-08T10:00:00Z';
const later = (s) => new Date(Date.parse(START) + s * 1000).toISOString().slice(0, 19) + 'Z';
const task = (id, s, more) => Object.assign({ id, title: 'T ' + id, reminders: [{ id: '1', before: null, at: later(s) }] }, more);

// `opts`: {permission, worker: false, badge: false, periodic, protocol, demo, tasks, people, db}
async function world(opts = {}) {
  const w = { said: [], opened: [], changed: [], shown: [], tags: [], badges: [], minutes: 0, errors: [], files: [], clock: START, timers: new Map(), visible: true, focused: true, notices: [], person: null };
  w.db = opts.db || fakeIndexedDB();
  globalThis.indexedDB = w.db.indexedDB;
  let n = 0;
  const listeners = {};
  const reg = {
    showNotification: async (title, o) => {
      if (w.refuse) throw new TypeError('no permission');
      w.shown.push(title); w.notices = w.notices.filter((x) => x.tag !== o.tag);
      const it = { title, tag: o.tag, data: o.data, close: () => { w.notices = w.notices.filter((x) => x !== it); } };
      w.notices.push(it);
    },
    getNotifications: async () => w.notices.slice()
  };
  if (opts.periodic) reg.periodicSync = { register: async (tag, o) => { if (opts.periodic === 'no') throw new Error('not installed'); w.tags.push([tag, o.minInterval]); } };
  const root = {
    document: { get visibilityState() { return w.visible ? 'visible' : 'hidden'; }, hasFocus: () => w.focused, createElement: () => ({ click() { w.files.push([this.download, this.href]); } }) },
    navigator: {}, location: { protocol: opts.protocol || 'https:' }, console: { error: (e) => w.errors.push(e) },
    setTimeout: (fn, ms) => { w.timers.set(++n, [fn, ms]); return n; }, clearTimeout: (id) => w.timers.delete(id),
    Notification: { permission: opts.permission || 'granted', requestPermission: async () => { root.Notification.permission = w.answer; return w.answer; } },
    URL: { createObjectURL: (b) => 'blob:' + b.parts.join(''), revokeObjectURL: () => {} }, Blob: class { constructor(parts, o) { this.parts = parts; this.type = o.type; } }
  };
  if (opts.badge !== false) Object.assign(root.navigator, { setAppBadge: async (x) => { w.badges.push(x); throw new Error('not installed'); }, clearAppBadge: async () => { w.badges.push(0); } });
  if (opts.worker !== false) root.navigator.serviceWorker = { ready: Promise.resolve(reg), addEventListener: (t, fn) => { listeners[t] = fn; } };
  w.repo = { model: model(opts.tasks || [], { people: opts.people || [] }) };
  w.set = (tasks) => { w.repo.model = model(tasks, { people: opts.people || [] }); };
  w.root = root;
  w.a = A.create({ root, now: () => w.clock, say: (text, tag, links, choose, button) => w.said.push([text, tag, button]), open: (h) => w.opened.push(h), changed: (k) => w.changed.push(k), minute: () => { w.minutes++; }, follow: async () => { if (w.follow) await w.follow(); } });
  w.folder = { repo: w.repo, key: 'f', demo: !!opts.demo, person: () => w.person };
  w.at = async (s) => { w.clock = later(s); };
  w.fire = async () => { const all = [...w.timers.values()]; w.timers.clear(); all.forEach(([fn]) => fn()); await tick(); };
  w.delay = () => [...w.timers.values()].map((t) => t[1]);
  w.tell = async (data, ports) => { listeners.message({ data, ports }); await tick(); };
  w.look = async () => { await w.a.look(); await tick(); };
  if (opts.open !== false) { await w.a.open(w.folder); await tick(); }
  return w;
}
const texts = (w) => w.said.map((x) => x[0]);

test('its moment comes: the clock is set for it, and a person looking at the page gets a toast that opens the task', async () => {
  const w = await world({ tasks: [task('a', 30, { due: '2027-01-08', due_time: '12:00' })] });
  assert.deepEqual([w.said, w.delay(), w.changed.at(-1)], [[], [30000], 0]);
  await w.at(30); await w.fire();
  assert.deepEqual([texts(w), w.shown, w.changed.at(-1), w.minutes], [['Reminder: T a · Due Fri 8 Jan 2027, 12:00'], [], 1, 1]);
  assert.deepEqual([w.said[0][1], w.said[0][2].label], ['info', 'Open']);
  w.said[0][2].run();
  assert.deepEqual(w.opened, ['#/tasks/a']);
  await w.fire(); await w.look();
  assert.equal(w.said.length, 1, 'once');
  assert.deepEqual(w.delay(), [60000], 'nothing to wait for: again in a minute');
});

test('the clock is never set for more than a minute, nor for less than now; one clock at a time', async () => {
  const w = await world({ tasks: [task('a', 86400 * 40)] });
  assert.deepEqual(w.delay(), [60000]);
  await w.look(); await w.look();
  assert.equal(w.delay().length, 1);
});

test('not looked at: a notification; in a window behind another or hidden; a toast where none is allowed; and it waits when nobody would see it', async () => {
  for (const [visible, focused, permission, want] of [[true, false, 'granted', 'system'], [false, false, 'granted', 'system'], [true, false, 'default', 'toast'], [true, true, 'denied', 'toast'], [false, false, 'denied', 'none'], [false, false, 'default', 'none']]) {
    const w = await world({ tasks: [task('a', 5)], permission }), what = JSON.stringify([visible, focused, permission]);
    Object.assign(w, { visible, focused }); await w.at(5); await w.fire();
    assert.deepEqual([w.said.length, w.shown.length], want === 'system' ? [0, 1] : want === 'toast' ? [1, 0] : [0, 0], what);
    assert.equal(w.changed.at(-1), 1, 'the bell and the title say it: ' + what);
    Object.assign(w, { visible: true, focused: true }); await w.look();
    assert.equal(w.said.length + w.shown.length, 1, 'once seen: ' + what);
  }
});

test('no worker, a file:// page or a browser without notifications: in the page, no error', async () => {
  for (const o of [{ worker: false }, { protocol: 'file:' }]) {
    const w = await world(Object.assign({ tasks: [task('a', 5)] }, o));
    assert.equal(w.a.view().permission, 'none');
    assert.equal(await w.a.ask(), 'none');
    w.focused = false; await w.at(5); await w.fire();
    assert.deepEqual([w.said.length, w.shown.length, w.errors], [1, 0, []]);
  }
});

test('a notification refused after all is a toast; more than three at once are one, in either way', async () => {
  const w = await world({ tasks: [task('a', 5)] });
  w.focused = false; w.refuse = true; await w.at(5); await w.fire();
  assert.deepEqual(texts(w), ['Reminder: T a']);
  for (const focused of [true, false]) {
    const m = await world({ tasks: ['a', 'b', 'c', 'd'].map((id) => task(id, 5)) });
    m.focused = focused; await m.at(5); await m.fire();
    assert.deepEqual(focused ? texts(m) : m.shown, [focused ? '4 reminders came due.' : '4 reminders']);
    if (focused) { m.said[0][2].run(); assert.deepEqual(m.opened, ['#/alerts']); }
  }
});

// @relation(ALR-0004, scope=function)
test('two pages of a folder: one shows it, both count it; a change in one is known to the other at its next look', async () => {
  const tasks = [task('a', 5)], people = ['7', '8'], one = await world({ tasks, people }), two = await world({ tasks, people, db: one.db });
  await one.at(5); await two.at(5);
  await Promise.all([one.fire(), two.fire()]);
  assert.equal(one.said.length + two.said.length, 1);
  assert.deepEqual([one.changed.at(-1), two.changed.at(-1)], [1, 1]);
  await one.a.dismiss(['a']); await two.look();
  assert.equal(two.changed.at(-1), 0);
  one.person = two.person = '7';
  for (const w of [one, two]) { w.set([task('a', 5), task('b', 5, { assignee: '8' })]); await w.look(); }
  await one.a.choose('all', null); await two.look();
  assert.deepEqual(two.a.view().waiting.map((x) => x.alert.task), ['b'], 'chosen in one, the other looks again with it at once');
  assert.deepEqual([two.a.view().whose, two.a.view().before], ['all', null]);
});

// @relation(ALR-0007, scope=function)
test('dismiss and put off: no longer waiting, the notification closed; put off, shown again at its moment', async () => {
  const w = await world({ tasks: [task('a', 5), task('b', 5)] });
  w.focused = false; await w.at(5); await w.fire();
  assert.equal(w.notices.length, 2);
  const [a, b] = w.a.view().waiting.map((x) => x.alert.key);
  await w.a.snooze(a, later(605)); await tick();
  assert.deepEqual([w.changed.at(-1), w.notices.map((n) => n.data.key), w.a.view().coming.map((x) => x.at)], [1, [b], [later(605)]]);
  await w.a.dismiss(['b']); await tick();
  assert.deepEqual([w.changed.at(-1), w.notices], [0, []]);
  await w.at(605); await w.fire();
  assert.deepEqual(w.shown, ['T a', 'T b', 'T a']);
});

test('a task completed, moved to later or given to another: it no longer waits and its notification closes; another folder\'s and the test stay', async () => {
  const w = await world({ tasks: [task('a', 5)], people: ['7', '8'] });
  w.focused = false; w.person = '7'; await w.at(5); await w.fire();
  await w.a.test();
  let wrong = 0;
  w.notices.push({ data: { folder: 'other', key: 'a@x' }, close: () => wrong++ }, { data: null, close: () => wrong++ });
  for (const more of [{ status: 'done' }, { assignee: '8' }, { reminders: [] }]) {
    w.set([task('a', 5)]); await w.look(); assert.equal(w.changed.at(-1), 1);
    w.set([task('a', 5, more)]); await w.look(); assert.equal(w.changed.at(-1), 0, JSON.stringify(more));
  }
  assert.deepEqual(w.notices.map((n) => n.data && n.data.folder), ['f', 'other', null], 'the test notification is not of a task');
  assert.equal(wrong, 0);
});

// @relation(ALR-0009, scope=function)
test('the number on the icon: overdue and due today, set when it changes, gone when the folder is closed; not of the demonstration', async () => {
  const tasks = [{ id: 'a', due: '2027-01-07' }, { id: 'b', due: '2027-01-08' }, { id: 'c', due: '2027-01-08', assignee: '8' }];
  const w = await world({ tasks, people: ['7', '8'] });
  await w.look();
  assert.deepEqual(w.badges, [3]);
  w.person = '7'; await w.look(); assert.deepEqual(w.badges, [3, 2]);
  await w.a.choose('all'); assert.deepEqual(w.badges, [3, 2, 3]);
  w.a.close(); assert.deepEqual([w.badges.at(-1), w.changed.at(-1), w.delay()], [0, 0, []]);
  const d = await world({ tasks, demo: true });
  d.a.close(); assert.deepEqual(d.badges, []);
  assert.deepEqual((await world({ tasks, badge: false })).errors, []);
});

// @relation(ALR-0010, scope=function)
// @relation(SEC-0006, scope=function)
test('for the worker: what is not shown yet, only where notifications are allowed, never the demonstration', async () => {
  const tasks = [task('a', 5), task('b', 90)], w = await world({ tasks, periodic: true });
  assert.deepEqual(w.db.data.get('alerts').alerts.map((x) => x.task), ['a', 'b']);
  assert.deepEqual([w.tags[0], w.a.view().periodic], [['tabs-alerts', 3600000], true]);
  await w.at(5); await w.fire();
  assert.deepEqual(w.db.data.get('alerts').alerts.map((x) => x.task), ['b']);
  const writes = w.db.writes; await w.look(); assert.equal(w.db.writes, writes, 'nothing new, nothing written');
  w.root.Notification.permission = 'denied'; await w.look();
  assert.equal(w.db.data.get('alerts'), null, 'no longer allowed: the titles go');
  const d = await world({ tasks, demo: true, periodic: true });
  assert.deepEqual([[...d.db.data.keys()], d.tags], [[], []]);
  assert.equal((await world({ tasks, periodic: 'no' })).a.view().periodic, false);
});

test('allowed when the person presses the button, then what waited is shown to who is not looking', async () => {
  const w = await world({ tasks: [task('a', 5)], permission: 'default', periodic: true });
  assert.deepEqual([w.a.view().permission, w.tags], ['default', []]);
  w.visible = w.focused = false; await w.at(5); await w.fire(); assert.equal(w.shown.length, 0);
  w.answer = 'granted'; assert.equal(await w.a.ask(), 'granted');
  assert.deepEqual([w.shown, w.tags.length], [['T a'], 1]);
  assert.ok(w.changed.length > 2, 'the page says so');
  const no = await world({ permission: 'default' }); no.answer = 'denied'; assert.equal(await no.a.ask(), 'denied');
});

test('the browser keeps nothing: this page remembers, shows once and goes on', async () => {
  for (const fail of ['open', 'write']) {
    const w = await world({ tasks: [task('a', 5)] });
    w.db.fail = fail; await w.at(5); await w.fire(); await w.fire();
    assert.deepEqual([texts(w), w.errors, w.delay().length], [['Reminder: T a'], [], 1], fail);
    w.db.fail = fail; await w.a.dismiss(['a']); assert.equal(w.changed.at(-1), 0);
    const x = await world({ tasks: [task('a', 5)] });
    x.db.fail = fail; await x.a.choose('all', 0); assert.equal(x.a.view().whose, 'all');
  }
});

test('an error in one look is said, and the next minute looks again', async () => {
  const w = await world({ tasks: [task('a', 5)] });
  const good = w.repo.model; w.repo.model = {}; await w.at(5); await w.fire();
  assert.deepEqual([w.errors.length, w.delay()], [1, [60000]]);
  w.repo.model = good; await w.fire();
  assert.deepEqual(texts(w), ['Reminder: T a']);
});

test('what the worker asks: which folder is open, to open a page of the application, to put off; anything else is nothing', async () => {
  const w = await world({ tasks: [task('a', 5)], open: false }), got = [], port = [{ postMessage: (x) => got.push(x) }];
  await w.tell({ tabs: 'which', folder: 'f' }, port);
  await w.a.open(w.folder);
  await w.tell({ tabs: 'which', folder: 'f' }, port); await w.tell({ tabs: 'which', folder: 'g' }, port); await w.tell({ tabs: 'which', folder: 'f' }, []);
  assert.deepEqual(got, ['none', 'here', 'other']);
  await w.tell({ tabs: 'open', hash: '#/tasks/a' });
  for (const odd of [{ tabs: 'open', hash: 'https://example.org/' }, { tabs: 'open', hash: 5 }, { tabs: 'open' }, 'open', null, { tabs: 'snooze' }]) await w.tell(odd);
  assert.deepEqual(w.opened, ['#/tasks/a']);
  await w.at(5); await w.fire(); assert.equal(w.changed.at(-1), 1);
  await w.tell({ tabs: 'snooze', key: 'a@' + later(5) });
  assert.deepEqual([w.changed.at(-1), w.a.view().coming.map((x) => x.at)], [0, [later(605)]]);
});

test('no folder open: nothing is done and nothing fails; another folder opened meanwhile is not mixed with the first', async () => {
  const w = await world({ open: false });
  await w.look(); await w.a.dismiss(['a']); await w.a.snooze('a@x', later(5));
  assert.deepEqual([w.a.view().waiting, w.db.data.size, w.errors], [[], 0, []]);
  const first = w.a.open(Object.assign({}, w.folder, { key: 'one', repo: { model: model([task('x', -5)]) } }));
  await Promise.all([first, w.a.open(Object.assign({}, w.folder, { key: 'two', repo: { model: model([task('y', 5)]) } }))]); await tick();
  assert.deepEqual(w.a.view().coming.map((x) => x.alert.task), ['y']);
  assert.equal(w.delay().length, 1);
});

// @relation(ALR-0011, scope=function)
test('a file to download has its name and text', async () => {
  const w = await world(); w.a.download('tasks.ics', 'text/calendar', 'BEGIN');
  assert.deepEqual(w.files, [['tasks.ics', 'blob:BEGIN']]);
});

// @relation(ALR-0004, scope=function)
test('the storage fails once and works again: a minute later what this page noted is kept, with what another page did', async () => {
  for (const fail of ['open', 'write']) {
    const w = await world({ tasks: [task('a', 5), task('b', 5), task('c', 300)] });
    w.focused = false;
    w.db.fail = fail; await w.at(5); await w.fire();
    await w.a.dismiss(['a']); await w.a.choose('all', 0);
    assert.equal(w.db.data.get('alerts:f').whose, 'mine', fail);
    w.db.fail = null;
    await w.look(); assert.equal(w.db.data.get('alerts:f').whose, 'mine', 'not tried at every look');
    const theirs = structuredClone(w.db.data.get('alerts:f')); theirs.state.dismissed.b = later(6); w.db.data.set('alerts:f', theirs);
    await w.at(66); await w.fire();
    const kept = w.db.data.get('alerts:f');
    assert.deepEqual([kept.whose, kept.before, Object.keys(kept.state.dismissed).sort(), Object.keys(kept.state.shown).length], ['all', 0, ['a', 'b'], 2], fail);
    assert.deepEqual(w.db.data.get('alerts').alerts.map((x) => x.task), ['c'], 'the worker knows it too');
    const other = await world({ tasks: [task('a', 5), task('b', 5)], db: w.db, open: false });
    await other.at(70); await other.a.open(other.folder); await tick();
    assert.deepEqual([w.shown.length, texts(other), w.errors], [2, [], []], 'nothing twice');
  }
});

// @relation(ALR-0004, scope=function)
test('the storage fails while the folder opens: the choices kept before are not lost', async () => {
  const one = await world({ tasks: [task('a', 5)] });
  await one.a.choose('assigned', 10);
  one.db.fail = 'open';
  const w = await world({ tasks: [task('a', 5)], db: one.db });
  w.db.fail = null; await w.at(61); await w.fire(); await w.fire();
  assert.deepEqual([w.a.view().whose, w.a.view().before, w.db.data.get('alerts:f').whose], ['assigned', 10, 'assigned']);
});

// @relation(ALR-0008, scope=function)
test('the tasks change while the look waits for the storage: what was counted as shown is shown, once', async () => {
  const w = await world({ tasks: [task('a', 5), task('b', 5)] });
  await w.at(5);
  const looking = w.a.look();
  w.set([task('a', 5, { title: 'Renamed' }), task('b', 5, { status: 'done' }), task('c', 90)]);
  await looking; await tick();
  assert.deepEqual(texts(w), ['Reminder: Renamed']);
});

// @relation(ALR-0008, scope=function)
test('a hidden page leaves the notification another page shows of a task it does not know; seen, it knows', async () => {
  const w = await world({ tasks: [task('a', 5)] });
  w.visible = w.focused = false;
  w.notices.push({ data: { folder: 'f', key: 'new@' + later(3) }, close() { w.notices = w.notices.filter((x) => x !== this); } });
  await w.look(); assert.equal(w.notices.length, 1);
  await w.at(5); await w.fire(); assert.equal(w.notices.length, 2);
  w.set([]); await w.look(); assert.deepEqual(w.notices.map((n) => n.data.key), ['new@' + later(3)], 'its own it closes');
  w.visible = true; await w.look(); assert.equal(w.notices.length, 0);
});

// @relation(ALR-0008, scope=function)
test('an error in the work of each minute does not stop the reminders', async () => {
  const w = await world({ tasks: [task('a', 5)] });
  Object.defineProperty(w, 'minutes', { get() { throw new Error('minute'); }, set() {} });
  await w.at(5); await w.fire();
  assert.deepEqual([texts(w), w.errors.map((e) => e.message)], [['Reminder: T a'], ['minute']]);
});

// ---- restricted folders (M9)

// The world with tasks of the restricted folder `r` (their ids start with r) beside those of the base. w.away(true): that
// folder is attached and nothing of it can be read; w.detach().
async function two(tasks, opts = {}) {
  const w = await world(Object.assign({ open: false, people: ['7', '8'] }, opts));
  let gone = false;
  const put = () => { w.set(tasks.filter((t) => !(gone && t.id[0] === 'r'))); w.repo.model.tasks.forEach((t) => { if (t.id[0] === 'r') w.repo.model.folderOf.task.set(t.id, 'R'); }); };
  w.repo.folders = () => [{ key: 'R', shown: !gone }];
  w.away = async (yes) => { gone = yes; put(); await w.look(); };
  w.detach = async () => { gone = true; put(); w.a.use({ model: w.repo.model }); await w.look(); };
  w.kept = () => w.db.data.get('alerts').alerts.map((x) => x.task);
  put();
  await w.a.open(w.folder); await tick();
  return w;
}

test('a restricted folder that is away: nothing remembered of it is forgotten, however long, and it is not shown again', async () => {
  const w = await two([task('r1', 5), task('r2', 5), task('b', 5)]);
  await w.at(5); await w.fire(); assert.equal(w.said.length, 3);
  await w.a.dismiss(['r1']);
  const state = () => w.db.data.get('alerts:f').state, before = structuredClone(state());
  await w.away(true);
  assert.deepEqual(w.a.view().waiting.map((x) => x.alert.task), ['b']);
  for (const days of [1, 20, 60]) { await w.at(days * 86400); await w.look(); }
  assert.deepEqual(state(), before);
  await w.away(false);
  assert.deepEqual([w.a.view().waiting.map((x) => x.alert.task).sort(), w.said.length], [['b', 'r2'], 3]);
});

// @relation(SEC-0006, scope=function)
test('the worker goes on having the reminders of a folder that is away; detached, its titles go at once', async () => {
  const w = await two([task('r1', 90), task('b', 100)]);
  assert.deepEqual(w.kept(), ['r1', 'b']);
  await w.away(true); assert.deepEqual(w.kept(), ['r1', 'b']);
  // the page opened again with the folder still away
  const again = await two([task('r1', 90), task('b', 100)], { db: w.db, open: false });
  await again.away(true); assert.deepEqual(again.kept(), ['r1', 'b']);
  await w.detach();
  assert.deepEqual(w.kept(), ['b']);
  assert.doesNotMatch(JSON.stringify([...w.db.data.values()]), /T r1/);
  // detached while it is there
  const x = await two([task('r1', 90), task('b', 100)]); await x.detach(); assert.deepEqual(x.kept(), ['b']);
});

test('whose reminders come is chosen anew while a folder is away: those kept of it go; chosen before, they stay', async () => {
  for (const change of [(w) => { w.person = '7'; return w.look(); }, (w) => w.a.choose('all'), (w) => w.a.choose('mine', 10)]) {
    const w = await two([task('r1', 90), task('b', 100)]);
    await change(w); assert.deepEqual(w.kept(), ['r1', 'b']);
    await w.away(true); assert.deepEqual(w.kept(), ['r1', 'b'], 'chosen while it was there');
    await (change.toString().includes('person') ? (w.person = '8', w.look()) : w.a.choose('assigned')); await tick();
    assert.equal(w.kept().includes('r1'), false);
  }
});

// @relation(SEC-0006, scope=function)
test('a look that began before the folder was detached does not write its titles again', async () => {
  const w = await two([task('r1', 90), task('b', 100)]);
  await w.at(1);
  let free; const wait = new Promise((r) => { free = r; });
  const reg = await w.root.navigator.serviceWorker.ready, list = reg.getNotifications;
  reg.getNotifications = async () => { await wait; return []; };
  const slow = w.a.look(); await tick();
  reg.getNotifications = list;
  await w.detach();
  assert.deepEqual(w.kept(), ['b']);
  free(); await slow; await tick();
  assert.deepEqual(w.kept(), ['b']);
});

test('the storage fails while a folder is away: what the worker has stays; then it is written', async () => {
  const w = await two([task('r1', 90), task('b', 100)]);
  await w.away(true);
  w.db.fail = 'open'; await w.a.dismiss(['b']); await tick();
  w.db.fail = null; assert.deepEqual(w.kept(), ['r1', 'b']);
  await w.at(70); await w.look(); await w.at(140); await w.look();
  assert.equal(w.kept().includes('r1'), true);
  // only what the worker has can't be read, once: it is not written over
  const x = await two([task('r1', 90), task('b', 100), task('c', 110)]), get = x.db.data.get;
  let fail = true;
  x.db.data.get = function (k) { if (k === 'alerts' && fail) { fail = false; throw new Error('no answer'); } return get.call(this, k); };
  await x.away(true); assert.deepEqual([fail, x.kept()], [false, ['r1', 'b', 'c']]);
  await x.a.dismiss(['b']); await tick(); assert.equal(x.kept().includes('r1'), true);
});

test('only a folder that is away keeps what it had: a task completed in one that is there leaves the worker', async () => {
  const tasks = [task('r1', 90), task('r2', 95), task('b', 100)], w = await two(tasks);
  tasks.shift(); await w.away(false);
  assert.deepEqual(w.kept(), ['r2', 'b']);
  // chosen anew while it is away: only then, not the next time it goes
  await w.away(true); w.person = '7'; await w.look(); assert.deepEqual(w.kept(), ['b']);
  await w.away(false); await w.away(true); assert.deepEqual(w.kept(), ['r2', 'b']);
});

test('notifications: those of a folder away stay, those of one detached close, also one that names many', async () => {
  const w = await two([task('r1', 5), task('b', 5)]);
  w.focused = false; await w.at(5); await w.fire(); w.focused = true;
  const open = () => w.notices.map((n) => n.data.key ? n.data.key.split('@')[0] : 'many').sort();
  w.notices.push({ data: { folder: 'f', hash: '#/alerts' }, close() { w.notices = w.notices.filter((x) => x !== this); } });
  await w.away(true); assert.deepEqual(open(), ['b', 'many', 'r1']);
  await w.detach(); assert.deepEqual(open(), ['b']);
  // one that names many and comes later is of what is there
  w.notices.push({ data: { folder: 'f', hash: '#/alerts' }, close() { w.notices = w.notices.filter((x) => x !== this); } });
  await w.look(); assert.deepEqual(open(), ['b', 'many']);
});

test('a folder attached reminds from then on, and the number on the icon counts its tasks', async () => {
  const w = await world({ tasks: [{ id: 'b', due: '2027-01-08' }] });
  await w.at(100);
  const m = model([{ id: 'b', due: '2027-01-08' }, task('r1', 50, { due: '2027-01-08' }), task('r2', 120)]);
  ['r1', 'r2'].forEach((id) => m.folderOf.task.set(id, 'R'));
  w.a.use({ model: m, folders: () => [{ key: 'R', shown: true }] });
  await w.look();
  assert.deepEqual([w.said, w.a.view().waiting, w.badges.at(-1)], [[], [], 2]);
  await w.at(120); await w.fire();
  assert.deepEqual(texts(w), ['Reminder: T r2']);
});

// ---- the M9 audit (documentation/M9 Audit.md), by number

// @relation(SEC-0006, scope=function)
test('audit 2: another tab detached the folder: known before the look, so its titles are not put back', async () => {
  const w = await two([task('r1', 90), task('b', 100), task('c', 50)]);
  w.follow = async () => { w.a.use({ model: model([task('b', 100), task('c', 50)]) }); };
  w.db.data.get('alerts').alerts = w.db.data.get('alerts').alerts.filter((a) => a.task !== 'r1');
  await w.at(50); await w.fire();
  assert.deepEqual(w.kept(), ['b']);
  w.follow = async () => { throw new Error('no'); }; await w.look();
  assert.deepEqual(w.kept(), ['b'], 'a look goes on whatever happens');
});

test('audit 9: a reminder of a folder that is away, put off from its notification, is kept for the worker', async () => {
  const w = await two([task('r1', 5), task('b', 100)]);
  w.focused = false; await w.at(5); await w.fire(); w.focused = true;
  const n = w.notices.find((x) => x.data.key.startsWith('r1'));
  await w.away(true); assert.deepEqual(w.kept(), ['b']);
  await w.tell({ tabs: 'snooze', key: n.data.key, alert: n.data.alert });
  assert.deepEqual(w.kept().sort(), ['b', 'r1']);
  await w.at(20); await w.look(); assert.deepEqual(w.kept().sort(), ['b', 'r1']);
  // one of no folder, or not of this shape, adds nothing
  for (const alert of [undefined, null, 5, { key: 'z@1', task: 'z', folder: 'Q' }]) {
    const kept = JSON.stringify(w.db.data.get('alerts')), writes = []; const set = w.db.data.set;
    w.db.data.set = function (k, v) { if (k === 'alerts') writes.push(v.alerts.map((a) => a.task)); return set.call(this, k, v); };
    await w.tell({ tabs: 'snooze', key: 'z@1', alert }); delete w.db.data.set;
    assert.equal(JSON.stringify(w.db.data.get('alerts')), kept); assert.deepEqual(writes, []);
  }
});

test('audit 10, 24: a notification of many stays while a folder it names is away, and when another folder comes or goes', async () => {
  const w = await two([task('r1', 5), task('r2', 5), task('r3', 5), task('r4', 5)]);
  w.focused = false; await w.at(5); await w.fire(); w.focused = true;
  assert.equal(w.notices.length, 1); assert.deepEqual(w.notices[0].data.folders, ['R']);
  await w.away(true); assert.equal(w.notices.length, 1, 'away');
  await w.away(false);
  const folders = w.repo.folders;
  w.repo.folders = () => folders().concat({ key: 'S', shown: true }); w.a.use(w.repo); await w.look();
  assert.equal(w.notices.length, 1, 'another was attached');
  await w.detach(); assert.equal(w.notices.length, 0);
  // also while a reminder of the base waits
  const x = await two([task('r1', 5), task('r2', 5), task('r3', 5), task('b', 5)]);
  x.focused = false; await x.at(5); await x.fire(); x.focused = true;
  assert.deepEqual(x.notices.map((n) => n.data.folders.slice().sort()), [['', 'R']]);
  await x.look(); assert.equal(x.notices.length, 1);
  await x.detach(); assert.equal(x.notices.length, 0);
});

// @relation(ALR-0004, scope=function)
test('audit 11: a reminder missing for a moment before a folder went away is not forgotten when it comes back', async () => {
  const all = [task('r1', 5), task('b', 5)], w = await two(all);
  await w.at(5); await w.fire(); assert.equal(w.said.length, 2);
  await w.a.dismiss(['b']);
  const b = all.pop(); await w.away(false); // its file is missing for a moment
  assert.ok(w.db.data.get('alerts:f').state.missing.b);
  all.push(b); await w.away(true);
  await w.at(31 * 86400); await w.look();
  all.pop(); await w.away(false); // missing again for a moment, as the folder comes back
  assert.ok(w.db.data.get('alerts:f').state.dismissed.b);
  all.push(b); await w.away(false);
  assert.equal(w.said.length, 2, 'not shown again');
});

test('audit 14: a look while the choices are being read waits for them', async () => {
  const first = await two([task('r1', 90), task('b', 100)]); await first.a.choose('all'); await tick();
  assert.deepEqual(first.kept(), ['r1', 'b']);
  const w = await two([task('r1', 90), task('b', 100)], { db: first.db, open: false });
  await w.a.close();
  w.repo.folders = () => [{ key: 'R', shown: false }]; w.set([task('b', 100)]);
  const opening = w.a.open(w.folder), looks = w.a.look();
  await opening; await looks; await tick();
  assert.deepEqual(w.kept(), ['r1', 'b']);
});

// @relation(SEC-0006, scope=function)
test('audit 15: forgetting a folder takes its titles at once, and says when the browser could not', async () => {
  const w = await two([task('r1', 90), task('b', 100)]);
  w.db.fail = 'write'; assert.equal(await w.a.forget('R'), false); assert.deepEqual(w.kept(), ['r1', 'b']);
  w.db.fail = null; assert.equal(await w.a.forget('R'), true); assert.deepEqual(w.kept(), ['b']);
  assert.equal(await w.a.forget('R'), true, 'nothing of it');
  w.db.data.set('alerts', { folder: 'f', alerts: [null, 5, { folder: 'R' }] }); assert.equal(await w.a.forget('R'), true);
  w.db.data.delete('alerts'); assert.equal(await w.a.forget('R'), true);
  w.db.fail = 'write'; w.db.data.set('alerts', { folder: 'f', alerts: [{ folder: 'R' }] });
  globalThis.indexedDB = undefined; assert.equal(await w.a.forget('R'), true, 'a browser that keeps nothing');
  const d = await world({ demo: true }); d.db.fail = 'open'; assert.equal(await d.a.forget('R'), true, 'the demonstration');
});
