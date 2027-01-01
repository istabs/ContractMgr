// The journals in the repository (step 3 of PLAN-TABS.md): written after their task, never the reason a save fails, and
// tried again when they could not be written. The tests are TABS's (tests/journal-repo.test.js, and those of its review,
// tests/gate-d.test.js, with a save_task that notes as the services will); the last ones are of a folder that holds
// contracts too. That the journals are not read with the folder is in tests/tasks-repo.test.js.
// @relation(TSK-0016, scope=file)
// @relation(TSK-0017, scope=file)
// @relation(TSK-0018, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { Repo } = require('../app/js/repo.js');
const { FileListStorage } = require('../app/js/storage.js');
const io = require('../app/js/toml-io.js');
const DJ = require('../app/js/domain/tasks/journal.js');
const { world, code, forcing, ADMIN, EDITOR, NOW } = require('./tabs/services.js');

const T = (id) => 'tasks/items/' + id + '.toml', JP = (id) => 'tasks/journal/' + id + '.toml';
const AT = '2027-01-05T10:00:00Z';
const line = (to, from = '') => ({ at: AT, by: '1', by_name: 'CSA', field: 'title', from, to });
const entry = (id, text = id) => ({ id, at: AT, by: '1', by_name: 'CSA', text, edited_at: null, edited_by: null, edited_by_name: '' });
const old = (to) => io.serialize('journal', { entries: [], changes: [line(to)] });
// a save of the title of `id`, which notes the title the folder had and the new one
const rename = (repo, id, title, opts) => repo.save([{ kind: 'task', id, data: Object.assign({}, repo.model.task.get(id), { title }), note: (b) => (b ? [line(title, b.title)] : []) }], opts);
const noted = (w, id) => { const f = w.storage.files[JP(id)]; return f ? io.parseFile(JP(id), f.text).data.changes.map((c) => c.from + '>' + c.to) : null; };
const waiting = (repo) => [...repo.unnoted].map(([id, x]) => [id, x.lines.length, x.why]);

test('the task is written first, then its journal, with what the journal has at that moment', async () => {
  const w = await world({}, { a: '' });
  await rename(w.repo, 'a', 'One');
  assert.deepEqual([w.writes, noted(w, 'a')], [[T('a'), JP('a')], ['Task a>One']]);
  await w.outside(JP('a'), io.serialize('journal', { entries: [entry('e')], changes: [line('of a colleague')] }));
  const m = await rename(w.repo, 'a', 'Two');
  assert.deepEqual(noted(w, 'a'), ['>of a colleague', 'One>Two'], 'nothing is asked, nothing is lost');
  assert.equal((await w.repo.journal('a')).data.entries.length, 1);
  assert.deepEqual([m.problems, waiting(w.repo), w.repo.files.has(JP('a'))], [[], [], false]);
});

test('no line, no note, a new task, a task removed: the journal is neither read nor written', async () => {
  const w = await world({ [JP('a')]: 'not TOML' }, { a: '', b: '' }), read = w.storage.read, asked = [];
  w.storage.read = function (p, n) { asked.push(p); return read.call(this, p, n); };
  const data = w.repo.model.task.get('a');
  await w.repo.save([{ kind: 'task', id: 'a', data, note: () => [] }]);
  await w.repo.save([{ kind: 'task', id: 'a', data, note: () => null }]);
  await w.repo.save([{ kind: 'task', id: 'a', data }]);
  let was = 'not asked';
  await w.repo.save([{ kind: 'task', id: 'c', data: Object.assign({}, data, { id: 'c' }), note: (b) => { was = b; return []; } }]);
  await w.repo.save([{ kind: 'task', id: 'b', remove: true, note: () => { throw new Error('not for a removal'); } }]);
  assert.deepEqual([was, asked.filter((p) => /journal/.test(p)), waiting(w.repo)], [null, [], []]);
});

test('a refused save notes nothing; "Overwrite" notes what was really replaced', async () => {
  const w = await world({}, { a: '' });
  await w.outside(T('a'), 'schema = 1\ntitle = "Theirs"\n');
  await assert.rejects(rename(w.repo, 'a', 'Mine'), code('conflict'));
  assert.equal(noted(w, 'a'), null);
  await rename(w.repo, 'a', 'Mine', { force: true });
  assert.deepEqual(noted(w, 'a'), ['Theirs>Mine']);
  await w.storage.remove(T('a'));
  await rename(w.repo, 'a', 'Again', { force: true });
  assert.deepEqual(noted(w, 'a'), ['Theirs>Mine'], 'deleted elsewhere and written again: there was nothing to compare with');
});

test('a save of several tasks: each its journal; one that fails half way notes those that were saved', async () => {
  const w = await world({}, { a: '', b: '', c: '' }), of = (id) => ({ kind: 'task', id, data: Object.assign({}, w.repo.model.task.get(id), { title: 'New ' + id }), note: (b) => [line('New ' + id, b.title)] });
  await w.repo.save(['a', 'b'].map(of));
  assert.deepEqual(w.writes, [T('a'), T('b'), JP('a'), JP('b')]);
  w.storage.fail = (p) => p === T('c');
  await assert.rejects(w.repo.save([Object.assign(of('a'), { data: Object.assign({}, w.repo.model.task.get('a'), { title: 'x' }) }), of('c')]), code('partial'));
  assert.deepEqual([noted(w, 'a').length, noted(w, 'c')], [2, null]);
});

