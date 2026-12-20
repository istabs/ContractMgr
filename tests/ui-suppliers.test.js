// The Suppliers pages drawn from a context as the shell gives it (lookup_list.html, supplier_detail.html,
// _by_year.html, _price_chart.html, lookup_form.html), and their forms run against a folder in memory: none, one and
// many suppliers, a supplier with no contracts and with contracts in many years, names with HTML, names equal by
// case and accents, each role, a folder open for reading, a refused form, a refused delete, an unknown id.
// @relation(CTR-0008, scope=file)
// @relation(CTR-0023, scope=file)
// @relation(CTR-0024, scope=file)
// @relation(CTR-0029, scope=file)
// @relation(CTR-0030, scope=file)
// @relation(UI-0009, scope=file)
// @relation(UI-0010, scope=file)
// @relation(UI-0014, scope=file)
// @relation(STO-0007, scope=file)
// @relation(STO-0022, scope=file)
// @relation(SEC-0004, scope=file)
// @relation(UI-0023, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../app/js/model.js');
const io = require('../app/js/toml-io.js');
const R = require('../app/js/ui/router.js');
const W = require('../app/js/ui/who.js');
const E = require('../app/js/ui/errors.js');
const S = require('../app/js/ui/pages/suppliers.js');
const { Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');
const { files } = require('./example.js');

const HOSTILE = '<img src=x onerror=alert(1)>"\'&';
const toml = (s) => JSON.stringify(s); // a TOML basic string is a JSON string for these values
const ROLES = 'schema = 1\n[roles]\na = "admin"\ne = "editor"\nv = "viewer"\n';
const PEOPLE = 'schema = 1\n[[people]]\nid = "a"\nref = "ADM"\n[[people]]\nid = "e"\nref = "EDI"\n[[people]]\nid = "v"\nref = "VIE"\n';

function suppliersToml(list) {
  return 'schema = 1\n' + list.map(([id, name, group]) => '[[suppliers]]\nid = "' + id + '"\nname = ' + toml(name) + (group ? '\ngroup = ' + toml(group) : '') + '\n').join('');
}
function contractToml(o) {
  return 'schema = 1\n' + Object.entries(o).map(([k, v]) => k + ' = ' + (typeof v === 'boolean' ? v : /^(starts_on|ends_on|contract_date)$/.test(k) ? v : toml(v)) + '\n').join('');
}
// {path: text} -> the model
function model(texts) { return M.build(Object.entries(texts).map(([p, t]) => io.parseFile(p, t))); }
function folder(suppliers, contracts = {}, extra = {}) {
  const texts = Object.assign({ 'settings.toml': ROLES, 'people.toml': PEOPLE, 'suppliers.toml': suppliersToml(suppliers),
    'scopes.toml': 'schema = 1\n[[scopes]]\nid = "sc1"\nname = "DGA <b>"\n' }, extra);
  for (const [id, c] of Object.entries(contracts)) texts['contracts/' + id + '.toml'] = contractToml(c);
  return texts;
}

function ctx(m, opts = {}) {
  const actor = W.actor(m, opts.who === undefined ? 'a' : opts.who);
  return { model: m, route: R.parse(opts.hash || '#/contracts/suppliers'), actor, can: W.permissions(actor, !!opts.readOnly),
    readOnly: !!opts.readOnly, form: opts.form || null, today: () => opts.today || '2026-06-01' };
}
const s = (x) => String(x);
const ids = (out) => [...out.matchAll(/<td class="row-link"><a href="#\/contracts\/suppliers\/([^"]+)">/g)].map((x) => x[1]);

// ---- the list

test('list: no supplier says "Nothing here yet." and offers New supplier to editors only', () => {
  const m = model(folder([]));
  for (const who of ['a', 'e']) {
    const out = s(S.list.render(ctx(m, { who })));
    assert.match(out, /<h1>Suppliers<\/h1>/);
    assert.match(out, /<a class="button" href="#\/contracts\/suppliers\/new">New supplier<\/a>/);
    assert.match(out, /<p class="muted">Nothing here yet\.<\/p>/);
    assert.doesNotMatch(out, /<table|Clear sort/);
  }
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) assert.doesNotMatch(s(S.list.render(ctx(m, opts))), /New supplier/);
  assert.equal(S.list.title(ctx(m)), 'Suppliers');
  assert.deepEqual(S.rows(m), []);
});

