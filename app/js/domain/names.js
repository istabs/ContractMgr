// The order of names in the original (tests/vectors/names.json). The original's PostgreSQL orders names in two ways:
// - lists sort lower(name) with the ICU collation "und-x-icu" (contracts/sorting.py, scopes/models.py);
// - Django's default orderings (suppliers, titles, people, procedure types, scopes) use the database's own
//   collation, the libc one of the original's server (en_US.UTF-8 on macOS), whose weights collation-data.js holds.
// PostgreSQL's collations are deterministic: names equal for the collation are then ordered by their bytes, which
// in UTF-8 is the order of their code points. lower() and upper() are PostgreSQL's, character by character.
// The scope tree orders siblings in Python, by tree_key (scopes/services.py _sort_key), with fold-data.js.
// @relation(CTR-0011, scope=file)
// @relation(SCP-0004, scope=file)
// @relation(STO-0019, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./collation-data.js') : root.CM.collationData, node ? require('./days.js') : root.CM.days,
    node ? require('./fold-data.js') : root.CM.foldData);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).names = api;
})(typeof self !== 'undefined' ? self : globalThis, function (data, D, F) {
  'use strict';

  var int = function (s) { return parseInt(s, 36); };

  // A mapping of code points from runs of "<first>:<count>:<step>:<delta>" (base 36), into `map` as strings.
  function runs(text, map) {
    text.split(' ').forEach(function (run) {
      var p = run.split(':'), first = int(p[0]), n = int(p[1]), step = int(p[2]);
      var delta = p[3].charAt(0) === '-' ? -int(p[3].slice(1)) : int(p[3]);
      for (var i = 0; i < n; i++) map.set(first + i * step, String.fromCodePoint(first + i * step + delta));
    });
    return map;
  }
  function mapped(map, s) {
    var out = '';
    for (var ch of String(s)) {
      var to = map.get(ch.codePointAt(0));
      out += to === undefined ? ch : to;
    }
    return out;
  }

  var LOWER = runs(data.lower, new Map()), UPPER = runs(data.upper, new Map());

  // PostgreSQL's lower()
  // @relation(CTR-0011, scope=function)
  function lower(s) { return mapped(LOWER, s); }

  // PostgreSQL's upper(): two names are the same for the original when their upper() is (Django's iexact).
  // @relation(SCP-0012, scope=function)
  // @relation(STO-0019, scope=function)
  function upper(s) { return mapped(UPPER, s); }

  // The key by which two names are the same (SCP-0012, CTR-0008, CTR-0027, TND-0002): as the original stores a name
  // (Python's blanks collapsed, composed Unicode) and compares it (UPPER(a) = UPPER(b), Django's iexact).
  var BLANKS = new RegExp('[' + D.SPACE + ']+');
  // @relation(SCP-0012, scope=function)
  function name_key(s) {
    return upper(String(s === null || s === undefined ? '' : s).split(BLANKS).filter(Boolean).join(' ').normalize('NFC'));
  }

  // Python's str.casefold() and unicodedata.combining() (fold-data.js)
  var FOLD = runs(F.casefold, new Map());
  Object.keys(F.casefold_multi).forEach(function (k) { FOLD.set(parseInt(k, 16), F.casefold_multi[k]); });
  var MARKS = new RegExp('[' + F.combining.split(' ').map(function (r) {
    return r.split('-').map(function (x) { return '\\u{' + x + '}'; }).join('-');
  }).join('') + ']', 'gu');

  // Python's str.casefold()
  // @relation(SCP-0009, scope=function)
  function casefold(s) { return mapped(FOLD, s); }

  // unicodedata.combining(ch) != 0 of Python: a mark whose canonical combining class is not 0 (fold-data.js)
  function is_combining(ch) { MARKS.lastIndex = 0; var r = MARKS.test(ch); MARKS.lastIndex = 0; return r; }

  // The key that orders the siblings of the scope tree, as scopes/services.py _sort_key: the name in NFKD, case
  // folded, without combining marks ("Ética" is "etica", before "Eva"); then that form with its marks.
  // @relation(SCP-0004, scope=function)
  // @relation(STO-0019, scope=function)
  function tree_key(name) {
    var full = mapped(FOLD, String(name).normalize('NFKD'));
    return [full.replace(MARKS, ''), full];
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
  // next level decides only a tie. The weights of a level are kept as a string, one UTF-16 unit each (they are below
  // 0xD800): strings compare unit by unit, a prefix first, as the sequences do, and take a fraction of the memory of
  // arrays (M8a: long journal descriptions are sorted by it).
  var WEIGHTS = new Map();
  data.weights.split(' ').forEach(function (entry) {
    var p = entry.split(':');
    WEIGHTS.set(int(p[0]), p.slice(1).map(function (level) {
      return level ? level.split('.').map(function (w) { return String.fromCharCode(int(w)); }).join('') : '';
    }));
  });
  var keys = new Map();
  function database_key(s) {
    var key = keys.get(s);
    if (key) return key;
    var levels = [[], [], [], []];
    for (var ch of s) {
      var w = WEIGHTS.get(ch.codePointAt(0));
      if (w) for (var level = 0; level < 4; level++) if (w[level]) levels[level].push(w[level]);
    }
    key = levels.map(function (parts) { return parts.join(''); });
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
    for (var level = 0; level < 4; level++) if (ka[level] !== kb[level]) return ka[level] < kb[level] ? -1 : 1;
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

  return { lower: lower, upper: upper, name_key: name_key, casefold: casefold, is_combining: is_combining, tree_key: tree_key, compare_icu: compare_icu, compare_lower_icu: compare_lower_icu, compare_database: compare_database,
    compare_lower_database: compare_lower_database, compare_name_paths: compare_name_paths, collation: data.collation };
});
