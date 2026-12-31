// What ContractMgr2 holds of TABS is what tools/tabs/copy.js writes from the commit of ../TABS that uids.json
// declares. Skipped where the repository of TABS is not beside this
// project (its files are here; only the comparison needs it).
// @relation(INT-0001, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const copy = require('../tools/tabs/copy.js');

const skip = fs.existsSync(path.join(copy.TABS, '.git')) ? false : 'TABS is not beside this project';

test('every copy is what the tool writes (npm run tabs-copy)', { skip }, () => {
  for (const [f, text] of Object.entries(copy.build())) assert.equal(fs.readFileSync(path.join(copy.ROOT, f), 'utf8'), text, f);
  assert.deepEqual(copy.unknown(), []);
});

test('the ids are renamed all at once, whole ids only', () => {
  assert.equal(copy.rename('// @relation(STO-0042, scope=file) STO-0043 (SYN-0002) XSTO-0042 STO-00421 TSK-0001'),
    '// @relation(STO-0048, scope=file) STO-0049 (STO-0052) XSTO-0042 STO-00421 TSK-0001');
  assert.equal(copy.rename('AAA-0001 AAA-0002', { renamed: { 'AAA-0001': 'AAA-0002', 'AAA-0002': 'AAA-0003' } }), 'AAA-0002 AAA-0003');
});

test('a clash of ids that nobody reviewed is found; one renamed, of the tasks or with the same title is not', { skip }, () => {
  const relate = (id) => copy.unknown(copy.UIDS, { x: '// @relation(' + id + ', scope=file)' });
  for (const id of ['STO-0042', 'TSK-0001', 'STO-0014', 'STO-0029']) assert.deepEqual(relate(id), [], id);
  assert.deepEqual(relate('LST-0009'), ['x: LST-0009'], 'not of TABS, nor here');
  assert.deepEqual(copy.unknown({ ...copy.UIDS, renamed: {} }, { x: '@relation(STO-0042)' }), ['x: STO-0042']);
  assert.throws(() => copy.build({ ...copy.UIDS, requirements: ['TSK-9999'] }), /not a requirement of TABS/);
  assert.throws(() => copy.build({ ...copy.UIDS, files: ['../x.js'] }), /Not a path of the project/);
});

test('every id that TABS and ContractMgr2 both use has the same title, is renamed or was reviewed', { skip }, () => {
  const theirs = copy.theirs(), ours = copy.requirements(copy.ROOT);
  const clash = [...theirs].filter(([id, r]) => ours.has(id) && ours.get(id).title !== r.title && !(id in copy.UIDS.renamed) && !copy.UIDS.reviewed.includes(id)).map(([id]) => id);
  assert.deepEqual(clash, []);
  // an id a rename gives must not be one TABS uses for something else, unless that one is renamed too (all at once)
  const given = Object.values(copy.UIDS.renamed);
  assert.deepEqual(given.filter((id) => theirs.has(id) && !(id in copy.UIDS.renamed)), []);
  assert.equal(new Set(given).size, given.length, 'two ids of TABS would become one');
});

test('what is taken is what TABS committed at the commit declared, or at the one later names', { skip }, () => {
  const file = 'app/js/domain/tasks/status.js';
  assert.equal(copy.source(file, { at: copy.UIDS.at }), copy.source(file, { at: '0'.repeat(40), later: { [file]: copy.UIDS.at } }));
  assert.equal(copy.theirs({ ...copy.UIDS, later: {} }).has('TSK-0016'), false, 'a requirement TABS wrote after `at`');
  const later = '1698e0d';
  for (const bad of [later, 'HEAD', '--output=x', '', undefined]) assert.throws(() => copy.source(file, { at: bad }), /whole hash/, String(bad));
  assert.throws(() => copy.source(file, { at: '0'.repeat(40) }), /TABS does not give/);
  assert.throws(() => copy.source('app/js/no-such.js', { at: copy.UIDS.at }), /TABS does not give/);
  assert.throws(() => copy.build({ ...copy.UIDS, later: { ...copy.UIDS.later, 'app/js/no-such.js': copy.UIDS.at } }), /not copied/);
  assert.throws(() => copy.theirs({ ...copy.UIDS, later: { 'TSK-9999': copy.UIDS.at } }), /not a requirement of TABS/);
});
