// The Todos page (todos/list.html) drawn from a context as the shell gives it, and its Done / Reopen run against a
// folder in memory: no todo, todos of contracts and tenders, a shared one listed once, each filter (an unknown one is
// "open"), the default order and each sort, overdue by the organisation's day, each role and a folder open for
// reading, hostile text; and the pictures of the notes (ui/pictures.js) and the storage's readBytes.
// @relation(TOD-0005, scope=file)
// @relation(TOD-0006, scope=file)
// @relation(TOD-0009, scope=file)
// @relation(TOD-0010, scope=file)
// @relation(TOD-0011, scope=file)
// @relation(TOD-0014, scope=file)
// @relation(JTD-0005, scope=file)
// @relation(JTD-0007, scope=file)
// @relation(JRN-0009, scope=file)
// @relation(SEC-0004, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./m6a-helpers.js');
const P = require('../app/js/ui/pages/todos.js');
const PIC = require('../app/js/ui/pictures.js');
const TS = require('../app/js/services/todos.js');
const { MemoryStorage, FileListStorage } = require('../app/js/storage.js');

const s = (x) => String(x);
const T = (v) => H.toml(v);
function journal(list) {
  return list.map((e) => '\n[[journal]]\n' + Object.entries(Object.assign({ created_at: '2025-01-01T09:00:00Z', author_name: 'X', kind: 'todo' }, e)).map(([k, v]) =>
    k + ' = ' + (Array.isArray(v) ? JSON.stringify(v) : /^(date|due)$/.test(k) || /_at$/.test(k) ? v : T(v))).join('\n') + '\n').join('');
}
const people = [{ id: 'p1', ref: 'JPM', name: 'João' }, { id: 'p2', ref: 'ana' }];
const folder = (contracts = {}, tenders = {}) => H.folder({ people, contracts, tenders });
const page = (m, hash = '#/todos', opts = {}) => s(P.list.render(H.ctx(m, Object.assign({ hash, today: '2026-06-01' }, opts))));
const titles = (out) => [...out.matchAll(/<tr class="todo-\w+">\s*<td class="nowrap">[^<]*<\/td>\s*<td>([^<]*)<\/td>/g)].map((x) => x[1]);

const mixed = () => H.model(folder({
  c1: 'number = "1/2025"\naka = "Um"\n' + journal([
    { id: 'a', date: '2026-05-01', due: '2026-05-31', owner: 'p1', description: 'Vencida' },
    { id: 'b', date: '2026-05-02', due: '2026-06-01', description: 'Hoje' },
    { id: 'c', date: '2026-05-03', description: 'Sem data', owner: 'p2' },
    { id: 'd', date: '2026-05-04', due: '2026-01-01', done_at: '2026-05-05T10:00:00Z', description: 'Feita' },
    { id: 'n', date: '2026-05-05', kind: 'note', description: 'Uma nota' }])
}, {
  t1: 'internal_id = "T-1"\nstate = "lead"\nlots = ["t2", "t3"]\n' + journal([{ id: 's', date: '2026-04-01', due: '2026-07-01', description: 'Comum', also: ['t2', 't3'] }]),
  t2: 'internal_id = "T-2"\nstate = "lead"\n', t3: 'internal_id = "T-3"\nstate = "lead"\n'
}));

test('todos: nothing says so; the text of the page and the filters as list.html', () => {
  const out = page(H.model(folder()));
  assert.match(out, /^<div class="page-head">\s*<h1>Todos<\/h1>\s*<\/div>\s*<p class="muted">A todo is a journal entry of a contract or a tender: write it with <em>\+<\/em> and tick <em>This is a todo<\/em>\.<\/p>/);
  assert.match(out, /<p class="todo-filter"><a class="badge open" href="#\/todos\?show=open" aria-current="true">Open<\/a> <a class="badge" href="#\/todos\?show=overdue">Overdue<\/a> <a class="badge" href="#\/todos\?show=done">Done<\/a> <a class="badge" href="#\/todos\?show=all">All<\/a> <\/p>/);
  assert.match(out, /<p class="muted">Nothing here\.<\/p>$/);
  assert.doesNotMatch(out, /<table|Clear sort/);
  assert.equal(P.list.title(), 'Todos');
});

