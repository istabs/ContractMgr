// @relation(STO-0011, scope=file)
// @relation(STO-0014, scope=file)
// @relation(STO-0015, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const io = require('../app/js/toml-io.js');
const { withTasks } = require('./example.js');
const SYNC = require('./sync-fixture.js');

// the example folder with its tasks, and the files of the sync with WABS, which the example (the original's data) does not have
const example = Object.assign(withTasks(), SYNC.DATA);
const parse = (path, text) => io.parseFile(path, text);
const errors = (r) => r.problems.filter((p) => p.level === 'error').map((p) => p.where + ' ' + p.message);
const wheres = (r) => r.problems.filter((p) => p.level === 'error').map((p) => p.where);
const warnings = (r) => r.problems.filter((p) => p.level === 'warning').map((p) => p.where + ' ' + p.message);
const contract = (body) => parse('contracts/9.toml', 'schema = 1\n' + body);
const tender = (body) => parse('tenders/9.toml', 'schema = 1\nstate = "go"\n' + body);

test('the example uses every kind of file', () => {
  const kinds = new Set(Object.keys(example).map((p) => io.kindOf(p).kind));
  assert.deepEqual([...kinds].sort(), Object.keys(io.SCHEMAS).sort());
});

test('every example file is read without a problem and written back byte for byte', () => {
  for (const [path, text] of Object.entries(example)) {
    const r = parse(path, text);
    assert.deepEqual(r.problems, [], path);
    assert.equal(r.blocked, false);
    assert.equal(io.serialize(r.kind, r.data), text, path);
  }
});

test('reading what was written gives the same data', () => {
  for (const [path, text] of Object.entries(example)) {
    const r = parse(path, text);
    const again = parse(path, io.serialize(r.kind, r.data));
    assert.deepEqual(again.data, r.data, path);
  }
});

const HOSTILE = [
  'plain', 'with "quotes"', "it's", 'back\\slash', 'ends with a backslash\\', 'C:\\new\\table', '# not a comment', 'a = 1',
  '[[journal]]', '"""', '"""inside"""', "'''", 'ends with "', 'ends with ""', '"', '\\"', '\\u0041 literally', 'tab\there',
  'line\nbreak', 'ends with a line break\n', '\nstarts with one', '\n', '\n\n', 'windows\r\nline', 'lone\rreturn',
  'nul\u0000and\u001f\u007fcontrols\b\f', 'Ação composed', 'Ac\u0327a\u0303o decomposed', 'emoji 😀 and 中文', '  spaces  ',
  '<script>alert(1)</script>', '[[contract:ctr-2026-001|x]]', '\u2028\u2029 separators', '\ufeffbom', 'x'.repeat(5000)
];

test('any text survives exactly, in every kind of string field', () => {
  for (const s of HOSTILE) {
    const data = parse('contracts/9.toml', 'schema = 1\n').data;
    data.aka = s; data.notes = s;
    data.journal = [{ ...io.emptyOf({ type: 'inline', fields: io.SCHEMAS.contract.arrays[1].fields }), id: '1', date: '2026-01-01', description: s, body: s }];
    const text = io.serialize('contract', data);
    const back = parse('contracts/9.toml', text);
    assert.deepEqual(errors(back), [], JSON.stringify(s));
    assert.equal(back.data.aka, s, JSON.stringify(s));
    assert.equal(back.data.notes, s);
    assert.equal(back.data.journal[0].description, s);
    assert.equal(back.data.journal[0].body, s);
    assert.equal(io.serialize('contract', back.data), text, 'and the file is stable');
    // inside an inline table (a move of scopes)
    const moves = { moves: [{ id: '1', by: null, summary: '', created_at: null, undone_at: null, entries: [{ scope: '2', name: s, from: null, to: null }] }] };
    assert.equal(parse('scopes-history.toml', io.serialize('history', moves)).data.moves[0].entries[0].name, s);
  }
});

test('composed and decomposed text stay as they were written (names are compared composed, not rewritten)', () => {
  const data = parse('suppliers.toml', 'schema = 1\n[[suppliers]]\nid = "1"\nname = "Ac\u0327a\u0303o"\n').data;
  assert.equal(data.suppliers[0].name, 'Ac\u0327a\u0303o');
  assert.equal(io.serialize('suppliers', data), 'schema = 1\n\n[[suppliers]]\nid = "1"\nname = "Ac\u0327a\u0303o"\n');
});

