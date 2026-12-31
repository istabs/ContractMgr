// The page "Sync with WABS" (#/tenders/sync, S3): zero, one and many marked tenders; those that need sync, those in
// sync and those that could not be compared; archived ones skipped; a conflict each way; tick boxes; a failure in the
// middle of Apply; each role, a folder for reading, a browser without a WABS folder; hostile text; the list as before.
// @relation(SYN-0015, scope=file)
// @relation(SYN-0016, scope=file)
// @relation(SYN-0017, scope=file)
// @relation(SYN-0022, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const FX = require('./sync-fixture.js');
const ST = require('../app/js/storage.js');
const WF = require('../app/js/ui/wabs-folder.js');
const TP = require('../app/js/ui/pages/tenders.js');
const TS = require('../app/js/ui/pages/tender-sync.js');

const s = (x) => String(x);
const S1 = FX.DATA['tenders/s1.toml'];
const inst = (id) => 'instances/cprev-template/' + id + '.toml';
// a marked tender of instance `id`; real: its Início date; synced: what the last sync copied (none: never synced)
const tender = (id, { real = '2026-12-14', synced = '2026-12-14', archived = false, title = 'Fornecimento de mobiliário' } = {}) =>
  S1.replace(/sync_instance = .*/, 'sync_instance = "' + id + '"').replace(/sync_title = .*/, 'sync_title = ' + JSON.stringify(title))
    .replace('real_on = 2026-12-14 }', 'real_on = ' + real + ' }').replace(/\[synced\]\n"phases.start.real_on" = ".*"/, '[synced]\n"phases.start.real_on" = "' + synced + '"')
    .replace('state = "modelacao"', 'state = "modelacao"' + (archived ? '\narchived = true' : ''));
const done = (d) => ({ Activity_1ubgbsy: d + 'T10:00:00Z' });
const wabsFiles = (o) => Object.fromEntries(Object.entries(o).map(([id, d]) => [inst(id), FX.instance({ id, done: d ? done(d) : {} })]));

// s1: WABS moved Início on (update); s2: in sync; s3: no instance in WABS (could not be compared); s4: archived (skipped);
// s5: changed in both (conflict); s6: a hostile title
const MANY = () => ({
  texts: Object.assign(H.folder({}), FX.DATA, {
    'tenders/s1.toml': tender('i1'), 'tenders/s2.toml': tender('i2'), 'tenders/s3.toml': tender('missing'),
    'tenders/s4.toml': tender('i4', { archived: true }), 'tenders/s5.toml': tender('i5', { real: '2026-12-20' }),
    'tenders/u1.toml': 'schema = 1\nstate = "lead"\n'
  }),
  wabs: WF.readOnly(new ST.MemoryStorage(wabsFiles({ i1: '2026-12-15', i2: '2026-12-14', i4: '2026-12-15', i5: '2026-12-15' }), 'WABS'))
});

async function world(o = {}) {
  const set = o.set || MANY();
  const w = await H.shell(set.texts, o);
  const make = w.make;
  w.calls = [];
  w.make = (hash, x = {}) => Object.assign(make(hash), { demo: x.demo !== false, folderKey: 'k' }, x.ctx || {});
  WF.get = async (ctx, opts) => { w.calls.push(opts || null); return set.wabs; };
  w.page = (x) => s(TS.sync.render(Object.assign(w.make('#/tenders/sync', x), { model: w.repo.model })));
  w.tender = (id) => w.repo.model.tender.get(id);
  TS.reviews.clear();
  return w;
}
const check = (w) => TS.sync.actions['wabs-all-check'](w.make('#/tenders/sync'));
const apply = (w, values) => TS.sync.forms['wabs-apply-all'](w.make('#/tenders/sync'), values);

