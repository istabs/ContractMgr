// The views of this step drawn from a context, as the shell gives it: Settings, the problems of the folder, the pages
// still to come and an address that is no page. Each role, read-only, and hostile values from the folder.
// @relation(UI-0012, scope=file)
// @relation(STO-0004, scope=file)
// @relation(STO-0007, scope=file)
// @relation(STO-0014, scope=file)
// @relation(STO-0034, scope=file)
// @relation(UI-0019, scope=file)
// @relation(UI-0020, scope=file)
// @relation(UI-0023, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../app/js/model.js');
const io = require('../app/js/toml-io.js');
const R = require('../app/js/ui/router.js');
const W = require('../app/js/ui/who.js');
const P = require('../app/js/ui/pages/shell-pages.js');
const SETTINGS = require('../app/js/ui/pages/settings.js');
const { files } = require('./example.js');

const HOSTILE = '<img src=x onerror=alert(1)>';
function ctx(m, opts = {}) {
  const actor = W.actor(m, opts.who === undefined ? null : opts.who);
  return { model: m, route: R.parse(opts.hash || '#/settings'), actor, can: W.permissions(actor, !!opts.readOnly), readOnly: !!opts.readOnly,
    demo: !!opts.demo, folderName: opts.folder || 'data', version: '0.1.0', form: opts.form || null };
}
const s = (x) => String(x);

test('Settings: the four links of the original, for every role', () => {
  const m = M.build(files());
  for (const who of [null, '1', '2', '3']) {
    const out = s(SETTINGS.render(ctx(m, { who })));
    for (const href of ['#/scopes', '#/contracts/suppliers', '#/contracts/people', '#/contracts/titles']) assert.ok(out.includes('href="' + href + '"'), href + ' for ' + who);
  }
});

test('Settings: an administrator gets the forms; an editor, a viewer, nobody and a read-only folder get none', () => {
  const m = M.build(files());
  const admin = s(SETTINGS.render(ctx(m, { who: '1' })));
  assert.match(admin, /data-form="organisation"/);
  assert.match(admin, /data-form="roles"/);
  assert.match(admin, /<select name="role_2" id="id_role_2">/);
  for (const opts of [{ who: '2' }, { who: '3' }, { who: null }, { who: '1', readOnly: true }]) {
    const out = s(SETTINGS.render(ctx(m, opts)));
    assert.doesNotMatch(out, /<form|<select|type="submit"/, JSON.stringify(opts));
    assert.match(out, /Ministério Exemplo/);
  }
  assert.match(s(SETTINGS.render(ctx(m, { who: '1', readOnly: true }))), /for reading only/);
  assert.match(s(SETTINGS.render(ctx(m, { demo: true, who: '1' }))), /Leave the demonstration/);
});

test('Settings: a folder with no roles says everyone is an administrator; with no people it says to add them', () => {
  const people = M.build([io.parseFile('people.toml', 'schema = 1\n[[people]]\nid = "1"\nref = "CSA"\n')]);
  const out = s(SETTINGS.render(ctx(people)));
  assert.match(out, /No one has a role yet, so everyone is an administrator/);
  assert.match(out, /data-form="roles"/);
  const empty = s(SETTINGS.render(ctx(M.build([]))));
  assert.match(empty, /There are no people yet/);
  assert.match(empty, /data-form="organisation"/, 'an empty folder can be given its name');
});

