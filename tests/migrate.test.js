// The converter from a dump of ContractMgr's database to a data folder (STO-0008), and the example made from the fixture (STO-0018).
// @relation(STO-0008, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const C = require('../tools/migrate/convert.js');
const gen = require('../tools/gen-example.js');
const { EXAMPLE } = require('./example.js');

const ROOT = path.join(__dirname, '..');
const FIXTURE = path.join(ROOT, 'tools', 'oracle', 'fixture.json');
const fixture = () => JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));

function folder(dir) {
  const out = {};
  (function walk(rel) {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const p = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(p);
      else out[p] = fs.readFileSync(path.join(dir, p));
    }
  })('');
  return out;
}
const same = (files, dir) => {
  const disk = folder(dir);
  assert.deepEqual(Object.keys(files).sort(), Object.keys(disk).sort());
  for (const p of Object.keys(files)) assert.ok(Buffer.from(files[p]).equals(disk[p]), p + ' differs');
};

// A dump of one tenant with one record of each kind that the tests change.
function dump(extra = []) {
  const T = 1;
  return [
    { model: 'tenants.tenant', pk: T, fields: { slug: 't', name: 'Org', is_active: true, created_at: '2025-01-01T00:00:00Z' } },
    { model: 'contracts.keyperson', pk: 1, fields: { tenant: T, ref: 'CSA', name: '', title: null, organisation: '', role: '', legacy_path: '' } },
    { model: 'tenants.membership', pk: 1, fields: { user: ['csa'], tenant: T, role: 'admin' } },
    { model: 'scopes.scope', pk: 1, fields: { tenant: T, name: 'DGA', parent: null, path: '/1/', started: null, ended: null, legacy_path: '',
      created_at: '2025-01-01T10:00:00.999Z', updated_at: '2025-01-01T10:00:00Z' } },
    ...extra,
  ];
}
const contract = (pk, fields = {}) => ({ model: 'contracts.contract', pk, fields: Object.assign({ tenant: 1, number: '', contract_date: null, aka: '',
  description: '', value: null, scope: null, supplier: null, manager: null, tender_ref: '', tender: null, starts_on: null, ends_on: null,
  real_starts_on: null, real_ends_on: null, notes: '', forecast_dist: 'manual', archived: false, legacy_path: '',
  created_at: '2025-01-01T10:00:00Z', updated_at: '2025-01-01T10:00:00Z', inherits: [] }, fields) });
const tender = (pk, fields = {}) => ({ model: 'tenders.tender', pk, fields: Object.assign({ tenant: 1, internal_id: '', reference: '', aka: '',
  description: '', scope: null, tender_type: null, price_base: null, state: 'lead', state_due: null, focal_np: null, focal_nac: null,
  focal_umc: null, notes: '', archived: false, legacy_path: '', created_at: '2025-01-01T10:00:00Z', updated_at: '2025-01-01T10:00:00Z', lots: [] }, fields) });
const entry = (pk, fields = {}) => ({ model: 'contracts.contractjournalentry', pk, fields: Object.assign({ tenant: 1, contract: 1, date: '2026-01-01',
  author: null, author_name: '', description: 'x', body: '', created_at: '2026-01-01T10:00:00Z', kind: 'note', owner: null, due: null, done_at: null }, fields) });
const image = (pk, type = 'image/png') => ({ model: 'contracts.journalimage', pk, fields: { tenant: 1, name: 'a.png', content_type: type,
  data: Buffer.from('PNG!').toString('base64'), created_at: '2026-01-01T10:00:00Z' } });

// @relation(STO-0018, scope=function)
test('the fixture converts to example/ byte for byte, pictures included (STO-0018)', () => {
  const r = C.convert(fixture());
  same(r.files, EXAMPLE);
  assert.deepEqual(r.notes, ['auth.user: 3 records not converted (not part of the data folder)']);
});