test('half of a surrogate pair, which UTF-8 cannot hold, becomes U+FFFD', () => {
  const data = parse('contracts/9.toml', 'schema = 1\n').data;
  data.aka = 'a\ud800b\udc00\udc00c\ud83d\ude00';
  assert.equal(parse('contracts/9.toml', io.serialize('contract', data)).data.aka, 'a\ufffdb\ufffd\ufffdc😀');
});

test('a file reordered and written by hand is read as the canonical one', () => {
  const canonical = example['contracts/1.toml'];
  const blocks = canonical.split('\n\n').slice(1); // the tables, without the head
  // the tables in reverse order, and the lines of the one-line tables reversed under their header
  const tables = blocks.reverse().map((b) => {
    const [header, ...rest] = b.trim().split('\n');
    return b.includes('"""') ? b.trim() : [header, ...rest.reverse()].join('\n');
  });
  const handmade = [
    'notes = """\nPreço "fechado" até 2027; ver C:\\\\Contratos\\\\Adobe.\n# Não é um comentário: é texto."""',
    '# a comment of mine', 'archived = false', 'forecast_dist = "monthly"', 'inherits = ["3", "3"]',
    'value = 45000', 'schema = 1', 'number = "12/DGA/2025"', 'contract_date = "2025-03-01"', 'aka = \'Adobe CC\'',
    'description = "Licenças Adobe Creative Cloud\\npara a DGA e as escolas."', 'scope = "3"', 'supplier = "1"', 'manager = "1"',
    'tender = "1"', 'tender_ref = "168/UMC/2024"', 'starts_on = 2025-04-01', 'ends_on = 2027-03-31', 'real_starts_on = 2025-04-15',
    'created_at = 2025-03-02T12:20:00.5+01:00',
  ].join('\r\n') + '\r\n\r\n' + tables.join('\n\n\n') + '\n';
  const r = parse('contracts/1.toml', handmade);
  assert.deepEqual(r.problems, []);
  assert.equal(io.serialize('contract', r.data), canonical);
});

test('empty values are left out, lists and tables come out sorted and without repeats', () => {
  const r = contract('aka = ""\narchived = false\nforecast_dist = "manual"\ninherits = ["b", "10", "9", "b"]\n' +
    '[[charges]]\nkey = "2026-Q2"\n[[charges]]\nkey = "2026"\n[[charges]]\nkey = "2026-m04"\n' +
    '[[journal]]\nid = "b"\ndate = 2026-01-01\nkind = "note"\n[[journal]]\nid = "a"\ndate = 2026-01-01\n[[journal]]\nid = "z"\ndate = 2025-01-01\n');
  assert.deepEqual(r.problems, []);
  assert.equal(io.serialize('contract', r.data), 'schema = 1\ninherits = ["9", "10", "b"]\n\n' +
    '[[charges]]\nkey = "2026"\n\n[[charges]]\nkey = "2026-m04"\n\n[[charges]]\nkey = "2026-Q2"\n\n' +
    '[[journal]]\nid = "z"\ndate = 2025-01-01\n\n[[journal]]\nid = "a"\ndate = 2026-01-01\n\n[[journal]]\nid = "b"\ndate = 2026-01-01\n');
});

test('a tender always has its nine phases; only those with a date are written', () => {
  const r = tender('[phases]\nreqs = { real_on = 2026-02-01 }\ngo = { due_on = 2026-01-01 }\nprep = {}\n');
  assert.deepEqual(Object.keys(r.data.phases), io.PHASES);
  assert.deepEqual(r.data.phases.start, { due_on: null, real_on: null });
  assert.equal(io.serialize('tender', r.data), 'schema = 1\nstate = "go"\n\n[phases]\ngo = { due_on = 2026-01-01 }\nreqs = { real_on = 2026-02-01 }\n');
});

