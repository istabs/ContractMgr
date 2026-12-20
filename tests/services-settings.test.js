// The settings an administrator changes on the Settings page: organisation, time zone, roles.
// @relation(STO-0007, scope=file)
// @relation(STO-0016, scope=file)
// @relation(STO-0021, scope=file)
// @relation(STO-0031, scope=file)
// @relation(STO-0032, scope=file)
// @relation(STO-0032, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const { Repo } = require('../app/js/repo.js');
const { MemoryStorage } = require('../app/js/storage.js');
const S = require('../app/js/services/settings.js');
const L = require('../app/js/services/lookups.js');
const W = require('../app/js/ui/who.js');

const ADMIN = { person: '1', role: 'admin' };
const EDITOR = { person: '2', role: 'editor' };
const VIEWER = { person: '3', role: 'viewer' };
const PEOPLE = 'schema = 1\n[[people]]\nid = "1"\nref = "CSA"\n[[people]]\nid = "2"\nref = "JPM"\n[[people]]\nid = "3"\nref = "RMS"\n[[people]]\nid = "4"\nref = "ANA"\n';
const SETTINGS = 'schema = 1\norganisation = "Org"\ntime_zone = "Europe/Lisbon"\n\n[counters]\n2026 = 7\n\n[roles]\n1 = "admin"\n2 = "editor"\n3 = "viewer"\n';

async function world(files = {}, opts = {}) {
  let t = Date.UTC(2026, 0, 1);
  const all = Object.assign({ 'people.toml': PEOPLE, 'settings.toml': SETTINGS }, files);
  Object.keys(all).forEach((k) => { if (all[k] === null) delete all[k]; }); // null: no such file
  const storage = new MemoryStorage(all);
  if (opts.failWrite) storage.write = async () => { throw new Error('disk full'); };
  const repo = new Repo(storage, { now: () => (t += 1000) });
  await repo.load();
  return { repo, storage };
}
const refused = (name, re) => (e) => e.name === name && (!re || re.test(e.message));

test('organisation and time zone: saved, counters and roles kept as they were', async () => {
  const { repo, storage } = await world();
  const s = await S.save_settings(repo, ADMIN, { organisation: '  Ministério   da <Ação>  ', time_zone: ' Europe/Paris ' });
  assert.equal(s.organisation, 'Ministério   da <Ação>', 'stripped at the ends, as Django');
  assert.equal(s.time_zone, 'Europe/Paris');
  assert.equal(repo.model.timeZone, 'Europe/Paris');
  assert.equal(repo.model.settings.counters['2026'], 7);
  assert.equal(repo.model.settings.roles['2'], 'editor');
  assert.match(storage.files['settings.toml'].text, /\[counters\]\n2026 = 7\n/);
});

test('an empty time zone means Europe/Lisbon; an unknown one, too long or a null character is refused per field', async () => {
  const { repo } = await world();
  await S.save_settings(repo, ADMIN, { organisation: '', time_zone: '' });
  assert.equal(repo.model.settings.time_zone, '');
  assert.equal(repo.model.timeZone, 'Europe/Lisbon');
  await assert.rejects(S.save_settings(repo, ADMIN, { time_zone: 'Mars/Base' }), (e) => e.name === 'FormError' && /time zone such as Europe\/Lisbon/.test(e.errors.time_zone[0]));
  await assert.rejects(S.save_settings(repo, ADMIN, { organisation: 'x'.repeat(201), time_zone: 'y'.repeat(65) }),
    (e) => e.name === 'FormError' && /no máximo 200 /.test(e.errors.organisation[0]) && /no máximo 64 /.test(e.errors.time_zone[0]));
  await S.save_settings(repo, ADMIN, { organisation: 'x'.repeat(200) });
  assert.equal(repo.model.settings.organisation.length, 200, 'exactly the maximum');
  await assert.rejects(S.save_settings(repo, ADMIN, { organisation: 'a\u0000b' }), refused('FormError', /caracteres nulos/));
  await assert.rejects(S.save_settings(repo, ADMIN, { time_zone: '../../etc' }), refused('FormError'));
  await S.save_settings(repo, ADMIN, null);
  assert.equal(repo.model.settings.organisation, '', 'no fields: both empty');
});

test('only an administrator changes the settings; nothing is written otherwise', async () => {
  const { repo, storage } = await world();
  const before = storage.files['settings.toml'].text;
  for (const actor of [EDITOR, VIEWER, { person: '4', role: null }, null, { person: '1', role: 'Admin' }]) {
    await assert.rejects(S.save_settings(repo, actor, { organisation: 'X' }), refused('Forbidden'), JSON.stringify(actor));
    await assert.rejects(S.set_roles(repo, actor, { 4: 'admin' }), refused('Forbidden'), JSON.stringify(actor));
  }
  assert.equal(storage.files['settings.toml'].text, before);
});

test('roles: given, changed and taken away; the others kept, a role of a person that does not exist too', async () => {
  const { repo } = await world({ 'settings.toml': SETTINGS + '99 = "viewer"\n' });
  const roles = await S.set_roles(repo, ADMIN, { 4: 'editor', 3: '', 2: 'admin' });
  assert.deepEqual(Object.assign({}, roles), { 1: 'admin', 2: 'admin', 4: 'editor', 99: 'viewer' });
  assert.equal(W.roleOf(repo.model, '3'), null);
  await S.set_roles(repo, ADMIN, { 3: null });
  assert.equal(repo.model.settings.roles['3'], undefined);
});

