// The alerts centre (ui/pages/alerts.js): drawn for none, one and many, each permission, each role, hostile titles, and
// what its buttons ask of ctx.alerts (alerts.js, tested apart).
// @relation(ALR-0007, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const page = require('../../app/js/ui/pages/alerts.js');
const P = require('../../app/js/domain/tasks/alerts-plan.js');
const { pages, clean, HOSTILE } = require('./pages.js');
const { NOW } = require('./services.js');

const TASKS = {
  1: 'due = 2027-01-05\ndue_time = "09:30"\nreminders = [{ id = "1", before = 30 }]\n',
  2: 'reminders = [{ id = "1", at = 2027-01-05T08:00:00Z }]\n',
  3: 'reminders = [{ id = "1", at = 2027-01-07T08:00:00Z }]\n'
};
// The page over a stand-in of ctx.alerts: `v` replaces what it says; `calls`: what was asked of it.
async function centre(tasks, v, opts) {
  const w = await pages({ alerts: page }, (opts && opts.files) || {}, tasks), calls = [];
  const state = P.newState('2027-01-01T00:00:00Z');
  const say = (k) => async (...a) => { calls.push([k, ...a]); return v && v.answer; };
  const alerts = { view: () => { const all = P.plan(w.w.repo.model, {}); return Object.assign({ waiting: P.waiting(all, state, NOW), coming: P.coming(all, state, NOW), whose: 'mine', before: undefined, permission: 'granted', periodic: false }, v); },
    dismiss: say('dismiss'), snooze: say('snooze'), choose: say('choose'), ask: say('ask'), download: (...a) => calls.push(['download', ...a]), test: async () => { if (v && v.fails) throw new Error('blocked'); } };
  const wrapped = Object.assign({}, page, { render: (c) => page.render(Object.assign(c, { alerts })) });
  for (const kind of ['actions', 'forms']) wrapped[kind] = Object.fromEntries(Object.entries(page[kind]).map(([k, fn]) => [k, (c, ...a) => fn(Object.assign(c, { alerts }), ...a)]));
  const view = Object.assign(await pagesOpen(w, wrapped, opts), { calls, w: w.w });
  return view;
}
async function pagesOpen(w, wrapped, opts) { w.table.alerts = wrapped; return w.open('#/alerts', opts); }

