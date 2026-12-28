// The shell (main.js) with the real alerts (alerts.js, alerts-device.js, idb.js over a stand-in of IndexedDB): what
// is kept in the browser and shown when the tasks folder is disconnected, replaced or typed over, and what the final
// review of the tasks found.
// @relation(INT-0014, scope=file)
// @relation(INT-0015, scope=file)
// @relation(SEC-0006, scope=file)
// @relation(UI-0032, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ST = require('../app/js/storage.js');
const FOLDERS = require('../app/js/ui/folders.js');
const SHELL = require('../app/js/ui/pages/shell-pages.js');
const { shell, formEl } = require('./shell-harness.js');
const { directory } = require('./fake-handle.js');
const { texts } = require('./example.js');
const { fakeIndexedDB } = require('./tabs/fake-idb.js');
const A = require('../app/js/alerts.js');
const V = require('../app/js/alerts-device.js');
const I = require('../app/js/idb.js');
const P = require('../app/js/domain/tasks/alerts-plan.js');

const PAGES = { today: true, 'tasks:list': true, 'tasks:edit': true, 'tasks:detail': true, alerts: true };
const PEOPLE = (rows) => 'schema = 1\n' + rows.map(([id, ref, name]) => `\n[[people]]\nid = "${id}"\nref = "${ref}"\n${name ? `name = "${name}"\n` : ''}`).join('');
const task = (title, more) => `schema = 1\ntitle = "${title}"\n${more || ''}`;
const folder = (tasks) => Object.assign({
  'settings.toml': 'schema = 1\norganisation = "Tasks"\ntime_zone = "Europe/Lisbon"\n\n[roles]\n7 = "editor"\n8 = "admin"\n',
  'people.toml': PEOPLE([['7', 'CSA', 'Carla'], ['8', 'JPM', 'Joao']]),
  'tasks/tasks.toml': 'schema = 1\n'
}, tasks);

const kept = new Map();
let pick = null;
ST.canPick = true;
FOLDERS.get = async (k) => kept.get(k);
FOLDERS.put = async (k, v) => { kept.set(k, v); };
FOLDERS.drop = async (k) => { kept.delete(k); };
globalThis.showDirectoryPicker = async () => { if (!pick) throw Object.assign(new Error('closed'), { name: 'AbortError' }); return pick; };
const awake = setInterval(() => {}, 1000);

const tickAll = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r)); };

// opts: {data, apart (files or null), db, permission, visible, focused, hash, who}
async function world(opts = {}) {
  const data = opts.dataHandle || directory('contracts', opts.data || texts());
  const apart = opts.apart === null ? null : (opts.apartHandle || directory('TABS', opts.apart));
  kept.delete('tasks:folder:k');
  if (apart) kept.set('tasks:folder:k', { name: apart.name, handle: apart });
  const db = opts.db || fakeIndexedDB();
  globalThis.indexedDB = db.indexedDB;
  const w = { db, said: [], shown: [], notices: [], listeners: {}, visible: opts.visible !== false, focused: opts.focused !== false, timers: new Map() };
  let n = 0;
  const reg = {
    showNotification: async (title, o) => { w.shown.push([title, o]); w.notices = w.notices.filter((x) => x.tag !== o.tag); const it = { title, tag: o.tag, data: o.data, close: () => { w.notices = w.notices.filter((x) => x !== it); } }; w.notices.push(it); },
    getNotifications: async () => w.notices.slice()
  };
  const tabs = {
    alertsPlan: P, alertsDevice: V, idb: I,
    alerts: { create: (env) => {
      const root = env.root;
      root.document.hasFocus = () => w.focused;
      Object.defineProperty(root.document, 'visibilityState', { get: () => (w.visible ? 'visible' : 'hidden') });
      root.navigator = { serviceWorker: { ready: Promise.resolve(reg), addEventListener: (t, fn) => { w.listeners[t] = fn; } } };
      root.Notification = { permission: opts.permission || 'granted' };
      root.location.protocol = 'https:';
      root.setTimeout = (fn, ms) => { w.timers.set(++n, [fn, ms]); return n; };
      root.clearTimeout = (id) => w.timers.delete(id);
      const say = env.say;
      env.say = function (text) { w.said.push(text); return say.apply(null, arguments); };
      w.alerts = A.create(env);
      return w.alerts;
    } }
  };
  const s = await shell(null, { demo: false, remembered: { key: 'k', name: 'contracts', handle: data }, permission: 'granted', taskPages: PAGES, tabs,
    pages: { 'tasks-away': SHELL.tasksAway }, hash: opts.hash || '#/', local: { 'contractmgr2.whoami.folder:k': opts.who || '1' } });
  await tickAll();
  Object.assign(w, { s, data, apart, shell: s.w.CM.shell, press: async (name) => { await s.click({ 'data-action': name }); await tickAll(); },
    pick: (h) => { pick = h; }, snapshot: () => db.data.get('alerts'), record: () => db.data.get('alerts:folder:k'),
    tell: async (d, ports) => { w.listeners.message({ data: d, ports }); await tickAll(); } });
  return w;
}
const REM = (at) => 'created_at = 2026-01-01T00:00:00Z\nreminders = [{ id = "1", at = ' + at + ' }]\n';
const soon = () => new Date(Date.now() - 1000).toISOString().slice(0, 19) + 'Z';
test.after(() => { clearInterval(awake); ST.canPick = false; delete globalThis.showDirectoryPicker; delete globalThis.indexedDB; });

