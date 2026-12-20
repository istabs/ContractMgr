// What M4a needs of the original's names, against what the original returns (tests/vectors, written by tools/oracle):
// PostgreSQL's upper(), by which two names are the same (Django's iexact), and the key that orders the siblings of the
// scope tree (scopes/services.py _sort_key).
// @relation(STO-0017, scope=file)
// @relation(STO-0019, scope=file)
// @relation(SCP-0004, scope=file)
// @relation(SCP-0012, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const names = require('../app/js/domain/names.js');
const fold = require('../app/js/domain/fold-data.js');

const read = (name) => require('./vectors/' + name + '.json');

test('names: upper() is PostgreSQL\'s, one character at a time', () => {
  const v = read('names');
  let n = 0;
  for (const c of v.cases.lower_upper) for (const [x, , upper] of c.result) { assert.equal(names.upper(x), upper, JSON.stringify(x)); n++; }
  assert.ok(n > 600);
  assert.equal(names.upper(''), '');
  assert.equal(names.upper('ß'), 'ß'); // towupper keeps it; casefold would not
  assert.equal(names.upper('ǆ'), 'Ǆ');
});

test('names: the sort key of the scope tree is Python\'s, case, accents and compatibility forms ignored', () => {
  const v = read('scopes');
  assert.equal(fold.unicode, v.constants.unidata_version);
  assert.ok(v.cases._sort_key.length > 400);
  for (const c of v.cases._sort_key) assert.deepEqual(names.tree_key(c.args[0]), c.result, JSON.stringify(c.args[0]));
});

test('names: casefold is Python\'s, which is not lower case', () => {
  assert.equal(names.casefold('Straße'), 'strasse');
  assert.equal(names.casefold('ΣΑΣ'), 'σασ');
  assert.equal(names.casefold('ς'), 'σ');
  assert.equal(names.casefold('Ꭰ'), 'Ꭰ'); // Cherokee folds to its capitals
  assert.equal(names.casefold('ꭰ'), 'Ꭰ');
  assert.equal(names.casefold(''), '');
  // the second part of every tree key is the casefold of the name in NFKD
  for (const c of read('scopes').cases._sort_key) assert.equal(names.casefold(c.args[0].normalize('NFKD')), c.result[1]);
});
