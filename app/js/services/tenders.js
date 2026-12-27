/*
 * Tenders (tenders/services.py, the TenderForm of tenders/forms.py and the parts of tenders/views.py that decide what
 * is saved): create and edit with the nine phases and the lots, the workflow with its history, replanning and the
 * plan edited on the Gantt, archive, delete, and the journal, whose entries may be shared by several tenders.
 *
 * A tender is one file. A lot pair is stored in the file of either tender, and a shared journal entry in the file of
 * one of its tenders with the others in `also` (Data Format): changing the lots writes the tender, then each other
 * tender that stored a pair now removed; deleting a tender writes first the tenders that receive its shared entries
 * or lose a reference to it, then removes its file.
 */
// @relation(TND-0004, scope=file)
// @relation(TND-0009, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../util.js') : root.CM.util, node ? require('../domain/days.js') : root.CM.days,
    node ? require('../domain/workflow.js') : root.CM.workflow, node ? require('../domain/replanning.js') : root.CM.replanning,
    node ? require('../domain/journal-links.js') : root.CM.journalLinks, node ? require('./common.js') : root.CM.services.common,
    node ? require('./journal.js') : root.CM.services.journal, node ? require('../domain/sync.js') : root.CM.sync);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).services = root.CM.services || {}).tenders = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, D, W, R, J, C, JR, SY) {
  'use strict';

  var PHASE_KEYS = Object.keys(W.PHASES);
  var PLAN_KEYS = PHASE_KEYS.filter(function (k) { return k !== 'go'; }); // the phases that have a planned bar, in order
  var PLAN_MODES = ['push', 'squeeze'];
  var MAX_BATCH = 500; // tenders whose real dates are set at once
  var LAST_DAY = '9999-12-31'; // Python's date.max
  var field = C.field;

  function tendersError(message, blockers) { return C.ServiceError(message, { name: 'TendersError', blockers: blockers }); }
  var title = J.tender_title;
  var plural = function (n, word) { return n + ' ' + word + (n !== 1 ? 's' : ''); };

  var tenderFile = function (t) {
    var data = Object.assign({}, t);
    delete data.id;
    return { kind: 'tender', id: t.id, data: data };
  };
  function withPhase(t, key, change) {
    var phases = Object.assign({}, t.phases);
    phases[key] = Object.assign({}, phases[key] || { due_on: null, real_on: null }, change);
    return Object.assign({}, t, { phases: phases });
  }

  // The tender as it is now; one deleted meanwhile is refused.
  function fresh(m, id) { return C.existing(m.tender, typeof id === 'string' ? id : '', 'tender'); }
  // The file of tender `id`, or null for what is no id.
  function ownFile(id) { return typeof id === 'string' && U.isId(id) ? 'tenders/' + id + '.toml' : null; }

  // ---- create and edit (TND-0004, TND-0009)

  // `fields`: internal_id, reference, aka, description, scope, tender_type, price_base ("1.250,50"), state (only when
  // creating; afterwards it changes through the workflow), state_due, focal_np, focal_nac, focal_umc, lots (ids),
  // notes, archived, and due_<phase> and real_<phase> for the nine phases; and the sync with WABS, sync (the mark),
  // sync_workflow and sync_instance, only when the form sends sync_workflow (a form without them keeps what the tender
  // has; SYN-0010). id null creates. Returns the tender.
  // @relation(TND-0004, scope=function)
  // @relation(TND-0009, scope=function)
  // @relation(SYN-0010, scope=function)
  // @relation(STO-0023, scope=function)
  // @relation(STO-0039, scope=function)
  async function save_tender(repo, actor, id, fields) {
    C.need(actor, 'editor');
    var m = await C.current(repo, [ownFile(id)]), self = C.existing(m.tender, id, 'tender'); // the links as they are now
    var v = C.form(function (add) {
      var o = {};
      o.internal_id = C.text(add, 'internal_id', field(fields, 'internal_id'), { max: 60, stored: self && self.internal_id });
      o.reference = C.text(add, 'reference', field(fields, 'reference'), { max: 80, stored: self && self.reference });
      o.aka = C.text(add, 'aka', field(fields, 'aka'), { max: 300, stored: self && self.aka });
      o.description = C.text(add, 'description', field(fields, 'description'), { stored: self && self.description });
      // a link to a record whose file can't be read for now is kept (STO-0023)
      o.scope = C.link(add, 'scope', field(fields, 'scope'), function (x) { return m.tree.has(x) && m.tree.get(x).isLeaf; }, m, 'scope', self && self.scope);
      o.tender_type = C.link(add, 'tender_type', field(fields, 'tender_type'), function (x) { return m.type.has(x); }, m, 'type', self && self.tender_type);
      o.price_base = C.euro(add, 'price_base', field(fields, 'price_base'));
      if (!self) {
        var s = field(fields, 'state');
        if (s === undefined || s === null || s === '') add('state', [C.DJANGO.required]);
        else if (typeof s !== 'string' || !Object.prototype.hasOwnProperty.call(W.STATES, s)) {
          add('state', [C.DJANGO.choice(String(s))]);
        } else o.state = s;
      }
      o.state_due = C.date(add, 'state_due', field(fields, 'state_due'));
      ['focal_np', 'focal_nac', 'focal_umc'].forEach(function (k) {
        o[k] = C.link(add, k, field(fields, k), function (x) { return m.person.has(x); }, m, 'person', self && self[k]);
      });
      o.lots = C.links(add, 'lots', field(fields, 'lots'), function (x) { return m.tender.has(x) && (!self || x !== self.id); },
        m, 'tender', self && self.lots);
      o.notes = C.text(add, 'notes', field(fields, 'notes'));
      o.archived = C.bool(field(fields, 'archived'));
      o.phases = {};
      PHASE_KEYS.forEach(function (k) {
        o.phases[k] = { due_on: C.date(add, 'due_' + k, field(fields, 'due_' + k)), real_on: C.date(add, 'real_' + k, field(fields, 'real_' + k)) };
      });
      if (C.has(fields, 'sync_workflow')) {
        o.sync = C.bool(field(fields, 'sync'));
        o.sync_workflow = wabsName(add, 'sync_workflow', field(fields, 'sync_workflow'), o.sync, self && self.sync_workflow);
        o.sync_instance = wabsName(add, 'sync_instance', field(fields, 'sync_instance'), o.sync, self && self.sync_instance);
      }
      return o;
    });
    var rec = Object.assign({}, self || { id: repo.newId(), created_at: repo.instant(), journal: [], events: [] }, v);
    // another instance: what was remembered of the last one goes (SYN-0010)
    if (self && (rec.sync_workflow !== self.sync_workflow || rec.sync_instance !== self.sync_instance)) {
      rec.synced = Object.create(null);
      rec.sync_title = '';
      rec.synced_at = null;
    }
    // a pair already stored by the other tender stays there; a pair removed is taken out of the file that holds it; a
    // pair with a tender whose file can't be read for now stays as it was (STO-0023)
    var lots = v.lots;
    rec.lots = lots.filter(function (x) { var o = m.tender.get(x); return !o || o.lots.indexOf(rec.id) < 0; });
    var changes = [tenderFile(rec)];
    if (self) {
      m.tenders.forEach(function (o) {
        if (o.id !== rec.id && o.lots.indexOf(rec.id) >= 0 && lots.indexOf(o.id) < 0) {
          changes.push(tenderFile(Object.assign({}, o, { lots: o.lots.filter(function (x) { return x !== rec.id; }) })));
        }
      });
    }
    await repo.save(changes);
    return repo.model.tender.get(rec.id);
  }

  // A workflow or instance id of WABS typed in the form (SYN-0010): '' when empty, required when the tender is marked;
  // the value the tender holds, sent back unchanged, is kept as written (STO-0040), whatever it is.
  // @relation(SYN-0010, scope=function)
  function wabsName(add, k, raw, required, stored) {
    if (typeof stored === 'string' && stored && raw === stored) return stored;
    var v = C.text(add, k, raw, { max: 200, required: required });
    if (v && !SY.isName(v)) { add(k, ['Enter a WABS id: letters, digits, ".", "_" and "-", not starting with a dot or a hyphen.']); return null; }
    return v;
  }

  // A change of state in the journal (TND-0006), signed by the person acting.
  function event(repo, actor, from, to, text) {
    return { id: repo.newId(), at: repo.instant(), author: C.actorName(repo.model, actor), from_state: from, to_state: to, text: text };
  }

  // Move the tender to `newState` if the workflow allows it (TND-0005). The real date of the phase of the state left
  // is set to today when it is empty, and the change is recorded (TND-0006). Returns the tender.
  // @relation(TND-0005, scope=function)
  // @relation(TND-0006, scope=function)
  async function change_state(repo, actor, id, newState) {
    C.need(actor, 'editor');
    var t = fresh(repo.model, id), current = t.state;
    if (typeof newState !== 'string' || !Object.prototype.hasOwnProperty.call(W.STATES, newState)) throw tendersError('That is not a state of the workflow.');
    if (!W.can_move(current, newState)) {
      var allowed = W.next_states(current).map(W.label).join(', ') || 'none (it is closed)';
      throw tendersError('A tender in ' + W.label(current) + " can't go to " + W.label(newState) + '. Allowed: ' + allowed + '.');
    }
    var after = t, key = W.phase_left_by(current);
    if (key && !(t.phases[key] && t.phases[key].real_on)) after = withPhase(t, key, { real_on: C.today(repo) });
    after = Object.assign({}, after, { state: newState });
    after.events = t.events.concat([event(repo, actor, current, newState, W.label(current) + ' → ' + W.label(newState))]);
    await repo.save([tenderFile(after)]);
    return repo.model.tender.get(id);
  }

  // Set the due date of every phase the procedure type gives an offset for to the real Go date plus that offset
  // (TND-0007). Returns how many due dates were set. The folder is read again first, so the real Go date and the type
  // are those of now, as the original reads them from its database (M7).
  // @relation(TND-0007, scope=function)
  async function replan(repo, actor, id) {
    C.need(actor, 'editor');
    await C.reread(repo);
    var m = repo.model, t = fresh(m, id), type = t.tender_type ? m.type.get(t.tender_type) : null;
    if (!type) throw tendersError('Choose the procedure type first.');
    var offsets = PHASE_KEYS.filter(function (k) { return C.has(type.phase_offsets, k); });
    if (!offsets.length) throw tendersError('The procedure type ' + type.code + ' has no phase offsets.');
    var go = t.phases.go && t.phases.go.real_on;
    if (!go) throw tendersError('Set the real date of the Go phase first: the due dates count from it.');
    var after = t;
    offsets.forEach(function (k) {
      // days.add stops at the last day a file holds; the original fails past it (OverflowError)
      if (D.number(go) + type.phase_offsets[k] > D.number(LAST_DAY)) throw tendersError('The due date of ' + W.PHASES[k] + ' would be after the year 9999.');
      after = withPhase(after, k, { due_on: D.add(go, type.phase_offsets[k]) });
    });
    await repo.save([tenderFile(after)]);
    return offsets.length;
  }

  // The due dates of the bars as one text ("2026-01-11,,2026-02-10"), to tell if they changed meanwhile (TND-0018).
  function plan_base(t) {
    return PLAN_KEYS.map(function (k) { return (t.phases[k] && t.phases[k].due_on) || ''; }).join(',');
  }

  function planChange(t, mode, phase, end, base) {
    if (PLAN_MODES.indexOf(mode) < 0) throw tendersError('Choose Push or Squeeze.');
    if (PLAN_KEYS.indexOf(phase) < 0) throw tendersError('Choose a phase of the plan.');
    if (typeof end !== 'string' || !U.isDate(end)) throw tendersError('The date must be a day, YYYY-MM-DD.');
    if (base !== null && base !== undefined && base !== plan_base(t)) {
      throw tendersError('The due dates were changed by someone else meanwhile. Reload the page and try again.');
    }
    var go = (t.phases.go && t.phases.go.real_on) || null;
    var dues = PLAN_KEYS.map(function (k) { return (t.phases[k] && t.phases[k].due_on) || null; });
    var reals = PLAN_KEYS.map(function (k) { return (t.phases[k] && t.phases[k].real_on) || null; });
    var newDues;
    try {
      newDues = R[mode](go, dues, reals, PLAN_KEYS.indexOf(phase), end);
    } catch (e) {
      if (e.name === 'PlanError') throw tendersError(e.message);
      // the original fails here (OverflowError): refused, as replan refuses it
      if (e.name === 'OverflowError') {
        throw tendersError('The due date of ' + W.PHASES[PLAN_KEYS[e.index]] + ' would be ' + (e.after ? 'after the year 9999.' : 'before the year 1.'));
      }
      throw e;
    }
    return { changes: R.changes(PLAN_KEYS.map(function (k) { return W.PHASES[k]; }), dues, newDues), dues: newDues };
  }

  // What moving the end of a planned bar would change, without changing it (TND-0018): [index, label, old due date,
  // new due date, change in days] for each.
  // @relation(TND-0018, scope=function)
  function plan_preview(m, id, mode, phase, end, base) { return planChange(fresh(m, id), mode, phase, end, base).changes; }

  // Replace the due dates the move changes, all or none (TND-0018). Returns how many were replaced. The folder is read
  // again first: `base` is compared with the due dates as they are now, so a change made outside since the page was
  // drawn is refused as the original refuses one made by someone else, and a change elsewhere in the tender is kept.
  // @relation(TND-0018, scope=function)
  async function apply_plan(repo, actor, id, mode, phase, end, base) {
    C.need(actor, 'editor');
    await C.reread(repo);
    var t = fresh(repo.model, id), r = planChange(t, mode, phase, end, base);
    if (!r.changes.length) throw tendersError('Nothing to change: the dates are the same.');
    var after = t;
    r.changes.forEach(function (c) { after = withPhase(after, PLAN_KEYS[c[0]], { due_on: c[3] }); });
    await repo.save([tenderFile(after)]);
    return r.changes.length;
  }

  // Set the real dates typed in the grid (TND-0034), of one or many tenders at once: `cells` is {tender id: {phase:
  // {from, to}}}, days or '' (none), `from` the date the page showed. The folder is read again first: all is refused
  // when a tender is gone, a day does not exist or a date is no longer the one shown, and whatever else changed in a
  // tender is kept. A date that is already the one asked is left alone. The state and the journal stay as they are,
  // as when the form is saved. Returns the ids of the tenders written.
  // @relation(TND-0034, scope=function)
  async function set_real_dates(repo, actor, cells) {
    C.need(actor, 'editor');
    var bag = function (o) { return o !== null && typeof o === 'object' && !Array.isArray(o); };
    var ids = bag(cells) ? Object.keys(cells).sort(U.compareIds) : [];
    if (!ids.length) throw tendersError('Nothing to change.');
    if (ids.length > MAX_BATCH) throw tendersError('At most ' + MAX_BATCH + ' tenders can be changed at once.');
    ids.forEach(function (id) {
      if (!bag(cells[id])) throw tendersError('The request was not understood.');
      Object.keys(cells[id]).forEach(function (k) {
        var c = cells[id][k];
        if (PHASE_KEYS.indexOf(k) < 0) throw tendersError('Choose a phase of the tender.');
        if (!bag(c) || typeof c.from !== 'string' || typeof c.to !== 'string') throw tendersError('The request was not understood.');
      });
    });
    await C.reread(repo);
    var m = repo.model, changes = [];
    ids.forEach(function (id) {
      var t = m.tender.get(id), after = t;
      if (!t) throw tendersError('A tender no longer exists, so nothing was saved.');
      Object.keys(cells[id]).forEach(function (k) {
        var c = cells[id][k], now = (t.phases[k] && t.phases[k].real_on) || '', to = c.to === '' ? '' : C.pyDate(c.to);
        var what = 'The real date of ' + W.PHASES[k] + " of '" + title(t) + "'";
        if (to === null) throw tendersError(what + ' must be a day, YYYY-MM-DD. Nothing was saved.');
        if (now === to) return;
        if (now !== c.from) {
          throw tendersError(what + ' was changed elsewhere meanwhile, and is now ' + (now || 'empty') + '. Nothing was saved; try again.');
        }
        after = withPhase(after, k, { real_on: to || null });
      });
      if (after !== t) changes.push(tenderFile(after));
    });
    if (changes.length) await repo.save(changes);
    return changes.map(function (c) { return c.id; });
  }

  // Archive or restore; a real change is written in the journal, without states (TND-0019).
  // @relation(TND-0019, scope=function)
  async function set_archived(repo, actor, id, archived) {
    C.need(actor, 'editor');
    var t = fresh(repo.model, id);
    archived = !!archived;
    if (t.archived === archived) return t;
    var after = Object.assign({}, t, { archived: archived });
    after.events = t.events.concat([event(repo, actor, '', '', archived ? 'Archived' : 'Restored')]);
    await repo.save([tenderFile(after)]);
    return repo.model.tender.get(id);
  }

  // Correct a recorded change of state: when, who and the text (TND-0019). The states stay.
  // @relation(TND-0019, scope=function)
  async function update_event(repo, actor, id, eventId, fields) {
    C.need(actor, 'admin');
    var t = fresh(repo.model, id), ev = t.events.filter(function (e) { return e.id === eventId; })[0];
    if (!ev) throw C.ServiceError('That change of state no longer exists.', { name: 'NotFound' });
    var change = JR.eventChange(repo.model, ev, fields, tendersError);
    await repo.save([tenderFile(Object.assign({}, t, { events: t.events.map(function (e) {
      return e.id === ev.id ? Object.assign({}, e, { at: change[0], author: change[1], text: change[2] }) : e;
    }) }))]);
    return repo.model.tender.get(id).events.filter(function (e) { return e.id === eventId; })[0];
  }

  // Delete a tender no contract comes from (TND-0009). Its lots and the entries it shared lose it: an entry stored in
  // its file moves, with the other tenders, to the first of them whose file is there; the files that change are
  // written before the tender's is removed. Decided on the folder as it is now (STO-0030); not while a contract or
  // another tender file is not fully known, as it may come from it, hold it as a lot or share an entry with it
  // (STO-0022), nor while its own file has a problem, as an entry it shares may be what was left out (TND-0024).
  // @relation(TND-0009, scope=function)
  // @relation(TND-0013, scope=function)
  // @relation(TND-0023, scope=function)
  // @relation(TND-0024, scope=function)
  // @relation(STO-0022, scope=function)
  // @relation(STO-0030, scope=function)
  async function delete_tender(repo, actor, id) {
    C.need(actor, 'admin');
    await C.reread(repo);
    var m = repo.model, t = fresh(m, id), own = 'tenders/' + t.id + '.toml'; // no wait from here to the save (repo.js, 'stale')
    if (m.blocked.has(own)) { // read, since the tender is in the model: only a part of it was left out
      throw C.ServiceError("'" + title(t) + "' can't be deleted while its own file, " + own + ', is only partly understood: what was left ' +
        'out of it may be shared with other tenders. Fix that file first: its problems say what is wrong.', { name: 'Unreadable', paths: [own] });
    }
    C.needReadable(repo, m, ['contract', 'tender'], "'" + title(t) + "'", own);
    var contracts = m.refs.contractsOfTender.list(t.id).map(function (x) { return m.contract.get(x); });
    if (contracts.length) throw tendersError("'" + title(t) + "' is used by " + plural(contracts.length, 'contract') + ", so it can't be deleted.", contracts);
    var changed = new Map();
    var current = function (x) { return changed.get(x) || m.tender.get(x); };
    var without = function (list) { return list.filter(function (x) { return x !== t.id; }); };
    m.tenders.forEach(function (o) {
      if (o.id === t.id) return;
      var lots = without(o.lots);
      var journal = o.journal.map(function (e) { return e.also.indexOf(t.id) >= 0 ? Object.assign({}, e, { also: without(e.also) }) : e; });
      if (lots.length !== o.lots.length || journal.some(function (e, i) { return e !== o.journal[i]; })) {
        changed.set(o.id, Object.assign({}, o, { lots: lots, journal: journal }));
      }
    });
    t.journal.forEach(function (e) {
      // a second copy of an entry stored elsewhere is ignored by the model, so it does not move either
      if ((m.refs.tendersOfEntry.get(e.id) || [])[0] !== t.id) return;
      // a tender whose file is not there (it may not have arrived yet) stays in `also`, as the reader keeps it (TND-0023)
      var others = Array.from(new Set(without(e.also))).sort(U.compareIds);
      var to = others.filter(function (x) { return m.tender.has(x); })[0];
      if (!to) return; // no other tender is there to hold it: it goes with this one
      var next = current(to), moved = Object.assign({}, e, { also: others.filter(function (x) { return x !== to; }) });
      // already there (a retry after the removal failed, or a copy a synchronisation client left): the copy the model
      // used is the one in this file, which may have changed since, so it replaces the other (TND-0023)
      var there = next.journal.some(function (x) { return x.id === e.id; });
      changed.set(next.id, Object.assign({}, next, { journal: there ? next.journal.map(function (x) { return x.id === e.id ? moved : x; })
        : next.journal.concat([moved]) }));
    });
    var changes = Array.from(changed.values()).sort(function (a, b) { return U.compareIds(a.id, b.id); }).map(tenderFile);
    changes.push({ kind: 'tender', id: t.id, remove: true });
    await repo.save(changes);
  }

  // ---- journal (TND-0013, TND-0014, JTD-0002 to JTD-0004, JRN-0001)

  // The entry `entryId` of the journal of tender `id`, and the tender whose file holds it.
  function located(m, id, entryId) {
    var hit = m.refs.journalOfTender.list(id).filter(function (x) { return x.entry.id === entryId; })[0];
    if (!hit) throw C.ServiceError('That journal entry no longer exists.', { name: 'NotFound' });
    return { holder: m.tender.get(hit.tender), entry: hit.entry };
  }
  function withEntry(t, entry) {
    return Object.assign({}, t, { journal: t.journal.map(function (e) { return e.id === entry.id ? entry : e; }) });
  }

  // Whether "Common to all the lots" starts ticked: until the contract phase (the vault's default).
  function common_default(t) { return ['contrato', 'tdc', 'base'].indexOf(t.state) < 0; }

  // The tender files that may hide a lot pair: those left out whole, and those whose `lots` was not understood.
  function hidingLots(m) {
    var lotsLost = new Set(m.problems.filter(function (p) { return p.level === 'error' && p.where === 'lots'; }).map(function (p) { return p.file; }));
    return C.blockedFiles(m, ['tender']).filter(function (p) { return m.unread.has(p) || lotsLost.has(p); });
  }

  // A new entry of the tender's journal, and of its lots when `fields.common` (TND-0014); `opts.modal`: the "Log"
  // modal, dated today (CTR-0021). An entry common to all the lots waits while a tender file that may hide one is not
  // fully known (TND-0025). Returns the entry.
  // @relation(TND-0014, scope=function)
  // @relation(TND-0025, scope=function)
  // @relation(JTD-0002, scope=function)
  // @relation(STO-0039, scope=function)
  async function add_journal_entry(repo, actor, id, fields, opts) {
    C.need(actor, 'editor');
    var m = await C.current(repo, [ownFile(id)]), t = fresh(m, id);
    var v = JR.entryForm(m, fields, opts && opts.modal ? C.today(repo) : undefined);
    var common = C.bool(field(fields, 'common'));
    if (common) {
      C.waitFor(repo, m, hidingLots(m), "An entry common to all the lots can't be written", function (n) {
        return n === 1 ? 'it may hold a lot of this tender' : 'they may hold lots of this tender';
      });
    }
    var lots = m.refs.lots.list(t.id);
    var entry = JR.newEntry(repo, actor, v, field(fields, 'body'), tendersError,
      { also: lots.length && common ? lots.slice() : [] });
    await repo.save([tenderFile(Object.assign({}, t, { journal: t.journal.concat([entry]) }))]);
    return located(repo.model, id, entry.id).entry;
  }

  // Change an entry from its form; the notes stay (JTD-0003). A shared entry changes for all its tenders.
  // @relation(TND-0014, scope=function)
  // @relation(STO-0039, scope=function)
  async function update_journal_entry(repo, actor, id, entryId, fields) {
    C.need(actor, 'editor');
    var was = located(repo.model, id, entryId); // the file that holds the entry, held as the form saw it
    var m = await C.current(repo, [ownFile(was.holder.id)]), at = located(m, id, entryId);
    var after = JR.changedEntry(m, at.entry, JR.entryForm(m, fields, undefined, at.entry), field(fields, 'body'), tendersError);
    await repo.save([tenderFile(withEntry(at.holder, after))]);
    return located(repo.model, id, entryId).entry;
  }

  // @relation(JRN-0001, scope=function)
  async function update_journal_notes(repo, actor, id, entryId, html) {
    C.need(actor, 'editor');
    var at = located(repo.model, id, entryId);
    await repo.save([tenderFile(withEntry(at.holder, Object.assign({}, at.entry, { body: JR.notes(html, tendersError) })))]);
    return located(repo.model, id, entryId).entry;
  }

  // @relation(JTD-0004, scope=function)
  async function complete_journal_todo(repo, actor, id, entryId, done) {
    C.need(actor, 'editor');
    var at = located(repo.model, id, entryId), after = JR.doneEntry(at.entry, !!done, repo.instant(), tendersError);
    if (after) await repo.save([tenderFile(withEntry(at.holder, after))]);
    return located(repo.model, id, entryId).entry;
  }

  // Delete an entry: from every tender that shares it (TND-0014).
  // @relation(TND-0014, scope=function)
  async function delete_journal_entry(repo, actor, id, entryId) {
    C.need(actor, 'admin');
    var at = located(repo.model, id, entryId);
    await repo.save([tenderFile(Object.assign({}, at.holder, { journal: at.holder.journal.filter(function (e) { return e.id !== entryId; }) }))]);
  }

  // The journal of a tender, newest first (TND-0013): its entries, shared ones included, and its changes of state.
  // `shared` of a row: the other tenders of the entry.
  // @relation(TND-0013, scope=function)
  function journal_rows(m, id, today) {
    var t = fresh(m, id);
    var entries = m.refs.journalOfTender.list(t.id).map(function (x) { return x.entry; });
    return JR.rows(m, entries, t.events, today, function (e) {
      return { shared: (m.refs.tendersOfEntry.get(e.id) || []).filter(function (x) { return x !== t.id; })
        .map(function (x) { return m.tender.get(x); }).filter(Boolean) };
    });
  }

  return {
    PHASE_KEYS: PHASE_KEYS, PLAN_KEYS: PLAN_KEYS, PLAN_MODES: PLAN_MODES, title: title, plan_base: plan_base,
    common_default: common_default, save_tender: save_tender, change_state: change_state, replan: replan,
    plan_preview: plan_preview, apply_plan: apply_plan, set_real_dates: set_real_dates, set_archived: set_archived, update_event: update_event,
    delete_tender: delete_tender, add_journal_entry: add_journal_entry, update_journal_entry: update_journal_entry,
    update_journal_notes: update_journal_notes, complete_journal_todo: complete_journal_todo,
    delete_journal_entry: delete_journal_entry, journal_rows: journal_rows
  };
});
