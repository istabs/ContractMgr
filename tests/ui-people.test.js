// The People and Titles pages drawn from a context as the shell gives it (lookup_list.html, lookup_form.html) and their
// forms and the grid's save run against a folder in memory: none, one and many people; titles; backlinks (contracts
// first, then tenders, once each); names with HTML; each role and a folder open for reading; a refused form; the
// refusals of the services (a title held, a person in use, a title typed that does not exist); the grid's request.
// @relation(CTR-0008, scope=file)
// @relation(CTR-0023, scope=file)
// @relation(CTR-0024, scope=file)
// @relation(CTR-0025, scope=file)
// @relation(CTR-0026, scope=file)
// @relation(CTR-0027, scope=file)
// @relation(UI-0009, scope=file)
// @relation(UI-0010, scope=file)
// @relation(UI-0014, scope=file)
// @relation(UI-0023, scope=file)
// @relation(STO-0007, scope=file)
// @relation(STO-0022, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const P = require('../app/js/ui/pages/people.js');
const M = require('../app/js/model.js');
const { files } = require('./example.js');

const s = (x) => String(x);
const rx = (t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const person = (id, ref, extra = {}) => Object.assign({ id, ref }, extra);
const title = (id, name) => ({ id, name });
const refs = (out) => [...out.matchAll(/<td class="row-link"><a href="#\/contracts\/people\/([^"/]+)\/edit">/g)].map((x) => x[1]);
const peopleOf = (m, opts) => s(P.people.render(H.ctx(m, Object.assign({ hash: '#/contracts/people' }, opts))));
const titlesOf = (m, opts) => s(P.titles.render(H.ctx(m, Object.assign({ hash: '#/contracts/titles' }, opts))));
// the three people of the roles (ids a, e, v: refs ADM, EDI, VIE) are always there
const fold = (o) => H.model(H.folder(o));
const contract = (o) => Object.entries(o).map(([k, v]) => k + ' = ' + (typeof v === 'boolean' || /_on$|_date$/.test(k) ? v : H.toml(v))).join('\n') + '\n';

// ---- People

test('people: with only the people of the roles, editors get New person and the grid, the others a plain table', () => {
  const m = fold({});
  const admin = peopleOf(m);
  assert.match(admin, /<h1>People<\/h1>\s*<a class="button" href="#\/contracts\/people\/new">New person<\/a>/);
  assert.match(admin, /<table class="data" id="people-grid">/);
  assert.match(admin, /<div id="grid-status" class="grid-status" role="status" aria-live="polite"><\/div>/);
  assert.match(admin, /<datalist id="titles-list"><\/datalist>/);
  assert.match(admin, /<button type="button" id="grid-save" data-action="grid-save" hidden/);
  assert.match(admin, /Click a reference to open the person; click a cell to select it/);
  assert.equal(refs(admin).length, 3);
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }, { who: 'e', readOnly: true }]) {
    const out = peopleOf(m, opts);
    assert.doesNotMatch(out, /New person|people-grid|grid-status|class="cell"|titles-list|data-action/, JSON.stringify(opts));
    assert.match(out, /<td>ADM<\/td><td><\/td><td><\/td><td><\/td><td><\/td>/);
  }
  assert.equal(P.people.title(), 'People');
});

test('people: an empty list is "Nothing here yet." with neither the grid nor the sort link', () => {
  const m = H.model({ 'settings.toml': 'schema = 1\n' });
  assert.deepEqual(P.personRows(m), []);
  const out = peopleOf(m);
  assert.match(out, /<p class="muted">Nothing here yet\.<\/p>/);
  assert.doesNotMatch(out, /<table|grid-help|Clear sort|datalist/);
  assert.match(out, /New person/, 'an administrator can still add the first (nobody has a role: everyone is one)');
});