test('the route and the list: the button only when a tender is marked and not archived, and only for editors', async () => {
  const w = await world();
  const list = (who, m) => s(TP.list.render(H.ctx(m || w.repo.model, { hash: '#/tenders', who: who === undefined ? 'a' : who })));
  assert.match(list('a'), /<a class="button" href="#\/tenders\/sync">Sync with WABS<\/a>/);
  assert.match(list('e'), /Sync with WABS/);
  assert.doesNotMatch(list('v'), /Sync with WABS/);
  assert.doesNotMatch(list(null), /Sync with WABS/);
  // none marked, or only an archived one: the list is as before
  const none = H.model(H.folder({ extra: { 'tenders/u1.toml': 'schema = 1\nstate = "lead"\n' } }));
  const arch = H.model(Object.assign(H.folder({}), FX.DATA, { 'tenders/s1.toml': tender('i1', { archived: true }) }));
  for (const m of [none, arch]) assert.doesNotMatch(list('a', m), /Sync with WABS|tenders\/sync/);
  assert.match(list('a', none), /<a class="button" href="#\/tenders\/types">Procedure types<\/a>\s*<a class="button" href="#\/tenders\/new">New tender<\/a>/);
  assert.equal(require('../app/js/ui/router.js').parse('#/tenders/sync').name, 'tenders:sync');
});

