// The journal pages of contracts and tenders (journal.js) drawn from a context as the shell gives it, and their forms
// run against a folder in memory: the journal block of a detail (empty, many lines, entries and changes of state
// interleaved, todos with and without owner and due, overdue by the organisation's day, shared entries of three
// tenders with one of them unreadable), the Log modal, the entry form, the notes page, the correction of a change of
// state, the link picker; each role and a folder open for reading; ids that are no record; hostile notes.
// @relation(CTR-0017, scope=file)
// @relation(CTR-0018, scope=file)
// @relation(CTR-0019, scope=file)
// @relation(CTR-0021, scope=file)
// @relation(CTR-0028, scope=file)
// @relation(TND-0013, scope=file)
// @relation(TND-0014, scope=file)
// @relation(TND-0019, scope=file)
// @relation(TND-0025, scope=file)
// @relation(JTD-0002, scope=file)
// @relation(JTD-0003, scope=file)
// @relation(JTD-0004, scope=file)
// @relation(JTD-0005, scope=file)
// @relation(JTD-0006, scope=file)
// @relation(JTD-0007, scope=file)
// @relation(JTD-0008, scope=file)
// @relation(JRN-0001, scope=file)
// @relation(JRN-0002, scope=file)
// @relation(JRN-0003, scope=file)
// @relation(JRN-0004, scope=file)
// @relation(JRN-0005, scope=file)
// @relation(JRN-0006, scope=file)
// @relation(JRN-0009, scope=file)
// @relation(UI-0014, scope=file)
// @relation(UI-0023, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const J = require('../app/js/ui/pages/journal.js');
const C = require('../app/js/ui/pages/contracts.js');
const { MemoryStorage } = require('../app/js/storage.js');

const s = (x) => String(x);
const HOSTILE = H.HOSTILE, ESCAPED = H.ESCAPED;
const T = (v) => H.toml(v);

// [[journal]] blocks: {id, date, author, author_name, kind, owner, due, done_at, description, body, also}
function journal(list) {
  return list.map((e) => '\n[[journal]]\n' + Object.entries(Object.assign({ created_at: '2025-01-01T09:00:00Z', author_name: 'X' }, e)).map(([k, v]) =>
    k + ' = ' + (Array.isArray(v) ? JSON.stringify(v) : /^(date|due)$/.test(k) || /_at$/.test(k) ? v : T(v))).join('\n') + '\n').join('');
}
function events(list) {
  return list.map((e) => '\n[[events]]\n' + Object.entries(e).map(([k, v]) => k + ' = ' + (k === 'at' ? v : T(v))).join('\n') + '\n').join('');
}
const people = [{ id: 'p1', ref: 'JPM', name: 'João' }, { id: 'p2', ref: 'ana', name: '' }];
const folder = (contracts = {}, tenders = {}, extra = {}) => H.folder(Object.assign({ people, contracts, tenders }, extra));
const contract = (extra = '') => 'number = "1/2025"\naka = "Um"\n' + extra;
const tender = (extra = '', fields = 'internal_id = "T-1"\nstate = "lead"\n') => fields + extra;
const ctxOf = (m, hash, opts = {}) => H.ctx(m, Object.assign({ hash }, opts));
const render = (page, m, hash, opts) => s(page.render(ctxOf(m, hash, opts)));
const section = (m, kind, id, opts = {}) => {
  const ctx = ctxOf(m, '#/' + kind + 's/' + id, opts);
  const svc = kind === 'tender' ? require('../app/js/services/tenders.js') : require('../app/js/services/contracts.js');
  return s(J.section(ctx, kind, m[kind].get(id), svc.journal_rows(m, id, ctx.today()), J.journalLookup(m)));
};

// ---- the journal block of a detail

test('section: an empty journal says so; the "+" opens the Log modal for editors only, as a link to the page form', () => {
  const m = H.model(folder({ c1: contract() }));
  const out = section(m, 'contract', 'c1');
  assert.match(out, /<details class="collapsible" id="journal">\s*<summary><h2>Journal<\/h2> <span class="muted">\(0\)<\/span>\s*<a class="button" href="#\/contracts\/c1\/journal\/new" data-journal-log data-action="journal-log" title="Log an entry" aria-label="Log an entry">\+<\/a><\/summary>\s*<p class="muted">No journal entries yet\.<\/p>/);
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }, { who: 'e', readOnly: true }]) {
    assert.doesNotMatch(section(m, 'contract', 'c1', opts), /data-journal-log|<a class="button"/, JSON.stringify(opts));
  }
});

test('section: many lines newest first, entries and changes of state interleaved by day and time, the controls by role', () => {
  const entries = [];
  for (let i = 1; i <= 30; i++) entries.push({ id: 'j' + i, date: '2025-01-' + String(i).padStart(2, '0'), description: 'Linha ' + i });
  const ev = events([{ id: 'e1', at: '2025-01-15T23:30:00Z', author: 'CSA', from_state: 'active', to_state: 'archived', text: 'Archived' },
    { id: 'e2', at: '2025-01-10T12:00:00Z', author: 'CSA', from_state: 'archived', to_state: 'active', text: 'Restored' }]);
  const m = H.model(folder({ c1: contract(journal(entries) + ev) }));
  const admin = section(m, 'contract', 'c1');
  assert.match(admin, /<span class="muted">\(32\)<\/span>/);
  const texts = [...admin.matchAll(/<td class="nowrap">([^<]+)<\/td>\s*<td>[^<]*<\/td>\s*<td>(?:<[^>]+>)*([A-Za-z]+ ?\d*)/g)].map((x) => x[1] + ' ' + x[2]);
  assert.equal(texts[0], '2025-01-30 Linha 30');
  // the change of state at 23:30 UTC is 2025-01-15 23:30 in Lisbon (winter: UTC): after the entry of that day (no time)
  const i15 = texts.indexOf('2025-01-15 Linha 15'), e15 = texts.indexOf('2025-01-15 Archived');
  assert.ok(e15 >= 0 && i15 >= 0 && e15 < i15, 'a change of state has a time: it comes before the entries of its day');
  assert.ok(texts.indexOf('2025-01-10 Restored') > texts.indexOf('2025-01-11 Linha 11'));
  assert.equal(texts.length, 32);
  assert.match(admin, /<span class="actions-row"><a href="#\/contracts\/c1\/journal\/event\/e1\/edit">Edit<\/a><\/span>/);
  assert.match(admin, /<a href="#\/contracts\/c1\/journal\/j3\/edit">Edit<\/a>\s*<a href="#\/contracts\/c1\/journal\/j3\/notes">Notes<\/a>\s*<form method="post" class="inline" data-form="journal-delete" data-confirm="Delete this journal entry\?"><input type="hidden" name="entry" value="j3">/);
  const editor = section(m, 'contract', 'c1', { who: 'e' });
  assert.match(editor, /journal\/j3\/notes/);
  assert.doesNotMatch(editor, /journal-delete|journal\/event/);
  for (const opts of [{ who: 'v' }, { who: 'a', readOnly: true }]) assert.doesNotMatch(section(m, 'contract', 'c1', opts), /actions-row|data-form=/);
});

