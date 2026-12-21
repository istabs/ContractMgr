// The Dashboard and the seven report pages (ui/pages/reports.js, M8b) drawn from a context as the shell gives it:
// an empty folder, the example folder, hostile text, each role and a folder open for reading, bad parameters, huge
// periods; the highlights pages with their forms run against a folder in memory.
// @relation(DSH-0001, scope=file)
// @relation(DSH-0006, scope=file)
// @relation(GNT-0001, scope=file)
// @relation(WFL-0003, scope=file)
// @relation(PRI-0001, scope=file)
// @relation(BUD-0001, scope=file)
// @relation(FUL-0001, scope=file)
// @relation(DUR-0001, scope=file)
// @relation(ACT-0001, scope=file)
// @relation(ACT-0008, scope=file)
// @relation(ACT-0009, scope=file)
// @relation(ACT-0010, scope=file)
// @relation(UI-0025, scope=file)
// @relation(SEC-0001, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const P = require('../app/js/ui/pages/reports.js');
const { files } = require('./example.js');
const MODEL = require('../app/js/model.js');

const s = (x) => String(x);
const TODAY = '2026-12-10';
const example = MODEL.build(files());
const empty = H.model(H.folder());
const draw = (page, m, hash, opts = {}) => s(P[page].render(H.ctx(m, Object.assign({ hash, today: TODAY }, opts))));
const ALL = [['home', '#/'], ['gantt', '#/gantt'], ['workflow', '#/workflow'], ['priority', '#/priority'], ['budget', '#/budget'],
  ['fulfilment', '#/fulfilment'], ['durations', '#/durations'], ['activity', '#/activity'], ['highlights', '#/activity/highlights']];

test('reports: every page is drawn from an empty folder and from the example, with its title', () => {
  for (const [name, hash] of ALL) {
    assert.ok(draw(name, empty, hash).length > 100, name + ' empty');
    assert.ok(draw(name, example, hash).length > 100, name + ' example');
    assert.ok(P[name].title(H.ctx(empty, {})).length > 3);
  }
  assert.match(draw('home', empty, '#/'), /as of 2026-12-10 \(w50\)/);
  assert.match(draw('home', empty, '#/'), /0 in force · 0 active tenders/);
  assert.match(draw('home', empty, '#/'), /0,00\u00a0€ in 2027/);
  assert.match(draw('durations', empty, '#/durations'), /No procedure type\./);
  assert.match(draw('workflow', empty, '#/workflow'), /0 tenders, not archived/);
});

// @relation(ACT-0004, scope=function)
test('dashboard: the cards, the funnel and the lists of the example as the original shows them', () => {
  const out = draw('home', example, '#/');
  assert.match(out, /2 in force · 2 active tenders/);
  assert.match(out, /4\.500,00\u00a0€ in 2027/);
  assert.match(out, /1 open · 0 overdue/);
  assert.match(out, /165\.000,50\u00a0€ contracted/);
  assert.match(out, /<a class="db-row-nr" href="#\/contracts\/1">12\/DGA\/2025<\/a>/);
  assert.match(out, /class="db-row-scope" title="DGA › Apps › Adobe"/);
  assert.match(out, /<span class="db-step-bar" style="height: 48px"><\/span>/);
  assert.match(out, /href="#\/activity"/);
});

test('workflow: a state opens its tenders; durations: buttons in the address, segments styled from numbers only', () => {
  const wf = draw('workflow', example, '#/workflow');
  assert.match(wf, /<a href="#\/tenders\?state=lead&amp;group=open" class="wf-node">/);
  assert.match(wf, /style="max-width: 658px"/);
  const d = draw('durations', example, '#/durations?type=AD');
  assert.match(d, /href="#\/durations\?type=AD"/);
  assert.match(d, /<div class="cd-seg" style="flex: 10 0 0; background: #4e79a7"/);
  assert.doesNotMatch(draw('durations', example, '#/durations?type=nope'), /undefined|NaN/);
});