test('what can not be read: the file is reported, nothing is taken, the file is blocked', () => {
  const cases = [
    ['contracts/9.toml', 'schema = 1\nnumber = "unterminated\n', /not valid TOML/],
    ['contracts/9.toml', 'schema = 1\nvalue = 9007199254740993\n', /not valid TOML/],
    ['contracts/9.toml', 'schema = 2\nnumber = "x"\n', /reads only schema = 1/],
    ['contracts/9 (conflicted copy).toml', 'schema = 1\n', /not an id/],
    ['contracts/A9.toml', 'schema = 1\n', /not an id/],
    ['contracts/9.toml', 'schema = 1\nnotes = "' + 'x'.repeat(io.MAX_FILE) + '"\n', /larger than/],
    ['tenders/9.toml', 'schema = 1\n', /state is missing/],
    ['tenders/9.toml', 'schema = 1\nstate = "Go"\n', /state is "Go", not one of lead/],
    ['notes.txt', 'x', /not a file of the data folder/],
  ];
  for (const [path, text, message] of cases) {
    const r = parse(path, text);
    assert.equal(r.data, null, path + ' ' + text.slice(0, 40));
    assert.equal(r.blocked, true);
    assert.match(errors(r).join('\n'), message);
  }
});

test('an impossible day is refused wherever it is a date, and is plain text in strings and comments', () => {
  for (const text of ['schema = 1\ncontract_date = 2026-02-30\n', 'schema = 1\ncreated_at = 2026-02-30T10:00:00Z\n',
    'schema = 1\ninherits = []\n[[journal]]\nid = "1"\ndate = 2025-02-29\n', 'schema = 1\nstarts_on=2026-04-31 # x\n']) {
    const r = contract(text.replace('schema = 1\n', ''));
    assert.equal(r.data, null, text);
    assert.match(errors(r).join(), /is not a day of the calendar/, text);
  }
  const t = tender('[phases]\ngo = { due_on = 2026-01-01, real_on = 2026-02-31 }\n');
  assert.deepEqual(errors(t), ['line 4 has the date 2026-02-31, which is not a day of the calendar']);
  const fine = contract('notes = "2026-02-30 = 2026-02-30"\naka = \'2026-02-30\'\n# 2026-02-30\ndescription = """\na "" 2026-02-30\n\\\n2026-02-30 """"\ntender_ref = "\\"2026-02-30"\ncontract_date = 2024-02-29\n');
  assert.deepEqual(fine.problems, []);
  assert.equal(fine.data.contract_date, '2024-02-29');
  assert.equal(fine.data.description, 'a "" 2026-02-30\n2026-02-30 "');
  assert.deepEqual(io.impossibleDate('a = 1\n\n b = [2026-01-01, 2026-02-29]'), { line: 3, date: '2026-02-29' });
});

test('a missing schema is reported but the file is read', () => {
  const r = parse('suppliers.toml', '[[suppliers]]\nid = "1"\nname = "A"\n');
  assert.deepEqual(errors(r), ['schema is missing (schema = 1)']);
  assert.equal(r.blocked, true);
  assert.equal(r.data.suppliers[0].name, 'A');
});

test('a value of the wrong type or format is dropped and reported; the rest of the record is kept', () => {
  const cases = [
    ['contract_date = "2026-02-30"', 'contract_date'], ['contract_date = "1/2/2026"', 'contract_date'], ['starts_on = 2026-01-01T10:00:00Z', 'starts_on'],
    ['created_at = 2026-01-01T10:00:00', 'created_at'], ['created_at = 2026-01-01', 'created_at'],
    ['value = "1.005"', 'value'], ['value = "10,50"', 'value'], ['value = 1e20', 'value'], ['value = true', 'value'],
    ['archived = "yes"', 'archived'], ['scope = "A1"', 'scope'], ['scope = 3', 'scope'], ['inherits = ["1", "x y"]', 'inherits'],
    ['inherits = "1"', 'inherits'], ['forecast_dist = "weekly"', 'forecast_dist'], ['number = 12', 'number'], ['bogus = 1', 'bogus'],
  ];
  for (const [line, field] of cases) {
    const r = contract('aka = "kept"\n' + line + '\n');
    assert.equal(r.blocked, true, line);
    assert.equal(r.data.aka, 'kept', line);
    assert.deepEqual(wheres(r), [field], line);
    if (field !== 'bogus') assert.deepEqual(r.data[field], io.emptyOf(io.SCHEMAS.contract.top.find((f) => f.name === field)), line);
  }
});