test('section: todos with and without owner and due, overdue by the organisation\'s day, done with its day', () => {
  const j = journal([
    { id: 't1', date: '2026-05-01', kind: 'todo', owner: 'p1', due: '2026-05-31', description: 'Vencido' },
    { id: 't2', date: '2026-05-02', kind: 'todo', due: '2026-06-01', description: 'Hoje' },
    { id: 't3', date: '2026-05-03', kind: 'todo', description: 'Sem nada' },
    { id: 't4', date: '2026-05-04', kind: 'todo', owner: 'p2', due: '2026-01-01', done_at: '2026-05-31T23:30:00Z', description: 'Feito' }]);
  const m = H.model(folder({ c1: contract(j) }));
  const out = section(m, 'contract', 'c1', { today: '2026-06-01' });
  assert.match(out, /Vencido\s*<br><span class="todo-meta muted todo-overdue">Todo · overdue · owner: JPM · due 2026-05-31<\/span>/);
  assert.match(out, /Hoje\s*<br><span class="todo-meta muted todo-open">Todo · open · owner: — · due 2026-06-01<\/span>/, 'due today is not overdue');
  assert.match(out, /Sem nada\s*<br><span class="todo-meta muted todo-open">Todo · open · owner: —<\/span>/);
  // done at 23:30 UTC on 31 May is 1 June 00:30 in Lisbon (summer time)
  assert.match(out, /Feito\s*<br><span class="todo-meta muted todo-done">Todo · done · owner: ana · due 2026-01-01 · done 2026-06-01<\/span>/);
  assert.match(out, /<input type="hidden" name="entry" value="t4"><input type="hidden" name="done" value="0"><input type="checkbox" data-todo-check id="todo-t4" checked aria-label="Done">/);
  assert.match(section(m, 'contract', 'c1', { who: 'v' }), /<input type="checkbox" disabled checked aria-label="Done">\nFeito/);
});

test('section of a tender: an entry shared by three tenders shows in each with "(also …)"; one unreadable is left out', () => {
  const shared = journal([{ id: 's1', date: '2026-02-01', description: 'Comum', also: ['t2', 't3'] }]);
  const texts = {
    t1: tender(shared, 'internal_id = "T-1"\nstate = "lead"\nlots = ["t2", "t3"]\n'),
    t2: tender('', 'internal_id = "T-2"\naka = "Lote 1"\nstate = "lead"\n'),
    t3: tender('', 'internal_id = "T-3"\nstate = "lead"\n')
  };
  const m = H.model(folder({}, texts));
  assert.match(section(m, 'tender', 't1'), /Comum <span class="muted" title="Also in the journal of these tenders">\(also T-2 - Lote 1, T-3\)<\/span>/);
  assert.match(section(m, 'tender', 't2'), /Comum <span class="muted" title="Also in the journal of these tenders">\(also T-1, T-3\)<\/span>/);
  assert.match(section(m, 'tender', 't3'), /href="#\/tenders\/t3\/journal\/s1\/edit"/, 'edited from any of its tenders');
  // t3 unreadable: the entry is still in t1 and t2, without it
  const broken = H.model(folder({}, Object.assign({}, texts, { t3: 'state = "lead"\n<<<<<<<\n' })));
  assert.match(section(broken, 'tender', 't1'), /Comum <span class="muted" title="Also in the journal of these tenders">\(also T-2 - Lote 1\)<\/span>/);
  assert.equal(broken.tender.get('t3'), undefined);
});

test('section: hostile text and notes: escaped text, notes cleaned (scripts, events, javascript:, SVG, styles), pictures of the folder only', () => {
  const body = '<p onclick="alert(1)" style="color:red">ok</p><script>alert(2)</script><a href="javascript:alert(3)">mau</a>' +
    '<svg onload="alert(4)"><circle/></svg><img src="https://evil.example/x.png"><img src="images/n1.png" alt="A"><img src="images/../x.png">' +
    '<img src="/images/n1.png"><img src="images/N1.png"><img src="images/n1.svg"><img src="data:image/png;base64,AAAA"><style>body{}</style>';
  const m = H.model(folder({ c1: contract(journal([{ id: 'j1', date: '2025-01-01', author_name: HOSTILE, description: HOSTILE + ' [[contract:1/2025]]', body }])) }));
  const out = section(m, 'contract', 'c1');
  assert.ok(out.includes('<td>' + ESCAPED + '</td>'), 'the author');
  assert.ok(out.includes('&lt;img src=x onerror=alert(1)&gt;&quot;&#x27;&amp; <a class="jlink jlink-contract" href="#/contracts/c1">1/2025 - Um</a>'), 'the description with its link');
  const notes = /<div class="journal-body rt-content">([\s\S]*?)<\/div><\/details>/.exec(out)[1];
  assert.equal(notes, '<p>ok</p>mau<img data-folder-src="images/n1.png" alt="A">');
  assert.doesNotMatch(out, /<img [^>]*onerror|onclick|onload|<script|<svg|javascript:|style=|evil\.example|data:image|<img src=/);
});

// ---- the text of the journal

