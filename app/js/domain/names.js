// The order of names in the original (tests/vectors/names.json). The original's PostgreSQL orders names in two ways:
// - lists sort lower(name) with the ICU collation "und-x-icu" (contracts/sorting.py, scopes/models.py);
// - Django's default orderings (suppliers, titles, people, procedure types, scopes) use the database's own
//   collation, the libc one of the original's server (en_US.UTF-8 on macOS), whose weights collation-data.js holds.
// PostgreSQL's collations are deterministic: names equal for the collation are then ordered by their bytes, which
// in UTF-8 is the order of their code points. lower() is PostgreSQL's, character by character.
// @relation(CTR-0011, scope=file)
// @relation(SCP-0004, scope=file)
// @relation(STO-0019, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./collation-data.js') : root.CM.collationData, node ? require('./days.js') : root.CM.days);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).names = api;
})(typeof self !== 'undefined' ? self : globalThis, function (data, D) {
  'use strict';

  var int = function (s) { return parseInt(s, 36); };

  // PostgreSQL's lower(): runs of "<first>:<count>:<step>:<delta>"
  var LOWER = new Map();
  data.lower.split(' ').forEach(function (run) {
    var p = run.split(':'), first = int(p[0]), n = int(p[1]), step = int(p[2]);
    var delta = p[3].charAt(0) === '-' ? -int(p[3].slice(1)) : int(p[3]);
    for (var i = 0; i < n; i++) LOWER.set(first + i * step, first + i * step + delta);
  });

  // @relation(CTR-0011, scope=function)
  function lower(s) {
    var out = '';
    for (var ch of String(s)) {
      var to = LOWER.get(ch.codePointAt(0));
      out += to === undefined ? ch : String.fromCodePoint(to);
    }
    return out;
  }

  // The ICU root collation, as "und-x-icu"; "en" has no tailoring of its own, should an engine lack "und".
  var ICU = new Intl.Collator(['und', 'en'], { usage: 'sort', sensitivity: 'variant', numeric: false, caseFirst: 'false' });
  var sign = function (n) { return n < 0 ? -1 : n > 0 ? 1 : 0; };

  // x COLLATE "und-x-icu"
  // @relation(CTR-0011, scope=function)
  function compare_icu(a, b) { a = String(a); b = String(b); return sign(ICU.compare(a, b)) || D.compare(a, b); }

  // lower(x) COLLATE "und-x-icu": the order of the list pages (CTR-0011, CTR-0024, TND-0008)
  // @relation(CTR-0011, scope=function)
  function compare_lower_icu(a, b) { return compare_icu(lower(a), lower(b)); }

  // The database's collation (strcoll): four forward levels. At each level the weights of a string's characters
  // (a character without weights adds none) compare as a sequence, one that is the start of the other first; the
  // next level decides only a tie.
  var WEIGHTS = new Map();
  data.weights.split(' ').forEach(function (entry) {
    var p = entry.split(':');
    WEIGHTS.set(int(p[0]), p.slice(1).map(function (level) { return level ? level.split('.').map(int) : []; }));
  });
  var keys = new Map();
  function database_key(s) {
    var key = keys.get(s);
    if (key) return key;
    key = [[], [], [], []];
    for (var ch of s) {
      var w = WEIGHTS.get(ch.codePointAt(0));
      if (w) for (var level = 0; level < 4; level++) Array.prototype.push.apply(key[level], w[level]);
    }
    if (keys.size > 10000) keys.clear();
    keys.set(s, key);
    return key;
  }

  // x in the database's collation (Django's default orderings)
  // @relation(SCP-0004, scope=function)
  function compare_database(a, b) {
    a = String(a); b = String(b);
    if (a === b) return 0;
    var ka = database_key(a), kb = database_key(b);
    for (var level = 0; level < 4; level++) {
      var x = ka[level], y = kb[level], n = Math.min(x.length, y.length);
      for (var i = 0; i < n; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
      if (x.length !== y.length) return x.length < y.length ? -1 : 1;
    }
    return D.compare(a, b);
  }

  // lower(x) in the database's collation: Lower("name") of suppliers and titles, Lower("ref") of people,
  // Lower("code") of procedure types
  function compare_lower_database(a, b) { return compare_database(lower(a), lower(b)); }

  // Scopes by the names of their path, root first (SCP-0004): the arrays of lower(name) in ICU compare element by
  // element, and a path that is the start of another comes first; equal paths are left to the caller (pk).
  // @relation(SCP-0004, scope=function)
  function compare_name_paths(a, b) {
    for (var i = 0; i < Math.min(a.length, b.length); i++) {
      var c = compare_lower_icu(a[i], b[i]);
      if (c) return c;
    }
    return sign(a.length - b.length);
  }

  return { lower: lower, compare_icu: compare_icu, compare_lower_icu: compare_lower_icu, compare_database: compare_database,
    compare_lower_database: compare_lower_database, compare_name_paths: compare_name_paths, collation: data.collation };
});
