// The Procedure types pages drawn from a context as the shell gives it (types.html, type_form.html) and their forms run
// against a folder in memory: none, one and many types; the offsets text as the template writes it; amounts; names with
// HTML; each role (everything but the list is for administrators) and a folder open for reading; a refused form with every
// field's message; a type used by tenders; the 403 and Not Found pages.
// @relation(TND-0002, scope=file)
// @relation(TND-0007, scope=file)
// @relation(CTR-0023, scope=file)
// @relation(UI-0010, scope=file)
// @relation(UI-0014, scope=file)
// @relation(UI-0023, scope=file)
// @relation(STO-0007, scope=file)
// @relation(STO-0022, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const P = require('../app/js/ui/pages/procedure-types.js');
const M = require('../app/js/model.js');
const { files } = require('./example.js');

const s = (x) => String(x);
const rx = (t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const type = (id, code, extra = {}) => Object.assign({ id, code }, extra);
const listOf = (m, opts) => s(P.types.render(H.ctx(m, Object.assign({ hash: '#/tenders/types' }, opts))));
const codes = (out) => [...out.matchAll(/<tr>\s*<td[^>]*>(?:<a [^>]*>)?([^<]*)/g)].map((x) => x[1]);
const fold = (o) => H.model(H.folder(o));

test('list: no type says "No procedure types yet." and offers New type to administrators only', () => {
  const m = fold({});
  const out = listOf(m);
  assert.match(out, /<p><a data-back-own href="#\/tenders">‹ Tenders<\/a><\/p>/);
  assert.match(out, /<h1>Procedure types<\/h1>\s*<a class="button" href="#\/tenders\/types\/new">New type<\/a>/);
  assert.match(out, /<p class="muted">No procedure types yet\.<\/p>/);
  assert.doesNotMatch(out, /<table/);
  for (const opts of [{ who: 'e' }, { who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) assert.doesNotMatch(listOf(m, opts), /New type/, JSON.stringify(opts));
  assert.equal(P.types.title(), 'Procedure types');
});

test('list: one type with everything, many in the order of the codes (case ignored, the id last), and nothing missing shown as a hole', () => {
  const m = fold({ types: [type('2', 'cPub', { description: 'Concurso', max_price: '1250.50', min_entities: 3, months: 7, phase_offsets: { go: 0, start: 17 } }), type('1', 'AD'), type('3', 'ad')] });
  assert.deepEqual(P.typeRows(m).map((r) => r.id), ['1', '3', '2']);
  const out = listOf(m);
  assert.match(out, /<td class="row-link"><a href="#\/tenders\/types\/2\/edit">cPub<\/a><\/td><td>Concurso<\/td><td class="num">1\.250,50\u00a0€<\/td>\s*<td class="num">3<\/td><td class="num">7<\/td>\s*<td>Go 0 · Início 17<\/td>/);
  assert.match(out, /<td class="row-link"><a href="#\/tenders\/types\/1\/edit">AD<\/a><\/td><td><\/td><td class="num"><\/td>\s*<td class="num"><\/td><td class="num"><\/td>\s*<td><\/td>/);
  assert.match(out, /<th class="num">Largest base price<\/th><th class="num">Fewest entities<\/th><th class="num">Months<\/th><th>Offsets from Go \(days\)<\/th><th class="num">Tenders<\/th><th><\/th>/);
  // zero is shown (the template's default_if_none only hides none)
  const zero = fold({ types: [type('1', 'Z', { min_entities: 0, months: 0, max_price: '0.00', phase_offsets: { go: 0 } })] });
  assert.match(listOf(zero), /<td class="num">0,00\u00a0€<\/td>\s*<td class="num">0<\/td><td class="num">0<\/td>\s*<td>Go 0<\/td>/);
});

test('offsets: the phases in their order, written as the template writes them, a dot after each but the last stored', () => {
  assert.equal(P.offsetsText({}), '');
  assert.equal(P.offsetsText(null), '');
  assert.equal(P.offsetsText({ go: 0 }), 'Go 0');
  assert.equal(P.offsetsText({ go: 0, handover: 60 }), 'Go 0 · Execução 60');
  // stored in another order than the phases: the dot follows what is not last in the file
  assert.equal(P.offsetsText({ handover: 60, go: 0 }), 'Go 0Execução 60 · ');
  assert.equal(P.offsetsText({ nonsense: 5 }), '');
});

test('list: the number of tenders links to the tenders of the type; Edit and Delete for administrators, Delete disabled while used', () => {
  const m = fold({ types: [type('1', 'Used'), type('2', 'Free')], tenders: { t1: 'internal_id = "T1"\nstate = "lead"\ntender_type = "1"\n', t2: 'internal_id = "T2"\nstate = "lead"\ntender_type = "1"\n' } });
  const out = listOf(m);
  assert.match(out, /<td class="num"><a href="#\/tenders\?group=all&amp;type=1">2<\/a><\/td>/);
  assert.match(out, /<form method="post" class="inline" data-form="delete" data-confirm="Delete Used\?"><input type="hidden" name="id" value="1"><button type="submit" class="danger" disabled title="Used by tenders">Delete<\/button><\/form>/);
  assert.match(out, /data-confirm="Delete Free\?"><input type="hidden" name="id" value="2"><button type="submit" class="danger">Delete<\/button>/);
  for (const opts of [{ who: 'e' }, { who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) {
    const read = listOf(m, opts);
    assert.doesNotMatch(read, /<form|Edit<|Delete|row-link/, JSON.stringify(opts));
    assert.match(read, /<td>Used<\/td>/);
    assert.match(read, /<th><\/th>/);
  }
});

test('list: a code and description with HTML are text', () => {
  const m = fold({ types: [type('1', H.HOSTILE, { description: H.HOSTILE })] });
  const out = listOf(m);
  assert.doesNotMatch(out, /<img/);
  assert.match(out, rx('>' + H.ESCAPED + '</a></td><td>' + H.ESCAPED + '</td>'));
  assert.match(out, rx('data-confirm="Delete ' + H.ESCAPED + '?"'));
  assert.doesNotMatch(s(P.typeEdit.render(H.ctx(m, { hash: '#/tenders/types/1/edit' }))), /<img/);
});

// ---- the form

test('form: New procedure type and Edit <code - description>, the original\'s fields and limits, the due dates of each phase', () => {
  const m = fold({ types: [type('1', 'cPub', { description: 'Concurso', max_price: '1250.50', min_entities: 2, days_total: 210, phase_offsets: { go: 0, start: 17, handover: 210 } })] });
  const fresh = s(P.typeNew.render(H.ctx(m, { hash: '#/tenders/types/new' })));
  assert.match(fresh, /<p><a data-back href="#\/tenders\/types">‹ Back<\/a><\/p>\s*<h1>New procedure type<\/h1>/);
  assert.match(fresh, /<form method="post" class="stack" id="record-form" data-form="type">/);
  assert.match(fresh, /<label for="id_code">Code<\/label><input type="text" name="code" value="" maxlength="30" required id="id_code">/);
  assert.match(fresh, /<label for="id_description">Description<\/label><input type="text" name="description" value="" maxlength="200" id="id_description">/);
  assert.match(fresh, /<label for="id_max_price">Largest base price \(EUR\)<\/label><input type="text" name="max_price" value="" id="id_max_price">/);
  assert.match(fresh, /<label for="id_min_entities">Fewest entities<\/label><input type="number" name="min_entities" value="" min="0" max="32767" id="id_min_entities">/);
  for (const [name, label] of [['days_go_to_ismn', 'Days go to ismn'], ['days_prep_to_done', 'Days prep to done'], ['days_total', 'Days total'], ['months', 'Months']]) {
    assert.match(fresh, rx('<label for="id_' + name + '">' + label + '</label>'));
  }
  assert.match(fresh, /<h2>Due dates: days after the Go date<\/h2>/);
  assert.match(fresh, /<label for="id_offset_go">Go: days after Go<\/label><input type="number" name="offset_go" value="" min="0" id="id_offset_go">/);
  assert.match(fresh, /<label for="id_offset_handover">Execução: days after Go<\/label>/);
  assert.equal((fresh.match(/name="offset_/g) || []).length, 9);
  assert.doesNotMatch(fresh, /Delete/);
  const edit = s(P.typeEdit.render(H.ctx(m, { hash: '#/tenders/types/1/edit' })));
  assert.match(edit, /<h1>Edit cPub - Concurso<\/h1>/);
  assert.match(edit, /name="max_price" value="1\.250,50\u00a0€"/);
  assert.match(edit, /name="min_entities" value="2"/);
  assert.match(edit, /name="days_go_to_ismn" value=""/);
  assert.match(edit, /name="offset_go" value="0"/, 'zero is a value, not a hole');
  assert.match(edit, /name="offset_start" value="17"/);
  assert.match(edit, /name="offset_reqs" value=""/);
  assert.match(edit, /<form id="record-delete-form" method="post" data-form="delete" data-confirm="Delete this procedure type\?">/);
  assert.equal(P.typeEdit.title(H.ctx(m, { hash: '#/tenders/types/1/edit' })), 'Edit cPub - Concurso');
  assert.equal(P.typeNew.title(H.ctx(m)), 'New procedure type');
});

test('form: only administrators open it: editors, viewers, nobody and a read-only folder get the 403; an unknown id is Not Found', () => {
  const m = fold({ types: [type('1', 'AD')] });
  for (const opts of [{ who: 'e' }, { who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) {
    for (const [page, hash] of [[P.typeNew, '#/tenders/types/new'], [P.typeEdit, '#/tenders/types/1/edit'], [P.typeEdit, '#/tenders/types/zz/edit']]) {
      const c = H.ctx(m, Object.assign({ hash }, opts));
      assert.match(s(page.render(c)), /<h1>403 Forbidden<\/h1>/, JSON.stringify(opts));
      assert.doesNotMatch(s(page.render(c)), /<form/);
      assert.equal(page.title(c), '403 Forbidden');
    }
  }
  for (const id of ['zz', '__proto__', 'constructor']) {
    const c = H.ctx(m, { hash: '#/tenders/types/x/edit' });
    c.route.params = { id };
    assert.match(s(P.typeEdit.render(c)), /<h1>Not Found<\/h1>/);
    assert.equal(P.typeEdit.title(c), 'Not Found');
  }
});

test('form: a refused form comes back with what was typed and each field\'s message', () => {
  const m = fold({ types: [type('1', 'AD')] });
  const values = { code: H.HOSTILE, description: '', max_price: '-5', min_entities: '', days_go_to_ismn: '', days_prep_to_done: '', days_total: '', months: '99999', offset_go: '-1' };
  const errors = { code: ["There is already a type with the code 'AD'."], max_price: ["The value can't be negative."], months: ['too big'], offset_go: ['too small'] };
  const out = s(P.typeEdit.render(H.ctx(m, { hash: '#/tenders/types/1/edit', form: { name: 'type', values, errors } })));
  assert.match(out, rx('<p class="field has-error">\n      <label for="id_code">Code</label><input type="text" name="code" value="' + H.ESCAPED + '"'));
  assert.match(out, /name="max_price" value="-5"/);
  assert.match(out, /name="months" value="99999"/);
  assert.match(out, /<span class="field-error">The value can&#39;t be negative\.<\/span>/);
  assert.equal((out.match(/class="field has-error"/g) || []).length, 4);
  assert.match(s(P.typeEdit.render(H.ctx(m, { hash: '#/tenders/types/1/edit', form: { name: 'other', values, errors } }))), /name="code" value="AD"/);
});

// ---- the forms run

const FULL = { code: 'New', description: 'Desc', max_price: '1.250,50', min_entities: '2', days_go_to_ismn: '', days_prep_to_done: '', days_total: '60', months: '3', offset_go: '0', offset_start: '10' };

test('save: a new type then the list as it was left; the amount and offsets stored; Edit changes them; the original\'s message', async () => {
  const w = await H.shell(H.folder({ types: [type('1', 'AD')] }), { who: 'a', backTo: (h) => h + '?x=1' });
  await P.typeNew.forms.type(w.make('#/tenders/types/new'), FULL);
  assert.deepEqual(w.log.done, [["Saved 'New - Desc'.", '#/tenders/types?x=1']]);
  const t = w.repo.model.types.find((x) => x.code === 'New');
  assert.deepEqual([t.max_price, t.min_entities, t.days_total, t.months, t.days_go_to_ismn], [125050, 2, 60, 3, null]);
  assert.deepEqual(t.phase_offsets, { go: 0, start: 10 });
  await P.typeEdit.forms.type(w.make('#/tenders/types/' + t.id + '/edit'), Object.assign({}, FULL, { description: '', max_price: '', offset_start: '', offset_handover: '5' }));
  const u = w.repo.model.type.get(t.id);
  assert.deepEqual([u.description, u.max_price, u.phase_offsets], ['', null, { go: 0, handover: 5 }]);
  assert.equal(w.log.done[1][0], "Saved 'New'.");
  // the fields as the form sends them: only the ones present
  assert.deepEqual(P.fieldsOf({ code: 'x', offset_go: '3', offset_zz: '9' }).phase_offsets, { go: '3' });
});

test('save: every field refused under its own name; nothing is written', async () => {
  const w = await H.shell(H.folder({ types: [type('1', 'AD')] }), { who: 'a' });
  const cases = [[{ code: '' }, 'code'], [{ code: ' ad ' }, 'code'], [{ code: 'AD'.normalize('NFD').toLowerCase() }, 'code'], [{ code: 'x'.repeat(31) }, 'code'],
    [{ description: 'd'.repeat(201) }, 'description'], [{ max_price: '-1' }, 'max_price'], [{ max_price: 'abc' }, 'max_price'], [{ max_price: '1,234,56' }, 'max_price'],
    [{ min_entities: '-1' }, 'min_entities'], [{ days_total: '32768' }, 'days_total'], [{ months: '1.5' }, 'months'], [{ days_go_to_ismn: 'x' }, 'days_go_to_ismn'],
    [{ offset_go: '-1' }, 'offset_go'], [{ offset_done: '2147483648' }, 'offset_done'], [{ offset_handover: 'x' }, 'offset_handover']];
  for (const [change, field] of cases) {
    w.log.form = null;
    const values = Object.assign({ code: 'Ok' }, change);
    await P.typeNew.forms.type(w.make('#/tenders/types/new'), values);
    assert.ok(w.log.form && w.log.form.errors[field], JSON.stringify(change));
    assert.equal(w.log.form.name, 'type');
    assert.deepEqual(w.log.form.values, values);
  }
  // several at once
  w.log.form = null;
  await P.typeNew.forms.type(w.make('#/tenders/types/new'), { code: '', max_price: '-1', months: 'x' });
  assert.deepEqual(Object.keys(w.log.form.errors).sort(), ['code', 'max_price', 'months']);
  assert.equal(w.log.done.length, 0);
  assert.equal(w.repo.model.types.length, 1);
  // the largest accepted
  await P.typeNew.forms.type(w.make('#/tenders/types/new'), { code: 'Max', months: '32767', offset_go: '2147483647', max_price: '0' });
  assert.equal(w.log.done.length, 1);
  assert.equal(w.repo.model.types.find((x) => x.code === 'Max').max_price, 0);
});

test('save and delete: an editor or a viewer is refused by the service; a type gone meanwhile is NotFound', async () => {
  for (const who of ['e', 'v']) {
    const w = await H.shell(H.folder({ types: [type('1', 'AD')] }), { who });
    await P.typeNew.forms.type(w.make('#/tenders/types/new'), { code: 'X' });
    await P.types.forms.delete(w.make('#/tenders/types'), { id: '1' });
    assert.equal(w.log.done.length, 0);
    assert.equal(w.log.messages.length, 2);
    assert.equal(w.repo.model.types.length, 1);
  }
  const w = await H.shell(H.folder({ types: [type('1', 'AD')] }), { who: 'a' });
  await P.typeEdit.forms.type(w.make('#/tenders/types/gone/edit'), { code: 'X' });
  assert.match(w.log.messages[0].text, /That procedure type no longer exists\./);
  await P.types.forms.delete(w.make('#/tenders/types'), { id: 'gone' });
  assert.match(w.log.messages[1].text, /no longer exists/);
});

test('delete: refused while tenders use it (naming them as links); accepted for a free one; from the form back to the list', async () => {
  const w = await H.shell(H.folder({ types: [type('1', 'Used', { description: 'D' }), type('2', 'Free'), type('3', 'Free2')],
    tenders: { t1: 'internal_id = "T1"\nstate = "lead"\ntender_type = "1"\n' } }), { who: 'a', backTo: (h) => h + '?back' });
  await P.types.forms.delete(w.make('#/tenders/types'), { id: '1' });
  assert.match(w.log.messages[0].text, /'Used - D' is used by 1 tender, so it can't be deleted\./);
  assert.deepEqual(w.log.messages[0].links, [{ href: '#/tenders/t1/edit', label: 'Tender T1' }]);
  assert.ok(w.repo.model.type.has('1'));
  await P.types.forms.delete(w.make('#/tenders/types'), { id: '2' });
  assert.deepEqual(w.log.done, [["Deleted 'Free'.", null]]);
  await P.typeEdit.forms.delete(w.make('#/tenders/types/3/edit'));
  assert.deepEqual(w.log.done[1], ["Deleted 'Free2'.", '#/tenders/types?back']);
  const unread = await H.shell(H.folder({ types: [type('1', 'AD')], extra: { 'tenders/t9.toml': 'bad =' } }), { who: 'a' });
  await P.types.forms.delete(unread.make('#/tenders/types'), { id: '1' });
  assert.match(unread.log.messages[0].text, /tenders\/t9\.toml/);
  assert.ok(unread.repo.model.type.has('1'));
});

test('the example folder: the list and every form draw for every role', () => {
  const m = M.build(files());
  assert.ok(m.types.length >= 2);
  for (const who of ['1', '2', '3', null]) {
    assert.match(listOf(m, { who }), /<table class="data">/);
    for (const t of m.types) s(P.typeEdit.render(H.ctx(m, { who, hash: '#/tenders/types/' + t.id + '/edit' })));
  }
});
