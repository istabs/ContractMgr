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
    node ? require('../domain/names.js') : root.CM.names, node ? require('../domain/money.js') : root.CM.money,
    node ? require('../toml-io.js') : root.CM.tomlIo);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).services = root.CM.services || {}).common = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, D, N, MONEY, IO) {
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

  // Django's own messages of the form fields, as the original shows them: its LANGUAGE_CODE is pt-pt and nothing
  // switches the language, so these come in Portuguese while the rest of the interface is English (taken from Django's
  // pt catalogue, word for word, its omissions included: "não se encontra opções").
  // @relation(UI-0024, scope=function)
  var DJANGO = {
    required: 'Este campo é obrigatório.',
    maxLength: function (max, n) { return 'Garanta que este valor tenha no máximo ' + max + ' ' + (max === 1 ? 'caractere' : 'caracteres') + ' (tem ' + n + ').'; },
    nullChar: 'Não são permitidos caracteres nulos.',
    date: 'Introduza uma data válida.',
    time: 'Introduza uma hora válida.',
    integer: 'Introduza um número inteiro.',
    min: function (v) { return 'Garanta que este valor seja maior ou igual a ' + v + '.'; },
    max: function (v) { return 'Garanta que este valor seja menor ou igual a ' + v + '.'; },
    modelChoice: 'Selecione uma opção válida. Esse valor não se encontra opções disponíveis.',
    choice: function (v) { return 'Selecione uma opção válida. ' + v + ' não se encontra nas opções disponíveis.'; }
  };

  // A value typed in a form field, as Django's CharField cleans it: text, without white space at the ends (Python's),
  // required or not, at most `max` characters, no null character. {value} or {errors}: every check that fails, as
  // Django runs them all.
  function charField(raw, opts) {
    var value = D.strip(raw === null || raw === undefined ? '' : String(raw));
    if (!value) return opts.required ? { errors: [DJANGO.required] } : { value: '' };
    var n = U.charLength(value), errors = [];
    if (opts.max && n > opts.max) errors.push(DJANGO.maxLength(opts.max, n));
    if (value.indexOf('\u0000') >= 0) errors.push(DJANGO.nullChar);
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
    if (raw === null || raw === undefined || raw === '') return opts.required ? { errors: [DJANGO.required] } : { value: null };
    var n = typeof raw === 'number' ? raw : pyInt(raw);
    if (!Number.isSafeInteger(n)) return { errors: [DJANGO.integer] };
    var errors = [];
    if (opts.min !== undefined && n < opts.min) errors.push(DJANGO.min(opts.min));
    if (opts.max !== undefined && n > opts.max) errors.push(DJANGO.max(opts.max));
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

  // ---- the fields of a form, as Django cleans them

  var has = function (o, k) { return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k); };
  // The value typed in field `k` of `fields`, undefined when absent (only own keys: `fields` comes from the page).
  var field = function (fields, k) { return has(fields, k) ? fields[k] : undefined; };

  // The record to change, or null for a new one (id null); one that is gone is refused (the original answers 404).
  function existing(map, id, what) {
    if (id === null || id === undefined) return null;
    var r = typeof id === 'string' ? map.get(id) : undefined;
    if (!r) throw ServiceError('That ' + what + ' no longer exists.', { name: 'NotFound' });
    return r;
  }

  // A form: `checks(add)` returns the values and adds errors (field -> [message]); refused when any field has one.
  function form(checks, extra) {
    var errors = {};
    var add = function (k, list) { if (list && list.length) errors[k] = (errors[k] || []).concat(list); };
    var values = checks(add);
    if (Object.keys(errors).length) throw formError(errors, extra);
    return values;
  }

  // A text field of a form; null when it fails (the error is added).
  // opts.stored: the text the record holds. A text the browser can't show as written (a NUL becomes U+FFFD, a CR a new
  // line in a text area, a line break nothing in a one-line field) comes back changed though nobody touched it; sent
  // back so, it is kept as written (STO-0040).
  // @relation(STO-0040, scope=function)
  function text(add, k, raw, opts) {
    opts = opts || {};
    if (typeof opts.stored === 'string' && typeof raw === 'string' && raw !== opts.stored &&
        (raw === asShown(opts.stored) || raw === asShownLine(opts.stored))) {
      return opts.stored;
    }
    var r = charField(raw, opts);
    add(k, r.errors);
    return r.errors ? null : r.value;
  }

  // A text as a form field shows it: the HTML parser makes a NUL U+FFFD, and a text area keeps no CR.
  function asShown(t) { return t.replace(/\u0000/g, '\uFFFD').replace(/\r\n?/g, '\n'); }
  // ... and as a one-line field shows it: an <input> drops every line break.
  function asShownLine(t) { return t.replace(/\u0000/g, '\uFFFD').replace(/[\r\n]/g, ''); }

  // The original's EuroField: "1.250,50 €" as integer cents, null when empty; negative refused.
  function euro(add, k, raw) {
    try {
      var cents = MONEY.parse_euro(raw === undefined ? null : raw);
      if (cents !== null && cents < 0) { add(k, ["The value can't be negative."]); return null; }
      return cents;
    } catch (e) {
      if (e.name !== 'MoneyError') throw e;
      add(k, [e.message]);
      return null;
    }
  }

  // Python's strptime with the original's DATE_INPUT_FORMATS ("%Y-%m-%d"): a year of four digits, a month and a day
  // of one or two (any script's decimal digits, as Python's \d), after stripping blanks; a day that exists.
  var D4 = '(\\p{Nd}{4})';
  var DATE = new RegExp('^' + D4 + '-(1[0-2]|0[1-9]|[1-9])-(3[01]|[12]\\p{Nd}|0[1-9]|[1-9]| [1-9])$', 'u');
  function pyDate(raw) {
    var m = DATE.exec(D.strip(String(raw)));
    if (!m) return null;
    var day = D.make(D.digits(m[1]), D.digits(m[2]), D.digits(m[3].trim()));
    return D.digits(m[1]) >= 1 && U.isDate(day) ? day : null;
  }
  // A date field: YYYY-MM-DD or null when empty; the Django message for a date otherwise.
  function date(add, k, raw, opts) {
    if (raw === null || raw === undefined || D.strip(String(raw)) === '') {
      if (opts && opts.required) add(k, [DJANGO.required]);
      return null;
    }
    var day = pyDate(raw);
    if (!day) add(k, [DJANGO.date]);
    return day;
  }
  // A time field ("%H:%M:%S" or "%H:%M"): "HH:MM:SS" or null when empty; the Django message for a time otherwise.
  var TIME = /^(2[0-3]|[0-1]\p{Nd}|\p{Nd}):([0-5]\p{Nd}|\p{Nd})(?::(6[0-1]|[0-5]\p{Nd}|\p{Nd}))?$/u;
  function time(add, k, raw) {
    if (raw === null || raw === undefined || D.strip(String(raw)) === '') return null;
    var m = TIME.exec(D.strip(String(raw)));
    var pad = function (s) { return String(D.digits(s)).padStart(2, '0'); };
    if (!m || (m[3] !== undefined && D.digits(m[3]) > 59)) { add(k, [DJANGO.time]); return null; }
    return pad(m[1]) + ':' + pad(m[2]) + ':' + (m[3] === undefined ? '00' : pad(m[3]));
  }
  // A checkbox (Django's BooleanField, not required): false for absent, false, "", "false" and "0".
  function bool(raw) {
    if (typeof raw === 'string') return ['', 'false', '0'].indexOf(raw.toLowerCase()) < 0;
    return !!raw;
  }
  var INVALID_CHOICE = DJANGO.modelChoice;
  // A ModelChoiceField: the id of one of `ok(id)`, or null when empty.
  function choice(add, k, raw, ok) {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw !== 'string' || !ok(raw)) { add(k, [INVALID_CHOICE]); return null; }
    return raw;
  }
  // A ModelMultipleChoiceField: the ids, each one of `ok(id)`, without repeats; [] when empty.
  function choices(add, k, raw, ok) {
    if (raw === null || raw === undefined || raw === '') return [];
    var list = Array.isArray(raw) ? raw : [raw];
    var bad = list.filter(function (id) { return typeof id !== 'string' || !ok(id); })[0];
    if (bad !== undefined) { add(k, [DJANGO.choice(String(bad))]); return []; }
    return Array.from(new Set(list)).sort(U.compareIds);
  }

  // The person acting as the original's request.user: the label that signs a change of state, the ref of the
  // person chosen in "Who am I?" ('' when nobody is).
  function actorName(m, actor) {
    var p = actor && actor.person ? m.person.get(actor.person) : null;
    return p ? p.ref : '';
  }

  // The person `id` of `m` in the model `there`: the same one when it is the same folder (`same`), else the one with the
  // same reference, blanks and capitals aside, the first by id when several have it. null for nobody, for a person who
  // does not exist, for one without a reference and for one who is not there.
  // @relation(INT-0008, scope=function)
  function personThere(m, id, there, same) {
    var p = id ? m.person.get(id) : null;
    if (same) return p ? p.id : null;
    var want = p ? N.name_key(p.ref) : '';
    if (!want) return null;
    var found = there.people.filter(function (x) { return N.name_key(x.ref) === want; }).sort(function (a, b) { return U.compareIds(a.id, b.id); })[0];
    return found ? found.id : null;
  }

  // "Today" in the organisation's time zone (STO-0016), by the repository's clock.
  function today(repo) { return D.parts(new Date(repo.clock()), repo.model.timeZone).date; }

  // ---- the folder as it is now (STO-0030, STO-0039)

  // A save that checks the records it links to reads the folder again first, as a delete does (STO-0030), so that a
  // record deleted meanwhile in another tab or by a synchronisation client is refused, and a contract that arrived
  // with the next generated number is seen. The files it writes (`paths`) are held as they were read: their save
  // still compares them with the text the form was drawn from and asks about a change made elsewhere (STO-0035).
  // Returns the model after it; nothing may be awaited between this and repo.save (a save made meanwhile makes it
  // 'stale'). A folder that can't be read again rejects, and nothing is written.
  // @relation(STO-0039, scope=function)
  async function current(repo, paths) {
    await reread(repo, { hold: (paths || []).filter(Boolean) });
    return repo.model;
  }

  // repo.refresh for a save or a delete that decides on the folder as it is now (STO-0030, STO-0039). A folder that
  // can't be read again (the permission taken back, a disk error) is a refusal, ReadFailed, that says nothing was
  // saved; the repository's own refusals (gone, stale, lock) go through as they are.
  // @relation(STO-0030, scope=function)
  // @relation(STO-0039, scope=function)
  async function reread(repo, opts) {
    try {
      return await repo.refresh(opts);
    } catch (e) {
      if (e && e.name === 'RepoError') throw e;
      var reason = String(e && e.message ? e.message : e && e.name ? e.name : e).replace(/\.$/, '');
      throw ServiceError('The ' + ((repo.storage && repo.storage.what) || 'data folder') + ' could not be read again, so nothing was saved: ' + reason + '.', { name: 'ReadFailed' });
    }
  }

  // ---- files the model knows only in part (STO-0022, STO-0023, STO-0025)

  // How a blocked file is known, for what the person is told to do: 'busy' (the storage could not read it just now:
  // another program holds it, and trying again is enough), 'unread' (left out whole: not TOML, a newer schema, a name
  // that is not an id) or 'partly' (read with a field or an entry left out: its problems say which).
  function stateOf(repo, m, path) {
    var f = repo && repo.files && typeof repo.files.get === 'function' ? repo.files.get(path) : null;
    if (f && f.unreadable) return 'busy';
    return m.unread.has(path) ? 'unread' : 'partly';
  }

  // "a", "a and b", "a, b and c"; past five, "a, b, c, d, e and 2 more".
  function listOf(items) {
    if (items.length > 5) return items.slice(0, 5).join(', ') + ' and ' + (items.length - 5) + ' more';
    return items.length === 1 ? items[0] : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }

  var STATES = ['unread', 'partly', 'busy'];
  var STATE = { unread: ['is not understood', 'are not understood'], partly: ['is only partly understood', 'are only partly understood'],
    busy: ['could not be read just now', 'could not be read just now'] };
  var IN_USE = 'another program, such as a synchronisation client, may be using ';

  // Refuses `what` while any of `paths` (blocked files) is not fully known: "<head> while <files> <state>: <why>.
  // <what to do>." Each kind of file is told what helps: a file in use is tried again, the others are fixed. The
  // ServiceError is 'Unreadable', with the paths.
  // @relation(STO-0022, scope=function)
  function waitFor(repo, m, paths, head, why) {
    paths = Array.from(new Set(paths)).sort();
    if (!paths.length) return;
    var groups = { unread: [], partly: [], busy: [] };
    paths.forEach(function (p) { groups[stateOf(repo, m, p)].push(p); });
    var used = STATES.filter(function (k) { return groups[k].length; });
    var parts = used.map(function (k) { return listOf(groups[k]) + ' ' + STATE[k][groups[k].length === 1 ? 0 : 1]; });
    var advice;
    if (used.length === 1) {
      var one = paths.length === 1;
      advice = {
        unread: 'Fix or remove ' + (one ? 'that file' : 'those files') + ' first.',
        partly: 'Fix ' + (one ? 'that file first: its' : 'those files first: their') + ' problems say what is wrong.',
        busy: 'Try again in a moment: ' + IN_USE + (one ? 'it.' : 'them.')
      }[used[0]];
    } else {
      var pieces = used.map(function (k) {
        var single = groups[k].length === 1, which = single ? 'the one' : 'the files';
        return {
          unread: 'fix or remove ' + which + ' not understood',
          partly: 'fix ' + which + ' only partly understood (' + (single ? 'its' : 'their') + ' problems say what is wrong)',
          busy: 'try again in a moment for ' + which + ' that could not be read: ' + IN_USE + (single ? 'it' : 'them')
        }[k];
      });
      var text = pieces.length === 2 ? pieces.join(' and ') : pieces.slice(0, -1).join(', ') + ', and ' + pieces[pieces.length - 1];
      advice = text.charAt(0).toUpperCase() + text.slice(1) + '.';
    }
    throw ServiceError(head + ' while ' + listOf(parts) + ': ' + why(paths.length) + '. ' + advice, { name: 'Unreadable', paths: paths });
  }

  // The blocked files of the model (unread ones included) that hold records of one of `kinds` (toml-io's kinds:
  // 'contract', 'tender', 'settings'...), but `except`. A file that is no record (a PDF kept in contracts/, a copy of
  // settings.toml at the top) holds none.
  function blockedFiles(m, kinds, except) {
    return Array.from(m.blocked).filter(function (p) {
      var what = IO.kindOf(p);
      return p !== except && !!what && kinds.indexOf(what.kind) >= 0;
    }).sort();
  }

  // A record is deleted only when nothing uses it. A file that may use it and is not fully known (not understood,
  // read with a field left out, or in use by another program for now: a sync client's conflicted copy, a reference
  // written without quotes) may name it, so the delete waits for it (STO-0022). `kinds`: the kinds of record that can
  // refer to the one deleted (model.js, deriveRefs); `except`: the file of the record deleted, which can't.
  // @relation(STO-0022, scope=function)
  function needReadable(repo, m, kinds, label, except) {
    waitFor(repo, m, blockedFiles(m, kinds, except), label + " can't be deleted", function (n) { return n === 1 ? 'it may use it' : 'they may use it'; });
  }

  // The file that would hold a record of `kind` (a map of the model: supplier, person, title, type, scope, contract,
  // tender) with id `id`.
  var HOLDER = { supplier: 'suppliers.toml', person: 'people.toml', title: 'people.toml', type: 'tender-types.toml', scope: 'scopes.toml' };
  function holderOf(kind, id) { return HOLDER[kind] || IO.pathOf(kind, id); }

  // Whether a link to record `id` of `kind` can't be checked now: the model does not have it and the file that would
  // hold it is blocked, so it may be there all the same. A list file read in part may have left out exactly that entry;
  // a record file read in part still holds its record, which is then checked as usual (STO-0023).
  // @relation(STO-0023, scope=function)
  function unknown(m, kind, id) {
    if (typeof id !== 'string' || !U.isId(id) || m[kind].has(id)) return false;
    return m.blocked.has(holderOf(kind, id));
  }

  var none = function (raw) { return raw === null || raw === undefined || raw === ''; };

  // A ModelChoiceField over a stored link. The link the record holds, sent back unchanged, is kept as written whatever
  // it names: a record that does not exist (a warning, STO-0014: the file that holds it may arrive later through
  // synchronisation) or one the form would not offer (a scope with sub-scopes); the forms offer it, chosen, so that a
  // save that does not touch it keeps it (STO-0040). While it can't be checked (not in the model and its file blocked,
  // STO-0023) sending none keeps it too, as the form can't offer it then. `opts.keepMissing`: a stored link to a
  // record not in the model is kept when none is sent (the author and owner of a journal entry: such a person reads
  // as nobody, as the form shows it). Any other id goes through `ok`, as choice; clearing a link the record does have
  // clears it, and an id that does not exist is refused, as before.
  // @relation(STO-0023, scope=function)
  // @relation(STO-0040, scope=function)
  function link(add, k, raw, ok, m, kind, stored, opts) {
    if (stored && raw === stored) return stored;
    if (stored && none(raw) && (unknown(m, kind, stored) || (opts && opts.keepMissing && U.isId(stored) && !m[kind].has(stored)))) return stored;
    return choice(add, k, raw, ok);
  }

  // The same for a ModelMultipleChoiceField (inherited contracts, lots): the stored ids may be sent back, whatever
  // they name (STO-0040), and those that can't be checked stay even when they are not (STO-0023).
  // @relation(STO-0023, scope=function)
  // @relation(STO-0040, scope=function)
  function links(add, k, raw, ok, m, kind, stored) {
    stored = stored || [];
    var kept = stored.filter(function (x) { return unknown(m, kind, x); });
    var chosen = choices(add, k, raw, function (x) { return ok(x) || stored.indexOf(x) >= 0; });
    return Array.from(new Set(chosen.concat(kept))).sort(U.compareIds);
  }

  return { ServiceError: ServiceError, need: need, charField: charField, cleanName: cleanName, sameName: sameName,
    pyInt: pyInt, intField: intField, formError: formError, DJANGO: DJANGO, plural: plural, needReadable: needReadable, waitFor: waitFor,
    blockedFiles: blockedFiles, unknown: unknown, link: link, links: links, current: current, reread: reread,
    has: has, field: field, existing: existing, form: form, text: text, euro: euro, pyDate: pyDate, date: date, time: time,
    bool: bool, choice: choice, choices: choices, INVALID_CHOICE: INVALID_CHOICE, actorName: actorName, personThere: personThere, today: today };
});