test('people: one row with its title; many in the default order and by every header; empty values last', () => {
  const m = fold({ titles: [title('t1', 'Eng.'), title('t2', 'Dr.')], people: [person('p1', 'ZED', { name: 'Zed', title: 't1', organisation: 'O1', role: 'R1' }), person('p2', 'abe', { name: 'Ana', title: 't2' }), person('p3', 'Abe', { organisation: 'O0' })] });
  const rows = P.personRows(m);
  assert.deepEqual(rows.find((r) => r.id === 'p1'), { id: 'p1', ref: 'ZED', name: 'Zed', title: 'Eng.', title__name: 'Eng.', organisation: 'O1', role: 'R1', n_backlinks: 0, backlinks: [] });
  const out = peopleOf(m);
  assert.match(out, /<td class="row-link"><a href="#\/contracts\/people\/p1\/edit">ZED<\/a><\/td><td class="cell" data-field="name" data-pk="p1" data-value="Zed">Zed<\/td><td class="cell" data-field="title" data-pk="p1" data-value="Eng\.">Eng\.<\/td>/);
  assert.match(out, /<datalist id="titles-list"><option value="Dr\."><option value="Eng\."><\/datalist>/);
  // abe (p2) and Abe (p3) tie on lower(ref): by id; then ADM, EDI, VIE, ZED
  assert.deepEqual(refs(out), ['p2', 'p3', 'a', 'e', 'v', 'p1']);
  assert.deepEqual(refs(peopleOf(m, { hash: '#/contracts/people?sort=-ref' })), ['p1', 'v', 'e', 'a', 'p2', 'p3']);
  const byTitle = refs(peopleOf(m, { hash: '#/contracts/people?sort=title' }));
  assert.deepEqual(byTitle.slice(0, 2), ['p2', 'p1'], 'Dr. before Eng.; people without a title last');
  assert.deepEqual(refs(peopleOf(m, { hash: '#/contracts/people?sort=-title' })).slice(0, 2), ['p1', 'p2']);
  const clear = peopleOf(m, { hash: '#/contracts/people?sort=-ref' });
  assert.match(clear, /<p class="muted"><a href="#\/contracts\/people">Clear sort<\/a><\/p>/);
  assert.deepEqual(refs(peopleOf(m, { hash: '#/contracts/people?sort=bogus,__proto__' })), refs(out));
});

test('people: names, titles and cells with HTML are text', () => {
  const m = fold({ titles: [title('t1', H.HOSTILE)], people: [person('p1', H.HOSTILE, { name: H.HOSTILE, title: 't1', organisation: H.HOSTILE, role: H.HOSTILE })] });
  const out = peopleOf(m);
  assert.doesNotMatch(out, /<img/);
  assert.match(out, rx('data-value="' + H.ESCAPED + '">' + H.ESCAPED + '</td>'));
  assert.match(out, rx('<option value="' + H.ESCAPED + '">'));
  assert.doesNotMatch(s(P.personEdit.render(H.ctx(m, { hash: '#/contracts/people/p1/edit' }))), /<img/);
});

test('backlinks: the contracts the person manages, then the tenders where they are a focal point, each once', () => {
  const m = fold({
    people: [person('p1', 'PP', { name: 'Pat' }), person('p2', 'QQ')],
    contracts: {
      c1: contract({ number: '1/2024', manager: 'p1', contract_date: '2024-01-01' }), c2: contract({ number: '2/2025', manager: 'p1', contract_date: '2025-01-01', aka: 'Two' }),
      c3: contract({ number: '3/2020', manager: 'p2' }), c4: contract({ number: '4/x', manager: 'p1' })
    },
    tenders: {
      t1: 'internal_id = "T1"\nstate = "lead"\nfocal_np = "p1"\nfocal_nac = "p1"\nfocal_umc = "p1"\nstate_due = 2026-05-01\n',
      t2: 'internal_id = "T2"\nreference = "R2"\naka = "Second"\nstate = "lead"\nfocal_umc = "p1"\nstate_due = 2026-01-01\n',
      t3: 'internal_id = "T3"\nstate = "lead"\nfocal_np = "p2"\n'
    }
  });
  const links = P.backlinks(m, 'p1');
  // newest contract date first, undated last; tenders by their due date
  assert.deepEqual(links.map((l) => l.kind + ' ' + l.label), ['Contract 2/2025 - Two', 'Contract 1/2024', 'Contract 4/x', 'Tender R2 - Second', 'Tender T1']);
  assert.deepEqual(links.map((l) => l.href).slice(0, 1), ['#/contracts/c2']);
  assert.equal(links[3].href, '#/tenders/t2');
  assert.equal(P.personRows(m).find((r) => r.id === 'p1').n_backlinks, 5);
  const out = peopleOf(m);
  assert.match(out, /<td class="num"><details class="backlinks"><summary>5<\/summary><ul><li><a href="#\/contracts\/c2">Contract 2\/2025 - Two<\/a><\/li>/);
  assert.match(out, /<td class="num">0<\/td>/, 'no backlinks: a 0');
  assert.deepEqual(refs(peopleOf(m, { hash: '#/contracts/people?sort=-backlinks' })).slice(0, 2), ['p1', 'p2']);
});