test('Settings: values from the folder are text, never markup', () => {
  const m = M.build([io.parseFile('settings.toml', 'schema = 1\norganisation = "' + HOSTILE.replace(/"/g, '\\"') + '"\n'),
    io.parseFile('people.toml', 'schema = 1\n[[people]]\nid = "1"\nref = "' + HOSTILE + '"\nname = "\\"><script>x</script>"\n')]);
  for (const opts of [{ who: '1' }, { who: '1', readOnly: true }]) {
    const out = s(SETTINGS.render(ctx(m, Object.assign({ folder: '</dd><script>' }, opts))));
    assert.doesNotMatch(out, /<img|<script/);
    assert.match(out, /&lt;img src=x onerror=alert\(1\)&gt;/);
  }
});

test('Settings: a refused form is drawn again with what was typed and the errors', () => {
  const m = M.build(files());
  const out = s(SETTINGS.render(ctx(m, { who: '1', form: { name: 'organisation', values: { organisation: '<x>', time_zone: 'Mars' }, errors: { time_zone: ['Enter a time zone such as Europe/Lisbon.'] } } })));
  assert.match(out, /value="&lt;x&gt;"/);
  assert.match(out, /<p class="field has-error">\s*<label for="id_time_zone">/);
  const roles = s(SETTINGS.render(ctx(m, { who: '1', form: { name: 'roles', values: { role_1: 'editor' }, errors: { role_1: ['bad'] } } })));
  assert.match(roles, /<tr class="has-error">/);
  assert.match(roles, /<option value="editor" selected>Editor<\/option>/);
  assert.match(roles, /<span class="field-error">bad<\/span>/);
});

test('Settings: only the roles that changed are sent', () => {
  const m = M.build(files());
  assert.deepEqual(SETTINGS.changedRoles(m, { role_1: 'admin', role_2: 'viewer', role_3: '', other: 'x' }), { 2: 'viewer', 3: '' });
  assert.deepEqual(SETTINGS.changedRoles(m, {}), {});
  assert.deepEqual(SETTINGS.changedRoles(m, { role_constructor: '' }), {});
});

test('the problems of the folder: errors first, every value escaped; none says so', () => {
  const m = { problems: [
    { level: 'warning', file: 'a.toml', where: 'x', message: 'w1' },
    { level: 'error', file: 'contracts/<b>.toml', where: '<i>', message: HOSTILE },
    { level: 'error', file: 'b.toml', where: '', message: 'e2' },
  ] };
  const out = s(P.problems.render({ model: m }));
  assert.ok(out.indexOf('>Error<') < out.indexOf('>Warning<'));
  assert.doesNotMatch(out, /<img|<b>|<i>/);
  assert.match(out, /2 errors, 1 warning\./);
  assert.match(s(P.problems.render({ model: { problems: [] } })), /The data folder has no problems/);
  assert.deepEqual(P.counts([]), { errors: 0, warnings: 0 });
  assert.deepEqual(P.sorted(m.problems).map((p) => p.message), ['e2', HOSTILE, 'w1'], 'errors first, then by file');
});

test('pages still to come say which milestone brings them; an unknown address is the original\'s 404', () => {
  for (const r of R.ROUTES) assert.ok(P.titleOf(r.name) !== 'ContractMgr', 'a title for ' + r.name);
  const out = s(P.placeholder.render({ route: R.parse('#/contracts') }));
  assert.match(out, /<h1>Contracts<\/h1>/);
  assert.match(out, /arrives in a later version \(milestone M6b\)/);
  assert.equal(P.placeholder.title({ route: R.parse('#/gantt') }), 'Contracts Gantt');
  const nf = s(P.notfound.render({ route: R.parse('#/nothing') }));
  assert.match(nf, /<h1>Not Found<\/h1>/);
  assert.match(nf, /The requested resource was not found on this server\./);
});

test('a page the role may not open is the original\'s 403', () => {
  const out = s(P.forbidden.render({}));
  assert.match(out, /<h1>403 Forbidden<\/h1>/);
  assert.match(out, /Who am I\?/);
  assert.equal(P.forbidden.title(), '403 Forbidden');
});

// M9 (storage F6): one bad line in settings.toml leaves the roles unknown; the pages say that settings.toml is why
// @relation(STO-0041, scope=function)
test('403, Settings and the role shown: settings.toml with a problem is named with its problem; a read-only folder is said; the role otherwise', () => {
  const all = require('./example.js').texts();
  const broken = Object.assign({}, all, { 'settings.toml': all['settings.toml'].replace(/\[counters\]\n/, '[counters]\n2027 = 9007199254740993\n') });
  const m = M.build(Object.entries(broken).map(([p, t]) => io.parseFile(p, t)));
  assert.ok(m.unread.has('settings.toml'));
  for (const who of [null, '1', '2', '3']) {
    const c = ctx(m, { who });
    assert.equal(c.can.edit, false, 'nobody edits: the roles are unknown (STO-0031)');
    assert.equal(W.why(m, c.actor, false), 'settings');
    assert.equal(W.roleText(m, c.actor), 'roles unknown');
    const out = s(P.forbidden.render(c));
    assert.match(out, /The roles of this folder can't be known while settings\.toml has a problem: line \d+ is not valid TOML: [^<]*\. Until it is fixed, a person whose role it does not give reads only\./);
    assert.match(out, /<a href="#\/problems">the problems of the folder<\/a>/);
    assert.doesNotMatch(out, /Your role can't open this page/);
    assert.match(s(SETTINGS.render(c)), /<p class="msg error">settings\.toml has a problem: line \d+ is not valid TOML/);
  }
  // the problem's text comes from the file: shown as text
  const hostile = M.build([io.parseFile('settings.toml', 'schema = 1\norganisation = 5\n'), io.parseFile('people.toml', 'schema = 1\n[[people]]\nid = "1"\nref = "A"\n')]);
  assert.equal(W.settingsProblem(hostile), 'organisation is 5, not text');
  // a read-only folder: the browser, not the role, whatever the role
  const ok = M.build(files());
  for (const who of [null, '1', '3']) {
    const out = s(P.forbidden.render(ctx(ok, { who, readOnly: true })));
    assert.match(out, /This browser can't write a folder, so the data folder is open for reading only/);
    assert.doesNotMatch(out, /Your role/);
  }
  // the role: nobody chosen or a viewer, with settings.toml fine
  for (const who of [null, '3']) {
    const c = ctx(ok, { who });
    assert.equal(W.why(ok, c.actor, false), 'role');
    assert.match(s(P.forbidden.render(c)), /Your role can't open this page/);
    assert.doesNotMatch(s(SETTINGS.render(c)), /settings\.toml has a problem/);
  }
  assert.equal(W.why(ok, W.actor(ok, '1'), false), null);
  assert.equal(W.roleText(ok, W.actor(ok, '1')), 'Administrator');
  assert.equal(W.roleText(ok, W.actor(ok, null)), 'no role');
});
