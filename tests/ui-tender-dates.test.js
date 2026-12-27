// The page "Real dates": none, one, many and more than a page of tenders; the filters and the search of the list; the
// sort by a phase; planned and late dates; each role and a folder open for reading; hostile text; the action that
// saves, its answer and its refusals; the button of the list that takes the filters along.
// @relation(TND-0032, scope=file)
// @relation(TND-0033, scope=file)
// @relation(TND-0034, scope=file)
// @relation(STO-0007, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const TD = require('../app/js/ui/pages/tender-dates.js');
const TP = require('../app/js/ui/pages/tenders.js');
const R = require('../app/js/ui/router.js');

const s = (x) => String(x);
const tender = (o, phases = {}) => Object.entries(o).map(([k, v]) => k + ' = ' + (typeof v === 'boolean' || k === 'state_due' ? v : H.toml(v))).join('\n') +
  '\n[phases]\n' + Object.entries(phases).map(([k, [due, real]]) => k + ' = { ' + [due && 'due_on = ' + due, real && 'real_on = ' + real].filter(Boolean).join(', ') + ' }').join('\n') + '\n';
const page = (m, opts) => s(TD.dates.render(H.ctx(m, Object.assign({ hash: '#/tenders/dates' }, opts))));
const ids = (out) => [...out.matchAll(/<td class="nowrap row-link"><a href="#\/tenders\/([^"]+)">/g)].map((x) => x[1]);
const texts = () => H.folder({ scopes: [{ id: '1', name: 'DGA' }, { id: '2', name: 'Apps', parent: '1' }], tenders: {
  t1: tender({ internal_id: 'D-1', aka: 'Adobe', state: 'start', scope: '2' }, { go: ['2026-01-05', '2026-01-05'], start: ['2026-01-10', '2026-01-12'], reqs: ['2026-02-01', null] }),
  t2: tender({ internal_id: 'D-2', reference: 'R/2', description: 'Sem nome', state: 'go' }, { go: [null, '2026-03-01'], start: ['2026-04-02', '2026-04-03'] }),
  t3: tender({ internal_id: 'D-3', aka: 'Fechado', state: 'sucesso' }, { go: ['2025-01-01', '2024-12-31'] }),
  t4: tender({ internal_id: 'D-4', aka: 'Velho', state: 'go', archived: true })
} });

test('the route comes before a tender\'s, and the list opens it with its filters', () => {
  assert.equal(R.parse('#/tenders/dates').name, 'tenders:dates');
  const list = (hash, who) => /<a class="button" href="([^"]*)">Real dates<\/a>/.exec(s(TP.list.render(H.ctx(H.model(texts()), { hash, who }))))[1];
  assert.equal(list('#/tenders'), '#/tenders/dates');
  assert.equal(list('#/tenders', 'v'), '#/tenders/dates', 'for everyone');
  assert.equal(list('#/tenders?q=ado+be&group=all&state=go&scope=1&sort=name&page=2'), '#/tenders/dates?q=ado+be&amp;group=all&amp;state=go&amp;scope=1');
});

test('no tender says so, without the grid', () => {
  const out = page(H.model(H.folder({})));
  assert.match(out, /0 tenders ·/);
  assert.match(out, /No tenders match\./);
  assert.doesNotMatch(out, /<table|grid-help/);
  assert.match(out, /id="dates-status"/);
});

test('a cell: the real date, the planned one as hover text, red and by how many days when it is after it', () => {
  const m = H.model(texts()), t = (id) => m.tender.get(id);
  assert.deepEqual(TD.cellOf(t('t1'), 'go'), { value: '2026-01-05', late: false, note: 'Planned 2026-01-05' });
  assert.deepEqual(TD.cellOf(t('t1'), 'start'), { value: '2026-01-12', late: true, note: 'Planned 2026-01-10, done 2 days late' });
  assert.deepEqual(TD.cellOf(t('t2'), 'start').note, 'Planned 2026-04-02, done 1 day late');
  assert.deepEqual(TD.cellOf(t('t1'), 'reqs'), { value: '', late: false, note: 'Planned 2026-02-01' });
  assert.deepEqual(TD.cellOf(t('t2'), 'go'), { value: '2026-03-01', late: false, note: 'No planned date' });
  assert.deepEqual(TD.cellOf(t('t1'), 'handover'), { value: '', late: false, note: 'No planned date' });
  assert.equal(TD.cellOf(t('t3'), 'go').late, false, 'done before the plan');
});