test('a journal that can\'t be written: the task is saved, the lines wait in order and are written when they can be', async () => {
  const w = await world({}, { a: '', b: '' });
  w.storage.fail = (p) => /journal/.test(p);
  await rename(w.repo, 'a', 'One');
  await rename(w.repo, 'a', 'Two');
  assert.match(w.text('a'), /"Two"/);
  assert.deepEqual(waiting(w.repo).map((x) => x.slice(0, 2)), [['a', 2]]);
  assert.match(waiting(w.repo)[0][2], /tasks\/journal\/a\.toml could not be saved: disk full/);
  assert.deepEqual((await w.repo.journal('a')).waiting.map((x) => x.to), ['One', 'Two']);
  await w.repo.refresh();
  assert.equal(waiting(w.repo).length, 1, 'still not');
  w.storage.fail = null;
  await rename(w.repo, 'b', 'Other'); // the save of another task takes them along
  assert.deepEqual([noted(w, 'a'), noted(w, 'b'), waiting(w.repo)], [['Task a>One', 'One>Two'], ['Task b>Other'], []]);
});

test('the lines that wait are written by a refresh; those of a task that is gone are dropped', async () => {
  const w = await world({}, { a: '', b: '' });
  w.storage.fail = (p) => /journal/.test(p);
  await rename(w.repo, 'a', 'One');
  await rename(w.repo, 'b', 'One');
  w.storage.fail = null;
  await w.storage.remove(T('b'));
  const model = (await w.repo.refresh(), w.repo.model);
  assert.deepEqual([noted(w, 'a'), noted(w, 'b'), waiting(w.repo)], [['Task a>One'], null, []]);
  await w.repo.refresh();
  assert.equal(w.repo.model, model, 'a journal of our own is no news');
});

test('a journal not understood, of a newer version, of another encoding, too large or in use is not written over', async () => {
  const cases = { 'not TOML': 'x', newer: 'schema = 2\n', 'a field not known': old('x') + 'mood = 1\n', 'the marks of a merge': '<<<<<<< a\n' + old('x'), 'over 5 MB': '# ' + 'x'.repeat(io.MAX_FILE) };
  for (const [what, text] of Object.entries(cases)) {
    const w = await world({ [JP('a')]: text }, { a: '' });
    await rename(w.repo, 'a', 'One');
    assert.match(w.text('a'), /"One"/, what);
    assert.equal(w.storage.files[JP('a')].text, text, what);
    assert.match(waiting(w.repo)[0][2], /^tasks\/journal\/a\.toml has a problem that must be fixed/, what);
    const j = await w.repo.journal('a');
    assert.deepEqual([j.blocked, j.problems.length > 0, j.waiting.length], [true, true, 1], what);
    await assert.rejects(w.repo.changeJournal('a', (x) => x), code('blocked'));
    await w.outside(JP('a'), old('mended'));
    await w.repo.refresh();
    assert.deepEqual([noted(w, 'a'), waiting(w.repo)], [['>mended', 'Task a>One'], []], what);
  }
  const w = await world({ [JP('a')]: old('x') }, { a: '' }), read = w.storage.read;
  w.storage.files[JP('a')] = { text: null, bytes: new Uint8Array([0xff, 0xfe, 0x41]), lastModified: 5 };
  assert.match((await w.repo.journal('a')).problems[0].message, /is not UTF-8/);
  w.storage.read = async function (p, n) { if (p === JP('a')) throw new Error('in use'); return read.call(this, p, n); };
  await rename(w.repo, 'a', 'One');
  assert.match(waiting(w.repo)[0][2], /could not be read to add to it: in use/);
  assert.match((await w.repo.journal('a')).problems[0].message, /could not be read \(in use\)/);
});

test('one that would be too large is not written, and the task is; an empty file is a journal with nothing', async () => {
  const w = await world({ [JP('a')]: io.serialize('journal', { entries: Array.from({ length: 1040 }, (_, i) => entry('e' + i, 'x'.repeat(4930))), changes: [] }), [JP('b')]: ' \n' }, { a: '', b: '' });
  const before = w.storage.files[JP('a')].text, room = io.MAX_FILE - before.length;
  assert.ok(room > 0 && room < 60000, String(room));
  await w.repo.save([{ kind: 'task', id: 'a', data: Object.assign({}, w.repo.model.task.get('a'), { title: 'One' }), note: () => Array.from({ length: 700 }, () => line('One')) }]);
  assert.match(w.text('a'), /"One"/);
  assert.match(waiting(w.repo)[0][2], /would be larger than 5 MB/);
  assert.equal(w.storage.files[JP('a')].text, before);
  await rename(w.repo, 'b', 'Two');
  assert.deepEqual(noted(w, 'b'), ['Task b>Two']);
});

test('a write that did its work and then failed: the lines tried again are not written twice; two equal ones are both kept', async () => {
  const w = await world({}, { a: '' }), write = w.storage.write;
  w.storage.write = async (p, t) => { const r = await write(p, t); if (/journal/.test(p)) throw new Error('cut after'); return r; };
  await rename(w.repo, 'a', 'One');
  assert.deepEqual([noted(w, 'a'), waiting(w.repo).map((x) => x[1])], [['Task a>One'], [1]]);
  w.storage.write = write;
  await w.repo.refresh();
  assert.deepEqual([noted(w, 'a'), waiting(w.repo)], [['Task a>One'], []]);
  await rename(w.repo, 'a', 'Two');
  assert.deepEqual([noted(w, 'a'), waiting(w.repo)], [['Task a>One', 'One>Two'], []]);
  await w.repo.save([{ kind: 'task', id: 'a', data: w.repo.model.task.get('a'), note: () => [line('Two', 'One'), line('Two', 'One')] }]);
  assert.equal(noted(w, 'a').length, 4, 'new lines are never taken for old ones');
});