test('todos: open by default (overdue ones too), due first and none last; a shared todo once, for its first tender; notes never', () => {
  const m = mixed(), out = page(m);
  assert.deepEqual(titles(out), ['Vencida', 'Hoje', 'Comum', 'Sem data']);
  assert.match(out, /<tr class="todo-overdue">\s*<td class="nowrap">2026-05-01<\/td>\s*<td>Vencida<\/td>\s*<td>JPM<\/td>\s*<td>2026-05-31<\/td>\s*<td><a href="#\/contracts\/c1">Contract 1\/2025 - Um<\/a><\/td>\s*<td><span class="badge planned">Overdue<\/span><\/td>/);
  assert.match(out, /<tr class="todo-open">\s*<td class="nowrap">2026-05-03<\/td>\s*<td>Sem data<\/td>\s*<td>ana<\/td>\s*<td><\/td>/);
  assert.match(out, /<td><a href="#\/tenders\/t1">Tender T-1<\/a><\/td>\s*<td><span class="badge">Open<\/span><\/td>/);
  assert.match(out, /<form method="post" class="inline" data-form="todo-done"><input type="hidden" name="kind" value="contracts"><input type="hidden" name="record" value="c1"><input type="hidden" name="entry" value="a"><input type="hidden" name="done" value="1"><button type="submit" class="link">Done<\/button><\/form>\s*<a href="#\/contracts\/c1\/journal\/a\/edit">Edit<\/a>/);
  assert.match(out, /name="kind" value="tenders"><input type="hidden" name="record" value="t1"><input type="hidden" name="entry" value="s">/);
  assert.deepEqual(titles(page(m, '#/todos?show=overdue')), ['Vencida']);
  assert.deepEqual(titles(page(m, '#/todos?show=done')), ['Feita']);
  assert.match(page(m, '#/todos?show=done'), /<span class="badge closed">Done<\/span><\/td>\s*<td class="row-actions">\s*<form[^>]*>.*name="done" value="0"><button type="submit" class="link">Reopen<\/button>/);
  assert.deepEqual(titles(page(m, '#/todos?show=all')), ['Feita', 'Vencida', 'Hoje', 'Comum', 'Sem data']);
  for (const bad of ['', 'ALL', 'nope', '__proto__']) assert.deepEqual(titles(page(m, '#/todos?show=' + encodeURIComponent(bad))), ['Vencida', 'Hoje', 'Comum', 'Sem data'], bad);
  // overdue by the organisation's day
  assert.deepEqual(titles(page(m, '#/todos?show=overdue', { today: '2026-06-02' })), ['Vencida', 'Hoje']);
});

