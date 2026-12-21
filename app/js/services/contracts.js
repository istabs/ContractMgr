/*
 * Contracts (contracts/services.py, the ContractForm of contracts/forms.py and the parts of contracts/views.py that
 * decide what is saved): create and edit with the generated numbers ctr-YYYY-xxx, archive and restore, delete, the
 * budgeting, the journal with its todos, notes and pictures, and the corrections of the changes of state.
 *
 * Every change takes the repository and the person acting (common.js), reads repo.model as it is at the call and
 * writes through repo.save. A contract is one file; two actions write two (Data Format, "Actions that write two
 * files"): a contract created with a generated number writes settings.toml (the counter) first, and deleting a contract
 * others inherit from writes those first.
 */
// @relation(CTR-0004, scope=file)
// @relation(CTR-0010, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../util.js') : root.CM.util, node ? require('../model.js') : root.CM.model,
    node ? require('../domain/names.js') : root.CM.names, node ? require('../domain/days.js') : root.CM.days,
    node ? require('../domain/money.js') : root.CM.money, node ? require('../domain/budgeting.js') : root.CM.budgeting,
    node ? require('../domain/journal-links.js') : root.CM.journalLinks, node ? require('./common.js') : root.CM.services.common,
    node ? require('./journal.js') : root.CM.services.journal);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).services = root.CM.services || {}).contracts = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, M, N, D, MONEY, B, J, C, JR) {
  'use strict';

  var MAX_COUNTER = 2147483647; // the counter of a year is a PositiveIntegerField
  var field = C.field;

  function contractsError(message, blockers) { return C.ServiceError(message, { name: 'ContractsError', blockers: blockers }); }
  function budgetError(message) { return C.ServiceError(message, { name: 'BudgetError' }); }

  var contractFile = function (c) {
    var data = Object.assign({}, c);
    delete data.id;
    return { kind: 'contract', id: c.id, data: data };
  };
  var settingsFile = function (m, counters) {
    return { kind: 'settings', data: { organisation: m.settings.organisation, time_zone: m.settings.time_zone, counters: counters, roles: m.settings.roles } };
  };
  var copyCounters = function (m) { return Object.assign(Object.create(null), m.settings.counters); };
  var sameNumber = function (a, b) { return N.upper(U.collapse(a)) === N.upper(U.collapse(b)); }; // number__iexact

  // ---- generated numbers (CTR-0010)

  // ctr-2026-001
  function format_generated_number(year, seq) { return 'ctr-' + M.yearKey(year) + '-' + String(seq).padStart(3, '0'); }

  // The year a generated number carries: that of the contract date, else the current one.
  // @relation(CTR-0010, scope=function)
  function number_year(contract_date, today) { return D.year(contract_date || today); }

  // The first sequence of `year` past `last` that no contract has. A contract may have been given a generated number
  // by hand, by an edit (edits move no counter) or on another computer whose settings.toml lost the synchronisation:
  // the same number in another case, with blanks, with leading zeros or in another script's digits counts as taken
  // (the original's uniq_generated_number refuses a repeat; here it is never made).
  // @relation(CTR-0010, scope=function)
  function nextFree(m, year, last) {
    var taken = new Set();
    m.contracts.forEach(function (c) {
      var g = M.generated(c.number);
      if (g && g.year === year) taken.add(g.seq);
    });
    var next = (last || 0) + 1;
    while (taken.has(next)) next++;
    return next;
  }

  // The number the next contract of `year` would get, without using it up.
  // @relation(CTR-0010, scope=function)
  function suggest_number(m, year) { return format_generated_number(year, nextFree(m, year, m.settings.counters[M.yearKey(year)])); }

  // Whether another contract already has this generated number (real numbers may repeat).
  // @relation(CTR-0010, scope=function)
  function number_is_taken(m, number, excludeId) {
    if (!M.isGenerated(number)) return false;
    return m.contracts.some(function (c) { return c.id !== excludeId && sameNumber(c.number, number); });
  }

  // settle_number: the number of a contract about to be created. None, or a generated one that is taken, gets the
  // next free one of its year, past the counter and past every number a contract has; the counter ends at the number
  // given. A generated one that is free is kept and the counter moved past it. Changes `counters`.
  // @relation(CTR-0010, scope=function)
  function settleNumber(m, number, contract_date, today, counters) {
    var take = function (year) {
      var key = M.yearKey(year), next = nextFree(m, year, counters[key]);
      counters[key] = next;
      return format_generated_number(year, next);
    };
    number = D.strip(number);
    if (!number) return take(number_year(contract_date, today));
    var g = M.generated(number);
    if (!g) return number;
    if (number_is_taken(m, number, null)) return take(g.year);
    var key = M.yearKey(g.year);
    if (g.seq > (counters[key] || 0)) counters[key] = g.seq;
    return number;
  }

  // 'archived', 'planned' or 'active' (CTR-0002)
  var state = function (c) { return M.contractState(c); };

  // ---- create and edit (CTR-0004)

  // `fields` are the values typed in the form, as text: number, contract_date, aka, description, value ("1.250,50"),
  // scope, supplier, manager, tender (ids), tender_ref, starts_on, ends_on, real_starts_on, real_ends_on, inherits (a
  // list of ids), notes, archived. id null creates. Returns the contract as saved.
  // @relation(CTR-0004, scope=function)
  // @relation(CTR-0010, scope=function)
  // @relation(STO-0023, scope=function)
  // @relation(STO-0039, scope=function)
  async function save_contract(repo, actor, id, fields) {
    C.need(actor, 'editor');
    // the links and the generated number are decided on the folder as it is now; its own file as the form saw it
    var m = await C.current(repo, [ownFile(id)]);
    var self = C.existing(m.contract, id, 'contract'), today = C.today(repo);
    var v = C.form(function (add) {
      var o = {};
      var number = C.text(add, 'number', field(fields, 'number'), { max: 60, stored: self && self.number });
      if (number !== null) {
        number = U.collapse(number);
        if (self && !number) add('number', ["The number can't be empty."]);
        else if (self && number_is_taken(m, number, self.id)) add('number', ['The number ' + number + ' is already used by another contract.']);
      }
      o.number = number;
      o.contract_date = C.date(add, 'contract_date', field(fields, 'contract_date'));
      o.aka = C.text(add, 'aka', field(fields, 'aka'), { max: 300, stored: self && self.aka });
      o.description = C.text(add, 'description', field(fields, 'description'), { stored: self && self.description });
      o.value = C.euro(add, 'value', field(fields, 'value'));
      // a link to a record whose file can't be read for now is kept (STO-0023)
      o.scope = C.link(add, 'scope', field(fields, 'scope'), function (x) { return m.tree.has(x) && m.tree.get(x).isLeaf; }, m, 'scope', self && self.scope);
      o.supplier = C.link(add, 'supplier', field(fields, 'supplier'), function (x) { return m.supplier.has(x); }, m, 'supplier', self && self.supplier);
      o.manager = C.link(add, 'manager', field(fields, 'manager'), function (x) { return m.person.has(x); }, m, 'person', self && self.manager);
      o.tender = C.link(add, 'tender', field(fields, 'tender'), function (x) { return m.tender.has(x); }, m, 'tender', self && self.tender);
      o.tender_ref = C.text(add, 'tender_ref', field(fields, 'tender_ref'), { max: 200, stored: self && self.tender_ref });
      ['starts_on', 'ends_on', 'real_starts_on', 'real_ends_on'].forEach(function (k) { o[k] = C.date(add, k, field(fields, k)); });
      o.inherits = C.links(add, 'inherits', field(fields, 'inherits'), function (x) { return m.contract.has(x) && (!self || x !== self.id); },
        m, 'contract', self && self.inherits);
      o.notes = C.text(add, 'notes', field(fields, 'notes'));
      o.archived = C.bool(field(fields, 'archived'));
      // Contract.clean
      [['starts_on', 'ends_on', 'contractual'], ['real_starts_on', 'real_ends_on', 'real']].forEach(function (p) {
        if (o[p[0]] && o[p[1]] && o[p[1]] < o[p[0]]) add(p[1], ['The ' + p[2] + " end can't be before the " + p[2] + ' start.']);
      });
      return o;
    });
    var changes = [];
    if (!self) {
      var counters = copyCounters(m), before = JSON.stringify(counters);
      v.number = settleNumber(m, v.number, v.contract_date, today, counters);
      var g = M.generated(v.number);
      if (g && counters[M.yearKey(g.year)] > MAX_COUNTER) throw C.formError({ number: ['That number is too large.'] });
      if (JSON.stringify(counters) !== before) changes.push(settingsFile(m, counters));
    }
    var rec = Object.assign({}, self || { id: repo.newId(), forecast_dist: 'manual', created_at: repo.instant(), charges: [], journal: [], events: [] }, v);
    changes.push(contractFile(rec));
    await repo.save(changes);
    return repo.model.contract.get(rec.id);
  }

  // The contract as it is now; one deleted meanwhile is refused.
  function fresh(m, id) { return C.existing(m.contract, typeof id === 'string' ? id : '', 'contract'); }
  // The file of contract `id`, or null for what is no id.
  function ownFile(id) { return typeof id === 'string' && U.isId(id) ? 'contracts/' + id + '.toml' : null; }

  // A change of state in the journal (CTR-0028), signed by the person acting.
  function event(repo, actor, from, to, text) {
    return { id: repo.newId(), at: repo.instant(), author: C.actorName(repo.model, actor), from_state: from, to_state: to, text: text };
  }

  // Archive or restore; a real change is written in the journal (CTR-0005, CTR-0028).
  // @relation(CTR-0005, scope=function)
  // @relation(CTR-0028, scope=function)
  async function set_archived(repo, actor, id, archived) {
    C.need(actor, 'editor');
    var c = fresh(repo.model, id);
    archived = !!archived;
    if (c.archived === archived) return c;
    var after = Object.assign({}, c, { archived: archived });
    after.events = c.events.concat([event(repo, actor, state(c), state(after), archived ? 'Archived' : 'Restored')]);
    await repo.save([contractFile(after)]);
    return repo.model.contract.get(id);
  }

  // Correct a recorded change of state: when, who and the text (CTR-0028). The states stay.
  // @relation(CTR-0028, scope=function)
  async function update_event(repo, actor, id, eventId, fields) {
    C.need(actor, 'admin');
    var c = fresh(repo.model, id), ev = c.events.filter(function (e) { return e.id === eventId; })[0];
    if (!ev) throw C.ServiceError('That change of state no longer exists.', { name: 'NotFound' });
    var change = JR.eventChange(repo.model, ev, fields, contractsError);
    var after = Object.assign({}, c, { events: c.events.map(function (e) {
      return e.id === ev.id ? Object.assign({}, e, { at: change[0], author: change[1], text: change[2] }) : e;
    }) });
    await repo.save([contractFile(after)]);
    return repo.model.contract.get(id).events.filter(function (e) { return e.id === eventId; })[0];
  }

  // Delete a contract; the contracts that inherit from it lose that link, and are written first (CTR-0006). Decided on
  // the folder as it is now (STO-0030), and not while another contract file is not fully known, as it may inherit
  // from it (STO-0022). Its own file may have a problem: nothing in it belongs to another record (the links to it are
  // stored by the contracts that inherit), so what was left out of it goes with it.
  // @relation(CTR-0006, scope=function)
  // @relation(STO-0022, scope=function)
  // @relation(STO-0030, scope=function)
  async function delete_contract(repo, actor, id) {
    C.need(actor, 'admin');
    await C.reread(repo);
    var m = repo.model, c = fresh(m, id); // the model after the refresh, and no wait before the save (repo.js, 'stale')
    C.needReadable(repo, m, ['contract'], "'" + J.contract_title(c) + "'", 'contracts/' + c.id + '.toml');
    var heirs = m.refs.inheritedBy.list(c.id).map(function (x) { return m.contract.get(x); }).filter(Boolean);
    var changes = heirs.map(function (h) {
      return contractFile(Object.assign({}, h, { inherits: h.inherits.filter(function (x) { return x !== c.id; }) }));
    });
    changes.push({ kind: 'contract', id: c.id, remove: true });
    await repo.save(changes);
  }

  // ---- budgeting (CTR-0014 to CTR-0016)

  // The new charges by `change(contract)`, a BudgetError of the domain turned into the service's.
  function budgeted(c, change) {
    try {
      return change(c);
    } catch (e) {
      if (e.name === 'BudgetError') throw budgetError(e.message);
      throw e;
    }
  }
  function amountOf(text, label) {
    try {
      return MONEY.parse_euro(text === undefined ? null : text);
    } catch (e) {
      if (e.name === 'MoneyError') throw budgetError(label + ': ' + e.message);
      throw e;
    }
  }
  var DECIMAL = /^\p{Nd}+$/u;

  // The table of the years (contract_budget): `values` maps "forecast-2026", "plan-2026", "real-2026" to the amount
  // typed ("" clears it); only the amounts that differ from the stored ones change, in order of year then field, all
  // or none. Returns {changed, notice}.
  // @relation(CTR-0014, scope=function)
  async function set_budget(repo, actor, id, values) {
    C.need(actor, 'editor');
    var c = fresh(repo.model, id), stored = new Map();
    c.charges.forEach(function (ch) { if (/^\p{Nd}{4}\n?$/u.test(ch.key)) stored.set(D.digits(ch.key.trim()), ch); });
    var changes = [];
    Object.keys(values && typeof values === 'object' ? values : {}).sort(D.compare).forEach(function (name) {
      var dash = name.indexOf('-'), f = dash < 0 ? name : name.slice(0, dash), year = dash < 0 ? '' : name.slice(dash + 1);
      if (B.BUDGET_FIELDS.indexOf(f) < 0 || !DECIMAL.test(year)) return;
      var amount = amountOf(values[name], year + ' ' + f);
      var current = stored.has(D.digits(year)) ? stored.get(D.digits(year))[f] : null;
      if (amount !== current) changes.push([D.digits(year), B.BUDGET_FIELDS.indexOf(f), f, amount]);
    });
    changes.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    if (!changes.length) return { changed: 0, notice: 'Nothing changed.' };
    var charges = c.charges;
    changes.forEach(function (x) {
      charges = budgeted(Object.assign({}, c, { charges: charges }), function (cc) { return B.set_budget_amount(cc, x[0], x[2], x[3]); });
    });
    await repo.save([contractFile(Object.assign({}, c, { charges: charges }))]);
    return { changed: changes.length, notice: 'Saved the budget.' };
  }

  // The periods that are not years (contract_budget_periods): `values.delete` lists the keys to delete;
  // "p:<key>:<field>" changes an amount of a period; new_key, new_forecast, new_plan and new_real add one. All or none.
  // Returns {changed, notice}.
  // @relation(CTR-0016, scope=function)
  async function set_periods(repo, actor, id, values) {
    C.need(actor, 'editor');
    values = values && typeof values === 'object' ? values : {};
    var c = fresh(repo.model, id), charges = c.charges, changed = 0;
    var current = function () { return Object.assign({}, c, { charges: charges }); };
    var others = c.charges.filter(function (ch) { return !/^\p{Nd}{4}\n?$/u.test(ch.key); });
    var deleted = [].concat(field(values, 'delete') || []).map(String);
    deleted.forEach(function (key) { charges = budgeted(current(), function (cc) { return B.delete_period(cc, key); }); changed++; });
    others.slice().sort(function (a, b) { return D.compare(a.key, b.key); }).forEach(function (ch) {
      if (deleted.indexOf(ch.key) >= 0) return;
      var now = B.BUDGET_FIELDS.map(function (f) {
        var name = 'p:' + ch.key + ':' + f;
        return C.has(values, name) ? amountOf(values[name], ch.key + ' ' + f) : ch[f];
      });
      if (B.BUDGET_FIELDS.some(function (f, i) { return now[i] !== ch[f]; })) {
        charges = budgeted(current(), function (cc) { return B.set_period(cc, ch.key, now[0], now[1], now[2]); });
        changed++;
      }
    });
    var newKey = D.strip(String(field(values, 'new_key') || ''));
    var amounts = B.BUDGET_FIELDS.map(function (f) { return amountOf(field(values, 'new_' + f), 'New period ' + f); });
    if (newKey || amounts.some(function (a) { return a !== null; })) {
      charges = budgeted(current(), function (cc) { return B.set_period(cc, newKey, amounts[0], amounts[1], amounts[2]); });
      changed++;
    }
    if (!changed) return { changed: 0, notice: 'Nothing changed.' };
    await repo.save([contractFile(current())]);
    return { changed: changed, notice: 'Saved the periods.' };
  }

  // Spread the value over the years of the term as forecast, and keep the mode (CTR-0015). Returns {years, notice}.
  // @relation(CTR-0015, scope=function)
  async function distribute_forecast(repo, actor, id, mode) {
    C.need(actor, 'editor');
    var c = fresh(repo.model, id);
    var r = budgeted(c, function (cc) { return B.distribute_forecast(cc, mode); });
    await repo.save([contractFile(Object.assign({}, c, { charges: r.charges, forecast_dist: r.forecast_dist }))]);
    var n = Object.keys(r.years).length;
    return { years: r.years, notice: n ? 'Spread the value over ' + n + ' year' + (n !== 1 ? 's' : '') + ' as forecast.' : 'Forecast set to manual.' };
  }

  // ---- journal (CTR-0017, CTR-0018, JTD-0002 to JTD-0004, JRN-0001)

  function entryOf(c, entryId) {
    var e = c.journal.filter(function (x) { return x.id === entryId; })[0];
    if (!e) throw C.ServiceError('That journal entry no longer exists.', { name: 'NotFound' });
    return e;
  }
  function withEntry(c, entry) {
    return Object.assign({}, c, { journal: c.journal.map(function (e) { return e.id === entry.id ? entry : e; }) });
  }

  // A new entry from the form's `fields` (date, author, description, todo, owner, due; `body`, optional notes);
  // `opts.modal`: the "Log" modal, dated today whatever was sent (CTR-0021). Returns the entry.
  // @relation(CTR-0018, scope=function)
  // @relation(JTD-0002, scope=function)
  // @relation(STO-0039, scope=function)
  async function add_journal_entry(repo, actor, id, fields, opts) {
    C.need(actor, 'editor');
    var m = await C.current(repo, [ownFile(id)]), c = fresh(m, id);
    var v = JR.entryForm(m, fields, opts && opts.modal ? C.today(repo) : undefined);
    var entry = JR.newEntry(repo, actor, v, C.field(fields, 'body'), contractsError);
    await repo.save([contractFile(Object.assign({}, c, { journal: c.journal.concat([entry]) }))]);
    return entryOf(repo.model.contract.get(id), entry.id);
  }

  // Change an entry from its form; the notes stay (JTD-0003).
  // @relation(CTR-0018, scope=function)
  // @relation(STO-0039, scope=function)
  async function update_journal_entry(repo, actor, id, entryId, fields) {
    C.need(actor, 'editor');
    var m = await C.current(repo, [ownFile(id)]), c = fresh(m, id), e = entryOf(c, entryId);
    var after = JR.changedEntry(m, e, JR.entryForm(m, fields, undefined, e), C.field(fields, 'body'), contractsError);
    await repo.save([contractFile(withEntry(c, after))]);
    return entryOf(repo.model.contract.get(id), entryId);
  }

  // Replace the formatted notes; blank notes empty them (JRN-0001, JRN-0006).
  // @relation(JRN-0001, scope=function)
  async function update_journal_notes(repo, actor, id, entryId, html) {
    C.need(actor, 'editor');
    var c = fresh(repo.model, id), e = entryOf(c, entryId);
    await repo.save([contractFile(withEntry(c, Object.assign({}, e, { body: JR.notes(html, contractsError) })))]);
    return entryOf(repo.model.contract.get(id), entryId);
  }

  // Tick or untick a todo (JTD-0004); doing either twice changes nothing.
  // @relation(JTD-0004, scope=function)
  async function complete_journal_todo(repo, actor, id, entryId, done) {
    C.need(actor, 'editor');
    var c = fresh(repo.model, id), after = JR.doneEntry(entryOf(c, entryId), !!done, repo.instant(), contractsError);
    if (after) await repo.save([contractFile(withEntry(c, after))]);
    return entryOf(repo.model.contract.get(id), entryId);
  }

  // @relation(CTR-0018, scope=function)
  async function delete_journal_entry(repo, actor, id, entryId) {
    C.need(actor, 'admin');
    var c = fresh(repo.model, id), e = entryOf(c, entryId);
    await repo.save([contractFile(Object.assign({}, c, { journal: c.journal.filter(function (x) { return x !== e; }) }))]);
  }

  // Keep a picture for the notes of a journal entry (JRN-0005), before the entry that shows it is saved: returns
  // {id, ext, src}, where src is what the notes show (images/<id>.<ext>).
  // @relation(JRN-0005, scope=function)
  async function add_journal_image(repo, actor, bytes) {
    C.need(actor, 'editor');
    var pic = JR.picture(repo, bytes, contractsError);
    await repo.save([pic]);
    return { id: pic.id, ext: pic.ext, src: 'images/' + pic.id + '.' + pic.ext };
  }

  // The journal of a contract, newest first (CTR-0017): its entries and its changes of state.
  // @relation(CTR-0017, scope=function)
  function journal_rows(m, id, today) {
    var c = fresh(m, id);
    return JR.rows(m, c.journal, c.events, today);
  }

  return {
    MAX_COUNTER: MAX_COUNTER, format_generated_number: format_generated_number, number_year: number_year,
    suggest_number: suggest_number, number_is_taken: number_is_taken, state: state, title: J.contract_title,
    save_contract: save_contract, set_archived: set_archived, update_event: update_event, delete_contract: delete_contract,
    set_budget: set_budget, set_periods: set_periods, distribute_forecast: distribute_forecast,
    add_journal_entry: add_journal_entry, update_journal_entry: update_journal_entry, update_journal_notes: update_journal_notes,
    complete_journal_todo: complete_journal_todo, delete_journal_entry: delete_journal_entry, add_journal_image: add_journal_image,
    journal_rows: journal_rows
  };
});
