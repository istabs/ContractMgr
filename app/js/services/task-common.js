/*
 * What every service shares: the error a service throws (its message is meant for the person), the check of the role
 * of the person acting, the checks of a typed value, and the reading of the folder before a save or a delete that
 * depends on other records. From ContractMgr2's services/common.js, with messages in English and without its money.
 *
 * A service is called with the repository and the person acting, `actor = {person, role}`: the id of the person chosen
 * in "Who am I?" (or null) and their role, 'admin', 'editor' or 'viewer' (STO-0007). Roles only decide which
 * controls the page shows; the services check them too, so that a page that shows a control by mistake still changes
 * nothing. Whoever can write the folder can write everything: this is not access control.
 */
// @relation(STO-0007, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../util.js') : root.TABS.util, node ? require('../domain/days.js') : root.TABS.days,
    node ? require('../domain/names.js') : root.TABS.names, node ? require('../toml-io.js') : root.TABS.tomlIo,
    node ? require('../model.js') : root.TABS.model);
  if (node) module.exports = api;
  else ((root.TABS = root.TABS || {}).services = root.TABS.services || {}).common = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, D, N, IO, M) {
  'use strict';

  // `extra.name`: the kind of refusal (FormError, NotFound, Forbidden, InUse, Unreadable, ReadFailed, TaskError,
  // SettingsError); `extra.blockers`: the records that caused it; `extra.errors`: {field: [message]} for a form;
  // `extra.paths`: the files that caused it (Unreadable); `extra.move`: {from, to}, the folders of a task that would go
  // from one to the other (Moving: a question for the person, services/tasks.js).
  function ServiceError(message, extra) {
    extra = extra || {};
    var e = new Error(message);
    e.name = extra.name || 'ServiceError';
    e.blockers = extra.blockers || [];
    e.errors = extra.errors || {};
    e.paths = extra.paths || [];
    if (extra.move) e.move = extra.move;
    Object.setPrototypeOf(e, ServiceError.prototype);
    return e;
  }
  ServiceError.prototype = Object.create(Error.prototype, { constructor: { value: ServiceError } });

  var RANK = { viewer: 0, editor: 1, admin: 2 };
  var NEEDS = { editor: 'Only an editor or an administrator can do this.', admin: 'Only an administrator can do this.' };

  // Refuses unless the person acting has `role` or a higher one.
  // @relation(STO-0007, scope=function)
  function need(actor, role) {
    var mine = actor !== null && typeof actor === 'object' && Object.prototype.hasOwnProperty.call(actor, 'role') && typeof actor.role === 'string';
    var has = mine && Object.prototype.hasOwnProperty.call(RANK, actor.role) ? RANK[actor.role] : -1;
    if (has < RANK[role]) throw ServiceError(NEEDS[role], { name: 'Forbidden' });
  }

  var MESSAGES = {
    required: 'This field is required.',
    maxLength: function (max, n) { return 'At most ' + max + ' characters (this has ' + n + ').'; },
    nullChar: 'Null characters are not allowed.',
    date: 'Enter a day that exists, as YYYY-MM-DD.',
    time: 'Enter a time of the day, as HH:MM.',
    integer: 'Enter a whole number.',
    range: function (lo, hi) { return 'Enter a number from ' + lo + ' to ' + hi + '.'; },
    choice: 'Choose one of the values offered.'
  };

  // A value typed in a form field: text, without white space at the ends, required or not, at most `max` characters,
  // no null character. {value} or {errors}: every check that fails.
  function charField(raw, opts) {
    var value = D.strip(raw === null || raw === undefined ? '' : String(raw));
    if (!value) return opts.required ? { errors: [MESSAGES.required] } : { value: '' };
    var n = U.charLength(value), errors = [];
    if (opts.max && n > opts.max) errors.push(MESSAGES.maxLength(opts.max, n));
    if (value.indexOf('\u0000') >= 0) errors.push(MESSAGES.nullChar);
    return errors.length ? { errors: errors } : { value: value };
  }

  // A name as it is stored: blanks collapsed, composed Unicode. Two names are the same by names.name_key (TSK-0004).
  // @relation(TSK-0004, scope=function)
  function cleanName(text) { return U.collapse(text).normalize('NFC'); }
  function sameName(a, b) { return N.name_key(a) === N.name_key(b); }

  // A name no other record of `list` has (`self`, the record changed, not counted; its own name sent back is kept, even
  // when another has it, as it was written by hand): cleaned, or null with the error added. `value` is what text() gave.
  // @relation(TSK-0004, scope=function)
  function uniqueName(add, k, value, list, key, self, taken) {
    if (value === null || (self && value === self[key])) return value;
    var name = cleanName(value);
    if (list.some(function (r) { return r !== self && sameName(r[key], name); })) { add(k, [taken(name)]); return null; }
    return name;
  }

  // A form refused: a FormError with the errors of each field, and all of them as one message.
  function formError(errors, extra) {
    var message = Object.keys(errors).map(function (k) { return errors[k].join('; '); }).join('; ');
    return ServiceError(message, Object.assign({ name: 'FormError', errors: errors }, extra || {}));
  }

  // "1 task", "3 tasks"
  function count(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  // ---- the fields of a form

  var has = function (o, k) { return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k); };
  // The value typed in field `k` of `fields`, undefined when absent (only own keys: `fields` comes from the page).
  var field = function (fields, k) { return has(fields, k) ? fields[k] : undefined; };

  // Is field `k` given? An own key whose value is not undefined: a page that builds its fields from a form it does
  // not show whole gives undefined for the rest, and that must not empty them (Gate B). null and '' empty a field.
  // @relation(TSK-0010, scope=function)
  var given = function (fields, k) { return has(fields, k) && fields[k] !== undefined; };

  // The record of `kind` (person, title, list, task) with the id given; refused when it is gone. One whose file is
  // there and not understood may be in it: it is said to be so, not to be gone (STO-0049).
  // @relation(STO-0049, scope=function)
  function lookup(repo, m, kind, id, what) {
    var r = typeof id === 'string' ? m[kind].get(id) : undefined;
    if (!r && unknown(m, kind, id)) waitFor(repo, m, [heldBy(m, kind, id)], 'That ' + what + " can't be changed", function () { return 'what it holds is not known'; });
    if (!r) throw ServiceError('That ' + what + ' no longer exists.', { name: 'NotFound' });
    return r;
  }
  // The record to change, or null for a new one (id null).
  function existing(repo, m, kind, id, what) { return id === null || id === undefined ? null : lookup(repo, m, kind, id, what); }

  // What a save gives the repository when its form kept the text it was drawn from (repo.seen): see STO-0050.
  // @relation(STO-0050, scope=function)
  // `m`: the model, for a task and for a file of lists, whose folder may not be the base (`id`: the folder of the latter).
  function seenOf(kind, id, seen, m) {
    if (seen === undefined) return undefined;
    var o = { seen: {} };
    o.seen[m ? M.pathOf(m, kind, id) : IO.pathOf(kind, id)] = seen;
    return o;
  }

  // Refuses what a person asks of a record that is no longer as the page showed it. `seen`: what repo.seen(kind, id) gave
  // when the page was drawn (undefined: not asked). A form asks whether to overwrite; an action of a row (a tick, a move,
  // a delete) made again on what is there now would be another action: a repeating task completed twice (STO-0047).
  // @relation(STO-0047, scope=function)
  function unchanged(repo, kind, id, seen, label) {
    if (seen === undefined || seen === repo.seen(kind, id)) return;
    throw ServiceError(label + " was changed since this page showed it, so nothing was done. The page shows it now as it is: do it again if it is still right.", { name: 'Changed' });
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
  // back so, or exactly as it is stored, it is kept as written, even when it breaks a rule (STO-0040, TSK-0010).
  // @relation(STO-0040, scope=function)
  function text(add, k, raw, opts) {
    opts = opts || {};
    if (typeof opts.stored === 'string' && typeof raw === 'string' &&
        (raw === opts.stored || raw === asShown(opts.stored) || raw === asShownLine(opts.stored))) {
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

  var blank = function (raw) { return raw === null || raw === undefined || (typeof raw === 'string' && D.strip(raw) === ''); };
  // A day, YYYY-MM-DD, or null when empty or wrong (the error is added).
  function date(add, k, raw) {
    if (blank(raw)) return null;
    var s = D.strip(String(raw));
    if (U.isDate(s)) return s;
    add(k, [MESSAGES.date]);
    return null;
  }
  // A time of the day, HH:MM (a browser may send HH:MM:SS: the seconds are dropped), or null.
  function time(add, k, raw) {
    if (blank(raw)) return null;
    var s = D.strip(String(raw)).replace(/^(\d\d:\d\d):[0-5]\d(\.\d+)?$/, '$1');
    if (U.isTime(s)) return s;
    add(k, [MESSAGES.time]);
    return null;
  }
  // A whole number from `lo` to `hi`, or null when empty or wrong.
  function int(add, k, raw, lo, hi) {
    if (blank(raw)) return null;
    var n = typeof raw === 'number' ? raw : /^[+-]?\d{1,15}$/.test(D.strip(String(raw))) ? Number(D.strip(String(raw))) : NaN;
    if (!Number.isSafeInteger(n)) { add(k, [MESSAGES.integer]); return null; }
    if (n < lo || n > hi) { add(k, [MESSAGES.range(lo, hi)]); return null; }
    return n + 0; // -0 is 0
  }
  // A checkbox: false for absent, false, "", "false" and "0".
  function bool(raw) {
    if (typeof raw === 'string') return ['', 'false', '0'].indexOf(raw.toLowerCase()) < 0;
    return !!raw;
  }
  // One of `values`; `empty` when nothing is chosen.
  function oneOf(add, k, raw, values, empty) {
    if (raw === null || raw === undefined || raw === '') return empty;
    if (values.indexOf(raw) >= 0) return raw;
    add(k, [MESSAGES.choice]);
    return empty;
  }

  // The label of a person, as the lists show it: "CSA - Carla Sá Antunes".
  function personLabel(p) { return p.name ? p.ref + ' - ' + p.name : p.ref; }

  // The person of the folder who acts, or null: what a record keeps of who made or completed it.
  function actorId(m, actor) { return actor && typeof actor.person === 'string' && m.person.has(actor.person) ? actor.person : null; }

  // ---- the folder as it is now (STO-0030, STO-0039)

  // A save that checks the records it links to reads the folder again first, as a delete does (STO-0030), so that a
  // record deleted meanwhile in another tab or by a synchronisation client is refused, and a name
  // taken meanwhile is seen. The files it writes (`paths`) are held as they were read: their save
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
      throw ServiceError('The data folder could not be read again, so nothing was saved: ' + reason + '.', { name: 'ReadFailed' });
    }
  }

  // ---- files the model knows only in part (STO-0022, STO-0023, STO-0025)

  // How a blocked file is known, for what the person is told to do: 'busy' (the storage could not read it just now:
  // another program holds it, and trying again is enough), 'unread' (left out whole: not TOML, a newer schema, a name
  // that is not an id) or 'partly' (read with a field or an entry left out: its problems say which).
  function stateOf(repo, m, path) {
    var f = repo && repo.files && typeof repo.files.get === 'function' ? repo.files.get(path) : null;
    if (f && f.unreadable) return 'busy';
    if (Array.from(m.twins.values()).some(function (l) { return l.some(function (x) { return x.path === path; }); })) return 'twice';
    return m.unread.has(path) ? 'unread' : 'partly';
  }

  // "a", "a and b", "a, b and c"; past five, "a, b, c, d, e and 2 more".
  function listOf(items) {
    if (items.length > 5) return items.slice(0, 5).join(', ') + ' and ' + (items.length - 5) + ' more';
    return items.length === 1 ? items[0] : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }

  var STATES = ['unread', 'partly', 'twice', 'busy'];
  var STATE = { unread: ['is not understood', 'are not understood'], partly: ['is only partly understood', 'are only partly understood'],
    twice: ['is a second copy of a task', 'are second copies of tasks'], busy: ['could not be read just now', 'could not be read just now'] };
  var IN_USE = 'another program, such as a synchronisation client, may be using ';

  // Refuses `what` while any of `paths` (blocked files) is not fully known: "<head> while <files> <state>: <why>.
  // <what to do>." Each kind of file is told what helps: a file in use is tried again, the others are fixed. The
  // ServiceError is 'Unreadable', with the paths.
  // @relation(STO-0022, scope=function)
  function waitFor(repo, m, paths, head, why) {
    paths = Array.from(new Set(paths)).sort();
    if (!paths.length) return;
    var groups = { unread: [], partly: [], twice: [], busy: [] };
    paths.forEach(function (p) { groups[stateOf(repo, m, p)].push(p); });
    var used = STATES.filter(function (k) { return groups[k].length; });
    var parts = used.map(function (k) { return listOf(groups[k]) + ' ' + STATE[k][groups[k].length === 1 ? 0 : 1]; });
    var advice;
    if (used.length === 1) {
      var one = paths.length === 1;
      advice = {
        unread: 'Fix or remove ' + (one ? 'that file' : 'those files') + ' first.',
        partly: 'Fix ' + (one ? 'that file first: its' : 'those files first: their') + ' problems say what is wrong.',
        twice: 'Remove the ' + (one ? 'copy' : 'copies') + ' not needed first: Problems says which.',
        busy: 'Try again in a moment: ' + IN_USE + (one ? 'it.' : 'them.')
      }[used[0]];
    } else {
      var pieces = used.map(function (k) {
        var single = groups[k].length === 1, which = single ? 'the one' : 'the files';
        return {
          unread: 'fix or remove ' + which + ' not understood',
          partly: 'fix ' + which + ' only partly understood (' + (single ? 'its' : 'their') + ' problems say what is wrong)',
          twice: 'remove ' + which + ' not needed of a task in two folders',
          busy: 'try again in a moment for ' + which + ' that could not be read: ' + IN_USE + (single ? 'it' : 'them')
        }[k];
      });
      var text = pieces.length === 2 ? pieces.join(' and ') : pieces.slice(0, -1).join(', ') + ', and ' + pieces[pieces.length - 1];
      advice = text.charAt(0).toUpperCase() + text.slice(1) + '.';
    }
    throw ServiceError(head + ' while ' + listOf(parts) + ': ' + why(paths.length) + '. ' + advice, { name: 'Unreadable', paths: paths });
  }

  // The blocked files of the model (unread ones included) that hold records of one of `kinds` (toml-io's kinds:
  // 'task', 'settings'...), but `except`. A file that is no record (a PDF kept in tasks/, a copy of
  // settings.toml at the top) holds none.
  // `folder`: only those of that folder.
  function blockedFiles(m, kinds, except, folder) {
    return Array.from(m.blocked).filter(function (p) {
      var file = M.fileOf(m, p), what = IO.kindOf(file.path);
      return p !== except && !!what && kinds.indexOf(what.kind) >= 0 && (folder === undefined || folder === file.folder);
    }).sort();
  }

  // Is `path` a file a record is read from (not a copy of one, whose name is no id)?
  function isRecord(m, path) { var k = IO.kindOf(M.fileOf(m, path).path); return !!k && (k.id === null || U.isId(k.id)); }

  // A record is deleted only when nothing uses it. A file that may use it and is not fully known (not understood,
  // read with a field left out, or in use by another program for now) may name it, so the delete waits for it
  // (STO-0022). `kinds`: the kinds of file that can refer to the one deleted.
  // @relation(STO-0022, scope=function)
  function needReadable(repo, m, kinds, label, except, folder) {
    waitFor(repo, m, blockedFiles(m, kinds, except, folder), label + " can't be deleted", function (n) { return n === 1 ? 'it may use it' : 'they may use it'; });
  }

  // A folder by the words a person is told it with.
  function folderLabel(m, folder) { return folder ? 'the restricted folder “' + m.labels.get(folder) + '”' : 'the base folder'; }

  // Refuses to delete what a task of a restricted folder may use while that folder is unavailable (STO-0054).
  function needFolders(repo, label) {
    var away = (repo.folders ? repo.folders() : []).filter(function (f) { return f.state === 'unavailable'; });
    if (!away.length) return;
    throw ServiceError(label + " can't be deleted while " + listOf(away.map(function (f) { return 'the restricted folder “' + f.label + '”'; })) + (away.length === 1 ? ' is' : ' are') +
      ' unavailable: a task there may use it. Try again when ' + (away.length === 1 ? 'it is' : 'they are') + ' back.', { name: 'Unreadable' });
  }

  // Whether a link to record `id` of `kind` (person, title, list, task) can't be checked now: the model does not have it
  // and the file that would hold it is blocked, so it may be there all the same (STO-0023).
  // @relation(STO-0023, scope=function)
  var HOLDER = { person: 'people', title: 'people' };
  // The files that may hold it: for a list, the file of lists of every folder.
  function holders(m, kind, id) {
    if (kind === 'list') return [''].concat(m.folders.map(function (f) { return f.key; })).map(function (f) { return M.pathOf(m, 'lists', f); });
    return [HOLDER[kind] ? IO.pathOf(HOLDER[kind]) : M.pathOf(m, kind, id)];
  }
  function heldBy(m, kind, id) { return holders(m, kind, id).filter(function (p) { return m.blocked.has(p); })[0]; }
  function unknown(m, kind, id) {
    if (typeof id !== 'string' || !U.isId(id) || m[kind].has(id)) return false;
    return heldBy(m, kind, id) !== undefined;
  }

  // A link to a record of `kind`: its id, or null. The link the record holds, sent back unchanged, is kept as written
  // whatever it names (STO-0040); while it can't be checked, sending none keeps it too, as the form can't offer it then
  // (STO-0023). Any other id must be of a record of the folder.
  // @relation(STO-0023, scope=function)
  // @relation(STO-0040, scope=function)
  function link(add, k, raw, m, kind, stored) {
    if (stored && raw === stored) return stored;
    if (raw === null || raw === undefined || raw === '') return stored && unknown(m, kind, stored) ? stored : null;
    if (typeof raw === 'string' && m[kind].has(raw)) return raw;
    add(k, [MESSAGES.choice]);
    return null;
  }

  return { ServiceError: ServiceError, need: need, MESSAGES: MESSAGES, charField: charField, cleanName: cleanName, sameName: sameName,
    uniqueName: uniqueName, formError: formError, count: count, has: has, given: given, field: field, lookup: lookup, existing: existing, seenOf: seenOf, unchanged: unchanged, form: form, text: text,
    blank: blank, date: date, time: time, int: int, bool: bool, oneOf: oneOf, personLabel: personLabel, actorId: actorId, current: current,
    reread: reread, waitFor: waitFor, blockedFiles: blockedFiles, isRecord: isRecord, needReadable: needReadable, needFolders: needFolders, folderLabel: folderLabel, unknown: unknown, link: link };
});