test('an editor has a cell per phase to edit; the nine columns in the order of the phases', () => {
  const out = page(H.model(texts()));
  assert.match(out, /<table class="data" id="dates-grid">/);
  assert.match(out, /<td class="cell is-late" id="real-t1-start" data-id="t1" data-phase="start" data-value="2026-01-12" title="Planned 2026-01-10, done 2 days late">2026-01-12<\/td>/);
  assert.match(out, /<td class="cell" id="real-t1-done" data-id="t1" data-phase="done" data-value="" title="No planned date"><\/td>/);
  assert.equal(out.match(/<td class="cell/g).length, 18);
  assert.deepEqual([...out.matchAll(/<a class="sort" [^>]*>([^<]+)<\/a>/g)].map((x) => x[1]),
    ['Identifier', 'Name', 'State', 'Go', 'Início', 'Requisitos', 'ISMN', 'UMC', 'Tramitação', 'Contrato', 'Vistos', 'Execução']);
  assert.match(out, /data-today="2026-06-01"/);
  assert.match(out, /<td>Sem nome<\/td>/, 'without a name, the description');
  assert.match(page(H.model(texts()), { who: 'e' }), /id="dates-grid"/);
});

test('a viewer, nobody and a folder open for reading see the same dates and nothing that edits', () => {
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) {
    const out = page(H.model(texts()), opts);
    assert.match(out, /<td class="nowrap is-late" title="Planned 2026-01-10, done 2 days late">2026-01-12<\/td>/);
    assert.doesNotMatch(out, /dates-grid|dates-status|class="cell|data-today|grid-help|data-value/, JSON.stringify(opts));
  }
});

test('the groups, the search and the scope are those of the list; Clear stays on the page', () => {
  const m = H.model(texts());
  assert.deepEqual(ids(page(m)).sort(), ['t1', 't2']);
  assert.deepEqual(ids(page(m, { hash: '#/tenders/dates?group=all' })).length, 4);
  assert.deepEqual(ids(page(m, { hash: '#/tenders/dates?group=archived' })), ['t4']);
  assert.deepEqual(ids(page(m, { hash: '#/tenders/dates?q=adobe' })), ['t1']);
  assert.deepEqual(ids(page(m, { hash: '#/tenders/dates?scope=1' })), ['t1']);
  assert.match(page(m), /<a href="#\/tenders\/dates">Clear<\/a>/);
  let gone = null;
  TD.dates.forms['tender-filter'](Object.assign(H.ctx(m, { hash: '#/tenders/dates?sort=-go&page=2' }), { go: (h) => { gone = h; } }), { q: ' a  b ', group: 'open', state: '', scope: '', type: '' });
  assert.equal(gone, '#/tenders/dates?sort=-go&q=a+b');
});

test('every column sorts, a tender without the date last both ways; an unknown column is ignored', () => {
  const m = H.model(texts()), by = (k) => ids(page(m, { hash: '#/tenders/dates?group=all&sort=' + k }));
  assert.deepEqual(by('go'), ['t3', 't1', 't2', 't4']);
  assert.deepEqual(by('-go'), ['t2', 't1', 't3', 't4']);
  assert.deepEqual(by('name'), ['t1', 't3', 't4', 't2']);
  assert.deepEqual(by('nothing'), by(''));
  assert.match(page(m, { hash: '#/tenders/dates?sort=go' }), /Clear sort/);
});

test('50 a page, or all', () => {
  const tenders = {};
  for (let i = 1; i <= 51; i++) tenders['n' + i] = tender({ internal_id: 'N-' + i, state: 'go' });
  const m = H.model(H.folder({ tenders }));
  assert.equal(ids(page(m)).length, 50);
  assert.equal(ids(page(m, { hash: '#/tenders/dates?page=2' })).length, 1);
  assert.equal(ids(page(m, { hash: '#/tenders/dates?page=all' })).length, 51);
});

test('hostile text from the folder is text', () => {
  const out = page(H.model(H.folder({ tenders: { x: tender({ internal_id: H.HOSTILE, aka: H.HOSTILE, state: 'go' }) } })), { hash: '#/tenders/dates?q=' + encodeURIComponent('<img') });
  assert.equal(out.split(H.ESCAPED).length - 1, 2);
  assert.doesNotMatch(out, /<img/);
});

test('saving answers with every cell as it is now; the late mark follows', async () => {
  const w = await H.shell(texts());
  const save = (cells, opts) => TD.dates.actions['dates-save'](Object.assign(w.make('#/tenders/dates'), opts), null, cells);
  const r = await save({ t1: { reqs: { from: '', to: '2026-02-04' } }, t2: { go: { from: '2026-03-01', to: '' } } });
  assert.equal(r.ok, true);
  assert.equal(r.n, 2);
  assert.deepEqual(r.cells.t1.reqs, { value: '2026-02-04', late: true, note: 'Planned 2026-02-01, done 3 days late' });
  assert.equal(r.cells.t2.go.value, '');
  assert.equal(r.cells.t4.go.value, '');
  assert.deepEqual(w.log.messages, []);
});

test('a refusal is said and answered as not saved: a date changed elsewhere, a viewer, a request not understood', async () => {
  const w = await H.shell(texts());
  const save = (cells, actor) => TD.dates.actions['dates-save'](Object.assign(w.make('#/tenders/dates'), actor ? { actor } : {}), null, cells);
  const no = async (cells, re, actor) => {
    const r = await save(cells, actor);
    assert.equal(r.ok, false);
    assert.equal(r.n, 0);
    assert.match(r.reason, re);
    assert.equal(r.cells.t1.go.value, '2026-01-05', 'the cells as they are');
  };
  await no({ t1: { go: { from: '', to: '2026-02-04' } } }, /changed elsewhere/);
  assert.match(w.log.messages.at(-1).text, /was changed elsewhere meanwhile, and is now 2026-01-05/);
  await no({ t1: { go: { from: '2026-01-05', to: '2026-02-04' } } }, /Only an editor/, { person: 'v', role: 'viewer' });
  await no(null, /Nothing to change/);
  assert.equal(w.repo.model.tender.get('t1').phases.go.real_on, '2026-01-05');
});
