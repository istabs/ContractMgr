// The reminders of the service worker (sw.js, the part taken from TABS): run over a stand-in of the worker's global
// with the files it loads with importScripts; and what of TABS's is renamed, so that the two do not share what a
// browser keeps.
// @relation(ALR-0008, scope=file)
// @relation(ALR-0010, scope=file)
// @relation(SEC-0006, scope=file)
// @relation(INT-0014, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

// {listeners, shown, opened, sent, idb}: the worker loaded, with `clients` the open pages ({url, answer})
function worker(clients = []) {
  const listeners = {}, shown = [], opened = [], sent = [], scripts = [];
  const g = {
    location: { origin: 'https://example.org', href: 'https://example.org/c/sw.js' }, URL, Request: class {}, console, setTimeout, Intl, Date, Map, Set,
    MessageChannel: class { constructor() { const ch = this; this.port1 = {}; this.port2 = { postMessage: (d) => ch.port1.onmessage({ data: d }) }; } },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    Notification: { permission: 'granted' },
    registration: { scope: 'https://example.org/c/', showNotification: async (title, o) => { shown.push([title, o]); } },
    clients: {
      openWindow: async (u) => { opened.push(u); },
      matchAll: async () => clients.map((c) => ({ url: c.url, focus: async () => {}, postMessage: (m, ports) => { if (m.cm === 'which') ports[0].postMessage(c.answer); else sent.push(m); } }))
    }
  };
  g.self = g;
  const context = vm.createContext(g);
  g.importScripts = (...files) => files.forEach((f) => { scripts.push(f); vm.runInContext(read(f), context, { filename: f }); });
  vm.runInContext(read('sw.js'), context);
  g.TABS.idb = vm.runInContext('TABS.idb.memory()', context);
  const fire = async (type, ev) => { let p; listeners[type](Object.assign({ waitUntil: (x) => { p = x; } }, ev)); await p; };
  return { g, fire, shown, opened, sent, scripts };
}
const click = (w, data, action) => w.fire('notificationclick', { action: action || '', notification: { data, close() {} } });
const past = { key: 't1@2026-01-01T09:00:00Z', task: 't1', title: 'Ligar', at: '2026-01-01T09:00:00Z' };

test('it loads only files of the application, and keeps them', () => {
  const w = worker();
  const cached = [...read('sw.js').split('var FILES = [')[1].split('];')[0].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(w.scripts.length >= 6);
  for (const f of w.scripts) assert.ok(cached.includes(f), f);
});

test('woken by the browser, it shows what came due since the page left it, once', async () => {
  const w = worker();
  await w.g.TABS.idb.put('alerts', { folder: 'k', alerts: [past] });
  await w.g.TABS.idb.put('alerts:k', { whose: 'mine', state: { since: '2025-01-01T00:00:00Z', shown: {}, snoozed: {}, dismissed: {}, missing: {}, folders: {} } });
  await w.fire('periodicsync', { tag: 'tabs-alerts' });
  await w.fire('periodicsync', { tag: 'tabs-alerts' });
  assert.equal(w.shown.length, 1);
  assert.deepEqual([w.shown[0][0], w.shown[0][1].data.hash], ['Ligar', '#/tasks/t1']);
  await w.fire('periodicsync', { tag: 'other' });
  assert.equal(w.shown.length, 1);
});

test('a notification opens only an address of the application, in the page that shows the folder', async () => {
  const w = worker();
  await click(w, { folder: 'k', hash: 'https://evil.example/' });
  await click(w, { folder: 'k', hash: '#/tasks/t1', demo: true });
  assert.deepEqual(w.opened, ['https://example.org/c/#/', 'https://example.org/c/?demo#/tasks/t1']);
  const open = worker([{ url: 'https://example.org/c/', answer: 'here' }]);
  await click(open, { folder: 'k', hash: '#/tasks/t1' });
  assert.deepEqual(JSON.parse(JSON.stringify([open.opened.length, open.sent])), [0, [{ cm: 'open', hash: '#/tasks/t1' }]]);
  const other = worker([{ url: 'https://elsewhere.example/c/', answer: 'here' }]);
  await click(other, { folder: 'k', hash: '#/tasks/t1' });
  assert.equal(other.opened.length, 1, 'a page of another application is not taken');
});

test('a page that shows the folder without its reminders is where a notification leads, and leaves Snooze to the worker', async () => {
  const w = worker([{ url: 'https://example.org/c/', answer: 'closed' }]);
  await click(w, { folder: 'k', hash: '#/tasks/t1' });
  assert.deepEqual(JSON.parse(JSON.stringify([w.opened.length, w.sent])), [0, [{ cm: 'open', hash: '#/tasks/t1' }]]);
  await w.g.TABS.idb.put('alerts', { folder: 'k', alerts: [] });
  await click(w, { folder: 'k', key: past.key, alert: past }, 'snooze');
  assert.ok((await w.g.TABS.idb.get('alerts:k')).state.snoozed[past.key]);
  assert.equal(w.sent.length, 1, 'the page is not asked to snooze');
});

test('Snooze with no page open is noted for the next look', async () => {
  const w = worker();
  await w.g.TABS.idb.put('alerts', { folder: 'k', alerts: [] });
  await click(w, { folder: 'k', key: past.key, alert: past }, 'snooze');
  const rec = await w.g.TABS.idb.get('alerts:k');
  assert.ok(rec.state.snoozed[past.key]);
  assert.equal((await w.g.TABS.idb.get('alerts')).alerts.length, 1);
});

test('what the browser keeps is not the database of TABS, and the page names ContractMgr', () => {
  assert.match(read('app/js/idb.js'), /var DB = 'contractmgr2-alerts'/);
  assert.match(read('app/js/alerts.js'), /showNotification\('ContractMgr',/);
  const page = read('app/js/ui/pages/alerts.js').split("'use strict'")[1];
  assert.doesNotMatch(page, /[a-z] TABS\b|>TABS/);
});
