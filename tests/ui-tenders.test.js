// The tender pages drawn from a context as the shell gives it (list.html, detail.html/_detail.html, form.html) and
// their forms and actions run against a folder in memory: no tender, one, many, more than a page; every group, state,
// scope and type filter alone and together; the search; each sort; each state and its allowed moves, the closed
// states; lots stored by either tender, missing or unreadable; the contracts that come from it; phases all empty and
// at the year 9999; the Gantt; each role and a folder open for reading; a refused form; every refusal of the
// services; an id that is no record; hostile text from the folder.
// @relation(TND-0001, scope=file)
// @relation(TND-0003, scope=file)
// @relation(TND-0004, scope=file)
// @relation(TND-0005, scope=file)
// @relation(TND-0006, scope=file)
// @relation(TND-0007, scope=file)
// @relation(TND-0008, scope=file)
// @relation(TND-0009, scope=file)
// @relation(TND-0010, scope=file)
// @relation(TND-0013, scope=file)
// @relation(TND-0015, scope=file)
// @relation(TND-0016, scope=file)
// @relation(TND-0019, scope=file)
// @relation(TND-0020, scope=file)
// @relation(TND-0021, scope=file)
// @relation(TND-0026, scope=file)
// @relation(TND-0027, scope=file)
// @relation(UI-0005, scope=file)
// @relation(UI-0009, scope=file)
// @relation(UI-0010, scope=file)
// @relation(UI-0016, scope=file)
// @relation(UI-0023, scope=file)
// @relation(STO-0007, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const TP = require('../app/js/ui/pages/tenders.js');
const R = require('../app/js/ui/router.js');
const W = require('../app/js/domain/workflow.js');

const s = (x) => String(x);
const HOSTILE = H.HOSTILE, ESCAPED = H.ESCAPED;

// a tender file: strings quoted, days, booleans and lists as TOML writes them; `extra`: more text (phases, journal)
function tender(o, extra = '') {
  return Object.entries(o).map(([k, v]) => k + ' = ' + (Array.isArray(v) ? JSON.stringify(v) : typeof v === 'boolean' || /^state_due$/.test(k) ? v : H.toml(v))).join('\n') + '\n' + extra;
}
const phases = (o) => '\n[phases]\n' + Object.entries(o).map(([k, [due, real]]) => k + ' = { ' + [due ? 'due_on = ' + due : '', real ? 'real_on = ' + real : ''].filter(Boolean).join(', ') + ' }').join('\n') + '\n';
const scope = (id, name, parent) => ({ id, name, parent });
const fold = (o) => H.model(H.folder(o));
const listOf = (m, hash, opts) => s(TP.list.render(H.ctx(m, Object.assign({ hash: hash || '#/tenders' }, opts))));
const detailOf = (m, id, opts) => s(TP.detail.render(H.ctx(m, Object.assign({ hash: '#/tenders/' + id }, opts))));
const formOf = (m, id, opts) => s((id ? TP.edit : TP.create).render(H.ctx(m, Object.assign({ hash: id ? '#/tenders/' + id + '/edit' : '#/tenders/new' }, opts))));
const ids = (out) => [...out.matchAll(/<td class="nowrap row-link"><a data-detail href="#\/tenders\/([^"]+)">/g)].map((x) => x[1]);
const summary = (out) => /<p class="muted">(\d+ tenders?) · base price total <strong>([^<]*)<\/strong>/.exec(out).slice(1).map((v) => v.replace(/\u00a0/g, ' '));

// DGA > Apps (Adobe, Outsystems) and Formação; two types; people ADM, EDI, VIE (roles) and JPM
const base = (tenders, extra = {}) => Object.assign({
  scopes: [scope('1', 'DGA'), scope('2', 'Apps', '1'), scope('3', 'Adobe', '2'), scope('4', 'Outsystems', '2'), scope('5', 'Formação', '1')],
  types: [{ id: 'y1', code: 'cPub', description: 'Concurso público', phase_offsets: { start: 10, contr: 45 } }, { id: 'y2', code: 'AD' }],
  people: [{ id: 'p1', ref: 'JPM', name: 'João' }], tenders
}, extra);
const four = () => fold(base({
  t1: tender({ internal_id: 'DGA-1', reference: '168/UMC/2024', aka: 'Adobe CC', scope: '3', tender_type: 'y1', price_base: '50000.00', state: 'tramitacao', state_due: '2026-09-01' }),
  t2: tender({ internal_id: 'DGA-2', aka: 'Outsystems', scope: '4', tender_type: 'y2', price_base: '1000.50', state: 'lead' }),
  t3: tender({ internal_id: 'DGA-3', description: 'Formação de utilizadores', scope: '5', state: 'sucesso', state_due: '2025-01-01' }),
  t4: tender({ internal_id: 'DGA-4', aka: 'Velho', scope: '3', state: 'go', archived: true, price_base: '10.00' })
}));

// ---- the list

test('list: no tender says so, counts zero and offers New tender to editors only; Procedure types to everyone', () => {
  const m = fold({});
  for (const who of ['a', 'e']) {
    const out = listOf(m, '#/tenders', { who });
    assert.match(out, /<h1>Tenders<\/h1>/);
    assert.match(out, /<a class="button" href="#\/tenders\/types">Procedure types<\/a>\s*<a class="button" href="#\/tenders\/new">New tender<\/a>/);
    assert.match(out, /<p class="muted">No tenders match\.<\/p>/);
    assert.deepEqual(summary(out), ['0 tenders', '0,00 €']);
    assert.doesNotMatch(out, /<table|class="pager"|Clear sort/);
    assert.match(out, /data-detail-mode="panel"/, 'the switch of detail_mode.html');
    assert.match(out, /<div id="split-layout" class="split-layout"><div class="split-main">/);
    assert.match(out, /<aside id="detail-panel" class="detail-panel" hidden aria-label="Detail">/);
  }
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }, { who: 'e', readOnly: true }]) {
    const out = listOf(m, '#/tenders', opts);
    assert.doesNotMatch(out, /New tender/, JSON.stringify(opts));
    assert.match(out, /Procedure types/);
  }
  assert.equal(TP.list.title(), 'Tenders');
  assert.deepEqual(TP.listRows(m), []);
});

test('list: one tender, every cell as list.html draws it, and the fallbacks of the empty ones', () => {
  const m = fold(base({ t1: tender({ internal_id: 'DGA-1', reference: '168/UMC/2024', aka: 'Adobe CC', scope: '3', tender_type: 'y1', price_base: '1250.50', state: 'tramitacao', state_due: '2026-09-01' }) }));
  const out = listOf(m);
  assert.deepEqual(summary(out), ['1 tender', '1.250,50 €']);
  assert.match(out, /<td class="nowrap row-link"><a data-detail href="#\/tenders\/t1">168\/UMC\/2024<\/a><\/td>\s*<td>Adobe CC<\/td>\s*<td><a href="#\/tenders\?group=all&amp;scope=3">Adobe<\/a><\/td>\s*<td>cPub<\/td>\s*<td><span class="badge open">Tramitação<\/span><\/td>\s*<td class="nowrap">2026-09-01<\/td>\s*<td class="num">1\.250,50[\s\u00a0]€<\/td>/);
  // the identifier when there is no reference; "(no id)" when neither; the description when there is no short name
  const bare = listOf(fold(base({ t9: tender({ state: 'lead' }) })));
  assert.match(bare, /<a data-detail href="#\/tenders\/t9">\(no id\)<\/a><\/td>\s*<td><\/td>\s*<td><\/td>\s*<td><\/td>\s*<td><span class="badge open">Lead<\/span><\/td>\s*<td class="nowrap"><\/td>\s*<td class="num"><\/td>/);
  const desc = listOf(fold(base({ t9: tender({ internal_id: 'X-1', description: 'Só descrição', state: 'lead' }) })));
  assert.match(desc, /<a data-detail href="#\/tenders\/t9">X-1<\/a><\/td>\s*<td>Só descrição<\/td>/);
});