test('the conversion is reproducible: the order of the dump changes nothing', () => {
  const a = C.convert(fixture()).files;
  const shuffled = fixture().reverse();
  const b = C.convert(shuffled).files;
  assert.deepEqual(Object.keys(b).sort(), Object.keys(a).sort());
  for (const p of Object.keys(a)) assert.ok(Buffer.from(a[p]).equals(Buffer.from(b[p])), p);
});

test('the example reads without a problem and every count of the dump is in the folder', () => {
  const r = C.convert(fixture());
  const { problems, counts } = C.check(r.files);
  assert.deepEqual(problems, []);
  assert.deepEqual(counts, r.counts);
  assert.equal(counts.contracts, 4);
  assert.equal(counts.pictures, 1);
});

// @relation(STO-0018, scope=function)
test('app/js/example-data.js is the example as it is now (run npm run gen-example)', () => {
  assert.equal(fs.readFileSync(gen.OUT, 'utf8'), gen.build());
  const data = {};
  new Function('self', gen.build())(data);
  assert.ok(data.CM.exampleData.files['contracts/1.toml'].startsWith('schema = 1\n'));
  assert.ok(Buffer.from(data.CM.exampleData.images['images/1.png'], 'base64').equals(fs.readFileSync(path.join(EXAMPLE, 'images/1.png'))));
});

test('settings: the tenant, the time zone, the counters and the roles of the users who are key people', () => {
  const r = C.convert(dump([
    { model: 'contracts.contractnumbersequence', pk: 1, fields: { tenant: 1, year: 2026, last: 7 } },
    { model: 'tenants.membership', pk: 2, fields: { user: ['nobody'], tenant: 1, role: 'editor' } },
  ]));
  assert.equal(r.files['settings.toml'], 'schema = 1\norganisation = "Org"\ntime_zone = "Europe/Lisbon"\n\n[counters]\n2026 = 7\n\n[roles]\n1 = "admin"\n');
  assert.deepEqual(r.notes, ['user nobody (editor) is no key person: add one with that ref and give it the role in settings.toml']);
});

test('a user named by its number is found through auth.user; the match of a username and a ref ignores case', () => {
  const d = dump([{ model: 'auth.user', pk: 5, fields: { username: 'Csa', password: '!' } }]);
  d.find((x) => x.model === 'tenants.membership').fields.user = 5;
  const r = C.convert(d);
  assert.match(r.files['settings.toml'], /\[roles\]\n1 = "admin"/);
  assert.deepEqual(r.notes, ['auth.user: 1 records not converted (not part of the data folder)']);
});

test('a move by a user who is no key person keeps no author and is reported', () => {
  const r = C.convert(dump([
    { model: 'scopes.movebatch', pk: 3, fields: { tenant: 1, user: ['ghost'], summary: 'Moved', created_at: '2026-01-01T10:00:00Z', undone_at: null } },
    { model: 'scopes.moveentry', pk: 9, fields: { tenant: 1, batch: 3, scope_pk: 1, scope_name: 'DGA', old_parent_pk: null, new_parent_pk: 77 } },
    { model: 'scopes.moveentry', pk: 8, fields: { tenant: 1, batch: 3, scope_pk: 2, scope_name: 'Old', old_parent_pk: 1, new_parent_pk: null } },
  ]));
  assert.equal(r.files['scopes-history.toml'], 'schema = 1\n\n[[moves]]\nid = "3"\nsummary = "Moved"\ncreated_at = 2026-01-01T10:00:00Z\n' +
    'entries = [\n  { scope = "2", name = "Old", from = "1" },\n  { scope = "1", name = "DGA", to = "77" },\n]\n');
  assert.deepEqual(r.notes, ['move 3 was made by ghost, who is no key person: it has no author']);
});

