// The shell (app/js/main.js, over shell-harness.js) in what it does so that nothing is lost or done unseen: a form typed in
// or refused (UI-0032), a save compared with the text its form was drawn from (STO-0050), an action of a row compared with
// what the page showed (STO-0047), what a message offers (UI-0033), one action at a time (UI-0034) and the refresh each
// minute (STO-0051). Most of it is TABS's own tests, with its pages' addresses replaced by ours and, in place of its
// services, S below; the last part is what only this application has.
// @relation(UI-0032, scope=file)
// @relation(UI-0033, scope=file)
// @relation(UI-0034, scope=file)
// @relation(STO-0047, scope=file)
// @relation(STO-0050, scope=file)
// @relation(STO-0051, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { withTasks, texts } = require('./example.js');
const { MemoryStorage } = require('../app/js/storage.js');
const { El, formEl, shell, settle, H } = require('./shell-harness.js');
const C = require('../app/js/services/common.js');
const E = require('../app/js/repo.js').RepoError;

const T1 = 'tasks/items/1.toml';
const outside = (s, p, from, to) => { const old = s.storage.files[p].text; s.storage.files[p] = { text: old.replace(from, to), lastModified: ++s.storage.clock }; assert.notEqual(s.storage.files[p].text, old); };
const plain = (x) => JSON.parse(JSON.stringify(x));
const pathOf = (id) => 'tasks/items/' + id + '.toml';

// Saves of a task as TABS's services make them (they come with its pages): the text the form was drawn from (`seen`), and
// an action of a row refused when the page showed another text (`shown`).
const put = (repo, id, more, opts) => repo.save([{ kind: 'task', id, data: Object.assign({}, repo.model.task.get(id), more) }], opts);
const S = {
  async save_task(repo, actor, id, values, seen) {
    if (!values.title) throw C.formError({ title: ['This field is required.'] });
    await put(repo, id, { title: values.title, notes: values.notes || '' }, seen === undefined ? undefined : { seen: { [pathOf(id)]: seen } });
  },
  async complete_task(repo, actor, id, shown) {
    const t = repo.model.task.get(id), was = t.status;
    if (shown !== undefined && shown !== repo.seen('task', id)) {
      throw C.ServiceError("'" + t.title + "' was changed since this page showed it, so nothing was done.", { name: 'Changed' });
    }
    await put(repo, id, { status: 'done' });
    return { task: t, undo: { id, was } };
  },
  undo_complete: async (repo, actor, undo) => { await put(repo, undo.id, { status: undo.was }); }
};
// The page of a task's form: it asks for the text it is drawn from, and saves with it.
function taskForm(s, id) {
  let drawn;
  s.behaviour.render = (ctx) => {
    const t = ctx.model.task.get(id);
    ctx.seen('task', id);
    drawn = formEl('f', ctx.fill('f', { title: t.title, notes: t.notes || '' }));
    return H.html`<p>form</p>`;
  };
  s.ids.view.find = (q) => (q === 'form[data-form="f"]' ? [drawn] : []);
  s.behaviour.form = async (ctx, values) => {
    const t = await ctx.run((repo) => S.save_task(repo, ctx.actor, id, values, ctx.seen('task', id)), { form: 'f', values, fields: ['title', 'notes'] });
    if (t) ctx.done('Saved.', '#/tenders');
  };
}

// @relation(UI-0021, scope=function)
test('a delete held back by many records names twenty and says how many more', async () => {
  const s = await shell(withTasks()), t = s.last().ctx.model.contracts[0];
  s.behaviour.action = (ctx) => ctx.run(() => { throw C.ServiceError('Used.', { blockers: Array(23).fill(t) }); });
  await s.click({ 'data-action': 'act' });
  assert.equal((s.messages()[0].match(/<a /g) || []).length, 20);
  assert.match(s.messages()[0], / and 3 more<\/p>$/);
});

// @relation(UI-0033, scope=function)
test('Undo: offered with the confirmation, works after another action, and only once', async () => {
  const s = await shell(withTasks());
  const complete = (id) => async (ctx) => {
    const r = await ctx.run((repo) => S.complete_task(repo, ctx.actor, id));
    if (r) ctx.done('Completed.', null, 'success', { label: 'Undo', run: async (c) => { if (await c.run((repo) => S.undo_complete(repo, c.actor, r.undo))) c.done('Undone.'); } });
  };
  const status = (id) => s.w.CM.shell.repo.model.task.get(id).status;
  s.behaviour.action = complete('1');
  await s.click({ 'data-action': 'act' });
  const n = /data-action="offer" data-offer="(\d+)">Undo<\/button><\/p>$/.exec(s.messages()[0])[1];
  s.behaviour.action = complete('2');
  await s.click({ 'data-action': 'act' });
  assert.deepEqual([status('1'), status('2')], ['done', 'done']);
  await s.click({ 'data-action': 'offer', 'data-offer': n });
  assert.deepEqual([status('1'), status('2')], ['doing', 'done']);
  const drawn = s.pageCalls.length;
  for (const k of [n, '999', 'constructor']) await s.click({ 'data-action': 'offer', 'data-offer': k });
  assert.equal(s.pageCalls.length, drawn, 'a second press, or a number nobody gave, does nothing');
});

