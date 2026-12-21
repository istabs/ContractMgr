/*
 * What the journals of contracts and of tenders share (contracts/journal_todos.py, journal_events.py, images.py, the
 * JournalForm and EventForm of contracts/forms.py and tenders/forms.py, and the journal parts of both services.py):
 * the form of an entry, its todo, its notes, the pictures of the notes, the correction of a recorded change of state,
 * and the rows of a journal. Nothing here writes: services/contracts.js and services/tenders.js build the new record
 * with these functions and save its file.
 *
 * `fail(message)` makes the error of the service using them (ContractsError or TendersError), as the original passes
 * its `error` class.
 */
// @relation(CTR-0017, scope=file)
// @relation(CTR-0018, scope=file)
// @relation(JTD-0002, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../util.js') : root.CM.util, node ? require('../domain/days.js') : root.CM.days,
    node ? require('../domain/richtext.js') : root.CM.richtext, node ? require('../domain/todos.js') : root.CM.todos,
    node ? require('../domain/journal-events.js') : root.CM.journalEvents, node ? require('./common.js') : root.CM.services.common);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).services = root.CM.services || {}).journal = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, D, RT, T, JE, C) {
  'use strict';

  var DESCRIPTION_MAX = 300;
  var MAX_BYTES = 2 * 1024 * 1024; // a picture: 2 MB (contracts/images.py)
  var field = C.field;

  // The values of the entry form (JournalForm): date, author, description, todo, owner, due. `modalToday` is the day
  // the "Log" modal forces, whatever was sent (CTR-0021), or undefined. `entry` is the entry being changed (undefined
  // for a new one): a change without `todo` (undefined, not false) leaves its kind, owner and due date as they are
  // (the services' todo=None, JTD-0003); a new entry without it is a note. The author and the owner of an entry
  // changed are kept while people.toml can't be read for now (STO-0023); an owner only while it stays a todo, as a
  // note has none. A new entry has none stored: an id that can't be checked is refused. Throws a FormError.
  // @relation(CTR-0021, scope=function)
  // @relation(JTD-0002, scope=function)
  // @relation(JTD-0009, scope=function)
  // @relation(STO-0023, scope=function)
  // @relation(STO-0040, scope=function)
  function entryForm(m, fields, modalToday, entry) {
    return C.form(function (add) {
      var person = function (id) { return m.person.has(id); };
      var todo = field(fields, 'todo') === undefined && entry ? undefined : C.bool(field(fields, 'todo'));
      var v = {
        date: C.date(add, 'date', modalToday !== undefined ? modalToday : field(fields, 'date'), { required: true }),
        // a person who is not in the folder reads as nobody: the form shows nobody, and sending none keeps it (STO-0040)
        author: C.link(add, 'author', field(fields, 'author'), person, m, 'person', entry && entry.author, { keepMissing: true }),
        description: C.text(add, 'description', field(fields, 'description'), { required: true, max: DESCRIPTION_MAX, stored: entry && entry.description }),
        todo: todo,
        owner: C.link(add, 'owner', field(fields, 'owner'), person, m, 'person', entry && todo !== false ? entry.owner : null, { keepMissing: true }),
        due: C.date(add, 'due', field(fields, 'due'))
      };
      if (v.description !== null) {
        v.description = U.collapse(v.description);
        if (!v.description) add('description', ['Write what happened.']);
      }
      if (v.todo === false && (v.owner || v.due)) add('todo', ["Tick 'This is a todo' to give an owner or a due date, or clear them."]);
      return v;
    });
  }

  // journal_todos.apply: a note keeps no owner, due date or completion; a todo keeps when it was done.
  // @relation(JTD-0002, scope=function)
  // @relation(JTD-0003, scope=function)
  function applyTodo(entry, v) {
    if (v.todo === undefined) return entry;
    if (!v.todo) return Object.assign(entry, { kind: 'note', owner: null, due: null, done_at: null });
    return Object.assign(entry, { kind: 'todo', owner: v.owner, due: v.due });
  }

  // The sanitised notes (JRN-0006), or the service's error when they are too long.
  // @relation(JRN-0006, scope=function)
  function notes(html, fail) {
    try {
      return RT.checked(html === null || html === undefined ? '' : String(html));
    } catch (e) {
      if (e.name === 'RichtextError') throw fail(e.message);
      throw e;
    }
  }

  // A new entry from the values of the form, with notes `body` (cleaned; none when undefined). The author signs it;
  // with none chosen, the person of "Who am I?" does (the original's user name). A note unless v.todo.
  // @relation(CTR-0018, scope=function)
  function newEntry(repo, actor, v, body, fail, extra) {
    var m = repo.model, author = v.author ? m.person.get(v.author) : null;
    var entry = { id: repo.newId(), date: v.date, author: v.author, author_name: author ? author.ref : C.actorName(m, actor),
      kind: 'note', owner: null, due: null, done_at: null, created_at: repo.instant(), description: v.description,
      body: body === undefined ? '' : notes(body, fail) };
    return applyTodo(Object.assign(entry, extra || {}), Object.assign({}, v, { todo: !!v.todo }));
  }

  // The entry changed by the form (update_journal_entry): notes `body` replace the old ones when given (undefined
  // leaves them: the entry form doesn't carry them, JRN-0001); a new author signs it, and with none the name already
  // written stays.
  // @relation(CTR-0018, scope=function)
  // @relation(JTD-0003, scope=function)
  function changedEntry(m, entry, v, body, fail) {
    var out = Object.assign({}, entry, { date: v.date, description: v.description });
    if (body !== undefined) out.body = notes(body, fail);
    applyTodo(out, v);
    if (v.author !== (entry.author || null)) {
      var author = v.author ? m.person.get(v.author) : null;
      out.author = v.author;
      out.author_name = author ? author.ref : entry.author_name;
    }
    return out;
  }

  // The entry ticked or unticked (JTD-0004); null when nothing changes. The first time it was done is kept.
  // @relation(JTD-0004, scope=function)
  function doneEntry(entry, done, now, fail) {
    if (entry.kind !== 'todo') throw fail('Only a todo can be completed.');
    if (done && !entry.done_at) return Object.assign({}, entry, { done_at: now });
    if (!done && entry.done_at) return Object.assign({}, entry, { done_at: null });
    return null;
  }

  // The values of the form that corrects a recorded change of state (EventForm, then journal_events.clean):
  // [at, author, text]. Throws a FormError, or the service's error.
  // @relation(CTR-0028, scope=function)
  // @relation(TND-0019, scope=function)
  function eventChange(m, event, fields, fail) {
    var v = C.form(function (add) {
      return {
        date: C.date(add, 'date', field(fields, 'date'), { required: true }),
        time: C.time(add, 'time', field(fields, 'time')),
        author: C.text(add, 'author', field(fields, 'author'), { max: JE.AUTHOR_MAX }),
        text: C.text(add, 'text', field(fields, 'text'), { required: true, max: JE.TEXT_MAX })
      };
    });
    var change;
    try {
      change = JE.clean(event, v, m.timeZone);
    } catch (e) {
      if (e.name === 'JournalError') throw fail(e.message);
      throw e;
    }
    // a moment kept in UTC must fall in the years 1 to 9999 of the file format (the original fails with OverflowError)
    if (!/^(\d{4})-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(change[0]) || change[0].slice(0, 4) === '0000') {
      throw fail('That day and time is outside the years 1 to 9999 once turned into UTC.');
    }
    return change;
  }

  // The type of a picture by its first bytes (contracts/images.py sniff): its extension, or null. The name and the
  // type the browser claims are not trusted; SVG is not accepted, as it can carry a script.
  // @relation(JRN-0005, scope=function)
  function sniff(bytes) {
    var starts = function (sig, at) { return sig.every(function (b, i) { return bytes[(at || 0) + i] === b; }); };
    var ascii = function (s) { return s.split('').map(function (c) { return c.charCodeAt(0); }); };
    if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
    if (starts([0xff, 0xd8, 0xff])) return 'jpg';
    if (starts(ascii('GIF87a')) || starts(ascii('GIF89a'))) return 'gif';
    if (starts(ascii('RIFF')) && starts(ascii('WEBP'), 8)) return 'webp';
    return null;
  }

  // A picture for the notes (add_journal_image): {kind: 'image', id, ext, bytes} to save, or the service's error.
  // @relation(JRN-0005, scope=function)
  function picture(repo, bytes, fail) {
    if (!(bytes instanceof Uint8Array) || !bytes.length) throw fail('That file is empty.');
    if (bytes.length > MAX_BYTES) throw fail('The picture is too big: at most ' + MAX_BYTES / (1024 * 1024) + ' MB.');
    var ext = sniff(bytes);
    if (!ext) throw fail('Use a PNG, JPEG, GIF or WebP picture.');
    return { kind: 'image', id: repo.newId(), ext: ext, bytes: bytes };
  }

  // The rows of a journal, newest first (journal_rows, CTR-0017, TND-0013): `entries` and the changes of state
  // `events` together. Each row: {date, time, author, text, body, entry, event, ...the todo's fields}; `extra(entry)`
  // adds what a tender row has (the other tenders of a shared entry).
  // @relation(CTR-0017, scope=function)
  // @relation(TND-0013, scope=function)
  function rows(m, entries, events, today, extra) {
    var byNewest = function (a, b) { return D.compare(b.date, a.date) || U.compareIds(b.id, a.id); };
    var out = entries.slice().sort(byNewest).map(function (e) {
      var author = e.author ? m.person.get(e.author) : null, owner = e.owner ? m.person.get(e.owner) : null;
      return Object.assign({ date: e.date, time: '', clock: '', author: author ? author.ref : e.author_name, text: e.description,
        body: e.body, entry: e, event: null }, extra ? extra(e) : {}, T.row_fields(e, today, owner));
    });
    // the changes of state newest first; of the same second (moments are kept to the second, Data Format), the one made
    // later first: the ids of new records sort in the order they were made, migrated ones by value (`order`)
    var order = new Map();
    events.slice().sort(function (a, b) { return D.compare(b.at, a.at) || U.compareIds(b.id, a.id); }).forEach(function (ev, i) {
      var local = D.parts(ev.at, m.timeZone);
      order.set(ev, i);
      out.push(Object.assign({ date: local.date, time: local.time.slice(0, 5), clock: local.time + '.000000', author: ev.author,
        text: ev.text, body: '', entry: null, event: ev }, extra ? { shared: [] } : {}));
    });
    // two stable sorts, as the original's: by text, then by day and time, newest first (equal ones keep their order);
    // two changes of the same second, which the original's microseconds tell apart, by `order` (M9, uat-b F1)
    // @relation(CTR-0017, scope=line)
    out.sort(function (a, b) { return D.compare(a.text, b.text); });
    return out.sort(function (a, b) {
      return D.compare(b.date, a.date) || D.compare(b.clock, a.clock) || (a.event && b.event ? order.get(a.event) - order.get(b.event) : 0);
    });
  }

  return { DESCRIPTION_MAX: DESCRIPTION_MAX, MAX_BYTES: MAX_BYTES, entryForm: entryForm, applyTodo: applyTodo, notes: notes,
    newEntry: newEntry, changedEntry: changedEntry, doneEntry: doneEntry, eventChange: eventChange, sniff: sniff,
    picture: picture, rows: rows };
});