test('moments lose their fraction of a second; money keeps its cents; an empty amount is left out', () => {
  const r = C.convert(dump([contract(1, { value: '45000.50', created_at: '2025-03-02T11:20:00.999Z' }),
    { model: 'contracts.contractcharge', pk: 1, fields: { tenant: 1, contract: 1, key: '2026', forecast: '0.00', plan: null, real: '-1.05' } }]));
  assert.match(r.files['scopes.toml'], /created_at = 2025-01-01T10:00:00Z/);
  assert.equal(r.files['contracts/1.toml'], 'schema = 1\nvalue = "45000.50"\ncreated_at = 2025-03-02T11:20:00Z\n\n' +
    '[[charges]]\nkey = "2026"\nforecast = "0.00"\nreal = "-1.05"\n');
});

test('texts are carried exactly: line breaks of every kind, spaces at the ends, quotes, backslashes, control characters', () => {
  const hard = ' "a"\\b\r\n\tc # d """ e\u0001\u2028é😀 \n';
  const r = C.convert(dump([contract(1, { notes: hard, description: hard.trim() }), entry(4, { description: 'y', body: hard })]));
  const m = C.check(r.files).model;
  assert.deepEqual(m.problems, []);
  const c = m.contract.get('1');
  assert.equal(c.notes, hard);
  assert.equal(c.description, hard.trim());
  assert.equal(c.journal[0].body, hard);
});

test('notes: pictures and links of the ContractMgr server become addresses of the folder; others are kept', () => {
  const body = '<p><img src="/t/t/contracts/images/7/" alt="x"><img src="/t/t/contracts/images/8/"><img src="/t/t/contracts/images/9/">' +
    '<a href="/t/t/contracts/3/">c</a><a href="/t/other/tenders/2/?tab=journal#j5">t</a><a href="/t/t/">home</a>' +
    '<a href="https://example.com/t/x/">e</a><a href="#/scopes/1">s</a>[[tender:2]] /t/t/ as text</p>';
  const r = C.convert(dump([contract(1), entry(4, { body }), image(7), image(8, 'image/svg+xml')]));
  const m = C.check(r.files).model;
  assert.equal(m.contract.get('1').journal[0].body, '<p><img src="images/7.png" alt="x"><img src="/t/t/contracts/images/8/">' +
    '<img src="/t/t/contracts/images/9/"><a href="#/contracts/3">c</a><a href="#/tenders/2?tab=journal#j5">t</a><a href="#/">home</a>' +
    '<a href="https://example.com/t/x/">e</a><a href="#/scopes/1">s</a>[[tender:2]] /t/t/ as text</p>');
  assert.ok(Buffer.from('PNG!').equals(r.files['images/7.png']));
  assert.equal(r.files['images/8.svg'], undefined);
  assert.deepEqual(r.notes, ['picture 8 is image/svg+xml, which the application does not show: left out',
    'contracts/1.toml journal 4: shows picture 8, which the dump does not have',
    'contracts/1.toml journal 4: shows picture 9, which the dump does not have']);
  assert.deepEqual(m.problems.map((p) => p.file + ' ' + p.where + ' ' + p.message),
    ['contracts/1.toml journal[id 4].body points at an address of the ContractMgr server (/t/...); it opens nothing here']);
});