// @relation(UI-0021, scope=function)
test('a refused form is drawn again with what was typed, and an error no field shows is said in the page', async () => {
  const s = await shell(withTasks(), { hash: '#/tenders/new' });
  s.behaviour.form = (ctx, values) => ctx.run(() => { throw C.formError({ title: ['This field is required.'], repeat: ['Something else is wrong.'] }); }, { form: 'f', values, fields: ['title'] });
  await s.submit(formEl('f', { title: '', notes: 'typed' }));
  const ctx = s.last().ctx;
  assert.deepEqual(plain(ctx.fill('f', { title: 'stored', notes: 'stored' })), { title: '', notes: 'typed' });
  assert.deepEqual(plain(ctx.errors('f')), { title: ['This field is required.'], repeat: ['Something else is wrong.'] });
  assert.deepEqual(plain(ctx.fill('other', { a: 1 })), { a: 1 }, 'another form of the page is its own');
  assert.deepEqual(plain(ctx.errors('other')), {});
  assert.deepEqual(s.messages(), ['<p class="msg error" role="status">Something else is wrong.</p>'], 'the field shows its own');
  // it is something to lose; a new view, once agreed, forgets it
  s.answers.push(true);
  s.w.auto = true;
  await s.click({ href: '#/tenders' });
  assert.equal(s.asked.length, 1);
  assert.equal(s.last().name, 'tenders:list');
  assert.equal(s.last().ctx.form, null);
});

// @relation(STO-0050, scope=function)
// @relation(STO-0044, scope=function)
test('a form is compared with the text it was drawn from, also after it was refused and the folder read again', async () => {
  const s = await shell(withTasks(), { hash: '#/tenders/1/edit' });
  taskForm(s, '1');
  await s.hash('#/tenders/1/edit');
  await s.submit(formEl('f', { title: ['Old', ''], notes: 'n' })); // refused: no title
  assert.equal(s.conflicts.length, 0);
  outside(s, T1, /^priority = .*$/m, 'priority = "low"');
  await s.w.CM.shell.repo.refresh(); // read by another action: the form still shows the older record
  await s.submit(formEl('f', { title: ['', 'Mine'], notes: 'n' }));
  assert.equal(s.conflicts.length, 1);
  assert.equal(s.conflicts[0][1], true, 'one task: it may be overwritten');
  assert.match(s.storage.files[T1].text, /priority = "low"/, 'Cancel: nothing is written');
  s.choices.push('overwrite');
  await s.submit(formEl('f', { title: ['', 'Mine'], notes: 'n' }));
  assert.match(s.storage.files[T1].text, /^title = "Mine"$/m);
  assert.equal(s.location.hash, '#/tenders');
});

// @relation(STO-0044, scope=function)
test('overwrite is offered, and done, only when the conflict allows it', async () => {
  const s = await shell(withTasks());
  let forced = 0;
  s.behaviour.action = (ctx) => ctx.run((repo) => { if (repo !== ctx.repo) forced++; throw E('conflict', 'changed', { paths: ['people.toml'], overwrite: false }); });
  s.choices.push('overwrite');
  await s.click({ 'data-action': 'act' });
  assert.deepEqual(plain(s.conflicts), [['changed', false]]);
  assert.deepEqual(s.waited, [false], 'while the person is asked, nothing is working');
  assert.equal(forced, 0);
});

// @relation(UI-0032, scope=function)
test('Reload shows the record as it is now, and what the person had changed is one click away, their fields only', async () => {
  const s = await shell(withTasks(), { hash: '#/tenders/2/edit' });
  taskForm(s, '2');
  await s.hash('#/tenders/2/edit');
  outside(s, 'tasks/items/2.toml', /^notes = .*$/m, 'notes = "theirs"');
  s.choices.push('reload');
  await s.submit(formEl('f', { title: ['Rever a proposta de renovação', 'Mine'], notes: 'old notes' }));
  assert.equal(s.last().ctx.form, null, 'the record as it is now');
  assert.match(s.messages()[0], /^<p class="msg warning" role="status">The folder was read again; your change was not saved\. <button type="button" data-action="offer" data-offer="\d+">Put back what I typed<\/button><\/p>$/);
  await s.click({ 'data-action': 'offer', 'data-offer': /data-offer="(\d+)"/.exec(s.messages()[0])[1] });
  const values = plain(s.last().ctx.fill('f', { title: 'stored', notes: 'theirs' }));
  assert.deepEqual(values, { title: 'Mine', notes: 'theirs' });
  // saved now without a question: the form was drawn from the text as it is
  await s.submit(formEl('f', { title: 'Mine', notes: 'theirs' }));
  assert.equal(s.conflicts.length, 1);
  assert.match(s.storage.files['tasks/items/2.toml'].text, /^title = "Mine"$/m);
  assert.match(s.storage.files['tasks/items/2.toml'].text, /^notes = "theirs"$/m);
});

// @relation(UI-0032, scope=function)
test('Reload after a second refusal still knows what was changed before the first; an action has nothing to put back', async () => {
  const s = await shell(withTasks(), { hash: '#/tenders/2/edit' });
  taskForm(s, '2');
  await s.hash('#/tenders/2/edit');
  await s.submit(formEl('f', { title: ['Rever', ''], notes: ['old', 'mine'] })); // refused: the form now shows what was typed
  outside(s, 'tasks/items/2.toml', 'priority = "urgent"', 'priority = "low"');
  s.choices.push('reload');
  await s.submit(formEl('f', { title: ['', 'New'], notes: 'mine' })); // notes unchanged since the refusal
  await s.click({ 'data-action': 'offer', 'data-offer': /data-offer="(\d+)"/.exec(s.messages()[0])[1] });
  assert.deepEqual(plain(s.last().ctx.fill('f', {})), { title: 'New', notes: 'mine' });
  const a = await shell(withTasks());
  outside(a, T1, 'priority = "high"', 'priority = "low"');
  a.behaviour.action = (ctx) => ctx.run((repo) => S.complete_task(repo, ctx.actor, '1'));
  a.choices.push('reload');
  await a.click({ 'data-action': 'act' });
  assert.deepEqual(a.messages(), ['<p class="msg info" role="status">The folder was read again; your change was not saved.</p>']);
});