// M9 (visual F1): the original prints the floats of dashboard/durations.py with Django in pt-pt (141,0), its ints as
// they are; the expected texts are those of the original's page for the same folder (tools/visual, x-durations-cpub)
// @relation(DUR-0004, scope=function)
test('durations: the averages, deviations and days in months written as the original writes a float', () => {
  const d = draw('durations', example, '#/durations?type=cPub');
  assert.match(d, /go → ismn: 30 d \(verified 66,5 d\) · ismn → done: 120 d \(verified 141,0 d\) · total: 210 d \(verified 207,5 d\) · 7 months ≈ 213,1 d/);
  assert.match(d, /<span class="cd-total">150 d · 7 m<\/span>[\s\S]*<span class="cd-total">210 d<\/span>[\s\S]*<span class="cd-total">214,5 d<\/span>/);
  assert.match(d, /<td>28<\/td>\s*<td>30,0<\/td>\s*<td class="cd-over">\+2,0<\/td>/);
  assert.match(d, /<td>15,0<\/td>\s*<td class="cd-under">0,0<\/td>/);
  assert.match(d, /<td class="cd-under">-3,0<\/td>/);
  assert.match(draw('durations', example, '#/durations'), /2 months ≈ 60,9 d/);
  // no tender with dates: the records' bar is the int 0, no average is a float
  const m = H.model(H.folder({ types: [{ id: 'x', code: 'X', phase_offsets: { start: 10 } }] }));
  const z = draw('durations', m, '#/durations');
  assert.match(z, /<span class="cd-total">0 d<\/span>/);
  assert.doesNotMatch(z, /,0/);
});

test('styled: numbers and a colour only', () => {
  assert.equal(s(P.styled({ width: '33.33' })), ' style="width: 33.33%"');
  assert.equal(s(P.styled({ height: 4, background: '#abc' })), ' style="height: 4px; background: #abc"');
  for (const bad of [{ width: 'url(x)' }, { width: NaN }, { background: 'red;x:y' }, { color: 1 }, { height: Infinity }]) assert.throws(() => P.styled(bad));
});

