/*
 * Small pure helpers shared by the format and the model: ids, money as integer cents, days as YYYY-MM-DD,
 * instants as UTC text, and the way names are compared. No DOM; loaded by the browser and by Node.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.CM = root.CM || {}).util = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  /* ---------- ids ---------- */

  // @relation(STO-0012, scope=line)
  // Lower case only, because the file systems of macOS and Windows do not tell "A1" from "a1".
  var ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
  var ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

  function isId(v) { return typeof v === 'string' && ID.test(v); }

  // A new id: "n", the time it was made (milliseconds, 9 digits in base 36, enough until the year 5138) and 5 random
  // letters or digits. It starts with a letter, so it never looks like a migrated database key (digits only), and has
  // a fixed length, so ids sort in the order they were made, as the database's keys did ("-pk" orders of the original).
  // @relation(STO-0012, scope=function)
  function newId(random, now) {
    var bytes = (random || cryptoBytes)(5), out = 'n' + Math.floor(now === undefined ? Date.now() : now).toString(36).padStart(9, '0');
    for (var i = 0; i < 5; i++) out += ALPHABET[bytes[i] % 36];
    return out;
  }
  function cryptoBytes(n) {
    var buf = new Uint8Array(n);
    globalThis.crypto.getRandomValues(buf);
    return buf;
  }

  // The order of ids in files: numbers (migrated keys) by value and first, then the others by their characters.
  function compareIds(a, b) {
    var da = /^\d+$/.test(a), db = /^\d+$/.test(b);
    if (da && db) return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
    if (da !== db) return da ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  /* ---------- money: integer cents, written "1234.50" ---------- */

  var MONEY = /^(-)?(\d{1,12})(?:\.(\d{1,2}))?$/; // at most 14 digits, as the database (max_digits=14, 2 places)

  // Cents of a stored amount ("1234.5", "1234.50", 1234, 1234.5), or undefined when it is not one.
  function centsOf(v) {
    if (typeof v === 'number') {
      if (!isFinite(v)) return undefined;
      v = String(v);
    }
    if (typeof v !== 'string') return undefined;
    var m = MONEY.exec(v.trim());
    if (!m) return undefined;
    var cents = Number(m[2]) * 100 + Number(((m[3] || '') + '00').slice(0, 2));
    return m[1] && cents ? -cents : cents;
  }
  function moneyText(cents) {
    var sign = cents < 0 ? '-' : '';
    cents = Math.abs(cents);
    return sign + Math.floor(cents / 100) + '.' + String(cents % 100).padStart(2, '0');
  }

  /* ---------- days and instants ---------- */

  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

  // A real calendar day written YYYY-MM-DD (the TOML parser itself accepts 2026-02-30).
  function isDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return false;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1 || mo < 1 || mo > 12 || d < 1) return false;
    return d <= [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  }

  // A time of the day of 24 hours written HH:MM (24:00 is not one).
  function isTime(s) { return typeof s === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s); }

  // An instant as UTC text without fractions, 2026-01-02T09:00:00Z, from a Date or from text with a zone;
  // undefined otherwise, also when its year in UTC is not 1 to 9999. Fractions of a second are dropped (rounded down).
  var INSTANT = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})$/i;
  function instantOf(v) {
    var ms;
    if (v instanceof Date) ms = v.getTime();
    else if (typeof v === 'string') {
      var m = INSTANT.exec(v.trim());
      if (!m || !isDate(m[1]) || +m[2] > 23 || +m[3] > 59 || +m[4] > 59) return undefined;
      ms = Date.parse(v.trim());
    } else return undefined;
    if (!isFinite(ms)) return undefined;
    var text = new Date(Math.floor(ms / 1000) * 1000).toISOString().replace('.000Z', 'Z');
    return isDate(text.slice(0, 10)) && text.charAt(10) === 'T' ? text : undefined;
  }

  /* ---------- text ---------- */

  // Python's white space (str.isspace), not JavaScript's \s: \x1c to \x1f and \x85 are, U+FEFF is not.
  var SPACES = /[\t\n\v\f\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/;

  // Blanks at the ends removed and runs of blanks made one space, as Python's " ".join(s.split()).
  function collapse(s) { return String(s == null ? '' : s).split(SPACES).filter(Boolean).join(' '); }

  // Length in characters (code points), as the database counts them, not in UTF-16 units.
  function charLength(s) { return Array.from(String(s)).length; }

  // A name as a disk that ignores capitals compares it (macOS, Windows): also the long s, the sharp s and the ligatures,
  // which lower case alone leaves apart.
  // @relation(STO-0048, scope=function)
  function fold(name) { return String(name).normalize('NFC').toUpperCase().toLowerCase(); }

  return {
    fold: fold,
    ID: ID, isId: isId, newId: newId, compareIds: compareIds,
    centsOf: centsOf, moneyText: moneyText,
    isDate: isDate, isTime: isTime, instantOf: instantOf,
    collapse: collapse, charLength: charLength
  };
});
