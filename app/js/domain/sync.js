/*
 * Sync of a tender with a WABS workflow instance, the pure part (documentation/WABS Sync.md): the names that may go in
 * a path, the binding file wabs-sync.toml as the adapter understands it, the facts read from an instance file, the
 * translation of each binding, the verdict of each bound field and the tender after Apply.
 *
 * Nothing of WABS's code is used: an instance file (instances/<workflow>/<folders...>/<id>.toml) is read for stored
 * facts only, with smol-toml, and every value is checked before it is used. WABS → tender only.
 *
 * For each bound field: S, the WABS value translated; B, the value remembered from the last sync ([synced] of the
 * tender); T, the tender's value now. All three are text, '' when empty, so they compare with ===.
 *
 * The journal of the activities is the exception: a list, not a field. Each entry the tender has not received is a row
 * of its own (`kind: 'journal'`, verdict 'new'); once imported it is the tender's, and WABS never changes it again.
 */
// @relation(SYN-0003, scope=file)
// @relation(SYN-0005, scope=file)
// @relation(SYN-0006, scope=file)
// @relation(SYN-0020, scope=file)
// @relation(SYN-0021, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../../../vendor/smol-toml/smol-toml.js') : root.TOML, node ? require('../util.js') : root.CM.util,
    node ? require('./days.js') : root.CM.days, node ? require('../toml-io.js') : root.CM.tomlIo,
    node ? require('./richtext.js') : root.CM.richtext);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).sync = api;
})(typeof self !== 'undefined' ? self : globalThis, function (T, U, D, IO, RT) {
  'use strict';

  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  function isTable(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date); }
  function show(v) {
    var s = typeof v === 'string' ? JSON.stringify(v) : v instanceof Date ? v.toISOString() : isTable(v) ? 'a table' : Array.isArray(v) ? 'a list' : String(v);
    return s.length > 60 ? s.slice(0, 57) + '...' : s;
  }

  // ---- names that go in a path (SYN-0004)

  // A workflow or instance id of WABS as this application accepts it: what WABS gives (a slug of the name, with the date
  // in front for an instance) and a little more: letters, digits, '.', '_' and '-', not starting with a dot or a
  // hyphen, at most 200. Never '/', '\', '..', a control character or a space: the name is a folder or a file name.
  var NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,199}$/;
  // @relation(SYN-0004, scope=function)
  function isName(v) { return typeof v === 'string' && NAME.test(v) && v.indexOf('..') < 0; }

  // The address of WABS, for "Open in WABS": http or https, or relative to this page (a path). Nothing that a browser
  // would read as another scheme: printable ASCII only (a browser drops a tab inside "java\tscript:"; bidi controls
  // disguise an address), no backslash (read as '/'), no character reference (an attribute reads "&colon;" as ':'),
  // no '//' at the start (another host by the page's scheme).
  // @relation(SYN-0004, scope=function)
  function isSafeUrl(v) {
    if (typeof v !== 'string' || !v || v.length > 2000) return false;
    if (!/^[\x21-\x7e]+$/.test(v) || v.indexOf('\\') >= 0 || /&(?:#|[A-Za-z][A-Za-z0-9]*;)/.test(v)) return false;
    if (/^https?:\/\/[^/?#]/i.test(v)) return true;
    return !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(v) && v.slice(0, 2) !== '//';
  }

  // The address of an instance in WABS (its route #/w/<workflow>/i/<instance>), or null when there is no safe address.
  // @relation(SYN-0004, scope=function)
  function instanceLink(url, workflow, instance) {
    if (!isSafeUrl(url) || !isName(workflow) || !isName(instance)) return null;
    return url.split('#')[0] + '#/w/' + encodeURIComponent(workflow) + '/i/' + encodeURIComponent(instance);
  }

  // ---- the adapter's table (SYN-0003)

  var PHASES = IO.PHASES;
  var ELEMENT = /^[A-Za-z_][A-Za-z0-9_.-]{0,199}$/; // a BPMN element id (an XML name without ':')

  // What this version can translate. `from` and `to` give what they bind ({element}, {phase}; nothing for the journal,
  // which is of every activity) or null.
  var TABLE = [{
    type: 'date',
    from: function (from) {
      var m = /^activities\.(.+)\.done$/.exec(from);
      return m && ELEMENT.test(m[1]) ? { element: m[1] } : null;
    },
    to: function (to) {
      var m = /^phases\.([a-z]+)\.real_on$/.exec(to);
      return m && PHASES.indexOf(m[1]) >= 0 ? { phase: m[1] } : null;
    }
  }, {
    // @relation(SYN-0020, scope=line)
    type: 'journal',
    from: function (from) { return from === 'activities.*.journal' ? { element: '' } : null; },
    to: function (to) { return to === 'journal' ? { phase: '' } : null; }
  }];

  // The binding as the adapter uses it, or null when this version does not support it.
  function supported(b) {
    for (var i = 0; i < TABLE.length; i++) {
      var row = TABLE[i];
      if (row.type !== b.type) continue;
      var from = row.from(b.from), to = row.to(b.to);
      if (from && to) return { workflow: b.workflow, from: b.from, to: b.to, type: b.type, element: from.element, phase: to.phase };
    }
    return null;
  }

  // wabs-sync.toml as the adapter uses it: {present, url ('' when none or not safe), byWorkflow: Map workflow ->
  // [binding]}. `data`: the file as toml-io reads it, or null when it is not there or not understood. What is left out
  // is told to `warn(where, message)`: a workflow that is not a name, a binding this version does not support, a second
  // binding of the same field of the same workflow (the first one counts), an address that is not safe.
  // @relation(SYN-0002, scope=function)
  // @relation(SYN-0003, scope=function)
  // @relation(SYN-0004, scope=function)
  function bindings(data, warn) {
    var out = { present: !!data, url: '', byWorkflow: new Map() };
    if (!data) return out;
    if (data.url) {
      if (isSafeUrl(data.url)) out.url = data.url;
      else warn('url', 'is not an http or https address, nor one relative to this page; no link to WABS is shown');
    }
    var seen = new Set();
    (data.bindings || []).forEach(function (b, i) {
      var at = 'bindings[#' + (i + 1) + ']';
      if (!isName(b.workflow)) { warn(at + '.workflow', 'is not a workflow id (letters, digits, ".", "_" and "-", at most 200); the binding is left out'); return; }
      var s = supported(b);
      if (!s) {
        warn(at, 'binds ' + show(b.from) + ' to ' + show(b.to) + ' as ' + show(b.type) + ', which this version does not support; it is left out');
        return;
      }
      var key = s.workflow + '\u0000' + s.to;
      if (seen.has(key)) { warn(at, 'binds ' + s.to + ' of workflow ' + s.workflow + ' a second time; only the first binding counts'); return; }
      seen.add(key);
      if (!out.byWorkflow.has(s.workflow)) out.byWorkflow.set(s.workflow, []);
      out.byWorkflow.get(s.workflow).push(s);
    });
    return out;
  }

  // ---- an instance file (SYN-0005)

  var MAX_TITLE = 300; // characters of the title kept in the tender

  function refused(reason) { return { error: reason }; }

  // The facts of an instance file: {title, updated, activities} or {error} saying why it can't be compared. `expect`:
  // {workflow, instance}, which the file must name. A missing `schema` is 1, as WABS reads it.
  // @relation(SYN-0005, scope=function)
  function readInstance(text, expect) {
    if (typeof text !== 'string') return refused('is larger than ' + IO.MAX_FILE / 1024 / 1024 + ' MB');
    var raw;
    try { raw = T.parse(text); } catch (e) {
      return refused('is not valid TOML: ' + String(e && e.message).split('\n')[0].replace(/^Invalid TOML document: /, ''));
    }
    var bad = IO.impossibleDate(text);
    if (bad) return refused('has the date ' + bad.date + ' on line ' + bad.line + ', which is not a day of the calendar');
    if (own(raw, 'schema') && raw.schema !== 1) return refused('has schema = ' + show(raw.schema) + ': this version reads only schema = 1');
    if (!own(raw, 'id') || typeof raw.id !== 'string') return refused('has no id');
    if (raw.id !== expect.instance) return refused('is instance ' + show(raw.id) + ', not ' + show(expect.instance));
    if (!own(raw, 'workflow') || typeof raw.workflow !== 'string') return refused('has no workflow');
    if (raw.workflow !== expect.workflow) return refused('belongs to workflow ' + show(raw.workflow) + ', not ' + show(expect.workflow));
    if (own(raw, 'title') && typeof raw.title !== 'string') return refused('has a title that is ' + show(raw.title) + ', not text');
    if (own(raw, 'activities') && !isTable(raw.activities)) return refused('has activities that are ' + show(raw.activities) + ', not a table');
    var updated = own(raw, 'updated') ? instantOf(raw.updated) : '';
    return {
      title: Array.from(own(raw, 'title') ? raw.title : '').slice(0, MAX_TITLE).join(''),
      updated: updated === undefined ? '' : updated,
      activities: own(raw, 'activities') ? raw.activities : Object.create(null)
    };
  }

  // A moment of the instance as "…Z" text; '' for an empty text (WABS's "not done"); undefined when it is not a date and
  // time with its zone (a day alone, a local time, a number).
  function instantOf(v) {
    if (v === '') return '';
    if (v instanceof Date && typeof v.isDateTime === 'function' && (!v.isDateTime() || v.isLocal())) return undefined;
    if (!(v instanceof Date) && typeof v !== 'string') return undefined;
    return U.instantOf(v);
  }

  // The value of a binding in the instance, translated: {value} ('' when empty) or {error}. A date is the day of the
  // moment in the organisation's time zone; an activity never done, reopened, or skipped (WABS writes `done` with
  // `skipped = true`: the step did not happen) is ''. A forced one counts as done; so do those of a cancelled instance.
  // @relation(SYN-0003, scope=function)
  function translate(binding, inst, timeZone) {
    if (binding.type !== 'date') return refused('binds a type this version does not support: ' + binding.type);
    var acts = inst.activities, el = binding.element, at = 'activities.' + el;
    if (!own(acts, el)) return { value: '' };
    var a = acts[el];
    if (!isTable(a)) return refused('has ' + at + ' that is ' + show(a) + ', not a table');
    if (own(a, 'skipped') && typeof a.skipped !== 'boolean') return refused('has ' + at + '.skipped = ' + show(a.skipped) + ', not true or false');
    if (!own(a, 'done') || a.skipped === true) return { value: '' };
    var moment = instantOf(a.done);
    if (moment === undefined) return refused('has ' + at + '.done = ' + show(a.done) + ', not a date and time with its zone');
    if (moment === '') return { value: '' };
    var day = D.parts(moment, timeZone).date;
    if (!U.isDate(day)) return refused('has ' + at + '.done = ' + moment + ', a day (' + day + ') a tender can\'t hold');
    return { value: day };
  }

  // ---- the journal of the activities (SYN-0020)

  var MAX_NOTES = 2000; // entries of one instance
  var TEXT_MAX = 300, NAME_MAX = 150; // characters, as the journal of a tender (Data Format)

  function cut(s, max) { return Array.from(s).slice(0, max).join(''); }
  function clip(s) { return s.length > 60 ? s.slice(0, 57) + '...' : s; } // a key can be as long as the file

  // The address an imported entry keeps in `source`, and back: {workflow, instance, element, id} or null.
  // @relation(SYN-0019, scope=function)
  function sourceOf(workflow, instance, element, id) { return 'wabs:' + workflow + '/' + instance + '/' + element + '/' + id; }
  // @relation(SYN-0019, scope=function)
  function parseSource(v) {
    var m = typeof v === 'string' ? IO.SOURCE.exec(v) : null;
    return m && isName(m[1]) && isName(m[2]) ? { workflow: m[1], instance: m[2], element: m[3], id: m[4] } : null;
  }

  // The notes of an entry, plain text in WABS, as notes of the journal: paragraphs, everything else escaped, through
  // the sanitiser like any other. Throws a RichtextError when they are too long.
  // @relation(SYN-0021, scope=function)
  function notesOf(body) { return RT.checked(RT.from_plain(body)); }

  // Every entry of the journals of an instance's activities, oldest first: {notes: [{id, element, at, date, text, body,
  // by_name}]}, or {error} when one can't be read as WABS writes it. `body` is plain text; `by_name` may be ''.
  // @relation(SYN-0020, scope=function)
  function journalNotes(inst, timeZone) {
    var acts = inst.activities, notes = [], seen = new Set(), names = Object.keys(acts);
    for (var i = 0; i < names.length; i++) {
      var el = names[i], a = acts[el], at = 'activities.' + clip(el);
      if (!isTable(a)) return refused('has ' + at + ' that is ' + show(a) + ', not a table');
      if (!own(a, 'journal')) continue;
      if (!Array.isArray(a.journal)) return refused('has ' + at + '.journal that is ' + show(a.journal) + ', not a list of tables');
      for (var j = 0; j < a.journal.length; j++) {
        var n = note(a.journal[j], el, at + '.journal[#' + (j + 1) + ']', timeZone);
        if (n.error) return n;
        if (seen.has(n.id)) return refused('has two journal entries with the id ' + n.id);
        seen.add(n.id);
        if (notes.push(n) > MAX_NOTES) return refused('has more than ' + MAX_NOTES + ' journal entries');
      }
    }
    notes.sort(function (x, y) { return x.at < y.at ? -1 : x.at > y.at ? 1 : U.compareIds(x.id, y.id); });
    return { notes: notes };
  }

  function note(e, el, at, timeZone) {
    if (!isTable(e)) return refused('has ' + at + ' that is ' + show(e) + ', not a table');
    var get = function (k) { return own(e, k) ? e[k] : ''; };
    if (!U.isId(get('id'))) return refused('has ' + at + '.id = ' + show(get('id')) + ', not an id');
    var bad = ['text', 'body', 'by_name'].filter(function (k) { return typeof get(k) !== 'string'; })[0];
    if (bad) return refused('has ' + at + '.' + bad + ' = ' + show(e[bad]) + ', not text');
    var text = U.collapse(get('text')), moment = instantOf(get('at'));
    if (!text) return refused('has ' + at + ' without a text');
    if (!moment) return refused('has ' + at + '.at = ' + show(get('at')) + ', not a date and time with its zone');
    var day = D.parts(moment, timeZone).date;
    if (!U.isDate(day)) return refused('has ' + at + '.at = ' + moment + ', a day (' + day + ') a tender can\'t hold');
    if (!parseSource(sourceOf('w', 'i', el, e.id))) return refused('has a journal in activities.' + clip(el) + ', which is not the id of an activity');
    try { notesOf(get('body')); } catch (err) {
      if (err.name !== 'RichtextError') throw err;
      return refused('has ' + at + '.body, which is too long for the notes of a journal entry');
    }
    return { id: e.id, element: el, at: moment, date: day, text: cut(text, TEXT_MAX), body: get('body'), by_name: cut(U.collapse(get('by_name')), NAME_MAX) };
  }

  // The ids of the entries the tender has already received from the instance it names: those remembered in [synced]
  // (also when the entry was deleted since) and those that are in its journal. `entries`: the journal of the tender, with
  // the entries it shares that are stored in another tender's file; its own file's when left out.
  // @relation(SYN-0021, scope=function)
  function imported(t, entries) {
    var ids = new Set();
    Object.keys(t.synced || {}).forEach(function (k) { if (k.slice(0, 8) === 'journal.' && t.synced[k]) ids.add(k.slice(8)); });
    (entries || t.journal || []).forEach(function (e) {
      var s = parseSource(e.source);
      if (s && s.workflow === t.sync_workflow && s.instance === t.sync_instance) ids.add(s.id);
    });
    return ids;
  }

  // ---- the tender (SYN-0006)

  // The tender's value of a bound field, '' when empty.
  function tenderValue(t, binding) {
    var p = t.phases && t.phases[binding.phase];
    return (p && p.real_on) || '';
  }
  // The value remembered at the last sync, '' when none.
  function syncedValue(t, binding) {
    var v = t.synced && own(t.synced, binding.to) ? t.synced[binding.to] : '';
    return typeof v === 'string' ? v : '';
  }

  // The verdict of one field (SYN-0006): 'in-sync', 'edited-here' (changed in the tender only: nothing to do),
  // 'update' (changed in WABS only) or 'conflict' (changed on both sides, to different values).
  // @relation(SYN-0006, scope=function)
  function verdict(s, b, t) {
    if (s === b) return t === b ? 'in-sync' : 'edited-here';
    if (t === b) return 'update';
    return t === s ? 'in-sync' : 'conflict';
  }

  // The rows of the review of tender `t` against instance `inst`: [{to, from, type, phase, wabs, synced, tender,
  // verdict}] in the order of the bindings, or {error} when a value of the instance can't be read. After them, when the
  // journal is bound, a row for each entry the tender has not received, oldest first: {kind: 'journal', to:
  // 'journal.<id>', from, type, id, element, source, at, date, wabs (its text), body, by_name, synced: '', tender: '',
  // verdict: 'new'}. `entries`: see imported().
  // @relation(SYN-0006, scope=function)
  // @relation(SYN-0021, scope=function)
  function compare(t, list, inst, timeZone, entries) {
    var rows = [], journal = null;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (b.type === 'journal') { journal = b; continue; }
      var s = translate(b, inst, timeZone);
      if (s.error) return s;
      var bv = syncedValue(t, b), tv = tenderValue(t, b);
      rows.push({ to: b.to, from: b.from, type: b.type, phase: b.phase, wabs: s.value, synced: bv, tender: tv, verdict: verdict(s.value, bv, tv) });
    }
    if (journal) {
      var found = journalNotes(inst, timeZone);
      if (found.error) return found;
      var had = imported(t, entries);
      found.notes.forEach(function (n) {
        if (had.has(n.id)) return;
        rows.push({ kind: 'journal', to: 'journal.' + n.id, from: 'activities.' + n.element + '.journal', type: 'journal', id: n.id, element: n.element,
          source: sourceOf(t.sync_workflow, t.sync_instance, n.element, n.id), at: n.at, date: n.date, wabs: n.text, body: n.body, by_name: n.by_name,
          synced: '', tender: '', verdict: 'new' });
      });
    }
    return { rows: rows };
  }

  // Whether the tender needs sync (SYN-0007): a field to update or in conflict, or a journal entry to import.
  // @relation(SYN-0007, scope=function)
  function needsSync(rows) {
    return rows.some(function (r) { return r.verdict === 'update' || r.verdict === 'conflict' || r.verdict === 'new'; });
  }

  // The entry of the tender's journal for a row of the review: a note, of the day and the moment it has in WABS, signed
  // with the name it has there, or `author` when it has none.
  // @relation(SYN-0021, scope=function)
  function entryOf(r, id, author) {
    return { id: id, date: r.date, author: null, author_name: r.by_name || author, kind: 'note', owner: null, due: null, done_at: null, created_at: r.at,
      description: r.wabs, also: [], source: r.source, body: notesOf(r.body) };
  }

  // The tender after Apply (SYN-0008), and whether its file changes: every remembered value becomes the WABS value; the
  // tender's value too for an update, and for a conflict whose choice is 'wabs' ('keep' leaves it). `choices`: {to:
  // 'wabs'|'keep'}; a conflict without one is refused. `title`: the instance's title now; `now`: the moment, written
  // only when something else changes. `take`: the journal entries to import, {ids (a Set of their ids in WABS), newId (a
  // function), author (who signs those without a name)}; none is imported without it. An entry is only ever added: those
  // the journal has stay as they are.
  // @relation(SYN-0008, scope=function)
  // @relation(SYN-0021, scope=function)
  function applied(t, rows, choices, title, now, take) {
    var phases = Object.assign({}, t.phases), synced = Object.create(null), changed = false, added = [];
    Object.keys(t.synced || {}).forEach(function (k) { synced[k] = t.synced[k]; });
    rows.forEach(function (r) {
      if (r.kind === 'journal') {
        if (!take || !take.ids.has(r.id)) return;
        added.push(entryOf(r, take.newId(), take.author));
        synced[r.to] = r.element;
        changed = true;
        return;
      }
      var accept = r.verdict === 'update';
      if (r.verdict === 'conflict') {
        var c = choices && own(choices, r.to) ? choices[r.to] : undefined;
        if (c !== 'wabs' && c !== 'keep') throw new Error('Choose WABS or keep for ' + r.to + '.');
        accept = c === 'wabs';
      }
      if (accept && r.tender !== r.wabs) {
        phases[r.phase] = Object.assign({ due_on: null, real_on: null }, phases[r.phase], { real_on: r.wabs || null });
        changed = true;
      }
      if (r.synced !== r.wabs) {
        if (r.wabs) synced[r.to] = r.wabs;
        else delete synced[r.to];
        changed = true;
      }
    });
    if ((t.sync_title || '') !== title) changed = true;
    if (!changed) return { tender: t, changed: false };
    var out = Object.assign({}, t, { phases: phases, synced: synced, sync_title: title, synced_at: now });
    if (added.length) out.journal = t.journal.concat(added);
    return { tender: out, changed: true };
  }

  return {
    NAME: NAME, MAX_TITLE: MAX_TITLE, MAX_NOTES: MAX_NOTES, TABLE: TABLE, isName: isName, isSafeUrl: isSafeUrl, instanceLink: instanceLink, supported: supported,
    sourceOf: sourceOf, parseSource: parseSource, journalNotes: journalNotes, imported: imported,
    bindings: bindings, readInstance: readInstance, translate: translate, tenderValue: tenderValue, syncedValue: syncedValue,
    verdict: verdict, compare: compare, needsSync: needsSync, applied: applied
  };
});