// @relation(STO-0049, scope=function)
// @relation(STO-0020, scope=function)
test('blocked with the folder read again, and written in part: drawn again with what was typed; a file to fix: not drawn again', async () => {
  for (const [err, again] of [[E('blocked', 'm', { changed: true }), true], [E('blocked', 'm', { busy: true }), true], [E('partial', 'm'), true], [E('blocked', 'm'), false], [E('write', 'm'), false]]) {
    const s = await shell(withTasks(), { hash: '#/tenders/1/edit' });
    s.behaviour.form = (ctx, values) => ctx.run(() => { throw err; }, { form: 'f', values, fields: ['title'] });
    const drawn = s.pageCalls.length;
    await s.input(formEl('f', { title: 'typing' }));
    await s.submit(formEl('f', { title: ['a', 'typed'] }));
    assert.equal(s.pageCalls.length > drawn, again, err.code);
    if (again) assert.deepEqual(plain(s.last().ctx.fill('f', { title: 'a' })), { title: 'typed' });
    assert.deepEqual(s.messages(), ['<p class="msg error" role="status">m</p>'], err.code);
    assert.equal(s.w.CM.shell.dirty, true, 'still something to lose');
  }
});

test('a page that asks for ctx.seen only when the form is sent is told of its mistake; one that fails to draw says so', async () => {
  const s = await shell(withTasks());
  let said;
  s.behaviour.action = (ctx) => { try { ctx.seen('task', '1'); } catch (e) { said = e.message; } };
  await s.click({ 'data-action': 'act' });
  assert.match(said, /did not ask for ctx\.seen\(task:1\)/);
  const log = s.w.console;
  s.w.console = { error() {} };
  s.behaviour.render = () => { throw new Error('<b>broken'); };
  await s.hash('#/tenders');
  assert.match(s.ids.view.innerHTML, /This page could not be shown<\/h1><p class="msg error">&lt;b&gt;broken<\/p>/);
  s.w.console = log;
});

// @relation(UI-0034, scope=function)
test('while an action runs: the page says so, a second press is dropped, a box ticked waits its turn', async () => {
  const s = await shell(withTasks());
  const ran = []; let end;
  s.behaviour.action = (ctx, el) => ctx.run(async () => { ran.push(el.getAttribute('n')); if (ran.length === 1) await new Promise((r) => { end = r; }); });
  const first = s.click({ 'data-action': 'act', n: '1' });
  await settle();
  assert.equal(s.body.classList.contains('working'), true);
  assert.equal(s.ids.view.attrs['aria-busy'], 'true');
  await s.click({ 'data-action': 'act', n: '2' });
  const third = s.change({ 'data-action': 'act', n: '3' }, 'INPUT'), fourth = s.change({ 'data-action': 'act', n: '4' }, 'INPUT');
  await settle();
  assert.deepEqual(ran, ['1']);
  end();
  await Promise.all([first, third, fourth]);
  assert.deepEqual(ran.sort(), ['1', '3', '4']);
  assert.equal(s.body.classList.contains('working'), false);
  assert.equal(s.ids.view.attrs['aria-busy'], 'false');
  // a refused tick: the page is drawn again as it is saved
  const drawn = s.pageCalls.length;
  s.behaviour.action = (ctx) => ctx.run(() => { throw C.ServiceError('No.'); });
  await s.change({ 'data-action': 'act' }, 'INPUT');
  assert.equal(s.pageCalls.length, drawn + 1);
});

test('an action that ends after the person left the view does not take them back', async () => {
  const s = await shell(withTasks(), { hash: '#/tenders/1/edit' });
  let end;
  s.behaviour.form = async (ctx) => { if (await ctx.run(() => new Promise((r) => { end = r; }))) ctx.done('Saved.', '#/tenders'); };
  const sent = s.submit(formEl('f', { title: 'x' }));
  await settle();
  await s.hash('#/contracts/suppliers/new');
  await s.input(formEl('f', { ref: 'typing' }));
  const drawn = s.pageCalls.length;
  end();
  await sent;
  assert.equal(s.location.hash, '#/contracts/suppliers/new');
  assert.equal(s.pageCalls.length, drawn, 'not drawn over what is typed');
  assert.match(s.messages()[0], /Saved\./);
  assert.equal(s.w.CM.shell.dirty, true);
});

// @relation(UI-0032, scope=function)
test('a form being typed in: a link, who I am, closing the folder or the page ask first; the filter and quick add do not', async () => {
  const s = await shell(withTasks(), { hash: '#/tenders/1/edit', local: { 'contractmgr2.whoami.demo': '1' } });
  s.w.auto = true;
  assert.equal((await s.unload()).defaultPrevented, false);
  await s.input(formEl('table-filter', { q: 'a' }));
  await s.input(formEl('quick', { line: 'a' }, { 'data-keep': '' }));
  assert.equal(s.w.CM.shell.dirty, false);
  await s.input(formEl('f', { title: 'typing' }));
  assert.equal((await s.unload()).defaultPrevented, true);
  const link = await s.click({ href: '#/tenders' });
  assert.equal(link.defaultPrevented, true);
  await s.change({ 'data-who': '', value: '3' }, 'SELECT');
  await s.click({ 'data-action': 'close-folder' });
  await s.click({ 'data-action': 'choose-folder' });
  assert.deepEqual(s.asked, ['leaving this page', 'changing who you are', 'closing the folder', 'choosing another folder'].map((x) => 'The form has changes that are not saved: ' + x + ' loses them.'));
  assert.equal(s.location.hash, '#/tenders/1/edit');
  assert.equal(s.w.CM.shell.who, '1');
  assert.equal(s.location.href, '');
  // a link opened in another tab leaves nothing
  await s.click({ href: '#/tenders' }); // asked again: "no"
  s.answers.push(true);
  await s.click({ href: '#/tenders' });
  assert.equal(s.last().name, 'tenders:list');
  assert.equal(s.w.CM.shell.dirty, false);
  await s.click({ 'data-action': 'close-folder' });
  assert.equal(s.location.href, '/index.html', 'the demonstration is left without a question');
});

