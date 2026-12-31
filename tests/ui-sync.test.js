// The screens of the sync with WABS (S2): the WABS folder seen read-only, the form's "Sync with WABS" group and its
// Choose…, the tender page's WABS line, Sync, the review in place and Apply; each role, a folder open for reading, a
// browser that can't choose a folder; a conflict resolved each way, a stale review, an instance that is not there;
// hostile names, titles and addresses from either folder; the demonstration's WABS folder.
// @relation(SYN-0011, scope=file)
// @relation(SYN-0012, scope=file)
// @relation(SYN-0013, scope=file)
// @relation(SYN-0014, scope=file)
// @relation(SYN-0022, scope=file)
// @relation(SYN-0023, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const FX = require('./sync-fixture.js');
const ST = require('../app/js/storage.js');
const WF = require('../app/js/ui/wabs-folder.js');
const SS = require('../app/js/services/sync.js');
const TP = require('../app/js/ui/pages/tenders.js');

const s = (x) => String(x);
const INST = 'instances/cprev-template/2026/2026-12-14-fornecimento-de-mobiliario.toml';
// The data folder: the fixture's binding file and marked tender s1, an unmarked tender u1
const UNMARKED = 'schema = 1\nreference = "1/UMC/2026"\naka = "Sem sync"\nstate = "lead"\n';
const data = (extra = {}) => Object.assign(H.folder({ extra: { 'tenders/u1.toml': UNMARKED } }), FX.DATA, extra);
// WABS: Start done on 2026-12-15 (the tender has 2026-12-14 and so did the last sync: an update) and Modelação done
// (the tender has none: an update)
const wabsFiles = (done = { Activity_1ubgbsy: '2026-12-15T10:00:00Z', Activity_075jb38: '2026-12-16T10:00:00Z' }, extra = {}) =>
  Object.assign({ [INST]: FX.instance({ done }) }, extra);
const wabsOf = (files) => WF.readOnly(new ST.MemoryStorage(files || wabsFiles(), 'WABS'));

// The shell, with WF.get answering `wabs` (or throwing it when it is an error); demo: a WABS folder is available
async function world(opts = {}) {
  const w = await H.shell(opts.texts || data(), opts);
  const wabs = opts.wabs || wabsOf();
  const make = w.make;
  w.calls = [];
  w.make = (hash, o = {}) => Object.assign(make(hash), { demo: o.demo !== false, folderKey: 'k' }, o.ctx || {});
  WF.get = async (ctx, o) => { w.calls.push(o || null); if (wabs instanceof Error) throw wabs; return wabs; };
  w.page = (id, o) => s(TP.detail.render(Object.assign(w.make('#/tenders/' + id, o), { model: w.repo.model })));
  w.tender = (id) => w.repo.model.tender.get(id);
  TP.reviews.clear();
  return w;
}
const fresh = (texts, o = {}) => H.ctx(H.model(texts), o);

// ---- the WABS folder

test('wabs-folder.readOnly: lists and reads; write and remove throw and nothing is written (SYN-0009)', async () => {
  const mem = new ST.MemoryStorage({ 'a.toml': 'x = 1\n' }, 'W');
  const ro = WF.readOnly(mem);
  assert.equal(ro.readOnly, true);
  assert.equal(ro.wabs, true);
  assert.equal(ro.name, 'W');
  assert.equal((await ro.read('a.toml')).text, 'x = 1\n');
  assert.deepEqual((await ro.list('')).map((e) => e.name), ['a.toml']);
  await assert.rejects(ro.write('a.toml', 'y'), /only read/);
  await assert.rejects(ro.write('b.toml', 'y'), /only read/);
  await assert.rejects(ro.remove('a.toml'), /only read/);
  assert.equal((await mem.read('a.toml')).text, 'x = 1\n');
  assert.equal(await mem.read('b.toml'), null);
});

test('wabs-folder: remembered per data folder; available in the demonstration and in browsers that choose folders', () => {
  assert.equal(WF.storeKey('abc'), 'wabs:abc');
  assert.notEqual(WF.storeKey('a'), WF.storeKey('b'));
  assert.equal(WF.available({ demo: true }), true);
  assert.equal(WF.available({ demo: false }), ST.canPick === true);
  assert.equal(WF.available(null), false);
});

// ---- the form

test('form: no binding file and no sync field: no group, as before (SYN-0012)', () => {
  const texts = H.folder({ extra: { 'tenders/u1.toml': UNMARKED } });
  for (const hash of ['#/tenders/new', '#/tenders/u1/edit']) {
    const out = s((hash.endsWith('new') ? TP.create : TP.edit).render(fresh(texts, { hash, who: 'e' })));
    assert.match(out, /<h2>Workflow<\/h2>/);
    assert.doesNotMatch(out, /Sync with WABS|sync_workflow|wabs-choose/);
  }
});