test('a note that throws is kept as a reason until the next save, and holds nothing back', async () => {
  const w = await world({}, { a: '', b: '' });
  await w.repo.save([{ kind: 'task', id: 'a', data: w.repo.model.task.get('a'), note: () => { throw new Error('a defect'); } }]);
  assert.deepEqual([waiting(w.repo), w.writes], [[['a', 0, 'a defect']], [T('a')]]);
  await rename(w.repo, 'b', 'x');
  assert.deepEqual([waiting(w.repo), noted(w, 'b')], [[], ['Task b>x']]);
});

test('what a person writes: added to the journal as it is now; with nothing left the file goes', async () => {
  const w = await world({}, { a: '' });
  const add = (id) => (j) => ({ entries: j.entries.concat(entry(id)), changes: j.changes });
  assert.equal(await w.repo.changeJournal('a', add('e1')), true);
  await w.outside(JP('a'), io.serialize('journal', { entries: [entry('e1'), entry('theirs')], changes: [] }));
  await w.repo.changeJournal('a', add('e2'));
  assert.deepEqual((await w.repo.journal('a')).data.entries.map((e) => e.id), ['e1', 'e2', 'theirs']);
  assert.equal(await w.repo.changeJournal('a', () => null), false);
  await w.repo.changeJournal('a', () => ({ entries: [], changes: [] }));
  assert.deepEqual([w.storage.files[JP('a')], w.repo.journals.size], [undefined, 0]);
  const n = w.writes.length;
  await w.repo.changeJournal('a', () => ({ entries: [], changes: [] }));
  assert.equal(w.writes.length, n, 'there is none to remove');
  w.storage.fail = () => true;
  await assert.rejects(w.repo.changeJournal('a', add('e3')), (e) => e.code === 'write' && /could not be saved: disk full/.test(e.message));
  assert.deepEqual([w.repo.journals.size, waiting(w.repo)], [0, []], 'here the person is told, and nothing waits');
  await assert.rejects(w.repo.changeJournal('../a', add('e')), /Not an id/);
});

// @relation(STO-0027, scope=function)
test('two tabs, twenty lines and entries each at the same time: none is lost', async () => {
  const w = await world({}, { a: '', b: '' });
  let turn = Promise.resolve();
  const lock = (fn) => { const run = turn.then(fn); turn = run.catch(() => {}); return run; };
  const tabs = [new Repo(w.storage, { lock }), new Repo(w.storage, { lock })];
  await Promise.all(tabs.map((r) => r.load()));
  // each tab changes a task of its own, and both write in the journal of `a`
  await Promise.all(tabs.flatMap((r, i) => Array.from({ length: 20 }, (_, k) => r.changeJournal('a', (j) => ({ entries: j.entries.concat(entry('t' + i + '-' + k)), changes: j.changes.concat(line(i + '-' + k)) })))));
  const j = (await tabs[0].journal('a')).data;
  assert.deepEqual([j.entries.length, j.changes.length], [40, 40]);
});

test('the lock of the tabs that can\'t be had: an entry is refused, a line that waits goes on waiting', async () => {
  const w = await world({}, { a: '' });
  w.storage.fail = (p) => /journal/.test(p);
  await rename(w.repo, 'a', 'One');
  w.storage.fail = null;
  w.repo.lock = async () => { throw new Error('no lock'); };
  await w.repo.refresh();
  assert.equal(waiting(w.repo).length, 1);
  await assert.rejects(w.repo.changeJournal('a', (j) => j), code('lock'));
});

// @relation(STO-0048, scope=function)
test('a file named journal, or the folder in capitals: tasks are saved, their lines wait, and it is said why', async () => {
  for (const [file, why] of [['tasks/journal', /is a file, not a folder: no journal of a task can be kept there/], ['tasks/Journal/a.toml', /is the folder tasks\/journal written with other capitals/]]) {
    const w = await world({ [file]: 'x' }, { a: '' });
    await rename(w.repo, 'a', 'One');
    assert.match(w.text('a'), /"One"/, file);
    assert.match(waiting(w.repo)[0][2], why);
    assert.equal(w.repo.model.problems.length, 1);
  }
});

test('open for reading only: a journal is read and not written; a folder that is gone takes no new file', async () => {
  const f = (p, text) => ({ webkitRelativePath: 'data/' + p, size: text.length, lastModified: 1, arrayBuffer: async () => new TextEncoder().encode(text).buffer });
  const repo = new Repo(new FileListStorage([f(T('a'), 'schema = 1\ntitle = "a"\n'), f(JP('a'), old('x'))]));
  assert.deepEqual((await repo.load()).problems, []);
  assert.equal((await repo.journal('a')).data.changes[0].to, 'x');
  await assert.rejects(repo.changeJournal('a', (j) => j), code('read-only'));
  const w = await world({}, { a: '' });
  w.storage.files = Object.create(null);
  await assert.rejects(w.repo.changeJournal('a', () => ({ entries: [entry('e')], changes: [] })), code('gone'));
  assert.deepEqual(Object.keys(w.storage.files), []);
});

test('no journal: empty, and no problem', async () => {
  const w = await world({}, { a: '' });
  assert.deepEqual(await w.repo.journal('a'), { data: { entries: [], changes: [] }, problems: [], blocked: false, waiting: [] });
});

/* ---------- what the review of TABS's journals found (Gate D) ---------- */

const read = (s, id) => { const f = s.files[JP(id)]; if (!f) return null; const d = io.parseFile(JP(id), f.text).data; return { entries: d.entries, changes: d.changes }; };
const short = (j) => j && j.entries.map((e) => e.text).concat(j.changes.map((c) => [c.field, c.from, c.to].join('|')));
const no = (p, name, re) => assert.rejects(p, (e) => { assert.equal(e.code, name, e.stack); if (re) assert.match(e.message, re); return true; });
// as a service saves: the fields changed, and a note of what that changed
const save_task = (repo, actor, id, fields) => {
  const names = DJ.namesOf(repo.model, ''), who = { at: repo.instant(), by: actor.person, by_name: 'CSA' };
  return repo.save([{ kind: 'task', id, data: Object.assign({}, repo.model.task.get(id), fields), note: (was, now) => DJ.changesOf(was, now, names, who) }]);
};