test('an entry that lacks what it needs is left out and reported; a repeated id too', () => {
  const r = contract('[[journal]]\nid = "1"\ndescription = "no date"\n[[journal]]\ndate = 2026-01-01\n[[journal]]\nid = "2"\ndate = 2026-01-01\n' +
    '[[journal]]\nid = "2"\ndate = 2026-01-02\n[[journal]]\nid = "3"\ndate = 2026-01-03\nkind = "task"\n[[charges]]\nplan = "1.00"\n[[events]]\nid = "1"\n[journal]\n');
  assert.equal(r.data, null, 'a table where a list of tables belongs makes the file unreadable');
  const ok = contract('[[journal]]\nid = "1"\ndescription = "no date"\n[[journal]]\ndate = 2026-01-01\n[[journal]]\nid = "2"\ndate = 2026-01-01\n' +
    '[[journal]]\nid = "2"\ndate = 2026-01-02\n[[journal]]\nid = "3"\ndate = 2026-01-03\nkind = "task"\n[[charges]]\nplan = "1.00"\n[[events]]\nid = "1"\n');
  assert.deepEqual(ok.data.journal.map((e) => [e.id, e.kind]), [['2', 'note'], ['3', 'note']]);
  assert.deepEqual(ok.data.charges, []);
  assert.deepEqual(ok.data.events, []);
  assert.deepEqual(errors(ok), ['charges[#1].key is missing', 'journal[id 1].date is missing', 'journal[#2].id is missing',
    'journal[id 2] has the same id as another journal of this file', 'journal[id 3].kind is "task", not one of note, todo', 'events[id 1].at is missing']);
  assert.equal(ok.blocked, true);
});

test('tables of fixed or checked keys refuse anything else, without polluting objects', () => {
  const s = parse('settings.toml', 'schema = 1\n[counters]\n2026 = 3\n26 = 1\n2025 = -1\n__proto__ = 5\n[roles]\n1 = "admin"\nA = "editor"\n2 = "boss"\n"__proto__" = "admin"\n');
  assert.deepEqual({ ...s.data.counters }, { 2026: 3 });
  assert.deepEqual({ ...s.data.roles }, { 1: 'admin' });
  assert.equal(Object.getPrototypeOf(s.data.roles), null, 'keys come from the file: no inherited ones');
  assert.equal({}.admin, undefined);
  assert.equal(errors(s).length, 6);
  const t = tender('[phases]\nfinal = { due_on = 2026-01-01 }\ngo = { due_on = 2026-01-01, when = 1 }\nstart = "2026-01-01"\n');
  assert.deepEqual(wheres(t), ['phases.final', 'phases.go', 'phases.start']);
  const ty = parse('tender-types.toml', 'schema = 1\n[[types]]\nid = "1"\ncode = "x"\nphase_offsets = { go = 0, later = 5 }\n[[types]]\nid = "2"\ncode = "y"\nphase_offsets = { go = -1 }\n' +
    '[[types]]\nid = "3"\ncode = "z"\nmin_entities = 32768\nmonths = -1\n');
  assert.deepEqual(wheres(ty), ['types[id 1].phase_offsets', 'types[id 2].phase_offsets', 'types[id 3].min_entities', 'types[id 3].months']);
  assert.deepEqual(ty.data.types.map((x) => x.phase_offsets), [{}, {}, {}]);
});