test('list: one supplier, its group, the count of its contracts in every state, linked to the contracts list', () => {
  const m = model(folder([['s1', 'Acme', 'DGA']], {
    c1: { number: '1/2024', supplier: 's1' }, c2: { number: '', supplier: 's1' }, c3: { number: '2/2020', supplier: 's1', archived: true }
  }));
  assert.deepEqual(S.rows(m), [{ id: 's1', name: 'Acme', group: 'DGA', n_contracts: 3 }]);
  const out = s(S.list.render(ctx(m)));
  assert.match(out, /<td class="row-link"><a href="#\/contracts\/suppliers\/s1">Acme<\/a><\/td><td>DGA<\/td>/);
  assert.match(out, /<td class="num"><a href="#\/contracts\?state=all&amp;supplier=s1">3<\/a><\/td>/);
  assert.match(out, /<th scope="col" class="num">\s*<a class="sort" href="#\/contracts\/suppliers\?sort=contracts" title="Sort by contracts">Contracts<\/a>/);
  assert.doesNotMatch(out, /Clear sort/, 'no sort chosen, nothing to clear');
});

test('list: many suppliers in the default order (case and accents ignored), the id last; sorted by the headers', () => {
  const m = model(folder([['9', 'zebra', ''], ['10', 'Ábaco', 'X'], ['k2', 'ACME', 'b'], ['3', 'acme', 'a'], ['1', 'Acme', '']],
    { c1: { supplier: 'k2', number: '1' }, c2: { supplier: 'k2', number: '2' }, c3: { supplier: '9', number: '3' } }));
  // Ábaco, then the three Acme by id (numbers first, by value, then the others), then zebra
  assert.deepEqual(ids(s(S.list.render(ctx(m)))), ['10', '1', '3', 'k2', '9']);
  const byCount = s(S.list.render(ctx(m, { hash: '#/contracts/suppliers?sort=-contracts' })));
  assert.deepEqual(ids(byCount), ['k2', '9', '10', '1', '3']);
  assert.match(byCount, /<p class="muted"><a href="#\/contracts\/suppliers">Clear sort<\/a><\/p>/);
  // empty groups last in both directions
  assert.deepEqual(ids(s(S.list.render(ctx(m, { hash: '#/contracts/suppliers?sort=group' })))), ['3', 'k2', '10', '1', '9']);
  assert.deepEqual(ids(s(S.list.render(ctx(m, { hash: '#/contracts/suppliers?sort=-group' })))), ['10', 'k2', '3', '1', '9']);
  // two keys: the sort stays in every header's address
  const two = s(S.list.render(ctx(m, { hash: '#/contracts/suppliers?sort=-contracts,name' })));
  assert.match(two, /<sup>1<\/sup>/);
  assert.match(two, /href="#\/contracts\/suppliers\?sort=group%2C-contracts%2Cname"/);
  // an unknown key is ignored, as the original's parse_sort
  assert.deepEqual(ids(s(S.list.render(ctx(m, { hash: '#/contracts/suppliers?sort=bogus,__proto__' })))), ['10', '1', '3', 'k2', '9']);
});

test('list: an administrator gets Edit and Delete (disabled while contracts use it); an editor Edit; a viewer and a read-only folder nothing', () => {
  const m = model(folder([['s1', 'Used'], ['s2', 'Free']], { c1: { supplier: 's1', number: '1' } }));
  const admin = s(S.list.render(ctx(m, { who: 'a' })));
  assert.match(admin, /<a href="#\/contracts\/suppliers\/s1\/edit">Edit<\/a>/);
  assert.match(admin, /<form method="post" class="inline" data-form="delete" data-confirm="Delete Used\?"><input type="hidden" name="id" value="s1"><button type="submit" class="danger" disabled title="Used by contracts">Delete<\/button><\/form>/);
  assert.match(admin, /data-confirm="Delete Free\?"><input type="hidden" name="id" value="s2"><button type="submit" class="danger">Delete<\/button>/);
  const editor = s(S.list.render(ctx(m, { who: 'e' })));
  assert.match(editor, /Edit<\/a>/);
  assert.doesNotMatch(editor, /<form|Delete/);
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }, { who: 'e', readOnly: true }]) {
    const out = s(S.list.render(ctx(m, opts)));
    assert.doesNotMatch(out, /<form|Edit<|Delete|New supplier/, JSON.stringify(opts));
    // the name still opens the supplier, for every role (lookup_list.html)
    assert.match(out, /<td class="row-link"><a href="#\/contracts\/suppliers\/s1">Used<\/a>/);
    assert.match(out, /<th><\/th>/, 'the empty last column stays, as in the original');
  }
});