// What could not be written was tried again with every save, of any task, without a look at whether its own task was
// still there: a task deleted elsewhere got a journal again, which nothing removes.
test('lines that wait are not written for a task whose file is gone, and are once it is back; a reading drops them', async () => {
  const w = await world({}, { a: '', b: '' });
  w.storage.fail = (p) => /journal/.test(p);
  await save_task(w.repo, EDITOR, 'a', { title: 'One' });
  w.storage.fail = null;
  const gone = w.storage.files[T('a')];
  delete w.storage.files[T('a')];
  await save_task(w.repo, EDITOR, 'b', { title: 'Two' });
  assert.deepEqual([w.storage.files[JP('a')], w.repo.unnoted.get('a').lines.length, short(read(w.storage, 'b'))], [undefined, 1, ['title|Task b|Two']]);
  // a file that can't be asked for is not taken for one that is there
  const rd = w.storage.read;
  w.storage.read = async function (p, n) { if (p === T('a')) throw new Error('in use'); return rd.call(this, p, n); };
  w.storage.files[T('a')] = gone;
  await save_task(w.repo, EDITOR, 'b', { title: 'Three' });
  assert.deepEqual([w.storage.files[JP('a')], w.repo.unnoted.get('a').lines.length], [undefined, 1]);
  w.storage.read = rd;
  await save_task(w.repo, EDITOR, 'b', { title: 'Four' });
  assert.deepEqual([short(read(w.storage, 'a')), w.repo.unnoted.size], [['title|Task a|One'], 0], 'it was only late');
  w.storage.fail = (p) => /journal/.test(p);
  await save_task(w.repo, EDITOR, 'a', { title: 'Two' });
  w.storage.fail = null;
  delete w.storage.files[T('a')];
  await w.repo.refresh();
  assert.deepEqual([w.repo.unnoted.size, short(read(w.storage, 'a'))], [0, ['title|Task a|One']]);
});