test('form: the group with the binding file (also unreadable) or a tender with sync fields; its values; Choose… only where a WABS folder can be had', () => {
  const withFile = data();
  const out = s(TP.edit.render(Object.assign(fresh(withFile, { hash: '#/tenders/s1/edit', who: 'e' }), { demo: true })));
  assert.match(out, /<h2>Sync with WABS<\/h2>/);
  assert.match(out, /<input type="checkbox" name="sync" id="id_sync" checked>/);
  assert.match(out, /name="sync_workflow"[^>]*value="cprev-template"/);
  assert.match(out, /name="sync_instance"[^>]*value="2026-12-14-fornecimento-de-mobiliario"/);
  assert.match(out, /maxlength="200"/);
  assert.match(out, /data-action="wabs-choose">Choose…<\/button>/);
  assert.match(out, /<div id="wabs-choices" aria-live="polite"><\/div>/);
  // an unmarked tender of a folder with the binding file: the group, empty
  const u = s(TP.edit.render(fresh(withFile, { hash: '#/tenders/u1/edit', who: 'a' })));
  assert.match(u, /<h2>Sync with WABS<\/h2>/);
  assert.match(u, /<input type="checkbox" name="sync" id="id_sync">/);
  assert.doesNotMatch(u, /wabs-choose/, 'no WABS folder can be had in this browser');
  // a binding file that can't be read still shows it
  const bad = s(TP.create.render(fresh(data({ 'wabs-sync.toml': 'schema = [' }), { hash: '#/tenders/new', who: 'e' })));
  assert.match(bad, /<h2>Sync with WABS<\/h2>/);
  // a tender with sync fields and no binding file
  const texts = H.folder({ extra: { 'tenders/s1.toml': FX.DATA['tenders/s1.toml'] } });
  assert.match(s(TP.edit.render(fresh(texts, { hash: '#/tenders/s1/edit', who: 'e' }))), /<h2>Sync with WABS<\/h2>/);
});

test('Choose…: workflows with instances and their folders; the unbound said; a hostile folder name is text; the limit', async () => {
  const wabs = wabsOf(Object.assign(wabsFiles(), {
    'instances/cprev-template/2027-01-01-a.toml': FX.instance({ id: '2027-01-01-a' }),
    'instances/other/x1.toml': FX.instance({ id: 'x1', workflow: 'other' }),
    'instances/other/<img src=x onerror=alert(1)>/x2.toml': FX.instance({ id: 'x2', workflow: 'other' }),
    'instances/bad name/z.toml': 'x',
    'instances/empty/.keep': ''
  }));
  const m = H.model(data());
  const c = await SS.choices(m, wabs, 500);
  assert.deepEqual(c.workflows.map((w) => [w.workflow, w.bound, w.items.map((x) => x.folder.concat(x.id).join('/'))]), [
    ['cprev-template', true, ['2027-01-01-a', '2026/2026-12-14-fornecimento-de-mobiliario']],
    ['empty', false, []],
    ['other', false, ['x1', '<img src=x onerror=alert(1)>/x2']]
  ]);
  assert.equal(c.more, 0);
  const out = s(TP.choicesHtml(c));
  assert.doesNotMatch(out, /<img/);
  assert.match(out, /&lt;img src=x onerror=alert\(1\)&gt;\/x2/);
  assert.match(out, /data-action="wabs-pick" data-workflow="cprev-template" data-instance="2027-01-01-a"/);
  assert.match(out, /<strong>other<\/strong> <span class="muted">\(wabs-sync.toml binds nothing of it\)<\/span>/);
  assert.match(out, /<p class="muted">No instance.<\/p>/);
  // the limit: one listed, one more in the same workflow; at two the other workflows are not searched
  const one = await SS.choices(m, wabs, 1);
  assert.deepEqual([one.workflows.length, one.workflows[0].items.length, one.more, one.unsearched], [1, 1, 1, 2]);
  assert.match(s(TP.choicesHtml(one)), /More workflows \(2\) and their instances not listed/);
  assert.match(s(TP.choicesHtml({ workflows: [], more: 2, unsearched: 0 })), /2 more not listed: type the instance id\./);
  // none, and a WABS folder that isn't one
  assert.match(s(TP.choicesHtml({ workflows: [], more: 0 })), /no workflow with instances/);
  assert.deepEqual(await SS.choices(m, wabsOf({ 'x.txt': '' }), 10), { workflows: [], more: 0, unsearched: 0 });
});

