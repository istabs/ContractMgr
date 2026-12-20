/*
 * What every service shares: the error a service throws (its message is meant for the person, as the original's
 * ScopeError and ContractsError), the check of the role of the person acting, and the checks of a typed value that
 * the original's forms make, with Django's messages.
 *
 * A service is called with the repository and the person acting, `actor = {person, role}`: the id of the person chosen
 * in "Who am I?" (or null) and their role, 'admin', 'editor' or 'viewer' (STO-0007). Roles only decide which
 * controls the page shows; the services check them too, so that a page that shows a control by mistake still changes
 * nothing (SCP-0002, CTR-0008). Whoever can write the folder can write everything: this is not access control.
 */
// @relation(STO-0007, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../util.js') : root.CM.util, node ? require('../domain/days.js') : root.CM.days,
    node ? require('../domain/names.js') : root.CM.names);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).services = root.CM.services || {}).common = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, D, N) {
  'use strict';

  // `extra.name`: the kind of refusal (ScopeError, ScopeNotEmpty, NothingToUndo, UndoImpossible, ContractsError,
  // TendersError, FormError, NotFound, Forbidden, Unreadable); `extra.blockers`: the records that caused it (CTR-0023);
  // `extra.errors`: {field: [message]} for a form; `extra.paths`: the files that caused it (Unreadable).
  function ServiceError(message, extra) {
    extra = extra || {};
    var e = new Error(message);
    e.name = extra.name || 'ServiceError';
    e.blockers = extra.blockers || [];
    e.errors = extra.errors || {};
    e.paths = extra.paths || [];
    Object.setPrototypeOf(e, ServiceError.prototype);
    return e;
  }
  ServiceError.prototype = Object.create(Error.prototype, { constructor: { value: ServiceError } });

  var RANK = { viewer: 0, editor: 1, admin: 2 };
  var NEEDS = { editor: 'Only an editor or an administrator can do this.', admin: 'Only an administrator can do this.' };

  // Refuses unless the person acting has `role` or a higher one.
  // @relation(STO-0007, scope=function)
  // @relation(SCP-0002, scope=function)
  function need(actor, role) {
    var has = actor && Object.prototype.hasOwnProperty.call(RANK, actor.role) ? RANK[actor.role] : -1;
    if (has < RANK[role]) throw ServiceError(NEEDS[role], { name: 'Forbidden' });
  }

  // A value typed in a form field, as Django's CharField cleans it: text, without white space at the ends (Python's),
  // required or not, at most `max` characters, no null character. {value} or {errors}: every check that fails, as
  // Django runs them all.
  function charField(raw, opts) {
    var value = D.strip(raw === null || raw === undefined ? '' : String(raw));
    if (!value) return opts.required ? { errors: ['This field is required.'] } : { value: '' };
    var n = U.charLength(value), errors = [];
    if (opts.max && n > opts.max) errors.push('Ensure this value has at most ' + opts.max + ' characters (it has ' + n + ').');
    if (value.indexOf('\u0000') >= 0) errors.push('Null characters are not allowed.');
    return errors.length ? { errors: errors } : { value: value };
  }

  // A name as the original stores it (SCP-0012, CTR-0008): blanks collapsed, composed Unicode.
  // @relation(SCP-0012, scope=function)
  function cleanName(text) { return U.collapse(text).normalize('NFC'); }

  // Two names are the same for the original when UPPER() of each is (Django's iexact on PostgreSQL); a name written
  // by hand in another form or with other blanks counts too, as the model reports it (names.name_key).
  // @relation(SCP-0012, scope=function)
  function sameName(a, b) { return N.name_key(a) === N.name_key(b); }

  // Python's int() of a typed whole number, as Django's IntegerField reads it: blanks at the ends, a sign, decimal
  // digits of any script with single underscores between them; a ".0" at the end is dropped first. NaN otherwise.
  var INT = /^[+-]?\p{Nd}+(?:_\p{Nd}+)*$/u;
  function pyInt(text) {
    var s = D.strip(String(text)).replace(/\.0*$/, '');
    if (!INT.test(s)) return NaN;
    var n = D.digits(s.replace(/^[+-]/, '').replace(/_/g, ''));
    return s.charAt(0) === '-' ? -n : n;
  }

  // An integer field (Django's IntegerField with min_value and max_value): null when empty (only "" is empty: blanks
  // are not a number). {value} or {errors}.
  function intField(raw, opts) {
    if (raw === null || raw === undefined || raw === '') return opts.required ? { errors: ['This field is required.'] } : { value: null };
    var n = typeof raw === 'number' ? raw : pyInt(raw);
    if (!Number.isSafeInteger(n)) return { errors: ['Enter a whole number.'] };
    var errors = [];
    if (opts.min !== undefined && n < opts.min) errors.push('Ensure this value is greater than or equal to ' + opts.min + '.');
    if (opts.max !== undefined && n > opts.max) errors.push('Ensure this value is less than or equal to ' + opts.max + '.');
    return errors.length ? { errors: errors } : { value: n };
  }

  // A form refused: a FormError with the errors of each field, and all of them as one message (as the original's
  // set_person_field joins them).
  function formError(errors, extra) {
    var message = Object.keys(errors).map(function (k) { return errors[k].join('; '); }).join('; ');
    return ServiceError(message, Object.assign({ name: 'FormError', errors: errors }, extra || {}));
  }

  // "s" when n is not 1
  function plural(n, one, many) { return n === 1 ? one : many; }

  // A record is deleted only when nothing uses it; a file of `folders` that could not be read might (a sync client's
  // conflicted copy, a file broken by hand), so the delete waits until it is fixed (STO-0022).
  // @relation(STO-0022, scope=function)
  function needReadable(m, folders, label) {
    var paths = Array.from(m.unread).filter(function (p) {
      return folders.some(function (f) { return p.indexOf(f + '/') === 0; });
    }).sort();
    if (!paths.length) return;
    var shown = paths.slice(0, 5).join(', ') + (paths.length > 5 ? ' and ' + (paths.length - 5) + ' more' : '');
    throw ServiceError(label + " can't be deleted while " + shown + (paths.length === 1 ? ' is' : ' are') +
      ' not understood: ' + (paths.length === 1 ? 'it' : 'they') + ' may use it. Fix or remove ' + (paths.length === 1 ? 'that file' : 'those files') + ' first.',
      { name: 'Unreadable', paths: paths });
  }

  return { ServiceError: ServiceError, need: need, charField: charField, cleanName: cleanName, sameName: sameName,
    pyInt: pyInt, intField: intField, formError: formError, plural: plural, needReadable: needReadable };
});