test('a task that was written although its write failed is noted; one that was not written is not', async () => {
  for (const answer of ['overwrite', 'reload']) {
    const w = await world({}, { a: 'status = "todo"\n', b: '' }), write = w.storage.write.bind(w.storage);
    let once = true;
    w.storage.write = async (p, t) => { const r = await write(p, t); if (p === T('a') && once) { once = false; throw new Error('the answer was lost'); } return r; };
    await no(save_task(w.repo, ADMIN, 'a', { title: 'Renamed', status: 'doing' }), 'write', /could not be saved: the answer was lost/);
    assert.deepEqual(short(read(w.storage, 'a')), ['title|Task a|Renamed', 'status|todo|doing'], answer);
    await no(save_task(w.repo, ADMIN, 'a', { title: 'Renamed', status: 'doing' }), 'conflict');
    if (answer === 'overwrite') await save_task(forcing(w.repo), ADMIN, 'a', { title: 'Renamed', status: 'doing' }); else await w.repo.load();
    await w.repo.refresh();
    assert.deepEqual([short(read(w.storage, 'a')), w.repo.unnoted.size], [['title|Task a|Renamed', 'status|todo|doing'], 0], 'once: ' + answer);
  }
  // not written; written by somebody else at that moment; and what can't be read back is not taken for written
  for (const how of ['before', 'other', 'unread']) {
    const w = await world({}, { a: '' }), write = w.storage.write.bind(w.storage), rd = w.storage.read.bind(w.storage);
    let failed = false;
    w.storage.write = async (p, t) => { if (p !== T('a')) return write(p, t); failed = true; if (how === 'other') await write(p, 'schema = 1\ntitle = "Theirs"\n'); throw new Error('disk full'); };
    if (how === 'unread') { w.storage.write = async (p, t) => { const r = await write(p, t); if (p === T('a')) { failed = true; throw new Error('lost'); } return r; }; w.storage.read = async (p, m) => { if (failed && p === T('a')) throw new Error('in use'); return rd(p, m); }; }
    await no(save_task(w.repo, ADMIN, 'a', { title: 'Renamed' }), 'write');
    assert.deepEqual([read(w.storage, 'a'), w.repo.unnoted.size, w.repo.unsure.size], [null, 0, how === 'unread' ? 1 : 0], how);
    // what could not be read back is looked at by the next reading that can, once
    await w.repo.refresh();
    assert.deepEqual([read(w.storage, 'a'), w.repo.unsure.size], [null, how === 'unread' ? 1 : 0], how + ', still not read');
    failed = false;
    if (how === 'unread' && w.storage.files[T('a')]) w.storage.files[T('a')].lastModified += 5;
    await w.repo.refresh();
    assert.deepEqual([short(read(w.storage, 'a')), w.repo.unnoted.size, w.repo.unsure.size], [how === 'unread' ? ['title|Task a|Renamed'] : null, 0, 0], how + ', read again');
  }
  // with lines that waited, which the journal may have: each once
  const k = await world({}, { a: '' }), kw = k.storage.write.bind(k.storage), kr = k.storage.read.bind(k.storage);
  let lost = false;
  k.storage.write = async (p, t) => { const r = await kw(p, t); if (/journal/.test(p)) throw new Error('lost'); if (p === T('a') && t.includes('Two')) { lost = true; throw new Error('lost'); } return r; };
  k.storage.read = async (p, m) => { if (lost) throw new Error('no answer'); return kr(p, m); };
  await save_task(k.repo, ADMIN, 'a', { title: 'One' });
  await no(save_task(k.repo, ADMIN, 'a', { title: 'Two' }), 'write');
  assert.deepEqual([short(read(k.storage, 'a')), k.repo.unnoted.get('a').lines.length, k.repo.unsure.size], [['title|Task a|One'], 1, 1]);
  lost = false; k.storage.write = kw;
  // also by a reading that keeps the file as it was read, as that of a save over the text its form was drawn from
  await k.repo.refresh({ hold: [T('a')] });
  assert.deepEqual([short(read(k.storage, 'a')), k.repo.unnoted.size, k.repo.unsure.size, k.repo.model.task.get('a').title], [['title|Task a|One', 'title|One|Two'], 0, 0, 'One']);
  // saved again before any reading: what the folder holds then tells whether the first write was done, and it is noted once
  for (const done of [false, true]) {
    const z = await world({}, { a: '' }), zw = z.storage.write.bind(z.storage), zr = z.storage.read.bind(z.storage);
    let off = false;
    z.storage.write = async (p, t) => { if (p !== T('a') || off === null) return zw(p, t); off = true; if (done) await zw(p, t); throw new Error('lost'); };
    z.storage.read = async (p, m) => { if (off) throw new Error('no answer'); return zr(p, m); };
    await no(save_task(z.repo, ADMIN, 'a', { title: 'Renamed' }), 'write');
    assert.equal(z.repo.unsure.size, 1, String(done));
    off = null;
    z.at('2027-01-05T11:00:00Z');
    if (done) { await no(save_task(z.repo, ADMIN, 'a', { title: 'Renamed' }), 'conflict'); assert.equal(z.repo.unsure.size, 0); await save_task(forcing(z.repo), ADMIN, 'a', { title: 'Renamed', priority: 'high' }); } else await save_task(z.repo, ADMIN, 'a', { title: 'Renamed' });
    await z.repo.refresh();
    const j = read(z.storage, 'a');
    assert.deepEqual([short(j), j.changes.map((c) => c.at), z.repo.unnoted.size, z.repo.unsure.size],
      done ? [['title|Task a|Renamed', 'priority|none|high'], [NOW, '2027-01-05T11:00:00Z'], 0, 0] : [['title|Task a|Renamed'], ['2027-01-05T11:00:00Z'], 0, 0], String(done));
  }
  // found otherwise by that reading, it is a change made elsewhere, which is not noted
  const u = await world({}, { a: '' }), uw = u.storage.write.bind(u.storage), ur = u.storage.read.bind(u.storage);
  let down = false;
  u.storage.write = async (p, t) => { const r = await uw(p, t); if (p === T('a')) { down = true; throw new Error('lost'); } return r; };
  u.storage.read = async (p, m) => { if (down && p === T('a')) throw new Error('in use'); return ur(p, m); };
  await no(save_task(u.repo, ADMIN, 'a', { title: 'Renamed' }), 'write');
  down = false;
  await uw(T('a'), 'schema = 1\ntitle = "Theirs"\n');
  await u.repo.refresh();
  assert.deepEqual([read(u.storage, 'a'), u.repo.unnoted.size, u.repo.unsure.size, u.repo.model.task.get('a').title], [null, 0, 0, 'Theirs']);
  // the second of two: the first is noted as before, and the second as it is found
  const w = await world({}, { b: 'position = 1\n', c: 'position = 2\n' }), write = w.storage.write.bind(w.storage), m = w.repo.model;
  w.storage.write = async (p, t) => { const r = await write(p, t); if (p === T('c')) throw new Error('lost'); return r; };
  const line = (was, now) => [{ at: NOW, by: '1', by_name: 'CSA', field: 'title', from: was.title, to: now.title }];
  await no(w.repo.save(['b', 'c'].map((id) => ({ kind: 'task', id, data: Object.assign({}, m.task.get(id), { title: 'New ' + id }), note: line }))), 'partial');
  assert.deepEqual([short(read(w.storage, 'b')), short(read(w.storage, 'c'))], [['title|Task b|New b'], ['title|Task c|New c']]);
});

// A change that could not be told (a defect) is said by its reason in `unnoted`. When older lines of the same task
// were written by that same save, the reason went with them.
test('the reason of a change that could not be told stays to be said, also when older lines of the task were written then', async () => {
  const w = await world({}, { a: '' });
  const save = (title, note) => w.repo.save([{ kind: 'task', id: 'a', data: Object.assign({}, w.repo.model.task.get('a'), { title }), note }]);
  const good = (was, now) => [{ at: NOW, by: '1', by_name: 'CSA', field: 'title', from: was.title, to: now.title }];
  w.storage.fail = (p) => /journal/.test(p);
  await save('One', good);
  w.storage.fail = null;
  await save('Two', () => { throw new Error('what changed could not be told'); });
  assert.deepEqual([short(read(w.storage, 'a')), w.repo.unnoted.get('a')], [['title|Task a|One'], { lines: [], why: 'what changed could not be told' }]);
  assert.deepEqual((await w.repo.journal('a')).waiting, []);
  await save('Three', good);
  assert.deepEqual([short(read(w.storage, 'a')), w.repo.unnoted.size], [['title|Task a|One', 'title|Two|Three'], 0], 'said until the next save');
  // and while the journal still can't be written, through the saves that follow
  const v = await world({}, { a: '' });
  const put = (title, note) => v.repo.save([{ kind: 'task', id: 'a', data: Object.assign({}, v.repo.model.task.get('a'), { title }), note }]);
  v.storage.fail = (p) => /journal/.test(p);
  await put('One', good);
  await put('Two', () => { throw new Error('what changed could not be told'); });
  await put('Three', good);
  assert.deepEqual([v.repo.unnoted.get('a').lines.length, v.repo.unnoted.get('a').why], [2, 'tasks/journal/a.toml could not be saved: disk full']);
  v.storage.fail = null;
  await v.repo.refresh();
  assert.deepEqual([short(read(v.storage, 'a')), v.repo.unnoted.get('a')], [['title|Task a|One', 'title|Two|Three'], { lines: [], why: 'what changed could not be told' }]);
  // and further readings leave it for the page to say, until the next save (found while the page was built)
  await v.repo.refresh(); await v.repo.refresh();
  assert.deepEqual(v.repo.unnoted.get('a'), { lines: [], why: 'what changed could not be told' });
  await put('Four', good);
  assert.equal(v.repo.unnoted.size, 0);
});