test('list: the group decides what is there (open by default, an unknown one is open, archived wins over closed)', () => {
  const m = four();
  assert.deepEqual(ids(listOf(m)).sort(), ['t1', 't2']);
  assert.deepEqual(ids(listOf(m, '#/tenders?group=closed')), ['t3']);
  assert.deepEqual(ids(listOf(m, '#/tenders?group=archived')), ['t4']);
  assert.deepEqual(ids(listOf(m, '#/tenders?group=all')).sort(), ['t1', 't2', 't3', 't4']);
  for (const bad of ['bogus', '', 'ALL', 'open ', '__proto__', 'constructor']) assert.deepEqual(ids(listOf(m, '#/tenders?group=' + encodeURIComponent(bad))).sort(), ['t1', 't2'], bad);
  const m2 = fold(base({ t1: tender({ state: 'cancelado', archived: true }), t2: tender({ state: 'perdido' }) }));
  assert.deepEqual(ids(listOf(m2, '#/tenders?group=closed')), ['t2'], 'an archived closed tender is archived, not closed');
  assert.match(listOf(m2, '#/tenders?group=archived'), /<span class="badge archived">Cancelado<\/span>/);
  assert.match(listOf(m2, '#/tenders?group=closed'), /<span class="badge closed">Perdido<\/span>/);
  for (const st of W.CLOSED) assert.equal(TP.statusGroup({ state: st, archived: false }), 'closed', st);
  for (const st of Object.keys(W.STATES).filter((x) => !W.CLOSED.includes(x))) assert.equal(TP.statusGroup({ state: st, archived: false }), 'open', st);
});

test('list: filters by state, scope (with its sub-scopes) and type, alone and together; what is no state or no record is ignored', () => {
  const m = four();
  assert.deepEqual(ids(listOf(m, '#/tenders?group=all&state=lead')), ['t2']);
  assert.deepEqual(ids(listOf(m, '#/tenders?state=sucesso')), [], 'the state within the group open');
  assert.deepEqual(ids(listOf(m, '#/tenders?group=closed&state=sucesso')), ['t3']);
  for (const bad of ['LEAD', 'nope', 'constructor', '__proto__']) assert.deepEqual(ids(listOf(m, '#/tenders?group=all&state=' + bad)).length, 4, bad);
  assert.deepEqual(ids(listOf(m, '#/tenders?group=all&scope=2')).sort(), ['t1', 't2', 't4'], 'a group scope includes its sub-scopes');
  assert.deepEqual(ids(listOf(m, '#/tenders?group=all&scope=1')).length, 4);
  assert.deepEqual(ids(listOf(m, '#/tenders?group=all&scope=3')).sort(), ['t1', 't4']);
  assert.deepEqual(ids(listOf(m, '#/tenders?group=all&scope=99')).length, 4, 'a scope that is no record filters nothing');
  assert.deepEqual(ids(listOf(m, '#/tenders?group=all&type=y1')), ['t1']);
  assert.deepEqual(ids(listOf(m, '#/tenders?group=all&type=y2')), ['t2']);
  assert.deepEqual(ids(listOf(m, '#/tenders?group=all&type=nope')).length, 4);
  assert.deepEqual(ids(listOf(m, '#/tenders?group=all&scope=2&type=y1&state=tramitacao')), ['t1']);
  assert.deepEqual(ids(listOf(m, '#/tenders?group=all&scope=5&type=y1')), []);
  assert.deepEqual(summary(listOf(m, '#/tenders?group=all&scope=3')), ['2 tenders', '50.010,00 €']);
  assert.deepEqual(summary(listOf(m, '#/tenders?group=closed')), ['1 tender', '0,00 €'], 'no base price: the total is 0,00 €');
  // the boxes show what was chosen
  const out = listOf(m, '#/tenders?group=closed&state=sucesso&scope=5&type=y2');
  assert.match(out, /<option value="closed" selected>Closed<\/option>/);
  assert.match(out, /<option value="sucesso" selected>Sucesso<\/option>/);
  assert.match(out, /<option value="5" selected>Formação<\/option>/);
  assert.match(out, /<option value="y2" selected>AD<\/option>/);
});

test('list: the boxes offer every state in workflow order, the scopes without sub-scopes, the types by code', () => {
  const out = listOf(four());
  const opts = (name) => [...new RegExp('<select name="' + name + '"[^>]*>([\\s\\S]*?)</select>').exec(out)[1].matchAll(/<option value="([^"]*)"/g)].map((x) => x[1]);
  assert.deepEqual(opts('group'), ['open', 'closed', 'archived', 'all']);
  assert.deepEqual(opts('state'), [''].concat(Object.keys(W.STATES)));
  assert.deepEqual(opts('scope'), ['', '3', '5', '4'], 'leaves by name: Adobe, Formação, Outsystems');
  assert.deepEqual(opts('type'), ['', 'y2', 'y1'], 'AD before cPub, case ignored');
});

test('list: the search matches every word in identifier, reference, name, description or scope, ignoring case and accents as PostgreSQL does', () => {
  const m = four();
  const q = (w) => ids(listOf(m, '#/tenders?group=all&q=' + encodeURIComponent(w))).sort();
  assert.deepEqual(q('dga-1'), ['t1']);
  assert.deepEqual(q('168/umc'), ['t1']);
  assert.deepEqual(q('adobe'), ['t1', 't4'], 'name and scope');
  assert.deepEqual(q('UTILIZADORES'), ['t3']);
  assert.deepEqual(q('formação dga-3'), ['t3']);
  assert.deepEqual(q('formacao'), [], 'an accent is a different letter');
  assert.deepEqual(q('adobe outsystems'), []);
  assert.deepEqual(q('   '), ['t1', 't2', 't3', 't4']);
  assert.match(listOf(m, '#/tenders?q=%3Cb%3E'), /value="&lt;b&gt;"/);
  // M9 audit (F12): each field alone — the short name "Velho" is in no other field of any tender
  assert.deepEqual(q('velho'), ['t4'], 'the short name alone');
  assert.deepEqual(q('cc'), ['t1'], 'a word of the short name only');
});

