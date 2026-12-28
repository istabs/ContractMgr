/*
 * How a refusal or a failure is shown to the person: one function, so that no page handles an error code by itself.
 * The services throw a ServiceError (common.js: FormError, Forbidden, NotFound, Unreadable, ContractsError...) and
 * the repository a RepoError (repo.js: conflict, stale, blocked, too-large, lock, partial, read-only, write, twice);
 * describe() turns either into what the shell does:
 *
 *   {show: 'form', errors: {field: [message]}, text}     the form is shown again with a message under each field,
 *                                                       as a bound Django form (FormError)
 *   {show: 'conflict', text, paths, overwrite}          a question: Reload (read the folder again, the edit is not
 *                                                       saved) or Overwrite (save it over the change made outside);
 *                                                       overwrite false: only Reload (a file of many records,
 *                                                       STO-0044), and the form keeps what was typed (STO-0045)
 *   {show: 'message', text, links, reload, keep, gone}  an error message that stays in the page until the next
 *                                                       action (UI-0003); links: the records to change first
 *                                                       (CTR-0023: "Change it in: ..."); reload: the folder was
 *                                                       read again or partly written, so the view is drawn again;
 *                                                       keep: a form drawn again keeps what was typed (a save
 *                                                       written in part, STO-0020, or a file in use or no longer
 *                                                       understood, STO-0025, STO-0049); gone: the data folder is no
 *                                                       longer there, and the message offers to choose it again
 *                                                       (STO-0037)
 *
 * readFailed(e, name, when) is the message of a reading of the whole folder that failed: when it is opened ('load')
 * or read again when the window gets the focus ('refresh', STO-0035).
 *
 * Every text is the error's own message: the services and the repository write them for the person, with the files
 * they name; the shell escapes them like anything else.
 */
// @relation(UI-0003, scope=file)
// @relation(STO-0006, scope=file)
// @relation(STO-0020, scope=file)
// @relation(STO-0025, scope=file)
// @relation(STO-0037, scope=file)
// @relation(STO-0044, scope=file)
// @relation(STO-0047, scope=file)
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
    if (m && m.task && m.task.get(b.id) === b) return { href: R.href('tasks:detail', { id: b.id }), label: 'Task ' + b.title };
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
        case 'conflict': return { show: 'conflict', text: text, paths: e.paths || [], overwrite: e.overwrite !== false };
        // the folder was read again (a file in use, or no longer understood: STO-0025, STO-0049): what the page shows is no
        // longer what it drew; the form keeps what was typed, as nothing was written
        // @relation(STO-0049, scope=line)
        case 'blocked': return { show: 'message', text: text, links: [], reload: !!(e.busy || e.changed), keep: !!(e.busy || e.changed) };
        // written in part: drawn again as it is now, the form with what was typed (the record was not written)
        case 'partial': return { show: 'message', text: text, links: [], reload: true, keep: true };
        case 'gone': return { show: 'message', text: text + ' Nothing was saved.', links: [], reload: false, gone: true };
        default: return { show: 'message', text: text, links: [], reload: false }; // stale, too-large, lock, read-only, write, twice
      }
    }
    if (e && e.name === 'FormError' && e.errors && Object.keys(e.errors).length) {
      return { show: 'form', errors: e.errors, text: text };
    }
    if (e && e.name && Array.isArray(e.blockers) && Object.prototype.hasOwnProperty.call(e, 'errors')) {
      // a ServiceError: Forbidden, NotFound, Unreadable (its message names the files and what to do), the refusals
      var links = e.blockers.map(function (b) { return blockerLink(m, b); }).filter(Boolean);
      // Changed: the page showed an older record, so it is drawn again (STO-0047)
      return { show: 'message', text: text, links: links, reload: e.name === 'Changed' };
    }
    return { show: 'message', text: text, links: [], reload: false, unexpected: true };
  }

  // The message of a reading of the whole folder that failed: {text, gone}. `when`: 'load' (opening it, `name` is the
  // folder's) or 'refresh' (the window got the focus: the page keeps what it showed, STO-0024, STO-0035). `which`:
  // 'tasks' for the folder of its own of the tasks (INT-0009).
  // @relation(STO-0035, scope=function)
  // @relation(STO-0037, scope=function)
  function readFailed(e, name, when, which) {
    var gone = !!(e && e.code === 'gone');
    if (when === 'load') return { text: gone ? textOf(e) : 'The folder "' + name + '" could not be read: ' + textOf(e), gone: gone };
    if (gone) return { text: textOf(e) + ' The page shows what it read before, and nothing can be saved ' + (which === 'tasks' ? 'in it ' : '') + 'until the folder is back.', gone: true };
    return { text: (which === 'tasks' ? 'The tasks folder "' + name + '"' : 'The data folder') + ' could not be read again (' + textOf(e).replace(/\.$/, '') + '). The page shows what it read before.', gone: false };
  }

  // The errors of a FormError that no field of the form shows (a field that is not in the form, Django's
  // non_field_errors): one message.
  function leftOver(errors, shown) {
    return Object.keys(errors || {}).filter(function (k) { return shown.indexOf(k) < 0; })
      .map(function (k) { return errors[k].join(' '); }).join(' ');
  }

  return { describe: describe, blockerLink: blockerLink, leftOver: leftOver, readFailed: readFailed };
});