test('tenders: a pair of lots and a shared journal entry are stored in the tender that comes first; empty phases are left out', () => {
  const r = C.convert(dump([tender(10, { lots: [9, 2] }), tender(9, { lots: [10] }), tender(2, { lots: [10] }),
    { model: 'tenders.tenderphase', pk: 1, fields: { tenant: 1, tender: 9, phase: 'go', due_on: null, real_on: '2026-01-05' } },
    { model: 'tenders.tenderphase', pk: 2, fields: { tenant: 1, tender: 9, phase: 'start', due_on: null, real_on: null } },
    { model: 'tenders.tenderjournalentry', pk: 5, fields: { tenant: 1, tenders: [10, 9], date: '2026-01-01', author: null, author_name: '',
      description: '', body: '', legacy_path: '', created_at: '2026-01-01T10:00:00Z', kind: 'note', owner: null, due: null, done_at: null } },
    { model: 'tenders.tenderjournalentry', pk: 6, fields: { tenant: 1, tenders: [], date: '2026-01-01', author: null, author_name: '',
      description: '', body: '', legacy_path: '', created_at: '2026-01-01T10:00:00Z', kind: 'note', owner: null, due: null, done_at: null } },
  ]));
  assert.match(r.files['tenders/2.toml'], /^lots = \["10"\]$/m);
  assert.match(r.files['tenders/9.toml'], /^lots = \["10"\]$/m);
  assert.doesNotMatch(r.files['tenders/10.toml'], /lots/);
  assert.match(r.files['tenders/9.toml'], /\[phases\]\ngo = \{ real_on = 2026-01-05 \}\n\n\[\[journal\]\]\nid = "5"\ndate = 2026-01-01\ncreated_at = 2026-01-01T10:00:00Z\nalso = \["10"\]\n/);
  assert.deepEqual(r.notes, ['tender journal entry 6 belongs to no tender: left out']);
  const m = C.check(r.files).model;
  assert.deepEqual(m.refs.lots.list('10').sort(), ['2', '9']);
  assert.deepEqual(m.problems, []);
});

test('one tenant is converted: chosen by --tenant when the dump has several; the records of the others are left out', () => {
  const two = dump([{ model: 'tenants.tenant', pk: 2, fields: { slug: 'u', name: 'Other', is_active: true, created_at: '2025-01-01T00:00:00Z' } },
    { model: 'contracts.supplier', pk: 4, fields: { tenant: 2, name: 'Theirs', group: '', legacy_path: '' } },
    { model: 'contracts.supplier', pk: 3, fields: { tenant: 1, name: 'Ours', group: '', legacy_path: '' } }]);
  assert.throws(() => C.convert(two), { name: 'Error', message: 'The dump has 2 tenants (t, u): choose one with --tenant <slug>' });
  assert.throws(() => C.convert(two, { tenant: 'x' }), { message: 'No tenant x in the dump; it has: t, u' });
  const r = C.convert(two, { tenant: 't' });
  assert.equal(r.files['suppliers.toml'], 'schema = 1\n\n[[suppliers]]\nid = "3"\nname = "Ours"\n');
  assert.deepEqual(r.notes, ['1 records of other tenants were left out']);
  assert.match(C.convert(two, { tenant: 'u' }).files['settings.toml'], /organisation = "Other"/);
  assert.throws(() => C.convert([]), { message: 'The dump has 0 tenants (none): choose one with --tenant <slug>' });
});

test('what the format would lose stops the conversion: an unknown field, an unknown model of ContractMgr', () => {
  const d = dump([contract(1, { colour: 'red' })]);
  assert.throws(() => C.convert(d), C.ConvertError);
  assert.throws(() => C.convert(d), { message: 'contracts.contract 1 has a field colour that the converter does not know' });
  assert.throws(() => C.convert(dump([{ model: 'contracts.newthing', pk: 1, fields: {} }])),
    { message: 'The dump has contracts.newthing, which the converter does not know; the format would lose it' });
  const r = C.convert(dump([{ model: 'sessions.session', pk: 'abc', fields: {} }, { model: 'admin.logentry', pk: 1, fields: {} }]));
  assert.deepEqual(r.notes, ['admin.logentry: 1 records not converted (not part of the data folder)',
    'sessions.session: 1 records not converted (not part of the data folder)']);
});

