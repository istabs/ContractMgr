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
