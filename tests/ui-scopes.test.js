// The scope pages drawn from a context as the shell gives it (tree.html, _tree.html, _move_options.html, detail.html)
// and their forms and actions run against a folder in memory: no scope, one, a deep chain, many; names with HTML; each
// role and a folder open for reading; what is collapsed; the choices of Move; the page of a scope (contracts of it and
// of its sub-scopes, ids that merely start the same, an end date inherited); every refusal of the services.
// @relation(SCP-0001, scope=file)
// @relation(SCP-0002, scope=file)
// @relation(SCP-0004, scope=file)
// @relation(SCP-0005, scope=file)
// @relation(SCP-0009, scope=file)
// @relation(SCP-0010, scope=file)
// @relation(SCP-0013, scope=file)
// @relation(SCP-0015, scope=file)
// @relation(SCP-0016, scope=file)
// @relation(STO-0007, scope=file)
// @relation(STO-0022, scope=file)
// @relation(SEC-0004, scope=file)
// @relation(STO-0043, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const P = require('../app/js/ui/pages/scopes.js');
const M = require('../app/js/model.js');
const { files } = require('./example.js');

const s = (x) => String(x);
const rx = (t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const sc = (id, name, parent, extra = {}) => Object.assign({ id, name, parent }, extra);
const mem = () => { const m = {}; return { get: (k) => m[k] || [], set: (k, v) => { m[k] = v; }, data: m }; };
const names = (out) => [...out.matchAll(/<li class="node scope-node" data-id="([^"]+)"/g)].map((x) => x[1]);
const tree = (m, opts) => s(P.tree.render(H.ctx(m, Object.assign({ hash: '#/scopes' }, opts))));
test.beforeEach(() => P.setStore(mem()));

// ---- the tree

test('tree: no scope says "No scopes yet." and shows the controls to administrators only', () => {
  const m = H.model(H.folder());
  const admin = tree(m);
  assert.match(admin, /<h1>Scopes<\/h1>/);
  assert.match(admin, /<form method="post" data-form="create" class="row">\s*<input name="name" required maxlength="200" placeholder="New top-level scope" aria-label="New top-level scope">/);
  assert.match(admin, /<button type="button" data-action="collapse-all">Collapse all<\/button>/);
  assert.match(admin, /<button type="submit" class="undo" disabled title="Nothing to undo">↶ Undo<\/button>/);
  assert.match(admin, /data-drop-root>Drop here to make top-level/);
  assert.match(admin, /<p class="muted">No scopes yet\.<\/p>/);
  assert.doesNotMatch(admin, /<ul class="tree">/);
  for (const opts of [{ who: 'e' }, { who: 'v' }, { who: null }, { who: 'a', readOnly: true }]) {
    const out = tree(m, opts);
    assert.doesNotMatch(out, /<form|tree-tools|drop-root|data-selection-info/, JSON.stringify(opts));
    assert.match(out, /Collapse all/, 'collapsing is for everyone');
    assert.match(out, /No scopes yet/);
  }
  assert.equal(P.tree.title(), 'Scopes');
});

test('tree: one scope, a chain of levels and many siblings, in the order of the tree with their paths and depths', () => {
  const one = H.model(H.folder({ scopes: [sc('1', 'DGA')] }));
  const out = tree(one);
  assert.deepEqual(names(out), ['1']);
  assert.match(out, /<li class="node scope-node" data-id="1" data-path="\/1\/" data-has-children="false" style="--depth: 0">/);
  assert.match(out, /<span class="toggle-spacer"><\/span>/);
  assert.match(out, /<span class="name"><a href="#\/scopes\/1" draggable="false">DGA<\/a><\/span>/);
  assert.doesNotMatch(out, /class="count"|class="dates"/);
  // a chain of 6 levels
  const chain = H.model(H.folder({ scopes: [1, 2, 3, 4, 5, 6].map((i) => sc(String(i), 'L' + i, i > 1 ? String(i - 1) : undefined)) }));
  const deep = tree(chain);
  assert.deepEqual(names(deep), ['1', '2', '3', '4', '5', '6']);
  assert.match(deep, /data-id="6" data-path="\/1\/2\/3\/4\/5\/6\/" data-has-children="false" style="--depth: 5"/);
  assert.match(deep, /<span class="count" title="Direct sub-scopes">1<\/span>/);
  // many siblings: names ignoring case and accents, the id last
  const many = H.model(H.folder({ scopes: [sc('9', 'zebra'), sc('10', 'Ábaco'), sc('3', 'acme'), sc('1', 'Acme'), sc('2', 'Acme')] }));
  assert.deepEqual(names(tree(many)), ['10', '3', '1', '2', '9']);
});

test('tree: dates as the original writes them, counts of sub-scopes, and a name with HTML is text', () => {
  const m = H.model(H.folder({ scopes: [sc('1', H.HOSTILE, undefined, { started: '2020-01-01' }), sc('2', 'B', '1', { started: '2021-02-03', ended: '2022-04-05' }), sc('3', 'C', undefined, { ended: '2023-01-01' })] }));
  const out = tree(m);
  assert.doesNotMatch(out, /<img/);
  assert.match(out, rx('<a href="#/scopes/1" draggable="false">' + H.ESCAPED + '</a>'));
  assert.match(out, rx('aria-label="Select ' + H.ESCAPED + '"'));
  assert.match(out, /<span class="dates">2020-01-01<\/span>/);
  assert.match(out, /<span class="dates">2021-02-03 → 2022-04-05<\/span>/);
  assert.match(out, /<span class="dates">… → 2023-01-01<\/span>/);
  assert.match(out, rx('data-confirm="Delete \'' + H.ESCAPED + '\'?"'));
  assert.match(out, rx('<input name="name" required maxlength="200" value="' + H.ESCAPED + '" aria-label="New name">'));
});

test('tree: each row of an administrator has Add, Rename, Dates, Move and Delete (disabled with sub-scopes)', () => {
  const m = H.model(H.folder({ scopes: [sc('1', 'G', undefined, { started: '2020-01-01' }), sc('2', 'Leaf', '1')] }));
  const out = tree(m);
  for (const f of ['add', 'rename', 'dates', 'move', 'delete']) assert.equal((out.match(new RegExp('data-form="' + f + '"', 'g')) || []).length, 2, f);
  assert.match(out, /<input type="date" name="started" value="2020-01-01" aria-label="Start date">/);
  assert.match(out, /<details data-move-for="1">/);
  assert.match(out, /<select name="parent" aria-label="Move under"><option value="">Loading…<\/option><\/select>/);
  assert.match(out, /<button type="submit" class="danger" disabled title="Only empty scopes can be deleted">Delete<\/button>/);
  assert.match(out, /<button type="submit" class="danger">Delete<\/button>/);
  assert.match(out, /<input type="checkbox" class="select" aria-label="Select G"><span class="drag-handle" draggable="true"/);
  assert.match(out, /<button type="button" id="drop-move" data-action="move-dropped" hidden/);
  // the others see the tree as text with links
  for (const opts of [{ who: 'e' }, { who: 'v' }, { who: 'a', readOnly: true }]) {
    const read = tree(m, opts);
    assert.doesNotMatch(read, /data-form=|class="select"|drag-handle|class="actions"|drop-move/, JSON.stringify(opts));
    assert.match(read, /<a href="#\/scopes\/2" draggable="false">Leaf<\/a>/);
  }
});

test('undo: its label names the last move of the person acting; the others have none', async () => {
  const w = await H.shell(H.folder({ scopes: [sc('1', 'A'), sc('2', 'B')] }));
  assert.match(tree(w.repo.model), /class="undo" disabled/);
  await require('../app/js/services/scopes.js').move_scope(w.repo, { person: 'a', role: 'admin' }, '2', '1');
  const out = tree(w.repo.model);
  assert.match(out, /<button type="submit" class="undo">↶ Undo: moved &#39;B&#39; into &#39;A&#39;<\/button>/);
  assert.doesNotMatch(tree(w.repo.model, { who: 'e' }), /Undo/);
  assert.equal(P.treeData(w.repo.model, { person: 'e', role: 'admin' }).undo, null, 'the moves of another person are not offered');
});

// ---- collapsing

test('fold: the ids collapsed hide every row below them, are kept per folder, and ids that are gone are ignored', () => {
  const m = H.model(H.folder({ scopes: [sc('1', 'A'), sc('2', 'B', '1'), sc('3', 'C', '2'), sc('4', 'D'), sc('5', 'E', '4')] }));
  const rows = P.treeData(m, null).rows;
  assert.deepEqual(P.foldView(rows, new Set()).map((v) => v.hidden), [false, false, false, false, false]);
  assert.deepEqual(P.foldView(rows, new Set(['1'])).map((v) => v.hidden), [false, true, true, false, false]);
  assert.deepEqual(P.foldView(rows, new Set(['2'])).map((v) => v.hidden), [false, false, true, false, false]);
  // a leaf, an unknown id: nothing collapses (prune)
  assert.deepEqual(P.foldView(rows, new Set(['3', 'zzz'])).map((v) => [v.hidden, v.collapsed]), [[false, false], [false, false], [false, false], [false, false], [false, false]]);
  const store = mem();
  P.setStore(store);
  store.set('scopeTree:test', ['4']);
  const out = tree(m);
  assert.match(out, /data-id="4"[^>]*>\s*<input[^>]*><span class="drag-handle"[^>]*>⠿<\/span>\s*<button type="button" class="toggle" data-action="toggle" data-id="4" aria-expanded="false" aria-label="Sub-scopes of D">▸<\/button>/);
  assert.match(out, /data-id="5"[^>]*style="--depth: 1" hidden>/);
  assert.doesNotMatch(out, /data-id="2"[^>]* hidden>/);
  // another folder keeps its own
  assert.doesNotMatch(tree(m, { folder: 'other' }), /aria-expanded="false"/);
  // two folders of the same name are two folders: the key is the shell's key of the folder, as "Who am I?" (M9, uat-a F1)
  store.set('scopeTree:folder:A1', ['4']);
  assert.match(tree(m, { folder: 'data', folderKey: 'folder:A1' }), /aria-expanded="false"/);
  assert.doesNotMatch(tree(m, { folder: 'data', folderKey: 'folder:B2' }), /aria-expanded="false"/, 'another folder called data');
  assert.doesNotMatch(tree(m, { folder: 'data', folderKey: 'files:data' }), /aria-expanded="false"/, 'the same name opened read-only');
  assert.doesNotMatch(tree(m, { folder: 'data', folderKey: 'demo' }), /aria-expanded="false"/);
  assert.equal(store.get('scopeTree:data').length, 0, 'never under the name');
  // a store with junk (not a list, numbers) is as empty
  for (const junk of ['x', 7, [1, null, {}], null]) { store.set('scopeTree:test', junk); assert.doesNotMatch(tree(m), /class="node scope-node"[^>]* hidden>/); }
  // collapsing is the view of anyone: a viewer's tree hides rows too
  store.set('scopeTree:test', ['1']);
  assert.match(tree(m, { who: 'v' }), /data-id="2"[^>]*hidden>/);
});

test('fold: the actions toggle, collapse all and expand all keep the set in the store', () => {
  const m = H.model(H.folder({ scopes: [sc('1', 'A'), sc('2', 'B', '1'), sc('3', 'C'), sc('4', 'D', '3'), sc('5', 'leaf')] }));
  const store = mem();
  P.setStore(store);
  const c = H.ctx(m, { hash: '#/scopes' });
  const el = (id) => ({ getAttribute: () => id });
  P.tree.actions.toggle(c, el('1'));
  assert.deepEqual(store.data['scopeTree:test'], ['1']);
  P.tree.actions.toggle(c, el('3'));
  assert.deepEqual(store.data['scopeTree:test'].sort(), ['1', '3']);
  P.tree.actions.toggle(c, el('1'));
  assert.deepEqual(store.data['scopeTree:test'], ['3']);
  P.tree.actions['collapse-all'](c);
  assert.deepEqual(store.data['scopeTree:test'].sort(), ['1', '3'], 'only scopes with sub-scopes');
  P.tree.actions['expand-all'](c);
  assert.deepEqual(store.data['scopeTree:test'], []);
  P.tree.actions.toggle(c, el('5')); // a leaf can't be collapsed
  assert.deepEqual(store.data['scopeTree:test'], []);
  P.tree.actions.toggle(c, el('nope'));
  assert.deepEqual(store.data['scopeTree:test'], []);
});

// ---- the choices of Move

test('move options: every scope but itself and what is under it, indented, the current parent selected', () => {
  const m = H.model(H.folder({ scopes: [sc('1', 'DGA'), sc('2', 'Apps', '1'), sc('3', 'Adobe', '2'), sc('4', 'DSCI'), sc('5', H.HOSTILE, '4')] }));
  const out = s(P.moveOptions(m, '2'));
  assert.match(out, /<option value="">— top level —<\/option>/);
  assert.match(out, /<option value="1" selected>DGA<\/option>/);
  assert.doesNotMatch(out, /value="2"|value="3"/, 'not itself, not its sub-scopes');
  assert.match(out, rx('<option value="5">\u00a0\u00a0' + H.ESCAPED + '</option>'));
  assert.match(s(P.moveOptions(m, '3')), /<option value="2" selected>\u00a0\u00a0Apps<\/option>/);
  assert.match(s(P.moveOptions(m, '1')), /<option value="" selected>— top level —<\/option>/);
  assert.equal(s(P.moveOptions(m, 'nope')), '');
  assert.equal(s(P.moveOptions(m, '__proto__')), '');
});

// ---- the page of a scope

const contract = (o) => Object.entries(o).map(([k, v]) => k + ' = ' + (typeof v === 'boolean' || /_on$|_date$/.test(k) ? v : H.toml(v))).join('\n') + '\n';

test('detail: no contracts, a leaf: its location, "No contracts." and no chart', () => {
  const m = H.model(H.folder({ scopes: [sc('1', 'DGA'), sc('2', 'Apps', '1')] }));
  const out = s(P.detail.render(H.ctx(m, { hash: '#/scopes/2', who: 'v' })));
  assert.match(out, /<p><a data-back href="#\/scopes">‹ Back<\/a><\/p>\s*<h1>Apps<\/h1>\s*<p class="muted">\/DGA\/Apps<\/p>/);
  assert.match(out, /<h2>Contracts<\/h2>\s*<p class="muted">No contracts\.<\/p>/);
  assert.doesNotMatch(out, /<figure|<svg|in this scope and its sub-scopes/);
  assert.equal(P.detail.title(H.ctx(m, { hash: '#/scopes/2' })), 'Apps');
});

test('detail: a scope with sub-scopes counts theirs, with the Scope and Supplier columns; ids that start the same are not included', () => {
  const m = H.model(H.folder({
    scopes: [sc('1', 'DGA'), sc('2', 'Apps', '1'), sc('10', 'Other')], suppliers: [{ id: 's1', name: H.HOSTILE }],
    contracts: {
      c1: contract({ number: '1/2024', scope: '2', supplier: 's1', value: '100.00', starts_on: '2024-01-01', ends_on: '2024-12-31' }),
      c2: contract({ number: '2/2023', scope: '1', value: '50.00', starts_on: '2023-01-01', ends_on: '2023-12-31' }),
      c3: contract({ number: '3/2024', scope: '10', value: '999.00', starts_on: '2024-01-01', ends_on: '2024-12-31' }),
      c4: contract({ number: '', scope: '2', aka: '<b>x</b>' })
    }
  }));
  const out = s(P.detail.render(H.ctx(m, { hash: '#/scopes/1' })));
  assert.match(out, /<h2>Contracts in this scope and its sub-scopes<\/h2>/);
  assert.match(out, /<th>Number<\/th><th>Description<\/th><th>Scope<\/th><th>Supplier<\/th><th class="num">Value<\/th><th>Period<\/th>/);
  assert.match(out, /Total · 3 contracts/);
  assert.doesNotMatch(out, /3\/2024|999/);
  assert.match(out, /<th colspan="6">2024<\/th>/);
  assert.match(out, /<td colspan="4">Total 2024<\/td>/);
  assert.match(out, /— \(planned\)/);
  assert.match(out, /<span class="badge planned">planned<\/span>/);
  assert.doesNotMatch(out, /<img|<b>x/);
  assert.match(out, rx('<td>' + H.ESCAPED + '</td>'));
  // the leaf has no Scope column, and 5 columns
  const leaf = s(P.detail.render(H.ctx(m, { hash: '#/scopes/2' })));
  assert.doesNotMatch(leaf, /<th>Scope<\/th>/);
  assert.match(leaf, /<th colspan="5">2024<\/th>/);
  assert.match(leaf, /<h2>Contracts<\/h2>/);
  const d = P.detailData(m, '1', '2026-06-01');
  assert.deepEqual([d.hasChildren, d.lead, d.cols, d.won.count], [true, 4, 6, 3]);
  assert.equal(P.detailData(m, '10', null).won.count, 1);
});

test('detail: the end of the chart is the scope\'s own end date, else that of the nearest group above it', () => {
  const m = H.model(H.folder({ scopes: [sc('1', 'G', undefined, { ended: '2030-06-30' }), sc('2', 'M', '1'), sc('3', 'L', '2'), sc('4', 'Own', '2', { ended: '2027-01-31' }), sc('5', 'None')] }));
  assert.equal(P.endOf(m, m.scope.get('3')), '2030-06-30');
  assert.equal(P.endOf(m, m.scope.get('4')), '2027-01-31');
  assert.equal(P.endOf(m, m.scope.get('1')), '2030-06-30');
  assert.equal(P.endOf(m, m.scope.get('5')), null);
  const c = H.model(H.folder({ scopes: [sc('1', 'G', undefined, { ended: '2026-12-31' })], contracts: { c1: contract({ number: '1/2024', scope: '1', value: '120.00', starts_on: '2026-01-01', ends_on: '2027-12-31' }) } }));
  assert.match(s(P.detail.render(H.ctx(c, { hash: '#/scopes/1' }))), /<line class="sp-ended"/);
});

// M9 (reqs F2): the tooltip of a step names the supplier, as on a supplier's page and in the original
// (price_chart.build: c.supplier.name if c.supplier_id else ""); none, or one that is no record: no line
// @relation(SCP-0015, scope=function)
// @relation(CTR-0030, scope=function)
test('detail: the price chart names the supplier of each contract in its tooltip', () => {
  const m = H.model(H.folder({ scopes: [sc('1', 'Apps')], suppliers: [{ id: 's1', name: 'Acme <b>Lda</b>' }],
    contracts: { c1: contract({ number: '1/2024', scope: '1', supplier: 's1', value: '1200.00', starts_on: '2024-01-01', ends_on: '2024-12-31' }),
      c2: contract({ number: '2/2025', scope: '1', value: '1200.00', starts_on: '2025-01-01', ends_on: '2025-12-31' }),
      c3: contract({ number: '3/2026', scope: '1', supplier: 'gone', value: '1200.00', starts_on: '2026-01-01', ends_on: '2026-12-31' }) } }));
  const titles = (out) => [...s(out).matchAll(/<a class="sp-step"[^>]*>\s*<title>([^<]*)<\/title>/g)].map((x) => x[1]);
  const t = titles(P.detail.render(H.ctx(m, { hash: '#/scopes/1', today: '2024-06-01' })));
  assert.equal(t.length, 3);
  assert.match(t[0], /^Contract 1\/2024\nAcme &lt;b&gt;Lda&lt;\/b&gt;\n2024-01-01 → 2024-12-31/);
  assert.match(t[1], /^Contract 2\/2025\n2025-01-01/, 'no supplier: no line');
  assert.match(t[2], /^Contract 3\/2026\n2026-01-01/, 'a supplier that is no record: no line');
});

test('detail: an id that is no scope is Not Found, for every role', () => {
  const m = H.model(H.folder({ scopes: [sc('1', 'DGA')] }));
  for (const id of ['nope', '__proto__', 'constructor', '']) {
    const c = H.ctx(m, { hash: '#/scopes/x', who: 'v' });
    c.route.params = { id };
    assert.match(s(P.detail.render(c)), /<h1>Not Found<\/h1>/);
    assert.equal(P.detail.title(c), 'Not Found');
  }
  assert.equal(P.detailData(m, null), null);
});

// ---- the forms and actions, run

const ADMIN = { who: 'a' };
async function ready(scopes, opts = {}) { return H.shell(H.folder(Object.assign({ scopes }, opts.folder || {})), opts.shell || ADMIN); }
const scopeNames = (repo) => repo.model.scopes.map((x) => x.name).sort();

test('create: a top-level scope and one under a parent (which is opened); the name cleaned; the original\'s message', async () => {
  const store = mem();
  P.setStore(store);
  const w = await ready([sc('1', 'DGA')]);
  await P.tree.forms.create(w.make('#/scopes'), { name: '  New   Top ' });
  assert.deepEqual(w.log.done, [["Created 'New Top'.", null]]);
  store.set('scopeTree:test', ['1']);
  await P.tree.forms.add(w.make('#/scopes'), { parent: '1', name: 'Sub' });
  assert.deepEqual(w.log.done[1], ["Created 'Sub'.", null]);
  assert.deepEqual(store.data['scopeTree:test'], [], 'adding under a collapsed scope opens it');
  assert.equal(w.repo.model.scopes.find((x) => x.name === 'Sub').parent, '1');
  assert.deepEqual(scopeNames(w.repo), ['DGA', 'New Top', 'Sub']);
});

test('create: refused for an empty name, a name taken (case, blanks, accents), a missing parent, too long, too deep, and by role; the tree is drawn again', async () => {
  const w = await ready([sc('1', 'Formação'), sc('2', 'X', '1')]);
  const bad = [[{ name: '' }, /can't be empty/], [{ name: '   ' }, /can't be empty/], [{ name: 'FORMAÇÃO' }, /There is already a scope called 'FORMAÇÃO' there/],
    [{ name: 'Formação'.normalize('NFD') }, /There is already/], [{ name: ' x ', parent: '1' }, /There is already/], [{ name: 'Y', parent: 'nope' }, /no longer exists/],
    [{ name: 'x'.repeat(201) }, /longer than 200/], [{ name: 'Y', parent: '__proto__' }, /no longer exists/]];
  for (const [values, message] of bad) {
    const before = w.log.messages.length;
    await P.tree.forms.create(w.make('#/scopes'), values);
    assert.equal(w.log.messages.length, before + 1, JSON.stringify(values));
    assert.match(w.log.messages.at(-1).text, message);
    assert.equal(w.log.messages.at(-1).show, 'message');
  }
  assert.equal(w.log.done.length, 0);
  assert.equal(w.log.renders, bad.length, 'every refusal draws the tree again, as the original swaps it back');
  assert.deepEqual(scopeNames(w.repo), ['Formação', 'X']);
  const e = await ready([sc('1', 'A')], { shell: { who: 'e' } });
  await P.tree.forms.create(e.make('#/scopes'), { name: 'B' });
  assert.equal(e.log.done.length, 0);
  assert.equal(e.repo.model.scopes.length, 1);
  assert.match(e.log.messages[0].text, /./);
  // the 32nd level
  const chain = await ready(Array.from({ length: 31 }, (_, i) => sc('s' + i, 'L' + i, i ? 's' + (i - 1) : undefined)));
  await P.tree.forms.add(chain.make('#/scopes'), { parent: 's30', name: 'Deepest' });
  assert.match(chain.log.done[0][0], /Created 'Deepest'/);
  await P.tree.forms.add(chain.make('#/scopes'), { parent: chain.repo.model.scopes.find((x) => x.name === 'Deepest').id, name: 'Too deep' });
  assert.match(chain.log.messages[0].text, /more than 32 levels deep/);
});

test('rename and dates: "Renamed." and "Dates of \'name\' saved."; every refusal of the services', async () => {
  const w = await ready([sc('1', 'A'), sc('2', 'B'), sc('3', 'C', '1')]);
  await P.tree.forms.rename(w.make('#/scopes'), { id: '1', name: ' New  A ' });
  assert.deepEqual(w.log.done[0], ['Renamed.', null]);
  assert.equal(w.repo.model.scope.get('1').name, 'New A');
  for (const [values, re] of [[{ id: '1', name: 'b' }, /There is already/], [{ id: '1', name: '' }, /can't be empty/], [{ id: 'gone', name: 'x' }, /no longer exists/]]) {
    await P.tree.forms.rename(w.make('#/scopes'), values);
    assert.match(w.log.messages.at(-1).text, re);
  }
  await P.tree.forms.dates(w.make('#/scopes'), { id: '2', started: '2021-05-01', ended: ' 2022-01-31 ' });
  assert.deepEqual(w.log.done[1], ["Dates of 'B' saved.", null]);
  assert.deepEqual([w.repo.model.scope.get('2').started, w.repo.model.scope.get('2').ended], ['2021-05-01', '2022-01-31']);
  await P.tree.forms.dates(w.make('#/scopes'), { id: '2', started: '', ended: '' });
  assert.deepEqual([w.repo.model.scope.get('2').started, w.repo.model.scope.get('2').ended], [null, null], 'empty clears');
  const refused = [[{ started: '2022-01-01', ended: '2021-01-01' }, /end can't be before the start/], [{ started: '1989-12-31', ended: '' }, /between 1990 and 2100/],
    [{ started: '', ended: '2101-01-01' }, /end date must be between/], [{ started: '2022-02-30', ended: '' }, /start date must be written like 2026-01-31/],
    [{ started: 'x', ended: '' }, /must be written like/], [{ started: '', ended: '31/01/2022' }, /end date must be written like/]];
  for (const [v, re] of refused) {
    await P.tree.forms.dates(w.make('#/scopes'), Object.assign({ id: '2' }, v));
    assert.match(w.log.messages.at(-1).text, re, JSON.stringify(v));
  }
  const e = await ready([sc('1', 'A')], { shell: { who: 'v' } });
  await P.tree.forms.rename(e.make('#/scopes'), { id: '1', name: 'Z' });
  await P.tree.forms.dates(e.make('#/scopes'), { id: '1', started: '2020-01-01', ended: '' });
  assert.equal(e.log.done.length, 0);
  assert.equal(e.repo.model.scope.get('1').name, 'A');
});

test('move: "Moved \'name\'." (the destination opened); into itself, a sub-scope, a taken name, a missing scope are refused', async () => {
  const store = mem();
  P.setStore(store);
  const w = await ready([sc('1', 'DGA'), sc('2', 'Apps', '1'), sc('3', 'Adobe', '2'), sc('4', 'DSCI'), sc('5', 'Apps', '4')]);
  store.set('scopeTree:test', ['4']);
  await P.tree.forms.move(w.make('#/scopes'), { id: '3', parent: '4' });
  assert.deepEqual(w.log.done[0], ["Moved 'Adobe'.", null]);
  assert.equal(w.repo.model.scope.get('3').parent, '4');
  assert.deepEqual(store.data['scopeTree:test'], []);
  await P.tree.forms.move(w.make('#/scopes'), { id: '3', parent: '' });
  assert.equal(w.repo.model.scope.get('3').parent, null, 'empty: the top level');
  for (const [v, re] of [[{ id: '1', parent: '1' }, /into itself or into one of its own sub-scopes/], [{ id: '1', parent: '2' }, /into itself/], [{ id: '2', parent: '4' }, /There is already a scope called 'Apps' there/],
    [{ id: 'gone', parent: '' }, /no longer exists/], [{ id: '1', parent: 'gone' }, /no longer exists/]]) {
    await P.tree.forms.move(w.make('#/scopes'), v);
    assert.match(w.log.messages.at(-1).text, re, JSON.stringify(v));
  }
  assert.equal(w.log.done.length, 2);
  const e = await ready([sc('1', 'A'), sc('2', 'B')], { shell: { who: 'e' } });
  await P.tree.forms.move(e.make('#/scopes'), { id: '1', parent: '2' });
  assert.equal(e.repo.model.scope.get('1').parent, null);
});

// @relation(SCP-0009, scope=function)
test('drop: one or several scopes under a scope or the top level, all or none, with the original\'s messages', async () => {
  const store = mem();
  P.setStore(store);
  const w = await ready([sc('1', 'DGA'), sc('2', 'Apps', '1'), sc('3', 'Formação'), sc('4', 'DSCI'), sc('5', 'Apps', '4'), sc('6', 'Sub', '2')]);
  const button = (ids, parent) => ({ getAttribute: (n) => (n === 'data-ids' ? ids : parent) });
  store.set('scopeTree:test', ['1', '4']);
  await P.tree.actions['move-dropped'](w.make('#/scopes'), button('3', '1'));
  assert.deepEqual(w.log.done[0], ["Moved 'Formação' into 'DGA'.", null]);
  assert.deepEqual(store.data['scopeTree:test'], ['4'], 'the destination is opened after the drop; the other folds stay');
  await P.tree.actions['move-dropped'](w.make('#/scopes'), button('3,4', '')); // DSCI is there already
  assert.deepEqual(w.log.done[1], ["Moved 'Formação' to the top level.", null]);

  // none moves when one can't: Apps (of DGA) and Apps (of DSCI) would be called the same
  await P.tree.actions['move-dropped'](w.make('#/scopes'), button('2,5', ''));
  assert.match(w.log.messages.at(-1).text, /'Apps' and 'Apps' would have the same name under the destination/);
  assert.equal(w.repo.model.scope.get('2').parent, '1');
  // already there: nothing to move
  await P.tree.actions['move-dropped'](w.make('#/scopes'), button('2', '1'));
  assert.deepEqual(w.log.done.at(-1), ['Nothing to move: the scopes are already there.', null]);
  // a scope and its sub-scope selected: the sub-scope goes along
  await P.tree.actions['move-dropped'](w.make('#/scopes'), button('2,6', '3'));
  assert.equal(w.repo.model.scope.get('6').parent, '2');
  assert.equal(w.repo.model.scope.get('2').parent, '3');
  for (const [ids, parent, re] of [['', '', /Select at least one scope to move/], ['1,gone', '', /Some of the selected scopes no longer exist/], ['1', 'gone', /no longer exists/], ['3', '6', /into itself or into one of its own sub-scopes/]]) {
    await P.tree.actions['move-dropped'](w.make('#/scopes'), button(ids, parent));
    assert.match(w.log.messages.at(-1).text, re, ids + '>' + parent);
  }
});

test('delete: "Deleted \'name\'."; refused while it has sub-scopes, or contracts or tenders use it (naming them); by role', async () => {
  const w = await ready([sc('1', 'G'), sc('2', 'Used', '1'), sc('3', 'Empty', '1'), sc('4', H.HOSTILE)], {
    folder: { contracts: { c1: contract({ number: '1/2024', scope: '2' }) }, tenders: { t1: 'internal_id = "T1"\nscope = "2"\nstate = "lead"\n' } } });
  await P.tree.forms.delete(w.make('#/scopes'), { id: '3' });
  assert.deepEqual(w.log.done[0], ["Deleted 'Empty'.", null]);
  assert.ok(!w.repo.model.scope.has('3'));
  await P.tree.forms.delete(w.make('#/scopes'), { id: '1' });
  assert.match(w.log.messages.at(-1).text, /'G' still has 1 sub-scope\./);
  await P.tree.forms.delete(w.make('#/scopes'), { id: '2' });
  assert.match(w.log.messages.at(-1).text, /'Used' is still used by 1 contracts, 1 tenders\./);
  await P.tree.forms.delete(w.make('#/scopes'), { id: 'gone' });
  assert.match(w.log.messages.at(-1).text, /no longer exists/);
  await P.tree.forms.delete(w.make('#/scopes'), { id: '4' });
  assert.equal(w.log.done[1][0], "Deleted '" + H.HOSTILE + "'.", 'the message is text: the shell escapes it');
  assert.equal(w.repo.model.scopes.length, 2);
  const e = await ready([sc('1', 'A')], { shell: { who: 'e' } });
  await P.tree.forms.delete(e.make('#/scopes'), { id: '1' });
  assert.ok(e.repo.model.scope.has('1'));
  // a contract file that can't be read may use it: refused, naming the file
  const bad = await ready([sc('1', 'A')], { folder: { extra: { 'contracts/c9.toml': 'bad =' } } });
  await P.tree.forms.delete(bad.make('#/scopes'), { id: '1' });
  assert.match(bad.log.messages[0].text, /contracts\/c9\.toml/);
  assert.ok(bad.repo.model.scope.has('1'));
});

test('undo: "Undid: <summary>." newest first; NothingToUndo; UndoImpossible removes the move and says why; by role', async () => {
  const w = await ready([sc('1', 'A'), sc('2', 'B'), sc('3', 'C')]);
  await P.tree.forms.undo(w.make('#/scopes'));
  assert.match(w.log.messages[0].text, /There is nothing to undo\./);
  assert.equal(w.log.renders, 1);
  await P.tree.forms.move(w.make('#/scopes'), { id: '2', parent: '1' });
  await P.tree.forms.move(w.make('#/scopes'), { id: '3', parent: '1' });
  await P.tree.forms.undo(w.make('#/scopes'));
  assert.deepEqual(w.log.done.at(-1), ["Undid: moved 'C' into 'A'.", null]);
  assert.equal(w.repo.model.scope.get('3').parent, null);
  // the scope moved again elsewhere: the move can't be undone and is forgotten
  await P.tree.forms.move(w.make('#/scopes'), { id: '2', parent: '3' });
  await P.tree.forms.undo(w.make('#/scopes'));
  assert.deepEqual(w.log.done.at(-1), ["Undid: moved 'B' into 'C'.", null]);
  const gone = await ready([sc('1', 'A'), sc('2', 'B')]);
  await P.tree.forms.move(gone.make('#/scopes'), { id: '2', parent: '1' });
  await gone.repo.save([{ kind: 'scopes', data: { scopes: gone.repo.model.scopes.filter((x) => x.id !== '2') } }]);
  await P.tree.forms.undo(gone.make('#/scopes'));
  assert.match(gone.log.messages.at(-1).text, /Can't undo \(moved 'B' into 'A'\): 'B' no longer exists\. It was removed from the history\./);
  assert.equal(gone.log.renders, 1, 'drawn again: the history changed');
  await P.tree.forms.undo(gone.make('#/scopes'));
  assert.match(gone.log.messages.at(-1).text, /nothing to undo/);
  // an editor or a viewer: refused
  for (const who of ['e', 'v']) {
    const r = await ready([sc('1', 'A')], { shell: { who } });
    await P.tree.forms.undo(r.make('#/scopes'));
    assert.equal(r.log.done.length, 0);
    assert.equal(r.log.messages.length, 1);
  }
});

test('a folder that fails the second write: the move is made and says so; the next undo finds out', async () => {
  const { MemoryStorage } = require('../app/js/storage.js');
  const texts = H.folder({ scopes: [sc('1', 'A'), sc('2', 'B')] });
  const storage = new MemoryStorage(texts);
  const w = await H.shell(texts, { who: 'a', storage });
  const write = storage.write.bind(storage);
  storage.write = async (path, ...rest) => { if (path === 'scopes-history.toml') throw new Error('disk full'); return write(path, ...rest); };
  await P.tree.forms.move(w.make('#/scopes'), { id: '2', parent: '1' });
  assert.equal(w.log.done.length, 0);
  assert.equal(w.log.messages.length, 1);
  assert.equal(w.log.messages[0].reload, true, 'part was written: the view is drawn again');
  assert.equal(w.repo.model.scope.get('2').parent, '1');
});

test('the example folder: the tree and the page of every scope draw for every role', () => {
  const m = M.build(files());
  assert.ok(m.scopes.length >= 5);
  for (const who of ['1', '2', '3', null]) {
    assert.equal(names(tree(m, { who })).length, m.scopes.length);
    for (const x of m.scopes) assert.match(s(P.detail.render(H.ctx(m, { who, hash: '#/scopes/' + x.id }))), /<h2>Contracts/);
  }
});

// The forms of a row are inert until their fold opens (SCP-0017): Chrome lays the page out again for each form with a
// field that sits in a closed <details>, 4 per scope, which made 2,424 scopes take 5 s to show (M9 audit, F11).
// @relation(SCP-0017, scope=function)
test('tree: the forms of each row wait in a <template> inside their fold; opening it puts the form in place, once', () => {
  const m = H.model(H.folder({ scopes: [sc('1', 'G', undefined, { started: '2020-01-01' }), sc('2', H.HOSTILE, '1')] }));
  const out = tree(m);
  // every <details> of a row holds its summary, then a template with its form, and nothing else
  const folds = [...out.matchAll(/<details[^>]*>([\s\S]*?)<\/details>/g)].map((x) => x[1]);
  assert.equal(folds.length, 8);
  for (const f of folds) assert.match(f, /^\s*<summary[^>]*>[^<]*<\/summary>\s*<template data-lazy>\s*<form [\s\S]*<\/form>\s*<\/template>\s*$/, f);
  // outside a template, the only form of a row is Delete (it has no field), with the page's Create and Undo
  const live = out.replace(/<template data-lazy>[\s\S]*?<\/template>/g, '');
  assert.deepEqual([...live.matchAll(/data-form="([a-z]+)"/g)].map((x) => x[1]), ['create', 'undo', 'delete', 'delete']);
  assert.doesNotMatch(live.slice(live.indexOf('<div id="tree"')), /<input name=|<select/);
  // the values are escaped inside the template as anywhere
  assert.match(out, rx('<input name="name" required maxlength="200" value="' + H.ESCAPED + '" aria-label="New name">'));
  // in a browser: opening a fold moves the template's content into it, the first time only
  const made = [];
  const fold = (lazy) => {
    const d = { open: true, children: [], getAttribute: (k) => (k === 'data-move-for' ? null : null), matches: (sel) => sel === 'details' ,
      appendChild: (n) => { d.children.push(n); return n; } };
    d.querySelector = (sel) => (sel === ':scope > template[data-lazy]' ? lazy : null);
    return d;
  };
  const tpl = { content: { cloneNode: (deep) => { made.push(deep); return 'FORM'; } }, removed: 0, remove() { this.removed++; } };
  const d = fold(tpl);
  assert.equal(P.lazyFold(d), true);
  assert.deepEqual([d.children, made, tpl.removed], [['FORM'], [true], 1]);
  const again = fold(null);
  assert.equal(P.lazyFold(again), false, 'nothing left to make');
  assert.deepEqual(again.children, []);
  assert.equal(P.lazyFold(Object.assign(fold(tpl), { open: false })), false, 'a fold that closes makes nothing');
});
