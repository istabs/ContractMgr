/*
 * Sync of tenders with WABS instances (documentation/WABS Sync.md): check, which reads the instances and gives the
 * review, and apply, which writes what the person accepted. WABS → tender only: the WABS folder (`wabs`, any storage
 * of storage.js) is only listed and read, never written (SYN-0009).
 *
 *   scan(wabs, workflow)                  the instances of a workflow: {items: [{id, folder}], duplicates}
 *   check(repo, wabs, ids)                the review of the tenders `ids` (all marked tenders not archived when null):
 *                                         {at, tenders: [entry]}; an entry is {id, workflow, instance, path, title,
 *                                         status: 'needs-sync'|'in-sync'|'failed', reason, rows, writes}
 *   apply(repo, wabs, actor, review, picks)  picks: [{id, choices: {to: 'wabs'|'keep'}, journal: [ids]}]: one file
 *                                         written per tender that changes, in order; returns {written, unchanged} (ids)
 *
 * A tender whose dates change gets a line in its journal (SYN-0018): what was taken from WABS and what was kept. The
 * entries of the activities' journals are imported as entries of the tender's (SYN-0021): `journal` of a pick has the
 * ids (in WABS) of those to import, and all of the review's when it is left out.
 *
 * Apply does the comparison again on the folders as they are now; when anything differs from the review (a value of
 * the tender, of the instance, the instance's title) it is refused and nothing is written: the person checks again.
 */