test('Choose… and a choice: the list in the form; the choice fills both fields and marks the tender', async () => {
  const w = await world();
  const box = { innerHTML: '' }, inputs = { sync_workflow: { value: '' }, sync_instance: { value: '' }, sync: { checked: false } };
  const doc = { getElementById: (id) => (id === 'wabs-choices' ? box : null) };
  await TP.edit.actions['wabs-choose'](w.make('#/tenders/s1/edit'), { ownerDocument: doc });
  assert.equal(w.calls.length, 1, 'the WABS folder is asked for from the click');
  assert.match(box.innerHTML, /2026-12-14-fornecimento-de-mobiliario/);
  const form = { querySelector: (q) => (q === '#wabs-choices' ? box : inputs[/name="([^"]+)"/.exec(q)[1]]) };
  const el = { closest: () => form, getAttribute: (a) => ({ 'data-workflow': 'cprev-template', 'data-instance': 'i2' })[a] };
  TP.create.actions['wabs-pick'](w.make('#/tenders/new'), el);
  assert.deepEqual([inputs.sync_workflow.value, inputs.sync_instance.value, inputs.sync.checked], ['cprev-template', 'i2', true]);
  assert.equal(box.innerHTML, '');
  // the person closes the chooser: nothing said, nothing shown
  const w2 = await world({ wabs: Object.assign(new Error('closed'), { name: 'AbortError' }) });
  const box2 = { innerHTML: '' };
  await TP.edit.actions['wabs-choose'](w2.make('#/tenders/s1/edit'), { ownerDocument: { getElementById: () => box2 } });
  assert.equal(box2.innerHTML, '');
  assert.deepEqual(w2.log.say, []);
  // a folder that can't be had: said
  const w3 = await world({ wabs: new Error('no access') });
  await TP.edit.actions['wabs-choose'](w3.make('#/tenders/s1/edit'), { ownerDocument: { getElementById: () => box2 } });
  assert.match(w3.log.say[0][0], /The WABS folder could not be opened: no access/);
});

// ---- the tender page

test('page: an unmarked tender has no WABS line nor review (SYN-0014)', async () => {
  const w = await world();
  for (const who of ['a', 'e', 'v', null]) {
    const out = w.page('u1', { ctx: { actor: H.ctx(w.repo.model, { who }).actor } });
    assert.doesNotMatch(out, /WABS|wabs-/);
  }
});

test('page: the WABS line, its link to the instance in a new tab, the last sync; Sync only for editors where a WABS folder can be had', async () => {
  const w = await world();
  const out = w.page('s1');
  assert.match(out, /<dt>WABS<\/dt><dd><a href="https:\/\/istabs.github.io\/WABS\/#\/w\/cprev-template\/i\/2026-12-14-fornecimento-de-mobiliario" target="_blank" rel="noopener noreferrer" title="Opens [^"]+">Fornecimento de mobiliário<\/a>/);
  assert.match(out, /last synced 2026-12-14 10:00/);
  assert.match(out, /<button type="button" data-action="wabs-sync">Sync<\/button>/);
  assert.match(out, /<div id="wabs-review" aria-live="polite"><\/div>/);
  for (const [who, ro, demo] of [['v', false, true], [null, false, true], ['a', true, true], ['e', false, false]]) {
    const c = H.ctx(w.repo.model, { who, readOnly: ro, hash: '#/tenders/s1' });
    const p = s(TP.detail.render(Object.assign(c, { demo })));
    assert.match(p, /<dt>WABS<\/dt>/, who + ' sees the line');
    assert.doesNotMatch(p, /data-action="wabs-sync"/, [who, ro, demo].join());
  }
});

test('page: never synced, no title yet, an address that is not safe, hostile title and ids from the folder', async () => {
  const t = FX.DATA['tenders/s1.toml'].replace(/sync_title = .*\n/, '').replace(/synced_at = .*\n/, '');
  let w = await world({ texts: data({ 'tenders/s1.toml': t }) });
  let out = w.page('s1');
  assert.match(out, />cprev-template \/ 2026-12-14-fornecimento-de-mobiliario<\/a>/);
  assert.match(out, /never synced/);
  for (const url of ['javascript:alert(1)', '//evil.example/', 'data:text/html,x', 'https://x/&#106;']) {
    w = await world({ texts: data({ 'wabs-sync.toml': FX.DATA['wabs-sync.toml'].replace(/url = .*/, 'url = ' + JSON.stringify(url)) }) });
    out = w.page('s1');
    assert.doesNotMatch(out, /<a href="[^"]*(javascript|evil|data:|&#)/, url);
    assert.match(out, /<dt>WABS<\/dt><dd>Fornecimento de mobiliário /);
  }
  // an address with quotes and brackets stays inside its attribute
  w = await world({ texts: data({ 'wabs-sync.toml': FX.DATA['wabs-sync.toml'].replace(/url = .*/, 'url = "https://x/\\"><script>"') }) });
  out = w.page('s1');
  assert.doesNotMatch(out, /<script>/);
  assert.match(out, /<a href="https:\/\/x\/&quot;&gt;&lt;script&gt;#\/w\//);
  w = await world({ texts: data({ 'tenders/s1.toml': FX.DATA['tenders/s1.toml'].replace(/sync_title = .*/, 'sync_title = ' + JSON.stringify(H.HOSTILE)) }) });
  out = w.page('s1');
  assert.ok(out.includes(H.ESCAPED));
  assert.ok(!out.includes(H.HOSTILE));
});

// ---- Sync, the review and Apply

test('Sync: the review in place, nothing written; updates are listed and Apply takes them', async () => {
  const w = await world();
  await TP.detail.actions['wabs-sync'](w.make('#/tenders/s1'));
  assert.equal(w.log.renders, 1);
  assert.equal(w.tender('s1').phases.start.real_on, '2026-12-14', 'nothing written');
  const out = w.page('s1');
  assert.match(out, /<h3>Sync with WABS: Fornecimento de mobiliário<\/h3>/);
  assert.match(out, /<td>Início \(real date\)<\/td><td class="nowrap">2026-12-15<\/td><td class="nowrap">2026-12-14<\/td><td class="nowrap">2026-12-14<\/td>\s*<td>Takes the WABS date<\/td>/);
  assert.match(out, /<td>Requisitos \(real date\)<\/td><td class="nowrap">2026-12-16<\/td><td class="nowrap">—<\/td><td class="nowrap">—<\/td>/);
  assert.match(out, /<form method="post" data-form="wabs-apply">/);
  assert.match(out, /<button type="submit">Apply<\/button> <button type="button" data-action="wabs-close">Cancel<\/button>/);
  assert.doesNotMatch(out, /type="radio"/);
  await TP.detail.forms['wabs-apply'](w.make('#/tenders/s1'), {});
  assert.deepEqual(w.log.done, [["Synced '12/UMC/2026 - Fornecimento de mobiliário' with WABS.", null]]);
  assert.equal(w.tender('s1').phases.start.real_on, '2026-12-15');
  assert.equal(w.tender('s1').phases.reqs.real_on, '2026-12-16');
  assert.equal(TP.reviews.size, 0);
  // checked again: in sync, nothing to change, no Apply
  await TP.detail.actions['wabs-sync'](w.make('#/tenders/s1'));
  const again = w.page('s1');
  assert.match(again, /In sync with WABS: nothing to change\./);
  assert.doesNotMatch(again, /wabs-apply/);
  assert.match(again, /data-action="wabs-close">Close<\/button>/);
  await TP.detail.actions['wabs-close'](w.make('#/tenders/s1'));
  assert.match(w.page('s1'), /<div id="wabs-review" aria-live="polite"><\/div>/);
});

// The tender changed Início to 2026-12-20 after the last sync (2026-12-14), WABS says 2026-12-15: a conflict
const conflicted = () => data({ 'tenders/s1.toml': FX.DATA['tenders/s1.toml'].replace('start = { real_on = 2026-12-14 }', 'start = { real_on = 2026-12-20 }') });

for (const [pick, want] of [['wabs', '2026-12-15'], ['keep', '2026-12-20']]) {
  test('a conflict resolved with "' + pick + '": the radios are required; the tender has ' + want, async () => {
    const w = await world({ texts: conflicted() });
    await TP.detail.actions['wabs-sync'](w.make('#/tenders/s1'));
    const out = w.page('s1');
    assert.match(out, /Changed in both: choose/);
    assert.match(out, /<input type="radio" name="c:phases.start.real_on" value="wabs" required> WABS/);
    assert.match(out, /<input type="radio" name="c:phases.start.real_on" value="keep" required> Keep this tender's/);
    await TP.detail.forms['wabs-apply'](w.make('#/tenders/s1'), { 'c:phases.start.real_on': pick });
    assert.equal(w.log.messages.length, 0, JSON.stringify(w.log.messages));
    assert.equal(w.tender('s1').phases.start.real_on, want);
    assert.equal(w.tender('s1').phases.reqs.real_on, '2026-12-16');
    assert.equal(w.tender('s1').synced['phases.start.real_on'], '2026-12-15', 'the WABS value is remembered either way');
  });
}

test('Apply: a conflict without a choice, or a choice that is neither, is refused and nothing is written', async () => {
  for (const values of [{}, { 'c:phases.start.real_on': 'both' }, { 'c:__proto__': 'wabs' }]) {
    const w = await world({ texts: conflicted() });
    await TP.detail.actions['wabs-sync'](w.make('#/tenders/s1'));
    await TP.detail.forms['wabs-apply'](w.make('#/tenders/s1'), values);
    assert.equal(w.log.done.length, 0, JSON.stringify(values));
    assert.equal(w.log.messages.length, 1);
    assert.equal(w.tender('s1').phases.start.real_on, '2026-12-20');
    assert.equal(TP.reviews.size, 0, 'the review goes: the next Sync checks again');
  }
});

test('Apply: stale when WABS or the tender changed since the review; each role; no review', async () => {
  const files = wabsFiles();
  const w = await world({ wabs: wabsOf(files) });
  await TP.detail.actions['wabs-sync'](w.make('#/tenders/s1'));
  files[INST] = FX.instance({ done: { Activity_1ubgbsy: '2026-12-17T10:00:00Z' } });
  // the MemoryStorage holds its own copy: write through it
  const w2 = await world({ wabs: wabsOf(files) });
  await TP.detail.actions['wabs-sync'](w2.make('#/tenders/s1'));
  await w2.repo.storage.write('tenders/s1.toml', FX.DATA['tenders/s1.toml'].replace('2026-12-14 }', '2026-12-18 }'));
  await TP.detail.forms['wabs-apply'](w2.make('#/tenders/s1'), {});
  assert.equal(w2.log.done.length, 0);
  assert.match(JSON.stringify(w2.log.messages), /[Cc]heck again|changed/);
  assert.equal(w2.tender('s1').phases.start.real_on, '2026-12-18');
  // viewers: the service refuses even a forged submit
  for (const who of ['v', null]) {
    const wv = await world({ who });
    TP.reviews.set('k\u0000s1', await SS.check(wv.repo, wabsOf(), ['s1']));
    await TP.detail.forms['wabs-apply'](wv.make('#/tenders/s1'), {});
    assert.equal(wv.log.done.length, 0);
    assert.equal(wv.tender('s1').phases.start.real_on, '2026-12-14');
  }
  // no review (closed in another tab): the page is drawn again, nothing written
  const w3 = await world();
  await TP.detail.forms['wabs-apply'](w3.make('#/tenders/s1'), {});
  assert.equal(w3.log.renders, 1);
  assert.equal(w3.calls.length, 0);
});

test('Sync: an instance that is not in the WABS folder, or a tender that can\'t be compared, gives the reason', async () => {
  const w = await world({ wabs: wabsOf({ 'instances/cprev-template/other.toml': FX.instance({ id: 'other' }) }) });
  await TP.detail.actions['wabs-sync'](w.make('#/tenders/s1'));
  const out = w.page('s1');
  assert.match(out, /<p class="msg error">Instance 2026-12-14-fornecimento-de-mobiliario of workflow cprev-template is not in the WABS folder/);
  assert.match(out, /data-action="wabs-close">Close<\/button> <button type="button" data-action="wabs-other">Use another WABS folder…<\/button>/);
  assert.doesNotMatch(out, /wabs-apply/);
  // Use another WABS folder… asks to choose
  await TP.detail.actions['wabs-other'](w.make('#/tenders/s1'));
  assert.deepEqual(w.calls[w.calls.length - 1], { choose: true });
  // a hostile instance title is text
  const w2 = await world({ wabs: wabsOf({ [INST]: FX.instance({ title: H.HOSTILE }) }) });
  await TP.detail.actions['wabs-sync'](w2.make('#/tenders/s1'));
  const p2 = w2.page('s1');
  assert.ok(p2.includes(H.ESCAPED) && !p2.includes(H.HOSTILE));
});

test('reviews are kept per data folder and tender', async () => {
  const w = await world();
  await TP.detail.actions['wabs-sync'](w.make('#/tenders/s1'));
  assert.match(w.page('s1'), /sync-review/);
  assert.doesNotMatch(w.page('s1', { ctx: { folderKey: 'other' } }), /sync-review/);
});

// ---- the demonstration (SYN-0013)

test('the demonstration: its binding file loads without problems; marking Outsystems — lote 1 gives a conflict and an update', async () => {
  globalThis.self = globalThis;
  require('../app/js/example-data.js');
  const ex = globalThis.CM.exampleData;
  assert.ok(ex.files['wabs-sync.toml']);
  assert.ok(Object.keys(ex.wabs).length >= 3);
  const m = H.model(ex.files);
  assert.equal(m.sync.present, true);
  assert.deepEqual(m.problems, []);
  // the demonstration's WABS folder, read only
  const wabs = await require('../app/js/ui/wabs-folder.js').readOnly(new ST.MemoryStorage(ex.wabs, 'demo'));
  const c = await SS.choices(m, wabs, 500);
  assert.deepEqual(c.workflows.map((w) => w.workflow), ['cprev-template']);
  assert.ok(c.workflows[0].items.some((x) => x.id === '2026-01-05-outsystems-lote-1'));
  const t2 = ex.files['tenders/2.toml'] + '';
  const marked = Object.assign({}, ex.files, { 'tenders/2.toml': t2.replace('schema = 1\n', 'schema = 1\nsync = true\nsync_workflow = "cprev-template"\nsync_instance = "2026-01-05-outsystems-lote-1"\n') });
  const repo = (await H.shell(marked)).repo;
  const rev = await SS.check(repo, wabs, ['2']);
  const verdicts = Object.fromEntries(rev.tenders[0].rows.map((r) => [r.to, r.verdict]));
  assert.equal(verdicts['phases.start.real_on'], 'conflict');
  assert.equal(verdicts['phases.reqs.real_on'], 'update');
});

// ---- fixes of the security review of S2

test('Choose…: once the limit is reached no more workflows are searched; at most 200 workflows; one folder budget for the whole call', async () => {
  const files = {};
  for (let i = 0; i < 205; i++) files['instances/w' + String(i).padStart(3, '0') + '/i.toml'] = 'x';
  const mem = new ST.MemoryStorage(files, 'W'), seen = [];
  const counting = Object.assign(WF.readOnly(mem), { list: (p) => { seen.push(p); return mem.list(p); } });
  const m = H.model(data());
  const c = await SS.choices(m, counting, 3);
  assert.equal(c.workflows.reduce((n, w) => n + w.items.length, 0), 3);
  assert.ok(seen.length <= 5, 'searched ' + seen.length + ' folders for 3 instances');
  assert.ok(c.workflows.length <= 3, 'workflows not searched are not listed: ' + c.workflows.length);
  assert.ok(c.more > 0 || c.unsearched > 0);
  assert.match(s(TP.choicesHtml(c)), /More workflows \(\d+\) and their instances not listed: type the instance id\./);
  const all = await SS.choices(m, wabsOf(files), 10000);
  assert.equal(all.workflows.length, SS.MAX_WORKFLOWS);
  assert.equal(all.unsearched, 205 - SS.MAX_WORKFLOWS);
  // the folder budget is shared: many workflows with many folders stop together
  const deep = {};
  for (let w = 0; w < 4; w++) for (let i = 0; i < 6; i++) deep['instances/w' + w + '/f' + i + '/x' + w + i + '.toml'] = 'x';
  const tight = await SS.choices(m, wabsOf(deep), 1000, 10);
  assert.ok(tight.workflows.some((w) => /folders/.test(w.error)), JSON.stringify(tight.workflows.map((w) => w.error)));
});

test('the WABS link shows where it goes; Sync, Use another WABS folder and Choose… do nothing for a viewer or a read-only folder', async () => {
  const w = await world();
  assert.match(w.page('s1'), /<a href="https:\/\/istabs.github.io\/WABS\/#\/w\/cprev-template\/i\/2026-12-14-fornecimento-de-mobiliario" target="_blank" rel="noopener noreferrer" title="Opens https:\/\/istabs.github.io\/WABS\/#\/w\/cprev-template\/i\/2026-12-14-fornecimento-de-mobiliario">/);
  for (const [who, ro] of [['v', false], [null, false], ['a', true]]) {
    const wv = await world({ who, readOnly: ro });
    const box = { innerHTML: '' };
    await TP.detail.actions['wabs-sync'](wv.make('#/tenders/s1'));
    await TP.detail.actions['wabs-other'](wv.make('#/tenders/s1'));
    await TP.edit.actions['wabs-choose'](wv.make('#/tenders/s1/edit'), { ownerDocument: { getElementById: () => box } });
    assert.equal(wv.calls.length, 0, 'the WABS folder was not asked for: ' + who + ro);
    assert.equal(TP.reviews.size, 0);
    assert.equal(box.innerHTML, '');
  }
});

test('the review: a verdict or field the page does not know is shown as itself, never as an inherited property', () => {
  const t = { id: 's1', sync: true };
  const rev = { at: '2026-12-22T10:00:00Z', tenders: [{ status: 'needs-sync', writes: false, title: 'T', path: 'p', instance: 'i',
    rows: [{ to: 'constructor', phase: 'toString', verdict: '__proto__', wabs: 'a', tender: 'b', synced: 'c' }] }] };
  const out = s(TP.syncReviewHtml(H.ctx(H.model(data())), t, rev));
  assert.match(out, /<td>constructor<\/td>/);
  assert.match(out, /<td>__proto__<\/td>/);
  assert.doesNotMatch(out, /function|\[object/);
});

// ---- the entries of WABS's journal in the review (SYN-0022) and in the tender's journal (SYN-0023)

const E = [
  { el: 'Activity_1ubgbsy', id: 'j1', at: '2026-12-14T09:40:00Z', by_name: 'Ana Ferreira', text: 'Esclarecimentos', body: 'Um\ndois' },
  { el: 'Activity_075jb38', id: 'j2', at: '2026-12-15T10:00:00Z', text: 'Requisitos' }
];
const ONLY_JOURNAL = 'schema = 1\nurl = "https://istabs.github.io/WABS/"\n' + FX.JOURNAL_BINDING;
const jdata = (sync = FX.DATA['wabs-sync.toml'] + FX.JOURNAL_BINDING, extra = {}) => data(Object.assign({ 'wabs-sync.toml': sync }, extra));
const jwabs = (journal = E, done = { Activity_1ubgbsy: '2026-12-14T10:00:00Z' }) => wabsOf({ [INST]: FX.instance({ done, journal }) });
const syncNow = (w, id = 's1') => TP.detail.actions['wabs-sync'](w.make('#/tenders/' + id));
const applyNow = (w, values, id = 's1') => TP.detail.forms['wabs-apply'](w.make('#/tenders/' + id), values);

test('the review lists the entries below the dates, each ticked; Apply imports the ticked ones and says how many', async () => {
  const w = await world({ texts: jdata(), wabs: jwabs() });
  await syncNow(w);
  const out = w.page('s1'), form = out.slice(out.indexOf('data-form="wabs-apply"'));
  assert.match(form, /<caption>Journal entries from WABS \(2\)<\/caption>/);
  assert.match(form, /<input type="checkbox" name="j:j1" checked aria-label="Import: Esclarecimentos"><\/td><td class="nowrap">2026-12-14<\/td><td>Activity_1ubgbsy<\/td><td>Ana Ferreira<\/td>\s*<td>Esclarecimentos<details><summary>Notes<\/summary><div class="journal-body">Um<br>\s*dois/);
  assert.match(form, /name="j:j2" checked[^>]*><\/td><td class="nowrap">2026-12-15<\/td><td>Activity_075jb38<\/td><td>—<\/td>\s*<td>Requisitos<\/td>/);
  assert.ok(form.indexOf('Início (real date)') < form.indexOf('Journal entries from WABS'));
  assert.doesNotMatch(form, /<td>journal\.j1<\/td>|<td>new<\/td>/, 'an entry is no row of the dates');
  assert.equal(w.tender('s1').journal.length, 0);
  await applyNow(w, { 'j:j2': 'on' });
  assert.deepEqual(w.log.done, [["Synced '12/UMC/2026 - Fornecimento de mobiliário' with WABS. 1 journal entry imported.", null]]);
  assert.deepEqual(w.tender('s1').journal.map((e) => e.description), ['Requisitos']);
  await syncNow(w); // the other is offered again
  assert.match(w.page('s1'), /Journal entries from WABS \(1\)/);
  await applyNow(w, { 'j:j1': 'on' });
  await syncNow(w);
  assert.match(w.page('s1'), /In sync with WABS: nothing to change\./);
  assert.doesNotMatch(w.page('s1'), /Journal entries from WABS/);
});

test('both entries at once; none ticked: nothing is written, and the message does not say it is in sync', async () => {
  const w = await world({ texts: jdata(), wabs: jwabs() });
  await syncNow(w);
  const before = w.repo.storage.files['tenders/s1.toml'].text;
  await applyNow(w, { 'j:nope': 'on', 'j:__proto__': 'on' });
  assert.deepEqual(w.log.done, [["Nothing changed in '12/UMC/2026 - Fornecimento de mobiliário': no journal entry was ticked.", null]]);
  assert.equal(w.repo.storage.files['tenders/s1.toml'].text, before);
  await syncNow(w);
  await applyNow(w, { 'j:j1': 'on', 'j:j2': 'on' });
  assert.match(w.log.done[1][0], / 2 journal entries imported\.$/);
  // the dates are taken with every entry left out
  const d = await world({ texts: jdata(), wabs: jwabs(E, { Activity_1ubgbsy: '2026-12-15T10:00:00Z' }) });
  await syncNow(d);
  await applyNow(d, {});
  assert.deepEqual(d.log.done, [["Synced '12/UMC/2026 - Fornecimento de mobiliário' with WABS.", null]]);
  assert.deepEqual([d.tender('s1').phases.start.real_on, d.tender('s1').journal.length], ['2026-12-15', 0]);
});

test('only the journal bound: no table of dates; no journal bound: the review and the page as they were', async () => {
  const w = await world({ texts: jdata(ONLY_JOURNAL), wabs: jwabs() });
  await syncNow(w);
  const out = w.page('s1');
  assert.match(out, /Journal entries from WABS \(2\)/);
  assert.doesNotMatch(out, /<th>Last sync<\/th>/);
  const plain = await world({ wabs: jwabs() });
  await syncNow(plain);
  assert.doesNotMatch(plain.page('s1'), /Journal entries from WABS|sync-entries|name="j:/);
});

test('hostile entries are text in the review and in the journal', async () => {
  const evil = '<img src=x onerror=alert(1)>';
  const w = await world({ texts: jdata(), wabs: jwabs([{ el: 'Activity_1ubgbsy', id: 'j1', at: E[0].at, by_name: evil, text: evil + '" onclick="x', body: evil + '\n<script>1</script>' }]) });
  await syncNow(w);
  for (const step of ['review', 'journal']) {
    const out = w.page('s1');
    assert.doesNotMatch(out, /<img|<script|" onclick="/, step);
    assert.match(out, /&lt;img src=x onerror=alert\(1\)&gt;/);
    if (step === 'review') await applyNow(w, { 'j:j1': 'on' });
  }
  assert.equal(w.tender('s1').journal.length, 1);
});

test('the mark WABS of an imported entry: a link to its instance, for every role; plain without a safe address; none for others', async () => {
  const mark = /<a class="muted" href="https:\/\/istabs\.github\.io\/WABS\/#\/w\/cprev-template\/i\/2026-12-14-fornecimento-de-mobiliario" target="_blank" rel="noopener noreferrer" title="Imported from WABS: 2026-12-14-fornecimento-de-mobiliario, activity Activity_1ubgbsy\. Opens https:[^"]*">WABS<\/a>/;
  for (const who of ['a', 'e', 'v', null]) assert.match((await world({ who })).page('s9'), mark, String(who));
  for (const file of ['schema = 1\nurl = "javascript:alert(1)"\n', 'schema = 1\n', null]) {
    const texts = data(file ? { 'wabs-sync.toml': file } : {});
    if (!file) delete texts['wabs-sync.toml'];
    const out = (await world({ texts })).page('s9');
    assert.match(out, /<span class="muted" title="Imported from WABS: [^"]*">WABS<\/span>/);
    assert.doesNotMatch(out, /javascript:|>WABS<\/a>/);
  }
  const without = (line) => FX.DATA['tenders/s9.toml'].replace(/source = .*\n/, line);
  const none = (await world({ texts: data({ 'tenders/s9.toml': without('') }) })).page('s9');
  assert.doesNotMatch(none, />WABS</);
  assert.equal((await world({ texts: data({ 'tenders/s9.toml': without('source = "<b>x"\n') }) })).page('s9'), none, 'a source that is not one shows nothing');
});

test('the demonstration has entries to import, and WABS would write them as they are', async () => {
  const ex = globalThis.CM.exampleData;
  const t2 = ex.files['tenders/2.toml'].replace('schema = 1\n', 'schema = 1\nsync = true\nsync_workflow = "cprev-template"\nsync_instance = "2026-01-05-outsystems-lote-1"\n');
  const repo = (await H.shell(Object.assign({}, ex.files, { 'tenders/2.toml': t2 }))).repo;
  const rev = await SS.check(repo, WF.readOnly(new ST.MemoryStorage(ex.wabs, 'demo')), ['2']);
  assert.deepEqual(rev.tenders[0].rows.filter(TP.isEntry).map((r) => [r.date, r.by_name]), [['2026-01-28', 'Ana Ferreira'], ['2026-02-12', 'Rui Santos']]);
});

test('a link written [[kind:key]] in WABS is text in the review and, once imported, a link of the journal to a page of the application only', async () => {
  const text = 'Ver [[tender:u1|Atas <b>]] e [[report:budget]] e [[tender:nope|x]]', body = 'Nota [[tender:u1]]\n[[supplier:zz|"><img>]]';
  const w = await world({ texts: jdata(), wabs: jwabs([{ el: 'Activity_1ubgbsy', id: 'j1', at: E[0].at, text, body }]) });
  await syncNow(w);
  const review = w.page('s1');
  assert.match(review, /<td>Ver \[\[tender:u1\|Atas &lt;b&gt;\]\] e \[\[report:budget\]\] e \[\[tender:nope\|x\]\]<details>/);
  assert.doesNotMatch(review, /class="jlink/);
  await applyNow(w, { 'j:j1': 'on' });
  assert.equal(w.tender('s1').journal[0].description, text, 'stored as written in WABS');
  const out = w.page('s1');
  assert.match(out, /Ver <a class="jlink jlink-tender" href="#\/tenders\/u1">Atas &lt;b&gt;<\/a> e <a class="jlink jlink-report" href="#\/budget">Budget<\/a> e <span class="jlink jlink-missing" title="Not found">x<\/span>/);
  assert.match(out, /<p>Nota <a class="jlink jlink-tender" href="#\/tenders\/u1">1\/UMC\/2026 - Sem sync<\/a><br><span class="jlink jlink-missing" title="Not found">&quot;&gt;&lt;img&gt;<\/span><\/p>/);
  assert.deepEqual((out.match(/class="jlink[^>]*href="[^"]*"/g) || []).filter((a) => !/href="#\//.test(a)), [], 'no link leaves the application');
  assert.doesNotMatch(out, /<img|<b>/);
});