test('a hostile dump is refused with a message, never written outside the folder', () => {
  for (const [bad, message] of [
    [{}, /not a list of records/], [null, /not a list of records/], [[null], /no model or fields/], [[{ model: 'x' }], /no model or fields/],
    [dump([contract('../../evil')]), /contracts.contract "..\/..\/evil" has a key that is not an id/],
    [dump([tender('A1')]), /tenders.tender "A1" has a key that is not an id/],
    [dump([contract(1), entry('x y')]), /contracts.contractjournalentry "x y" has a key that is not an id/],
    [dump([image('../x')]), /contracts.journalimage "..\/x" has a key that is not an id/],
    [dump([{ model: 'contracts.supplier', pk: 1, fields: { tenant: 1, name: 'A', group: '', legacy_path: '', __proto__: { x: 1 } } }]), null],
  ]) {
    if (message) assert.throws(() => C.convert(bad), (e) => e instanceof C.ConvertError && message.test(e.message), JSON.stringify(bad).slice(0, 80));
    else assert.doesNotThrow(() => C.convert(bad));
  }
  // a field named __proto__ in the JSON is a field the converter does not know: refused, and nothing is polluted
  const hostile = JSON.parse('[' + JSON.stringify(dump()).slice(1, -1) +
    ',{"model":"contracts.supplier","pk":2,"fields":{"tenant":1,"name":"B","group":"","legacy_path":"","__proto__":{"polluted":1}}}]');
  assert.throws(() => C.convert(hostile), { message: 'contracts.supplier 2 has a field __proto__ that the converter does not know' });
  assert.equal(({}).polluted, undefined);
});

