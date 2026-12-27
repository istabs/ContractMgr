// The shell (app/js/main.js) run under Node over a small stand-in of the document, with the real pure modules (router,
// who, errors, forms, html, return-to-core, repo, storage in memory, services) and stand-ins for the parts that need a
// browser (the dialog, the side panel's wiring, the folder chooser) and for the pages (one page that records what it is
// given). What it checks: the menubar (organisation, todo badge, problems link), the demonstration banner and the start
// view, messages tagged for toast.js and cleared by the next action, a refused form drawn again with what was typed,
// data-confirm before an action or a form, hashchange drawing the new view, return to a view (panel first, then the
// scroll), and the refresh when the window gets the focus, which waits while a form is being typed in.
// What needs a real browser (the toasts as drawn, focus and Escape in a real <dialog>, the folder chooser, a real
// window's focus) is walked by the acceptance tests: WEB-UI-003, WEB-UI-020, WEB-STO-008, WEB-STO-011.
// @relation(UI-0003, scope=file)
// @relation(UI-0014, scope=file)
// @relation(UI-0017, scope=file)
// @relation(UI-0019, scope=file)
// @relation(UI-0020, scope=file)
// @relation(UI-0021, scope=file)
// @relation(UI-0022, scope=file)
// @relation(STO-0005, scope=file)
// @relation(STO-0003, scope=file)
// @relation(STO-0034, scope=file)
// @relation(STO-0035, scope=file)
// @relation(TOD-0011, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { texts } = require('./example.js');
const { formEl, shell, settle } = require('./shell-harness.js');

// ---- the menubar, the banner, the start view

