// The order of the rows of the list pages (contracts/sorting.py order_by, and the models' default orderings that
// break the ties), tests/vectors/list-orders.json. Rows are plain objects whose fields have the names the
// original's columns give them (list-sorting.js): number, aka, supplier__name, scope__name, value, contract_date,
// starts_on, archived (contracts); ref_display, aka, scope__name, tender_type__code, state_rank, state_due, price_base
// (tenders, see ref_display and state_rank); name, group, n_contracts (suppliers); ref, name, title__name,
// organisation, role, n_backlinks (people); name, n_people (titles); and id in every row. Values are integer cents
// or counts, days are YYYY-MM-DD.
// @relation(CTR-0011, scope=file)
// @relation(CTR-0024, scope=file)
// @relation(TND-0008, scope=file)
// @relation(TND-0032, scope=file)
// @relation(STO-0019, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./names.js') : root.CM.names, node ? require('./days.js') : root.CM.days,
    node ? require('./list-sorting.js') : root.CM.listSorting, node ? require('./workflow.js') : root.CM.workflow,
    node ? require('../model.js') : root.CM.model, node ? require('../util.js') : root.CM.util);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).listOrders = api;
})(typeof self !== 'undefined' ? self : globalThis, function (N, D, LS, W, M, U) {
  'use strict';

  var absent = function (v) { return v === null || v === undefined || v === ''; };
  var value = function (a, b) { return typeof a === 'number' && typeof b === 'number' ? a - b : D.compare(String(a), String(b)); };

  // A text column: absent values (none or '') last in both directions, then lower() in ICU. Among the absent, ''
  // comes before none ascending and after it descending, as PostgreSQL puts nulls last ascending and first descending.
  function text(a, b, descending) {
    var x = absent(a), y = absent(b);
    if (x !== y) return x ? 1 : -1;
    if (x) {
      var nx = a === '' ? 0 : 1, ny = b === '' ? 0 : 1;
      return descending ? ny - nx : nx - ny;
    }
    var c = N.compare_lower_icu(a, b);
    return descending ? -c : c;
  }

  // A value column: none last in both directions.
  function nulls_last(a, b, descending) {
    var x = a === null || a === undefined, y = b === null || b === undefined;
    if (x || y) return x === y ? 0 : x ? 1 : -1;
    var c = value(a, b);
    return c === 0 ? 0 : (descending ? -c : c) < 0 ? -1 : 1;
  }

  // The state of a contract: active, planned (no number, or a generated one), archived
  function contract_rank(row) { return row.archived ? 2 : row.number === '' || M.isGenerated(row.number) ? 1 : 0; }

  // The reference of a tender, else its identifier (tenders/sorting.py annotations)
  function ref_display(tender) { return tender.reference ? tender.reference : tender.internal_id; }
  // The place of a state in the workflow; 99 for an unknown one
  var STATE_CODES = Object.keys(W.STATES);
  function state_rank(state) { var i = STATE_CODES.indexOf(state); return i < 0 ? 99 : i; }

  // The last tie: the id (STO-0012: text; the vectors give numbers), as util.compareIds orders ids: numbers first by
  // value (the original's pk order), then the others as text. Contracts and tenders put the newest first.
  var by_id = function (a, b) { return U.compareIds(String(a.id), String(b.id)); };
  var by_id_desc = function (a, b) { return by_id(b, a); };
  // The grid of real dates (TND-0032), which the original does not have: a column per phase, real_<phase> of the row.
  var TENDER_DATE_COLUMNS = { reference: ['Identifier', 'text', 'ref_display'], name: ['Name', 'text', 'aka'], state: ['State', 'value', 'state_rank'] };
  Object.keys(W.PHASES).forEach(function (k) { TENDER_DATE_COLUMNS[k] = [W.PHASES[k], 'value', 'real_' + k]; });
  var LISTS = {
    contracts: { columns: LS.COLUMNS, ties: function (a, b) { return nulls_last(a.contract_date, b.contract_date, true) || by_id_desc(a, b); } },
    tenders: { columns: LS.TENDER_COLUMNS, ties: function (a, b) { return nulls_last(a.state_due, b.state_due, false) || by_id_desc(a, b); } },
    'tender-dates': { columns: TENDER_DATE_COLUMNS, ties: function (a, b) { return nulls_last(a.state_due, b.state_due, false) || by_id_desc(a, b); } },
    suppliers: { columns: LS.SUPPLIER_COLUMNS, ties: function (a, b) { return N.compare_lower_database(a.name, b.name) || by_id(a, b); } },
    people: { columns: LS.PERSON_COLUMNS, ties: function (a, b) { return N.compare_lower_database(a.ref, b.ref) || by_id(a, b); } },
    titles: { columns: LS.TITLE_COLUMNS, ties: function (a, b) { return N.compare_lower_database(a.name, b.name) || by_id(a, b); } }
  };

  // The rows of the list `list` (contracts, tenders, tender-dates, suppliers, people, titles) in the order of `keys`
  // ([[column, descending]], from list-sorting.parse_sort), the list's default order breaking the ties. A new array.
  // @relation(CTR-0011, scope=function)
  function order(list, rows, keys) {
    var spec = Object.prototype.hasOwnProperty.call(LISTS, list) ? LISTS[list] : null;
    if (!spec) throw new Error('No list ' + list);
    var compares = (keys || []).filter(function (k) { return Object.prototype.hasOwnProperty.call(spec.columns, k[0]); }).map(function (k) {
      var kind = spec.columns[k[0]][1], field = spec.columns[k[0]][2], descending = !!k[1];
      if (kind === 'state') return function (a, b) { var c = contract_rank(a) - contract_rank(b); return descending ? -c : c; };
      if (kind === 'value') return function (a, b) { return nulls_last(a[field], b[field], descending); };
      return function (a, b) { return text(a[field], b[field], descending); };
    });
    compares.push(spec.ties);
    return Array.from(rows).sort(function (a, b) {
      for (var i = 0; i < compares.length; i++) {
        var c = compares[i](a, b);
        if (c) return c;
      }
      return 0;
    });
  }

  return { TENDER_DATE_COLUMNS: TENDER_DATE_COLUMNS, order: order, ref_display: ref_display, state_rank: state_rank, contract_rank: contract_rank, LISTS: Object.keys(LISTS) };
});