test('folderPictures and richNotes: only the exact form of the sanitiser becomes data-folder-src; nothing else gets an address', () => {
  assert.equal(J.folderPictures('<img src="images/a-1.webp" alt="">'), '<img data-folder-src="images/a-1.webp" alt="">');
  for (const bad of ['<img src="images/A.png">', '<img src="images/a.svg">', '<img src=images/a.png>', '<img alt="" src="images/a.png">']) assert.equal(J.folderPictures(bad), bad);
  assert.equal(s(J.richNotes('<p><img src="images/x.gif" alt="q&quot;"></p>', J.journalLookup(H.model(folder())))), '<p><img data-folder-src="images/x.gif" alt="q&quot;"></p>');
  assert.equal(s(J.editorNotes('<p>[[contract:1/2025]] <b>x</b></p><img src="images/x.png">')), '<p>[[contract:1/2025]] <strong>x</strong></p><img data-folder-src="images/x.png" alt="">');
  assert.equal(s(J.editorNotes(null)), '');
  assert.equal(s(J.editorNotes('<script>x</script>')), '');
});

test('linkSearch: each kind, case and accents of the query, newest first, at most ten, keys that can\'t be a token left out', () => {
  const contracts = {};
  for (let i = 1; i <= 35; i++) contracts['c' + String(i).padStart(2, '0')] = 'number = "' + i + '/2025"\naka = "Licença ' + i + '"\n';
  contracts.cbad = 'number = "a]b"\naka = "Licença má"\n';
  contracts.cnone = 'number = ""\naka = "Licença sem número"\n';
  const m = H.model(folder(contracts, { t1: 'internal_id = "DGA-1"\nstate = "lead"\n', t2: 'reference = "168/UMC"\naka = "Adobe"\nstate = "lead"\n' },
    { suppliers: [{ id: 's1', name: 'Acme' }, { id: 's2', name: 'ábaco' }], scopes: [{ id: '1', name: 'DGA' }] }));
  const lic = J.linkSearch(m, 'contract', '  LICENÇA ');
  assert.equal(lic.length, 10);
  assert.deepEqual(lic[0], ['[[contract:35/2025]]', '35/2025 - Licença 35'], 'newest id first');
  assert.ok(!lic.some((r) => /a\]b|sem número/.test(r.join())));
  assert.deepEqual(J.linkSearch(m, 'contract', 'má'), []);
  assert.deepEqual(J.linkSearch(m, 'tender', 'adobe'), [['[[tender:t2]]', '168/UMC - Adobe']]);
  assert.deepEqual(J.linkSearch(m, 'tender', ''), [['[[tender:t2]]', '168/UMC - Adobe'], ['[[tender:t1]]', 'DGA-1']]);
  assert.deepEqual(J.linkSearch(m, 'supplier', 'ÁBACO'), [['[[supplier:s2]]', 'ábaco']]);
  assert.deepEqual(J.linkSearch(m, 'scope', 'dg'), [['[[scope:1]]', 'DGA']]);
  assert.deepEqual(J.linkSearch(m, 'person', 'joão'), [['[[person:JPM]]', 'JPM - João']]);
  assert.deepEqual(J.linkSearch(m, 'person', '').map((r) => r[0]), ['[[person:ADM]]', '[[person:ana]]', '[[person:EDI]]', '[[person:JPM]]', '[[person:VIE]]']);
  assert.deepEqual(J.linkSearch(m, 'report', 'GAN'), [['[[report:gantt]]', 'Gantt']]);
  assert.equal(J.linkSearch(m, 'report', '').length, 7);
  for (const k of ['', 'nope', '__proto__', 'constructor']) assert.deepEqual(J.linkSearch(m, k, 'a'), [], k);
  assert.equal(s(J.linkResults([])), '<span class="muted">Nothing found.</span>');
  assert.equal(s(J.linkResults([['[[x:"<]]', HOSTILE]])), '<button type="button" class="link" data-link-token="[[x:&quot;&lt;]]">' + ESCAPED + '</button>');
});