test('gantt, budget, fulfilment, priority: the markup the scripts draw into, the switch and the panel', () => {
  const g = draw('gantt', example, '#/gantt');
  assert.match(g, /<h1>Contracts Gantt<\/h1>/);
  assert.match(g, /data-detail-mode="panel"/);
  assert.match(g, /<div id="split-layout" class="split-layout"><div class="split-main">\s*<div id="gantt-root">/);
  assert.match(g, /<aside id="detail-panel" class="detail-panel" hidden/);
  assert.match(draw('budget', example, '#/budget'), /<h1>Budget · 2027<\/h1>[\s\S]*the plan and, where there is none, the forecast/);
  assert.match(draw('fulfilment', example, '#/fulfilment'), /<h1>Fulfilment Plan · 2026<\/h1>[\s\S]*the real and, where there is none, the plan/);
  assert.match(draw('priority', example, '#/priority?year=2030'), /impact in <span id="pm-year">2030<\/span>[\s\S]*charge of 2029 that moves into 2030/);
  assert.match(draw('priority', example, '#/priority'), /pm-year">2027</);
});

test('bad parameters are the original\'s defaults: a year out of range, a user the folder does not know, a day that is none', () => {
  for (const y of ['1999', '2101', 'abc', '-1', '2020.5', '']) assert.match(draw('budget', example, '#/budget?year=' + y), /Budget · 2027/, y);
  assert.match(draw('budget', example, '#/budget?year=2030'), /Budget · 2027|Budget · 2030/);
  const a = draw('activity', example, '#/activity?user=nobody&period=zzz&month=x&from=nope&to=nope');
  assert.match(a, /<option value="admin" selected>admin<\/option>/);
  assert.match(a, /<option value="last7" selected>Last 7 days<\/option>/);
  const c = draw('activity', example, '#/activity?user=CSA&period=custom&from=2026-12-09&to=2026-12-01');
  assert.match(c, /name="from" value="2026-12-01"/, 'turned round');
  assert.match(draw('highlights', example, '#/activity/highlights?user=CSA&from=zz&to=2026-13-40'), /2026-12-04 to 2026-12-10/);
});

test('activity: a custom period of 0001 to 9999 draws at most MAX_BARS bars, with their sums', () => {
  const m = H.model(H.folder({ contracts: { c1: 'number = "1"\n[[journal]]\nid = "a"\ndate = "2026-05-01"\nauthor_name = "X"\nkind = "note"\ncreated_at = "2026-05-01T00:00:00Z"\ndescription = "d"\n' } }));
  const t0 = Date.now();
  const out = draw('activity', m, '#/activity?user=X&period=custom&from=0001-01-01&to=9999-12-31');
  assert.ok(Date.now() - t0 < 5000);
  // the heading says what a bar covers (M9, uat-c F6): 9999 years in runs of 84 (ACT-0009)
  const summary = out.split('Entries per 84 years')[1].split('</section>')[0];
  assert.ok((summary.match(/class="ar-bar-row/g) || []).length <= P.MAX_BARS);
  assert.doesNotMatch(out, /Entries per month/);
  const per = (from, to) => draw('activity', m, '#/activity?user=X&period=custom&from=' + from + '&to=' + to).match(/Entries per ([^<]*)</)[1];
  assert.equal(per('2016-01-01', '2025-12-31'), 'month', '120 months: as the original');
  assert.equal(per('2016-01-01', '2026-01-31'), 'year', '121 months: by year');
  assert.equal(per('1906-01-01', '2026-12-31'), '2 years', '121 years: runs of two');
  assert.equal(per('2026-12-01', '2026-12-10'), 'day');
  assert.equal(P.coarsened([{ label: 'Mon 01/01', value: 1 }], 'day').grain, 'day');
  const bars = [];
  for (let i = 0; i < 300; i++) bars.push({ label: 'Jan ' + String(2000 + Math.floor(i / 12)).padStart(4, '0'), value: i === 7 ? 5 : 0, weekend: false, width: 0 });
  assert.equal(P.coarsen(bars.slice(0, 120), 'month').length, 120, 'at the limit nothing changes');
  const c = P.coarsen(bars, 'month');
  assert.equal(c.length, 25);
  assert.equal(c[0].label, '2000');
  assert.equal(c.reduce((x, b) => x + b.value, 0), 5, 'the sum is kept');
  assert.equal(c[0].width, '100.00');
  const years = []; for (let y = 1; y <= 9999; y++) for (let k = 0; k < 12; k++) years.push({ label: 'Jan ' + String(y).padStart(4, '0'), value: 1, weekend: false, width: 0 });
  const big = P.coarsen(years, 'month');
  assert.ok(big.length <= P.MAX_BARS && big[0].label === '0001–0084'.replace('0084', big[0].label.slice(-4)));
  assert.equal(big.reduce((x, b) => x + b.value, 0), 9999 * 12);
  assert.equal(P.coarsen([], 'day').length, 0);
});

test('activity: the slides show journal entries, todos, highlights; hostile text is escaped everywhere', () => {
  const m = H.model(H.folder({
    people: [{ id: 'p1', ref: 'JPM', name: 'João' }],
    contracts: { c1: 'number = ' + H.toml(H.HOSTILE) + '\nmanager = "p1"\n[[journal]]\nid = "a"\ndate = "2026-12-08"\nauthor = "p1"\nkind = "todo"\ndue = "2026-12-31"\ncreated_at = "2026-12-08T10:00:00Z"\ndescription = ' + H.toml(H.HOSTILE) + '\n' },
    tenders: { t1: 'internal_id = "T-1"\nstate = "lead"\nfocal_np = "p1"\naka = ' + H.toml(H.HOSTILE) + '\n' },
    extra: { 'highlights.toml': 'schema = 1\n[[highlights]]\nid = "h1"\nuser = "JPM"\ndate = "2026-12-09"\ntext = ' + H.toml(H.HOSTILE) + '\ncreated_at = "2026-12-09T10:00:00Z"\n' }
  }));
  const out = draw('activity', m, '#/activity?user=JPM');
  assert.ok(out.includes(H.ESCAPED));
  assert.doesNotMatch(out, /<img src=x/);
  assert.match(out, /<span class="ar-todo">Todo<\/span>/);
  assert.match(out, /· 2026-12-31<\/span>/);
  assert.match(out, /Highlights of the week/);
  assert.match(out, /Tenders assigned with no changes \(1\)/);
  assert.match(out, /<a class="ar-present" id="ar-highlights" href="#\/activity\/highlights\?user=JPM&amp;from=2026-12-04&amp;to=2026-12-10">/);
});

test('highlights: the list, the form by role, a refused form drawn again, edit by role and for a missing id', async () => {
  const texts = H.folder({ extra: { 'highlights.toml': 'schema = 1\n[[highlights]]\nid = "h1"\nuser = "ADM"\ndate = "2026-12-09"\ntext = ' + H.toml(H.HOSTILE) + '\ncreated_at = "2026-12-09T10:00:00Z"\n' } });
  const m = H.model(texts);
  const url = '#/activity/highlights?user=adm&from=2026-12-01&to=2026-12-31';
  const admin = draw('highlights', m, url);
  assert.ok(admin.includes('<td>' + H.ESCAPED + '</td>'));
  assert.match(admin, /data-form="highlight-delete" data-confirm="Delete this highlight\?"/);
  assert.match(admin, /<h2>Add a highlight<\/h2>/);
  assert.match(admin, /name="date" value="2026-12-10"/);
  const editor = draw('highlights', m, url, { who: 'e' });
  assert.doesNotMatch(editor, /highlight-delete/);
  assert.match(editor, /href="#\/activity\/highlights\/h1\/edit"/);
  const viewer = draw('highlights', m, url, { who: 'v' });
  assert.doesNotMatch(viewer, /Add a highlight|Edit<|<form/);
  assert.doesNotMatch(draw('highlights', m, url, { readOnly: true }), /Add a highlight/);
  assert.match(draw('highlights', m, '#/activity/highlights?user=ADM&from=2026-01-01&to=2026-01-02'), /No highlights in this period\./);
  const refused = draw('highlights', m, url, { form: { name: 'highlight', values: { user: 'x', date: '', text: '' }, errors: { text: ['Write the highlight.'] } } });
  assert.match(refused, /<span class="field-error">Write the highlight\.<\/span>/);
  assert.match(draw('highlightEdit', m, '#/activity/highlights/h1/edit'), /<h1>Edit highlight<\/h1>[\s\S]*Delete/);
  assert.doesNotMatch(draw('highlightEdit', m, '#/activity/highlights/h1/edit', { who: 'e' }), /record-delete-form/);
  assert.match(draw('highlightEdit', m, '#/activity/highlights/h1/edit', { who: 'v' }), /403 Forbidden/);
  assert.match(draw('highlightEdit', m, '#/activity/highlights/nope/edit'), /Not Found/);
  assert.match(draw('highlightEdit', m, '#/activity/highlights/h1/edit', { readOnly: true }), /403 Forbidden/);
});

test('highlights: add, refuse, change and delete through the service, going where the original goes', async () => {
  const w = await H.shell(H.folder(), { who: 'a', today: TODAY });
  const page = P.highlights, here = '#/activity/highlights?user=ADM&from=2026-12-04&to=2026-12-10';
  await page.forms.highlight(w.make(here), { user: ' ADM  ', date: '2026-12-09', text: '  A   note ' });
  assert.deepEqual(w.log.done.at(-1), ['Highlight added.', '#/activity/highlights?user=ADM&from=2026-12-04&to=2026-12-10']);
  assert.equal(w.repo.model.highlights[0].text, 'A note');
  await page.forms.highlight(w.make(here), { user: 'ADM', date: 'x', text: '' });
  assert.equal(w.log.form.name, 'highlight');
  assert.ok(w.log.form.errors.text && w.log.form.errors.date);
  assert.equal(w.repo.model.highlights.length, 1);
  const id = w.repo.model.highlights[0].id;
  await P.highlightEdit.forms.highlight(w.make('#/activity/highlights/' + id + '/edit'), { user: 'ADM', date: '2026-12-08', text: 'Changed' });
  assert.deepEqual(w.log.done.at(-1), ['Highlight saved.', '#/activity/highlights?user=ADM&from=2026-12-08&to=2026-12-08']);
  await P.highlightEdit.forms.delete(w.make('#/activity/highlights/' + id + '/edit'));
  assert.equal(w.log.done.at(-1)[0], 'Highlight deleted.');
  assert.equal(w.repo.model.highlights.length, 0);
  await page.forms['highlight-delete'](w.make(here), { id: 'zz' });
  assert.match(w.log.messages.at(-1).text, /no longer exists|not found/i);
  const v = await H.shell(H.folder(), { who: 'v' });
  await page.forms.highlight(v.make(here), { user: 'ADM', date: '2026-12-09', text: 'x' });
  assert.equal(v.repo.model.highlights.length, 0);
  assert.ok(v.log.messages.length);
});

test('mount: a page that is drawn by a script gives the shell what undoes it', () => {
  assert.equal(typeof P.gantt.mount, 'function');
  assert.equal(P.workflow.mount, undefined);
  global.CM = { draw: { gantt: (holder, data, host) => { assert.equal(host.url, '/gantt'); return () => 'undone'; } } };
  try {
    draw('gantt', example, '#/gantt');
    const holder = {}, view = { querySelector: (q) => (q === '#gantt-root' ? holder : null) };
    const undo = P.gantt.mount(view, H.ctx(example, { hash: '#/gantt' }));
    assert.equal(undo(), 'undone');
    assert.equal(P.gantt.mount({ querySelector: () => null }, H.ctx(example, { hash: '#/gantt' })), null);
  } finally { delete global.CM; }
});

// M9 (uat-c F2, F4; uat-a F1): a view drawn again where it stands tells the script so, which keeps its search, folds
// and choices; what names the folder's records is kept under the folder's key, never its name (UI-0026, STO-0043)
// @relation(UI-0026, scope=function)
// @relation(STO-0043, scope=function)
test('mount: the scripts are told whether the view is drawn again, and the key of the data folder', () => {
  const seen = [];
  global.CM = { draw: {} };
  for (const name of ['gantt', 'budget', 'priority']) global.CM.draw[name] = (holder, data, host) => { seen.push([name, host.url, host.redraw, host.store]); };
  try {
    for (const [page, hash, name] of [['gantt', '#/gantt', 'gantt'], ['budget', '#/budget?year=2027', 'budget'], ['fulfilment', '#/fulfilment', 'budget'], ['priority', '#/priority', 'priority']]) {
      const view = { querySelector: (q) => (q === '#' + name + '-root' ? {} : null) };
      for (const [redraw, key] of [[false, 'folder:A1'], [true, 'folder:B2'], [true, 'demo'], [false, 'files:data']]) {
        draw(page, example, hash);
        P[page].mount(view, H.ctx(example, { hash, folder: 'data', folderKey: key, redraw }));
        assert.deepEqual(seen.pop(), [name, hash.slice(1), redraw, key], page + ' ' + key);
      }
      draw(page, example, hash);
      const bare = H.ctx(example, { hash }); delete bare.folderKey; delete bare.redraw;
      P[page].mount(view, bare);
      assert.deepEqual(seen.pop(), [name, hash.slice(1), false, ''], 'no key: the browser-wide one');
    }
  } finally { delete global.CM; }
});

// ---- M9 (storage F7): ids and names from the folder that are names of what every object has, or "none" (the key of
// "No scope"), never break the copied cores (gantt-core.js, budget-core.js) nor merge with another scope (STO-0042)

const io = require('../app/js/toml-io.js');
const GanttCore = require('../app/js/gantt-core.js');
const BudgetCore = require('../app/js/budget-core.js');
const q = JSON.stringify;
// a folder whose every id is one of `ids` and every name one of NAMES: scopes id > id-c, a contract and a tender in each
const NAMES = ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'none', 'No scope'];
function hostileFolder(ids) {
  let scopes = 'schema = 1\n';
  const texts = {};
  ids.forEach((id, i) => {
    scopes += `[[scopes]]\nid = ${q(id)}\nname = ${q(NAMES[i % 6])}\n[[scopes]]\nid = ${q(id + '-c')}\nname = ${q(NAMES[(i + 1) % 6])}\nparent = ${q(id)}\n`;
    texts['contracts/' + id + '.toml'] = `schema = 1\nnumber = "N${i}"\naka = ${q(NAMES[i % 6])}\nscope = ${q(id + '-c')}\nsupplier = ${q(id)}\nvalue = "1000.00"\nstarts_on = 2026-01-01\nends_on = 2027-12-31\ntender = ${q(id)}\ninherits = [${q(id)}]\n[[charges]]\nkey = "2027"\nplan = "500.00"\n`;
    texts['tenders/' + id + '.toml'] = `schema = 1\nstate = "tramitacao"\naka = ${q(NAMES[i % 6])}\nscope = ${q(id)}\n[phases]\ngo = { due_on = 2026-01-01, real_on = 2026-01-02 }\n`;
  });
  texts['contracts/plain.toml'] = 'schema = 1\nnumber = "P"\nvalue = "10.00"\nstarts_on = 2026-01-01\nends_on = 2027-12-31\n[[charges]]\nkey = "2027"\nplan = "5.00"\n';
  texts['scopes.toml'] = scopes;
  texts['suppliers.toml'] = 'schema = 1\n' + ids.map((id, i) => `[[suppliers]]\nid = ${q(id)}\nname = ${q(NAMES[i % 6])}\n`).join('');
  return MODEL.build(Object.entries(texts).map(([p, t]) => io.parseFile(p, t)));
}

// @relation(STO-0042, scope=function)
test('the Gantt and the Budget: scope ids such as constructor or none, and names of every object, are drawn by the cores as any other', () => {
  const m = hostileFolder(['constructor', 'none', 'n0a', '1']);
  assert.deepEqual(m.problems.filter((p) => p.level === 'error'), []);
  const gantt = P.forCore('gantt', P.ganttData(m, TODAY), m);
  const model = GanttCore.prepare(gantt);
  for (const opts of [{}, { showAttic: true }, { scopedOnly: true }]) {
    const shown = GanttCore.shownScopes(model, opts);
    const labels = shown.map((s) => s.label);
    // a scope per id with something in it (the tenders sit on the top scopes, the contracts on the sub-scopes), and
    // "No scope" for the plain contract, never merged with the scope whose id is "none"
    assert.equal(shown.filter((s) => s.id === null).length, opts.scopedOnly ? 0 : 1, q(opts));
    assert.equal(shown.filter((s) => s.id !== null).length, 8, q(opts) + ' ' + q(labels));
    const tree = GanttCore.buildTree(shown);
    assert.ok(GanttCore.groupKeys(tree).length > 0);
    assert.equal(GanttCore.groupScopes(tree).length, shown.length);
  }
  const budget = P.forCore('budget', P.budgetData(m, TODAY, 2027, 'budget'), m);
  for (const v of BudgetCore.VIEWS) {
    const tree = BudgetCore.buildTree(budget.contracts, v.count, new Set());
    const top = tree.nodes.map((n) => n.name);
    assert.deepEqual(top.slice().sort(), NAMES.slice(0, 4).concat(['No scope']).sort(), v.key + ' ' + q(top));
    assert.equal(top[top.length - 1], 'No scope', 'last');
    assert.equal(tree.list.length, 5);
    // excluding one node by its key leaves the others
    const one = tree.nodes[0].key;
    assert.equal(BudgetCore.buildTree(budget.contracts, v.count, new Set([one])).nodes.filter((n) => n.off).length, 1);
  }
  // the page itself is drawn, every value escaped
  assert.match(draw('gantt', m, '#/gantt'), /id="gantt-root"/);
  assert.match(draw('budget', m, '#/budget?year=2027'), /id="budget-root"/);
});

// @relation(STO-0042, scope=function)
test('forCore changes only the keys: what is shown, the addresses and the data of the other pages are the builder\'s', () => {
  const m = hostileFolder(['constructor', '7']);
  const g = P.ganttData(m, TODAY), mapped = P.forCore('gantt', g, m);
  assert.deepEqual(mapped.contracts.map((c) => [c.url, c.text, c.title]), g.contracts.map((c) => [c.url, c.text, c.title]));
  assert.deepEqual(mapped.scopes.map((s) => [s.name, s.trail]), g.scopes.map((s) => [s.name, s.trail]));
  assert.ok(mapped.scopes.every((s) => !(s.id in {}) && s.id !== 'none'));
  assert.notEqual(mapped, g, 'a copy: the builder\'s data are not changed');
  assert.equal(g.scopes.find((s) => s.name === '__proto__').id, 'constructor');
  const b = P.budgetData(m, TODAY, 2027, 'budget'), mb = P.forCore('budget', b, m);
  assert.deepEqual(mb.contracts.map((c) => c.levels.map((l) => l.name)), b.contracts.map((c) => c.levels.map((l) => l.name)));
  for (const c of mb.contracts) {
    if (c.id === 'plain') assert.deepEqual(c.levels, [{ key: 'none', name: 'No scope' }]);
    else assert.ok(c.levels.every((l) => l.key.startsWith('#') && !(l.key in {})), c.id);
  }
  const other = { a: 1 };
  assert.equal(P.forCore('priority', other, m), other);
});

// @relation(STO-0042, scope=function)
test('the other copied cores take hostile ids and names as data: scope-tree, people-grid-core, priority-core, the Priority builder', () => {
  const ST = require('../app/js/scope-tree.js');
  const rows = [{ id: 'constructor', ancestors: [], hasChildren: true }, { id: 'none', ancestors: ['constructor'], hasChildren: false }];
  assert.deepEqual(ST.ancestorsOf('/constructor/none/', 'none'), ['constructor']);
  assert.deepEqual(ST.hiddenRows(rows, new Set(['constructor'])), [false, true]);
  assert.deepEqual([...ST.prune(new Set(['constructor', '__proto__', 'none']), rows)], ['constructor']);
  assert.deepEqual([...ST.allCollapsed(rows)], ['constructor']);
  assert.deepEqual([...ST.toggled(new Set(), 'constructor')], ['constructor']);
  const PG = require('../app/js/people-grid-core.js');
  assert.deepEqual(PG.pasteTargets([0, 1], 2, PG.parseClipboard('__proto__\nconstructor\n')), [{ index: 0, value: '__proto__' }, { index: 1, value: 'constructor' }]);
  const PC = require('../app/js/priority-core.js');
  const m = hostileFolder(['constructor', 'none']);
  const data = require('../app/js/domain/reports/priority.js').build(m, TODAY, 2027);
  for (const scn of ['est', 'plan']) {
    const shown = PC.visible(data.items, scn, PC.TIERS, '');
    assert.equal(shown.length, data.items.length, scn);
    // the column comes from the page's own list of columns, never from the folder
    for (const col of ['aka', 'state', 'need', 'proj', 'delay', 'value', 'carry', 'short', 'impact']) PC.sortRows(shown, col, 1);
    PC.summary(shown);
    assert.equal(PC.visible(data.items, scn, PC.TIERS, '__proto__').length, data.items.filter((i) => [i.aka, i.name].join(' ').includes('__proto__')).length);
  }
});