/* ---------- the folder of contracts and tasks ---------- */

const CONTRACT = 'schema = 1\nnumber = "K-1"\n';
const contract = (repo, name) => ({ kind: 'contract', id: 'a', data: Object.assign({}, repo.model.contract.get('a'), { name }) });

// @relation(TSK-0018, scope=function)
test('a contract with the id of a task is not that task: its save writes no line for one that is gone, and settles nothing', async () => {
  const w = await world({ 'contracts/a.toml': CONTRACT }, { a: '' });
  w.storage.fail = (p) => /journal/.test(p);
  await rename(w.repo, 'a', 'One');
  w.storage.fail = null;
  const task = w.storage.files[T('a')];
  delete w.storage.files[T('a')];
  await w.repo.save([contract(w.repo, 'x')]);
  assert.deepEqual([noted(w, 'a'), w.repo.unnoted.get('a').lines.length], [null, 1]);
  w.storage.files[T('a')] = task;
  await w.repo.save([contract(w.repo, 'y')]);
  assert.deepEqual([noted(w, 'a'), waiting(w.repo)], [['Task a>One'], []], 'the save of a contract takes the lines that wait along');
  // a task written although its write failed is looked at by a reading, not by the save of the contract
  const write = w.storage.write, rd = w.storage.read;
  let down = false;
  w.storage.write = async (p, t) => { const r = await write(p, t); if (p === T('a')) { down = true; throw new Error('lost'); } return r; };
  w.storage.read = async function (p, n) { if (down && p === T('a')) throw new Error('in use'); return rd.call(this, p, n); };
  await assert.rejects(rename(w.repo, 'a', 'Two'), code('write'));
  await w.repo.save([contract(w.repo, 'z')]);
  assert.equal(w.repo.unsure.size, 1);
  down = false;
  await w.repo.refresh();
  assert.deepEqual([noted(w, 'a'), w.repo.unsure.size], [['Task a>One', 'One>Two'], 0]);
});

// @relation(TSK-0018, scope=function)
test('a note on what is no task is not asked for; a save of a contract with a new picture goes on as before', async () => {
  const w = await world({ 'contracts/a.toml': CONTRACT }, {}), bytes = Uint8Array.from([1]);
  await w.repo.save([{ kind: 'image', id: 'p', ext: 'png', bytes }, Object.assign(contract(w.repo, 'x'), { note: () => { throw new Error('not for a contract'); } })]);
  assert.deepEqual([w.writes, w.repo.unnoted.size], [['images/p.png', 'contracts/a.toml'], 0]);
  w.storage.fail = (p) => /^contracts/.test(p);
  await assert.rejects(w.repo.save([{ kind: 'image', id: 'q', ext: 'png', bytes }, contract(w.repo, 'y')]), code('partial'));
  w.storage.fail = () => true;
  await assert.rejects(w.repo.save([{ kind: 'image', id: 'r', ext: 'png', bytes }]), code('write'));
  assert.deepEqual([w.repo.unnoted.size, w.repo.unsure.size], [0, 0]);
});

// @relation(TSK-0018, scope=function)
test('the lines of a task whose file is no longer understood wait for it, and are not dropped', async () => {
  const w = await world({}, { a: '' });
  w.storage.fail = (p) => /journal/.test(p);
  await rename(w.repo, 'a', 'One');
  const good = w.text('a');
  await w.outside(T('a'), 'not TOML');
  await w.repo.refresh();
  assert.deepEqual([w.repo.model.task.has('a'), w.repo.unnoted.get('a').lines.length], [false, 1]);
  await assert.rejects(w.repo.removeJournal('a'), code('folder'));
  w.storage.fail = null;
  await w.outside(T('a'), good);
  await w.repo.refresh();
  assert.deepEqual([noted(w, 'a'), waiting(w.repo)], [['Task a>One'], []]);
});

// @relation(TSK-0012, scope=function)
test('removeJournal: only of a task that is gone, whatever it holds, with the lines that wait; the warning goes with it', async () => {
  const w = await world({ [JP('a')]: 'not TOML' }, { a: '', b: '' });
  await assert.rejects(w.repo.removeJournal('a'), code('folder'));
  w.storage.fail = (p) => /journal/.test(p);
  await rename(w.repo, 'a', 'One');
  await w.repo.save([{ kind: 'task', id: 'a', remove: true }]);
  assert.deepEqual(w.repo.model.problems.map((p) => p.file), [JP('a')]);
  await assert.rejects(w.repo.removeJournal('a'), (e) => e.code === 'write' && /could not be removed: disk full/.test(e.message));
  w.storage.fail = null;
  assert.equal(await w.repo.removeJournal('a'), true);
  assert.deepEqual([w.storage.files[JP('a')], w.repo.model.problems, w.repo.unnoted.size, w.repo.journals.size], [undefined, [], 0, 0]);
  assert.equal(await w.repo.removeJournal('a'), false);
  assert.equal(await w.repo.removeJournal('never'), false);
  await assert.rejects(w.repo.removeJournal('../a'), /Not an id/);
});