// @relation(UI-0019, scope=function)
test('a filter goes to the address, and what is emptied leaves it', async () => {
  const s = await shell(withTasks(), { hash: '#/tenders?list=2&sort=due&page=3' });
  await s.submit(formEl('table-filter', { q: 'relatório & "x"', list: '' }));
  assert.equal(s.location.hash, '#/tenders?sort=due&q=relat%C3%B3rio+%26+%22x%22');
});

// @relation(UI-0026, scope=function)
test('a view drawn again keeps the focus and what is typed in quick add', async () => {
  const s = await shell(withTasks());
  let box = { id: 'line', inView: true, name: 'line', type: 'text', tagName: 'INPUT', value: 'Call the bank' }, focused = 0;
  const make = () => ({ getAttribute: (k) => (k === 'data-form' ? 'quick' : null), elements: [box] });
  let form = make();
  s.ids.view.find = (q) => (q === 'form[data-keep]' ? [form] : []);
  s.w.document.activeElement = box;
  s.behaviour.render = () => { box = Object.assign({}, box, { value: '', focus: () => { focused++; } }); form = make(); s.ids.line = box; s.w.document.activeElement = null; return H.html`x`; };
  s.behaviour.action = (ctx) => ctx.render();
  await s.click({ 'data-action': 'act' });
  assert.equal(box.value, 'Call the bank');
  assert.equal(focused, 1);
  s.w.document.activeElement = box;
  await s.hash('#/tenders');
  assert.equal(box.value, '', 'another view starts empty');
});

// @relation(STO-0037, scope=function)
test('focus: a folder that can\'t be read is said once, the page stays, and the message goes when it can', async () => {
  const s = await shell(withTasks()), list = s.storage.list;
  s.storage.list = () => Promise.reject(new Error('refused'));
  await s.focus(); await s.focus();
  assert.equal(s.messages().length, 1);
  assert.match(s.messages()[0], /could not be read again \(refused\)\. The page shows what it read before\./);
  s.storage.list = list;
  await s.focus();
  assert.deepEqual(s.messages(), []);
});

// @relation(STO-0050, scope=function)
test('a form refused after the folder was read again is still compared with the text it was first drawn from', async () => {
  const s = await shell(withTasks());
  taskForm(s, '1');
  await s.hash('#/tenders/1/edit');
  outside(s, T1, /^priority = .*$/m, 'priority = "low"');
  await s.w.CM.shell.repo.refresh();
  await s.submit(formEl('f', { title: ['Old', ''], notes: 'n' })); // refused, and drawn again
  await s.submit(formEl('f', { title: ['', 'Mine'], notes: 'n' }));
  assert.equal(s.conflicts.length, 1, 'the person never saw the new priority');
  assert.match(s.storage.files[T1].text, /priority = "low"/);
});

// @relation(UI-0032, scope=function)
test('a refused form left with the browser\'s Back starts anew; "Put back" does nothing once the page was left', async () => {
  const s = await shell(withTasks());
  taskForm(s, '2');
  await s.hash('#/tenders/2/edit');
  await s.submit(formEl('f', { title: ['x', ''], notes: 'n' }));
  assert.ok(s.last().ctx.form);
  await s.hash('#/contracts/suppliers'); await s.hash('#/tenders/2/edit');
  assert.equal(s.last().ctx.form, null);
  outside(s, 'tasks/items/2.toml', 'priority = "urgent"', 'priority = "low"');
  s.choices.push('reload');
  await s.submit(formEl('f', { title: ['x', 'Mine'], notes: 'n' }));
  const n = /data-offer="(\d+)"/.exec(s.messages()[0])[1];
  await s.hash('#/contracts/suppliers');
  await s.click({ 'data-action': 'offer', 'data-offer': n });
  assert.equal(s.w.CM.shell.formState, null);
  assert.equal(s.last().name, 'contracts:suppliers');
});

// @relation(UI-0021, scope=function)
test('the first wrong field of a refused form gets the focus', async () => {
  const s = await shell(withTasks(), { hash: '#/tenders/new' });
  let focused = 0;
  s.ids.view.find = (q) => (q.startsWith('.has-error') ? [{ focus: () => { focused++; } }] : []);
  s.behaviour.form = (ctx, values) => ctx.run(() => { throw C.formError({ title: ['No.'] }); }, { form: 'f', values, fields: ['title'] });
  await s.submit(formEl('f', { title: '' }));
  assert.equal(focused, 1);
});

test('another folder opened while the first is read again: nothing of the first is shown or said', async () => {
  const s = await shell(withTasks()), sh = s.w.CM.shell, list = s.storage.list.bind(s.storage);
  let go;
  outside(s, T1, /^title = .*$/m, 'title = "Changed"');
  s.storage.list = async (...a) => { await new Promise((r) => { go = r; }); s.storage.list = list; return list(...a); };
  const focus = s.focus();
  await settle();
  const other = new (require('../app/js/repo.js').Repo)(new MemoryStorage({}, 'other'));
  await other.load();
  sh.repo = other;
  const drawn = s.pageCalls.length;
  go();
  await focus;
  assert.equal(s.pageCalls.length, drawn);
  assert.deepEqual(s.messages(), []);
});

// @relation(STO-0051, scope=function)
test('each minute, while the page is seen, what changed outside is shown; not while hidden', async () => {
  const s = await shell(withTasks());
  assert.deepEqual(s.intervals.map(([, ms]) => ms), [60000]);
  const title = () => s.w.CM.shell.repo.model.task.get('1').title;
  outside(s, T1, /title = "[^"]*"/, 'title = "Changed outside"');
  s.w.document.visibilityState = 'hidden'; await s.minute(); assert.notEqual(title(), 'Changed outside');
  s.w.document.visibilityState = 'visible'; const n = s.pageCalls.length; await s.minute();
  assert.equal(title(), 'Changed outside');
  assert.equal(s.pageCalls.length, n + 1);
  assert.match(s.messages().join(''), /changed outside the application/);
  await s.minute(); assert.equal(s.pageCalls.length, n + 1, 'nothing new, not drawn');
});