test('the rule of each field is a warning and the value is kept: maximum length, blank, not negative', () => {
  let checked = 0;
  for (const [kind, schema] of Object.entries(io.SCHEMAS)) {
    if (schema.strict) continue; // the files of the tasks: tasks-format.test.js
    const groups = [{ fields: schema.top || [], array: null }].concat((schema.arrays || []).map((a) => ({ fields: a.fields, array: a.name })));
    for (const { fields, array } of groups) {
      const base = (array ? '[[' + array + ']]\n' : '') + fields.filter((f) => f.required && f.name !== 'state').map((f) =>
        f.name + ' = ' + ({ id: '"1"', date: '2026-01-01', datetime: '2026-01-01T00:00:00Z', str: '"x"', enum: '"go"' })[f.type]).join('\n');
      const path = io.SCHEMAS[kind].path.replace('<id>', '9');
      const head = 'schema = 1\n' + (kind === 'tender' ? 'state = "go"\n' : '');
      const read = (extra) => {
        const lines = base.split('\n').filter((l) => !l.startsWith(extra.split(' ')[0] + ' '));
        const text = array ? head + lines.concat([extra]).join('\n') : head + extra + '\n' + lines.join('\n');
        return parse(path, text + '\n');
      };
      for (const f of fields) {
        const at = (array ? array + '[id 1].' : '') + f.name;
        if (f.max) {
          let r = read(f.name + ' = "' + 'é'.repeat(f.max) + '"');
          assert.deepEqual(r.problems, [], kind + ' ' + at + ' at the maximum');
          r = read(f.name + ' = "' + 'é'.repeat(f.max + 1) + '"');
          assert.deepEqual(r.problems.map((p) => p.level + ' ' + p.where), ['warning ' + at.replace('[id 1]', array && f.name === 'id' ? '[id 1]' : '[id 1]')].map((x) => array && !fields.some((g) => g.name === 'id') ? x.replace('[id 1]', '[#1]') : x), kind + ' ' + at);
          assert.equal(r.blocked, false);
          checked++;
        }
        if (f.nonblank) {
          assert.match(warnings(read(f.name + ' = " \\t "')).join(), /is blank/, kind + ' ' + at);
          checked++;
        }
        if (f.type === 'money') {
          const r = read(f.name + ' = "-0.01"');
          assert.equal(warnings(r).length, f.min === 0 ? 1 : 0, kind + ' ' + at);
          checked++;
        }
      }
    }
  }
  assert.ok(checked >= 40, 'checked ' + checked + ' rules');
});

test('the rows of a move keep their own rule', () => {
  const r = parse('scopes-history.toml', 'schema = 1\n[[moves]]\nid = "1"\nentries = [{ scope = "2", name = "' + 'x'.repeat(201) + '" }, { name = "no scope" }]\n');
  assert.match(errors(r).join(), /moves\[id 1\]\.entries is a list/);
  const ok = parse('scopes-history.toml', 'schema = 1\n[[moves]]\nid = "1"\nentries = [{ scope = "2", name = "' + 'x'.repeat(201) + '" }]\n');
  assert.deepEqual(warnings(ok), ['moves[id 1].entries[1].name is longer than 200 characters']);
});

test('paths, what each file of the folder is, and the pictures', () => {
  assert.equal(io.pathOf('contract', 'k3f9aq7z'), 'contracts/k3f9aq7z.toml');
  assert.equal(io.pathOf('settings'), 'settings.toml');
  assert.throws(() => io.pathOf('tender', '../x'), /Not an id/);
  assert.throws(() => io.pathOf('nothing'), /Unknown kind/);
  assert.throws(() => io.serialize('nothing', {}), /Unknown kind/);
  // a name that is not an id is reported from its path, without reading the file (Gate B E, STO-0028)
  const roles = { 'settings.toml': 'toml', 'contracts/1.toml': 'toml', 'tenders/a-1.toml': 'toml', 'contracts/1 (copy).toml': 'report',
    'images/1.png': 'image', 'images/1.svg': 'report', 'images/1.PNG': 'report', 'contracts/notes.txt': 'report', 'contracts/sub/1.toml': 'report',
    'contracts/.DS_Store': 'ignore', '.git/config': 'ignore', 'README.md': 'ignore', 'backup/settings.toml': 'ignore' };
  for (const [path, role] of Object.entries(roles)) assert.equal(io.roleOf(path), role, path);
  assert.deepEqual(io.imageFile('images/12.jpg'), { kind: 'image', path: 'images/12.jpg', id: '12', ext: 'jpg', data: null, blocked: false, problems: [] });
  const bad = io.imageFile('images/Photo 1.png');
  assert.equal(bad.blocked, true);
  assert.equal(bad.problems.length, 1);
});

/* ---------- Gate B: files reported from their path alone, files that can't be read ---------- */

// @relation(STO-0028, scope=function)
test('a file the application does not use is reported from its path, with the messages parseFile gives (Gate B E)', () => {
  for (const path of ['contracts/signed.pdf', 'tenders/notes.txt', 'images/1.svg', 'contracts/12 (conflicted copy).toml', 'tenders/A1.toml', 'contracts/sub/1.toml']) {
    assert.equal(io.roleOf(path), 'report', path);
    const r = io.pathFile(path);
    assert.deepEqual(r, io.parseFile(path, 'schema = 1\n'), path);
    assert.equal(r.data, null);
    assert.equal(r.blocked, true);
    assert.equal(r.problems.length, 1);
    assert.equal(r.problems[0].level, 'error');
  }
  assert.match(io.pathFile('contracts/signed.pdf').problems[0].message, /^is not a file of the data folder$/);
  assert.match(io.pathFile('contracts/12 (conflicted copy).toml').problems[0].message, /^has a name that is not an id: compare it with the record it copies, then remove or rename it$/);
  assert.equal(io.pathFile('contracts/12 (conflicted copy).toml').kind, 'contract');
});