test('list: names and groups from the folder are text, never markup', () => {
  const m = model(folder([['s1', HOSTILE, HOSTILE]]));
  const out = s(S.list.render(ctx(m)));
  assert.doesNotMatch(out, /<img/);
  assert.match(out, /&lt;img src=x onerror=alert\(1\)&gt;&quot;&#39;&amp;<\/a><\/td><td>&lt;img/);
  assert.match(out, /data-confirm="Delete &lt;img src=x onerror=alert\(1\)&gt;&quot;&#39;&amp;\?"/);
});

// ---- the detail

test('detail: a supplier with no contracts: its name and group, "No contracts." and no chart; Edit for editors', () => {
  const m = model(folder([['s1', 'Acme', 'DSCI']]));
  const out = s(S.detail.render(ctx(m, { hash: '#/contracts/suppliers/s1', who: 'e' })));
  assert.match(out, /<p><a data-back href="#\/contracts\/suppliers">‹ Back<\/a><\/p>/);
  assert.match(out, /<h1>Acme<\/h1>\s*<a class="button" href="#\/contracts\/suppliers\/s1\/edit">Edit<\/a>/);
  assert.match(out, /<p class="muted">DSCI<\/p>/);
  assert.match(out, /<h2>Contracts won<\/h2>\s*<p class="muted">No contracts\.<\/p>/);
  assert.doesNotMatch(out, /<figure|<svg/);
  assert.equal(S.detail.title(ctx(m, { hash: '#/contracts/suppliers/s1' })), 'Acme');
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) {
    assert.doesNotMatch(s(S.detail.render(ctx(m, Object.assign({ hash: '#/contracts/suppliers/s1' }, opts)))), /Edit/);
  }
  const bare = model(folder([['s1', 'Acme']]));
  assert.doesNotMatch(s(S.detail.render(ctx(bare, { hash: '#/contracts/suppliers/s1' }))), /<p class="muted">(?!No contracts)/, 'no group, no line');
});