test('the command line writes only into a new or empty folder and says what it found', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm2-convert-'));
  try {
    const out = path.join(tmp, 'folder');
    const run = (...args) => spawnSync(process.execPath, [path.join(ROOT, 'tools/migrate/convert.js'), ...args], { encoding: 'utf8' });
    let p = run(FIXTURE, out);
    assert.equal(p.status, 0, p.stderr);
    assert.match(p.stdout, /contracts\s+4\s+4\n/);
    assert.match(p.stdout, /No problem: every count matches and every reference resolves/);
    same(C.convert(fixture()).files, out);
    p = run(FIXTURE, out);
    assert.equal(p.status, 2);
    assert.match(p.stderr, /is not empty/);
    assert.equal(run(FIXTURE).status, 2);
    const bad = path.join(tmp, 'bad.json');
    fs.writeFileSync(bad, '{not json');
    p = run(bad, path.join(tmp, 'b'));
    assert.equal(p.status, 1);
    assert.equal(fs.existsSync(path.join(tmp, 'b')), false);
    fs.writeFileSync(bad, JSON.stringify(dump([contract(1, { starts_on: '2026-02-01', ends_on: '2026-01-01' })])));
    p = run(bad, path.join(tmp, 'c'));
    assert.equal(p.status, 0, 'a warning does not fail the conversion');
    assert.match(p.stdout, /warning: contracts\/1.toml ends_on the contractual end is before the contractual start/);
    assert.match(p.stdout, /The folder needs attention/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('values of the dump that are not what their field holds stop the conversion (security review)', () => {
  const seq = (last) => ({ model: 'contracts.contractnumbersequence', pk: 1, fields: { tenant: 1, year: 2026, last } });
  for (const [extra, message] of [
    [[seq('3\n[roles]\n5 = "admin"')], /settings.toml: counters.2026 is not a whole number/],
    [[contract(1, { contract_date: '2025-01-01\n[[journal]]\nid = "9"' })], /contracts\/1.toml: contract_date is not a day/],
    [[contract(1, { created_at: 'yesterday' })], /contracts\/1.toml: created_at is not a moment/],
    [[contract(1, { value: 'lots' })], /contracts\/1.toml: value is not an amount/],
    [[contract(1, { inherits: 'abc' })], /contracts.contract 1: inherits is not a list/],
    [[tender(1, { lots: { 0: 2 } })], /tenders.tender 1: lots is not a list/],
    [[{ model: 'tenders.tenderjournalentry', pk: 5, fields: { tenant: 1, tenders: '1', date: '2026-01-01', author: null, author_name: '',
      description: '', body: '', legacy_path: '', created_at: '2026-01-01T10:00:00Z', kind: 'note', owner: null, due: null, done_at: null } }],
    /tenders.tenderjournalentry 5: tenders is not a list/],
    [[contract(1, { tender: '../x' })], /contracts\/1.toml: tender is not an id/],
  ]) assert.throws(() => C.convert(dump(extra)), (e) => e instanceof C.ConvertError && message.test(e.message), message.source);
});

test('keys of the dump named like the members of every object are ordinary keys: no crash, nothing polluted', () => {
  const r = C.convert(dump([
    { model: '__proto__', pk: 1, fields: {} }, { model: 'constructor', pk: 1, fields: {} },
    { model: 'scopes.moveentry', pk: 1, fields: { tenant: 1, batch: '__proto__', scope_pk: 1, scope_name: 'x', old_parent_pk: null, new_parent_pk: null } },
    { model: 'contracts.contractcharge', pk: 1, fields: { tenant: 1, contract: 'constructor', key: '2026', forecast: null, plan: null, real: null } },
  ]));
  assert.deepEqual(r.notes, ['__proto__: 1 records not converted (not part of the data folder)',
    'constructor: 1 records not converted (not part of the data folder)']);
  assert.equal(({}).push, undefined);
  const { counts } = C.check(r.files);
  assert.equal(r.counts.charges, 1);
  assert.equal(counts.charges, 0, 'the charge of no contract is not in the folder: the counts differ, and the command line says so');
});

test('the command line prints no control character that came from the dump', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm2-convert-'));
  try {
    const file = path.join(tmp, 'd.json');
    fs.writeFileSync(file, JSON.stringify(dump([{ model: 'x.\u001b]0;owned\u0007y', pk: 1, fields: {} },
      { model: 'tenants.membership', pk: 2, fields: { user: ['\u001b[2Jghost\r'], tenant: 1, role: 'viewer' } }])));
    const p = spawnSync(process.execPath, [path.join(ROOT, 'tools/migrate/convert.js'), file, path.join(tmp, 'out')], { encoding: 'utf8' });
    assert.equal(p.status, 0, p.stderr);
    assert.doesNotMatch(p.stdout, /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/);
    assert.match(p.stdout, /note: x\.\?\]0;owned\?y: 1 records not converted/);
    assert.match(p.stdout, /note: user \?\[2Jghost\? \(viewer\) is no key person/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// @relation(SYN-0013, scope=function)
test('gen-example: a link, a hidden file or a file over 5 MB under example/ or example-wabs/ is refused, not embedded', () => {
  const os = require('node:os');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cm2-gen-'));
  try {
    const outside = path.join(base, 'secret.toml');
    fs.writeFileSync(outside, 'schema = 1\n');
    const mk = () => {
      const ex = fs.mkdtempSync(path.join(base, 'ex-')), sy = fs.mkdtempSync(path.join(base, 'sy-'));
      fs.writeFileSync(path.join(ex, 'settings.toml'), 'schema = 1\n');
      fs.mkdirSync(path.join(sy, 'data')); fs.mkdirSync(path.join(sy, 'wabs', 'instances', 'wf'), { recursive: true });
      return [ex, sy];
    };
    assert.ok(gen.build(...mk()).includes('settings.toml'));
    for (const where of [['sy', 'wabs/instances/wf/leak.toml'], ['sy', 'data/people.toml'], ['ex', 'contracts.toml']]) {
      const [ex, sy] = mk();
      fs.symlinkSync(outside, path.join(where[0] === 'ex' ? ex : sy, where[1]));
      assert.throws(() => gen.build(ex, sy), /link/, where.join(':'));
    }
    const [ex, sy] = mk();
    fs.writeFileSync(path.join(sy, 'wabs', 'instances', 'wf', '.hidden.toml'), 'x');
    fs.mkdirSync(path.join(sy, 'wabs', 'instances', '.git'));
    fs.writeFileSync(path.join(sy, 'wabs', 'instances', '.git', 'a.toml'), 'x');
    assert.ok(!/hidden|\.git/.test(gen.build(ex, sy)));
    const [ex2, sy2] = mk();
    fs.writeFileSync(path.join(sy2, 'wabs', 'instances', 'wf', 'big.toml'), 'x'.repeat(5 * 1024 * 1024 + 1));
    assert.throws(() => gen.build(ex2, sy2), /5 MB/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