test('none, and many: what waits with its buttons, what is coming, in order', async () => {
  const none = await centre({});
  assert.match(none.html, /No reminder waits for you/); assert.match(none.html, /No reminder is set for later/);
  assert.doesNotMatch(none.html, /dismiss/);
  const v = await centre(TASKS);
  assert.ok(v.html.indexOf('data-key="2@') < v.html.indexOf('data-key="1@') && v.html.indexOf('data-key="1@') > 0);
  assert.equal(v.html.match(/data-action="snooze"/g).length, 6);
  assert.match(v.html, /Dismiss all 2/);
  assert.match(v.html, /<h2>Coming<\/h2>[\s\S]*#\/tasks\/3"[\s\S]*Thu 7 Jan 2027, 08:00/);
  assert.equal(v.title, 'Alerts');
  const many = await centre(Object.fromEntries(Array.from({ length: 21 }, (_, i) => ['m' + i, TASKS[3]])));
  assert.match(many.html, /and 1 more/);
});

test('a hostile title is text; a task deleted a moment ago is left out', async () => {
  const raw = (n) => 'schema = 1\ntitle = ' + JSON.stringify(HOSTILE) + '\n' + TASKS[n];
  const v = await centre({}, null, { files: { 'tasks/items/a.toml': raw(2), 'tasks/items/b.toml': raw(3) } });
  assert.equal(v.html.match(/data-action="dismiss"/g).length, 1);
  clean(assert, v.html); assert.match(v.html, /&lt;img/);
  const alert = { key: 'gone@' + NOW, task: 'gone', title: 'G', at: NOW };
  const g = await centre({}, { waiting: [{ alert, at: NOW }], coming: [{ alert, at: NOW }] });
  assert.doesNotMatch(g.html, /gone/);
});

test('dismiss one or all; put off ten minutes, an hour, or to the next day at the hour of the folder', async () => {
  const v = await centre(TASKS);
  await v.act('dismiss', { 'data-id': '1' }); await v.act('dismiss-all');
  assert.deepEqual(v.calls, [['dismiss', ['1']], ['dismiss', ['2', '1']]]);
  v.calls.length = 0;
  for (const u of ['10', '60', 'tomorrow']) await v.act('snooze', { 'data-key': 'k', 'data-until': u });
  assert.deepEqual(v.calls.map((c) => [c[1], new Date(c[2]).toISOString()]), [['k', '2027-01-05T10:10:00.000Z'], ['k', '2027-01-05T11:00:00.000Z'], ['k', '2027-01-06T09:00:00.000Z']]);
  assert.deepEqual(v.said, ['Put off until Today, 10:10.', 'Put off until Today, 11:00.', 'Put off until Tomorrow, 09:00.']);
});

// @relation(ALR-0008, scope=function)
test('each answer of the browser about notifications has its text and its button', async () => {
  const has = async (v, opts) => (await centre({}, v, opts)).html;
  const g = await has({ permission: 'granted' }); assert.match(g, /data-action="test"/); assert.match(g, /While ContractMgr is closed, no reminder comes/); assert.doesNotMatch(g, /data-action="allow"/);
  assert.match(await has({ permission: 'granted', periodic: true }), /hours apart/);
  assert.match(await has({ permission: 'default' }), /data-action="allow"/);
  assert.match(await has({ permission: 'denied' }), /told not to show/);
  assert.match(await has({ permission: 'none' }), /not from a file/);
  const a = await centre({}, { permission: 'default', answer: 'granted' }); await a.act('allow'); assert.deepEqual(a.said, ['Notifications are allowed.']);
  const d = await centre({}, { permission: 'default', answer: 'denied' }); await d.act('allow'); assert.deepEqual(d.said, []);
  const t = await centre({}); await t.act('test'); assert.match(t.said[0], /^Sent\./);
  const f = await centre({}, { fails: true }); await f.act('test'); assert.match(f.said[0], /could not be shown: blocked/);
});

// @relation(ALR-0003, scope=function)
test('the choices of this device: shown as they are kept, also one of no choice of the list, and saved', async () => {
  const chosen = (h, name) => new RegExp('<select name="' + name + '"[\\s\\S]*?<option value="([^"]*)" selected').exec(h)[1];
  for (const [before, want] of [[undefined, ''], [null, 'none'], [0, '0'], [1440, '1440'], [7, '7']]) {
    const h = (await centre({}, { before })).html;
    assert.equal(chosen(h, 'before'), want); assert.equal(h.split('<option value="' + want + '"').length, 2, 'once: ' + want);
  }
  const v = await centre({}, { whose: 'all' }); assert.equal(chosen(v.html, 'whose'), 'all');
  for (const b of ['', 'none', '10']) await v.send('choices', { whose: 'assigned', before: b });
  assert.deepEqual(v.calls, [['choose', 'assigned', undefined], ['choose', 'assigned', null], ['choose', 'assigned', 10]]);
});

// @relation(ALR-0011, scope=function)
test('the calendar: downloaded by anyone, saved in the folder by an editor, and said when it is the same', async () => {
  const v = await centre(TASKS, null, { person: '3' });
  assert.doesNotMatch(v.html, /value="folder"/);
  await v.send('calendar', { kind: 'events', to: 'file' });
  assert.deepEqual(v.calls[0].slice(0, 3), ['download', 'tasks.ics', 'text/calendar']);
  assert.match(v.calls[0][3], /BEGIN:VEVENT/);
  await v.send('calendar', { kind: 'events', to: 'folder' }); assert.equal(v.refused.name, 'Forbidden');
  const e = await centre(TASKS, null, { person: '2' });
  assert.match(e.html, /value="folder"/);
  assert.doesNotMatch((await centre(TASKS, null, { person: '2', readOnly: true })).html, /value="folder"/);
  await e.send('calendar', { kind: 'todos', to: 'folder' }); await e.send('calendar', { kind: 'todos', to: 'folder' });
  assert.deepEqual(e.said, ['Saved tasks/calendar.ics in the data folder.', 'tasks/calendar.ics already says the same.']);
});

test('the calendar with restricted folders: the folder is chosen among those the person may change, and the download is explained', async () => {
  const f = (key, state, label) => ({ key, state, label: label || key }), folders = [f('a', 'open', HOSTILE), f('b', 'read-only'), f('c', 'unavailable')];
  const html = async (person, more) => (await centre(TASKS, null, Object.assign({ person, folders }, more))).html;
  const e = await html('2');
  clean(assert, e);
  assert.deepEqual([...e.matchAll(/<select name="folder"[\s\S]*?<\/select>/g)].map((x) => [...x[0].matchAll(/value="([^"]*)"/g)].map((v) => v[1])), [['', 'a']]);
  assert.match(e, /Save in that folder/); assert.match(e, /restricted folders too: keep it where only you can open it/);
  assert.doesNotMatch(await html('3'), /value="folder"/);
  assert.match(await html('2', { readOnly: true }), /<option value="a" selected/, 'only the restricted one can be written');
  const one = (await centre(TASKS, null, { person: '2' })).html;
  assert.doesNotMatch(one, /name="folder"|restricted/);
  const v = await centre(TASKS, null, { person: '2', folders });
  await v.send('calendar', { kind: 'events', to: 'folder', folder: '' });
  assert.match(v.said[0], /in the data folder\.$/);
  await v.send('calendar', { kind: 'events', to: 'folder', folder: 'a' });
  assert.equal(v.refused.name, 'NotFound', 'the folder chosen is what the service is asked for');
});
