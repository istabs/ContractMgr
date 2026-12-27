// @relation(STO-0012, scope=file)
// @relation(SCP-0012, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../app/js/util.js');

test('ids: lower-case letters, digits and hyphens, at most 40, not starting with a hyphen', () => {
  for (const id of ['1', '163', 'k3f9aq7z', 'a-b', 'a'.repeat(40)]) assert.equal(U.isId(id), true, id);
  for (const id of ['', 'A1', 'a_b', '-a', 'a.b', '..', '__proto__', 'a b', 'á', 'a'.repeat(41), 12, null, undefined]) assert.equal(U.isId(id), false, String(id));
});

test('a new id starts with a letter, so it never equals a migrated key', () => {
  const zero = (n) => new Uint8Array(n);
  const max = (n) => new Uint8Array(n).fill(255);
  for (const random of [zero, max, undefined]) {
    const id = U.newId(random);
    assert.equal(U.isId(id), true);
    assert.equal(id.length, 15, 'n, 9 digits of time, 5 random');
    assert.match(id, /^[a-z]/);
  }
  assert.notEqual(U.newId(), U.newId());
});

test('ids sort numbers by value first, then the others by their characters', () => {
  assert.deepEqual(['a', '10', 'b2', '9', '2b', '010'].sort(U.compareIds), ['9', '10', '010', '2b', 'a', 'b2']);
  assert.equal(U.compareIds('7', '7'), 0);
});

test('amounts become exact cents, from text or numbers, at most 12 digits and 2 decimals', () => {
  const cases = [['1234.5', 123450], ['1234.50', 123450], ['1234', 123400], [' 12.00 ', 1200], [1234, 123400], [0.1, 10],
    [1234.56, 123456], ['-5.05', -505], ['007.00', 700], ['999999999999.99', 99999999999999], ['0', 0]];
  for (const [v, cents] of cases) assert.equal(U.centsOf(v), cents, String(v));
  assert.ok(Object.is(U.centsOf('-0.00'), 0), 'no negative zero');
  for (const v of ['1.005', '1e3', '1,50', '1 000.00', '', '.5', '5.', '1000000000000.00', '+5', NaN, Infinity, 1e21, null, undefined, true, [], {}]) {
    assert.equal(U.centsOf(v), undefined, String(v));
  }
});

test('cents are written with two decimals', () => {
  for (const [cents, text] of [[0, '0.00'], [5, '0.05'], [-5, '-0.05'], [123450, '1234.50'], [-100, '-1.00'], [99999999999999, '999999999999.99']]) {
    assert.equal(U.moneyText(cents), text);
    assert.equal(U.centsOf(text), cents);
  }
});

test('a day must exist in the calendar', () => {
  for (const d of ['2024-02-29', '2000-02-29', '2026-12-31', '0001-01-01', '9999-12-31']) assert.equal(U.isDate(d), true, d);
  for (const d of ['2026-02-29', '1900-02-29', '2026-02-30', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00', '0000-01-01',
    '2026-1-01', '26-01-01', '2026-01-01T00:00:00Z', '', null]) assert.equal(U.isDate(d), false, String(d));
});

test('instants are UTC text without fractions; a time without a zone is refused', () => {
  assert.equal(U.instantOf(new Date('2026-01-02T10:00:00.999Z')), '2026-01-02T10:00:00Z');
  assert.equal(U.instantOf('2026-01-02T10:00:00.999+01:00'), '2026-01-02T09:00:00Z');
  assert.equal(U.instantOf('2026-01-02T00:30:00+01:00'), '2026-01-01T23:30:00Z');
  assert.equal(U.instantOf('2026-01-02t10:00:00z'), '2026-01-02T10:00:00Z');
  for (const v of ['2026-01-02T10:00:00', '2026-01-02', '2026-02-30T10:00:00Z', '2026-01-02T24:00:00Z', '2026-01-02T10:60:00Z',
    'x', new Date(NaN), 5, null]) assert.equal(U.instantOf(v), undefined, String(v));
});

test('names compare in composed Unicode, blanks collapsed, case ignored', () => {
  assert.equal(U.collapse('  a \t b\n c  '), 'a b c');
  assert.equal(U.collapse(null), '');
  const N = require('../app/js/domain/names.js'); // the key itself is PostgreSQL's upper(), in names.js
  assert.equal(N.name_key('  Ação   Social '), N.name_key('ac\u0327a\u0303o social'));
  assert.notEqual(N.name_key('Ação'), N.name_key('Acao'));
  assert.equal(N.name_key(null), '');
  assert.equal(U.charLength('😀é'), 2);
  assert.equal(U.charLength('e\u0301'), 2, 'counted as the database counts: code points');
});

test('new ids sort in the order they were made, after every migrated key (Gate A 3)', () => {
  const random = (n) => new Uint8Array(n).fill(7);
  const times = [Date.UTC(2026, 0, 1), Date.UTC(2026, 0, 1) + 1, Date.UTC(2026, 0, 2), Date.UTC(2041, 5, 1), Date.UTC(2099, 11, 31)];
  const ids = times.map((t) => U.newId(random, t));
  for (const id of ids) assert.equal(U.isId(id), true, id);
  assert.equal(new Set(ids).size, ids.length, 'the same random part, different times: different ids');
  assert.deepEqual(ids.slice().reverse().sort(U.compareIds), ids);
  assert.deepEqual(['k', ids[0], '999999999'].sort(U.compareIds)[0], '999999999');
  assert.equal(U.compareIds('999999999', ids[0]), -1);
  // made in the same millisecond: still different, in no particular order
  assert.notEqual(U.newId(undefined, times[0]), U.newId(undefined, times[0]));
  assert.equal(U.newId().length, U.newId(random, times[4]).length, 'always the same length, so the text order is the time order');
});

// Python's " ".join(s.split()) splits on Python's white space, which is not JavaScript's \s: \x1c to \x1f and \x85
// are white space, U+FEFF is not (the original cleans names so: SCP-0012, CTR-0008).
test('collapse and name_key split on Python\'s white space', () => {
  assert.equal(U.collapse('\x1ca\x85b\u3000c\x1f'), 'a b c');
  assert.equal(U.collapse('\ufeffa\ufeff'), '\ufeffa\ufeff');
  assert.equal(U.collapse('a\u200bb'), 'a\u200bb'); // a zero-width space is not white space in either
  assert.equal(U.collapse(' \t\n '), '');
  const N = require('../app/js/domain/names.js');
  assert.equal(N.name_key('\x85Apps\x1c'), N.name_key('apps'));
  assert.notEqual(N.name_key('\ufeffApps'), N.name_key('apps'));
});

// @relation(TSK-0001, scope=function)
test('a time of the day is HH:MM of 24 hours', () => {
  for (const s of ['00:00', '09:05', '19:59', '23:59']) assert.equal(U.isTime(s), true, s);
  for (const s of ['24:00', '9:00', '12:60', '12:5', '12:30:00', ' 12:30', '12:30\n', '', null, undefined, 1230]) assert.equal(U.isTime(s), false, String(s));
});

test('an instant whose year in UTC is not 1 to 9999 is none', () => {
  assert.equal(U.instantOf('9999-12-31T23:59:59-01:00'), undefined);
  assert.equal(U.instantOf('0001-01-01T00:00:00+01:00'), undefined);
  assert.equal(U.instantOf(new Date(8.64e15)), undefined);
  assert.equal(U.instantOf('9999-12-31T23:59:59Z'), '9999-12-31T23:59:59Z');
  assert.equal(U.instantOf('0001-01-01T00:00:00Z'), '0001-01-01T00:00:00Z');
});
