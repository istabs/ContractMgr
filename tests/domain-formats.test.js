// How days and moments are written, as the original's templates: the expected texts were printed by Django with the
// original's settings (LANGUAGE_CODE pt-pt, TIME_ZONE Europe/Lisbon).
// @relation(UI-0001, scope=file)
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../app/js/domain/formats.js');

test('days are YYYY-MM-DD and moments YYYY-MM-DD HH:MM in the time zone; nothing is empty text', () => {
  assert.equal(F.date('2026-01-02'), '2026-01-02');
  assert.equal(F.datetime('2026-07-01T22:30:00Z', 'Europe/Lisbon'), '2026-07-01 23:30');
  assert.equal(F.time('2026-07-01T22:30:00Z', 'Europe/Lisbon'), '23:30');
  for (const none of [null, undefined, '']) {
    assert.equal(F.date(none), '');
    assert.equal(F.datetime(none, 'Europe/Lisbon'), '');
    assert.equal(F.time(none, 'Europe/Lisbon'), '');
  }
});

test('the activity report\'s day and the dashboard\'s week number', () => {
  const days = [7, 8, 9, 10, 11, 12, 13].map((d) => `2026-12-${String(d).padStart(2, '0')}`);
  assert.deepEqual(days.map(F.weekdayDayMonth), ['Seg 07/12', 'Ter 08/12', 'Qua 09/12', 'Qui 10/12', 'Sex 11/12', 'Sáb 12/12', 'Dom 13/12']);
  assert.deepEqual(days.map(F.week), [50, 50, 50, 50, 50, 50, 50]);
  // the ISO week at the turn of a year: Python's date.isocalendar()
  assert.equal(F.week('2026-12-31'), 53);
  assert.equal(F.week('2027-01-01'), 53);
  assert.equal(F.week('2027-01-04'), 1);
  assert.equal(F.week('2024-12-30'), 1);
});

// Django's truncatechars:80 of _by_year.html (Truncator.chars): the expected texts were printed by Django 5 with these
// inputs. A combining mark is not counted and stays with its letter; the text is put in NFC; Python counts code points.
// @relation(CTR-0029, scope=function)
test('truncatechars: over, at and under the length, combining marks, astral characters, empty and blank', () => {
  const a = (n) => 'a'.repeat(n);
  assert.equal(F.truncatechars(a(81), 80), a(79) + '…');
  assert.equal(F.truncatechars(a(80), 80), a(80));
  assert.equal(F.truncatechars('x\u0301'.repeat(81), 80), 'x\u0301'.repeat(79) + '…');
  assert.equal(F.truncatechars('x\u0301'.repeat(80), 80), 'x\u0301'.repeat(80));
  assert.equal(F.truncatechars('😀'.repeat(81), 80), '😀'.repeat(79) + '…');
  assert.equal(F.truncatechars('', 80), '');
  assert.equal(F.truncatechars('abc', 80), 'abc');
  assert.equal(F.truncatechars(' '.repeat(85), 80), ' '.repeat(79) + '…');
  assert.equal(F.truncatechars('e\u0301', 80), 'é', 'put in NFC even when short');
  for (const none of [null, undefined]) assert.equal(F.truncatechars(none, 80), '');
  assert.equal(F.truncatechars('abc', 0), '');
  assert.equal(F.truncatechars('abc', 1), '…');
});

// svgnum's svg (f"{x:.1f}" without ".0") and Django's add (int() of both first) of _price_chart.html
// @relation(CTR-0030, scope=function)
test('svg and add: one decimal at most, ties to the even digit as Python, add cuts toward zero', () => {
  assert.equal(F.svg(3), '3');
  assert.equal(F.svg(108.66593647316539), '108.7');
  assert.equal(F.svg(12.25), '12.2');
  assert.equal(F.svg(12.35), '12.3');
  assert.equal(F.svg(0.04), '0');
  assert.equal(F.svg(234.0), '234');
  assert.equal(F.add(12.7, -8), 4);
  assert.equal(F.add(-0.5, 0), 0);
  assert.equal(F.add(833.9496, -4), 829);
  assert.equal(F.add(68, -8), 60);
});