test('list: the default order is the completion due first, those without last, the newest id first among equals; each header sorts', () => {
  const m = fold(base({
    t1: tender({ internal_id: 'B', state: 'go', state_due: '2026-05-01', price_base: '5.00' }),
    t2: tender({ internal_id: 'a', state: 'lead', price_base: '9.00' }),
    t3: tender({ internal_id: 'C', state: 'tramitacao', state_due: '2026-01-01' }),
    t4: tender({ internal_id: 'D', state: 'lead' })
  }));
  assert.deepEqual(ids(listOf(m)), ['t3', 't1', 't4', 't2']);
  assert.deepEqual(ids(listOf(m, '#/tenders?sort=state')), ['t4', 't2', 't1', 't3'], 'workflow order, then the default');
  assert.deepEqual(ids(listOf(m, '#/tenders?sort=-state')), ['t3', 't1', 't4', 't2']);
  assert.deepEqual(ids(listOf(m, '#/tenders?sort=reference')), ['t2', 't1', 't3', 't4'], 'case ignored');
  assert.deepEqual(ids(listOf(m, '#/tenders?sort=-price')), ['t2', 't1', 't3', 't4'], 'no price last both ways');
  assert.deepEqual(ids(listOf(m, '#/tenders?sort=price')), ['t1', 't2', 't3', 't4']);
  assert.deepEqual(ids(listOf(m, '#/tenders?sort=state,-price')), ['t2', 't4', 't1', 't3']);
  assert.deepEqual(ids(listOf(m, '#/tenders?sort=bogus')), ['t3', 't1', 't4', 't2']);
  assert.match(listOf(m, '#/tenders?sort=state'), /Clear sort/);
  // the first column is headed Identifier; its key in the address stays "reference"
  assert.match(listOf(m), /<a class="sort" href="#\/tenders\?sort=reference" title="Sort by identifier">Identifier<\/a>/);
  assert.doesNotMatch(listOf(m), />Reference<\/a>/);
  assert.match(listOf(m, '#/tenders?sort=state'), /<th scope="col" class="num"[^>]*>\s*<a class="sort" href="[^"]*" title="Sort by base price">Base price<\/a>/);
});

test('list: 50 a page with the pager; "all" shows every one; the filters stay in the links', () => {
  const many = {};
  for (let i = 1; i <= 51; i++) many['t' + i] = tender({ internal_id: 'N' + i, state: 'lead', price_base: '1.00' });
  const m = fold(base(many));
  const p1 = listOf(m, '#/tenders?group=all');
  assert.equal(ids(p1).length, 50);
  assert.deepEqual(summary(p1), ['51 tenders', '51,00 €']);
  assert.match(p1, /Page 1 of 2/);
  assert.match(p1, /href="#\/tenders\?group=all&amp;page=2">Next ›<\/a>/);
  assert.equal(ids(listOf(m, '#/tenders?group=all&page=2')).length, 1);
  assert.equal(ids(listOf(m, '#/tenders?group=all&page=ALL')).length, 51);
  assert.equal(ids(listOf(m, '#/tenders?group=all&page=99')).length, 1, 'out of range is the last page');
  assert.equal(ids(listOf(m, '#/tenders?group=all&page=x')).length, 50);
});

test('list: names from the folder are text in the cells, the links and the boxes', () => {
  const m = fold(base({ t1: tender({ internal_id: HOSTILE, aka: HOSTILE, scope: '9', state: 'lead' }) }, {
    scopes: [scope('1', 'DGA'), scope('9', HOSTILE, '1')], types: [{ id: 'y1', code: HOSTILE }] }));
  const out = listOf(m);
  assert.doesNotMatch(out, /<img src=x/);
  assert.ok(out.split(ESCAPED).length >= 4, 'reference, name, scope, the scope and type boxes');
});

test('list: Filter writes the choices to the address keeping the sort, dropping the page, leaving out the open group and empty choices', () => {
  const m = four();
  const went = [];
  const c = Object.assign(H.ctx(m, { hash: '#/tenders?sort=-price&page=2' }), { go: (h) => went.push(h) });
  TP.list.forms['tender-filter'](c, { q: '  Adobe   CC ', group: 'open', state: '', scope: '3', type: '' });
  assert.deepEqual(went, ['#/tenders?sort=-price&q=Adobe+CC&scope=3']);
  TP.list.forms['tender-filter'](c, { q: '', group: 'all', state: 'lead', scope: '', type: 'y1' });
  assert.equal(went[1], '#/tenders?sort=-price&group=all&state=lead&type=y1');
});

// ---- the detail

const full = () => fold(base({
  t1: tender({ internal_id: 'DGA-1', reference: '168/UMC/2024', aka: 'Adobe CC', description: 'Linha 1\nLinha 2', scope: '3', tender_type: 'y1',
    price_base: '50000.00', state: 'tramitacao', state_due: '2026-09-01', focal_np: 'p1', focal_umc: 'e', lots: ['t2'], notes: 'Nota' },
  phases({ go: ['2026-01-05', '2026-01-05'], start: ['2026-01-22', '2026-01-30'], reqs: ['2026-02-19', null], handover: ['2026-08-03', null] })),
  t2: tender({ internal_id: 'DGA-2', aka: 'Lote 2', state: 'lead' }),
  t3: tender({ internal_id: 'DGA-3', aka: 'Lote 3', state: 'lead', lots: ['t1'] })
}, { contracts: { c1: 'number = "10/2026"\naka = "Um"\ntender = "t1"\ncontract_date = 2026-03-01\n', c2: 'number = "11/2026"\naka = "Dois"\ntender = "t1"\n' } }));