// @relation(STO-0029, scope=function)
test('a TOML file at the top of the folder that is not one of the application is reported; a copy names the file it copies (Gate B F)', () => {
  const copies = {
    "suppliers (Ana's conflicted copy 2026-12-20).toml": 'suppliers.toml', // Dropbox
    'suppliers (conflicted copy).toml': 'suppliers.toml',
    'people-DESKTOP-7QK.toml': 'people.toml', // OneDrive
    'settings (1).toml': 'settings.toml', // Google Drive, a browser download
    'scopes.sync-conflict-20261220-101500-ABCDEFG.toml': 'scopes.toml', // Syncthing
    'tender-types 2.toml': 'tender-types.toml', // iCloud
    'scopes-history (1).toml': 'scopes-history.toml', // the longest name that fits, not scopes.toml
    'scopes-PC.toml': 'scopes.toml',
  };
  for (const [name, original] of Object.entries(copies)) {
    assert.equal(io.roleOf(name), 'report', name);
    const r = io.pathFile(name);
    assert.equal(r.blocked, true, name);
    assert.equal(r.data, null, name);
    assert.deepEqual(r.problems.map((p) => [p.level, p.file, p.where]), [['error', name, '']], name);
    assert.equal(r.problems[0].message, 'looks like a copy of ' + original + ', such as a synchronisation client leaves when two people change it at once, and is not read: compare it with ' + original + ', copy into that file what is missing, then remove the copy', name);
  }
  // the same name in other capitals is the same file on a disk that ignores them: said so (STO-0048)
  for (const [name, original] of [['highlights.TOML', 'highlights.toml'], ['Suppliers.toml', 'suppliers.toml'], ['SETTINGS.Toml', 'settings.toml']]) {
    assert.equal(io.roleOf(name), 'report', name);
    assert.deepEqual(io.pathFile(name).problems, [{ level: 'error', file: name, where: '', message: 'is ' + original + ' written with other capitals, so it is not read: rename it to ' + original }]);
  }
  for (const name of ['random.toml', 'backup.toml', '__proto__.toml', 'constructor (1).toml', '<img src=x onerror=alert(1)>.toml', ' suppliers.toml']) {
    assert.equal(io.roleOf(name), 'report', name);
    assert.equal(io.pathFile(name).problems[0].message, 'is not a file of the application and is not read: move it out of the data folder', name);
  }
  // not TOML, hidden, or not at the top: ignored as before; the application's own files are read
  for (const name of ['notes.txt', 'README.md', 'suppliers.toml.bak', 'suppliers.tml', '.suppliers.toml', '.toml', 'backup/suppliers (1).toml']) assert.equal(io.roleOf(name), 'ignore', name);
  for (const name of ['settings.toml', 'scopes.toml', 'scopes-history.toml', 'suppliers.toml', 'people.toml', 'tender-types.toml', 'highlights.toml']) assert.equal(io.roleOf(name), 'toml', name);
  // parseFile, given such a path, gives the same report
  assert.deepEqual(io.parseFile('settings (1).toml', 'schema = 1\n'), io.pathFile('settings (1).toml'));
});

// @relation(STO-0025, scope=function)
test('a file the storage could not read is an error that names it and gives the reason; nothing of it is taken (Gate B B)', () => {
  for (const path of ['suppliers.toml', 'contracts/1.toml', 'tenders/a-1.toml']) {
    const r = io.unreadableFile(path, 'The requested file could not be read');
    assert.equal(r.path, path);
    assert.equal(r.kind, io.kindOf(path).kind);
    assert.equal(r.data, null);
    assert.equal(r.blocked, true);
    assert.deepEqual(r.problems, [{ level: 'error', file: path, where: '',
      message: 'could not be read (The requested file could not be read): another program, such as a synchronisation client, may be using it. It is read again when the window gets the focus' }]);
  }
  assert.match(io.unreadableFile('suppliers.toml', '').problems[0].message, /^could not be read: another program/);
});