test('a task whose id is a word of every object does not stop the browser keeping anything', () => {
  const now = '2027-01-05T10:00:00Z', state = P.newState('2027-01-01T00:00:00Z');
  state.dismissed.constructor = now; state.shown['toString@x'] = now;
  const out = P.prune(state, [], now);
  assert.equal(typeof out.missing.constructor, 'string');
  structuredClone(out);
});

test('another tasks folder does not inherit what was shown or dismissed of the one before', async () => {
  const w = await world({ apart: folder({ 'tasks/items/2.toml': task('Old', '') }) });
  await I.put('alerts:folder:k', { whose: 'all', state: Object.assign(P.newState('2020-01-01T00:00:00Z'), { dismissed: { 2: '2027-01-01T00:00:00Z' } }) });
  w.pick(directory('Team', folder({ 'tasks/items/2.toml': task('New', REM('2021-01-01T00:00:00Z')) })));
  await w.press('connect-tasks'); await tickAll();
  const rec = w.record();
  assert.equal(rec.whose, 'all', 'the choices of the device stay');
  assert.deepEqual(rec.state.dismissed, {});
  assert.ok(rec.state.since > '2020-01-01', 'reminders from before the folder was connected are not shown');
  assert.deepEqual(w.said.filter((x) => /Reminder|reminders/.test(x)), []);
});

test('disconnecting closes the notifications of the folder and leaves none of its titles for the worker', async () => {
  const w = await world({ apart: folder({}), permission: 'granted' });
  w.notices.push({ tag: 't', data: { folder: 'folder:k' }, close() { w.notices = w.notices.filter((x) => x !== this); } });
  w.notices.push({ tag: 'u', data: { folder: 'folder:other' }, close() {} });
  await I.put('alerts', { folder: 'folder:k', alerts: [{ title: 'Secret' }] });
  await w.press('disconnect-tasks'); await tickAll();
  assert.equal(w.snapshot() === null || w.snapshot() === undefined, true);
  assert.deepEqual(w.notices.map((n) => n.tag), ['u']);
});

test('the snapshot of another data folder is left; one that could not be removed is tried again and said', async () => {
  const w = await world({ apart: folder({}) });
  await I.put('alerts', { folder: 'folder:other', alerts: [] });
  w.db.fail = null;
  await w.press('disconnect-tasks'); await tickAll();
  assert.deepEqual(w.snapshot(), { folder: 'folder:other', alerts: [] });
  const b = await world({ apart: folder({}) });
  await I.put('alerts', { folder: 'folder:k', alerts: [{ title: 'Secret' }] });
  b.db.fail = 'write';
  await b.press('disconnect-tasks'); await tickAll();
  assert.match(b.s.messages().join(), /could not remove the reminders/);
  b.db.fail = null;
  await b.s.minute(); await tickAll();
  assert.equal(b.snapshot() || null, null);
});

test('with the tasks off, the page of an open data folder still says which folder it shows to a notification', async () => {
  const w = await world({ apart: folder({}) });
  await w.press('disconnect-tasks'); await tickAll();
  const said = [], port = [{ postMessage: (x) => said.push(x) }];
  await w.tell({ cm: 'which', folder: 'folder:k' }, port);
  await w.tell({ cm: 'which', folder: 'folder:z' }, port);
  assert.deepEqual(said, ['closed', 'other']);
});

test('a form typed on a page of contracts is asked about before another tasks folder is chosen', async () => {
  const w = await world({ apart: folder({}), hash: '#/contracts' });
  await w.s.input(formEl('f', { title: ['A', 'Typed'] }));
  assert.equal(w.shell.dirty, true);
  const asked = w.s.asked.length;
  w.s.answers.push(false);
  w.pick(directory('Team', folder({})));
  await w.press('connect-tasks');
  assert.equal(w.s.asked.length, asked + 1);
  assert.equal(w.shell.apart.name, 'TABS');
});

test('the choices of the alerts page are a form whose typing is not lost', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'app/js/main.js'), 'utf8');
  assert.match(main, /:not\(\.filters:not\(\[data-form="choices"\]\)\)/);
});