// ---- Titles

test('titles: none, one and many with their people; Edit for editors, Delete for administrators, disabled while held', () => {
  const none = H.model({ 'settings.toml': 'schema = 1\n' });
  assert.match(titlesOf(none), /<p class="muted">Nothing here yet\.<\/p>/);
  const m = fold({ titles: [title('t2', 'dr.'), title('t1', 'Eng.'), title('t3', 'Ábaco')], people: [person('p1', 'PP', { title: 't1' })] });
  assert.deepEqual(P.titleRows(m).map((r) => [r.name, r.n_people]).sort(), [['Eng.', 1], ['dr.', 0], ['Ábaco', 0]].sort());
  const out = titlesOf(m);
  assert.deepEqual([...out.matchAll(/<td class="row-link"><a href="#\/contracts\/titles\/(\w+)\/edit">/g)].map((x) => x[1]), ['t3', 't2', 't1']);
  assert.match(out, /<td class="num">1<\/td>\s*<td class="row-actions">\s*<a href="#\/contracts\/titles\/t1\/edit">Edit<\/a>\s*<form method="post" class="inline" data-form="delete" data-confirm="Delete Eng\.\?"><input type="hidden" name="id" value="t1"><button type="submit" class="danger" disabled title="Held by people">Delete<\/button>/);
  assert.match(out, /data-confirm="Delete dr\.\?"><input type="hidden" name="id" value="t2"><button type="submit" class="danger">Delete<\/button>/);
  assert.match(titlesOf(m, { who: 'e' }), /Edit<\/a>/);
  assert.doesNotMatch(titlesOf(m, { who: 'e' }), /<form|Delete/);
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) {
    const read = titlesOf(m, opts);
    assert.doesNotMatch(read, /<form|Edit<|Delete|New title|row-link/, JSON.stringify(opts));
    assert.match(read, /<td>Eng\.<\/td>/, 'plain text for who can not edit');
    assert.match(read, /<th><\/th>/);
  }
  assert.deepEqual([...titlesOf(m, { hash: '#/contracts/titles?sort=-people' }).matchAll(/titles\/(\w+)\/edit">/g)].map((x) => x[1]).slice(0, 1), ['t1']);
  assert.doesNotMatch(titlesOf(fold({ titles: [title('t1', H.HOSTILE)] })), /<img/);
});

// ---- the forms

test('person form: New person and Edit <ref - name>, the original\'s fields, titles to choose from; Delete for administrators', () => {
  const m = fold({ titles: [title('t1', 'Eng.'), title('t2', 'Dr.')], people: [person('p1', 'PP', { name: 'Pat', title: 't1', organisation: 'Org' })] });
  const fresh = s(P.personNew.render(H.ctx(m, { hash: '#/contracts/people/new' })));
  assert.match(fresh, /<p><a data-back href="#\/contracts\/people">‹ Back<\/a><\/p>\s*<h1>New person<\/h1>/);
  assert.match(fresh, /<label for="id_ref">Ref<\/label><input type="text" name="ref" value="" maxlength="30" required id="id_ref">/);
  assert.match(fresh, /<label for="id_name">Name<\/label><input type="text" name="name" value="" maxlength="200" id="id_name">/);
  assert.match(fresh, /<select name="title" id="id_title">\s*<option value="" selected>---------<\/option>\s*<option value="t2">Dr\.<\/option>\s*<option value="t1">Eng\.<\/option>\s*<\/select>/);
  assert.match(fresh, /name="organisation" value="" maxlength="100"/);
  assert.match(fresh, /name="role" value="" maxlength="100"/);
  assert.doesNotMatch(fresh, /Delete/);
  const edit = s(P.personEdit.render(H.ctx(m, { hash: '#/contracts/people/p1/edit' })));
  assert.match(edit, /<h1>Edit PP - Pat<\/h1>/);
  assert.match(edit, /<option value="t1" selected>Eng\.<\/option>/);
  assert.match(edit, /name="organisation" value="Org"/);
  assert.match(edit, /<form id="record-delete-form" method="post" data-form="delete" data-confirm="Delete this record\?">/);
  assert.doesNotMatch(s(P.personEdit.render(H.ctx(m, { hash: '#/contracts/people/p1/edit', who: 'e' }))), /Delete/);
  assert.equal(P.personEdit.title(H.ctx(m, { hash: '#/contracts/people/p1/edit' })), 'Edit PP - Pat');
  assert.equal(P.personNew.title(H.ctx(m)), 'New person');
});

test('forms: a viewer, nobody and a read-only folder get the 403; an unknown id is Not Found for those who may edit', () => {
  const m = fold({ titles: [title('t1', 'Eng.')], people: [person('p1', 'PP')] });
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) {
    for (const [page, hash] of [[P.personNew, '#/contracts/people/new'], [P.personEdit, '#/contracts/people/p1/edit'], [P.personEdit, '#/contracts/people/zz/edit'],
      [P.titleNew, '#/contracts/titles/new'], [P.titleEdit, '#/contracts/titles/t1/edit'], [P.titleEdit, '#/contracts/titles/zz/edit']]) {
      const c = H.ctx(m, Object.assign({ hash }, opts));
      assert.match(s(page.render(c)), /<h1>403 Forbidden<\/h1>/);
      assert.equal(page.title(c), '403 Forbidden');
    }
  }
  for (const [page, hash] of [[P.personEdit, '#/contracts/people/zz/edit'], [P.titleEdit, '#/contracts/titles/zz/edit']]) {
    const c = H.ctx(m, { hash });
    assert.match(s(page.render(c)), /<h1>Not Found<\/h1>/);
    assert.equal(page.title(c), 'Not Found');
  }
  const c = H.ctx(m, { hash: '#/contracts/people/x/edit' });
  c.route.params = { id: '__proto__' };
  assert.match(s(P.personEdit.render(c)), /Not Found/);
});

test('forms: a refused form comes back with what was typed and the message under its field', () => {
  const m = fold({ titles: [title('t1', 'Eng.')], people: [person('p1', 'PP')] });
  const form = { name: 'person', values: { ref: H.HOSTILE, name: 'n', title: 't1', organisation: '', role: '' }, errors: { ref: ["There is already a person with the reference 'PP'."], title: ['Selecione uma opção válida.'] } };
  const out = s(P.personEdit.render(H.ctx(m, { hash: '#/contracts/people/p1/edit', form })));
  assert.match(out, rx('<p class="field has-error">\n      <label for="id_ref">Ref</label><input type="text" name="ref" value="' + H.ESCAPED + '"'));
  assert.match(out, /<span class="field-error">There is already a person with the reference &#39;PP&#39;\.<\/span>/);
  assert.match(out, /<option value="t1" selected>/);
  assert.match(s(P.personEdit.render(H.ctx(m, { hash: '#/contracts/people/p1/edit', form: Object.assign({}, form, { name: 'title' }) }))), /name="ref" value="PP"/);
  const t = s(P.titleNew.render(H.ctx(m, { hash: '#/contracts/titles/new', form: { name: 'title', values: { name: 'x' }, errors: { name: ["There is already a title 'x'."] } } })));
  assert.match(t, /<label for="id_name">Name<\/label><input type="text" name="name" value="x" maxlength="50" required id="id_name">/);
  assert.match(t, /field-error">There is already a title &#39;x&#39;\./);
});

// ---- the forms run

const back = (h) => h + '?sort=-ref';

test('save person: "Saved \'ref - name\'." and the list as it was left; refusals under their fields; by role', async () => {
  const w = await H.shell(H.folder({ titles: [title('t1', 'Eng.')], people: [person('p1', 'Taken')] }), { who: 'a', backTo: back });
  await P.personNew.forms.person(w.make('#/contracts/people/new'), { ref: '  NEW  ref ', name: ' Ann ', title: 't1', organisation: 'O', role: 'R' });
  assert.deepEqual(w.log.done, [["Saved 'NEW ref - Ann'.", '#/contracts/people?sort=-ref']]);
  const saved = w.repo.model.people.find((p) => p.ref === 'NEW ref');
  assert.deepEqual([saved.name, saved.title, saved.organisation, saved.role], ['Ann', 't1', 'O', 'R']);
  await P.personEdit.forms.person(w.make('#/contracts/people/' + saved.id + '/edit'), { ref: 'NEW ref', name: '', title: '', organisation: '', role: '' });
  assert.equal(w.repo.model.person.get(saved.id).title, null);
  assert.equal(w.log.done[1][0], "Saved 'NEW ref'.");
  for (const [values, field] of [[{ ref: 'TAKEN' }, 'ref'], [{ ref: ' taken ' }, 'ref'], [{ ref: '' }, 'ref'], [{ ref: 'x'.repeat(31) }, 'ref'], [{ ref: 'ok', title: 'nope' }, 'title'],
    [{ ref: 'ok', name: 'n'.repeat(201) }, 'name'], [{ ref: 'ok', organisation: 'o'.repeat(101) }, 'organisation'], [{ ref: 'ok', role: 'r'.repeat(101) }, 'role'], [{ ref: 'ok', title: '__proto__' }, 'title']]) {
    w.log.form = null;
    await P.personNew.forms.person(w.make('#/contracts/people/new'), values);
    assert.ok(w.log.form && w.log.form.errors[field], JSON.stringify(values));
    assert.equal(w.log.form.name, 'person');
    assert.deepEqual(w.log.form.values, values);
  }
  assert.equal(w.log.done.length, 2);
  const v = await H.shell(H.folder({}), { who: 'v' });
  await P.personNew.forms.person(v.make('#/contracts/people/new'), { ref: 'X' });
  assert.equal(v.log.done.length, 0);
  assert.equal(v.log.messages.length, 1);
});

test('delete person: refused while contracts or tenders use it, or it has a role (naming them); accepted otherwise; from the list the same view, from the form the list', async () => {
  const w = await H.shell(H.folder({
    people: [person('p1', 'Mgr'), person('p2', 'Foc'), person('p3', 'Free', { name: 'Freddy' })],
    contracts: { c1: contract({ number: '1/2024', manager: 'p1' }) }, tenders: { t1: 'internal_id = "T1"\nstate = "lead"\nfocal_np = "p2"\n' }
  }), { who: 'a', backTo: back });
  await P.people.forms.delete(w.make('#/contracts/people'), { id: 'p1' });
  assert.match(w.log.messages[0].text, /'Mgr' is used by 1 contract, so it can't be deleted\./);
  assert.deepEqual(w.log.messages[0].links, [{ href: '#/contracts/c1/edit', label: 'Contract 1/2024' }]);
  await P.personEdit.forms.delete(w.make('#/contracts/people/p2/edit'));
  assert.match(w.log.messages[1].text, /'Foc' is still in use elsewhere/);
  assert.deepEqual(w.log.messages[1].links, [{ href: '#/tenders/t1/edit', label: 'Tender T1' }]);
  await P.people.forms.delete(w.make('#/contracts/people'), { id: 'a' });
  assert.match(w.log.messages[2].text, /has the role admin in this folder/);
  assert.equal(w.log.done.length, 0);
  await P.people.forms.delete(w.make('#/contracts/people'), { id: 'p3' });
  assert.deepEqual(w.log.done, [["Deleted 'Free - Freddy'.", null]]);
  const again = await H.shell(H.folder({ people: [person('p3', 'Free')] }), { who: 'a', backTo: back });
  await P.personEdit.forms.delete(again.make('#/contracts/people/p3/edit'));
  assert.deepEqual(again.log.done, [["Deleted 'Free'.", '#/contracts/people?sort=-ref']]);
  await P.people.forms.delete(again.make('#/contracts/people'), { id: 'gone' });
  assert.match(again.log.messages.at(-1).text, /no longer exists/);
  const e = await H.shell(H.folder({ people: [person('p3', 'Free')] }), { who: 'e' });
  await P.people.forms.delete(e.make('#/contracts/people'), { id: 'p3' });
  assert.ok(e.repo.model.person.has('p3'));
  const unread = await H.shell(H.folder({ people: [person('p3', 'Free')], extra: { 'contracts/c9.toml': 'bad =' } }), { who: 'a' });
  await P.people.forms.delete(unread.make('#/contracts/people'), { id: 'p3' });
  assert.match(unread.log.messages[0].text, /contracts\/c9\.toml/);
  assert.ok(unread.repo.model.person.has('p3'));
});

test('titles saved and deleted: names unique by case and blanks, at most 50; a held title is refused naming its people', async () => {
  const w = await H.shell(H.folder({ titles: [title('t1', 'Eng.'), title('t2', 'Free')], people: [person('p1', 'PP', { title: 't1' })] }), { who: 'a', backTo: back });
  await P.titleNew.forms.title(w.make('#/contracts/titles/new'), { name: '  New   title ' });
  assert.deepEqual(w.log.done, [["Saved 'New title'.", '#/contracts/titles?sort=-ref']]);
  await P.titleEdit.forms.title(w.make('#/contracts/titles/t2/edit'), { name: 'Free 2' });
  assert.equal(w.repo.model.title.get('t2').name, 'Free 2');
  for (const name of ['ENG.', ' eng. ', '', '   ', 'x'.repeat(51)]) {
    w.log.form = null;
    await P.titleEdit.forms.title(w.make('#/contracts/titles/t2/edit'), { name });
    assert.ok(w.log.form && w.log.form.errors.name, JSON.stringify(name));
  }
  await P.titles.forms.delete(w.make('#/contracts/titles'), { id: 't1' });
  assert.match(w.log.messages[0].text, /'Eng\.' is held by 1 person, so it can't be deleted\./);
  assert.deepEqual(w.log.messages[0].links, [{ href: '#/contracts/people/p1/edit', label: 'Person PP' }]);
  await P.titles.forms.delete(w.make('#/contracts/titles'), { id: 't2' });
  assert.equal(w.log.done.at(-1)[0], "Deleted 'Free 2'.");
  await P.titleEdit.forms.delete(w.make('#/contracts/titles/t1/edit'));
  assert.equal(w.log.messages.length, 2);
  const e = await H.shell(H.folder({ titles: [title('t2', 'Free')] }), { who: 'e' });
  await P.titles.forms.delete(e.make('#/contracts/titles'), { id: 't2' });
  assert.ok(e.repo.model.title.has('t2'));
});

// ---- the grid

const button = (field, cells) => ({ getAttribute: (n) => (n === 'data-field' ? field : n === 'data-cells' ? cells : null) });

test('grid: one column of several people is saved all or none; the answer says what each cell now holds', async () => {
  const w = await H.shell(H.folder({ titles: [title('t1', 'Eng.')], people: [person('p1', 'P1', { name: 'One' }), person('p2', 'P2'), person('p3', 'P3')] }), { who: 'e' });
  const r = await P.people.actions['grid-save'](w.make('#/contracts/people'), button('name', JSON.stringify({ p1: 'Uno', p2: ' Dos ' })));
  assert.deepEqual(r, { ok: true, field: 'name', cells: { p1: 'Uno', p2: 'Dos' } });
  assert.deepEqual([w.repo.model.person.get('p1').name, w.repo.model.person.get('p2').name], ['Uno', 'Dos']);
  const t = await P.people.actions['grid-save'](w.make('#/contracts/people'), button('title', JSON.stringify({ p1: ' eng. ', p2: '' })));
  assert.deepEqual(t.cells, { p1: 'Eng.', p2: '' });
  // one refused: none is saved
  const bad = await P.people.actions['grid-save'](w.make('#/contracts/people'), button('title', JSON.stringify({ p1: '', p3: 'Nope' })));
  assert.equal(bad.ok, false);
  assert.equal(w.repo.model.person.get('p1').title, 't1');
  assert.match(w.log.messages.at(-1).text, /^P3: There is no title 'Nope'\. Add it on the Titles page first\.$/);
  const ref = await P.people.actions['grid-save'](w.make('#/contracts/people'), button('ref', JSON.stringify({ p1: 'p2' })));
  assert.equal(ref.ok, false, 'two people can not share a reference');
  // a field that is not one, nothing, a request that is not understood
  for (const [field, cells] of [['id', '{"p1":"x"}'], ['name', '{}'], ['name', '{"zz":"x"}'], ['name', JSON.stringify({ p1: 'x'.repeat(201) })]]) {
    assert.equal((await P.people.actions['grid-save'](w.make('#/contracts/people'), button(field, cells))).ok, false, field + cells);
  }
  const before = w.log.say.length;
  for (const cells of ['not json', '[]', '{"p1":5}', 'null', '"x"', '{"p1":null}']) {
    const bad2 = await P.people.actions['grid-save'](w.make('#/contracts/people'), button('name', cells));
    assert.equal(bad2.ok, false, cells);
  }
  assert.equal(w.log.say.length, before + 6);
  assert.deepEqual(w.log.say.at(-1), ['The request was not understood.', 'error']);
  // a viewer is refused by the service; nothing is changed
  const v = await H.shell(H.folder({ people: [person('p1', 'P1')] }), { who: 'v' });
  assert.equal((await P.people.actions['grid-save'](v.make('#/contracts/people'), button('name', '{"p1":"x"}'))).ok, false);
  assert.equal(v.repo.model.person.get('p1').name, '');
});

test('the example folder: People, Titles and every form draw for every role', () => {
  const m = M.build(files());
  assert.ok(m.people.length >= 3 && m.titles.length >= 2);
  for (const who of ['1', '2', '3', null]) {
    assert.equal(refs(peopleOf(m, { who })).length, who === '1' || who === '2' ? m.people.length : 0);
    titlesOf(m, { who });
    for (const p of m.people) s(P.personEdit.render(H.ctx(m, { who, hash: '#/contracts/people/' + p.id + '/edit' })));
    for (const t of m.titles) s(P.titleEdit.render(H.ctx(m, { who, hash: '#/contracts/titles/' + t.id + '/edit' })));
  }
});

// M9: a title the person has that is not in the folder is offered, chosen (STO-0040)
// @relation(STO-0040, scope=function)
test('person form: a title that is not in the folder is offered, chosen, as not found; none added otherwise', () => {
  const m = fold({ titles: [title('t1', 'Eng.')], people: [person('p1', 'PP', { title: 't9' }), person('p2', 'QQ', { title: 't1' })] });
  assert.match(s(P.personEdit.render(H.ctx(m, { hash: '#/contracts/people/p1/edit' }))), /<option value="t1">Eng\.<\/option>\n  <option value="t9" selected>t9 \(not found\)<\/option>\n<\/select>/);
  assert.doesNotMatch(s(P.personEdit.render(H.ctx(m, { hash: '#/contracts/people/p2/edit' }))), /not found/);
  assert.doesNotMatch(s(P.personNew.render(H.ctx(m, { hash: '#/contracts/people/new' }))), /not found/);
});
