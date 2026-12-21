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
  const summary = out.split('Entries per month')[1].split('</section>')[0];
  assert.ok((summary.match(/class="ar-bar-row/g) || []).length <= P.MAX_BARS);
  assert.match(out, /Entries per month/);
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