// @relation(UI-0020, scope=function)
// @relation(TOD-0011, scope=function)
test('menubar: the organisation, the data folder in its title, the number of open todos, no problems link', async () => {
  const s = await shell(texts());
  assert.equal(s.ids.tenant.textContent, 'Ministério Exemplo');
  assert.equal(s.ids.tenant.title, 'Data folder: example');
  assert.equal(s.ids['main-nav'].hidden, false);
  assert.equal(s.ids.who.hidden, false);
  assert.equal(s.ids['nav-todos'].innerHTML, 'Todos <span class="badge">1</span>');
  assert.equal(s.ids['problems-link'].hidden, true);
  assert.equal(s.w.document.title, 'ContractMgr · Ministério Exemplo');
  // no organisation: the folder's name; no open todo: no badge
  const t = texts();
  t['settings.toml'] = t['settings.toml'].replace(/^organisation = .*$/m, '');
  for (const p of Object.keys(t)) if (/^(contracts|tenders)\//.test(p)) t[p] = t[p].replace(/^kind = "todo"$/mg, 'kind = "note"');
  const s2 = await shell(t);
  assert.equal(s2.ids.tenant.textContent, 'example');
  assert.equal(s2.ids['nav-todos'].innerHTML, 'Todos');
});

// @relation(STO-0033, scope=function)
test('menubar: the who box offers the people of the folder, selects the one chosen and says the role', async () => {
  const box = (await shell(texts())).ids.who.innerHTML;
  assert.match(box, /^<select data-who aria-label="Who am I\?"/);
  assert.match(box, /<option value="" selected>Who am I\?<\/option>/);
  assert.match(box, /<option value="1">CSA - Carla Sá Antunes<\/option><option value="2">JPM - João Paulo Martins<\/option><option value="3">RMS - Rita Mendes<\/option>/);
  assert.match(box, /<\/select> · no role$/);
  // the choice kept by the browser for this folder (the demonstration's key) is the one selected, with its role
  for (const [id, role] of [['1', 'Administrator'], ['2', 'Editor'], ['3', 'Viewer']]) {
    const chosen = (await shell(texts(), { local: { 'contractmgr2.whoami.demo': id } })).ids.who.innerHTML;
    assert.match(chosen, new RegExp('<option value="' + id + '" selected>'), id);
    assert.equal((chosen.match(/ selected>/g) || []).length, 1, id);
    assert.match(chosen, new RegExp('</select> · ' + role + '$'), id);
  }
  // another folder's choice is not this folder's
  const other = (await shell(texts(), { local: { 'contractmgr2.whoami.folder:x': '1' } })).ids.who.innerHTML;
  assert.match(other, /<\/select> · no role$/);
});

// @relation(STO-0034, scope=function)
test('menubar: files the application could not use give the ⚠ problems link, counted, errors marked', async () => {
  const s = await shell(Object.assign(texts(), { 'contracts/zz-broken.toml': 'schema = 1\nthis is not toml' }));
  const link = s.ids['problems-link'];
  assert.equal(link.hidden, false);
  assert.equal(link.textContent, '⚠ 1 problem');
  assert.equal(link.className, 'problems-link has-errors');
  assert.equal(link.title, '1 error, 0 warnings in the data folder');
});

// @relation(STO-0005, scope=function)
test('the demonstration says so in a banner, with the way out; a folder has no banner', async () => {
  const s = await shell(texts());
  assert.match(s.ids.banner.innerHTML, /<p class="banner demo" role="note"><strong>Demonstration\.<\/strong> The example data, in memory/);
  assert.match(s.ids.banner.innerHTML, /nothing is saved anywhere[\s\S]*<a href="\/index\.html">Leave the demonstration<\/a>/);
  const start = await shell(texts(), { demo: false });
  assert.equal(start.ids.banner.innerHTML, '');
});

// @relation(UI-0020, scope=function)
test('the start view: the menubar hidden, Choose a folder, the demonstration link and the version', async () => {
  const s = await shell(texts(), { demo: false });
  const v = s.ids.view.innerHTML;
  assert.equal(s.ids['main-nav'].hidden, true);
  assert.equal(s.ids.tenant.hidden, true);
  assert.match(v, /<button type="button" data-action="choose-folder">Choose a folder…<\/button>/);
  assert.match(v, /<a href="\?demo">Try it with the example data<\/a>/);
  assert.match(v, /Version 9\.9\.9\./);
  const ro = await shell(texts(), { demo: false, canPick: false });
  assert.match(ro.ids.view.innerHTML, /<input type="file" webkitdirectory multiple hidden data-change="open-files">/);
});

// @relation(UI-0030, scope=function)
test('menubar: the version, with a folder open and on the start view', async () => {
  for (const opts of [{}, { demo: false }]) {
    const s = await shell(texts(), opts);
    assert.equal(s.ids.version.textContent, 'v9.9.9');
  }
  const page = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(page, /<a class="brand" href="#\/">ContractMgr<\/a>\s*<span class="version" id="version" title="Version"><\/span>/);
});

// @relation(STO-0003, scope=function)
test('the start view offers the folder the browser remembers, without opening it while its permission is not granted', async () => {
  const s = await shell(texts(), { demo: false, remembered: { key: 'k1', name: 'Contratos <2026>', handle: {} } });
  const v = s.ids.view.innerHTML;
  assert.match(v, /<button type="button" class="default" data-action="reopen-folder">Reopen folder “Contratos &lt;2026&gt;”<\/button>/);
  assert.match(v, /data-action="choose-folder">Choose another folder…</);
  assert.equal(s.ids['main-nav'].hidden, true, 'not opened');
  const none = await shell(texts(), { demo: false });
  assert.doesNotMatch(none.ids.view.innerHTML, /reopen-folder/);
  const ro = await shell(texts(), { demo: false, canPick: false, remembered: { key: 'k1', name: 'x', handle: {} } });
  assert.doesNotMatch(ro.ids.view.innerHTML, /reopen-folder/, 'a browser that cannot write a folder offers none');
});

// @relation(UI-0017, scope=function)
test('the menubar publishes its height for what sticks below it', async () => {
  const s = await shell(texts());
  assert.equal(s.root.style['--top-h'], '52px');
});

// ---- messages (UI-0003)

// @relation(UI-0003, scope=function)
test('messages: a confirmation is tagged success and handed to toast.js; an error is tagged error; the next action clears them', async () => {
  const s = await shell(texts());
  const S = require('../app/js/services/common.js');
  s.behaviour.action = (ctx) => ctx.run(() => { throw S.ServiceError('Refused here.'); });
  await s.click({ 'data-action': 'act' });
  assert.equal(s.messages().length, 1);
  assert.match(s.messages()[0], /^<p class="msg error" role="status">Refused here\.<\/p>$/);
  assert.equal(s.ids.messages.events.filter((e) => e.type === 'htmx:afterSwap' && e.bubbles).length, 1, 'toast.js is told');
  s.behaviour.action = (ctx) => ctx.run(async () => { ctx.done('Saved it.'); });
  await s.click({ 'data-action': 'act' });
  assert.deepEqual(s.messages(), ['<p class="msg success" role="status">Saved it.</p>'], 'the error of the last action is gone');
  // a new view clears them too
  await s.hash('#/contracts');
  assert.deepEqual(s.messages(), []);
});

// ---- a refused form (UI-0021)

// @relation(UI-0021, scope=function)
test('a refused form is drawn again with what was typed, and an error no field shows is said in the page', async () => {
  const S = require('../app/js/services/common.js');
  const s = await shell(texts(), { hash: '#/contracts/new' });
  s.behaviour.form = (ctx, values) => ctx.run(() => { throw S.formError({ name: ['Este campo é obrigatório.'], __all__: ['Something else is wrong.'] }); },
    { form: 'f', values, fields: ['name'] });
  const before = s.pageCalls.length;
  await s.submit(formEl('f', { name: '', aka: 'typed' }));
  assert.ok(s.pageCalls.length > before, 'drawn again');
  const form = s.last().ctx.form;
  assert.equal(form.name, 'f');
  assert.deepEqual(form.values, { name: '', aka: 'typed' });
  assert.deepEqual(form.errors.name, ['Este campo é obrigatório.']);
  assert.ok(s.messages().some((m) => /msg error[^>]*>Something else is wrong\.</.test(m)), s.messages().join());
  assert.ok(!s.messages().some((m) => /Este campo/.test(m)), 'the field shows its own');
  // another view forgets it
  await s.hash('#/tenders');
  assert.equal(s.last().ctx.form, null);
});

// ---- a file of many records changed elsewhere (STO-0044, STO-0045)

// The Settings form over the example folder, drawn from what the shell gives the page; `type(form)` changes fields.
async function settingsForm() {
  const S = require('../app/js/services/settings.js');
  const s = await shell(texts(), { hash: '#/settings', local: { 'contractmgr2.whoami.demo': '1' } });
  const fields = (ctx) => (ctx.form ? ctx.form.values : { organisation: ctx.model.settings.organisation, time_zone: ctx.model.settings.time_zone });
  const asked = [];
  let answer = null;
  s.CM.dialog.conflict = (text, overwrite) => { asked.push([text, overwrite]); return Promise.resolve(answer); };
  s.ids.view.querySelector = (q) => (q === 'form[data-form="f"]' ? formEl('f', fields(s.last().ctx)) : null);
  s.behaviour.form = async (ctx, values) => {
    if (await ctx.run((repo) => S.save_settings(repo, ctx.actor, values), { form: 'f', values, fields: ['organisation', 'time_zone'] })) ctx.done('Saved the settings.');
  };
  const outside = (from, to) => {
    const old = s.storage.files['settings.toml'].text, text = old.replace(from, to);
    assert.notEqual(text, old);
    return s.storage.write('settings.toml', text);
  };
  const submit = (typed) => { // the form as the page drew it last, with `typed` over it
    const form = formEl('f', fields(s.last().ctx));
    for (const e of form.elements) if (e.name in typed) e.value = typed[e.name];
    return s.submit(form);
  };
  return { s, asked, outside, submit, fields: () => fields(s.last().ctx), answer: (a) => { answer = a; }, text: () => s.storage.files['settings.toml'].text };
}

// @relation(STO-0044, scope=function)
// @relation(CTR-0010, scope=function)
test('settings.toml changed elsewhere: no Overwrite, and a contract number given there is not taken back', async () => {
  const w = await settingsForm();
  await w.outside(/^2026 = \d+$/m, '2026 = 77');
  w.answer('overwrite'); // even if it were answered
  await w.submit({ organisation: 'Mine' });
  assert.ok(w.asked.length >= 1 && w.asked.every((a) => a[1] === false));
  assert.match(w.text(), /^2026 = 77$/m);
  assert.doesNotMatch(w.text(), /Mine/);
});

// @relation(STO-0045, scope=function)
test('Reload then keeps what was typed, shows what changed elsewhere in the other fields, and a second save goes through', async () => {
  const w = await settingsForm();
  await w.outside(/^2026 = \d+$/m, '2026 = 77');
  await w.outside(/^time_zone = .*$/m, 'time_zone = "Atlantic/Azores"');
  w.answer('reload');
  await w.submit({ organisation: 'Mine' });
  assert.deepEqual(w.asked.map((a) => a[1]), [false]);
  assert.deepEqual(w.fields(), { organisation: 'Mine', time_zone: 'Atlantic/Azores' });
  assert.ok(w.s.messages().some((m) => /keeps what you typed/.test(m)), w.s.messages().join());
  // the text kept is not saved: the window's focus leaves it, and the folder, as they are
  const drawn = w.s.pageCalls.length;
  await w.outside(/^time_zone = .*$/m, 'time_zone = "Europe/Madrid"');
  await w.s.focus();
  assert.equal(w.s.pageCalls.length, drawn);
  // so the next save asks again, and what was typed first still counts as typed
  await w.submit({});
  assert.deepEqual(w.fields(), { organisation: 'Mine', time_zone: 'Europe/Madrid' });
  await w.submit({});
  assert.equal(w.asked.length, 2);
  assert.match(w.text(), /^organisation = "Mine"$/m);
  assert.match(w.text(), /^time_zone = "Europe\/Madrid"$/m);
  assert.match(w.text(), /^2026 = 77$/m);
});

// @relation(STO-0049, scope=function)
test('a file no longer understood: nothing is written nor asked, the page is drawn again with the problem and what was typed', async () => {
  const w = await settingsForm();
  await w.outside(/^schema = 1$/m, 'schema = 2');
  const theirs = w.text();
  await w.submit({ organisation: 'Mine' });
  assert.equal(w.text(), theirs);
  assert.deepEqual(w.asked, [], 'no question, for there is nothing to choose');
  assert.ok(w.s.messages().some((m) => /settings\.toml was changed outside the application and is no longer understood/.test(m)), w.s.messages().join());
  assert.equal(w.fields().organisation, 'Mine');
  assert.ok(w.s.last().ctx.model.blocked.has('settings.toml'));
});

// @relation(STO-0045, scope=function)
test('Cancel leaves the form; Reload without the form any more, or of a record with its own file, keeps nothing', async () => {
  const w = await settingsForm();
  await w.outside(/^2026 = \d+$/m, '2026 = 77');
  const drawn = w.s.pageCalls.length;
  await w.submit({ organisation: 'Mine' }); // answered null
  assert.equal(w.s.pageCalls.length, drawn);
  w.s.ids.view.querySelector = () => null;
  w.answer('reload');
  await w.submit({ organisation: 'Mine' });
  assert.equal(w.s.last().ctx.form, null);
  assert.ok(w.s.messages().some((m) => /your change was not saved/.test(m)));
  const R = require('../app/js/repo.js');
  w.s.behaviour.form = (ctx, values) => ctx.run(() => { throw R.RepoError('conflict', 'x', { paths: ['contracts/1.toml'], overwrite: true }); }, { form: 'f', values, fields: [] });
  w.s.ids.view.querySelector = () => formEl('f', {});
  await w.submit({ organisation: 'Mine' });
  assert.equal(w.asked[w.asked.length - 1][1], true);
  assert.equal(w.s.last().ctx.form, null);
});

// ---- questions before acting (UI-0022)

// @relation(UI-0022, scope=function)
test('data-confirm: an action or a form is asked first; "no" does nothing, "yes" goes on', async () => {
  const s = await shell(texts());
  let acted = 0, sent = 0;
  s.behaviour.action = () => { acted++; };
  s.behaviour.form = () => { sent++; };
  s.answers.push(false);
  await s.click({ 'data-action': 'act', 'data-confirm': 'Delete this record?' });
  assert.deepEqual(s.asked, ['Delete this record?']);
  assert.equal(acted, 0);
  s.answers.push(true);
  await s.click({ 'data-action': 'act', 'data-confirm': 'Delete this record?' });
  assert.equal(acted, 1);
  s.answers.push(false);
  await s.submit(formEl('f', {}, 'Delete this highlight?'));
  assert.equal(s.asked[2], 'Delete this highlight?');
  assert.equal(sent, 0, 'a form refused in the question sends nothing');
  s.answers.push(true);
  await s.submit(formEl('f', {}, 'Delete this highlight?'));
  assert.equal(sent, 1);
  await s.click({ 'data-action': 'act' });
  await s.submit(formEl('f', {}));
  assert.equal(s.asked.length, 4, 'nothing asked without data-confirm');
  assert.deepEqual([acted, sent], [2, 2]);
});

// ---- navigation (UI-0019, UI-0014)

// @relation(UI-0019, scope=function)
test('a new address draws its view, scrolled to the top', async () => {
  const s = await shell(texts(), { hash: '#/' });
  assert.equal(s.last().name, 'home');
  s.scrolls.length = 0;
  await s.hash('#/tenders/12');
  assert.equal(s.last().name, 'tenders:detail');
  assert.equal(s.last().ctx.route.params.id, '12');
  assert.match(s.ids.view.innerHTML, /<p>tenders:detail<\/p>/);
  assert.deepEqual(s.scrolls, [0]);
  assert.equal(s.w.document.title, 'ContractMgr · Ministério Exemplo');
});

// A save of the page left that ended after a form of the next page was drawn would read the folder again under it, and
// the form would then overwrite a colleague's change without asking (STO-0035).
// @relation(TND-0034, scope=function)
// @relation(STO-0035, scope=function)
test('a new address waits for the saves of the page that is left; nothing waiting, it is drawn at once', async () => {
  const s = await shell(texts(), { hash: '#/tenders/dates' });
  let end;
  const saves = new Promise((r) => { end = r; });
  s.CM.shell.settled = () => saves;
  const go = s.hash('#/tenders/12');
  await settle();
  assert.equal(s.last().name, 'tenders:dates', 'still the page that is saving');
  end();
  await go;
  assert.equal(s.last().name, 'tenders:detail');
  s.CM.shell.settled = () => null;
  await s.hash('#/tenders');
  assert.equal(s.last().name, 'tenders:list');
});

// @relation(UI-0014, scope=function)
test('back on a view left with the side panel open: the panel is opened again first, then the page is scrolled back', async () => {
  const s = await shell(texts(), { hash: '#/contracts', panel: true });
  const panelEl = { hidden: false, getAttribute: (k) => (k === 'data-panel-url' ? '/contracts/7' : null) };
  s.ids.view.querySelector = (q) => (q === '#detail-panel' ? panelEl : null);
  s.w.scrollY = 640;
  await s.click({ href: '#/contracts/7/edit' }); // a link that leaves the view
  s.ids.view.querySelector = () => null;
  await s.hash('#/contracts/7/edit');
  s.log.length = 0;
  await s.hash('#/contracts');
  assert.deepEqual(s.log, ['reopen /contracts/7', 'scroll 640']);
  // reached anew (not by coming back), nothing is reopened and the page starts at the top
  s.log.length = 0;
  await s.hash('#/tenders');
  assert.deepEqual(s.log, ['scroll 0']);
});

// ---- refresh when the window gets the focus (STO-0035)

function changeOutside(storage) {
  const p = Object.keys(storage.files).find((k) => k.startsWith('suppliers'));
  storage.files[p] = { text: storage.files[p].text.replace(/name = "([^"]*)"/, 'name = "$1 changed"'), lastModified: ++storage.clock };
}

// @relation(STO-0035, scope=function)
test('focus: a change made outside is read and the view drawn again, said in the page; nothing changed, nothing drawn', async () => {
  const s = await shell(texts(), { hash: '#/contracts/suppliers' });
  const drawn = s.pageCalls.length;
  await s.focus();
  assert.equal(s.pageCalls.length, drawn, 'nothing changed: not drawn again');
  assert.ok(!s.last().ctx.model.suppliers.some((x) => / changed$/.test(x.name)));
  changeOutside(s.storage);
  await s.focus();
  assert.equal(s.pageCalls.length, drawn + 1);
  assert.ok(s.last().ctx.model.suppliers.some((x) => / changed$/.test(x.name)), 'the page is given the folder as it is now');
  assert.equal(s.last().ctx.redraw, true, 'drawn again where it stands');
  assert.ok(s.messages().some((m) => /msg info[^>]*>The data folder changed outside the application; the page shows it now\./.test(m)));
});

// @relation(STO-0035, scope=function)
test('focus: while a form is being typed in, the folder is not read again and the form stays as typed', async () => {
  const s = await shell(texts(), { hash: '#/contracts/new' });
  const drawn = s.pageCalls.length, before = s.last().ctx.model;
  await s.input(formEl('f', { name: 'typing' }));
  changeOutside(s.storage);
  await s.focus();
  assert.equal(s.pageCalls.length, drawn, 'not drawn again over the typing');
  assert.deepEqual(s.messages(), []);
  // a question open: not either
  const s2 = await shell(texts(), { hash: '#/contracts' });
  const drawn2 = s2.pageCalls.length;
  s2.w.dialogOpen = true;
  changeOutside(s2.storage);
  await s2.focus();
  assert.equal(s2.pageCalls.length, drawn2);
  // the form left (another view): the change is read at the next focus
  await s.hash('#/contracts');
  const after = s.pageCalls.length;
  await s.focus();
  assert.equal(s.pageCalls.length, after + 1);
  assert.notEqual(s.last().ctx.model, before);
});

// ---- a new version of the application (UI-0028)

// @relation(UI-0028, scope=function)
test('a new version: on the start view the page reloads at once, with nothing to say', async () => {
  const s = await shell({}, { demo: false });
  await s.updateReady();
  assert.equal(s.reloads.length, 1);
  assert.equal(s.ids.update.innerHTML, '');
  // a question open on the start view: it is not reloaded under it, it says so instead
  const q = await shell({}, { demo: false });
  q.w.dialogOpen = true;
  await q.updateReady();
  assert.equal(q.reloads.length, 0);
  assert.match(q.ids.update.innerHTML, /A new version of ContractMgr is ready\./);
});

// @relation(UI-0028, scope=function)
test('a new version with a folder open: the page says so with a Reload button and does not reload by itself', async () => {
  const s = await shell(texts(), { hash: '#/contracts' });
  await s.updateReady();
  assert.equal(s.reloads.length, 0);
  const notice = s.ids.update.innerHTML;
  assert.match(notice, /^<p class="banner update" role="status"><strong>A new version of ContractMgr is ready\.<\/strong>/);
  assert.match(notice, /the page may then ask to reopen the data folder\./);
  assert.match(notice, /<button type="button" data-action="reload-app">Reload<\/button><\/p>$/);
  // the notice stays through the next action and the next view (messages are cleared, the notice is not)
  await s.hash('#/tenders');
  assert.equal(s.ids.update.innerHTML, notice);
  // said twice: one notice
  await s.updateReady();
  assert.equal(s.ids.update.innerHTML, notice);
});

// @relation(UI-0028, scope=function)
test('Reload: at once when nothing is lost; asked first in the demonstration and over a form being typed in', async () => {
  // a folder open (the example, not as a demonstration), nothing typed: no question
  const f = await shell(texts(), { hash: '#/contracts' });
  f.w.CM.shell.demo = false;
  await f.updateReady();
  assert.equal(f.reloads.length, 0);
  await f.click({ 'data-action': 'reload-app' });
  assert.deepEqual(f.asked, []);
  assert.equal(f.reloads.length, 1);
  // the demonstration: asked; "no" stays, "yes" reloads
  const d = await shell(texts(), { hash: '#/contracts' });
  await d.updateReady();
  await d.click({ 'data-action': 'reload-app' });
  assert.deepEqual(d.asked, ['Reloading starts the demonstration again from the example data: the changes made in it are lost. Reload anyway?']);
  assert.deepEqual(JSON.parse(JSON.stringify(d.askedOptions)), [{ danger: true, ok: 'Reload' }]);
  assert.equal(d.reloads.length, 0, '"no": not reloaded');
  d.answers.push(true);
  await d.click({ 'data-action': 'reload-app' });
  assert.equal(d.reloads.length, 1, '"yes": reloaded');
  // a form being typed in: asked about the form, also in the demonstration
  const t = await shell(texts(), { hash: '#/contracts/new' });
  await t.input(formEl('f', { name: 'typing' }));
  await t.updateReady();
  await t.click({ 'data-action': 'reload-app' });
  assert.deepEqual(t.asked, ['The form has changes that are not saved: reloading the page loses them. Reload anyway?']);
  assert.equal(t.reloads.length, 0);
});