// @relation(SYN-0005, scope=file)
// @relation(SYN-0008, scope=file)
// @relation(SYN-0009, scope=file)
// @relation(SYN-0018, scope=file)
// @relation(SYN-0021, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../util.js') : root.CM.util, node ? require('../toml-io.js') : root.CM.tomlIo, node ? require('../domain/sync.js') : root.CM.sync,
    node ? require('../domain/journal-links.js') : root.CM.journalLinks, node ? require('./common.js') : root.CM.services.common,
    node ? require('../domain/workflow.js') : root.CM.workflow);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).services = root.CM.services || {}).sync = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, IO, S, J, C, W) {
  'use strict';

  var MAX_DEPTH = 32; // levels of folders under instances/<workflow>/
  var MAX_FOLDERS = 10000;
  var MAX_WORKFLOWS = 200; // workflows listed by choices // folders walked in one search: a hostile folder must not hang the page
  var title = J.tender_title;

  function syncError(message, extra) { return C.ServiceError(message, Object.assign({ name: 'SyncError' }, extra || {})); }
  function reasonOf(e) { return String(e && e.message ? e.message : e && e.name ? e.name : e).replace(/\.$/, ''); }

  // ---- the WABS folder (SYN-0005)

  // The instances of `workflow` as WABS finds them: instances/<workflow>/ and its folders, depth first, the files of a
  // folder before its folders, in the order of their names; an id found again in another folder is a duplicate and
  // the first one counts. Folders whose name starts with a dot are skipped, as WABS does. At most MAX_DEPTH levels and
  // MAX_FOLDERS folders per workflow, so that a hostile or huge workflow stops only its own search.
  // @relation(SYN-0005, scope=function)
  // `budget` (optional): {folders, max}, shared by the scans of one call, so that many workflows stop together.
  async function scan(wabs, workflow, budget) {
    if (!S.isName(workflow)) throw syncError('"' + workflow + '" is not a WABS workflow id.');
    var seen = budget || { folders: 0, max: MAX_FOLDERS };
    var items = [], duplicates = [], first = new Map();
    async function walk(folder) {
      var entries = await wabs.list(['instances', workflow].concat(folder).join('/')), dirs = [];
      entries.forEach(function (e) {
        if (e.kind === 'dir') { if (e.name.charAt(0) !== '.') dirs.push(e.name); return; }
        if (e.name.slice(-5) !== '.toml') return;
        var id = e.name.slice(0, -5);
        if (!id) return;
        if (first.has(id)) duplicates.push({ id: id, folder: folder, of: first.get(id) });
        else { first.set(id, folder); items.push({ id: id, folder: folder }); }
      });
      if (folder.length >= MAX_DEPTH) return;
      for (var i = 0; i < dirs.length; i++) {
        if (++seen.folders > seen.max) {
          throw syncError(budget ? 'The WABS folder has more than ' + seen.max + ' folders of instances; the search stopped.'
            : 'instances/' + workflow + '/ has more than ' + seen.max + ' folders; the search stopped.');
        }
        await walk(folder.concat(dirs[i]));
      }
    }
    await walk([]);
    return { items: items, duplicates: duplicates };
  }

  // Whether the WABS folder itself is there: '' or why not. Listed once per check: a folder inside it that is not there
  // lists as empty, so a WABS folder moved or not connected would otherwise read as "instance not found".
  async function rootProblem(wabs) {
    try { await wabs.list(''); return ''; } catch (e) {
      if (e && e.code === 'gone') {
        return 'The WABS folder "' + wabs.name + '" is no longer there: it was moved, renamed or deleted, or the drive or share that holds it ' +
          'is not connected. Put it back, or choose it again where it is now.';
      }
      return 'The WABS folder could not be read: ' + reasonOf(e) + '.';
    }
  }

  // Read the instance of {workflow, instance}: {workflow, instance, path, inst} or {workflow, instance, error}.
  // `cache`: what one check has read already (the root, the scans by workflow).
  // @relation(SYN-0005, scope=function)
  async function load(wabs, workflow, instance, cache) {
    var r = await find(wabs, workflow, instance, cache);
    r.workflow = workflow;
    r.instance = instance;
    return r;
  }
  async function find(wabs, workflow, instance, cache) {
    var key = 'w:' + workflow, found;
    if (cache.root === undefined) cache.root = await rootProblem(wabs);
    if (cache.root) return { error: cache.root };
    try {
      // a failed scan is kept too: it is made once per check, not once per tender
      if (!cache.scans.has(key)) cache.scans.set(key, await scan(wabs, workflow).catch(function (e) { return { failed: e }; }));
      var scanned = cache.scans.get(key);
      if (scanned.failed) throw scanned.failed;
      found = scanned.items.filter(function (x) { return x.id === instance; })[0];
    } catch (e) {
      return { error: 'The WABS folder could not be read: ' + reasonOf(e) + '.' };
    }
    if (!found) return { error: 'Instance ' + instance + ' of workflow ' + workflow + ' is not in the WABS folder (instances/' + workflow + '/).' };
    var path = ['instances', workflow].concat(found.folder, [instance + '.toml']).join('/'), r;
    try { r = await wabs.read(path, IO.MAX_FILE); } catch (e) {
      return { error: path + ' could not be read: ' + reasonOf(e) + '.' };
    }
    if (!r) return { error: path + ' is no longer in the WABS folder.' };
    if (r.notText) return { error: path + ' is not UTF-8 text, so it is not read.', path: path };
    var inst = S.readInstance(r.text, { workflow: workflow, instance: instance });
    if (inst.error) return { error: path + ' ' + inst.error + '.', path: path };
    return { path: path, inst: inst };
  }

  // What the tender form's chooser offers (SYN-0012): every workflow of the WABS folder (the folders of instances/ whose
  // name is a WABS id, in the order of their names) with its instances as scan finds them, at most `max` in all;
  // `bound`: whether wabs-sync.toml binds anything of it. {workflows: [{workflow, bound, items, error}], more}: more is
  // how many instances were left out. A workflow that can't be searched has its reason in `error`.
  // @relation(SYN-0012, scope=function)
  // At most MAX_WORKFLOWS workflows and `maxFolders` (MAX_FOLDERS) folders in all are searched, and the search stops
  // when `max` instances are found: the rest is counted, as `more` (instances) and `unsearched` (workflows).
  async function choices(m, wabs, max, maxFolders) {
    var why = await rootProblem(wabs);
    if (why) throw syncError(why);
    var dirs = (await wabs.list('instances')).filter(function (e) { return e.kind === 'dir' && S.isName(e.name); });
    var out = [], left = max, more = 0, budget = { folders: 0, max: maxFolders || MAX_FOLDERS };
    for (var i = 0; i < dirs.length; i++) {
      if (left <= 0 || out.length >= MAX_WORKFLOWS) return { workflows: out, more: more, unsearched: dirs.length - i };
      var w = { workflow: dirs[i].name, bound: !!(m.sync && m.sync.byWorkflow.has(dirs[i].name)), items: [], error: '' };
      try {
        var items = (await scan(wabs, w.workflow, budget)).items.filter(function (x) { return S.isName(x.id); });
        w.items = items.slice(0, Math.max(left, 0));
        more += items.length - w.items.length;
        left -= w.items.length;
      } catch (e) { w.error = reasonOf(e) + '.'; }
      out.push(w);
    }
    return { workflows: out, more: more, unsearched: 0 };
  }

  // ---- the review (SYN-0006, SYN-0007)

  // Why tender `t` (or the id that names none) can't be compared, or '' when it can: what is missing before the
  // instance is read.
  function precondition(m, id, t) {
    if (!t && U.isId(id) && m.unread.has(IO.pathOf('tender', id))) return IO.pathOf('tender', id) + ' is not understood: its problems say what is wrong.';
    if (!t) return 'Tender ' + id + ' no longer exists.';
    if (!t.sync) return "'" + title(t) + "' is not marked for sync.";
    if (m.sync.unread || m.blocked.has(IO.pathOf('sync'))) return IO.pathOf('sync') + ' is not understood: its problems say what is wrong.';
    if (!m.sync.present) return 'There is no ' + IO.pathOf('sync') + ' in the data folder: it says which fields come from WABS.';
    if (!S.isName(t.sync_workflow)) return "'" + title(t) + "' " + (t.sync_workflow ? 'names a workflow that is not a WABS id.' : 'names no workflow.');
    if (!S.isName(t.sync_instance)) return "'" + title(t) + "' " + (t.sync_instance ? 'names an instance that is not a WABS id.' : 'names no instance.');
    if (!m.sync.byWorkflow.has(t.sync_workflow)) return IO.pathOf('sync') + ' binds nothing of workflow ' + t.sync_workflow + '.';
    var own = IO.pathOf('tender', t.id);
    if (m.blocked.has(own)) return own + ' has a problem that must be fixed before it is written: its problems say what is wrong.';
    return '';
  }

  // The journal of tender `id`, with the entries it shares that are in another tender's file.
  function entriesOf(m, id) { return (m.refs.journalOfTender.get(id) || []).map(function (x) { return x.entry; }); }

  // Why the entries of WABS's journal can't be told from those tender `t` has received, or '': a tender file that is
  // not fully known (not understood, read with something left out, in use) may hold one of them, shared with it. It
  // would be imported a second time (SYN-0021), so they wait for the file, as an entry common to the lots does.
  // @relation(SYN-0021, scope=function)
  function hidden(repo, m, t) {
    try {
      C.waitFor(repo, m, C.blockedFiles(m, ['tender'], IO.pathOf('tender', t.id)), "The journal entries of WABS can't be imported into '" + title(t) + "'", function (n) {
        return (n === 1 ? 'it' : 'they') + ' may hold one of them, shared with this tender';
      });
      return '';
    } catch (e) { return e.message; }
  }
  var isEntry = function (r) { return r.kind === 'journal'; };

  // The entry of the review for tender `id`, from the model `m` and what `load` gave (synchronous).
  function judge(repo, m, id, loaded, now) {
    var t = m.tender.get(id), why = precondition(m, id, t);
    // the instance read is the one the tender names now (a refresh may have come while it was read)
    if (!why && t && loaded.workflow !== undefined && (loaded.workflow !== t.sync_workflow || loaded.instance !== t.sync_instance)) {
      why = "'" + title(t) + "' changed while it was being checked. Check again.";
    }
    var entry = { id: id, workflow: t ? t.sync_workflow : '', instance: t ? t.sync_instance : '', path: '', title: '', status: 'failed',
      reason: '', rows: [], writes: false };
    if (!why && loaded.error) why = loaded.error;
    if (why) { entry.reason = why; return entry; }
    entry.path = loaded.path;
    entry.title = loaded.inst.title;
    var r = S.compare(t, m.sync.byWorkflow.get(t.sync_workflow), loaded.inst, m.timeZone, entriesOf(m, id));
    if (r.error) { entry.reason = loaded.path + ' ' + r.error + '.'; return entry; }
    var wait = r.rows.some(isEntry) ? hidden(repo, m, t) : '';
    if (wait) { entry.reason = wait; return entry; }
    entry.rows = r.rows; // a date is a day the tender's form would take: translate refuses any other
    entry.status = S.needsSync(r.rows) ? 'needs-sync' : 'in-sync';
    var keep = {};
    r.rows.forEach(function (x) { if (x.verdict === 'conflict') keep[x.to] = 'keep'; });
    entry.writes = r.rows.some(isEntry) || S.applied(t, r.rows, keep, loaded.inst.title, now).changed;
    return entry;
  }

  // The ids to check: those given, or every tender marked for sync and not archived, in the order of their ids.
  function chosen(m, ids) {
    if (ids === null || ids === undefined) return m.tenders.filter(function (t) { return t.sync && !t.archived; }).map(function (t) { return t.id; }).sort(U.compareIds);
    if (!Array.isArray(ids)) throw syncError('Choose the tenders to check.');
    return Array.from(new Set(ids.map(String)));
  }

  // Read every instance first, then compare on the model of that moment, so one review sees one state of the folder.
  async function review(repo, wabs, ids) {
    var m0 = repo.model, list = chosen(m0, ids), cache = { scans: new Map() }, loaded = new Map();
    for (var i = 0; i < list.length; i++) {
      var t = m0.tender.get(list[i]);
      if (!t || precondition(m0, list[i], t)) continue; // said by judge
      loaded.set(list[i], await load(wabs, t.sync_workflow, t.sync_instance, cache));
    }
    var m = repo.model, now = repo.instant();
    return { at: now, tenders: list.map(function (id) {
      var t = m.tender.get(id), l = loaded.get(id);
      // a tender that changed while the instances were read: its instance is read again by the next check
      if (!l && t && !precondition(m, id, t)) l = { error: "'" + title(t) + "' changed while it was being checked. Check again." };
      return judge(repo, m, id, l || {}, now);
    }) };
  }

  // The review of tenders `ids` (null: every tender marked for sync and not archived) against the WABS folder `wabs`
  // (SYN-0005 to SYN-0007). The data folder is read again first. Nothing is written anywhere.
  // @relation(SYN-0005, scope=function)
  // @relation(SYN-0006, scope=function)
  // @relation(SYN-0007, scope=function)
  async function check(repo, wabs, ids) {
    await C.reread(repo);
    return review(repo, wabs, ids);
  }

  // ---- apply (SYN-0008)

  // What the review compared, to tell whether anything changed since.
  function compared(e) {
    return JSON.stringify([e.status, e.path, e.title, e.rows.map(function (r) { return [r.to, r.wabs, r.synced, r.tender, r.verdict].concat(r.kind === 'journal' ? [r.source, r.at, r.date, r.body, r.by_name] : []); })]);
  }

  var tenderFile = function (t) {
    var data = Object.assign({}, t);
    delete data.id;
    return { kind: 'tender', id: t.id, data: data };
  };

  // Write what the person accepted (SYN-0008): for each pick, the tender after Apply, one save each, in the order of
  // the picks; a tender that would not change is not written. Refused, with nothing written, when a pick is not in the
  // review or could not be compared, a conflict has no choice, a journal entry to import is not in the review, or anything compared changed since the review (the
  // folders are read again first). When a write fails, those before it stay written: the error says which (written,
  // failed).
  // @relation(SYN-0008, scope=function)
  // @relation(SYN-0009, scope=function)
  // @relation(SYN-0021, scope=function)
  async function apply(repo, wabs, actor, rev, picks) {
    C.need(actor, 'editor');
    if (!rev || !Array.isArray(rev.tenders) || !Array.isArray(picks) || !picks.length) throw syncError('Choose the tenders to sync.');
    var byId = new Map();
    rev.tenders.forEach(function (e) { byId.set(e.id, e); });
    var ids = [], choices = new Map(), journals = new Map();
    picks.forEach(function (p) {
      var id = p && typeof p.id === 'string' ? p.id : '', e = U.isId(id) ? byId.get(id) : undefined;
      if (!e) throw syncError('Tender ' + id + ' is not in the review. Check again.');
      if (e.status === 'failed') throw syncError(e.reason);
      if (choices.has(id)) return;
      ids.push(id);
      var c = Object.create(null); // a choice named __proto__ is only a key
      if (p.choices && typeof p.choices === 'object') Object.keys(p.choices).forEach(function (k) { c[k] = p.choices[k]; });
      choices.set(id, c);
      journals.set(id, journalOf(p, e));
      e.rows.forEach(function (r) {
        if (r.verdict === 'conflict' && c[r.to] !== 'wabs' && c[r.to] !== 'keep') throw syncError('Choose WABS or keep for every field in conflict.');
      });
    });
    await C.reread(repo);
    var now = await review(repo, wabs, ids);
    var stale = now.tenders.filter(function (e) { return compared(e) !== compared(byId.get(e.id)); });
    if (stale.length) {
      throw syncError((stale.length === 1 ? 'A tender changed' : stale.length + ' tenders changed') + ' since the check, in the data folder or in WABS, ' +
        'so nothing was saved. Check again.', { name: 'Stale', paths: stale.map(function (e) { return IO.pathOf('tender', e.id); }).sort() });
    }
    var fresh = new Map();
    now.tenders.forEach(function (e) { fresh.set(e.id, e); });
    var written = [], unchanged = [], made = new Set();
    // The id of an imported entry: one that no journal of a tender has and that this Apply has not made. Many are made
    // in one millisecond, where only the five random letters of an id tell them apart.
    var entryId = function () {
      for (var k = 0; k < 50; k++) {
        var x = repo.newId();
        if (!made.has(x) && !repo.model.refs.tendersOfEntry.has(x)) { made.add(x); return x; }
      }
      throw new Error('no new id could be made for a journal entry');
    };
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i], e = fresh.get(id), t = repo.model.tender.get(id);
      try {
        // a refresh between two saves may have brought a change of this tender: the file's own conflict check refuses
        // a change made outside, and one seen in the model is refused here
        if (!t) throw new Error('it no longer exists');
        var rows = rowsNow(repo, t, e), signer = C.actorName(repo.model, actor);
        var after = S.applied(t, rows, choices.get(id), e.title, now.at, { ids: journals.get(id), newId: entryId, author: signer });
        if (!after.changed) { unchanged.push(id); continue; }
        var line = journalText(t, rows, choices.get(id), e.title), next = after.tender;
        if (line) next = Object.assign({}, next, { events: next.events.concat([{ id: repo.newId(), at: repo.instant(), author: signer,
          from_state: '', to_state: '', text: line }]) });
        await repo.save([tenderFile(next)]);
        written.push(id);
      } catch (err) {
        var failed = IO.pathOf('tender', id), saved = written.map(function (x) { return IO.pathOf('tender', x); });
        var ex = syncError((saved.length ? saved.join(', ') + ' saved, but ' : '') + failed + ' could not be saved: ' + reasonOf(err) + '.',
          { name: saved.length ? 'SyncPartial' : 'SyncFailed', paths: saved });
        ex.written = written.slice();
        ex.failed = id;
        ex.cause = err;
        throw ex;
      }
    }
    return { written: written, unchanged: unchanged };
  }

  // The ids of the journal entries a pick imports, a Set: those it names, each one of the review, or all of the review's.
  // @relation(SYN-0021, scope=function)
  function journalOf(p, e) {
    var all = new Set(e.rows.filter(function (r) { return r.kind === 'journal'; }).map(function (r) { return r.id; }));
    if (p.journal === undefined || p.journal === null) return all;
    if (!Array.isArray(p.journal)) throw syncError('Choose the journal entries to import.');
    p.journal.forEach(function (id) {
      if (!all.has(id)) throw syncError('Journal entry ' + String(id) + ' is not in the review. Check again.');
    });
    return new Set(p.journal);
  }

  // The line of the tender's journal for a sync that changed a date (SYN-0018): each date taken from WABS, and each
  // conflict kept as it was. '' when no date of the tender changes (only what is remembered does). At most 300
  // characters, the size of the text of a change.
  function journalText(t, rows, choices, instanceTitle) {
    var parts = [];
    rows.forEach(function (r) {
      var label = r.phase && Object.prototype.hasOwnProperty.call(W.PHASES, r.phase) ? W.PHASES[r.phase] + ' (real date)' : r.to;
      var take = r.verdict === 'update' || (r.verdict === 'conflict' && choices[r.to] === 'wabs');
      if (take && r.tender !== r.wabs) parts.push(label + ': ' + (r.tender || '—') + ' → ' + (r.wabs || '—'));
      else if (r.verdict === 'conflict' && choices[r.to] === 'keep') parts.push(label + ': kept ' + (r.tender || '—') + ' (WABS ' + (r.wabs || '—') + ')');
    });
    if (!parts.some(function (x) { return x.indexOf(' → ') >= 0; })) return '';
    var text = 'Synced with WABS (' + t.sync_workflow + ' / ' + t.sync_instance + '): ' + parts.join('; ');
    var chars = Array.from(text);
    return chars.length > 300 ? chars.slice(0, 299).join('') + '…' : text;
  }

  // The rows of entry `e` for the tender as it is now; refused when it is no longer marked for that instance, its
  // values are no longer those compared, it received one of the journal entries meanwhile, or a tender file that may
  // hold one of them is no longer fully known.
  function rowsNow(repo, t, e) {
    var m = repo.model;
    if (!t.sync || t.sync_workflow !== e.workflow || t.sync_instance !== e.instance) throw new Error("'" + title(t) + "' changed meanwhile; check again");
    var wait = e.rows.some(isEntry) ? hidden(repo, m, t) : '';
    if (wait) throw new Error(wait);
    var had = S.imported(t, entriesOf(m, t.id));
    return e.rows.map(function (r) {
      if (r.kind === 'journal') {
        if (had.has(r.id)) throw new Error("'" + title(t) + "' changed meanwhile; check again");
        return r;
      }
      var b = { to: r.to, phase: r.phase };
      if (S.tenderValue(t, b) !== r.tender || S.syncedValue(t, b) !== r.synced) throw new Error("'" + title(t) + "' changed meanwhile; check again");
      return r;
    });
  }

  return { MAX_DEPTH: MAX_DEPTH, MAX_FOLDERS: MAX_FOLDERS, MAX_WORKFLOWS: MAX_WORKFLOWS, scan: scan, choices: choices, check: check, apply: apply, journalText: journalText };
});
