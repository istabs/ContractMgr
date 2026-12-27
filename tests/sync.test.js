'use strict';
// The sync of tenders with WABS instances: the format (toml-io), the bindings (model), the adapter (domain/sync.js)
// and the services (services/sync.js, save_tender), over folders in memory.
// @relation(SYN-0001, scope=file)
// @relation(SYN-0002, scope=file)
// @relation(SYN-0003, scope=file)
// @relation(SYN-0004, scope=file)
// @relation(SYN-0005, scope=file)
// @relation(SYN-0006, scope=file)
// @relation(SYN-0007, scope=file)
// @relation(SYN-0008, scope=file)
// @relation(SYN-0009, scope=file)
// @relation(SYN-0010, scope=file)
// @relation(SYN-0018, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const io = require('../app/js/toml-io.js');
const M = require('../app/js/model.js');
const S = require('../app/js/domain/sync.js');
const SS = require('../app/js/services/sync.js');
const TS = require('../app/js/services/tenders.js');
const { Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');
const { DATA, instance } = require('./sync-fixture.js');

const EDITOR = { person: null, role: 'editor' };
const ADMIN = { person: null, role: 'admin' };
const VIEWER = { person: null, role: 'viewer' };
const WF = 'cprev-template';
const INST = '2026-12-14-fornecimento-de-mobiliario';
const START = 'Activity_1ubgbsy';
const MODEL = 'Activity_075jb38';
const NOW = Date.UTC(2026, 11, 22, 10);

const errors = (r) => r.problems.filter((p) => p.level === 'error').map((p) => p.where + ' ' + p.message);
const warnings = (problems, file) => problems.filter((p) => p.level === 'warning' && (!file || p.file === file)).map((p) => p.where + ' ' + p.message);
const modelOf = (files) => M.build(Object.entries(files).map(([p, t]) => io.parseFile(p, t)));
const BINDINGS = DATA['wabs-sync.toml'];

// A tender file: `fields` as TOML lines of the top, `phases` and `synced` as their tables' lines
function tenderText({ fields = '', phases = '', synced = '', sync = true, workflow = WF, inst = INST } = {}) {
  return 'schema = 1\nstate = "modelacao"\n' + (sync ? 'sync = true\n' : '') + (workflow ? 'sync_workflow = ' + JSON.stringify(workflow) + '\n' : '') +
    (inst ? 'sync_instance = ' + JSON.stringify(inst) + '\n' : '') + fields + (phases ? '\n[phases]\n' + phases : '') + (synced ? '\n[synced]\n' + synced : '');
}

// A data folder and a WABS folder in memory. `data`: files added to the data folder; `wabs`: {path: text}
async function world({ data = {}, wabs } = {}) {
  let t = NOW;
  const repo = new Repo(new MemoryStorage(Object.assign({ 'wabs-sync.toml': BINDINGS }, data)), { now: () => (t += 1000) });
  await repo.load();
  const w = new MemoryStorage(wabs || { ['instances/' + WF + '/' + INST + '.toml']: instance({ done: { [START]: '2026-12-14T09:30:00Z' } }) }, 'wabs');
  return { repo, wabs: w };
}
const snapshot = (storage) => JSON.stringify(Object.keys(storage.files).sort().map((p) => [p, storage.files[p].text]));
const one = async (repo, wabs, id = 'a') => (await SS.check(repo, wabs, [id])).tenders[0];
const rowsOf = (e) => e.rows.map((r) => [r.to, r.wabs, r.synced, r.tender, r.verdict]);

/* ------------------------------------------------ the format ------------------------------------------------ */

test('a tender marked for sync is written back byte for byte; an unmarked one has none of the sync fields', () => {
  const r = io.parseFile('tenders/s1.toml', DATA['tenders/s1.toml']);
  assert.deepEqual(r.problems, []);
  assert.equal(io.serialize('tender', r.data), DATA['tenders/s1.toml']);
  assert.deepEqual([r.data.sync, r.data.sync_workflow, r.data.sync_instance, r.data.synced_at], [true, WF, INST, '2026-12-14T10:00:00Z']);
  assert.deepEqual(Object.assign({}, r.data.synced), { 'phases.start.real_on': '2026-12-14' });
  const plain = io.parseFile('tenders/2.toml', 'schema = 1\nstate = "go"\n');
  assert.deepEqual([plain.data.sync, plain.data.sync_workflow, plain.data.sync_instance, plain.data.sync_title, plain.data.synced_at],
    [false, '', '', '', null]);
  assert.deepEqual(Object.keys(plain.data.synced), []);
  assert.equal(io.serialize('tender', plain.data), 'schema = 1\nstate = "go"\n');
  // emptied: nothing of the sync is written, an empty remembered value neither
  const emptied = Object.assign({}, r.data, { sync: false, sync_workflow: '', sync_instance: '', sync_title: '', synced_at: null, synced: { 'phases.start.real_on': '' } });
  assert.doesNotMatch(io.serialize('tender', emptied), /sync|synced/);
});

test('[synced] takes only field paths as keys and text as values; a key like an object member pollutes nothing', () => {
  const read = (lines) => io.parseFile('tenders/9.toml', 'schema = 1\nstate = "go"\n[synced]\n' + lines);
  for (const bad of ['"Phases.go.real_on"', '"phases..real_on"', '"phases.go."', '"__proto__"', '"a.b.c.d.e"', '"phases/go"', '"1.go"', '""']) {
    const r = read(bad + ' = "2026-01-01"\n');
    assert.match(errors(r).join(), /is not a valid key/, bad);
    assert.equal(r.blocked, true);
  }
  const r = read('"phases.go.real_on" = 2026-01-01\n'); // a day, not text: what the application writes is text
  assert.match(errors(r).join(), /synced\.phases\.go\.real_on is 2026-01-01.*not text/);
  const ok = read('"constructor" = "x"\n"phases.go.real_on" = ""\n');
  assert.deepEqual(errors(ok), []);
  assert.equal(Object.getPrototypeOf(ok.data.synced), null);
  assert.equal(ok.data.synced.constructor, 'x');
  assert.equal(({}).constructor, Object);
  assert.equal(io.serialize('tender', ok.data), 'schema = 1\nstate = "go"\n\n[synced]\nconstructor = "x"\n');
});

test('the sync fields keep their own rules: a name longer than 200 is a warning, a moment that is not one an error', () => {
  const r = io.parseFile('tenders/9.toml', 'schema = 1\nstate = "go"\nsync_workflow = "' + 'w'.repeat(201) + '"\nsync_instance = "' + 'i'.repeat(200) + '"\n');
  assert.deepEqual(r.problems.map((p) => p.level + ' ' + p.where), ['warning sync_workflow']);
  const bad = io.parseFile('tenders/9.toml', 'schema = 1\nstate = "go"\nsync = "yes"\nsynced_at = 2026-01-01\n');
  assert.deepEqual(errors(bad).map((e) => e.split(' ')[0]), ['sync', 'synced_at']);
});

test('wabs-sync.toml: its fields are checked as any file; the application never has to write it', () => {
  assert.equal(io.kindOf('wabs-sync.toml').kind, 'sync');
  assert.equal(io.roleOf('wabs-sync.toml'), 'toml');
  const r = io.parseFile('wabs-sync.toml', BINDINGS);
  assert.deepEqual(r.problems, []);
  assert.equal(r.data.bindings.length, 2);
  const bad = io.parseFile('wabs-sync.toml', 'schema = 1\nurl = 3\nextra = 1\n[[bindings]]\nworkflow = "w"\nfrom = "x"\n[[bindings]]\nworkflow = "w"\nfrom = "x"\nto = "y"\ntype = "date"\nmore = 1\n');
  assert.deepEqual(errors(bad), ['url is 3, not text', 'extra is not a field of this file', 'bindings[#1].to is missing', 'bindings[#1].type is missing',
    'bindings[#2].more is not a field of this file']);
  assert.equal(bad.data.bindings.length, 1); // the one with what it needs is kept
  const copy = io.pathFile('wabs-sync (1).toml');
  assert.match(copy.problems[0].message, /looks like a copy of wabs-sync\.toml/);
});

/* ------------------------------------------------ the bindings ------------------------------------------------ */

test('bindings: none, one and many; the address kept when it is safe', () => {
  const none = modelOf({});
  assert.deepEqual([none.sync.present, none.sync.unread, none.sync.url, none.sync.byWorkflow.size], [false, false, '', 0]);
  const m = modelOf({ 'wabs-sync.toml': BINDINGS });
  assert.deepEqual(warnings(m.problems), []);
  assert.equal(m.sync.url, 'https://istabs.github.io/WABS/');
  assert.deepEqual(m.sync.byWorkflow.get(WF).map((b) => [b.element, b.phase]), [[START, 'start'], [MODEL, 'reqs']]);
  const single = modelOf({ 'wabs-sync.toml': 'schema = 1\n[[bindings]]\nworkflow = "w"\nfrom = "activities.A.done"\nto = "phases.go.real_on"\ntype = "date"\n' });
  assert.deepEqual([single.sync.url, single.sync.byWorkflow.get('w').length], ['', 1]);
});

test('bindings: what this version does not support, a second binding of a field and a bad workflow are reported and left out', () => {
  const b = (workflow, from, to, type) => '[[bindings]]\nworkflow = "' + workflow + '"\nfrom = "' + from + '"\nto = "' + to + '"\ntype = "' + type + '"\n';
  const m = modelOf({ 'wabs-sync.toml': 'schema = 1\n' +
    b('w', 'activities.A.done', 'phases.go.real_on', 'date') +
    b('w', 'activities.B.done', 'phases.go.real_on', 'date') + // second for the same field: ignored
    b('v', 'activities.B.done', 'phases.go.real_on', 'date') + // another workflow: fine
    b('w', 'activities.A.started', 'phases.start.real_on', 'date') +
    b('w', 'activities.A.done', 'phases.start.due_on', 'date') +
    b('w', 'activities.A.done', 'phases.nope.real_on', 'date') +
    b('w', 'activities.A.done', 'state', 'date') +
    b('w', 'activities.A.done', 'phases.start.real_on', 'text') +
    b('w', 'activities.A b.done', 'phases.start.real_on', 'date') +
    b('w', 'activities..done', 'phases.start.real_on', 'date') +
    b('../x', 'activities.A.done', 'phases.start.real_on', 'date') +
    b('w', 'activities.A.done', 'phases.start.real_on', 'date') }); // supported: kept
  const w = warnings(m.problems, 'wabs-sync.toml');
  assert.equal(w.length, 9);
  assert.match(w[0], /^bindings\[#2\] binds phases\.go\.real_on of workflow w a second time; only the first binding counts$/);
  assert.equal(w.filter((x) => /which this version does not support; it is left out$/.test(x)).length, 7);
  assert.match(w[8], /^bindings\[#11\]\.workflow is not a workflow id/);
  assert.deepEqual(m.sync.byWorkflow.get('w').map((x) => x.from + ' ' + x.to), ['activities.A.done phases.go.real_on', 'activities.A.done phases.start.real_on']);
  assert.deepEqual(m.sync.byWorkflow.get('v').length, 1);
});

test('bindings: a file not understood leaves none, and says so', () => {
  const m = modelOf({ 'wabs-sync.toml': 'schema = [\n' });
  assert.deepEqual([m.sync.present, m.sync.unread], [false, true]);
  const newer = modelOf({ 'wabs-sync.toml': 'schema = 2\n' });
  assert.deepEqual([newer.sync.present, newer.sync.unread], [false, true]);
});

test('the address of WABS: http, https or a path; anything a browser could run is refused', () => {
  const ok = ['https://istabs.github.io/WABS/', 'http://localhost:8080/', 'HTTPS://X.ORG', 'WABS/index.html', '../WABS/', '/WABS/', '?x', '#/w', 'a'.repeat(2000)];
  const no = ['', 'javascript:alert(1)', 'JavaScript:alert(1)', 'java\tscript:alert(1)', ' javascript:alert(1)', 'java\nscript:x', 'data:text/html,x',
    'vbscript:x', 'file:///etc/passwd', '//evil.example', '\\\\evil.example', '/\\evil.example', 'https:', 'https://', 'https:///x', 'a'.repeat(2001),
    'https://x\u0000', 'https://x y', 'https://x\u00a0', '\ufeffjavascript:x', 'blob:https://x/1', null, 3];
  for (const u of ok) assert.equal(S.isSafeUrl(u), true, u);
  for (const u of no) assert.equal(S.isSafeUrl(u), false, JSON.stringify(u));
  const m = modelOf({ 'wabs-sync.toml': 'schema = 1\nurl = "javascript:alert(1)"\n' });
  assert.equal(m.sync.url, '');
  assert.match(warnings(m.problems).join(), /^url is not an http or https address/);
});

test('the link to an instance: the WABS route, the names encoded, an earlier fragment dropped; none without a safe address', () => {
  assert.equal(S.instanceLink('https://x.org/WABS/', WF, INST), 'https://x.org/WABS/#/w/cprev-template/i/2026-12-14-fornecimento-de-mobiliario');
  assert.equal(S.instanceLink('https://x.org/WABS/#/old', 'w', 'a.b_c'), 'https://x.org/WABS/#/w/w/i/a.b_c');
  assert.equal(S.instanceLink('javascript:x', 'w', 'i'), null);
  assert.equal(S.instanceLink('https://x', '../w', 'i'), null);
  assert.equal(S.instanceLink('https://x', 'w', 'a/b'), null);
  assert.equal(S.instanceLink('', 'w', 'i'), null);
});

test('WABS ids: what may go in a path', () => {
  const ok = ['a', 'cprev-template', INST, 'ITSM_2', 'a.b', '0', 'A'.repeat(200), '2026-12-14-tck-2040-falha-na-impressao-de-faturas'];
  const no = ['', '.', '..', '.hidden', '-a', 'a/b', 'a\\b', 'a..b', '../a', 'a b', ' a', 'a\n', 'é', 'a:b', 'A'.repeat(201), null, undefined, 3, ['a']];
  for (const v of ok) assert.equal(S.isName(v), true, v);
  for (const v of no) assert.equal(S.isName(v), false, JSON.stringify(v));
});

test('a tender\'s sync fields that are not usable are reported; the record is kept', () => {
  const m = modelOf({
    'tenders/a.toml': tenderText({ workflow: '../w', inst: 'a/b' }),
    'tenders/b.toml': tenderText({ workflow: '', inst: '' }),
    'tenders/c.toml': tenderText({ sync: false, workflow: '', inst: '', synced: '"phases.go.real_on" = "yesterday"\n"other.field" = "x"\n' })
  });
  assert.deepEqual(warnings(m.problems, 'tenders/a.toml').map((x) => x.split(' ')[0]), ['sync_workflow', 'sync_instance']);
  assert.deepEqual(warnings(m.problems, 'tenders/b.toml'), ['sync_workflow is missing: the tender is marked for sync', 'sync_instance is missing: the tender is marked for sync']);
  assert.deepEqual(warnings(m.problems, 'tenders/c.toml'), ['synced.phases.go.real_on is not a day YYYY-MM-DD']);
  assert.equal(m.tenders.length, 3);
});

/* ------------------------------------------------ the adapter ------------------------------------------------ */

test('every row of the verdict table', () => {
  // S vs B, T vs B
  assert.equal(S.verdict('d1', 'd1', 'd1'), 'in-sync'); // equal, equal
  assert.equal(S.verdict('d1', 'd1', 'd2'), 'edited-here'); // equal, different
  assert.equal(S.verdict('d2', 'd1', 'd1'), 'update'); // different, equal
  assert.equal(S.verdict('d2', 'd1', 'd2'), 'in-sync'); // different, different, T = S
  assert.equal(S.verdict('d2', 'd1', 'd3'), 'conflict'); // different, different, T ≠ S
  // empties count as values: the first sync (B empty), an activity never done, one reopened
  assert.equal(S.verdict('', '', ''), 'in-sync');
  assert.equal(S.verdict('d1', '', ''), 'update');
  assert.equal(S.verdict('d1', '', 'd1'), 'in-sync');
  assert.equal(S.verdict('d1', '', 'd2'), 'conflict');
  assert.equal(S.verdict('', '', 'd2'), 'edited-here');
  assert.equal(S.verdict('', 'd1', 'd1'), 'update');
  assert.equal(S.verdict('', 'd1', 'd2'), 'conflict');
  assert.equal(S.needsSync([{ verdict: 'in-sync' }, { verdict: 'edited-here' }]), false);
  assert.equal(S.needsSync([]), false);
  assert.equal(S.needsSync([{ verdict: 'in-sync' }, { verdict: 'update' }]), true);
  assert.equal(S.needsSync([{ verdict: 'conflict' }]), true);
});

test('a moment is the day of the organisation\'s time zone: just before and just after midnight, summer and winter', () => {
  const b = { type: 'date', element: 'A' };
  const day = (done, zone = 'Europe/Lisbon') => S.translate(b, S.readInstance(instance({ id: 'i', workflow: 'w', done: { A: done } }), { workflow: 'w', instance: 'i' }), zone).value;
  assert.equal(day('2026-07-01T22:59:59Z'), '2026-07-01'); // 23:59:59 in Lisbon (summer, UTC+1)
  assert.equal(day('2026-07-01T23:00:00Z'), '2026-07-02');
  assert.equal(day('2026-01-01T23:59:59Z'), '2026-01-01'); // winter, UTC
  assert.equal(day('2026-01-02T00:00:00Z'), '2026-01-02');
  assert.equal(day('2026-01-01T14:59:59Z', 'Asia/Tokyo'), '2026-01-01');
  assert.equal(day('2026-01-01T15:00:00Z', 'Asia/Tokyo'), '2026-01-02');
  assert.equal(day('2026-07-02T00:30:00+02:00'), '2026-07-01'); // an offset of its own
  assert.equal(day('"2026-07-01T23:00:00Z"'), '2026-07-02'); // as text, as WABS may write it
  assert.equal(day('""'), ''); // text empty: not done
  // a day past the last one a tender holds is refused, not turned into another
  assert.match(S.translate(b, S.readInstance(instance({ id: 'i', workflow: 'w', done: { A: '9999-12-31T23:00:00Z' } }), { workflow: 'w', instance: 'i' }), 'Pacific/Kiritimati').error, /a tender can't hold/);
});

test('an activity never done, without done, or not in the file is empty', () => {
  const inst = S.readInstance(instance({ id: 'i', workflow: 'w', extra: '\n[activities.B]\nforced = true\n' }), { workflow: 'w', instance: 'i' });
  assert.deepEqual(S.translate({ type: 'date', element: 'A' }, inst, 'UTC'), { value: '' });
  assert.deepEqual(S.translate({ type: 'date', element: 'B' }, inst, 'UTC'), { value: '' });
});

test('an instance file is read for its facts only, and anything else is refused with the reason', () => {
  const read = (text, expect = { workflow: 'w', instance: 'i' }) => S.readInstance(text, expect);
  const base = (extra = '') => 'schema = 1\nid = "i"\nworkflow = "w"\n' + extra;
  assert.deepEqual(read(base()), { title: '', updated: '', activities: read(base()).activities });
  assert.equal(read('id = "i"\nworkflow = "w"\n').error, undefined); // no schema: 1, as WABS reads it
  const cases = [
    [null, /larger than 5 MB/],
    ['this is not = = toml', /not valid TOML/],
    ['schema = 1\nid = "i"\nworkflow = "w"\nx = 2026-02-30T10:00:00Z\n', /2026-02-30 on line 4, which is not a day/],
    ['schema = 2\nid = "i"\nworkflow = "w"\n', /schema = 2: this version reads only schema = 1/],
    ['schema = "1"\nid = "i"\nworkflow = "w"\n', /schema = "1"/],
    ['schema = 1\nworkflow = "w"\n', /has no id/],
    ['schema = 1\nid = 3\nworkflow = "w"\n', /has no id/],
    ['schema = 1\nid = "j"\nworkflow = "w"\n', /is instance "j", not "i"/],
    ['schema = 1\nid = "i"\n', /has no workflow/],
    ['schema = 1\nid = "i"\nworkflow = "v"\n', /belongs to workflow "v", not "w"/],
    [base('title = 3\n'), /title that is 3, not text/],
    [base('activities = 3\n'), /activities that are 3, not a table/],
    [base('activities = [1]\n'), /activities that are a list, not a table/]
  ];
  for (const [text, re] of cases) assert.match(read(text).error, re, String(text));
  const long = read(base('title = "' + 'é'.repeat(400) + '"\nupdated = 2026-12-15T12:05:00Z\n'));
  assert.equal(long.title, 'é'.repeat(300));
  assert.equal(long.updated, '2026-12-15T12:05:00Z');
});

test('hostile values of an activity: wrong types refuse the comparison; keys named like object members are only keys', () => {
  const at = (body) => S.translate({ type: 'date', element: 'A' }, S.readInstance('schema = 1\nid = "i"\nworkflow = "w"\n' + body, { workflow: 'w', instance: 'i' }), 'UTC');
  assert.match(at('[activities]\nA = 3\n').error, /activities\.A that is 3, not a table/);
  assert.match(at('[activities.A]\ndone = 2026-01-01\n').error, /done = .*not a date and time with its zone/);
  assert.match(at('[activities.A]\ndone = 2026-01-01T10:00:00\n').error, /not a date and time with its zone/); // local time
  assert.match(at('[activities.A]\ndone = 10:00:00\n').error, /not a date and time with its zone/);
  assert.match(at('[activities.A]\ndone = 5\n').error, /done = 5, not a date/);
  assert.match(at('[activities.A]\ndone = true\n').error, /not a date/);
  assert.match(at('[activities.A]\ndone = "yesterday"\n').error, /done = "yesterday", not a date/);
  assert.match(at('[activities.A]\ndone = [2026-01-01T10:00:00Z]\n').error, /done = a list, not a date/);
  assert.match(at('[activities.A.done]\nx = 1\n').error, /done = a table, not a date/);
  // __proto__, constructor and toString are activities like any other: absent ones are empty, nothing is polluted
  const proto = (el) => S.translate({ type: 'date', element: el }, S.readInstance('schema = 1\nid = "i"\nworkflow = "w"\n[activities.__proto__]\ndone = 2026-01-01T10:00:00Z\n', { workflow: 'w', instance: 'i' }), 'UTC');
  assert.deepEqual(proto('__proto__'), { value: '2026-01-01' });
  assert.deepEqual(proto('constructor'), { value: '' });
  assert.deepEqual(proto('toString'), { value: '' });
  assert.equal(({}).done, undefined);
  const parsed = S.readInstance('schema = 1\nid = "i"\nworkflow = "w"\n', { workflow: 'w', instance: 'i' });
  assert.deepEqual(S.translate({ type: 'date', element: 'hasOwnProperty' }, parsed, 'UTC'), { value: '' });
});

test('the tender after Apply: every case of the table, the choices of a conflict, and nothing when nothing changes', () => {
  const t = io.parseFile('tenders/t.toml', tenderText({ phases: 'go = { due_on = 2026-01-01, real_on = 2026-01-05 }\nstart = { real_on = 2026-02-01 }\n',
    synced: '"phases.go.real_on" = "2026-01-05"\n"phases.start.real_on" = "2026-01-30"\n"phases.old.real_on" = "2020-01-01"\n' })).data;
  t.id = 't';
  const row = (phase, wabs, synced, tender) => ({ to: 'phases.' + phase + '.real_on', phase, wabs, synced, tender, verdict: S.verdict(wabs, synced, tender) });
  // update go (S changed, T = B), conflict start (both changed), reqs edited here (S = B = '', T typed)
  const rows = [row('go', '2026-01-06', '2026-01-05', '2026-01-05'), row('start', '2026-02-03', '2026-01-30', '2026-02-01')];
  assert.throws(() => S.applied(t, rows, {}, 'T', 'now'), /Choose WABS or keep for phases\.start\.real_on/);
  assert.throws(() => S.applied(t, rows, { 'phases.start.real_on': 'yes' }, 'T', 'now'), /Choose WABS or keep/);
  const w = S.applied(t, rows, { 'phases.start.real_on': 'wabs' }, 'T', '2026-12-22T10:00:00Z');
  assert.equal(w.changed, true);
  assert.deepEqual([w.tender.phases.go, w.tender.phases.start], [{ due_on: '2026-01-01', real_on: '2026-01-06' }, { due_on: null, real_on: '2026-02-03' }]);
  assert.deepEqual(Object.assign({}, w.tender.synced), { 'phases.go.real_on': '2026-01-06', 'phases.start.real_on': '2026-02-03', 'phases.old.real_on': '2020-01-01' });
  assert.deepEqual([w.tender.sync_title, w.tender.synced_at], ['T', '2026-12-22T10:00:00Z']);
  const k = S.applied(t, rows, { 'phases.start.real_on': 'keep' }, 'T', 'now');
  assert.equal(k.tender.phases.start.real_on, '2026-02-01'); // kept
  assert.equal(k.tender.synced['phases.start.real_on'], '2026-02-03'); // remembered: the next check says "edited here"
  assert.equal(S.verdict('2026-02-03', k.tender.synced['phases.start.real_on'], k.tender.phases.start.real_on), 'edited-here');
  // reopened in WABS: S empty, B and T the old day: the date is cleared and nothing is remembered
  const r = S.applied(t, [row('go', '', '2026-01-05', '2026-01-05')], {}, '', 'now');
  assert.deepEqual([r.tender.phases.go.real_on, r.tender.synced['phases.go.real_on']], [null, undefined]);
  assert.ok(!('phases.go.real_on' in r.tender.synced));
  // in sync with B behind (the first sync over a date typed equal to WABS's): only B changes
  const b = S.applied(t, [row('start', '2026-02-01', '2026-01-30', '2026-02-01')], {}, '', 'now');
  assert.deepEqual([b.changed, b.tender.phases.start.real_on, b.tender.synced['phases.start.real_on']], [true, '2026-02-01', '2026-02-01']);
  // edited here, and all in sync: nothing changes, the tender is the same object
  const same = S.applied(t, [row('go', '2026-01-05', '2026-01-05', '2026-01-09')], {}, '', 'now');
  assert.deepEqual([same.changed, same.tender === t], [false, true]);
  // only the title of the instance changed
  assert.equal(S.applied(t, [], {}, 'New', 'now').changed, true);
  assert.equal(t.phases.go.real_on, '2026-01-05'); // the tender given is never changed
});

/* ------------------------------------------------ check ------------------------------------------------ */

test('check: zero, one and many marked tenders; archived and unmarked ones are not read unless named', async () => {
  const empty = await world();
  assert.deepEqual((await SS.check(empty.repo, empty.wabs, null)).tenders, []);
  const { repo, wabs } = await world({ data: {
    'tenders/a.toml': tenderText(),
    'tenders/b.toml': tenderText({ fields: 'archived = true\n' }),
    'tenders/c.toml': tenderText({ sync: false }),
    'tenders/d.toml': tenderText({ phases: 'start = { real_on = 2026-12-14 }\n', synced: '"phases.start.real_on" = "2026-12-14"\n' })
  } });
  const rev = await SS.check(repo, wabs, null);
  assert.deepEqual(rev.tenders.map((e) => [e.id, e.status, e.writes]), [['a', 'needs-sync', true], ['d', 'in-sync', true]]);
  assert.equal(rev.at, '2026-12-22T10:00:01Z');
  const a = rev.tenders[0];
  assert.deepEqual([a.workflow, a.instance, a.path, a.title, a.reason], [WF, INST, 'instances/' + WF + '/' + INST + '.toml', 'Fornecimento de mobiliário', '']);
  assert.deepEqual(rowsOf(a), [['phases.start.real_on', '2026-12-14', '', '', 'update'], ['phases.reqs.real_on', '', '', '', 'in-sync']]);
  const named = await SS.check(repo, wabs, ['b', 'c', 'zz', 'a', 'a']);
  assert.deepEqual(named.tenders.map((e) => [e.id, e.status]), [['b', 'needs-sync'], ['c', 'failed'], ['zz', 'failed'], ['a', 'needs-sync']]);
  assert.match(named.tenders[1].reason, /is not marked for sync/);
  assert.equal(named.tenders[2].reason, 'Tender zz no longer exists.');
  await assert.rejects(SS.check(repo, wabs, 'a'), /Choose the tenders to check/);
});

test('check: the first sync never overwrites a typed date without showing it; never done is empty', async () => {
  const wabsDone = { ['instances/' + WF + '/' + INST + '.toml']: instance({ done: { [START]: '2026-12-14T09:30:00Z' } }) };
  const { repo, wabs } = await world({ wabs: wabsDone, data: {
    'tenders/a.toml': tenderText({ phases: 'start = { real_on = 2026-12-14 }\nreqs = { real_on = 2026-12-01 }\n' }), // typed: equal, and one WABS has not
    'tenders/b.toml': tenderText({ phases: 'start = { real_on = 2026-12-10 }\n' }) // typed: different
  } });
  const rev = await SS.check(repo, wabs, null);
  assert.deepEqual(rowsOf(rev.tenders[0]), [['phases.start.real_on', '2026-12-14', '', '2026-12-14', 'in-sync'], ['phases.reqs.real_on', '', '', '2026-12-01', 'edited-here']]);
  assert.deepEqual([rev.tenders[0].status, rev.tenders[0].writes], ['in-sync', true]);
  assert.deepEqual(rowsOf(rev.tenders[1])[0], ['phases.start.real_on', '2026-12-14', '', '2026-12-10', 'conflict']);
  assert.equal(rev.tenders[1].status, 'needs-sync');
});

test('check: each reason a tender can\'t be compared, said before any path is built from its names', async () => {
  const calls = [];
  const spy = (s) => {
    for (const k of ['list', 'read']) { const f = s[k].bind(s); s[k] = async (p, ...x) => { calls.push(k + ' ' + p); return f(p, ...x); }; }
    return s;
  };
  const reason = async (data, wabsFiles, id = 'a') => {
    const w = await world({ data, wabs: wabsFiles });
    if (data['wabs-sync.toml'] === null) await w.repo.storage.remove('wabs-sync.toml'), await w.repo.load();
    return (await one(w.repo, spy(w.wabs), id)).reason;
  };
  assert.match(await reason({ 'tenders/a.toml': tenderText({ workflow: '../../x' }) }), /names a workflow that is not a WABS id/);
  assert.match(await reason({ 'tenders/a.toml': tenderText({ inst: '../../../etc/passwd' }) }), /names an instance that is not a WABS id/);
  assert.match(await reason({ 'tenders/a.toml': tenderText({ inst: 'a/b' }) }), /names an instance that is not a WABS id/);
  assert.match(await reason({ 'tenders/a.toml': tenderText({ workflow: '' }) }), /names no workflow/);
  assert.match(await reason({ 'tenders/a.toml': tenderText({ inst: '' }) }), /names no instance/);
  assert.deepEqual(calls, []); // nothing of the WABS folder was asked for
  assert.match(await reason({ 'tenders/a.toml': tenderText(), 'wabs-sync.toml': null }), /There is no wabs-sync\.toml in the data folder/);
  assert.match(await reason({ 'tenders/a.toml': tenderText(), 'wabs-sync.toml': 'schema = 2\n' }), /wabs-sync\.toml is not understood/);
  assert.match(await reason({ 'tenders/a.toml': tenderText({ workflow: 'other' }) }), /binds nothing of workflow other/);
  assert.match(await reason({ 'tenders/a.toml': tenderText({ fields: 'lots = 3\n' }) }), /tenders\/a\.toml has a problem that must be fixed/);
  assert.deepEqual(calls, []);
  assert.equal(await reason({ 'tenders/a.toml': tenderText({ inst: 'gone' }) }), 'Instance gone of workflow cprev-template is not in the WABS folder (instances/cprev-template/).');
  const file = 'instances/' + WF + '/' + INST + '.toml';
  assert.match(await reason({ 'tenders/a.toml': tenderText() }, { [file]: 'not toml' }), /instances\/cprev-template\/2026-12-14-fornecimento-de-mobiliario\.toml is not valid TOML/);
  assert.match(await reason({ 'tenders/a.toml': tenderText() }, { [file]: 'schema = 3\n' }), /schema = 3/);
  assert.match(await reason({ 'tenders/a.toml': tenderText() }, { [file]: instance({ workflow: 'other' }) }), /belongs to workflow "other", not "cprev-template"/);
  assert.match(await reason({ 'tenders/a.toml': tenderText() }, { [file]: instance({ done: { [START]: '2026-12-14' } }) }), /done = 2026-12-14.*not a date and time/);
});

test('check: an instance larger than 5 MB is not read into memory; one that can\'t be read says why', async () => {
  const file = 'instances/' + WF + '/' + INST + '.toml';
  const big = await world({ data: { 'tenders/a.toml': tenderText() }, wabs: { [file]: instance({ extra: 'notes = "' + 'x'.repeat(io.MAX_FILE) + '"\n' }) } });
  const maxes = [];
  const read = big.wabs.read.bind(big.wabs);
  big.wabs.read = async (p, max) => { maxes.push(max); return read(p, max); };
  assert.match((await one(big.repo, big.wabs)).reason, /\.toml is larger than 5 MB/);
  assert.deepEqual(maxes, [io.MAX_FILE]);
  const busy = await world({ data: { 'tenders/a.toml': tenderText() } });
  busy.wabs.read = async () => { throw new Error('locked by another program'); };
  assert.match((await one(busy.repo, busy.wabs)).reason, /could not be read: locked by another program\.$/);
  const gone = await world({ data: { 'tenders/a.toml': tenderText() } });
  gone.wabs.list = async () => { throw new Error('permission taken back'); };
  assert.equal((await one(gone.repo, gone.wabs)).reason, 'The WABS folder could not be read: permission taken back.');
});

test('check: the instance is found in the folders of its workflow as WABS finds it: files first, by name, hidden folders skipped', async () => {
  const at = (p) => 'instances/' + WF + '/' + p;
  const text = (title) => instance({ title, done: {} });
  const w = await world({ data: { 'tenders/a.toml': tenderText() }, wabs: {
    [at('B/' + INST + '.toml')]: text('in B'), [at('A/' + INST + '.toml')]: text('in A'), [at('.trash/x.toml')]: text('hidden'),
    [at('A/deeper/x.toml')]: text('x'), ['instances/other/' + INST + '.toml']: text('another workflow')
  } });
  assert.equal((await one(w.repo, w.wabs)).title, 'in A');
  w.wabs.files[at(INST + '.toml')] = { text: text('at the top'), lastModified: 1 };
  assert.equal((await one(w.repo, w.wabs)).title, 'at the top');
  const scan = await SS.scan(w.wabs, WF);
  assert.deepEqual(scan.items.map((x) => x.folder.join('/') + ':' + x.id), [':' + INST, 'A/deeper:x']);
  assert.deepEqual(scan.duplicates.map((x) => x.folder.join('/') + ' of ' + x.of.join('/')), ['A of ', 'B of ']);
  await assert.rejects(SS.scan(w.wabs, '..'), /is not a WABS workflow id/);
});

test('check: a hostile WABS folder can\'t hang the search: depth and number of folders are limited', async () => {
  const w = await world({ data: { 'tenders/a.toml': tenderText() } });
  let lists = 0;
  w.wabs.list = async () => { lists++; return [{ name: 'd', kind: 'dir' }]; }; // a folder in every folder, for ever
  assert.match((await one(w.repo, w.wabs)).reason, /is not in the WABS folder/);
  assert.equal(lists, 1 + SS.MAX_DEPTH + 1); // the WABS folder itself, then the levels
  const wide = await world({ data: { 'tenders/a.toml': tenderText() } });
  wide.wabs.list = async () => Array.from({ length: 1000 }, (_, i) => ({ name: 'd' + i, kind: 'dir' }));
  assert.match((await one(wide.repo, wide.wabs)).reason, /more than 10000 folders; the search stopped/);
});

test('check reads the data folder again first: a change made outside is compared', async () => {
  const { repo, wabs } = await world({ data: { 'tenders/a.toml': tenderText() } });
  await repo.storage.write('tenders/a.toml', tenderText({ phases: 'start = { real_on = 2026-12-14 }\n' }));
  assert.equal((await one(repo, wabs)).rows[0].verdict, 'in-sync');
});

/* ------------------------------------------------ apply ------------------------------------------------ */

test('apply: an editor writes the tender; the next check says in sync and has nothing to write; a viewer can\'t', async () => {
  const { repo, wabs } = await world({ data: { 'tenders/a.toml': tenderText() } });
  const before = snapshot(wabs);
  const rev = await SS.check(repo, wabs, ['a']);
  await assert.rejects(SS.apply(repo, wabs, VIEWER, rev, [{ id: 'a' }]), (e) => e.name === 'Forbidden');
  await assert.rejects(SS.apply(repo, wabs, { role: 'nobody' }, rev, [{ id: 'a' }]), (e) => e.name === 'Forbidden');
  assert.deepEqual(await SS.apply(repo, wabs, EDITOR, rev, [{ id: 'a' }]), { written: ['a'], unchanged: [] });
  assert.equal(repo.storage.files['tenders/a.toml'].text.replace(/\n\n\[\[events\]\][^]*$/, '\n'), 'schema = 1\nstate = "modelacao"\nsync = true\nsync_workflow = "cprev-template"\n' +
    'sync_instance = "2026-12-14-fornecimento-de-mobiliario"\nsync_title = "Fornecimento de mobiliário"\nsynced_at = 2026-12-22T10:00:02Z\n\n' +
    '[phases]\nstart = { real_on = 2026-12-14 }\n\n[synced]\n"phases.start.real_on" = "2026-12-14"\n');
  // the sync is in the tender's journal (SYN-0018), in the same write
  assert.deepEqual(repo.model.tender.get('a').events.map((e) => [e.text, e.from_state, e.to_state]),
    [['Synced with WABS (' + WF + ' / ' + INST + '): Início (real date): — → 2026-12-14', '', '']]);
  const again = await one(repo, wabs);
  assert.deepEqual([again.status, again.writes], ['in-sync', false]);
  assert.deepEqual(await SS.apply(repo, wabs, ADMIN, await SS.check(repo, wabs, ['a']), [{ id: 'a' }]), { written: [], unchanged: ['a'] });
  assert.equal(snapshot(wabs), before); // the WABS folder is never written
});

test('apply: a conflict needs a choice; each choice does what it says; nothing is written without one', async () => {
  const data = { 'tenders/a.toml': tenderText({ phases: 'start = { real_on = 2026-12-10 }\n' }) };
  const { repo, wabs } = await world({ data });
  const before = snapshot(repo.storage);
  const rev = await SS.check(repo, wabs, ['a']);
  for (const choices of [undefined, {}, { 'phases.start.real_on': 'both' }, { 'phases.reqs.real_on': 'wabs' }]) {
    await assert.rejects(SS.apply(repo, wabs, EDITOR, rev, [{ id: 'a', choices }]), /Choose WABS or keep for every field in conflict/);
  }
  // a choice inherited through a key named __proto__ is no choice
  await assert.rejects(SS.apply(repo, wabs, EDITOR, rev, [{ id: 'a', choices: JSON.parse('{"__proto__": {"phases.start.real_on": "wabs"}}') }]), /Choose WABS or keep/);
  assert.equal(snapshot(repo.storage), before);
  await SS.apply(repo, wabs, EDITOR, rev, [{ id: 'a', choices: { 'phases.start.real_on': 'keep' } }]);
  let t = repo.model.tender.get('a');
  assert.deepEqual([t.phases.start.real_on, t.synced['phases.start.real_on']], ['2026-12-10', '2026-12-14']);
  assert.equal((await one(repo, wabs)).rows[0].verdict, 'edited-here');
  const w2 = await world({ data });
  await SS.apply(w2.repo, w2.wabs, EDITOR, await SS.check(w2.repo, w2.wabs, ['a']), [{ id: 'a', choices: { 'phases.start.real_on': 'wabs' } }]);
  t = w2.repo.model.tender.get('a');
  assert.deepEqual([t.phases.start.real_on, t.synced['phases.start.real_on']], ['2026-12-14', '2026-12-14']);
});

test('apply: an activity reopened in WABS clears the date, after the review shows it', async () => {
  const { repo, wabs } = await world({ data: { 'tenders/a.toml': tenderText({ phases: 'start = { due_on = 2026-12-01, real_on = 2026-12-14 }\n', synced: '"phases.start.real_on" = "2026-12-14"\n' }) },
    wabs: { ['instances/' + WF + '/' + INST + '.toml']: instance({ done: {} }) } });
  const rev = await SS.check(repo, wabs, ['a']);
  assert.deepEqual(rowsOf(rev.tenders[0])[0], ['phases.start.real_on', '', '2026-12-14', '2026-12-14', 'update']);
  await SS.apply(repo, wabs, EDITOR, rev, [{ id: 'a' }]);
  const t = repo.model.tender.get('a');
  assert.deepEqual([t.phases.start, Object.keys(t.synced)], [{ due_on: '2026-12-01', real_on: null }, []]);
});

test('apply: refused, with nothing written, when the tender or the instance changed since the check', async () => {
  const file = 'instances/' + WF + '/' + INST + '.toml';
  const cases = [
    // a change of the tender makes it stale; a change of the instance, both tenders that sync with it
    ['the tender\'s date', (w) => w.repo.storage.write('tenders/a.toml', tenderText({ phases: 'start = { real_on = 2026-12-01 }\n' }))],
    ['the remembered value', (w) => w.repo.storage.write('tenders/a.toml', tenderText({ synced: '"phases.start.real_on" = "2026-12-01"\n' }))],
    ['the WABS value', (w) => w.wabs.write(file, instance({ done: { [START]: '2026-12-15T09:30:00Z' } }))],
    ['the instance\'s title', (w) => w.wabs.write(file, instance({ title: 'Renamed', done: { [START]: '2026-12-14T09:30:00Z' } }))],
    ['the instance gone', (w) => w.wabs.remove(file)],
    ['the tender unmarked', (w) => w.repo.storage.write('tenders/a.toml', tenderText({ sync: false }))]
  ];
  const stale = (what) => (/WABS|instance/.test(what) ? 'tenders/a.toml,tenders/b.toml' : 'tenders/a.toml');
  for (const [what, change] of cases) {
    const w = await world({ data: { 'tenders/a.toml': tenderText(), 'tenders/b.toml': tenderText() } });
    const rev = await SS.check(w.repo, w.wabs, null);
    await change(w);
    const before = snapshot(w.repo.storage);
    await assert.rejects(SS.apply(w.repo, w.wabs, EDITOR, rev, [{ id: 'b' }, { id: 'a' }]), (e) => e.name === 'Stale' && /nothing was saved\. Check again\.$/.test(e.message) &&
      e.paths.join() === stale(what), what);
    assert.equal(snapshot(w.repo.storage), before, what);
  }
});

test('apply: a pick that is not in the review, or could not be compared, is refused', async () => {
  const { repo, wabs } = await world({ data: { 'tenders/a.toml': tenderText(), 'tenders/c.toml': tenderText({ sync: false }) } });
  const rev = await SS.check(repo, wabs, ['a', 'c']);
  await assert.rejects(SS.apply(repo, wabs, EDITOR, rev, [{ id: 'x' }]), /Tender x is not in the review/);
  await assert.rejects(SS.apply(repo, wabs, EDITOR, rev, [{ id: 'c' }]), /is not marked for sync/);
  await assert.rejects(SS.apply(repo, wabs, EDITOR, rev, []), /Choose the tenders to sync/);
  await assert.rejects(SS.apply(repo, wabs, EDITOR, null, [{ id: 'a' }]), /Choose the tenders to sync/);
  await assert.rejects(SS.apply(repo, wabs, EDITOR, rev, [{ id: '__proto__' }]), /is not in the review/);
});

test('apply: a failed write leaves the tender as it was; a failure in the middle keeps what was written and says which', async () => {
  const fail = (storage, path) => {
    const write = storage.write.bind(storage);
    storage.write = async (p, t) => { if (p === path) throw new Error('disk full'); return write(p, t); };
  };
  const w = await world({ data: { 'tenders/a.toml': tenderText(), 'tenders/b.toml': tenderText(), 'tenders/c.toml': tenderText() } });
  const rev = await SS.check(w.repo, w.wabs, null);
  fail(w.repo.storage, 'tenders/a.toml');
  const before = snapshot(w.repo.storage);
  await assert.rejects(SS.apply(w.repo, w.wabs, EDITOR, rev, [{ id: 'a' }]), (e) => e.name === 'SyncFailed' && e.written.length === 0 && e.failed === 'a' &&
    /^tenders\/a\.toml could not be saved: .*disk full/.test(e.message));
  assert.equal(snapshot(w.repo.storage), before);
  assert.equal(w.repo.model.tender.get('a').phases.start.real_on, null);
  const w2 = await world({ data: { 'tenders/a.toml': tenderText(), 'tenders/b.toml': tenderText(), 'tenders/c.toml': tenderText() } });
  const rev2 = await SS.check(w2.repo, w2.wabs, null);
  fail(w2.repo.storage, 'tenders/b.toml');
  await assert.rejects(SS.apply(w2.repo, w2.wabs, EDITOR, rev2, [{ id: 'a' }, { id: 'b' }, { id: 'c' }]), (e) => e.name === 'SyncPartial' &&
    e.written.join() === 'a' && e.failed === 'b' && /^tenders\/a\.toml saved, but tenders\/b\.toml could not be saved/.test(e.message));
  assert.deepEqual(['a', 'b', 'c'].map((id) => w2.repo.model.tender.get(id).phases.start.real_on), ['2026-12-14', null, null]);
  // trying again: the first is now in sync and is not written again
  w2.repo.storage.write = MemoryStorage.prototype.write.bind(w2.repo.storage);
  assert.deepEqual(await SS.apply(w2.repo, w2.wabs, EDITOR, await SS.check(w2.repo, w2.wabs, null), ['a', 'b', 'c'].map((id) => ({ id }))),
    { written: ['b', 'c'], unchanged: ['a'] });
});

test('the WABS folder is never written, whatever is checked or applied', async () => {
  const w = await world({ data: { 'tenders/a.toml': tenderText(), 'tenders/b.toml': tenderText({ phases: 'start = { real_on = 2026-12-01 }\n' }) } });
  w.wabs.write = async () => { throw new Error('the WABS folder was written'); };
  w.wabs.remove = async () => { throw new Error('the WABS folder was written'); };
  const rev = await SS.check(w.repo, w.wabs, null);
  const out = await SS.apply(w.repo, w.wabs, EDITOR, rev, [{ id: 'a' }, { id: 'b', choices: { 'phases.start.real_on': 'wabs' } }]);
  assert.deepEqual(out.written, ['a', 'b']);
});

/* ------------------------------------------------ the tender's form ------------------------------------------------ */

test('save_tender: a form without the sync fields keeps them; a tender is marked with a workflow and an instance', async () => {
  const w = await world({ data: { 'tenders/s1.toml': DATA['tenders/s1.toml'] } });
  const repo = w.repo;
  const t = await TS.save_tender(repo, EDITOR, 's1', { state: 'modelacao', reference: '12/UMC/2026', aka: 'Fornecimento de mobiliário', real_start: '2026-12-14' });
  assert.equal(repo.storage.files['tenders/s1.toml'].text, DATA['tenders/s1.toml']);
  assert.equal(t.sync, true);
  const n = await TS.save_tender(repo, EDITOR, null, { state: 'lead', sync: 'on', sync_workflow: ' cprev-template ', sync_instance: INST });
  assert.deepEqual([n.sync, n.sync_workflow, n.sync_instance, n.sync_title, n.synced_at], [true, WF, INST, '', null]);
  const plain = await TS.save_tender(repo, EDITOR, null, { state: 'lead', sync_workflow: '', sync_instance: '' });
  assert.doesNotMatch(repo.storage.files['tenders/' + plain.id + '.toml'].text, /sync/);
});

test('save_tender: the sync fields are checked; what is refused writes nothing', async () => {
  const w = await world({ data: { 'tenders/s1.toml': DATA['tenders/s1.toml'] } });
  const before = snapshot(w.repo.storage);
  const formError = (field, re) => (e) => e.name === 'FormError' && e.errors[field] && re.test(e.errors[field].join(' '));
  const save = (fields) => TS.save_tender(w.repo, EDITOR, 's1', Object.assign({ sync: 'on', sync_workflow: WF, sync_instance: INST }, fields));
  await assert.rejects(save({ sync_workflow: '' }), formError('sync_workflow', /^Este campo é obrigatório\.$/));
  await assert.rejects(save({ sync_instance: '  ' }), formError('sync_instance', /^Este campo é obrigatório\.$/));
  for (const bad of ['../x', 'a/b', 'a\\b', '.x', '-x', 'a b', 'é', 'a..b']) {
    await assert.rejects(save({ sync_instance: bad }), formError('sync_instance', /^Enter a WABS id/), bad);
    await assert.rejects(save({ sync_workflow: bad }), formError('sync_workflow', /^Enter a WABS id/), bad);
  }
  await assert.rejects(save({ sync_instance: 'x'.repeat(201) }), formError('sync_instance', /no máximo 200 /));
  await assert.rejects(TS.save_tender(w.repo, VIEWER, 's1', { sync_workflow: WF }), (e) => e.name === 'Forbidden');
  assert.equal(snapshot(w.repo.storage), before);
});

test('save_tender: another instance or workflow forgets the last sync; unmarking or the same instance keeps it', async () => {
  const w = await world({ data: { 'tenders/s1.toml': DATA['tenders/s1.toml'] } });
  const base = { state: 'modelacao', reference: '12/UMC/2026', aka: 'Fornecimento de mobiliário', real_start: '2026-12-14' };
  const save = (fields) => TS.save_tender(w.repo, EDITOR, 's1', Object.assign({}, base, fields));
  let t = await save({ sync_workflow: WF, sync_instance: INST }); // unmarked: the rest stays
  assert.deepEqual([t.sync, t.sync_title, t.synced_at, Object.keys(t.synced)], [false, 'Fornecimento de mobiliário', '2026-12-14T10:00:00Z', ['phases.start.real_on']]);
  t = await save({ sync: 'on', sync_workflow: WF, sync_instance: INST });
  assert.equal(w.repo.storage.files['tenders/s1.toml'].text, DATA['tenders/s1.toml']);
  t = await save({ sync: 'on', sync_workflow: WF, sync_instance: 'another' });
  assert.deepEqual([t.sync_instance, t.sync_title, t.synced_at, Object.keys(t.synced)], ['another', '', null, []]);
  assert.equal(t.phases.start.real_on, '2026-12-14'); // the tender's own dates stay
  await save({ sync: 'on', sync_workflow: WF, sync_instance: INST });
  await w.repo.storage.write('tenders/s1.toml', DATA['tenders/s1.toml']);
  await w.repo.load();
  t = await save({ sync: 'on', sync_workflow: 'other', sync_instance: INST });
  assert.deepEqual([t.sync_workflow, Object.keys(t.synced)], ['other', []]);
});

test('save_tender: a stored name that is not a WABS id, sent back unchanged, is kept as written (STO-0040)', async () => {
  const w = await world({ data: { 'tenders/a.toml': tenderText({ workflow: 'bad/one', inst: '..' }) } });
  const t = await TS.save_tender(w.repo, EDITOR, 'a', { state: 'modelacao', sync: 'on', sync_workflow: 'bad/one', sync_instance: '..', aka: 'x' });
  assert.deepEqual([t.sync_workflow, t.sync_instance, t.aka], ['bad/one', '..', 'x']);
});

/* ------------------------------------------------ the review of S1 (Fable 5.2) ------------------------------------------------ */

test('a tender re-pointed to another instance while the instances are read is not paired with the old one', async () => {
  const at = (id) => 'instances/' + WF + '/' + id + '.toml';
  const files = { [at('inst-x')]: instance({ id: 'inst-x', title: 'X', done: { [START]: '2026-12-14T09:30:00Z' } }), [at('inst-y')]: instance({ id: 'inst-y', title: 'Y' }) };
  const repoint = (w) => {
    const read = w.wabs.read.bind(w.wabs);
    let done = false;
    w.wabs.read = async (p, max) => {
      const r = await read(p, max);
      if (!done) { done = true; await w.repo.storage.write('tenders/a.toml', tenderText({ inst: 'inst-y' })); await w.repo.refresh(); }
      return r;
    };
  };
  // in a check
  const c = await world({ data: { 'tenders/a.toml': tenderText({ inst: 'inst-x' }) }, wabs: files });
  repoint(c);
  const e = await one(c.repo, c.wabs);
  assert.deepEqual([e.status, e.rows], ['failed', []]);
  assert.match(e.reason, /changed while it was being checked\. Check again\./);
  // in an Apply: nothing of X is written into the tender that now names Y
  const w = await world({ data: { 'tenders/a.toml': tenderText({ inst: 'inst-x' }) }, wabs: files });
  const rev = await SS.check(w.repo, w.wabs, ['a']);
  repoint(w);
  await assert.rejects(SS.apply(w.repo, w.wabs, EDITOR, rev, [{ id: 'a' }]), (x) => x.name === 'Stale');
  assert.equal(w.repo.storage.files['tenders/a.toml'].text, tenderText({ inst: 'inst-y' }));
});

test('apply: a tender changed, re-pointed, unmarked or deleted between two saves is not written; those before it stay', async () => {
  const cases = [
    ['its date', tenderText({ phases: 'start = { real_on = 2026-12-01 }\n' }), /changed meanwhile/],
    ['its instance', tenderText({ inst: 'another' }), /changed meanwhile/],
    ['unmarked', tenderText({ sync: false }), /changed meanwhile/],
    ['deleted', null, /it no longer exists/]
  ];
  for (const [what, text, re] of cases) {
    const w = await world({ data: { 'tenders/a.toml': tenderText(), 'tenders/b.toml': tenderText() } });
    const rev = await SS.check(w.repo, w.wabs, null);
    const save = w.repo.save.bind(w.repo);
    let n = 0;
    w.repo.save = async (changes, opts) => {
      const r = await save(changes, opts);
      if (++n === 1) {
        if (text === null) await w.repo.storage.remove('tenders/b.toml'); else await w.repo.storage.write('tenders/b.toml', text);
        await w.repo.refresh();
      }
      return r;
    };
    await assert.rejects(SS.apply(w.repo, w.wabs, EDITOR, rev, [{ id: 'a' }, { id: 'b' }]),
      (e) => e.name === 'SyncPartial' && e.written.join() === 'a' && e.failed === 'b' && re.test(e.message), what);
    assert.equal(w.repo.storage.files['tenders/b.toml'] ? w.repo.storage.files['tenders/b.toml'].text : null, text, what);
  }
});

test('apply: the choices are checked before anything, without the help of the adapter', async () => {
  const { repo, wabs } = await world({ data: { 'tenders/a.toml': tenderText({ phases: 'start = { real_on = 2026-12-10 }\n' }) } });
  const rev = await SS.check(repo, wabs, ['a']);
  await assert.rejects(SS.apply(repo, wabs, EDITOR, rev, [{ id: 'a', choices: JSON.parse('{"__proto__": {"phases.start.real_on": "wabs"}}') }]),
    (e) => e.name === 'SyncError' && /Choose WABS or keep/.test(e.message));
});

test('apply: a review that was not made by check is refused as one', async () => {
  const { repo, wabs } = await world({ data: { 'tenders/a.toml': tenderText() } });
  const forged = { tenders: [{ id: '../x', status: 'in-sync', rows: [] }] };
  await assert.rejects(SS.apply(repo, wabs, EDITOR, forged, [{ id: '../x' }]), (e) => e.name === 'SyncError' && /is not in the review/.test(e.message));
});

test('check: a tender whose turn comes after it was marked while others were read says it changed', async () => {
  const w = await world({ data: { 'tenders/a.toml': tenderText({ sync: false }), 'tenders/b.toml': tenderText() } });
  const read = w.wabs.read.bind(w.wabs);
  w.wabs.read = async (p, max) => { await w.repo.storage.write('tenders/a.toml', tenderText()); await w.repo.refresh(); return read(p, max); };
  const rev = await SS.check(w.repo, w.wabs, ['b', 'a']);
  assert.deepEqual(rev.tenders.map((e) => e.status), ['needs-sync', 'failed']);
  assert.match(rev.tenders[1].reason, /changed while it was being checked/);
});

test('check: an instance found and then gone, a WABS folder gone, a tender file not understood: each says so', async () => {
  const w = await world({ data: { 'tenders/a.toml': tenderText() } });
  const read = w.wabs.read.bind(w.wabs);
  w.wabs.read = async () => null;
  assert.match((await one(w.repo, w.wabs)).reason, /2026-12-14-fornecimento-de-mobiliario\.toml is no longer in the WABS folder\.$/);
  // saved in another encoding: said so, not read with its accents broken (STO-0014)
  w.wabs.read = async () => ({ text: null, notText: true, size: 9, lastModified: 1 });
  assert.match((await one(w.repo, w.wabs)).reason, /2026-12-14-fornecimento-de-mobiliario\.toml is not UTF-8 text, so it is not read\.$/);
  w.wabs.read = read;
  w.wabs.gone = true;
  assert.match((await one(w.repo, w.wabs)).reason, /^The WABS folder "wabs" is no longer there/);
  const u = await world({ data: { 'tenders/a.toml': 'schema = 2\n' } });
  assert.match((await one(u.repo, u.wabs)).reason, /tenders\/a\.toml is not understood/);
});

test('check: the limit of folders is per workflow: a huge one does not stop the others', async () => {
  const B = 'small';
  const w = await world({ data: {
    'wabs-sync.toml': BINDINGS + '\n[[bindings]]\nworkflow = "small"\nfrom = "activities.A.done"\nto = "phases.go.real_on"\ntype = "date"\n',
    'tenders/a.toml': tenderText(), 'tenders/b.toml': tenderText({ workflow: B, inst: 'i' }) } });
  const list = w.wabs.list.bind(w.wabs);
  w.wabs.list = async (p) => (p.startsWith('instances/' + WF) ? Array.from({ length: 1000 }, (_, i) => ({ name: 'd' + i, kind: 'dir' }))
    : p === 'instances/' + B ? [{ name: 'f', kind: 'dir' }, { name: 'i.toml', kind: 'file' }] : list(p));
  w.wabs.files['instances/' + B + '/i.toml'] = { text: instance({ id: 'i', workflow: B, done: { A: '2026-01-01T10:00:00Z' } }), lastModified: 1 };
  const rev = await SS.check(w.repo, w.wabs, null);
  assert.match(rev.tenders[0].reason, /instances\/cprev-template\/ has more than 10000 folders/);
  assert.deepEqual([rev.tenders[1].status, rev.tenders[1].rows[0].wabs], ['needs-sync', '2026-01-01']);
});

test('a skipped activity is not done; a forced one is; a cancelled instance is compared as any other', () => {
  const day = (body, extra = '') => S.translate({ type: 'date', element: 'A' },
    S.readInstance('schema = 1\nid = "i"\nworkflow = "w"\n' + extra + '[activities.A]\ndone = 2026-01-01T10:00:00Z\n' + body, { workflow: 'w', instance: 'i' }), 'UTC');
  assert.deepEqual(day('skipped = true\n'), { value: '' });
  assert.deepEqual(day('forced = true\n'), { value: '2026-01-01' });
  assert.deepEqual(day('skipped = false\n'), { value: '2026-01-01' });
  assert.match(day('skipped = "yes"\n').error, /skipped = "yes", not true or false/);
  assert.deepEqual(day('', 'cancelled = true\n'), { value: '2026-01-01' });
});

test('[synced] can name a field below a record id, for the bindings of later versions', () => {
  const r = io.parseFile('tenders/9.toml', 'schema = 1\nstate = "go"\n[synced]\n"deliverables.n0mbx2k4w1a7f3q.value" = "x"\n"lots.12.state" = "y"\n');
  assert.deepEqual(errors(r), []);
  assert.match(errors(io.parseFile('tenders/9.toml', 'schema = 1\nstate = "go"\n[synced]\n"-a.b" = "x"\n')).join(), /not a valid key/);
  assert.match(errors(io.parseFile('tenders/9.toml', 'schema = 1\nstate = "go"\n[synced]\n"a.-b" = "x"\n')).join(), /not a valid key/);
});

test('the address of WABS has no character an HTML attribute or a reader could turn into something else', () => {
  for (const u of ['javascript&colon;alert(1)', 'java&#115;cript:x', 'https://x/\u202ecod.exe', 'WABS/\u200f', 'https://x/\u2066', 'https://exämple.org/']) {
    assert.equal(S.isSafeUrl(u), false, JSON.stringify(u));
  }
  assert.equal(S.isSafeUrl('https://x.org/WABS/?a=1&b=2'), true);
});

test('a failed scan of a workflow is made once per check, not once per tender', async () => {
  const tenders = {};
  for (const n of ['a', 'b', 'c', 'd']) tenders['tenders/' + n + '.toml'] = tenderText();
  const { repo, wabs } = await world({ data: tenders });
  let calls = 0;
  const bad = { name: 'W', list: async (p) => { calls++; if (p) throw new Error('boom'); return wabs.list(p); }, read: (p, m) => wabs.read(p, m) };
  const rev = await SS.check(repo, bad, null);
  assert.equal(rev.tenders.length, 4);
  assert.ok(rev.tenders.every((e) => e.status === 'failed'));
  assert.ok(calls <= 3, 'list called ' + calls + ' times');
});

test('a wabs-sync.toml that is only partly read is not used', async () => {
  const bad = BINDINGS + '\n[[bindings]]\nworkflow = "' + WF + '"\nfrom = "activities.X.done"\nto = "phases.reqs.real_on"\n';
  const { repo, wabs } = await world({ data: { 'wabs-sync.toml': bad, 'tenders/a.toml': tenderText() } });
  const e = await one(repo, wabs);
  assert.equal(e.status, 'failed');
  assert.match(e.reason, /wabs-sync.toml/);
});

test('apply: the journal says what was taken and what was kept; nothing when no date changes; at most 300 characters (SYN-0018)', async () => {
  const text = (w, id = 'a') => w.repo.model.tender.get(id).events.map((e) => e.text);
  // a conflict kept: the dates stay, so there is nothing to say
  const data = { 'tenders/a.toml': tenderText({ phases: 'start = { real_on = 2026-12-10 }\n' }) };
  const kept = await world({ data });
  await SS.apply(kept.repo, kept.wabs, EDITOR, await SS.check(kept.repo, kept.wabs, ['a']), [{ id: 'a', choices: { 'phases.start.real_on': 'keep' } }]);
  assert.deepEqual(text(kept), []);
  // a conflict taken: old and new value
  const took = await world({ data });
  await SS.apply(took.repo, took.wabs, EDITOR, await SS.check(took.repo, took.wabs, ['a']), [{ id: 'a', choices: { 'phases.start.real_on': 'wabs' } }]);
  assert.deepEqual(text(took), ['Synced with WABS (' + WF + ' / ' + INST + '): Início (real date): 2026-12-10 → 2026-12-14']);
  // only what is remembered changes (the tender already has the date): no line
  const same = await world({ data: { 'tenders/a.toml': tenderText({ phases: 'start = { real_on = 2026-12-14 }\n' }) } });
  assert.deepEqual((await SS.apply(same.repo, same.wabs, EDITOR, await SS.check(same.repo, same.wabs, ['a']), [{ id: 'a' }])).written, ['a']);
  assert.deepEqual(text(same), []);
  // long workflow and instance ids: the line is cut to 300 characters, ending in an ellipsis
  const rows = [{ to: 'phases.start.real_on', phase: 'start', tender: '2026-12-10', wabs: '2026-12-14', verdict: 'update' }];
  const cut = SS.journalText({ sync_workflow: 'w'.repeat(200), sync_instance: 'i'.repeat(200) }, rows, {}, '');
  assert.equal(Array.from(cut).length, 300);
  assert.ok(cut.endsWith('…'));
  assert.equal(SS.journalText({ sync_workflow: 'w', sync_instance: 'i' }, [], {}, ''), '');
});
