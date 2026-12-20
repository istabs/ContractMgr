// Reading and changing the sort of a table, and its column headers (contracts/sorting.py, tenders/sorting.py).
// The order of the rows themselves comes with the order of names (M3b). The page's query is the text after "?".
// @relation(CTR-0011, scope=file)
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.CM = root.CM || {}).listSorting = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var MAX_KEYS = 3;
  // key -> [label, kind, field]. kind: "text" (case ignored, absent last), "value" (absent last), "state".
  var COLUMNS = { number: ['Number', 'text', 'number'], name: ['Name', 'text', 'aka'], supplier: ['Supplier', 'text', 'supplier__name'],
    scope: ['Scope', 'text', 'scope__name'], value: ['Value', 'value', 'value'], date: ['Date', 'value', 'contract_date'],
    period: ['Contractual period', 'value', 'starts_on'], state: ['State', 'state', null] };
  var NUMERIC = ['value']; // right-aligned columns
  var SUPPLIER_COLUMNS = { name: ['Name', 'text', 'name'], group: ['Group', 'text', 'group'], contracts: ['Contracts', 'value', 'n_contracts'] };
  var PERSON_COLUMNS = { ref: ['Ref', 'text', 'ref'], name: ['Name', 'text', 'name'], title: ['Title', 'text', 'title__name'],
    organisation: ['Organisation', 'text', 'organisation'], role: ['Role', 'text', 'role'], backlinks: ['Backlinks', 'value', 'n_backlinks'] };
  var TITLE_COLUMNS = { name: ['Title', 'text', 'name'], people: ['People', 'value', 'n_people'] };
  var LOOKUP_NUMERIC = ['backlinks', 'contracts', 'people'];
  var TENDER_COLUMNS = { reference: ['Reference', 'text', 'ref_display'], name: ['Name', 'text', 'aka'], scope: ['Scope', 'text', 'scope__name'],
    type: ['Type', 'text', 'tender_type__code'], state: ['State', 'value', 'state_rank'], due: ['Completion due', 'value', 'state_due'],
    price: ['Base price', 'value', 'price_base'] };
  var TENDER_NUMERIC = ['price'];

  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  // "-date,supplier" -> [["date", true], ["supplier", false]]. Unknown columns, repeats (the first wins), empty
  // pieces and more than MAX_KEYS keys are dropped.
  // @relation(CTR-0011, scope=function)
  function parse_sort(raw, columns) {
    columns = columns || COLUMNS;
    var keys = [], seen = new Set();
    String(raw || '').split(',').some(function (piece) {
      piece = piece.trim().toLowerCase();
      var descending = piece.charAt(0) === '-', name = descending ? piece.slice(1) : piece;
      if (own(columns, name) && !seen.has(name)) { keys.push([name, descending]); seen.add(name); }
      return keys.length === MAX_KEYS;
    });
    return keys;
  }

  function serialize(keys) { return keys.map(function (k) { return (k[1] ? '-' : '') + k[0]; }).join(','); }

  // The sort after a click on the header `clicked`: the first key is reversed; another column becomes the first,
  // ascending, and the earlier keys follow it.
  // @relation(CTR-0011, scope=function)
  function next_sort(keys, clicked) {
    if (keys.length && keys[0][0] === clicked) return [[clicked, !keys[0][1]]].concat(keys.slice(1));
    return [[clicked, false]].concat(keys.filter(function (k) { return k[0] !== clicked; })).slice(0, MAX_KEYS);
  }

  // The sort after choosing a direction from a header: a column that is already a key keeps its place; a new one is
  // added as the last key, replacing the last when there are already MAX_KEYS.
  // @relation(CTR-0020, scope=function)
  function set_direction(keys, name, descending) {
    var out = keys.slice();
    for (var i = 0; i < out.length; i++) if (out[i][0] === name) { out[i] = [name, descending]; return out; }
    if (out.length >= MAX_KEYS) out = out.slice(0, MAX_KEYS - 1);
    return out.concat([[name, descending]]);
  }

  function without(keys, name) { return keys.filter(function (k) { return k[0] !== name; }); }

  // The query string as Django's QueryDict reads and writes it (urlencode of Python: space as "+", "," as %2C).
  var decode = function (s) {
    s = s.replace(/\+/g, ' ');
    try { return decodeURIComponent(s); } catch (e) { return s; }
  };
  var encode = function (s) {
    // half a character can't be written in a URL: it becomes the replacement character, as a browser writes it
    s = s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD');
    return encodeURIComponent(s).replace(/[!'()*]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); }).replace(/%20/g, '+');
  };
  function read_query(query) {
    var params = new Map();
    String(query || '').split('&').forEach(function (piece) {
      if (!piece) return;
      var at = piece.indexOf('='), name = decode(at < 0 ? piece : piece.slice(0, at)), value = at < 0 ? '' : decode(piece.slice(at + 1));
      if (!params.has(name)) params.set(name, []);
      params.get(name).push(value);
    });
    return params;
  }
  function write_query(params) {
    var out = [];
    params.forEach(function (values, name) { values.forEach(function (v) { out.push(encode(name) + '=' + encode(v)); }); });
    return out.join('&');
  }

  // [headers, link that clears the sort or null]. Other filters stay in the links, the page does not.
  // @relation(CTR-0011, scope=function)
  function headers(query, keys, columns, numeric) {
    columns = columns || COLUMNS;
    numeric = numeric || NUMERIC;
    var params = read_query(query);
    params.delete('page');
    var href = function (next) {
      var q = new Map(params);
      if (next.length) q.set('sort', [serialize(next)]);
      else q.delete('sort');
      var text = write_query(q);
      return text ? '?' + text : '?';
    };
    var order = new Map(keys.map(function (k, i) { return [k[0], i]; }));
    var out = Object.keys(columns).map(function (name) {
      var column = { key: name, label: columns[name][0], num: numeric.indexOf(name) >= 0, href: href(next_sort(keys, name)),
        asc_href: href(set_direction(keys, name, false)), desc_href: href(set_direction(keys, name, true)),
        direction: null, priority: null, remove_href: null, aria: null };
      if (order.has(name)) {
        var i = order.get(name), descending = keys[i][1];
        column.direction = descending ? 'desc' : 'asc';
        column.priority = keys.length > 1 ? i + 1 : null;
        column.remove_href = href(without(keys, name));
        column.aria = i === 0 ? (descending ? 'descending' : 'ascending') : null;
      }
      return column;
    });
    return [out, keys.length ? href([]) : null];
  }

  return { MAX_KEYS: MAX_KEYS, COLUMNS: COLUMNS, NUMERIC: NUMERIC, SUPPLIER_COLUMNS: SUPPLIER_COLUMNS, PERSON_COLUMNS: PERSON_COLUMNS,
    TITLE_COLUMNS: TITLE_COLUMNS, LOOKUP_NUMERIC: LOOKUP_NUMERIC, TENDER_COLUMNS: TENDER_COLUMNS, TENDER_NUMERIC: TENDER_NUMERIC,
    parse_sort: parse_sort, serialize: serialize, next_sort: next_sort, set_direction: set_direction, without: without, headers: headers };
});