// @relation(STO-0026, scope=function)
test('the size of a text is counted in UTF-8 bytes: at the limit it fits, one byte over it does not (Gate B C)', () => {
  assert.equal(io.overLimit(''), false);
  assert.equal(io.overLimit('a'.repeat(io.MAX_FILE)), false);
  assert.equal(io.overLimit('a'.repeat(io.MAX_FILE + 1)), true);
  assert.equal(io.overLimit('é'.repeat(io.MAX_FILE / 2)), false);
  assert.equal(io.overLimit('é'.repeat(io.MAX_FILE / 2) + 'a'), true);
  assert.equal(io.overLimit('😀'.repeat(io.MAX_FILE / 4)), false);
  assert.equal(io.overLimit('😀'.repeat(io.MAX_FILE / 4) + 'a'), true);
});

/* ---------- Gate A and security review of M1 ---------- */

test('a text ending in a carriage return keeps it (Gate A 1)', () => {
  for (const s of ['a\nb\r', '\n\r', 'x\r\n\r', 'a\r', '\r\n']) {
    const data = parse('contracts/9.toml', 'schema = 1\n').data;
    data.notes = s;
    assert.equal(parse('contracts/9.toml', io.serialize('contract', data)).data.notes, s, JSON.stringify(s));
  }
});

test('a text is what TOML says it is: a final line break written by hand is kept (security review)', () => {
  assert.equal(contract('notes = "abc\\n"\n').data.notes, 'abc\n');
  assert.equal(contract('notes = """\nabc\n"""\n').data.notes, 'abc\n');
  const r = contract('notes = "abc\\n"\n');
  assert.equal(parse('contracts/9.toml', io.serialize('contract', r.data)).data.notes, 'abc\n');
  // and a standard TOML reader sees in our files exactly the value we keep
  const data = r.data;
  data.notes = 'two\nlines';
  assert.equal(require('../vendor/smol-toml/smol-toml.js').parse(io.serialize('contract', data)).notes, 'two\nlines');
});

test('an empty required text is written, so the record is not lost on the next save (Gate A 2)', () => {
  for (const [kind, path, text] of [
    ['suppliers', 'suppliers.toml', 'schema = 1\n[[suppliers]]\nid = "1"\nname = ""\n'],
    ['scopes', 'scopes.toml', 'schema = 1\n[[scopes]]\nid = "1"\nname = ""\n'],
    ['contract', 'contracts/9.toml', 'schema = 1\n[[charges]]\nkey = ""\nplan = "1.00"\n'],
  ]) {
    const r = parse(path, text);
    assert.equal(r.blocked, false, path);
    const again = parse(path, io.serialize(kind, r.data));
    assert.deepEqual(errors(again), [], path);
    assert.deepEqual(again.data, r.data, path);
  }
});

test('the writer refuses a record without a required value instead of writing a file that can not be read', () => {
  assert.throws(() => io.serialize('highlights', { highlights: [{ id: '1', user: 'CSA', date: null, created_at: null, text: 'x' }] }), /highlights\[id 1\]\.date is required/);
  assert.throws(() => io.serialize('tender', Object.assign(tender('').data, { state: null })), /state is required/);
});

test('keys named like JavaScript object members are unknown keys like any other (security review)', () => {
  for (const name of ['constructor', 'valueOf', 'toString', 'hasOwnProperty', '__proto__']) {
    const top = contract(name + ' = "x"\n');
    assert.deepEqual(wheres(top), [name], name);
    assert.equal(top.blocked, true);
    const inEntry = contract('[[journal]]\nid = "1"\ndate = 2026-01-01\n' + name + ' = "x"\n');
    assert.deepEqual(wheres(inEntry), ['journal[id 1].' + name], name);
    const inline = tender('[phases]\ngo = { due_on = 2026-01-01, ' + name + ' = 1 }\n');
    assert.deepEqual(wheres(inline), ['phases.go'], name);
  }
});

