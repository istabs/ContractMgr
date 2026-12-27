// The day arithmetic and the Python-like formats that the domain modules share; the expected texts are Python's.
// @relation(STO-0017, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../app/js/domain/days.js');

test('days are counted as whole numbers, across months, leap days and years', () => {
  assert.equal(D.add('2026-12-31', 1), '2027-01-01');
  assert.equal(D.add('2024-02-28', 1), '2024-02-29');
  assert.equal(D.add('2026-03-01', -1), '2026-02-28');
  assert.equal(D.between('2026-03-28', '2026-03-30'), 2, 'no daylight saving in a day count');
  assert.equal(D.weekday('2026-12-07'), 0, 'a Monday');
  assert.equal(D.weekday('2026-12-13'), 6);
});

test('a tie rounds to the even digit, as Python, and anything else to the nearest', () => {
  // python3: [f"{x:.{n}f}" for x, n in ...]
  for (const [x, n, expected] of [[0.0625, 3, '0.062'], [0.1875, 3, '0.188'], [2.5, 0, '2'], [3.5, 0, '4'], [0.25, 1, '0.2'],
    [0.75, 1, '0.8'], [-0.25, 1, '-0.2'], [2.675, 2, '2.67'], [1.005, 2, '1.00'], [6.25, 1, '6.2'], [1234.5678, 3, '1234.568'],
    [0, 3, '0.000'], [46.256, 3, '46.256']]) {
    assert.equal(D.fixed(x, n), expected, `fixed(${x}, ${n})`);
  }
  assert.equal(D.round(0.0625, 3), 0.062);
  assert.equal(D.g(450), '450');
  assert.equal(D.g(123.4567), '123.457');
  assert.equal(D.g(0.1 + 0.2), '0.3');
});

test('text is compared by code point, as Python, not by UTF-16 unit', () => {
  assert.ok(D.compare('a', 'b') < 0);
  assert.equal(D.compare('abc', 'abc'), 0);
  assert.ok(D.compare('ab', 'abc') < 0);
  assert.ok(D.compare('\uffff', '😀') < 0, 'U+FFFF sorts before U+1F600, though its unit is larger than a surrogate');
});

test('the wall clock of a moment and the moment of a wall clock in the organisation\'s time zone', () => {
  assert.deepEqual(D.parts('2026-07-01T22:30:15Z', 'Europe/Lisbon'), { date: '2026-07-01', time: '23:30:15' });
  assert.equal(D.instant('2026-01-15', '12:00:00', 'Europe/Lisbon'), '2026-01-15T12:00:00Z');
  assert.equal(D.instant('2026-07-02', '12:00:00', 'Europe/Lisbon'), '2026-07-02T11:00:00Z');
  assert.equal(D.instant('2026-03-29', '01:30:00', 'Europe/Lisbon'), '2026-03-29T01:30:00Z', 'skipped hour: offset before the change');
  assert.equal(D.instant('2026-10-25', '01:30:00', 'Europe/Lisbon'), '2026-10-25T00:30:00Z', 'repeated hour: its first time');
  assert.equal(D.instant('2026-07-02', '12:00:00', 'Atlantic/Azores'), '2026-07-02T12:00:00Z');
});

test('a day in words; the clock of a zone is the same however often it is asked for', () => {
  assert.equal(D.plain('2027-01-08'), 'Fri 8 Jan 2027');
  assert.equal(D.plain('2024-02-29'), 'Thu 29 Feb 2024');
  assert.deepEqual([D.MONTHS.length, D.DAYS.length], [12, 7]);
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(D.parts('2027-07-01T12:00:00Z', 'Europe/Lisbon'), { date: '2027-07-01', time: '13:00:00' });
    assert.deepEqual(D.parts('2027-07-01T12:00:00Z', 'America/New_York'), { date: '2027-07-01', time: '08:00:00' });
  }
  assert.throws(() => D.parts('2027-07-01T12:00:00Z', 'Mars/Base'), RangeError);
});