test('the page: counts the marked tenders, archived ones not; Check now only where it can work', async () => {
  const w = await world();
  const out = w.page();
  assert.match(out, /<h1>Sync with WABS<\/h1>/);
  assert.match(out, /4 tenders are marked for sync with WABS and not archived\./);
  assert.match(out, /data-action="wabs-all-check">Check now<\/button>/);
  assert.match(out, /<div id="wabs-all-review" aria-live="polite"><\/div>/);
  // each role
  assert.match(w.page({ ctx: { actor: H.ctx(w.repo.model, { who: 'e' }).actor, can: H.ctx(w.repo.model, { who: 'e' }).can } }), /Check now/);
  for (const who of ['v', null]) {
    const c = H.ctx(w.repo.model, { who });
    assert.match(s(TS.sync.render(Object.assign(c, { demo: true }))), /403 Forbidden/);
  }
  // a folder for reading, and a browser without a WABS folder
  assert.match(w.page({ ctx: { readOnly: true } }), /open for reading only[\s\S]*$/);
  assert.doesNotMatch(w.page({ ctx: { readOnly: true } }), /Check now/);
  const noWabs = s(TS.sync.render(Object.assign(H.ctx(w.repo.model, { hash: '#/tenders/sync' }), { demo: false })));
  assert.match(noWabs, /can't open a second folder/);
  assert.doesNotMatch(noWabs, /Check now/);
  // a viewer's forged click does nothing
  const wv = await world({ who: 'v' });
  await check(wv);
  assert.equal(wv.calls.length, 0);
});

test('zero and one marked tender', async () => {
  const w0 = await world({ set: { texts: H.folder({ extra: { 'tenders/u1.toml': 'schema = 1\nstate = "lead"\n' } }), wabs: MANY().wabs } });
  assert.match(w0.page(), /0 tenders are marked/);
  await check(w0);
  assert.match(w0.page(), /No tender is marked for sync\./);
  assert.doesNotMatch(w0.page(), /data-form="wabs-apply-all"/);
  const set = MANY();
  const w1 = await world({ set: { texts: Object.assign(H.folder({}), FX.DATA, { 'tenders/s1.toml': tender('i1') }), wabs: set.wabs } });
  assert.match(w1.page(), /1 tender is marked/);
  await check(w1);
  const out = w1.page();
  assert.match(out, /1 to sync, 0 in sync, 0 that could not be compared/);
  assert.match(out, /<input type="checkbox" name="t:s1" checked>/);
  await apply(w1, { 't:s1': 'on' });
  assert.deepEqual(w1.log.done, [['Synced 1 tender with WABS.', null]]);
  assert.equal(w1.tender('s1').phases.start.real_on, '2026-12-15');
});

test('Check now: needs sync with rows, in sync as a count, could not be compared with the reason; archived skipped; nothing written', async () => {
  const w = await world();
  await check(w);
  assert.equal(w.log.renders, 1);
  assert.equal(w.tender('s1').phases.start.real_on, '2026-12-14');
  const out = w.page();
  assert.match(out, /2 to sync, 1 in sync, 1 that could not be compared/);
  assert.match(out, /name="t:s1" checked/);
  assert.match(out, /name="t:s5" checked/);
  assert.doesNotMatch(out, /name="t:s2"|name="t:s4"/);
  assert.match(out, /Takes the WABS date/);
  assert.match(out, /Changed in both: choose/);
  assert.match(out, /<h2>Could not be compared<\/h2><ul><li><a href="#\/tenders\/s3">[^<]*<\/a>: Instance missing of workflow cprev-template is not in the WABS folder/);
  assert.doesNotMatch(out, /s4/);
  await TS.sync.actions['wabs-all-close'](w.make('#/tenders/sync'));
  assert.match(w.page(), /<div id="wabs-all-review" aria-live="polite"><\/div>/);
});

for (const [pick, want] of [['wabs', '2026-12-15'], ['keep', '2026-12-20']]) {
  test('Apply: a conflict with "' + pick + '", the tender without a tick left as it is', async () => {
    const w = await world();
    await check(w);
    await apply(w, { 't:s5': 'on', 'c:s5:phases.start.real_on': pick });
    assert.equal(w.log.messages.length, 0, JSON.stringify(w.log.messages));
    assert.deepEqual(w.log.done, [['Synced 1 tender with WABS.', null]]);
    assert.equal(w.tender('s5').phases.start.real_on, want);
    assert.equal(w.tender('s1').phases.start.real_on, '2026-12-14', 'not ticked: not written');
    assert.equal(TS.reviews.size, 0);
    await check(w);
    assert.match(w.page(), /1 to sync, 2 in sync, 1 that could not/);
  });
}

test('Apply: nothing ticked, or a conflict without a choice: nothing is written', async () => {
  const w = await world();
  await check(w);
  await apply(w, {});
  assert.deepEqual(w.log.say[0], ['Tick at least one tender to apply.', 'error']);
  assert.equal(TS.reviews.size, 1, 'the review stays');
  for (const values of [{ 't:s1': 'on', 't:s5': 'on' }, { 't:s5': 'on', 'c:s5:phases.start.real_on': 'both' }, { 't:s5': 'on', 'c:s5:__proto__': 'wabs' }]) {
    await apply(w, values);
    assert.equal(w.log.done.length, 0, JSON.stringify(values));
    assert.equal(w.tender('s1').phases.start.real_on, '2026-12-14');
    assert.equal(w.tender('s5').phases.start.real_on, '2026-12-20');
    await check(w);
  }
  // a tick for a tender that is not in the review (or could not be compared) is ignored
  await apply(w, { 't:s2': 'on', 't:s3': 'on', 't:s4': 'on', 't:u1': 'on' });
  assert.deepEqual(w.log.say[w.log.say.length - 1], ['Tick at least one tender to apply.', 'error']);
});

test('Apply: both ticked; a failure in the middle leaves the first written, says which, and drops the review', async () => {
  const set = MANY();
  const mem = new ST.MemoryStorage(set.texts, 'data');
  const w = await world({ set, storage: mem });
  await check(w);
  const write = mem.write.bind(mem);
  mem.write = async (p, t) => { if (p === 'tenders/s5.toml') throw new Error('disk full'); return write(p, t); };
  await apply(w, { 't:s1': 'on', 't:s5': 'on', 'c:s5:phases.start.real_on': 'wabs' });
  assert.equal(w.log.done.length, 0);
  assert.match(JSON.stringify(w.log.messages), /tenders\/s1.toml saved, but tenders\/s5.toml could not be saved/);
  assert.equal(w.tender('s1').phases.start.real_on, '2026-12-15');
  assert.equal(w.tender('s5').phases.start.real_on, '2026-12-20');
  assert.equal(TS.reviews.size, 0);
  assert.equal(w.log.renders >= 2, true, 'drawn again');
  mem.write = write;
  await check(w);
  assert.match(w.page(), /1 to sync, 2 in sync/);
});

test('Apply: stale when the tender or WABS changed since the check; no review; a viewer', async () => {
  const set = MANY();
  const w = await world({ set });
  await check(w);
  await w.repo.storage.write('tenders/s1.toml', tender('i1', { real: '2026-12-18' }));
  await apply(w, { 't:s1': 'on', 't:s5': 'on', 'c:s5:phases.start.real_on': 'wabs' });
  assert.equal(w.log.done.length, 0);
  assert.match(JSON.stringify(w.log.messages), /changed since the check|Check again/);
  assert.equal(w.tender('s5').phases.start.real_on, '2026-12-20');
  const w2 = await world();
  await apply(w2, { 't:s1': 'on' });
  assert.equal(w2.log.renders, 1);
  assert.equal(w2.calls.length, 0);
  const wv = await world({ who: 'v' });
  TS.reviews.set('k', await require('../app/js/services/sync.js').check(wv.repo, MANY().wabs, null));
  await apply(wv, { 't:s1': 'on' });
  assert.equal(wv.log.done.length, 0);
  assert.equal(wv.tender('s1').phases.start.real_on, '2026-12-14');
});

test('hostile titles, instance titles and reasons are text; Use another WABS folder asks to choose', async () => {
  const set = MANY();
  set.texts['tenders/s1.toml'] = tender('i1', { title: H.HOSTILE });
  set.wabs = WF.readOnly(new ST.MemoryStorage(Object.assign(wabsFiles({ i1: '2026-12-15' }), { [inst('i1')]: FX.instance({ id: 'i1', title: H.HOSTILE, done: done('2026-12-15') }) }), 'WABS'));
  const w = await world({ set });
  await check(w);
  const out = w.page();
  assert.ok(out.includes(H.ESCAPED) && !out.includes(H.HOSTILE));
  await TS.sync.actions['wabs-all-other'](w.make('#/tenders/sync'));
  assert.deepEqual(w.calls[w.calls.length - 1], { choose: true });
  // a WABS folder that can't be opened: said, nothing changes
  WF.get = async () => { throw new Error('no access'); };
  const before = TS.reviews.get('k');
  await check(w);
  assert.match(w.log.say[0][0], /The WABS folder could not be opened: no access/);
  assert.equal(TS.reviews.get('k'), before);
});

// ---- fixes of the final review

test('Apply with a conflict left unchosen keeps the review, so the choices already made are not lost', async () => {
  const w = await world();
  await check(w);
  await apply(w, { 't:s1': 'on', 't:s5': 'on' });
  assert.equal(w.log.done.length, 0);
  assert.match(w.log.say[w.log.say.length - 1][0], /Choose WABS or keep for every field in conflict/);
  assert.equal(TS.reviews.size, 1);
  assert.equal(w.tender('s1').phases.start.real_on, '2026-12-14');
});

test('a folder open for reading says why nothing can be synced, not 403; a viewer still gets 403', async () => {
  const w = await world();
  const c = Object.assign(H.ctx(w.repo.model, { hash: '#/tenders/sync', who: 'a', readOnly: true }), { demo: true });
  assert.ok(!c.can.edit);
  assert.match(s(TS.sync.render(c)), /open for reading only/);
  assert.match(s(TS.sync.render(Object.assign(H.ctx(w.repo.model, { who: 'v' }), { demo: true }))), /403 Forbidden/);
});

test('an entry in sync whose file would still change (a date typed to equal WABS) is listed and can be applied', async () => {
  const set = MANY();
  set.texts['tenders/s1.toml'] = tender('i1', { real: '2026-12-15', synced: '2026-12-14' }); // tender = WABS, B behind
  const w = await world({ set });
  await check(w);
  assert.match(w.page(), /name="t:s1" checked/);
  await apply(w, { 't:s1': 'on' });
  assert.deepEqual(w.log.done, [['Synced 1 tender with WABS.', null]]);
  assert.equal(w.tender('s1').synced['phases.start.real_on'], '2026-12-15');
});

test('a review kept for an editor is not drawn for a viewer or nobody', async () => {
  const w = await world();
  await TP.detail.actions['wabs-sync'](w.make('#/tenders/s1'));
  assert.match(w.page.call(w, undefined) && s(TP.detail.render(Object.assign(w.make('#/tenders/s1'), { model: w.repo.model }))), /sync-review/);
  for (const who of ['v', null]) {
    const c = Object.assign(H.ctx(w.repo.model, { who, hash: '#/tenders/s1' }), { demo: true, folderKey: 'k' });
    assert.doesNotMatch(s(TP.detail.render(c)), /sync-review|wabs-apply/);
  }
});

test('the list marks every tender marked for sync, and only those', async () => {
  const w = await world();
  const list = (who) => s(TP.list.render(H.ctx(w.repo.model, { hash: '#/tenders?group=all', who })));
  for (const who of ['a', 'e', 'v']) {
    const marks = list(who).match(/class="muted sync-mark"/g) || [];
    assert.equal(marks.length, 5, who); // s1, s2, s3, s4 (archived) and s5; u1 is not marked
  }
  assert.match(list('a'), /title="Marked for sync with WABS"/);
  const none = H.model(H.folder({ extra: { 'tenders/u1.toml': 'schema = 1\nstate = "lead"\n' } }));
  assert.doesNotMatch(s(TP.list.render(H.ctx(none, { hash: '#/tenders', who: 'a' }))), /sync-mark/);
});

test('entries of WABS in the combined review: below each tender, ticked; only the ticked ones of the ticked tenders are imported', async () => {
  const at = '2026-12-14T09:40:00Z', el = 'Activity_1ubgbsy';
  const set = () => ({
    texts: Object.assign(H.folder({}), FX.DATA, { 'wabs-sync.toml': FX.DATA['wabs-sync.toml'] + FX.JOURNAL_BINDING, 'tenders/s1.toml': tender('i1'), 'tenders/s2.toml': tender('i2'), 'tenders/s3.toml': tender('i3') }),
    wabs: WF.readOnly(new ST.MemoryStorage({
      [inst('i1')]: FX.instance({ id: 'i1', done: done('2026-12-14'), journal: [{ el, id: 'j1', at, text: 'um' }, { el, id: 'j2', at, text: 'dois' }] }),
      [inst('i2')]: FX.instance({ id: 'i2', done: done('2026-12-14'), journal: [{ el, id: 'j1', at, text: 'três' }] }),
      [inst('i3')]: FX.instance({ id: 'i3', done: done('2026-12-14') })
    }, 'WABS'))
  });
  const w = await world({ set: set() });
  assert.match(w.page(), /So do the entries of the journals of its activities, as notes of the tender\. Nothing is written until Apply/);
  await check(w);
  const out = w.page();
  assert.match(out, /2 to sync, 1 in sync, 0 that could not/);
  for (const name of ['j:s1:j1', 'j:s1:j2', 'j:s2:j1']) assert.match(out, new RegExp('<input type="checkbox" name="' + name + '" checked'));
  assert.doesNotMatch(out, /<td>journal\.j/);
  await apply(w, { 't:s1': 'on', 'j:s1:j2': 'on', 'j:s2:j1': 'on' }); // s2 is not ticked
  assert.deepEqual(w.log.done, [['Synced 1 tender with WABS. 1 journal entry imported.', null]]);
  assert.deepEqual([w.tender('s1').journal.map((e) => e.description), w.tender('s2').journal.length], [['dois'], 0]);
  await check(w);
  await apply(w, { 't:s1': 'on' });
  assert.equal(w.log.done[1][0], 'Nothing changed: no journal entry was ticked.');
  await check(w);
  await apply(w, { 't:s1': 'on', 't:s2': 'on', 'j:s1:j1': 'on', 'j:s2:j1': 'on' });
  assert.equal(w.log.done[2][0], 'Synced 2 tenders with WABS. 2 journal entries imported.');
  await check(w);
  assert.match(w.page(), /0 to sync, 3 in sync/);
});

test('without the journal bound the page says what it said', async () => {
  const w = await world();
  assert.match(w.page(), /come from the WABS instance each tender names\. Nothing is written until Apply; WABS is only read\.<\/p>/);
  await check(w);
  assert.doesNotMatch(w.page(), /sync-entries|name="j:|So do the entries/);
});