test('todos: each sort as the headers ask, "Clear sort", missing values last both ways; unknown columns ignored', () => {
  const m = mixed();
  assert.deepEqual(titles(page(m, '#/todos?show=all&sort=title')), ['Comum', 'Feita', 'Hoje', 'Sem data', 'Vencida']);
  assert.deepEqual(titles(page(m, '#/todos?show=all&sort=-due')), ['Comum', 'Hoje', 'Vencida', 'Feita', 'Sem data']);
  // ana, JPM, then those without an owner in the order of the rows: the newest first, contracts before tenders (M8a)
  assert.deepEqual(titles(page(m, '#/todos?show=all&sort=owner')), ['Sem data', 'Vencida', 'Feita', 'Hoje', 'Comum'], 'ana, JPM, then none in their order');
  assert.deepEqual(titles(page(m, '#/todos?show=all&sort=status,date')), ['Vencida', 'Comum', 'Hoje', 'Sem data', 'Feita']);
  assert.deepEqual(titles(page(m, '#/todos?show=all&sort=source,-date')), ['Feita', 'Sem data', 'Hoje', 'Vencida', 'Comum']);
  assert.deepEqual(titles(page(m, '#/todos?show=all&sort=nope')), titles(page(m, '#/todos?show=all')));
  const out = page(m, '#/todos?show=all&sort=-due');
  assert.match(out, /<p class="muted"><a href="#\/todos\?show=all">Clear sort<\/a><\/p>/);
  assert.deepEqual([...out.matchAll(/<a class="sort" href="[^"]*" title="Sort by ([^"]+)">/g)].map((x) => x[1]), ['created', 'to do', 'owner', 'due', 'about', 'status']);
  assert.match(out, /<th scope="col" aria-sort="descending">\s*<a class="sort" href="#\/todos\?show=all&amp;sort=due" title="Sort by due">Due<\/a>/);
});

test('todos: viewers, nobody and a folder open for reading get no Done or Edit; hostile text is text', () => {
  const m = mixed();
  for (const opts of [{ who: 'v' }, { who: null }, { who: 'a', readOnly: true }, { who: 'e', readOnly: true }]) {
    const out = page(m, '#/todos', opts);
    assert.doesNotMatch(out, /data-form=|row-actions|<th><\/th>|\/edit"/, JSON.stringify(opts));
    assert.deepEqual(titles(out), ['Vencida', 'Hoje', 'Comum', 'Sem data']);
  }
  assert.match(page(m, '#/todos', { who: 'e' }), /<th><\/th>/);
  const bad = H.model(H.folder({ people: [{ id: 'p1', ref: H.HOSTILE }], contracts: { c1: 'number = ' + T(H.HOSTILE) + '\n' + journal([{ id: 'x', date: '2026-01-01', owner: 'p1', description: H.HOSTILE }]) } }));
  const out = page(bad);
  assert.ok(out.includes('<td>' + H.ESCAPED + '</td>\n      <td>' + H.ESCAPED + '</td>'));
  assert.ok(out.includes('>Contract ' + H.ESCAPED + '</a>'));
  assert.doesNotMatch(out, /<img src=x/);
});

test('todos: Done and Reopen through the journal service of the record, the list drawn again; each role; ids that are no record', async () => {
  const texts = folder({ c1: 'number = "1"\n' + journal([{ id: 'a', date: '2026-05-01', description: 'A' }]) },
    { t1: 'internal_id = "T-1"\nstate = "lead"\nlots = ["t2"]\n' + journal([{ id: 's', date: '2026-05-01', description: 'S', also: ['t2'] }]), t2: 'internal_id = "T-2"\nstate = "lead"\n' });
  const w = await H.shell(texts, { who: 'e' });
  const today = '2026-06-01';
  assert.deepEqual(TS.counts(w.repo.model, today), [2, 0]);
  await P.list.forms['todo-done'](w.make('#/todos'), { kind: 'contracts', record: 'c1', entry: 'a', done: '1' });
  assert.deepEqual(w.log.done.at(-1), [null, null]);
  assert.deepEqual(TS.counts(w.repo.model, today), [1, 0], 'the number of the menubar goes down');
  await P.list.forms['todo-done'](w.make('#/todos'), { kind: 'tenders', record: 't1', entry: 's', done: '1' });
  assert.ok(w.repo.model.tender.get('t1').journal[0].done_at);
  await P.list.forms['todo-done'](w.make('#/todos'), { kind: 'tenders', record: 't2', entry: 's', done: '0' });
  assert.equal(w.repo.model.tender.get('t1').journal[0].done_at, null, 'a shared todo reopened from its lot');
  const before = w.log.done.length;
  await P.list.forms['todo-done'](w.make('#/todos'), { kind: 'nope', record: 'c1', entry: 'a', done: '1' });
  assert.equal(w.log.done.length, before);
  await P.list.forms['todo-done'](w.make('#/todos'), { kind: 'contracts', record: 'zz', entry: 'a', done: '1' });
  assert.match(w.log.messages.at(-1).text, /no longer exists/);
  const v = await H.shell(texts, { who: 'v' });
  await P.list.forms['todo-done'](v.make('#/todos'), { kind: 'contracts', record: 'c1', entry: 'a', done: '1' });
  assert.equal(v.repo.model.contract.get('c1').journal[0].done_at || null, null);
  assert.match(v.log.messages[0].text, /editor|administrator/i);
});

// ---- the pictures of the notes

test('pictures.folderPath: exactly images/<id>.<ext>; ../, absolute, other folders, schemes, case, blanks and other types are null', () => {
  for (const ok of ['images/1.png', 'images/n0mx-ab.jpg', 'images/a.gif', 'images/' + 'a'.repeat(40) + '.webp']) assert.equal(PIC.folderPath(ok), ok);
  for (const bad of ['images/../settings.toml', '../images/1.png', '/images/1.png', 'images//1.png', 'images/sub/1.png', 'contracts/1.png', 'images/1.PNG',
    'images/A.png', 'images/1.svg', 'images/1.jpeg', 'images/1.png ', ' images/1.png', 'images/-1.png', 'images/' + 'a'.repeat(41) + '.png', 'images/1.png?x',
    'images/1.png#x', 'images\\1.png', 'images/..png', 'file:///images/1.png', 'blob:http://x/1', 'https://e.x/images/1.png', 'images/.png', '', null, undefined, 3, {}]) {
    assert.equal(PIC.folderPath(bad), null, String(bad));
  }
});

test('pictures.typeOf: the type when the first bytes are the kind the extension says', () => {
  const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]);
  assert.equal(PIC.typeOf(PNG, 'png'), 'image/png');
  assert.equal(PIC.typeOf(JPG, 'jpg'), 'image/jpeg');
  assert.equal(PIC.typeOf(new TextEncoder().encode('GIF87a'), 'gif'), 'image/gif');
  assert.equal(PIC.typeOf(new TextEncoder().encode('RIFF....WEBP'), 'webp'), 'image/webp');
  assert.equal(PIC.typeOf(PNG, 'jpg'), null, 'a PNG named .jpg');
  for (const bad of [new Uint8Array(0), new TextEncoder().encode('<svg onload="x"/>'), new TextEncoder().encode('hello'), 'png', null]) assert.equal(PIC.typeOf(bad, 'png'), null);
});

