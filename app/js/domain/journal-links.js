// Links to other content in the text of a journal entry (contracts/journal_links.py, CTR-0019). A person writes
// [[kind:key]] or [[kind:key|label]]; when the entry is shown the token becomes a link. The text is escaped first, so
// the only markup that comes out is the links built here, to this application's addresses (#/contracts/12 for the
// original's /t/<tenant>/contracts/12/). A target that is gone is shown as plain muted text.
// What a token names is found by `lookup`, given by the caller over the loaded data:
//   lookup.contract(number)  the contract with that number, case ignored: {id, title, archived} or null
//   lookup.person(ref)       the person with that reference, case ignored: {label} or null
//   lookup.tender(id), lookup.supplier(id), lookup.scope(id): {title, archived} / {name} / {name} or null
// Tenders, suppliers and scopes are named by their id: a number of at most 9 digits as in the original (01 is 1), or
// any other id of the Data Format, as written (the picker offers "[[tender:n0mbx2k4w1a7f3q]]" for a record made here).
// @relation(CTR-0019, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./richtext.js') : root.CM.richtext, node ? require('./days.js') : root.CM.days,
    node ? require('../util.js') : root.CM.util);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).journalLinks = api;
})(typeof self !== 'undefined' ? self : globalThis, function (RT, D, U) {
  'use strict';

  var KINDS = ['contract', 'tender', 'supplier', 'person', 'scope', 'report'];
  // report name -> label; its address is #/<name>
  var REPORTS = { activity: 'Activity', budget: 'Budget', durations: 'Durations', fulfilment: 'Fulfilment plan', gantt: 'Gantt',
    priority: 'Priority', workflow: 'Workflow' };
  // @relation(CTR-0019, scope=line)
  var TOKEN = new RegExp('\\[\\[(' + KINDS.join('|') + '):([^\\]|\\r\\n]{1,80}?)(?:\\|([^\\]\\r\\n]{1,80}))?\\]\\]', 'gu');
  var strip = D.strip; // Python's str.strip()
  var DIGITS = /^\p{Nd}+$/u;

  // The labels of the original: a contract is "number - name", a tender "reference (else identifier) - name", a person
  // "ref - name"; with neither, "Contract 12".
  function contract_title(c) { return [c.number, c.aka].filter(Boolean).join(' - ') || 'Contract ' + c.id; }
  function tender_title(t) { return [t.reference || t.internal_id, t.aka].filter(Boolean).join(' - ') || 'Tender ' + t.id; }
  function person_label(p) { return p.name ? p.ref + ' - ' + p.name : p.ref; }

  // [url, label, archived] of what a token names, or null when there is no such thing.
  function target(kind, key, lookup) {
    key = strip(key);
    if (kind === 'report') {
      var name = key.toLowerCase();
      return Object.prototype.hasOwnProperty.call(REPORTS, name) ? ['#/' + name, REPORTS[name], false] : null;
    }
    var obj;
    if (kind === 'contract') {
      obj = lookup.contract(key);
      return obj ? ['#/contracts/' + obj.id, obj.title, !!obj.archived] : null;
    }
    if (kind === 'person') {
      obj = lookup.person(key);
      return obj ? ['#/contracts/people', obj.label, false] : null;
    }
    // tender, supplier and scope are named by their id. A number of at most 9 decimal digits names the migrated
    // record of that database key (01 is 1), as in the original, which reads any digit that Python's isdigit()
    // accepts and fails on a superscript; any other id of the Data Format (U.isId: "n0mbx2k4w1a7f3q", "t2") names
    // the record of that id, as written. Nothing else is looked up.
    var id;
    if (DIGITS.test(key) && Array.from(key).length <= 9) id = String(D.digits(key));
    else if (U.isId(key)) id = key;
    else return null;
    if (kind === 'tender') {
      obj = lookup.tender(id);
      return obj ? ['#/tenders/' + id, obj.title, !!obj.archived] : null;
    }
    if (kind === 'supplier') {
      obj = lookup.supplier(id);
      return obj ? ['#/contracts/suppliers', obj.name, false] : null;
    }
    obj = lookup.scope(id);
    return obj ? ['#/scopes', obj.name, false] : null;
  }

  // `escaped` (text already HTML-escaped) with its tokens turned into links; the only markup added is built here from
  // escaped labels and addresses.
  // @relation(CTR-0019, scope=function)
  function link_tokens(escaped, lookup) {
    var found = new Map();
    return escaped.replace(TOKEN, function (all, kind, rawKey, rawLabel) {
      var key = RT.unescape(rawKey), label = RT.unescape(rawLabel || '');
      var at = kind + '\u0000' + key;
      if (!found.has(at)) found.set(at, target(kind, key, lookup));
      var t = found.get(at);
      if (t === null) return '<span class="jlink jlink-missing" title="Not found">' + RT.escape(label || kind + ':' + strip(key)) + '</span>';
      var shown = RT.escape(strip(label) || t[1]);
      return '<a class="jlink jlink-' + kind + '" href="' + RT.escape(t[0]) + '">' + shown + '</a>' +
        (t[2] ? ' <span class="badge archived">archived</span>' : '');
    });
  }

  // The text with its tokens as words, for a place that shows no links (the title of a task): the text the token gives,
  // else what `name(kind, key)` says, else its key. Not markup: it is escaped where it is shown.
  // @relation(INT-0010, scope=function)
  function plain_text(text, name) {
    return String(text || '').replace(TOKEN, function (all, kind, key, label) { return strip(label || '') || name(kind, strip(key)) || strip(key) || all; });
  }

  // The text of a journal entry as safe HTML, with its tokens turned into links and its lines kept.
  // @relation(CTR-0019, scope=function)
  function render(text, lookup) {
    var html = link_tokens(RT.escape(String(text || '')), lookup);
    return html.split('\r\n').join('\n').split('\n').join('<br>');
  }

  return { KINDS: KINDS, REPORTS: REPORTS, contract_title: contract_title, tender_title: tender_title, person_label: person_label,
    target: target, link_tokens: link_tokens, plain_text: plain_text, render: render };
});
