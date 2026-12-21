// What the report builders of domain/reports share: the ORM's default orderings and lookups over the model, done as
// the original's queries do them, and the Python behaviours of text the reports depend on. No DOM, nothing written.
//
// The model is untrusted (a file may be written by hand): a reference to a record that is not in the model (a scope,
// supplier, person, procedure type or tender that does not exist, or whose file could not be read) is read as no
// reference, as the original's database could hold no such thing.
// @relation(STO-0017, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../days.js') : root.CM.days, node ? require('../names.js') : root.CM.names,
    node ? require('../../util.js') : root.CM.util, node ? require('../workflow.js') : root.CM.workflow);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).reports = root.CM.reports || {}).common = api;
})(typeof self !== 'undefined' ? self : globalThis, function (D, N, U, W) {
  'use strict';

  var PHASE_KEYS = Object.keys(W.PHASES);

  // text[:n] of Python: n code points, not UTF-16 units
  function cut(text, n) {
    text = String(text === null || text === undefined ? '' : text);
    if (text.length <= n) return text;
    var out = '', count = 0;
    for (var ch of text) {
      if (count === n) break;
      out += ch;
      count++;
    }
    return out;
  }

  // text.split("\n")[0][:n]
  function firstLine(text, n) {
    text = String(text === null || text === undefined ? '' : text);
    var i = text.indexOf('\n');
    return cut(i < 0 ? text : text.slice(0, i), n);
  }

  // Python's comparison of str.casefold() of both (code points)
  function compareFolded(a, b) { return D.compare(N.casefold(a), N.casefold(b)); }

  // Python's sorted(list, key=...) with a comparison: stable (Array.prototype.sort is stable)
  function sorted(list, compare) { return Array.from(list).sort(compare); }

  // a value that is none: Django's NULL
  var none = function (v) { return v === null || v === undefined; };
  // ORDER BY field ASC NULLS LAST (descending: DESC NULLS LAST) over days
  function daysNullsLast(a, b, descending) {
    if (none(a) || none(b)) return none(a) === none(b) ? 0 : none(a) ? 1 : -1;
    var c = a < b ? -1 : a > b ? 1 : 0;
    return descending ? -c : c;
  }
  // the order of ids: the original's pk order (util.compareIds: migrated keys by value, then the others as text)
  function byId(a, b) { return U.compareIds(String(a.id), String(b.id)); }

  // Contract.Meta.ordering: contract_date DESC NULLS LAST, -pk
  function contractOrder(a, b) { return daysNullsLast(a.contract_date, b.contract_date, true) || byId(b, a); }
  // Tender.Meta.ordering: state_due ASC NULLS LAST, -pk
  function tenderOrder(a, b) { return daysNullsLast(a.state_due, b.state_due, false) || byId(b, a); }
  // ContractJournalEntry and TenderJournalEntry Meta.ordering: -date, description (the database's collation), -pk
  function entryOrder(a, b) { return daysNullsLast(a.date, b.date, true) || N.compare_database(a.description || '', b.description || '') || byId(b, a); }
  // order_by("date", "pk"), for entries and highlights
  function dateThenId(a, b) { return daysNullsLast(a.date, b.date, false) || byId(a, b); }

  function contracts(m) { return sorted(m.contracts, contractOrder); }
  function tenders(m) { return sorted(m.tenders, tenderOrder); }

  // The record named by a reference, or null when there is none or it is not in the model
  function get(index, id) { return id && index && index.has(id) ? index.get(id) : null; }
  function scopeOf(m, rec) { return get(m.scope, rec.scope) ? rec.scope : null; }
  function supplierName(m, c) { var s = get(m.supplier, c.supplier); return s ? s.name : ''; }
  function personRef(m, id) { var p = get(m.person, id); return p ? p.ref : null; }
  function typeOf(m, t) { return get(m.type, t.tender_type); }

  // {phase: [due, real]} of a tender, as the original's {p.phase: (p.due_on, p.real_on)}
  function phases(t) {
    var out = {}, all = t.phases || {};
    PHASE_KEYS.forEach(function (k) {
      var p = Object.prototype.hasOwnProperty.call(all, k) ? all[k] : null;
      if (p && (p.due_on || p.real_on)) out[k] = [p.due_on || null, p.real_on || null];
    });
    return out;
  }
  function pair(ph, key) { return Object.prototype.hasOwnProperty.call(ph, key) ? ph[key] : [null, null]; }

  // The tenders of a journal entry stored in tender `t` (itself and the others of `also` that exist), in the
  // default order of tenders, as entry.tenders.all(); a second copy of an entry, which the model ignores, has none.
  function entryTenders(m, t, e) {
    var ids = m.refs && m.refs.tendersOfEntry ? m.refs.tendersOfEntry.get(e.id) : null;
    if (!ids) ids = [t.id];
    if (ids[0] !== t.id) return [];
    return sorted(ids.map(function (id) { return m.tender.get(id); }).filter(Boolean), tenderOrder);
  }

  // Every tender journal entry once, with the tender whose file holds it
  function tenderEntries(m) {
    var out = [];
    m.tenders.forEach(function (t) {
      (t.journal || []).forEach(function (e) {
        var ids = m.refs && m.refs.tendersOfEntry ? m.refs.tendersOfEntry.get(e.id) : null;
        if (ids && ids[0] !== t.id) return;
        out.push({ tender: t, entry: e });
      });
    });
    return out;
  }

  // The title of a contract and of a tender (Contract.title, Tender.title)
  function contractTitle(c) { return [c.number, c.aka].filter(Boolean).join(' - ') || 'Contract ' + c.id; }
  function tenderTitle(t) { return [t.reference || t.internal_id, t.aka].filter(Boolean).join(' - ') || 'Tender ' + t.id; }
  function contractNumber(c) { return c.number || '#' + c.id; }

  // The page's address of a record (the original's reverse("contracts:detail"), "tenders:detail")
  function contractUrl(id) { return '#/contracts/' + id; }
  function tenderUrl(id) { return '#/tenders/' + id; }

  return { PHASE_KEYS: PHASE_KEYS, cut: cut, firstLine: firstLine, compareFolded: compareFolded, sorted: sorted, daysNullsLast: daysNullsLast,
    byId: byId, contractOrder: contractOrder, tenderOrder: tenderOrder, entryOrder: entryOrder, dateThenId: dateThenId,
    contracts: contracts, tenders: tenders, get: get, scopeOf: scopeOf, supplierName: supplierName, personRef: personRef, typeOf: typeOf,
    phases: phases, pair: pair, entryTenders: entryTenders, tenderEntries: tenderEntries, contractTitle: contractTitle,
    tenderTitle: tenderTitle, contractNumber: contractNumber, contractUrl: contractUrl, tenderUrl: tenderUrl };
});