test('roles: a person that does not exist, a value that is no role, or nothing to change are refused', async () => {
  const { repo, storage } = await world();
  const before = storage.files['settings.toml'].text;
  await assert.rejects(S.set_roles(repo, ADMIN, { 99: 'admin' }), (e) => e.name === 'FormError' && /no longer exists/.test(e.errors.role_99[0]));
  await assert.rejects(S.set_roles(repo, ADMIN, { 4: 'root' }), (e) => e.name === 'FormError' && /Selecione uma opção válida/.test(e.errors.role_4[0]));
  await assert.rejects(S.set_roles(repo, ADMIN, { 4: 'Admin' }), refused('FormError'), 'case counts');
  await assert.rejects(S.set_roles(repo, ADMIN, { constructor: 'admin' }), refused('FormError'));
  await assert.rejects(S.set_roles(repo, ADMIN, { __proto__: 'admin' }), refused('SettingsError', /Nothing to change/));
  for (const bad of [{}, null, undefined, [], 'admin']) await assert.rejects(S.set_roles(repo, ADMIN, bad), refused('SettingsError', /Nothing to change/));
  assert.equal(storage.files['settings.toml'].text, before);
});

test('roles: at least one administrator stays while any role is given (STO-0032); taking all away is allowed (STO-0031)', async () => {
  const { repo } = await world();
  await assert.rejects(S.set_roles(repo, ADMIN, { 1: 'editor' }), refused('SettingsError', /At least one person must be an administrator/));
  await assert.rejects(S.set_roles(repo, ADMIN, { 1: '' }), refused('SettingsError'));
  await S.set_roles(repo, ADMIN, { 1: '', 2: '', 3: '' });
  assert.equal(W.hasRoles(repo.model), false);
  assert.equal(W.roleOf(repo.model, '4'), 'admin', 'with no role anywhere, everyone is an administrator again');
});

test('a folder with no roles: whoever uses it gives the first ones; one must be an administrator', async () => {
  const { repo } = await world({ 'settings.toml': null });
  const actor = W.actor(repo.model, null);
  assert.deepEqual(actor, { person: null, role: 'admin' });
  await assert.rejects(S.set_roles(repo, actor, { 2: 'editor' }), refused('SettingsError'));
  await S.set_roles(repo, actor, { 2: 'admin', 3: 'viewer' });
  assert.deepEqual(W.actor(repo.model, null), { person: null, role: null }, 'from now on, the roles decide');
  assert.equal(repo.model.settings.time_zone, '');
});

test('a settings.toml with a problem is not written; a failed write leaves the model as it was', async () => {
  const { repo } = await world({ 'settings.toml': SETTINGS + '5 = "boss"\n' });
  assert.ok(repo.model.blocked.has('settings.toml'));
  await assert.rejects(S.save_settings(repo, ADMIN, { organisation: 'X' }), (e) => e.code === 'blocked');
  const failing = await world({}, { failWrite: true });
  await assert.rejects(S.set_roles(failing.repo, ADMIN, { 4: 'viewer' }), (e) => e.code === 'write');
  assert.equal(failing.repo.model.settings.roles['4'], undefined);
});

test('a person given a role can not be deleted until it is taken away here (STO-0021)', async () => {
  const { repo } = await world();
  await assert.rejects(L.delete_person(repo, ADMIN, '3'), /has the role viewer in this folder, so it can't be deleted\. Change the role in Settings first\./);
  await S.set_roles(repo, ADMIN, { 3: '' });
  await L.delete_person(repo, ADMIN, '3');
  assert.equal(repo.model.person.has('3'), false);
});

// Django's own form messages in the original's language, pt-pt (UI-0024): the texts its pt catalogue gives, printed by
// the original's Django 2026-12-20 (forms.CharField(max_length=1).clean('ab') and so on), its omissions included.
// @relation(UI-0024, scope=function)
test('Django\'s form messages are the original\'s, in Portuguese, word for word', () => {
  const { DJANGO } = require('../app/js/services/common.js');
  assert.equal(DJANGO.required, 'Este campo é obrigatório.');
  assert.equal(DJANGO.maxLength(1, 2), 'Garanta que este valor tenha no máximo 1 caractere (tem 2).');
  assert.equal(DJANGO.maxLength(5, 7), 'Garanta que este valor tenha no máximo 5 caracteres (tem 7).');
  assert.equal(DJANGO.date, 'Introduza uma data válida.');
  assert.equal(DJANGO.time, 'Introduza uma hora válida.');
  assert.equal(DJANGO.integer, 'Introduza um número inteiro.');
  assert.equal(DJANGO.min(1), 'Garanta que este valor seja maior ou igual a 1.');
  assert.equal(DJANGO.max(9), 'Garanta que este valor seja menor ou igual a 9.');
  assert.equal(DJANGO.nullChar, 'Não são permitidos caracteres nulos.');
  assert.equal(DJANGO.modelChoice, 'Selecione uma opção válida. Esse valor não se encontra opções disponíveis.');
  assert.equal(DJANGO.choice('zz'), 'Selecione uma opção válida. zz não se encontra nas opções disponíveis.');
});