// Every link the picker offers is a link when the entry is shown: the ids of records made here ("n0mbx…"), of other
// folders ("t2", "constructor"), and of migrated ones ("7", "007" for "7"), each to its own address, its name escaped.
// @relation(CTR-0019, scope=function)
test('linkSearch and journalLookup: every token the picker offers is a link to its record, whatever its id', () => {
  const NEW = 'n0mbx2k4w1a7f3q';
  const m = H.model(folder({}, { [NEW]: 'internal_id = "DGA-9"\nstate = "lead"\n', constructor: 'internal_id = ' + T(HOSTILE) + '\nstate = "lead"\n', '7': 'internal_id = "T-7"\nstate = "lead"\n' },
    { suppliers: [{ id: NEW, name: 'Novo' }, { id: 'constructor', name: HOSTILE }], scopes: [{ id: NEW, name: 'Nova' }, { id: 'none', name: 'Nenhum' }, { id: '__x', name: 'never read' }] }));
  const lookup = J.journalLookup(m);
  const shown = (token) => s(J.linkedText(token, lookup));
  for (const kind of ['tender', 'supplier', 'scope']) {
    const offered = J.linkSearch(m, kind, '');
    assert.ok(offered.length >= 2, kind);
    for (const [token] of offered) assert.match(shown(token), /^<a class="jlink jlink-/, token);
  }
  assert.equal(shown('[[tender:' + NEW + ']]'), '<a class="jlink jlink-tender" href="#/tenders/' + NEW + '">DGA-9</a>');
  const RTX = require('../app/js/domain/richtext.js');
  assert.equal(shown('[[tender:constructor]]'), '<a class="jlink jlink-tender" href="#/tenders/constructor">' + RTX.escape(HOSTILE) + '</a>');
  assert.equal(shown('[[supplier:constructor]]'), '<a class="jlink jlink-supplier" href="#/contracts/suppliers">' + RTX.escape(HOSTILE) + '</a>');
  assert.equal(shown('[[scope:none]]'), '<a class="jlink jlink-scope" href="#/scopes">Nenhum</a>');
  assert.equal(shown('[[tender:007]]'), '<a class="jlink jlink-tender" href="#/tenders/7">T-7</a>', 'a number names the migrated record, as before');
  assert.equal(shown('[[tender: ' + NEW + ' ]]').includes('href="#/tenders/' + NEW + '"'), true, 'spaces around the key are not part of it');
  const missing = (k) => '<span class="jlink jlink-missing" title="Not found">' + k + '</span>';
  // what is no id of the Data Format names nothing, and is never looked up as a property
  for (const k of [NEW.toUpperCase(), '-a', 'a_b', '__proto__', 'tostring', 'a'.repeat(41), 'n0mbx2k4w1a7f3r', 'x"><b>']) {
    assert.equal(shown('[[tender:' + k + ']]'), missing(RTX.escape('tender:' + k)), k);
  }
  assert.equal(shown('[[scope:' + 'a'.repeat(40) + ']]'), missing('scope:' + 'a'.repeat(40)), 'the longest id is looked up');
});

// ---- the Log modal

test('modal: dated today, the date hidden, the author the person of "Who am I?", the link picker; a tender with lots offers "Common to all the lots"', () => {
  const m = H.model(folder({ c1: contract() }, { t1: tender('', 'internal_id = "T-1"\nstate = "lead"\nlots = ["t2"]\n'), t2: tender('', 'internal_id = "T-2"\nstate = "contrato"\n'), t3: tender() }));
  const ctx = ctxOf(m, '#/contracts/c1', { who: 'e', today: '2026-12-20' });
  const out = s(J.modalHtml(ctx, 'contract', m.contract.get('c1'), J.entryValues(ctx, 'contract', m.contract.get('c1'), null), {}));
  assert.match(out, /^<dialog class="jmodal" data-journal-modal aria-labelledby="jmodal-title">\s*<form method="post" data-journal-form data-form="journal-modal">\s*<h2 id="jmodal-title">Log · 1\/2025 - Um<\/h2>\s*<p class="muted">Today, 2026-12-20<\/p>/);
  assert.match(out, /<input type="hidden" name="date" value="2026-12-20" id="id_date">/);
  assert.doesNotMatch(out, /type="date" name="date"/);
  assert.match(out, /<option value="e" selected>EDI<\/option>/);
  assert.match(out, /<input type="text" name="description" value="" maxlength="300" required id="id_description">/);
  assert.match(out, /<label for="id_todo">This is a todo<\/label><input type="checkbox" name="todo" id="id_todo">/);
  assert.match(out, /<fieldset class="link-picker" data-link-picker>/);
  assert.match(out, /<div class="jmodal-actions">\s*<button type="submit">Save<\/button>\s*<button type="button" data-journal-cancel>Cancel<\/button>/);
  assert.doesNotMatch(out, /name="common"/);
  const tctx = ctxOf(m, '#/tenders/t1', { who: 'e' });
  const lots = s(J.modalHtml(tctx, 'tender', m.tender.get('t1'), J.entryValues(tctx, 'tender', m.tender.get('t1'), null), {}));
  assert.match(lots, /<input type="checkbox" name="common" id="id_common" checked>/, 'common until the contract phase');
  assert.doesNotMatch(s(J.modalHtml(tctx, 'tender', m.tender.get('t3'), {}, {})), /name="common"/, 'a tender without lots');
  assert.match(s(J.modalHtml(tctx, 'tender', m.tender.get('t2'), J.entryValues(tctx, 'tender', m.tender.get('t2'), null), {})), /<input type="checkbox" name="common" id="id_common">/, 'a lot is paired both ways; in the contract phase not ticked');
  // nobody chosen (a folder without roles): no author proposed
  assert.equal(J.entryValues(ctxOf(m, '#/contracts/c1', { who: null }), 'contract', m.contract.get('c1'), null).author, '');
  // errors: under their fields; one of no field above them
  const err = s(J.modalHtml(ctx, 'contract', m.contract.get('c1'), { description: HOSTILE }, { description: ['Write what happened.'], other: ['Outra.'] }));
  assert.match(err, /<p class="msg error">Outra\.<\/p>/);
  assert.match(err, /<p class="field has-error">\s*<label for="id_description">Description<\/label><input type="text" name="description" value="&lt;img src=x onerror=alert\(1\)&gt;&quot;&#39;&amp;"[^>]*>\s*<span class="field-error">Write what happened\.<\/span>/);
});

test('modal: Save adds an entry dated today whatever is sent; a refused one keeps the modal with its reasons; each role', async () => {
  const w = await H.shell(folder({ c1: contract() }), { who: 'e' });
  const today = require('../app/js/services/common.js').today(w.repo);
  let r = await J.modalSubmit(w.make('#/contracts/c1'), { date: '1999-01-01', description: '  Reunião   feita ', todo: 'on', owner: 'p1', due: '2026-12-31', author: 'p1' });
  assert.equal(r.errors, null);
  const e = w.repo.model.contract.get('c1').journal[0];
  assert.deepEqual([e.date, e.description, e.kind, e.owner, e.due, e.author], [today, 'Reunião feita', 'todo', 'p1', '2026-12-31', 'p1']);
  assert.deepEqual(w.log.done.at(-1), ['Journal entry added.', null]);
  for (const [values, field] of [[{ description: ' ' }, 'description'], [{ description: 'x'.repeat(301) }, 'description'], [{ description: 'x', owner: 'p1' }, 'todo'], [{ description: 'x', owner: 'nope', todo: 'on' }, 'owner']]) {
    r = await J.modalSubmit(w.make('#/contracts/c1'), values);
    assert.ok(r.errors && r.errors[field], JSON.stringify(values));
  }
  assert.equal(w.repo.model.contract.get('c1').journal.length, 1, 'nothing saved when refused');
  const v = await H.shell(folder({ c1: contract() }), { who: 'v' });
  r = await J.modalSubmit(v.make('#/contracts/c1'), { description: 'x' });
  assert.equal(v.repo.model.contract.get('c1').journal.length, 0);
  assert.match(v.log.messages[0].text, /editor|administrator/i);
  const gone = await J.modalSubmit(w.make('#/contracts/nope'), { description: 'x' });
  assert.equal(gone.errors, null);
  assert.match(w.log.messages.at(-1).text, /no longer exists/);
});

test('modal of a tender: common to the lots writes one entry shared by all; it waits while a tender file may hide a lot', async () => {
  const texts = { t1: tender('', 'internal_id = "T-1"\nstate = "lead"\nlots = ["t2", "t3"]\n'), t2: tender(), t3: tender() };
  const w = await H.shell(folder({}, texts), { who: 'e' });
  await J.modalSubmit(w.make('#/tenders/t1'), { description: 'Comum', common: 'on' });
  const e = w.repo.model.tender.get('t1').journal[0];
  assert.deepEqual(e.also.slice().sort(), ['t2', 't3']);
  await J.modalSubmit(w.make('#/tenders/t1'), { description: 'Só deste' });
  assert.deepEqual(w.repo.model.tender.get('t1').journal[1].also, []);
  const b = await H.shell(folder({}, Object.assign({}, texts, { t9: 'state = "lead"\n<<<<<<<\n' })), { who: 'e' });
  await J.modalSubmit(b.make('#/tenders/t1'), { description: 'Comum', common: 'on' });
  assert.equal(b.repo.model.tender.get('t1').journal.length, 0);
  assert.match(b.log.messages[0].text, /common to all the lots can't be written/);
});

// ---- the entry form pages

test('entry form: new and edit as journal_form.html; 403 for viewers and read-only; Not Found for unknown records and entries', () => {
  const j = journal([{ id: 'j1', date: '2025-03-01', author: 'p1', description: 'Nota', body: '<p>x</p>' },
    { id: 't1', date: '2025-03-02', kind: 'todo', owner: 'p2', due: '2025-04-01', description: 'Fazer' }]);
  const m = H.model(folder({ c1: contract(j) }));
  const add = render(J.add, m, '#/contracts/c1/journal/new', { who: 'e', today: '2026-02-03' });
  assert.match(add, /^<p><a data-back href="#\/contracts\/c1">‹ Back<\/a><\/p>\s*<h1>New journal entry<\/h1>\s*<fieldset class="link-picker" data-link-picker>/);
  assert.match(add, /<form method="post" class="stack" id="record-form" data-form="journal-entry">/);
  assert.match(add, /<input type="date" name="date" value="2026-02-03" required id="id_date">/);
  assert.deepEqual([...add.matchAll(/<label for="id_(\w+)">([^<]+)<\/label>/g)].map((x) => x[1] + ':' + x[2]),
    ['date:Date', 'author:Author', 'description:Description', 'todo:This is a todo', 'owner:Owner', 'due:Due']);
  assert.match(add, /<small class="muted">Who shall solve the todo<\/small>/);
  assert.match(add, /<p class="form-actions">\s*<button type="submit" form="record-form">Save<\/button>\s*<\/p>/, 'no Delete on a new entry');
  assert.equal(J.add.title(ctxOf(m, '#/contracts/c1/journal/new', { who: 'e' })), 'New journal entry');
  const edit = render(J.edit, m, '#/contracts/c1/journal/t1/edit');
  assert.match(edit, /<h1>Edit journal entry<\/h1>/);
  assert.match(edit, /<input type="date" name="date" value="2025-03-02" required id="id_date">/);
  assert.match(edit, /<input type="checkbox" name="todo" id="id_todo" checked>/);
  assert.match(edit, /<select name="owner" id="id_owner">[\s\S]*<option value="p2" selected>ana<\/option>/);
  assert.match(edit, /<input type="date" name="due" value="2025-04-01" id="id_due">/);
  assert.match(edit, /<button type="submit" form="record-delete-form" class="danger">Delete<\/button>[\s\S]*data-confirm="Delete this journal entry\?"/);
  assert.doesNotMatch(render(J.edit, m, '#/contracts/c1/journal/t1/edit', { who: 'e' }), /record-delete-form/, 'editors do not delete');
  assert.doesNotMatch(render(J.edit, m, '#/contracts/c1/journal/j1/edit'), /notes|body|Details/i, 'the notes have their own page');
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) {
    for (const [page, hash] of [[J.add, '#/contracts/c1/journal/new'], [J.edit, '#/contracts/c1/journal/j1/edit'], [J.notes, '#/contracts/c1/journal/j1/notes'], [J.event, '#/contracts/c1/journal/event/e1/edit']]) {
      assert.match(render(page, m, hash, opts), /403/, hash + JSON.stringify(opts));
    }
  }
  for (const [page, hash] of [[J.add, '#/contracts/nope/journal/new'], [J.edit, '#/contracts/c1/journal/nope/edit'], [J.edit, '#/contracts/nope/journal/j1/edit'],
    [J.notes, '#/contracts/c1/journal/nope/notes'], [J.event, '#/contracts/c1/journal/event/nope/edit'], [J.edit, '#/tenders/c1/journal/j1/edit']]) {
    assert.match(render(page, m, hash), /Not Found|not found/i, hash);
    assert.equal(page.title(ctxOf(m, hash)), 'Not Found', hash);
  }
});

test('entry form of a tender: "Common to all the lots" only when new and the tender has lots; a shared entry says so', () => {
  const shared = journal([{ id: 's1', date: '2026-02-01', description: 'Comum', also: ['t2'] }]);
  const m = H.model(folder({}, { t1: tender(shared, 'internal_id = "T-1"\nstate = "contrato"\nlots = ["t2"]\n'), t2: tender(), t3: tender() }));
  assert.match(render(J.add, m, '#/tenders/t1/journal/new'), /<label for="id_common">Common to all the lots<\/label><input type="checkbox" name="common" id="id_common">/);
  assert.doesNotMatch(render(J.add, m, '#/tenders/t3/journal/new'), /id_common/);
  const e1 = render(J.edit, m, '#/tenders/t1/journal/s1/edit'), e2 = render(J.edit, m, '#/tenders/t2/journal/s1/edit');
  for (const out of [e1, e2]) {
    assert.match(out, /<p class="muted">This entry is in the journal of several tenders; a change shows in all of them\.<\/p>\s*<\/form>/);
    assert.doesNotMatch(out, /id_common/);
  }
});

test('entry form: save, edit (unticking the todo makes a note), delete; refusals per field; the view it came from', async () => {
  const j = journal([{ id: 't1', date: '2025-03-02', kind: 'todo', owner: 'p2', due: '2025-04-01', description: 'Fazer', body: '<p>notas</p>' }]);
  const w = await H.shell(folder({ c1: contract(j) }), { who: 'a' });
  const ctx = (h) => Object.assign(w.make(h), { back: (f) => f + '?back' });
  await J.add.forms['journal-entry'](ctx('#/contracts/c1/journal/new'), { date: '2025-05-05', description: 'Nova', author: '' });
  assert.deepEqual(w.log.done.at(-1), ['Journal entry added.', '#/contracts/c1?back']);
  const added = w.repo.model.contract.get('c1').journal.find((e) => e.description === 'Nova');
  assert.deepEqual([added.date, added.kind, added.author, added.author_name], ['2025-05-05', 'note', null, 'ADM']);
  // the edit form without the box ticked: a note, owner and due forgotten, the notes kept (JTD-0003)
  await J.edit.forms['journal-entry'](ctx('#/contracts/c1/journal/t1/edit'), { date: '2025-03-02', description: 'Fazer já', author: 'p1' });
  const t1 = w.repo.model.contract.get('c1').journal.find((e) => e.id === 't1');
  assert.deepEqual([t1.kind, t1.owner, t1.due, t1.body, t1.description, t1.author_name], ['note', null, null, '<p>notas</p>', 'Fazer já', 'JPM']);
  assert.deepEqual(w.log.done.at(-1), ['Journal entry saved.', '#/contracts/c1?back']);
  await J.edit.forms['journal-entry'](ctx('#/contracts/c1/journal/t1/edit'), { date: '2025-13-02', description: '', due: '2025-01-01' });
  assert.deepEqual(Object.keys(w.log.form.errors).sort(), ['date', 'description', 'todo']);
  assert.equal(w.log.form.name, 'journal-entry');
  await J.edit.forms.delete(ctx('#/contracts/c1/journal/t1/edit'));
  assert.equal(w.repo.model.contract.get('c1').journal.some((e) => e.id === 't1'), false);
  assert.deepEqual(w.log.done.at(-1), ['Journal entry deleted.', '#/contracts/c1?back']);
  const e = await H.shell(folder({ c1: contract(j) }), { who: 'e' });
  await J.edit.forms.delete(Object.assign(e.make('#/contracts/c1/journal/t1/edit'), { back: (f) => f }));
  assert.equal(e.repo.model.contract.get('c1').journal.length, 1, 'only administrators delete');
});

test('entry form of a tender: a shared entry changed from its lot changes for all; deleted from any, it leaves them all', async () => {
  const shared = journal([{ id: 's1', date: '2026-02-01', description: 'Comum', also: ['t2', 't3'] }]);
  const w = await H.shell(folder({}, { t1: tender(shared, 'internal_id = "T-1"\nstate = "lead"\nlots = ["t2", "t3"]\n'), t2: tender(), t3: tender() }), { who: 'a' });
  const ctx = (h) => Object.assign(w.make(h), { back: (f) => f });
  await J.edit.forms['journal-entry'](ctx('#/tenders/t3/journal/s1/edit'), { date: '2026-02-02', description: 'Comum mudado' });
  assert.equal(w.repo.model.tender.get('t1').journal[0].description, 'Comum mudado');
  assert.deepEqual(w.log.done.at(-1), ['Journal entry saved.', '#/tenders/t3']);
  await J.edit.forms.delete(ctx('#/tenders/t2/journal/s1/edit'));
  assert.equal(w.repo.model.tender.get('t1').journal.length, 0);
  assert.equal(w.repo.model.refs.journalOfTender.list('t3').length, 0);
});

// ---- the detail's actions

test('detail actions: the box of a todo (contract and tender), delete (administrators), a note can\'t be completed', async () => {
  const j = journal([{ id: 't1', date: '2025-01-10', kind: 'todo', description: 'Fazer' }, { id: 'n1', date: '2025-01-11', description: 'Nota' }]);
  const w = await H.shell(folder({ c1: contract(j) }, { t1: tender(j) }), { who: 'e' });
  for (const [hash, get] of [['#/contracts/c1', (m) => m.contract.get('c1').journal], ['#/tenders/t1', (m) => m.tender.get('t1').journal]]) {
    await J.detailForms['todo-done'](w.make(hash), { entry: 't1', done: '1' });
    const at = get(w.repo.model).find((e) => e.id === 't1').done_at;
    assert.ok(at, hash);
    await J.detailForms['todo-done'](w.make(hash), { entry: 't1', done: '1' });
    assert.equal(get(w.repo.model).find((e) => e.id === 't1').done_at, at, 'twice changes nothing');
    await J.detailForms['todo-done'](w.make(hash), { entry: 't1', done: '0' });
    assert.equal(get(w.repo.model).find((e) => e.id === 't1').done_at, null);
    await J.detailForms['todo-done'](w.make(hash), { entry: 'n1', done: '1' });
    assert.match(w.log.messages.at(-1).text, /Only a todo can be completed\./);
    await J.detailForms['todo-done'](w.make(hash), { entry: 'zz', done: '1' });
    assert.match(w.log.messages.at(-1).text, /no longer exists/);
    await J.detailForms['journal-delete'](w.make(hash), { entry: 'n1' });
    assert.equal(get(w.repo.model).length, 2, 'an editor does not delete');
  }
  const a = await H.shell(folder({ c1: contract(j) }, { t1: tender(j) }), { who: 'a' });
  await J.detailForms['journal-delete'](a.make('#/tenders/t1'), { entry: 'n1' });
  assert.deepEqual(a.repo.model.tender.get('t1').journal.map((e) => e.id), ['t1']);
  assert.deepEqual(a.log.done.at(-1), ['Journal entry deleted.', null]);
  assert.equal(C.detail.forms['journal-modal'], J.detailForms['journal-modal'], 'the contract detail uses the shared forms');
  assert.equal(C.detail.actions['journal-log'], J.detailActions['journal-log']);
});

// ---- the notes page

test('notes page: the editor with its toolbar opens with the notes cleaned, tokens as written, pictures of the folder unread', () => {
  const body = '<p>Ver [[contract:1/2025]]</p><img src="images/n1.png" alt="A"><script>alert(1)</script><p onclick="x()">c</p>';
  const m = H.model(folder({ c1: contract(journal([{ id: 'j1', date: '2025-01-01', description: 'D'.repeat(70) + HOSTILE, body }])) }));
  const out = render(J.notes, m, '#/contracts/c1/journal/j1/notes', { who: 'e' });
  assert.match(out, /^<p><a data-back href="#\/contracts\/c1">‹ Back<\/a><\/p>\s*<h1>Notes<\/h1>\s*<p class="muted">1\/2025 - Um · 2025-01-01 · D{70}&lt;img/);
  assert.match(out, /<form method="post" class="stack" id="record-form" data-form="journal-notes" data-rich-form>\s*<input type="hidden" name="notes" value="" data-rt-input>/);
  for (const b of ['bold', 'italic', 'h2', 'h3', 'p', 'ul', 'ol', 'link', 'unlink', 'image', 'table', 'row', 'col', 'deltable']) assert.match(out, new RegExp('data-rt="' + b + '"'));
  assert.match(out, /<input type="file" accept="image\/png,image\/jpeg,image\/gif,image\/webp" hidden data-rt-file aria-label="Picture to insert">/);
  assert.match(out, /data-rt-editor data-max-mb="2"><p>Ver \[\[contract:1\/2025\]\]<\/p><img data-folder-src="images\/n1.png" alt="A"><p>c<\/p><\/div>/);
  assert.match(out, /<p class="muted" role="status" data-rt-status>Pictures: PNG, JPEG, GIF or WebP, up to 2 MB\.<\/p>/);
  assert.doesNotMatch(out, /<script|onclick|<img src=|<img [^>]*onerror/);
  assert.equal(J.notes.title(ctxOf(m, '#/contracts/c1/journal/j1/notes')), 'Notes · ' + 'D'.repeat(59) + '…');
});

test('notes page: save cleans through the service, "Notes saved."; empty notes empty them; too long refused and nothing changed', async () => {
  const w = await H.shell(folder({ c1: contract(journal([{ id: 'j1', date: '2025-01-01', description: 'D', body: '<p>antes</p>' }])) }), { who: 'e' });
  const ctx = () => Object.assign(w.make('#/contracts/c1/journal/j1/notes'), { back: (f) => f });
  const entry = () => w.repo.model.contract.get('c1').journal[0];
  await J.notes.forms['journal-notes'](ctx(), { notes: '<h1>T</h1><p style="x" onclick="y">a<script>z</script></p><img src="images/n1.png"><img src="blob:http://x/1"><a href="javascript:1">j</a>' });
  assert.equal(entry().body, '<h2>T</h2><p>a</p><img src="images/n1.png" alt="">j');
  assert.deepEqual(w.log.done.at(-1), ['Notes saved.', '#/contracts/c1']);
  await J.notes.forms['journal-notes'](ctx(), { notes: '<p>x</p>'.repeat(20000) });
  assert.match(w.log.messages.at(-1).text, /100/);
  assert.equal(entry().body, '<h2>T</h2><p>a</p><img src="images/n1.png" alt="">j');
  await J.notes.forms['journal-notes'](ctx(), { notes: '  <p> </p><br>' });
  assert.equal(entry().body, '');
  await J.notes.forms['journal-notes'](ctx(), {});
  assert.equal(entry().body, '');
  const v = await H.shell(folder({ c1: contract(journal([{ id: 'j1', date: '2025-01-01', description: 'D' }])) }), { who: 'v' });
  await J.notes.forms['journal-notes'](Object.assign(v.make('#/contracts/c1/journal/j1/notes'), { back: (f) => f }), { notes: '<p>x</p>' });
  assert.equal(v.repo.model.contract.get('c1').journal[0].body, '');
});

test('notes of a shared tender entry: saved from a lot, shown in all its tenders', async () => {
  const shared = journal([{ id: 's1', date: '2026-02-01', description: 'Comum', also: ['t2'] }]);
  const w = await H.shell(folder({}, { t1: tender(shared, 'internal_id = "T-1"\nstate = "lead"\nlots = ["t2"]\n'), t2: tender() }), { who: 'e' });
  await J.notes.forms['journal-notes'](Object.assign(w.make('#/tenders/t2/journal/s1/notes'), { back: (f) => f }), { notes: '<p>Para todos</p>' });
  assert.equal(w.repo.model.tender.get('t1').journal[0].body, '<p>Para todos</p>');
  assert.match(section(w.repo.model, 'tender', 't1'), /<p>Para todos<\/p>/);
});

// a picture of each kind, by its first bytes
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const GIF = new TextEncoder().encode('GIF89a....');
const WEBP = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ');

test('pictures: each kind is written to images/ with a new id; empty, too big, not a picture and SVG refused with the message for the line under the editor', async () => {
  const storage = new MemoryStorage(folder({ c1: contract(journal([{ id: 'j1', date: '2025-01-01', description: 'D' }])) }));
  const w = await H.shell(null, { who: 'e', storage });
  const ctx = () => w.make('#/contracts/c1/journal/j1/notes');
  for (const [bytes, ext] of [[PNG, 'png'], [JPG, 'jpg'], [GIF, 'gif'], [WEBP, 'webp']]) {
    const r = await J.notes.actions['rt-picture'](ctx(), null, bytes);
    assert.equal(r.ext, ext);
    assert.match(r.src, new RegExp('^images/[a-z0-9-]+\\.' + ext + '$'));
    assert.deepEqual(Array.from((await storage.readBytes(r.src)).bytes), Array.from(bytes));
  }
  const big = new Uint8Array(2 * 1024 * 1024 + 1); big.set(PNG);
  for (const [bytes, message] of [[new Uint8Array(0), 'That file is empty.'], [big, 'The picture is too big: at most 2 MB.'],
    [new TextEncoder().encode('hello'), 'Use a PNG, JPEG, GIF or WebP picture.'], [new TextEncoder().encode('<svg onload="alert(1)"/>'), 'Use a PNG, JPEG, GIF or WebP picture.'], ['not bytes', 'That file is empty.']]) {
    assert.deepEqual(await J.notes.actions['rt-picture'](ctx(), null, bytes), { error: message });
  }
  const exactly = new Uint8Array(2 * 1024 * 1024); exactly.set(PNG);
  assert.equal((await J.notes.actions['rt-picture'](ctx(), null, exactly)).ext, 'png', '2 MB exactly is accepted');
  const v = await H.shell(folder({ c1: contract() }), { who: 'v' });
  assert.deepEqual(await J.notes.actions['rt-picture'](v.make('#/contracts/c1/journal/j1/notes'), null, PNG), { error: '' });
  assert.match(v.log.messages[0].text, /editor|administrator/i);
});

// ---- correcting a change of state

test('event page: administrators only; the day and time in the organisation\'s zone; saved; refusals per field', async () => {
  const ev = events([{ id: 'e1', at: '2025-07-01T22:30:45Z', author: 'CSA', from_state: 'active', to_state: 'archived', text: 'Archived' }]);
  const m = H.model(folder({ c1: contract(ev) }, { t1: tender(ev.replace('active', 'lead').replace('archived', 'go')) }));
  const out = render(J.event, m, '#/contracts/c1/journal/event/e1/edit');
  assert.match(out, /^<p><a data-back href="#\/contracts\/c1">‹ Back<\/a><\/p>\s*<h1>Edit change of state<\/h1>\s*<p class="muted">active → archived: the states can't be changed\.<\/p>/);
  assert.match(out, /<input type="date" name="date" value="2025-07-01" required id="id_date">/);
  assert.match(out, /<input type="time" name="time" value="23:30:00" id="id_time">/, 'Lisbon in summer, the seconds dropped');
  assert.match(out, /<input type="text" name="author" value="CSA" maxlength="150" id="id_author">/);
  assert.match(out, /<label for="id_text">Description<\/label><input type="text" name="text" value="Archived" maxlength="300" required id="id_text">/);
  assert.doesNotMatch(out, /record-delete-form/);
  assert.match(render(J.event, m, '#/contracts/c1/journal/event/e1/edit', { who: 'e' }), /403/);
  assert.match(render(J.event, m, '#/tenders/t1/journal/event/e1/edit'), /lead → go/);
  assert.equal(J.event.title(ctxOf(m, '#/tenders/t1/journal/event/e1/edit')), 'Edit change of state');
  const w = await H.shell(folder({ c1: contract(ev) }, { t1: tender(ev) }), { who: 'a' });
  for (const kind of ['contracts', 'tenders']) {
    const ctx = () => Object.assign(w.make('#/' + kind + '/' + (kind === 'contracts' ? 'c1' : 't1') + '/journal/event/e1/edit'), { back: (f) => f });
    await J.event.forms.event(ctx(), { date: '2025-01-15', time: '09:15', author: HOSTILE, text: 'Arquivado' });
    const e = (kind === 'contracts' ? w.repo.model.contract.get('c1') : w.repo.model.tender.get('t1')).events[0];
    assert.deepEqual([e.at, e.author, e.text], ['2025-01-15T09:15:00Z', HOSTILE, 'Arquivado'], kind);
    assert.equal(w.log.done.at(-1)[0], 'Change of state saved.');
    await J.event.forms.event(ctx(), { date: '', time: '25:00', author: 'x'.repeat(151), text: '' });
    assert.deepEqual(Object.keys(w.log.form.errors).sort(), ['author', 'date', 'text', 'time']);
  }
  const e = await H.shell(folder({ c1: contract(ev) }), { who: 'e' });
  await J.event.forms.event(Object.assign(e.make('#/contracts/c1/journal/event/e1/edit'), { back: (f) => f }), { date: '2025-01-15', text: 'x' });
  assert.equal(e.repo.model.contract.get('c1').events[0].text, 'Archived');
});

test('kindOf, recordOf, entryOf, eventOf: the route decides the kind; ids that are no string or no record give null', () => {
  const m = H.model(folder({ c1: contract(journal([{ id: 'j1', date: '2025-01-01', description: 'D' }])) }));
  assert.equal(J.kindOf({ name: 'tenders:journal-add' }), 'tender');
  for (const r of [{ name: 'contracts:journal-add' }, {}, null]) assert.equal(J.kindOf(r), 'contract');
  assert.equal(J.recordOf(m, 'contract', 'c1').id, 'c1');
  for (const id of [null, undefined, 3, 'nope', '__proto__']) assert.equal(J.recordOf(m, 'contract', id), null);
  assert.equal(J.entryOf(m, 'contract', 'c1', 'j1').id, 'j1');
  assert.equal(J.entryOf(m, 'contract', 'c1', 'zz'), null);
  assert.equal(J.entryOf(m, 'tender', 'c1', 'j1'), null);
  assert.equal(J.eventOf(m, 'contract', 'c1', 'e1'), null);
});

// @relation(UI-0032, scope=function)
// @relation(JRN-0006, scope=function)
test('notes page: refused or put back, the editor shows what was written, cleaned; another form of the shell is not its own', async () => {
  const w = await H.shell(folder({ c1: contract(journal([{ id: 'j1', date: '2025-01-01', description: 'D', body: '<p>antes</p>' }])) }), { who: 'e' });
  const at = '#/contracts/c1/journal/j1/notes', ctx = w.make(at);
  let opts = null;
  await J.notes.forms['journal-notes'](Object.assign(ctx, { back: (f) => f, run: async (fn, o) => { opts = o; return false; } }), { notes: '<p>Meu</p>' });
  assert.deepEqual(opts, { form: 'journal-notes', values: { notes: '<p>Meu</p>' }, typed: ['notes'] });
  const drawn = (form) => { const c = ctxOf(w.repo.model, at, { who: 'e' }); c.form = form; return s(J.notes.render(c)); };
  const out = drawn({ name: 'journal-notes', values: { notes: '<p>Meu</p><script>x</script><img src="images/n1.png">' }, errors: {} });
  assert.match(out, /data-rt-editor data-max-mb="2"><p>Meu<\/p><img data-folder-src="images\/n1.png" alt=""><\/div>/);
  for (const form of [null, { name: 'other', values: { notes: 'x' } }]) assert.match(drawn(form), /data-rt-editor data-max-mb="2"><p>antes<\/p><\/div>/);
});