test('detail: every section as _detail.html draws it, for an editor', () => {
  const out = detailOf(full(), 't1', { who: 'e', today: '2026-06-01' });
  assert.match(out, /^<p><a data-back href="#\/tenders">‹ Back<\/a><\/p>\s*<div id="detail-body">/);
  assert.match(out, /<h1>168\/UMC\/2024 - Adobe CC <span class="badge open">Tramitação<\/span><\/h1>/);
  assert.match(out, /<a class="button" href="#\/tenders\/t1\/edit">Edit<\/a>/);
  assert.match(out, /<form method="post" class="inline" data-form="archive"><input type="hidden" name="archived" value="1"><button type="submit">Archive<\/button><\/form>/);
  assert.doesNotMatch(out, /data-form="delete"/, 'an editor does not delete');
  assert.match(out, /<p class="muted">Esclarecimentos, relatório preliminar, audiência prévia, relatório final, adjudicação<\/p>/);
  assert.match(out, /<div class="workflow-box">\s*<form method="post" class="row" data-form="state">\s*<label for="to-state">Change state<\/label>\s*<select name="to" id="to-state"><option value="contrato" title="[^"]+">Contrato<\/option><option value="base" title="[^"]+">BASE<\/option><option value="perdido" title="Projeto abortado">Perdido<\/option><\/select>\s*<button type="submit">Change<\/button>/);
  assert.match(out, /<form method="post" class="inline" data-form="replan" data-confirm="Replan the due dates from the real Go date and the procedure type\? The existing due dates are replaced\.">/);
  assert.match(out, /<dt>Identifier<\/dt><dd>DGA-1<\/dd>\s*<dt>Reference<\/dt><dd>168\/UMC\/2024<\/dd>\s*<dt>Description<\/dt><dd>[\s\S]*?<\/dd>\s*<dt>Scope<\/dt>/);
  assert.match(out, /<dd>\/<a href="#\/tenders\?group=all&amp;scope=1">DGA<\/a>\/<a href="#\/tenders\?group=all&amp;scope=2">Apps<\/a>\/<a href="#\/tenders\?group=all&amp;scope=3">Adobe<\/a><\/dd>/);
  assert.match(out, /<dt>Procedure type<\/dt><dd>cPub - Concurso público<\/dd>/);
  assert.match(out, /<dt>Base price<\/dt><dd>50\.000,00[\s\u00a0]€<\/dd>/);
  assert.match(out, /<dt>Completion due<\/dt><dd>2026-09-01<\/dd>/);
  assert.match(out, /<dt>Focal points<\/dt><dd>NP: <span class="focal" title="João">JPM<\/span> · NAC: — · UMC: <span class="focal" title="">EDI<\/span><\/dd>/);
  assert.match(out, /<dt>Description<\/dt><dd>Linha 1<br>Linha 2<\/dd>/);
  assert.match(out, /<dt>Lots<\/dt>\s*<dd><a href="#\/tenders\/t3">DGA-3 - Lote 3<\/a>, <a href="#\/tenders\/t2">DGA-2 - Lote 2<\/a><\/dd>/, 'the pair stored here and the one stored by the other tender');
  assert.match(out, /<dt>Contracts<\/dt>\s*<dd><a href="#\/contracts\/c1">10\/2026 - Um<\/a>, <a href="#\/contracts\/c2">11\/2026 - Dois<\/a><\/dd>/);
  assert.match(out, /<dt>Notes<\/dt><dd>Nota<\/dd>/);
  assert.match(out, /<details class="collapsible" id="journal">[\s\S]*data-action="journal-log"/);
  assert.ok(out.indexOf('id="journal"') < out.indexOf('<h2>Workflow</h2>'), 'the Journal before the Workflow');
  assert.match(out, /<h2>Workflow<\/h2>\s*<div class="gw">/);
  assert.match(out, /<details class="collapsible" id="dates">\s*<summary><h3>Due and real dates<\/h3><\/summary>/);
  assert.match(out, /<tr><td>Go<\/td><td class="nowrap">2026-01-05<\/td><td class="nowrap">2026-01-05<\/td><\/tr><tr><td>Início<\/td><td class="nowrap">2026-01-22<\/td><td class="nowrap">2026-01-30<\/td><\/tr><tr><td>Requisitos<\/td><td class="nowrap">2026-02-19<\/td><td class="nowrap"><\/td><\/tr>/);
  assert.equal((out.match(/<tr><td>[^<]+<\/td><td class="nowrap">/g) || []).length, 9, 'the nine phases');
  assert.equal(TP.detail.title(H.ctx(full(), { hash: '#/tenders/t1' })), '168/UMC/2024 - Adobe CC');
});

test('detail: the lots both ways, a lot whose file is gone or can\'t be read is not listed; the other tender lists this one', () => {
  const m = full();
  assert.match(detailOf(m, 't2'), /<dt>Lots<\/dt>\s*<dd><a href="#\/tenders\/t1">168\/UMC\/2024 - Adobe CC<\/a><\/dd>/);
  assert.match(detailOf(m, 't3'), /<dt>Lots<\/dt>\s*<dd><a href="#\/tenders\/t1">/);
  const gone = fold(base({ t1: tender({ internal_id: 'A', state: 'lead', lots: ['t9'] }) }));
  assert.match(detailOf(gone, 't1'), /<dt>Lots<\/dt>\s*<dd>—<\/dd>/);
  const unread = fold(base({ t1: tender({ internal_id: 'A', state: 'lead', lots: ['t9'] }) }, { extra: { 'tenders/t9.toml': 'bad =' } }));
  assert.match(detailOf(unread, 't1'), /<dt>Lots<\/dt>\s*<dd>—<\/dd>/);
  assert.match(detailOf(m, 't2'), /<dt>Contracts<\/dt>\s*<dd>—<\/dd>/);
});

test('detail: each state offers only the moves the workflow allows; a closed one says it is closed', () => {
  for (const [code] of Object.entries(W.STATES)) {
    const m = fold(base({ t1: tender({ internal_id: 'A', state: code }) }));
    const out = detailOf(m, 't1', { who: 'e' });
    const offered = [...out.matchAll(/<option value="([^"]+)" title="[^"]*">/g)].map((x) => x[1]);
    assert.deepEqual(offered, W.next_states(code), code);
    assert.equal(/No further state: the tender is closed\./.test(out), W.is_closed(code), code);
    assert.equal(/<select name="to"/.test(out), !W.is_closed(code), code);
    assert.match(out, new RegExp('<p class="muted">' + W.STATES[code][1] + '</p>'));
  }
  const lead = detailOf(fold(base({ t1: tender({ internal_id: 'A', state: 'lead' }) })), 't1', { who: 'a' });
  assert.match(lead, /<option value="go" title="Decisão de contratar">Go<\/option><option value="cancelado" title="Projeto cancelado">Cancelado<\/option>/);
});

test('detail: the buttons of each role; an archived tender offers Restore; a viewer, nobody and a folder open for reading see none', () => {
  const m = fold(base({ t1: tender({ internal_id: 'A', state: 'lead' }), t2: tender({ internal_id: 'B', state: 'go', archived: true }) }));
  const admin = detailOf(m, 't1', { who: 'a' });
  assert.match(admin, /<form method="post" class="inline" data-form="delete" data-confirm="Delete this tender\?"><button type="submit" class="danger">Delete<\/button><\/form>/);
  assert.match(detailOf(m, 't2', { who: 'a' }), /<input type="hidden" name="archived" value="0"><button type="submit">Restore<\/button>/);
  assert.match(detailOf(m, 't2', { who: 'a' }), /<span class="badge archived">Go<\/span>/);
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }, { who: 'e', readOnly: true }]) {
    const out = detailOf(m, 't1', opts);
    assert.doesNotMatch(out, /workflow-box|data-form=|Edit<\/a>|data-action="journal-log"/, JSON.stringify(opts));
    assert.match(out, /<dt>Identifier<\/dt><dd>A<\/dd>/, 'the facts are there for every role');
  }
});

test('detail: nothing known shows dashes; no real Go date replaces the chart by a note; the dates table is empty', () => {
  const m = fold(base({ t1: tender({ state: 'lead' }) }));
  const out = detailOf(m, 't1');
  assert.match(out, /<h1>Tender t1 <span class="badge open">Lead<\/span><\/h1>/);
  assert.match(out, /<dt>Identifier<\/dt><dd>—<\/dd>\s*<dt>Reference<\/dt><dd>— \(not numbered yet\)<\/dd>\s*<dt>Description<\/dt><dd>—<\/dd>\s*<dt>Scope<\/dt>\s*<dd>—<\/dd>\s*<dt>Procedure type<\/dt><dd>—<\/dd>\s*<dt>Base price<\/dt><dd>—<\/dd>\s*<dt>Completion due<\/dt><dd>—<\/dd>\s*<dt>Focal points<\/dt><dd>NP: — · NAC: — · UMC: —<\/dd>/);
  assert.match(out, /<dt>Notes<\/dt><dd>—<\/dd>/);
  assert.match(out, /<p class="muted">The Gantt chart starts at the real date of the Go phase; set it \(Edit, Workflow\) to see it\.<\/p>/);
  assert.doesNotMatch(out, /class="gw"/);
  assert.equal((out.match(/<td class="nowrap"><\/td><td class="nowrap"><\/td>/g) || []).length, 9);
  // only due dates, no real Go: no chart either
  const dues = fold(base({ t1: tender({ state: 'lead' }, phases({ go: ['2026-01-01', null], start: ['2026-02-01', null] })) }));
  assert.match(detailOf(dues, 't1'), /The Gantt chart starts at the real date of the Go phase/);
});