// @relation(STO-0051, scope=function)
test('the minute waits for a drag, a choice, a box being typed in, a question and a form not saved', async () => {
  const s = await shell(withTasks());
  const el = (tagName, type, keep) => ({ tagName, type, inView: true, closest: (q) => (keep && q === 'form[data-keep]' ? {} : null), focus() {} });
  const tried = async (set, unset, want) => {
    let reads = 0; const list = s.storage.list;
    s.storage.list = (...a) => { reads++; return list.apply(s.storage, a); };
    set(); await s.minute(); unset();
    s.storage.list = list;
    assert.equal(reads > 0, want);
  };
  const active = (e) => [() => { s.w.document.activeElement = e; }, () => { s.w.document.activeElement = null; }];
  for (const e of [el('SELECT', 'select-one'), el('INPUT', 'search'), el('INPUT', 'text'), el('TEXTAREA', 'textarea')]) await tried(...active(e), false);
  for (const e of [el('INPUT', 'checkbox'), el('BUTTON', 'submit'), el('A'), el('INPUT', 'text', true)]) await tried(...active(e), true);
  await tried(() => { s.ids.view.find = (q) => (q.split(', ').includes('.dragging') ? [{}] : []); }, () => { s.ids.view.find = null; }, false);
  await tried(() => { s.w.dialogOpen = true; }, () => { s.w.dialogOpen = false; }, false);
  await s.input(formEl('f', { title: ['a', 'b'] }));
  await tried(() => {}, () => {}, false);
});

// @relation(STO-0051, scope=function)
test('a drag that began while the folder was read: the view is drawn at a later look, once', async () => {
  const s = await shell(withTasks()), list = s.storage.list, dragging = () => { s.ids.view.find = (q) => (q.split(', ').includes('.dragging') ? [{}] : []); };
  outside(s, T1, /title = "[^"]*"/, 'title = "Later"');
  s.storage.list = (...a) => { dragging(); return list.apply(s.storage, a); };
  const n = s.pageCalls.length; await s.focus();
  assert.equal(s.pageCalls.length, n, 'not drawn under the drag');
  s.storage.list = list; s.ids.view.find = null;
  await s.minute(); assert.equal(s.pageCalls.length, n + 1);
  await s.minute(); assert.equal(s.pageCalls.length, n + 1);
});

// @relation(STO-0051, scope=function)
test('an action started while the folder is being read waits for it, and is given what was read', async () => {
  const s = await shell(withTasks()), list = s.storage.list;
  let go; const held = new Promise((r) => { go = r; });
  outside(s, T1, /title = "[^"]*"/, 'title = "New"');
  s.storage.list = async (...a) => { await held; return list.apply(s.storage, a); };
  let seen = null;
  s.behaviour.action = async (ctx) => { await ctx.run((repo) => { seen = repo.model.task.get('1').title; return S.complete_task(repo, ctx.actor, '2'); }); };
  const reading = s.focus(), acting = s.click({ 'data-action': 'act' });
  s.storage.list = list; go(); await Promise.all([reading, acting]);
  assert.equal(seen, 'New');
  assert.doesNotMatch(s.messages().join(''), /Try again/);
});

// @relation(STO-0051, scope=function)
test('one reading at a time, and a failure that lasts is the same message, not one more each minute', async () => {
  const s = await shell(withTasks()), list = s.storage.list;
  let reads = 0, go; const held = new Promise((r) => { go = r; });
  s.storage.list = async (path) => { if (path === '') reads++; await held; return list.call(s.storage, path); };
  const both = [s.focus(), s.minute()];
  go(); await Promise.all(both);
  assert.equal(reads, 1);
  s.storage.list = () => Promise.reject(new Error('refused'));
  await s.minute(); const first = s.ids.messages.kids[0];
  await s.minute(); assert.equal(s.ids.messages.kids.length, 1); assert.equal(s.ids.messages.kids[0], first, 'not said again');
  s.storage.list = () => Promise.reject(new Error('busy'));
  await s.minute(); assert.match(s.messages().join(''), /busy/); assert.equal(s.ids.messages.kids.length, 1);
});

const tickOf = (s, id) => { s.behaviour.action = async (ctx) => { s.result = await ctx.run((repo) => S.complete_task(repo, ctx.actor, id, ctx.shown('task', id))); if (s.result) ctx.done(); }; };