test('an id may be any word, even one JavaScript objects already have (security review)', () => {
  const r = parse('suppliers.toml', 'schema = 1\n[[suppliers]]\nid = "constructor"\nname = "A"\n[[suppliers]]\nid = "to-string"\nname = "B"\n');
  assert.deepEqual(r.problems, []);
  assert.equal(r.data.suppliers.length, 2);
  const s = parse('settings.toml', 'schema = 1\n[roles]\n1 = "admin"\n');
  assert.equal(s.data.roles.constructor, undefined, 'a person without a role has none');
  assert.equal(s.data.roles.toString, undefined);
});

test('long lists of ids are read and written in linear time (security review)', () => {
  const ids = Array.from({ length: 100000 }, (_, i) => '"a' + i + '"');
  const started = Date.now();
  const r = contract('inherits = [' + ids.join(', ') + ', "a5"]\n');
  assert.equal(r.data.inherits.length, 100000);
  io.serialize('contract', r.data);
  assert.ok(Date.now() - started < 2000, 'took ' + (Date.now() - started) + ' ms');
});

test('the size limit counts UTF-8 bytes, not characters (security review)', () => {
  const head = 'schema = 1\nnotes = "';
  const fits = Math.floor((io.MAX_FILE - head.length - 2) / 3); // 一 is 3 bytes in UTF-8
  const over = parse('contracts/9.toml', head + '一'.repeat(fits + 1) + '"\n');
  assert.equal(over.blocked, true);
  assert.match(over.problems[0].message, /larger than 5 MB/);
  const exact = parse('contracts/9.toml', head + '一'.repeat(fits) + '"\n');
  assert.deepEqual(exact.problems.filter((p) => p.level === 'error'), []);
  const emoji = parse('contracts/9.toml', head + '😀'.repeat(Math.floor(io.MAX_FILE / 4)) + '"\n'); // 4 bytes, 2 UTF-16 units
  assert.equal(emoji.blocked, true);
});

test('the writer refuses a day, a moment or a whole number that is not one, so a value can never write TOML of its own (security review M2)', () => {
  const bad = [
    ['contract', { contract_date: '2025-01-01\n[[journal]]\nid = "9"' }, /contract_date is not a day/],
    ['contract', { contract_date: '2026-02-30' }, /contract_date is not a day/],
    ['contract', { created_at: '2025-01-01T00:00:00Z\nnotes = "x"' }, /created_at is not a moment/],
    ['contract', { created_at: '2025-01-01T00:00:00+01:00' }, /created_at is not a moment/],
    ['settings', { counters: Object.assign(Object.create(null), { 2026: '3\n[roles]\n5 = "admin"' }) }, /counters\.2026 is not a whole number/],
    ['settings', { counters: Object.assign(Object.create(null), { 2026: 1.5 }) }, /counters\.2026 is not a whole number/],
    ['settings', { counters: Object.assign(Object.create(null), { 2026: NaN }) }, /counters\.2026 is not a whole number/],
    ['types', { types: [{ id: '1', code: 'x', months: 2 ** 60 }] }, /months is not a whole number/],
    ['contract', { value: 1.5 }, /value is not an amount/],
    ['contract', { archived: 'yes' }, /archived is not yes or no/],
  ];
  for (const [kind, data, message] of bad) assert.throws(() => io.serialize(kind, data), message, JSON.stringify(data));
  assert.equal(io.serialize('settings', { counters: Object.assign(Object.create(null), { 2026: 0 }) }), 'schema = 1\n\n[counters]\n2026 = 0\n');
});

// M9: a failed first write, or a synchronisation client caught half-way, can leave an empty file (STO-0038)
// @relation(STO-0038, scope=function)
test('an empty file (no byte, or only blanks and comments) is an error and is left out whole: it is no record', () => {
  for (const path of ['contracts/n1.toml', 'tenders/n1.toml', 'settings.toml', 'suppliers.toml', 'scopes.toml']) {
    for (const text of ['', '\n', '  \r\n\t', '# a comment\n', '\ufeff']) {
      const r = parse(path, text);
      assert.equal(r.data, null, path + ' ' + JSON.stringify(text));
      assert.equal(r.blocked, true);
      assert.deepEqual(errors(r), [' is empty: a save interrupted half-way can leave such a file. Remove it, or put back its content from a copy'], path);
    }
  }
  // a file with only its schema is not empty: a record with no field (the reader's rules apply as before)
  assert.notEqual(parse('contracts/n1.toml', 'schema = 1\n').data, null);
  assert.notEqual(parse('suppliers.toml', 'schema = 1\n').data, null);
});