test('detail: the workflow Gantt as the original draws it: positions as numbers, Edit plan and a handle on the bar that can change for an editor; the forecast switch while a phase runs', () => {
  const m = full();
  const out = detailOf(m, 't1', { who: 'e', today: '2026-06-01' });
  assert.match(out, /<div class="gw-chart" data-t0="\d{4}-\d\d-\d\d" data-days="\d+" data-go="2026-01-05" data-base="2026-01-22,2026-02-19,,,,,,2026-08-03">/);
  assert.match(out, /<div class="gw-milestone gw-go" style="left:\d+(\.\d+)?%" title="Go: 2026-01-05"><\/div>/);
  assert.match(out, /<div class="gw-today" style="left:\d+(\.\d+)?%" title="Today: 2026-06-01"><\/div>/);
  assert.match(out, /<div class="gw-row gw-phase gw-late" title="Início\nPlanned: 2026-01-05 → 2026-01-22 \(17 days\)\nReal: 2026-01-05 → 2026-01-30 \(25 days\)\nDeviation: 8 days late" data-phase="start"/);
  assert.match(out, /<span class="gw-slip" style="left:[\d.]+%">\+8 d<\/span>/);
  assert.match(out, /<div class="gw-bar gw-planned" style="left:[\d.]+%;width:[\d.]+%"><\/div>/);
  assert.match(out, /<label class="gw-forecast-switch"[^>]*><input type="checkbox" class="gw-forecast-toggle" data-forecast-toggle> Forecast<\/label>/);
  assert.match(out, /<span class="gw-legend-item gw-forecast-legend">/);
  // editing the plan (M7): the box, the review box, and a handle on the one bar that can change (reqs: start is done)
  assert.match(out, /<div class="gw-edit" data-plan-edit>\s*<button type="button" class="gw-edit-toggle" data-plan-toggle aria-expanded="false">Edit plan<\/button>/);
  assert.match(out, /<div id="plan-review" class="gw-review-box" aria-live="polite"><\/div>\s*<div class="gw-chart"/);
  assert.deepEqual([...out.matchAll(/data-phase="(\w+)"[^>]*data-editable>/g)].map((x) => x[1]), ['reqs']);
  assert.match(out, /<span class="gw-handle" tabindex="0" role="slider" aria-label="End of Requisitos, 2026-02-19" style="left:[\d.]+%"><\/span>/);
  assert.equal((out.match(/class="gw-handle"/g) || []).length, 1);
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'e', readOnly: true }]) {
    assert.doesNotMatch(detailOf(m, 't1', Object.assign({ today: '2026-06-01' }, opts)), /gw-edit|data-plan|gw-handle|data-editable|plan-review/, JSON.stringify(opts));
  }
  // every phase finished: no forecast; the real end is marked
  const done = fold(base({ t1: tender({ state: 'sucesso' }, phases(Object.fromEntries(Object.keys(W.PHASES).map((k, i) => [k, ['2026-01-0' + (i + 1), '2026-01-0' + (i + 1)]])))) }));
  const d = detailOf(done, 't1', { today: '2026-06-01' });
  assert.doesNotMatch(d, /gw-forecast-toggle/);
  assert.match(d, /<div class="gw-milestone gw-end-actual" style="left:[\d.]+%" title="Real end: 2026-01-09"><\/div>/);
  assert.match(d, /<span class="gw-fact ok"><span class="gw-fact-label">State<\/span><span class="gw-fact-value">Finished<\/span><\/span>/);
});

test('detail: phases at the year 9999 and in the year 1 are drawn and the page ends', () => {
  const m = fold(base({ t1: tender({ state: 'go' }, phases({ go: ['9999-12-01', '9999-12-01'], start: ['9999-12-31', null], handover: ['9999-12-31', null] })),
    t2: tender({ state: 'go' }, phases({ go: [null, '0001-01-01'], start: ['0001-01-02', '0001-01-03'] })) }));
  for (const id of ['t1', 't2']) {
    const out = detailOf(m, id, { today: '2026-06-01' });
    assert.match(out, /<div class="gw">/, id);
    assert.doesNotMatch(out, /NaN|Infinity|undefined/, id);
  }
});

test('place(): only positions as finite numbers, written as Python writes a float', () => {
  assert.equal(s(TP.place({ left: 12.5 })), ' style="left:12.5%"');
  assert.equal(s(TP.place({ left: 0, width: 100 })), ' style="left:0.0%;width:100.0%"');
  for (const bad of [{ left: NaN }, { left: Infinity }, { left: '1;background:url(x)' }, { color: 1 }, { left: null }]) assert.throws(() => TP.place(bad), /not a position/, JSON.stringify(bad));
  assert.equal(TP.pyFloat(3), '3.0');
  assert.equal(TP.pyFloat(0.001), '0.001');
});

test('detail: an id that is no tender, or not an id, is Not Found; in the side panel the body alone is drawn', () => {
  const m = full();
  for (const id of ['t9', 'nope']) {
    assert.match(detailOf(m, id), /Not Found|not found/i, id);
    assert.doesNotMatch(detailOf(m, id), /detail-body/);
  }
  assert.match(String(TP.detail.title(H.ctx(m, { hash: '#/tenders/t9' }))), /Not Found|not found/i);
  const panel = s(TP.detail.render(Object.assign(H.ctx(m, { hash: '#/tenders/t1' }), { panel: true })));
  assert.match(panel, /^<div id="detail-body">/);
  assert.doesNotMatch(panel, /‹ Back/);
});

test('detail: hostile text in every field and in the journal is text', () => {
  const journal = '\n[[journal]]\nid = "j1"\ndate = 2026-01-10\nauthor_name = ' + H.toml(HOSTILE) + '\ncreated_at = 2026-01-10T09:00:00Z\ndescription = ' + H.toml(HOSTILE) +
    '\nbody = "<p>ok</p><script>alert(1)</script><img src=x onerror=alert(1)>"\n';
  const m = fold(base({ t1: tender({ internal_id: HOSTILE, reference: HOSTILE, aka: HOSTILE, description: HOSTILE, notes: HOSTILE, focal_np: 'p9', scope: '9', tender_type: 'y9', state: 'lead', lots: ['t2'] }, journal),
    t2: tender({ internal_id: HOSTILE, state: 'lead' }) }, {
    scopes: [scope('1', 'DGA'), scope('9', HOSTILE, '1')], types: [{ id: 'y9', code: HOSTILE, description: HOSTILE }],
    people: [{ id: 'p9', ref: 'X', name: HOSTILE }] }));
  const out = detailOf(m, 't1', { who: 'a' });
  assert.doesNotMatch(out, /<img src=x|<script>/);
  assert.ok(out.split(ESCAPED).length >= 10, String(out.split(ESCAPED).length));
  assert.match(out, /<span class="focal" title="&lt;img src=x onerror=alert\(1\)&gt;&quot;&#39;&amp;">X<\/span>/);
});