// @relation(STO-0047, scope=function)
test('a row older than the folder: the view was not drawn while a box had the keyboard; the tick is refused and the view drawn', async () => {
  const s = await shell(withTasks(), { hash: '#/tenders' });
  tickOf(s, '1');
  s.w.document.activeElement = Object.assign(new El('input'), { type: 'text', inView: true, closest: () => null });
  outside(s, T1, /title = "[^"]*"/, 'title = "New"');
  let n = s.pageCalls.length;
  await s.focus();
  assert.equal(s.pageCalls.length, n, 'not drawn: the keyboard is in a box');
  assert.equal(s.w.CM.shell.repo.model.task.get('1').title, 'New');
  const text = s.storage.files[T1].text;
  await s.change({ 'data-action': 'act' }, 'INPUT');
  assert.equal(s.result, false);
  assert.equal(s.storage.files[T1].text, text, 'nothing written');
  assert.match(s.messages().join(''), /&#39;New&#39; was changed since this page showed it, so nothing was done/);
  assert.equal(s.pageCalls.length, n + 1, 'drawn as it is now');
  await s.change({ 'data-action': 'act' }, 'INPUT');
  assert.equal(s.result.task.id, '1', 'done again on what is shown');
  // the same for a button, which has nothing of its own to show again
  outside(s, T1, /title = "[^"]*"/, 'title = "Newer"');
  await s.w.CM.shell.repo.refresh();
  n = s.pageCalls.length;
  await s.click({ 'data-action': 'act' });
  assert.equal(s.result, false);
  assert.equal(s.pageCalls.length, n + 1);
});

// @relation(STO-0047, scope=function)
test('a row pressed while the folder is being read is compared with what the page showed when it was pressed', async () => {
  const s = await shell(withTasks(), { hash: '#/tenders' }), list = s.storage.list;
  tickOf(s, '1');
  let go; const held = new Promise((r) => { go = r; });
  outside(s, T1, /title = "[^"]*"/, 'title = "New"');
  s.storage.list = async (...a) => { await held; return list.apply(s.storage, a); };
  const reading = s.focus(), acting = s.change({ 'data-action': 'act' }, 'INPUT');
  s.storage.list = list; go(); await Promise.all([reading, acting]);
  assert.equal(s.result, false);
  assert.match(s.messages().join(''), /was changed since this page showed it/);
});

// @relation(UI-0022, scope=function)
test('a question answered after the page changed does nothing, for a button and for a form; an open one is closed', async () => {
  for (const send of [(s) => s.click({ 'data-action': 'act', 'data-confirm': 'Delete?' }), (s) => s.submit(formEl('f', {}, { 'data-confirm': 'Delete?' }))]) {
    for (const closes of [true, false]) {
      const s = await shell(withTasks(), { hash: '#/tenders/2' });
      let acted = 0;
      s.behaviour.action = s.behaviour.form = () => { acted++; };
      s.hold.on = true; s.hold.closes = closes;
      const asked = send(s);
      await settle();
      const n = s.closed.length;
      await s.hash('#/tenders/1');
      assert.equal(s.closed.length, n + 1);
      if (!closes) s.hold.end(true);
      await asked;
      assert.equal(acted, 0);
      if (!closes) assert.match(s.messages().join(''), /The page changed while the question was open, so nothing was done/);
      s.hold.on = false; s.answers.push(true); await send(s);
      assert.equal(acted, 1);
    }
  }
});

// @relation(STO-0006, scope=function)
test('a conflict answered after the page changed: nothing is written and no error of the program is shown', async () => {
  const s = await shell(withTasks(), { hash: '#/tenders/1/edit' });
  taskForm(s, '1'); await s.hash('#/tenders/1/edit');
  outside(s, T1, /title = "[^"]*"/, 'title = "New"');
  s.hold.on = true; s.hold.closes = false;
  const sent = s.submit(formEl('f', { title: ['a', 'Mine'] }));
  await settle();
  assert.equal(s.conflicts.length, 1);
  s.behaviour.render = null;
  await s.hash('#/tenders/2');
  s.hold.end('overwrite');
  await sent;
  assert.match(s.storage.files[T1].text, /title = "New"/);
  assert.deepEqual(s.messages(), []);
});

// Three forms on a page, as Settings: `now` are its elements, new ones each time it is drawn.
function manyForms(s, stored) {
  const page = { now: {} };
  s.behaviour.render = (ctx) => {
    for (const name of ['f', 'g']) { const v = ctx.fill(name, { a: stored[name] }).a; page.now[name] = formEl(name, { a: v }); }
    return H.html`<p>forms</p>`;
  };
  s.ids.view.find = (q) => (q.startsWith('form[data-form]') ? Object.values(page.now) : []);
  s.CM.pages.placeholder.forms.g = (ctx, v) => s.behaviour.form(ctx, v);
  page.type = async (name, v) => { page.now[name].elements[0].value = v; await s.input(page.now[name]); };
  page.value = (name) => page.now[name].elements[0].value;
  return page;
}

// @relation(UI-0032, scope=function)
test('several forms on a page: saving or refusing one keeps what is typed in the others, which is still not saved', async () => {
  const stored = { f: 'one', g: 'two' }, s = await shell(withTasks(), { hash: '#/settings' }), page = manyForms(s, stored);
  s.w.CM.shell.drawn = null; await s.hash('#/settings');
  await page.type('f', 'typed'); await page.type('g', 'new');
  s.behaviour.form = async (ctx, v) => { if (await ctx.run(() => { throw C.formError({ a: ['No.'] }); }, { form: 'g', values: v, fields: ['a'] })) ctx.done('Saved.'); };
  await s.submit(page.now.g);
  assert.deepEqual([page.value('f'), page.value('g'), s.w.CM.shell.dirty], ['typed', 'new', true]);
  // the other refused after it: the first refused keeps what was typed too
  s.behaviour.form = async (ctx, v) => { await ctx.run(() => { throw C.formError({ a: ['No.'] }); }, { form: 'f', values: v, fields: ['a'] }); };
  await s.submit(page.now.f);
  assert.deepEqual([page.value('f'), page.value('g'), s.w.CM.shell.dirty], ['typed', 'new', true]);
  s.behaviour.form = async (ctx, v) => { if (await ctx.run(() => { stored.g = v.a; })) ctx.done('Saved.'); };
  await s.submit(page.now.g);
  assert.deepEqual([page.value('f'), page.value('g'), s.w.CM.shell.dirty], ['typed', 'new', true]);
  s.behaviour.form = async (ctx, v) => { if (await ctx.run(() => { stored.f = v.a; })) ctx.done('Saved.'); };
  await s.submit(page.now.f);
  assert.deepEqual([page.value('f'), page.value('g'), s.w.CM.shell.dirty], ['typed', 'new', false]);
});

// @relation(UI-0033, scope=function)
test('Undo beside a form being typed in leaves the form as it is; pressed while another action runs it waits', async () => {
  const s = await shell(withTasks());
  s.behaviour.action = async (ctx) => {
    const r = await ctx.run((repo) => S.complete_task(repo, ctx.actor, '1'));
    if (r) ctx.done('Completed.', null, 'success', { label: 'Undo', run: async (c) => { if (await c.run((repo) => S.undo_complete(repo, c.actor, r.undo))) c.done('Undone.'); } });
  };
  const undo = () => /data-offer="(\d+)"/.exec(s.messages().join(''))[1], status = () => s.w.CM.shell.repo.model.task.get('1').status;
  await s.click({ 'data-action': 'act' });
  let n = undo();
  await s.hash('#/tenders/2/edit');
  await s.input(formEl('f', { title: 'typing' }));
  const drawn = s.pageCalls.length;
  await s.click({ 'data-action': 'offer', 'data-offer': n });
  assert.deepEqual([status(), s.pageCalls.length, s.w.CM.shell.dirty], ['doing', drawn, true]);
  s.w.CM.shell.dirty = false;
  await s.click({ 'data-action': 'act' });
  n = undo();
  let end; s.behaviour.action = (ctx) => ctx.run(() => new Promise((r) => { end = r; }));
  const slow = s.click({ 'data-action': 'act' }); await settle();
  const pressed = s.click({ 'data-action': 'offer', 'data-offer': n }); await settle();
  assert.equal(status(), 'done');
  end(); await Promise.all([slow, pressed]);
  assert.equal(status(), 'doing');
});

// @relation(UI-0032, scope=function)
test('"Lose them" answered and the folder chooser then closed: the form is still guarded', async () => {
  const s = await shell(withTasks(), { hash: '#/tenders/1/edit' });
  await s.input(formEl('f', { title: 'typing' }));
  s.answers.push(true);
  await s.click({ 'data-action': 'choose-folder' });
  assert.equal(s.w.CM.shell.dirty, true);
  assert.equal((await s.unload()).defaultPrevented, true);
});

// @relation(UI-0020, scope=function)
test('a folder closed: nobody of it is left in "Who am I?"', async () => {
  const s = await shell(withTasks());
  assert.match(s.ids.who.innerHTML, /<option/);
  s.w.CM.shell.demo = false;
  await s.click({ 'data-action': 'close-folder' });
  assert.equal(s.w.CM.shell.repo, null);
  assert.equal(s.ids.who.innerHTML, '');
});

// @relation(STO-0051, scope=function)
test('a list of choices left with the keyboard after the choice does not hold back the reading; one being used does', async () => {
  const s = await shell(withTasks());
  const box = Object.assign(new El('select'), { closest: () => null });
  s.w.document.activeElement = box;
  const title = () => s.w.CM.shell.repo.model.task.get('1').title;
  outside(s, T1, /title = "[^"]*"/, 'title = "A"');
  await s.minute(); assert.notEqual(title(), 'A', 'open under the hand');
  await s.change({ 'data-who': '', value: '2' }, 'SELECT');
  await s.minute(); assert.equal(title(), 'A');
  outside(s, T1, /title = "[^"]*"/, 'title = "B"');
  await s.key(); await s.minute(); assert.equal(title(), 'A', 'touched again');
});

// ---- what only this application has

// @relation(UI-0032, scope=function)
test('a filter being typed in and the box of a todo are nothing to lose', async () => {
  const s = await shell(texts(), { hash: '#/contracts' });
  for (const f of [formEl('contract-filter', { q: 'a' }, { class: 'filters' }), formEl('todo-done', {}, { class: 'inline todo-check' })]) await s.input(f);
  assert.equal(s.w.CM.shell.dirty, false);
  await s.click({ href: '#/tenders' });
  assert.deepEqual(s.asked, []);
});

// A form in each row, all named `f`, told apart by the hidden field `id`.
function rows(s, names) {
  const page = { now: [] };
  s.behaviour.render = () => { page.now = names.map((n, i) => formEl('f', { name: n }, { hidden: { id: String(i) } })); return H.html`<p>rows</p>`; };
  s.ids.view.find = (q) => (q.startsWith('form[data-form]') ? page.now : []);
  page.type = async (i, v) => { page.now[i].elements[1].value = v; await s.input(page.now[i]); };
  page.values = () => page.now.map((f) => f.elements[1].value);
  return page;
}

// @relation(UI-0032, scope=function)
test('forms of the same name in several rows: what is typed goes back to its own row, not to the others nor to the one saved', async () => {
  const names = ['a', 'b', 'c'], s = await shell(texts(), { hash: '#/contracts' }), page = rows(s, names);
  await s.hash('#/scopes');
  await page.type(0, 'typed'); await page.type(2, 'new');
  s.behaviour.form = async (ctx, v) => { if (await ctx.run(() => { names[2] = v.name; })) ctx.done('Renamed.', null); };
  await s.submit(page.now[2]);
  assert.deepEqual([page.values(), s.w.CM.shell.dirty], [['typed', 'b', 'new'], true]);
  // refused, and the page draws itself again: the row sent shows its record, as before
  s.behaviour.form = async (ctx) => { if (await ctx.run(() => { throw C.ServiceError('No.'); }) === false) ctx.render(); };
  await page.type(1, 'refused');
  await s.submit(page.now[1]);
  assert.deepEqual(page.values(), ['typed', 'b', 'new']);
  // the row typed in is gone: nothing goes anywhere else
  s.behaviour.action = async (ctx) => { if (await ctx.run(() => { names.shift(); names[0] = 'x'; page.gone = true; })) ctx.done('Moved.', null); };
  const draw = s.behaviour.render;
  s.behaviour.render = (ctx) => { const out = draw(ctx); page.now.forEach((f, i) => { f.elements[0].value = String(i + 5); }); return out; };
  await s.click({ 'data-action': 'act' });
  assert.deepEqual([page.values(), s.w.CM.shell.dirty], [['x', 'new'], false]);
});

// @relation(UI-0034, scope=function)
// @relation(JTD-0004, scope=function)
test('the box of a todo ticked while an action runs is saved after it; refused, the page shows what is saved', async () => {
  const s = await shell(texts(), { hash: '#/contracts/1' });
  let end; const sent = [];
  s.behaviour.action = (ctx) => ctx.run(() => new Promise((r) => { end = r; }));
  s.behaviour.form = async (ctx, v) => { sent.push(v.entry); await ctx.run(() => { throw C.ServiceError('No.'); }); };
  const slow = s.click({ 'data-action': 'act' }); await settle();
  const ticked = s.submit(formEl('f', {}, { class: 'inline todo-check', hidden: { entry: 'j1' } }));
  const again = s.submit(formEl('f', { name: 'x' }));
  await settle();
  assert.deepEqual(sent, []);
  const drawn = s.pageCalls.length;
  end(); await Promise.all([slow, ticked, again]);
  assert.deepEqual(sent, ['j1'], 'the button pressed meanwhile is dropped');
  assert.equal(s.pageCalls.length, drawn + 1);
  await s.submit(formEl('f', { name: 'x' })); // refused from a form of the page: it stays as it is
  assert.equal(s.pageCalls.length, drawn + 1);
});

// @relation(UI-0032, scope=function)
test('fields that a script fills when the form is sent (the notes) are put back after Reload, too', async () => {
  const s = await shell(texts(), { hash: '#/contracts/1/journal/j1/notes' });
  let drawn, values = null;
  s.behaviour.render = (ctx) => { drawn = formEl('f', {}, { hidden: { notes: '' } }); values = ctx.form && ctx.form.values; return H.html`x`; };
  s.ids.view.find = (q) => (q === 'form[data-form="f"]' ? [drawn] : []);
  s.behaviour.form = (ctx, v) => ctx.run(() => { throw E('conflict', 'x', { paths: ['contracts/1.toml'], overwrite: true }); }, { form: 'f', values: v, typed: ['notes'] });
  s.choices.push('reload');
  await s.submit(formEl('f', {}, { hidden: { notes: '<p>Mine</p>' } }));
  assert.equal(values, null);
  await s.click({ 'data-action': 'offer', 'data-offer': /data-offer="(\d+)"/.exec(s.messages()[0])[1] });
  assert.deepEqual(plain(values), { notes: '<p>Mine</p>' });
  assert.equal(s.w.CM.shell.dirty, true);
  // the form gone with its record: said, and nothing else
  s.choices.push('reload');
  await s.submit(formEl('f', {}, { hidden: { notes: '<p>Mine</p>' } }));
  s.ids.view.find = null;
  await s.click({ 'data-action': 'offer', 'data-offer': /data-offer="(\d+)"/.exec(s.messages()[0])[1] });
  assert.match(s.messages().join(''), /no longer on this page, so nothing was put back/);
});

// @relation(STO-0051, scope=function)
// @relation(TND-0034, scope=function)
test('a page that saves without being drawn again (the grids) is not told that the folder changed outside', async () => {
  const s = await shell(texts(), { hash: '#/tenders/dates' }), ctx = s.last().ctx;
  await ctx.run((repo) => repo.save([{ kind: 'settings', data: Object.assign({}, repo.model.settings, { organisation: 'New' }) }]));
  const drawn = s.pageCalls.length;
  await s.focus(); await s.minute();
  assert.equal(s.pageCalls.length, drawn);
  assert.deepEqual(s.messages(), []);
});

// @relation(STO-0051, scope=function)
test('the minute waits while a due date or the width of the names is dragged, and while the notes or a cell have the keyboard', async () => {
  const s = await shell(texts());
  const outsideRead = async (want) => { let n = 0; const list = s.storage.list; s.storage.list = (...a) => { n++; return list.apply(s.storage, a); }; await s.minute(); s.storage.list = list; assert.equal(n > 0, want); };
  for (const cls of ['.dragging', '.is-dragging', '.gs-dragging']) { s.ids.view.find = (q) => (q.split(', ').includes(cls) ? [{}] : []); await outsideRead(false); }
  s.ids.view.find = null;
  const handle = new El('button'); handle.classList.add('gw-handle');
  for (const el of [{ tagName: 'DIV', isContentEditable: true }, handle]) { s.w.document.activeElement = el; await outsideRead(false); }
  s.w.document.activeElement = new El('div'); await outsideRead(true);
});

// @relation(STO-0051, scope=function)
test('past midnight the view and the count of the menubar are drawn again, without saying that the folder changed', async () => {
  const s = await shell(texts()), drawn = s.pageCalls.length, today = s.w.CM.services.common.today;
  s.w.CM.services.common = Object.assign({}, s.w.CM.services.common, { today: () => '2031-01-01' });
  await s.minute();
  assert.equal(s.pageCalls.length, drawn + 1);
  await s.minute();
  assert.equal(s.pageCalls.length, drawn + 1);
  assert.deepEqual(s.messages(), []);
  assert.equal(typeof today(s.w.CM.shell.repo), 'string');
});

// @relation(TND-0034, scope=function)
// @relation(STO-0047, scope=function)
test('Back while the grid saves: the question about its change is answered first, not closed', async () => {
  const s = await shell(texts(), { hash: '#/tenders/dates' });
  let end; const saves = new Promise((r) => { end = r; });
  s.w.CM.shell.settled = () => saves;
  const n = s.closed.length, go = s.hash('#/tenders');
  await settle();
  assert.equal(s.closed.length, n);
  end(); await go;
  s.w.CM.shell.settled = () => null;
  await s.hash('#/tenders/dates');
  assert.equal(s.closed.length, n + 1);
});

// @relation(UI-0032, scope=function)
test('settle: a form taken away with what was typed in it leaves nothing to lose, unless another form has something', async () => {
  const s = await shell(texts(), { hash: '#/contracts' }), page = rows(s, ['a', 'b']);
  await s.hash('#/scopes');
  await s.input(formEl('journal-modal', { description: ['', 'typed'] }));
  assert.equal(s.w.CM.shell.dirty, true);
  s.w.CM.shell.settle();
  assert.equal(s.w.CM.shell.dirty, false);
  await page.type(1, 'typed');
  s.w.CM.shell.settle();
  assert.equal(s.w.CM.shell.dirty, true);
});

test('what a page is given for the tasks: none yet', async () => {
  const ctx = (await shell(texts())).last().ctx;
  assert.equal(ctx.tasks, null);
  assert.match(ctx.now, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
});
