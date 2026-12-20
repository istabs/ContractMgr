/*
 * How a refusal or a failure is shown to the person: one function, so that no page handles an error code by itself.
 * The services throw a ServiceError (common.js: FormError, Forbidden, NotFound, Unreadable, ContractsError...) and
 * the repository a RepoError (repo.js: conflict, stale, blocked, too-large, lock, partial, read-only, write, twice);
 * describe() turns either into what the shell does:
 *
 *   {show: 'form', errors: {field: [message]}, text}     the form is shown again with a message under each field,
 *                                                       as a bound Django form (FormError)
 *   {show: 'conflict', text, paths}                     a question: Reload (read the folder again, the edit is not
 *                                                       saved) or Overwrite (save it over the change made outside)
 *   {show: 'message', text, links, reload}              an error message that stays in the page until the next
 *                                                       action (UI-0003); links: the records to change first
 *                                                       (CTR-0023: "Change it in: ..."); reload: the folder was
 *                                                       read again or partly written, so the view is drawn again
 *
 * Every text is the error's own message: the services and the repository write them for the person, with the files
 * they name; the shell escapes them like anything else.
 */
// @relation(UI-0003, scope=file)
// @relation(STO-0006, scope=file)
// @relation(STO-0020, scope=file)
// @relation(STO-0025, scope=file)
// @relation(CTR-0023, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./router.js') : root.CM.router, node ? require('../domain/journal-links.js') : root.CM.journalLinks);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).errors = api;
})(typeof self !== 'undefined' ? self : globalThis, function (R, J) {
  'use strict';

  // A record that blocks a deletion, as a link to the page where it is changed (contracts/views.py
  // _with_blocker_links: Contract -> its edit page, Tender -> its edit page, KeyPerson -> "Person"). Which kind a
  // record is comes from the model's own maps, not from its fields.
  function blockerLink(m, b) {
    if (!b || typeof b.id !== 'string') return null;
    if (m && m.contract && m.contract.get(b.id) === b) return { href: R.href('contracts:edit', { id: b.id }), label: 'Contract ' + J.contract_title(b) };
    if (m && m.tender && m.tender.get(b.id) === b) return { href: R.href('tenders:edit', { id: b.id }), label: 'Tender ' + J.tender_title(b) };
    if (m && m.person && m.person.get(b.id) === b) return { href: R.href('contracts:person-edit', { id: b.id }), label: 'Person ' + J.person_label(b) };
    return null;
  }

  function textOf(e) {
    if (e && typeof e.message === 'string' && e.message) return e.message;
    return 'Something went wrong: ' + String(e && e.name ? e.name : e);
  }

  // @relation(UI-0003, scope=function)
  // @relation(STO-0006, scope=function)
  // @relation(CTR-0023, scope=function)
// @relation(UI-0021, scope=file)
  function describe(e, m) {
    var text = textOf(e);
    if (e && e.name === 'RepoError') {
      switch (e.code) {
        case 'conflict': return { show: 'conflict', text: text, paths: e.paths || [] };
        // the folder was read again (busy) or a part was written: what the page shows is no longer what it drew
        case 'blocked': return { show: 'message', text: text, links: [], reload: !!e.busy };
        case 'partial': return { show: 'message', text: text, links: [], reload: true };
        default: return { show: 'message', text: text, links: [], reload: false }; // stale, too-large, lock, read-only, write, twice
      }
    }
    if (e && e.name === 'FormError' && e.errors && Object.keys(e.errors).length) {
      return { show: 'form', errors: e.errors, text: text };
    }
    if (e && e.name && Array.isArray(e.blockers) && Object.prototype.hasOwnProperty.call(e, 'errors')) {
      // a ServiceError: Forbidden, NotFound, Unreadable (its message names the files and what to do), the refusals
      var links = e.blockers.map(function (b) { return blockerLink(m, b); }).filter(Boolean);
      return { show: 'message', text: text, links: links, reload: false };
    }
    return { show: 'message', text: text, links: [], reload: false, unexpected: true };
  }

  // The errors of a FormError that no field of the form shows (a field that is not in the form, Django's
  // non_field_errors): one message.
  function leftOver(errors, shown) {
    return Object.keys(errors || {}).filter(function (k) { return shown.indexOf(k) < 0; })
      .map(function (k) { return errors[k].join(' '); }).join(' ');
  }

  return { describe: describe, blockerLink: blockerLink, leftOver: leftOver };
});