test('detail: the journal of a tender with lots: shared lines say "(also …)", "+" for editors', () => {
  const entry = '\n[[journal]]\nid = "j1"\ndate = 2026-01-10\nauthor_name = "X"\ncreated_at = 2026-01-10T09:00:00Z\ndescription = "Comum"\nalso = ["t2"]\n';
  const m = fold(base({ t1: tender({ internal_id: 'A', state: 'lead', lots: ['t2'] }, entry), t2: tender({ internal_id: 'B', state: 'lead' }) }));
  assert.match(detailOf(m, 't1'), /Comum <span class="muted" title="Also in the journal of these tenders">\(also B\)<\/span>/);
  assert.match(detailOf(m, 't2'), /Comum <span class="muted" title="Also in the journal of these tenders">\(also A\)<\/span>/);
  assert.match(detailOf(m, 't2', { who: 'e' }), /href="#\/tenders\/t2\/journal\/new" data-journal-log data-action="journal-log"/);
});

// ---- the form

test('form: a new tender has the original\'s fields, labels, help texts and widgets, the state (Lead) and the nine phases', () => {
  const m = full();
  const out = formOf(m, null, { who: 'e' });
  assert.match(out, /^<p><a data-back href="#\/tenders">‹ Back<\/a><\/p>\s*<h1>New tender<\/h1>\s*<form method="post" class="stack" id="record-form" data-form="tender">/);
  const labels = [...out.matchAll(/<label for="id_([^"]+)">([^<]+)<\/label>/g)].map((x) => x[1] + '=' + x[2]);
  assert.deepEqual(labels, ['internal_id=Internal id', 'reference=Reference', 'aka=Short name', 'description=Description', 'scope=Scope',
    'tender_type=Procedure type', 'price_base=Base price (EUR)', 'state=State', 'state_due=Completion due', 'focal_np=Focal point NP',
    'focal_nac=Focal point NAC', 'focal_umc=Focal point UMC', 'lots=Lots of the same procedure', 'notes=Notes', 'archived=Archived']);
  assert.match(out, /<input type="text" name="internal_id" value="" maxlength="60" id="id_internal_id">\s*<small class="muted">Our own identifier, e\.g\. DSCI-2026-015<\/small>/);
  assert.match(out, /<input type="text" name="reference" value="" maxlength="80" id="id_reference">\s*<small class="muted">Official reference, e\.g\. 159\/UMC\/2018; empty until numbered<\/small>/);
  assert.match(out, /<textarea name="description" cols="40" rows="2" id="id_description">/);
  assert.match(out, /<textarea name="notes" cols="40" rows="3" id="id_notes">/);
  assert.match(out, /<input type="text" name="price_base" value="" id="id_price_base">\s*<small class="muted">e\.g\. 10\.000,50<\/small>/);
  assert.match(out, /<select name="state" required id="id_state">\s*<option value="lead" selected>Lead<\/option>/, 'required, no empty choice, Lead chosen');
  assert.match(out, /<input type="date" name="state_due" value="" id="id_state_due">/);
  assert.match(out, /<select name="lots" id="id_lots" multiple>/);
  assert.match(out, /<option value="3">\/DGA\/Apps\/Adobe<\/option>/, 'the scope by its whole location');
  assert.match(out, /<option value="y1">cPub - Concurso público<\/option>/);
  assert.match(out, /<option value="p1">JPM - João<\/option>/);
  assert.match(out, /<h2>Workflow<\/h2>\s*<table class="data phases-form">\s*<thead><tr><th>Phase<\/th><th>Due<\/th><th>Real<\/th><\/tr><\/thead>/);
  assert.match(out, /<tr><td>Go<\/td><td><input type="date" name="due_go" value="" id="id_due_go"><\/td><td><input type="date" name="real_go" value="" id="id_real_go"><\/td><\/tr>/);
  assert.equal((out.match(/<input type="date" name="(due|real)_/g) || []).length, 18);
  assert.match(out, /<button type="submit" form="record-form">Save<\/button>/);
  assert.doesNotMatch(out, /Delete/);
  assert.equal(TP.create.title(H.ctx(m, { hash: '#/tenders/new' })), 'New tender');
});

test('form: editing shows what the tender holds (the price as euros, the lots of both files), no state, Delete for administrators only', () => {
  const m = full();
  const out = formOf(m, 't1', { who: 'a' });
  assert.match(out, /<p><a data-back href="#\/tenders\/t1">‹ Back<\/a><\/p>\s*<h1>Edit 168\/UMC\/2024 - Adobe CC<\/h1>/);
  assert.doesNotMatch(out, /name="state"/, 'the state changes only through the workflow');
  assert.match(out, /name="price_base" value="50\.000,00[\s\u00a0]€"/);
  assert.match(out, /name="state_due" value="2026-09-01"/);
  assert.match(out, /<option value="t3" selected>DGA-3 - Lote 3<\/option>/);
  assert.match(out, /<option value="t2" selected>DGA-2 - Lote 2<\/option>/);
  assert.doesNotMatch(out, /<option value="t1"/, 'not a lot of itself');
  assert.match(out, /name="due_go" value="2026-01-05"/);
  assert.match(out, /name="real_start" value="2026-01-30"/);
  assert.match(out, /name="real_reqs" value=""/);
  assert.match(out, /<button type="submit" form="record-delete-form" class="danger">Delete<\/button>/);
  assert.match(out, /<form id="record-delete-form" method="post" data-form="delete" data-confirm="Delete this tender\?"><\/form>/);
  assert.doesNotMatch(formOf(m, 't1', { who: 'e' }), /Delete/);
  assert.equal(TP.edit.title(H.ctx(m, { hash: '#/tenders/t1/edit', who: 'e' })), 'Edit 168/UMC/2024 - Adobe CC');
});

test('form: a refused form is drawn again with what was typed and the message under each field, phases included', () => {
  const m = full();
  const form = { name: 'tender', values: { internal_id: HOSTILE, price_base: 'abc', due_go: '2026-13-01', state: 'lead' }, errors: { price_base: ['Bad price'], due_go: ['Introduza uma data válida.'] } };
  const out = formOf(m, null, { form });
  assert.match(out, /<p class="field has-error">\s*<label for="id_price_base">Base price \(EUR\)<\/label><input type="text" name="price_base" value="abc"[^>]*>[\s\S]*?<span class="field-error">Bad price<\/span>/);
  assert.match(out, /<input type="date" name="due_go" value="2026-13-01" id="id_due_go"><span class="field-error">Introduza uma data válida\.<\/span>/);
  assert.match(out, new RegExp('name="internal_id" value="' + ESCAPED.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.doesNotMatch(out, /<img src=x/);
});

test('form: 403 for a role that may not edit, Not Found for an unknown id, in the page and its title', () => {
  const m = full();
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) {
    assert.match(formOf(m, null, opts), /403/, JSON.stringify(opts));
    assert.match(formOf(m, 't1', opts), /403/, JSON.stringify(opts));
    assert.match(String(TP.create.title(H.ctx(m, Object.assign({ hash: '#/tenders/new' }, opts)))), /403|Forbidden/);
    assert.match(String(TP.edit.title(H.ctx(m, Object.assign({ hash: '#/tenders/t1/edit' }, opts)))), /403|Forbidden/);
  }
  assert.match(formOf(m, 't9', { who: 'a' }), /Not Found|not found/i);
  assert.match(String(TP.edit.title(H.ctx(m, { hash: '#/tenders/t9/edit' }))), /Not Found|not found/i);
});

// ---- the actions

const world = (opts = {}) => H.shell(H.folder(base({
  t1: tender({ internal_id: 'DGA-1', aka: 'Um', state: 'lead', tender_type: 'y1', lots: ['t2'] }, phases({ go: [null, '2026-01-05'] })),
  t2: tender({ internal_id: 'DGA-2', aka: 'Dois', state: 'lead' }),
  t3: tender({ internal_id: 'DGA-3', aka: 'Três', state: 'lead', lots: ['t1'] })
}, Object.assign({ contracts: { c1: 'number = "1"\ntender = "t3"\n' } }, opts.extra || {}))), Object.assign({ who: 'a' }, opts));

test('save: a new tender, "Saved \'<title>\'." and its page; an edit keeps the lot pair the other tender stores', async () => {
  const w = await world();
  await TP.create.forms.tender(w.make('#/tenders/new'), { internal_id: ' N-1 ', aka: 'Novo', state: 'go', price_base: '10.000,50', due_go: '2026-02-01', real_go: '2026-02-02', scope: '3' });
  assert.equal(w.log.done.length, 1, JSON.stringify(w.log));
  const [msg, to] = w.log.done[0];
  assert.equal(msg, "Saved 'N-1 - Novo'.");
  const id = to.replace('#/tenders/', '');
  const t = w.repo.model.tender.get(id);
  assert.equal(t.state, 'go');
  assert.equal(t.price_base, 1000050);
  assert.deepEqual(t.phases.go, { due_on: '2026-02-01', real_on: '2026-02-02' });
  // edit t1 sending the lots the form opened with: t3 stores the pair (t1, t3), it stays there
  const values = TP.formValues(w.repo.model, w.repo.model.tender.get('t1'));
  assert.deepEqual(values.lots.sort(), ['t2', 't3']);
  await TP.edit.forms.tender(w.make('#/tenders/t1/edit'), Object.assign({}, values, { aka: 'Um bis', state: 'cancelado' }));
  assert.deepEqual(w.log.done[1], ["Saved 'DGA-1 - Um bis'.", '#/tenders/t1']);
  assert.equal(w.repo.model.tender.get('t1').state, 'lead', 'an edit does not change the state');
  assert.deepEqual(w.repo.model.tender.get('t1').lots, ['t2']);
  assert.deepEqual(w.repo.model.tender.get('t3').lots, ['t1']);
  // removing a lot stored by the other tender takes it out of that file
  await TP.edit.forms.tender(w.make('#/tenders/t1/edit'), Object.assign({}, values, { lots: ['t2'] }));
  assert.deepEqual(w.repo.model.tender.get('t3').lots, []);
  assert.deepEqual(w.repo.model.refs.lots.list('t1'), ['t2']);
});

test('save: every refusal goes back to the form with the message under its field and nothing is written', async () => {
  const w = await world();
  const before = w.repo.model.tenders.length;
  await TP.create.forms.tender(w.make('#/tenders/new'), { state: '', price_base: 'abc', due_go: '2026-02-30', real_handover: 'x', scope: '1', lots: ['t9'], internal_id: 'x'.repeat(61) });
  const f = w.log.form;
  assert.equal(f.name, 'tender');
  for (const k of ['state', 'price_base', 'due_go', 'real_handover', 'scope', 'lots', 'internal_id']) assert.ok(f.errors[k], k + ' ' + JSON.stringify(f.errors));
  assert.equal(f.errors.state[0], 'Este campo é obrigatório.');
  assert.equal(f.errors.due_go[0], 'Introduza uma data válida.');
  assert.equal(w.repo.model.tenders.length, before);
  assert.equal(w.log.done.length, 0);
  // a negative price
  await TP.edit.forms.tender(w.make('#/tenders/t1/edit'), { price_base: '-1,00' });
  assert.deepEqual(w.log.form.errors.price_base, ["The value can't be negative."]);
  // every field the service may refuse is one the form shows: nothing is left over
  assert.ok(TP.fieldNames(true).includes('state') && !TP.fieldNames(false).includes('state'));
  assert.equal(TP.fieldNames(true).length, 15 + 3 + 18); // main, sync with WABS, phase dates
});

test('save: a viewer and nobody are refused with a message; nothing is written', async () => {
  for (const who of ['v', null]) {
    const w = await world({ who });
    await TP.create.forms.tender(w.make('#/tenders/new'), { state: 'lead' });
    assert.match(w.log.messages[0].text, /Only an editor or an administrator can do this\./);
    assert.equal(w.repo.model.tenders.length, 3);
  }
});

test('change of state: an allowed move, "\'<title>\' is now <state>." and the tender\'s page; the real date of the phase left and the journal line', async () => {
  const w = await world({ who: 'e', today: '2026-06-01' });
  await TP.detail.forms.state(w.make('#/tenders/t2'), { to: 'go' });
  assert.deepEqual(w.log.done, [["'DGA-2 - Dois' is now Go.", '#/tenders/t2']]);
  const t = w.repo.model.tender.get('t2');
  assert.equal(t.state, 'go');
  assert.equal(t.events.at(-1).text, 'Lead → Go');
  assert.equal(t.events.at(-1).author, 'EDI', 'signed by the person of Who am I?');
  await TP.detail.forms.state(w.make('#/tenders/t2'), { to: 'start' });
  assert.equal(w.repo.model.tender.get('t2').phases.go.real_on.length, 10, 'leaving Go sets its real date to today');
  // the journal of the page shows both moves
  const page = s(TP.detail.render(Object.assign(w.make('#/tenders/t2'), { model: w.repo.model })));
  assert.match(page, /Lead → Go/);
  assert.match(page, /Go → Start/);
});

test('change of state: a move the workflow does not allow, no state, an unknown one, a closed tender, a viewer, a tender gone: refused, nothing written', async () => {
  const w = await world({ who: 'e' });
  for (const to of ['sucesso', '', undefined, 'constructor', 'nope']) {
    await TP.detail.forms.state(w.make('#/tenders/t2'), to === undefined ? {} : { to });
  }
  assert.equal(w.log.done.length, 0);
  assert.match(w.log.messages[0].text, /A tender in Lead can't go to Sucesso\. Allowed: Go, Cancelado\./);
  assert.match(w.log.messages[1].text, /That is not a state of the workflow\./);
  assert.equal(w.repo.model.tender.get('t2').state, 'lead');
  assert.equal(w.repo.model.tender.get('t2').events.length, 0);
  await TP.detail.forms.state(w.make('#/tenders/t2'), { to: 'cancelado' });
  await TP.detail.forms.state(w.make('#/tenders/t2'), { to: 'go' });
  assert.match(w.log.messages.at(-1).text, /Allowed: none \(it is closed\)\./);
  await TP.detail.forms.state(w.make('#/tenders/t9'), { to: 'go' });
  assert.match(w.log.messages.at(-1).text, /no longer exists/);
  const v = await world({ who: 'v' });
  await TP.detail.forms.state(v.make('#/tenders/t2'), { to: 'go' });
  assert.match(v.log.messages[0].text, /Only an editor or an administrator/);
  assert.equal(v.repo.model.tender.get('t2').state, 'lead');
});

test('replan: in place, "Replanned: N due dates set."; refused without a type or a real Go date', async () => {
  const w = await world({ who: 'e' });
  await TP.detail.forms.replan(w.make('#/tenders/t1'), {});
  assert.deepEqual(w.log.done, [['Replanned: 2 due dates set.', null]]);
  assert.equal(w.repo.model.tender.get('t1').phases.start.due_on, '2026-01-15');
  await TP.detail.forms.replan(w.make('#/tenders/t2'), {});
  assert.match(w.log.messages[0].text, /Choose the procedure type first\./);
  assert.deepEqual(w.log.done[1], [null, null], 'refused: the detail is drawn again in place, as the original\'s HTMX answer');
});

test('archive and restore act in place: "Archived \'<title>\'." and "Restored …", the journal gets a line', async () => {
  const w = await world({ who: 'e' });
  await TP.detail.forms.archive(w.make('#/tenders/t2'), { archived: '1' });
  assert.deepEqual(w.log.done, [["Archived 'DGA-2 - Dois'.", null]]);
  assert.equal(w.repo.model.tender.get('t2').archived, true);
  assert.equal(w.repo.model.tender.get('t2').events.at(-1).text, 'Archived');
  await TP.detail.forms.archive(w.make('#/tenders/t2'), { archived: 'anything' });
  assert.deepEqual(w.log.done[1], ["Restored 'DGA-2 - Dois'.", null]);
  await TP.detail.forms.archive(w.make('#/tenders/t2'), { archived: '0' });
  assert.equal(w.repo.model.tender.get('t2').events.length, 2, 'restoring what is not archived writes nothing');
  const v = await world({ who: 'v' });
  await TP.detail.forms.archive(v.make('#/tenders/t2'), { archived: '1' });
  assert.equal(v.repo.model.tender.get('t2').archived, false);
});

test('delete: administrators only; refused with links while a contract comes from it, or while another tender file can\'t be read; accepted from the page and the form', async () => {
  const w = await world({ backTo: (h) => h + '?group=all' });
  await TP.detail.forms.delete(w.make('#/tenders/t3'));
  assert.match(w.log.messages[0].text, /'DGA-3 - Três' is used by 1 contract, so it can't be deleted\./);
  assert.deepEqual(w.log.messages[0].links, [{ href: '#/contracts/c1/edit', label: 'Contract 1' }]);
  assert.equal(w.repo.model.tender.has('t3'), true);
  await TP.detail.forms.delete(w.make('#/tenders/t2'));
  assert.deepEqual(w.log.done, [["Deleted 'DGA-2 - Dois'.", '#/tenders?group=all']]);
  assert.equal(w.repo.model.tender.has('t2'), false);
  assert.deepEqual(w.repo.model.tender.get('t1').lots, [], 'the lot pair goes with it');
  await TP.edit.forms.delete(w.make('#/tenders/t1/edit'));
  assert.equal(w.log.done[1][0], "Deleted 'DGA-1 - Um'.");
  await TP.detail.forms.delete(w.make('#/tenders/t1'));
  assert.match(w.log.messages.at(-1).text, /no longer exists/);
  for (const who of ['e', 'v']) {
    const o = await world({ who });
    await TP.detail.forms.delete(o.make('#/tenders/t2'));
    assert.equal(o.repo.model.tender.has('t2'), true, who);
    assert.match(o.log.messages[0].text, /Only an administrator can do this\./);
  }
  const unread = await world({ extra: { extra: { 'tenders/t9.toml': 'bad =' } } });
  await TP.detail.forms.delete(unread.make('#/tenders/t2'));
  assert.match(unread.log.messages[0].text, /tenders\/t9\.toml/);
  assert.equal(unread.repo.model.tender.has('t2'), true);
});

test('the detail page merges the journal\'s forms and actions', () => {
  for (const k of ['state', 'replan', 'archive', 'delete', 'todo-done', 'journal-delete', 'journal-modal']) assert.equal(typeof TP.detail.forms[k], 'function', k);
  assert.equal(typeof TP.detail.actions['journal-log'], 'function');
  assert.equal(typeof R.parse('#/tenders/t1').name, 'string');
});

// M9: a link the tender holds to a record that is not in the folder is offered, chosen (STO-0040); its id is escaped
// @relation(STO-0040, scope=function)
test('form: a scope, procedure type, focal point and lot that are not in the folder are offered, chosen, as not found', () => {
  const m = fold(base({ t1: tender({ aka: 'A', scope: '999', tender_type: 'y9', focal_np: 'p9', focal_umc: 'p1', lots: ['t2', 't404'], state: 'lead' }), t2: tender({ aka: 'B', state: 'lead' }) }));
  const out = formOf(m, 't1', { who: 'e' });
  for (const [k, id] of [['scope', '999'], ['tender_type', 'y9'], ['focal_np', 'p9']]) {
    assert.match(out, new RegExp('<option value="' + id + '" selected>' + id + ' \\(not found\\)</option>\\n</select>'), k);
  }
  assert.match(out, /<select name="focal_nac" id="id_focal_nac">\n  <option value="" selected>---------<\/option>\n(  <option value="[a-z0-9]+">[^<]*<\/option>\n)*<\/select>/, 'nothing added where nothing is stored');
  assert.match(out, /<option value="t404" selected>t404 \(not found\)<\/option>\n<\/select>/);
  assert.doesNotMatch(formOf(m, 't2', { who: 'e' }), /not found/);
});

// @relation(TND-0030, scope=function)
test('list: a name opens to show the description, when there are both', () => {
  const m = fold(base({
    t1: tender({ aka: 'Short', description: 'Linha <1>\nLinha 2', state: 'lead' }),
    t2: tender({ aka: 'Only a name', state: 'lead' }),
    t3: tender({ description: 'Only a description', state: 'lead' }),
    t4: tender({ aka: 'Blank', description: '  \n ', state: 'lead' })
  }));
  const out = listOf(m);
  assert.match(out, /<td><details class="name-more"><summary title="Show or hide the description">Short<\/summary><div class="muted">Linha &lt;1&gt;<br>Linha 2<\/div><\/details><\/td>/);
  assert.match(out, /<td>Only a name<\/td>/);
  assert.match(out, /<td>Only a description<\/td>/);
  assert.match(out, /<td>Blank<\/td>/);
  assert.equal(out.match(/<details class="name-more">/g).length, 1);
});

// @relation(TND-0031, scope=function)
test('list: the mark beside Name shows or hides every description; there is none without descriptions', () => {
  const m = fold(base({ t1: tender({ aka: 'A', description: 'x', state: 'lead' }), t2: tender({ aka: 'B', description: 'y', state: 'lead' }) }));
  assert.match(listOf(m), /<button type="button" class="name-all" data-action="toggle-descriptions" aria-expanded="false" title="Show or hide all descriptions" aria-label="Show or hide all descriptions"><\/button>\s*<a class="sort" href="[^"]*" title="Sort by name">Name<\/a>/);
  assert.doesNotMatch(listOf(fold(base({ t1: tender({ aka: 'A', state: 'lead' }) }))), /name-all/);

  // the action: any closed one opens all; all open closes all
  const rows = [{ open: true }, { open: false }], attrs = {};
  const button = { closest: () => ({ querySelectorAll: () => rows }), setAttribute: (k, v) => { attrs[k] = v; } };
  const act = () => TP.list.actions['toggle-descriptions']({}, button);
  act();
  assert.deepEqual([rows.map((r) => r.open), attrs['aria-expanded']], [[true, true], 'true']);
  act();
  assert.deepEqual([rows.map((r) => r.open), attrs['aria-expanded']], [[false, false], 'false']);
});