test('storage.readBytes: the bytes, null when missing, no bytes over the limit; text files too; the read-only folder', async () => {
  const st = new MemoryStorage({ 'a.toml': 'ção' });
  await st.write('images/x.png', Uint8Array.from([1, 2, 3]));
  assert.deepEqual(Array.from((await st.readBytes('images/x.png')).bytes), [1, 2, 3]);
  assert.deepEqual((await st.readBytes('images/x.png', 2)), { bytes: null, size: 3, lastModified: (await st.read('images/x.png')).lastModified });
  assert.equal((await st.readBytes('images/x.png', 3)).bytes.length, 3, 'the limit itself is accepted');
  assert.deepEqual(Array.from((await st.readBytes('a.toml')).bytes), [0xc3, 0xa7, 0xc3, 0xa3, 0x6f]);
  assert.equal(await st.readBytes('images/none.png'), null);
  await assert.rejects(st.readBytes('images/../a.toml'), /Invalid path/);
  const got = await st.readBytes('images/x.png');
  got.bytes[0] = 9;
  assert.equal((await st.readBytes('images/x.png')).bytes[0], 1, 'a copy');
  const file = { webkitRelativePath: 'data/images/y.gif', size: 3, lastModified: 5, arrayBuffer: async () => Uint8Array.from([7, 8, 9]).buffer, text: async () => '' };
  const fl = new FileListStorage([file]);
  assert.deepEqual(Array.from((await fl.readBytes('images/y.gif')).bytes), [7, 8, 9]);
  assert.equal((await fl.readBytes('images/y.gif', 2)).bytes, null);
  assert.equal(await fl.readBytes('images/z.gif'), null);
});

// A fake <img> enough for pictures.show: attributes, a class list, connected to its view.
function fakeImg(src) {
  const a = new Map([['data-folder-src', src]]);
  const img = { isConnected: true, title: '', classes: new Set(), src: undefined,
    hasAttribute: (n) => a.has(n), getAttribute: (n) => (a.has(n) ? a.get(n) : null),
    setAttribute: (n, v) => a.set(n, String(v)), removeAttribute: (n) => a.delete(n),
    classList: { add: (c) => img.classes.add(c) } };
  return img;
}

// @relation(JRN-0009, scope=function)
test('pictures.show: each file read once and shared; hostile notes that repeat pictures are capped; missing ones once, no retry', async () => {
  const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  const st = new MemoryStorage({});
  await st.write('images/a.png', PNG);
  await st.write('images/fake.png', new TextEncoder().encode('<svg/>'));
  let reads = 0;
  const real = st.readBytes.bind(st);
  st.readBytes = (p, max) => { reads++; return real(p, max); };
  const view = (imgs) => ({ querySelectorAll: () => imgs });

  // empty view, and no container
  await PIC.show(view([]), st);
  await PIC.show(null, st);
  assert.equal(reads, 0);

  // 10 000 copies of one picture: one read, one address, the rest beyond MAX_IMGS refused
  const many = Array.from({ length: 10000 }, () => fakeImg('images/a.png'));
  await PIC.show(view(many), st);
  assert.equal(reads, 1);
  const shown = many.filter((i) => i.getAttribute('data-folder-state') === 'shown');
  assert.equal(shown.length, PIC.MAX_IMGS);
  assert.equal(new Set(shown.map((i) => i.src)).size, 1);
  assert.match(shown[0].src, /^blob:/);
  assert.equal(many[PIC.MAX_IMGS].getAttribute('data-folder-state'), 'missing');
  assert.match(many[PIC.MAX_IMGS].title, /too many pictures/);
  URL.revokeObjectURL(shown[0].src);

  // more distinct files than MAX_FILES: those beyond are not read
  reads = 0;
  const distinct = Array.from({ length: PIC.MAX_FILES + 5 }, (_, i) => fakeImg('images/n' + i + '.png'));
  await PIC.show(view(distinct), st);
  assert.equal(reads, PIC.MAX_FILES);
  assert.ok(distinct.every((i) => i.getAttribute('data-folder-state') === 'missing'));
  assert.match(distinct[0].title, /not in the data folder/);
  assert.match(distinct[PIC.MAX_FILES].title, /too many pictures/);

  // wrong kind, hostile path, already handled, the view replaced while reading
  reads = 0;
  const fake = fakeImg('images/fake.png'), evil = fakeImg('../secret.png'), gone = fakeImg('images/a.png');
  gone.isConnected = false;
  await PIC.show(view([fake, evil, gone]), st);
  assert.match(fake.title, /not a PNG picture/);
  assert.match(evil.title, /not a picture of the data folder/);
  assert.equal(gone.src, undefined);
  assert.equal(reads, 1, 'the hostile path and the replaced view are not read');
  await PIC.show(view([fake, evil]), st);
  assert.equal(reads, 1, 'a picture already handled is not tried again');
});