// @relation(INT-0002, scope=function)
test('a repository of the tasks alone writes the journals of its folder', async () => {
  const w = await world({}, { a: '' }), repo = new Repo(w.storage, { only: require('../app/js/ui/tasks-folder.js').KINDS });
  await repo.load();
  await rename(repo, 'a', 'One');
  assert.deepEqual([noted(w, 'a'), [...repo.journals], repo.model.problems], [['Task a>One'], ['a'], []]);
  await repo.changeJournal('a', (j) => ({ entries: j.entries.concat(entry('e')), changes: j.changes }));
  assert.equal((await repo.journal('a')).data.entries.length, 1);
  assert.deepEqual(await repo.refresh(), { changed: [], added: [], removed: [] });
});

/* ---------- what the review of the journals here found (Gate A) ---------- */

const add = (id) => (j) => ({ entries: j.entries.concat(entry(id)), changes: j.changes });
const ids = (s, id) => read(s, id).entries.map((e) => e.id);
// The write of the task `a` is done and then fails, and its file can't be read back until `back()`
const lostWrite = (w) => {
  const write = w.storage.write, rd = w.storage.read;
  let down = false;
  w.storage.write = async (p, t) => { const r = await write(p, t); if (p === T('a')) { down = true; throw new Error('lost'); } return r; };
  w.storage.read = async function (p, n) { if (down && p === T('a')) throw new Error('in use'); return rd.call(this, p, n); };
  return () => { down = false; w.storage.write = write; };
};

// @relation(INT-0016, scope=function)
test('a journal is never saved as a file: not written over, not made and not removed by a save, forced or not', async () => {
  const theirs = io.serialize('journal', { entries: [entry('theirs')], changes: [] });
  const only = require('../app/js/ui/tasks-folder.js').KINDS;
  for (const opts of [undefined, { only }]) {
    for (const text of [theirs, 'not TOML', null]) {
      const w = await world({ [JP('a')]: text }, { a: '' }), repo = opts ? new Repo(w.storage, opts) : w.repo;
      await repo.load();
      const put = { kind: 'journal', id: 'a', data: { entries: [entry('mine')], changes: [] } };
      for (const change of [put, { kind: 'journal', id: 'a', remove: true }]) {
        for (const how of [undefined, { force: true }]) await assert.rejects(repo.save([change], how), code('blocked'));
        // with a task beside it: nothing of the save is written
        await assert.rejects(repo.save([{ kind: 'task', id: 'a', data: repo.model.task.get('a') }, change]), code('blocked'));
      }
      assert.deepEqual([(w.storage.files[JP('a')] || {}).text, w.writes], [text === null ? undefined : text, []]);
    }
  }
});

// @relation(INT-0016, scope=function)
test('removeJournal asks the folder: a task that is back keeps its journal, and one that can\'t be asked for too', async () => {
  const w = await world({}, { a: '' });
  await rename(w.repo, 'a', 'One');
  const text = w.text('a');
  await w.repo.save([{ kind: 'task', id: 'a', remove: true }]);
  await w.outside(T('a'), text); // brought back by a synchronisation, not read yet
  await assert.rejects(w.repo.removeJournal('a'), code('folder'));
  assert.deepEqual(noted(w, 'a'), ['Task a>One']);
  await w.storage.remove(T('a'));
  const rd = w.storage.read;
  w.storage.read = async function (p, n) { if (p === T('a')) throw new Error('in use'); return rd.call(this, p, n); };
  await assert.rejects(w.repo.removeJournal('a'), (e) => e.code === 'write' && /could not be read to check it.*in use/.test(e.message));
  assert.deepEqual(noted(w, 'a'), ['Task a>One']);
  w.storage.read = rd;
  assert.equal(await w.repo.removeJournal('a'), true);
  // the lines that wait for a task that is back are kept, and written
  const k = await world({}, { a: '' });
  k.storage.fail = (p) => /journal/.test(p);
  await rename(k.repo, 'a', 'One');
  const back = k.text('a');
  await k.repo.save([{ kind: 'task', id: 'a', remove: true }]);
  k.storage.fail = null;
  await k.outside(T('a'), back);
  await assert.rejects(k.repo.removeJournal('a'), code('folder'));
  await k.repo.refresh();
  assert.deepEqual([noted(k, 'a'), waiting(k.repo)], [['Task a>One'], []]);
});

// @relation(STO-0048, scope=function)
test('a journal whose name another file has in other capitals is not written nor removed', async () => {
  const theirs = io.serialize('journal', { entries: [entry('theirs')], changes: [] });
  const w = await world({ 'tasks/journal/A.toml': theirs }, { a: '', b: '' });
  // a disk that ignores capitals gives that file for this name
  const s = w.storage, real = (p) => Object.keys(s.files).find((k) => k.toLowerCase() === p.toLowerCase()) || p;
  for (const op of ['read', 'write', 'remove']) { const f = s[op].bind(s); s[op] = (p, x) => f(real(p), x); }
  await rename(w.repo, 'a', 'One');
  assert.match(w.text('a'), /"One"/, 'the task is saved');
  assert.match(waiting(w.repo)[0][2], /tasks\/journal\/A\.toml is the same file written with other capitals/);
  await assert.rejects(w.repo.changeJournal('a', add('e')), code('blocked'));
  await w.repo.save([{ kind: 'task', id: 'a', remove: true }]);
  await assert.rejects(w.repo.removeJournal('a'), code('blocked'));
  assert.equal(s.files['tasks/journal/A.toml'].text, theirs);
  await rename(w.repo, 'b', 'Other');
  assert.deepEqual(noted(w, 'b'), ['Task b>Other'], 'the journals of other tasks are written');
});