test('detail: contracts in many years, newest first, without date last; planned left out; archived marked; totals', () => {
  const long = 'x'.repeat(79) + 'yz';
  const m = model(folder([['s1', 'Acme']], {
    c1: { number: 'A/2024', supplier: 's1', value: '1000.00', starts_on: '2024-02-01', ends_on: '2024-12-31', aka: 'Short', scope: 'sc1' },
    c2: { number: 'B/2024', supplier: 's1', value: '500.50', starts_on: '2024-01-01', ends_on: '2025-12-31', description: long },
    c3: { number: 'C/2026', supplier: 's1', contract_date: '2026-03-01', archived: true },
    c4: { number: 'D/none', supplier: 's1', value: '10.00' },
    c5: { number: '', supplier: 's1', value: '99.00', starts_on: '2025-01-01' },
    c6: { number: 'CTR-2025-001', supplier: 's1', value: '99.00', starts_on: '2025-01-01' },
    c7: { number: 'E/other', supplier: 'zz', value: '5.00', starts_on: '2025-01-01' }
  }, { 'suppliers.toml': suppliersToml([['s1', 'Acme'], ['zz', 'Other']]) }));
  const d = S.detailData(m, 's1', '2026-06-01');
  assert.deepEqual(d.won.groups.map((g) => [g.year, g.rows.map((c) => c.id), g.total]), [[2026, ['c3'], 0], [2024, ['c2', 'c1'], 150050], [null, ['c4'], 1000]]);
  assert.equal(d.won.count, 4);
  assert.equal(d.won.total, 151050);
  const out = s(S.detail.render(ctx(m, { hash: '#/contracts/suppliers/s1', today: '2024-06-01' })));
  const heads = [...out.matchAll(/<tr class="year-head"><th colspan="5">([^<]+)<\/th><\/tr>/g)].map((x) => x[1]);
  assert.deepEqual(heads, ['2026', '2024', 'No date']);
  assert.match(out, /<a href="#\/contracts\/c3">C\/2026<\/a> <span class="badge archived">archived<\/span>/);
  assert.doesNotMatch(out, /CTR-2025-001|E\/other|badge planned/);
  assert.match(out, /<td>Short<\/td>\s*<td>DGA &lt;b&gt;<\/td>/);
  assert.match(out, new RegExp('<td>' + 'x'.repeat(79) + '…</td>\\s*<td>—</td>'), 'the description cut at 80 characters, no scope');
  assert.match(out, /<td class="num">—<\/td>\s*<td class="nowrap">… → …<\/td>/, 'no value, no dates');
  assert.match(out, /<td class="nowrap">2024-01-01 → 2025-12-31<\/td>/);
  assert.match(out, /<td colspan="3">Total 2024<\/td><td class="num">1\.500,50\u00a0€<\/td>/);
  assert.match(out, /<td colspan="3">Total without date<\/td><td class="num">10,00\u00a0€<\/td>/);
  assert.match(out, /<td colspan="3">Total · 4 contracts<\/td><td class="num">1\.510,50\u00a0€<\/td>/);
  // the chart: one step per contract with a value and a whole term, linked to the contract
  assert.match(out, /<figure class="sp">/);
  assert.deepEqual([...out.matchAll(/<a class="sp-step" href="#\/contracts\/([^"]+)">/g)].map((x) => x[1]), ['c2', 'c1']);
  assert.match(out, /the red line adds the contracts in force together/);
  assert.match(out, /<line class="sp-today" /);
  const one = model(folder([['s1', 'Acme']], { c1: { number: 'A', supplier: 's1', value: '1.00', starts_on: '2024-01-01', ends_on: '2024-12-31' } }));
  const single = s(S.detail.render(ctx(one, { hash: '#/contracts/suppliers/s1' })));
  assert.match(single, /Total · 1 contract<\/td>/);
  assert.doesNotMatch(single, /red line|class="sp-sum"|sp-sum-hit/);
});

test('detail: values from the folder are text in the page and in the chart', () => {
  const m = model(folder([['s1', HOSTILE, HOSTILE]], {
    c1: { number: HOSTILE, supplier: 's1', value: '100.00', starts_on: '2024-01-01', ends_on: '2024-12-31', aka: HOSTILE }
  }));
  const out = s(S.detail.render(ctx(m, { hash: '#/contracts/suppliers/s1' })));
  assert.doesNotMatch(out, /<img/);
  assert.match(out, /<h1>&lt;img src=x onerror=alert\(1\)&gt;&quot;&#39;&amp;<\/h1>/);
  assert.match(out, /<title>Contract &lt;img src=x onerror=alert\(1\)&gt;&quot;&#39;&amp;\n&lt;img/);
});

test('detail and edit: an id that is no supplier is the original\'s 404', () => {
  const m = model(folder([['s1', 'Acme']]));
  for (const page of [S.detail, S.edit]) {
    const c = ctx(m, { hash: '#/contracts/suppliers/nope' + (page === S.edit ? '/edit' : '') });
    assert.match(s(page.render(c)), /<h1>Not Found<\/h1>/);
    assert.equal(page.title(c), 'Not Found');
  }
  assert.equal(S.detailData(m, 'nope'), null);
  assert.equal(S.detailData(m, null), null);
  assert.equal(S.detailData(m, '__proto__'), null);
});

// ---- the form

test('form: New supplier and Edit <name>, the original\'s fields; Delete beside Save for administrators on an existing one', () => {
  const m = model(folder([['s1', 'Acme', 'DGA']]));
  const fresh = s(S.create.render(ctx(m, { hash: '#/contracts/suppliers/new', who: 'a' })));
  assert.match(fresh, /<p><a data-back href="#\/contracts\/suppliers">‹ Back<\/a><\/p>\s*<h1>New supplier<\/h1>/);
  assert.match(fresh, /<form method="post" class="stack narrow" id="record-form" data-form="supplier">/);
  assert.match(fresh, /<label for="id_name">Name<\/label><input type="text" name="name" value="" maxlength="200" required id="id_name">/);
  assert.match(fresh, /<label for="id_group">Group<\/label><input type="text" name="group" value="" maxlength="100" id="id_group">/);
  assert.match(fresh, /<button type="submit" form="record-form">Save<\/button>/);
  assert.doesNotMatch(fresh, /Delete|<small>/, 'no Delete on a new record; lookup_form.html shows no help text');
  const edit = s(S.edit.render(ctx(m, { hash: '#/contracts/suppliers/s1/edit', who: 'a' })));
  assert.match(edit, /<h1>Edit Acme<\/h1>/);
  assert.match(edit, /name="name" value="Acme"/);
  assert.match(edit, /name="group" value="DGA"/);
  assert.match(edit, /<form id="record-delete-form" method="post" data-form="delete" data-confirm="Delete this record\?"><\/form>/);
  assert.equal(S.edit.title(ctx(m, { hash: '#/contracts/suppliers/s1/edit' })), 'Edit Acme');
  assert.equal(S.create.title(ctx(m, { hash: '#/contracts/suppliers/new' })), 'New supplier');
  assert.doesNotMatch(s(S.edit.render(ctx(m, { hash: '#/contracts/suppliers/s1/edit', who: 'e' }))), /Delete/);
});

test('form: a viewer, nobody and a read-only folder get the original\'s 403', () => {
  const m = model(folder([['s1', 'Acme']]));
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) {
    for (const [page, hash] of [[S.create, '#/contracts/suppliers/new'], [S.edit, '#/contracts/suppliers/s1/edit'], [S.edit, '#/contracts/suppliers/nope/edit']]) {
      const c = ctx(m, Object.assign({ hash }, opts));
      const out = s(page.render(c));
      assert.match(out, /<h1>403 Forbidden<\/h1>/);
      assert.doesNotMatch(out, /<form/);
      assert.equal(page.title(c), '403 Forbidden');
    }
  }
});

test('form: a refused form is drawn again with what was typed and the message under its field', () => {
  const m = model(folder([['s1', 'Acme']]));
  const form = { name: 'supplier', values: { name: HOSTILE, group: 'g' }, errors: { name: ["There is already a supplier called 'Acme'."] } };
  const out = s(S.edit.render(ctx(m, { hash: '#/contracts/suppliers/s1/edit', form })));
  assert.match(out, /<p class="field has-error">\s*<label for="id_name">Name<\/label><input type="text" name="name" value="&lt;img src=x onerror=alert\(1\)&gt;&quot;&#39;&amp;"/);
  assert.match(out, /<span class="field-error">There is already a supplier called &#39;Acme&#39;\.<\/span>/);
  assert.match(out, /name="group" value="g"/);
  // a form state of another form is not this one's
  assert.match(s(S.edit.render(ctx(m, { hash: '#/contracts/suppliers/s1/edit', form: Object.assign({}, form, { name: 'other' }) }))), /value="Acme"/);
});

// ---- the forms run: the services through ctx.run, as the shell runs them

async function shell(texts, opts = {}) {
  let t = Date.UTC(2026, 0, 1);
  const repo = new Repo(new MemoryStorage(texts), { now: () => (t += 1000) });
  await repo.load();
  const log = { done: [], messages: [], form: null };
  const make = (hash) => {
    const c = ctx(repo.model, Object.assign({ hash }, opts));
    return Object.assign(c, {
      repo,
      // as main.js: the result, true for none, false when refused, the refusal shown as errors.describe decides
      run: async (fn, o = {}) => {
        try { const r = await fn(repo); return r === undefined ? true : r; } catch (e) {
          const d = E.describe(e, repo.model);
          if (d.show === 'form' && o.form) log.form = { name: o.form, values: o.values, errors: d.errors }; else log.messages.push(d);
          return false;
        }
      },
      done: (text, hash) => log.done.push([text, hash]),
      backTo: (h) => (h === '#/contracts/suppliers' ? '#/contracts/suppliers?sort=-name' : h)
    });
  };
  return { repo, log, make };
}

test('save: a new supplier, then the list as it was left, with the original\'s message', async () => {
  const { repo, log, make } = await shell(folder([['s1', 'Acme']]));
  await S.create.forms.supplier(make('#/contracts/suppliers/new'), { name: '  New   Co ', group: 'DSCI' });
  assert.deepEqual(log.done, [["Saved 'New Co'.", '#/contracts/suppliers?sort=-name']]);
  assert.ok(repo.model.suppliers.some((x) => x.name === 'New Co' && x.group === 'DSCI'));
  await S.edit.forms.supplier(make('#/contracts/suppliers/s1/edit'), { name: 'Acme Two', group: '' });
  assert.equal(repo.model.supplier.get('s1').name, 'Acme Two');
  assert.deepEqual(log.done[1], ["Saved 'Acme Two'.", '#/contracts/suppliers?sort=-name']);
});

test('save: a name taken by case, blanks or accents written another way, or empty, is refused under its field', async () => {
  const { repo, log, make } = await shell(folder([['s1', 'Formação'], ['s2', 'Other']]));
  for (const name of ['FORMAÇÃO', ' formação ', 'Formação'.normalize('NFD'), '   ', '']) {
    log.form = null;
    await S.edit.forms.supplier(make('#/contracts/suppliers/s2/edit'), { name, group: '' });
    assert.ok(log.form && log.form.errors.name, JSON.stringify(name));
    assert.equal(log.form.name, 'supplier');
    assert.deepEqual(log.form.values, { name, group: '' });
  }
  assert.deepEqual(log.done, []);
  assert.equal(repo.model.supplier.get('s2').name, 'Other');
  log.form = null;
  await S.create.forms.supplier(make('#/contracts/suppliers/new'), { name: 'x'.repeat(201), group: 'y'.repeat(101) });
  assert.deepEqual(Object.keys(log.form.errors).sort(), ['group', 'name']);
});

test('save: a viewer is refused by the service, as a message', async () => {
  const { log, make } = await shell(folder([['s1', 'Acme']]), { who: 'v' });
  await S.create.forms.supplier(make('#/contracts/suppliers/new'), { name: 'New' });
  assert.equal(log.done.length, 0);
  assert.equal(log.messages.length, 1);
  assert.equal(log.messages[0].show, 'message');
});

test('delete: refused while contracts use it, naming them as links; accepted for an unused one', async () => {
  const { repo, log, make } = await shell(folder([['s1', 'Acme'], ['s2', 'Free']], { c1: { number: '1/2024', supplier: 's1' } }));
  await S.list.forms.delete(make('#/contracts/suppliers'), { id: 's1' });
  assert.equal(log.done.length, 0);
  assert.match(log.messages[0].text, /'Acme' is used by 1 contract, so it can't be deleted\./);
  assert.deepEqual(log.messages[0].links, [{ href: '#/contracts/c1/edit', label: 'Contract 1/2024' }]);
  assert.ok(repo.model.supplier.has('s1'));
  // from the list: the same view drawn again; from the edit page: the list as it was left
  await S.list.forms.delete(make('#/contracts/suppliers'), { id: 's2' });
  assert.deepEqual(log.done, [["Deleted 'Free'.", null]]);
  assert.ok(!repo.model.supplier.has('s2'));
  const again = await shell(folder([['s1', 'Acme'], ['s2', 'Free']]));
  await S.edit.forms.delete(again.make('#/contracts/suppliers/s2/edit'), {});
  assert.deepEqual(again.log.done, [["Deleted 'Free'.", '#/contracts/suppliers?sort=-name']]);
});

test('delete: an editor is refused; a supplier gone meanwhile is NotFound; a contract file that can\'t be read refuses with its name', async () => {
  const editor = await shell(folder([['s2', 'Free']]), { who: 'e' });
  await S.list.forms.delete(editor.make('#/contracts/suppliers'), { id: 's2' });
  assert.equal(editor.log.done.length, 0);
  assert.ok(editor.repo.model.supplier.has('s2'));
  const gone = await shell(folder([['s2', 'Free']]));
  await S.list.forms.delete(gone.make('#/contracts/suppliers'), { id: 'nope' });
  assert.match(gone.log.messages[0].text, /no longer exists/);
  const unread = await shell(Object.assign(folder([['s2', 'Free']]), { 'contracts/c9.toml': 'bad =' }));
  await S.list.forms.delete(unread.make('#/contracts/suppliers'), { id: 's2' });
  assert.equal(unread.log.done.length, 0);
  assert.match(unread.log.messages[0].text, /contracts\/c9\.toml/);
  assert.ok(unread.repo.model.supplier.has('s2'));
});

// ---- the example folder, as the demonstration shows it

test('the example folder: every supplier has a page; the list, detail and form draw for every role', () => {
  const m = M.build(files());
  assert.ok(m.suppliers.length >= 3);
  for (const who of ['1', '2', '3', null]) {
    assert.equal(ids(s(S.list.render(ctx(m, { who })))).length, m.suppliers.length);
    for (const x of m.suppliers) {
      const out = s(S.detail.render(ctx(m, { who, hash: '#/contracts/suppliers/' + x.id })));
      assert.match(out, /<h2>Contracts won<\/h2>/);
      s(S.edit.render(ctx(m, { who, hash: '#/contracts/suppliers/' + x.id + '/edit' })));
    }
  }
});