// @relation(TSK-0018, scope=function)
test('a note that throws when a lost write is settled: its reason is kept, by a reading and by the next save', async () => {
  for (const by of ['reading', 'save']) {
    const w = await world({}, { a: '' }), back = lostWrite(w);
    let calls = 0;
    await assert.rejects(w.repo.save([{ kind: 'task', id: 'a', data: Object.assign({}, w.repo.model.task.get('a'), { title: 'One' }), note: () => { calls++; throw new Error('a defect'); } }]), code('write'));
    back();
    if (by === 'reading') await w.repo.refresh(); else await w.repo.save([{ kind: 'task', id: 'a', data: Object.assign({}, w.repo.model.task.get('a'), { title: 'Two' }) }], { force: true });
    assert.deepEqual([calls, waiting(w.repo)], [1, [['a', 0, 'a defect']]], by);
    await w.repo.refresh();
    assert.deepEqual(waiting(w.repo), [['a', 0, 'a defect']], by + ', said until the next save');
    await rename(w.repo, 'a', 'Three');
    assert.equal(w.repo.unnoted.size, 0, by);
  }
});

// @relation(TSK-0018, scope=function)
test('an older reason stays to be said when the lines of a lost write are settled, by a reading and by the next save', async () => {
  for (const by of ['reading', 'save']) for (const older of [false, true]) {
    const w = await world({}, { a: '' }), put = (title, note) => w.repo.save([{ kind: 'task', id: 'a', data: Object.assign({}, w.repo.model.task.get('a'), { title }), note }]);
    const good = (was, now) => [line(now.title, was.title)];
    if (older) { w.storage.fail = (p) => /journal/.test(p); await put('Zero', good); w.storage.fail = null; w.storage.fail = (p) => /journal/.test(p); }
    await put('One', () => { throw new Error('a defect'); });
    w.storage.fail = null;
    const back = lostWrite(w);
    await assert.rejects(put('Two', good), code('write'));
    back();
    if (by === 'reading') await w.repo.refresh(); else await w.repo.save([{ kind: 'task', id: 'a', data: Object.assign({}, w.repo.model.task.get('a'), { title: 'Two' }) }], { force: true });
    const what = by + (older ? ', with older lines waiting' : '');
    assert.deepEqual([noted(w, 'a'), waiting(w.repo)], [(older ? ['Task a>Zero'] : []).concat('One>Two'), [['a', 0, 'a defect']]], what);
  }
});

/* tests of Gate A for what was already right */

// @relation(TSK-0018, scope=function)
test('two saves with no reading between, after a journal write that was done and failed: nothing twice', async () => {
  const w = await world({}, { a: '' }), write = w.storage.write;
  w.storage.write = async (p, t) => { const r = await write(p, t); if (/journal/.test(p)) throw new Error('cut after'); return r; };
  await rename(w.repo, 'a', 'One');
  w.storage.write = write;
  await rename(w.repo, 'a', 'Two');
  assert.deepEqual([noted(w, 'a'), waiting(w.repo)], [['Task a>One', 'One>Two'], []]);
});

// @relation(TSK-0018, scope=function)
test('lines never written are kept when a later write of the task is lost and settled', async () => {
  const w = await world({}, { a: '' });
  w.storage.fail = (p) => /journal/.test(p);
  await rename(w.repo, 'a', 'One');
  const back = lostWrite(w);
  await assert.rejects(rename(w.repo, 'a', 'Two'), code('write'));
  back();
  w.storage.fail = null;
  await w.repo.refresh();
  assert.deepEqual([noted(w, 'a'), waiting(w.repo)], [['Task a>One', 'One>Two'], []]);
});

// @relation(TSK-0018, scope=function)
test('a save that removes a task with lines waiting makes no journal of it', async () => {
  const w = await world({}, { a: '' });
  w.storage.fail = (p) => /journal/.test(p);
  await rename(w.repo, 'a', 'One');
  w.storage.fail = null;
  await w.repo.save([{ kind: 'task', id: 'a', remove: true }]);
  assert.equal(w.storage.files[JP('a')], undefined);
  await w.repo.refresh();
  assert.deepEqual([w.storage.files[JP('a')], waiting(w.repo)], [undefined, []]);
});

// @relation(TSK-0016, scope=function)
test('an entry for a task deleted elsewhere, or that can\'t be asked for, is refused and the journal stays', async () => {
  const theirs = io.serialize('journal', { entries: [entry('e0')], changes: [] });
  const w = await world({ [JP('a')]: theirs }, { a: '', b: '' }), rd = w.storage.read;
  w.storage.read = async function (p, n) { if (p === T('a')) throw new Error('in use'); return rd.call(this, p, n); };
  await assert.rejects(w.repo.changeJournal('a', add('e1')), (e) => e.code === 'write' && /could not be read to check it.*in use/.test(e.message));
  w.storage.read = rd;
  await w.storage.remove(T('a'));
  await assert.rejects(w.repo.changeJournal('a', add('e1')), code('folder'));
  assert.deepEqual(ids(w.storage, 'a'), ['e0']);
});

// @relation(INT-0016, scope=function)
test('a folder open for reading only: no journal is removed', async () => {
  const text = old('x'), repo = new Repo(new FileListStorage([{ webkitRelativePath: 'data/' + JP('a'), size: text.length, lastModified: 1, arrayBuffer: async () => new TextEncoder().encode(text).buffer }]));
  await repo.load();
  await assert.rejects(repo.removeJournal('a'), code('read-only'));
});

test('the changes of a journal are written in the order of their moments, equal ones as they came', () => {
  const at = (moment, to) => Object.assign(line(to), { at: moment });
  const text = io.serialize('journal', { entries: [], changes: [at('2027-01-07T10:00:00Z', 'c'), at(AT, 'b'), at(AT, 'a')] });
  assert.deepEqual(io.parseFile(JP('a'), text).data.changes.map((c) => c.to), ['b', 'a', 'c']);
});
