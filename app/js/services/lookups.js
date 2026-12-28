/*
 * The tables contracts and tenders refer to: suppliers, key people, titles (contracts/forms.py, contracts/services.py)
 * and procedure types (tenders/forms.py, tenders/services.py), with the original's rules and messages.
 *
 * save_* create a record (id null) or change one: `fields` are the values typed in the form, as text; a refusal is a
 * ServiceError whose `errors` hold the message of each field, as the original's forms show them. delete_* refuse a
 * record still in use and name what uses it (`blockers`, CTR-0023). Titles and people share people.toml.
 * Who may: an editor or an administrator adds and changes suppliers, people and titles; only an administrator
 * deletes them, and only an administrator manages procedure types.
 */
// @relation(CTR-0008, scope=file)
// @relation(CTR-0023, scope=file)
// @relation(CTR-0025, scope=file)
// @relation(CTR-0027, scope=file)
// @relation(TND-0002, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../util.js') : root.CM.util, node ? require('../toml-io.js') : root.CM.tomlIo,
    node ? require('../domain/names.js') : root.CM.names, node ? require('../domain/days.js') : root.CM.days,
    node ? require('../domain/money.js') : root.CM.money, node ? require('../domain/journal-links.js') : root.CM.journalLinks,
    node ? require('./common.js') : root.CM.services.common);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).services = root.CM.services || {}).lookups = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, IO, N, D, MONEY, J, C) {
  'use strict';

  var MAX_BATCH = 500; // CTR-0025
  var PERSON_FIELDS = ['ref', 'name', 'title', 'organisation', 'role'];
  var SMALL = 32767; // PositiveSmallIntegerField
  var MAX_DAYS = 2147483647; // the largest number of days of a phase offset the files hold

  var has = function (o, k) { return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k); };
  var field = function (fields, k) { return has(fields, k) ? fields[k] : undefined; };

  function contractsError(message, blockers) { return C.ServiceError(message, { name: 'ContractsError', blockers: blockers }); }
  function tendersError(message, blockers) { return C.ServiceError(message, { name: 'TendersError', blockers: blockers }); }

  // The record to change, or null for a new one; one that is gone is refused (the original answers 404).
  function existing(map, id, what) {
    if (id === null || id === undefined) return null;
    var r = typeof id === 'string' ? map.get(id) : undefined;
    if (!r) throw C.ServiceError('That ' + what + ' no longer exists.', { name: 'NotFound' });
    return r;
  }

  // A form: `checks` adds to `errors` (field -> [message]); refused when any field has one.
  function form(checks, extra) {
    var errors = {};
    var add = function (k, list) { if (list && list.length) errors[k] = (errors[k] || []).concat(list); };
    var values = checks(add);
    if (Object.keys(errors).length) throw C.formError(errors, extra);
    return values;
  }

  // A text field of a form; '' when it fails (the error is added).
  function text(add, k, raw, opts) {
    var r = C.charField(raw, opts);
    add(k, r.errors);
    return r.errors ? null : r.value;
  }

  // A unique name (clean_name of the forms): blanks collapsed, composed Unicode, not the name of another record of
  // `list` ignoring case (CTR-0008, CTR-0027, TND-0002, SCP-0012).
  function uniqueName(add, k, value, list, key, self, messages) {
    if (value === null) return null;
    var name = C.cleanName(value);
    if (!name) { add(k, [messages.empty]); return null; }
    var taken = typeof list === 'function' ? list(name, self)
      : list.some(function (r) { return r !== self && C.sameName(r[key], name); });
    if (taken) { add(k, [messages.taken(name)]); return null; }
    return name;
  }

  function peopleFile(titles, people) { return { kind: 'people', data: { titles: titles, people: people } }; }
  function replace(list, rec) {
    var found = false;
    var out = list.map(function (r) { if (r.id === rec.id) { found = true; return rec; } return r; });
    return found ? out : out.concat([rec]);
  }
  var without = function (list, id) { return list.filter(function (r) { return r.id !== id; }); };
  var plural = function (n, word) { return n + ' ' + word + (n !== 1 ? 's' : ''); };

  // ---- suppliers (CTR-0008)

  // @relation(CTR-0008, scope=function)
  async function save_supplier(repo, actor, id, fields) {
    C.need(actor, 'editor');
    var m = repo.model, self = existing(m.supplier, id, 'supplier');
    var v = form(function (add) {
      var name = uniqueName(add, 'name', text(add, 'name', field(fields, 'name'), { required: true, max: 200 }), m.suppliers, 'name', self,
        { empty: "The name can't be empty.", taken: function (n) { return "There is already a supplier called '" + n + "'."; } });
      return { name: name, group: text(add, 'group', field(fields, 'group'), { max: 100 }) };
    });
    var rec = Object.assign({}, self || { id: repo.newId() }, v);
    await repo.save([{ kind: 'suppliers', data: { suppliers: replace(m.suppliers, rec) } }]);
    return repo.model.supplier.get(rec.id);
  }

  // A supplier, a person or a title is deleted only when nothing uses it; the error names what does (CTR-0023). Every
  // delete reads the folder again first and decides on what it finds (STO-0030): the model is as old as the last
  // refresh, and a file that names the record may have arrived since. From the refresh to the save nothing waits, so
  // a change saved meanwhile makes the save 'stale' (repo.js) instead of being missed. A supplier is named by contracts.
  // @relation(CTR-0008, scope=function)
  // @relation(CTR-0023, scope=function)
  // @relation(STO-0022, scope=function)
  // @relation(STO-0030, scope=function)
  async function delete_supplier(repo, actor, id) {
    C.need(actor, 'admin');
    await C.reread(repo);
    var m = repo.model, s = existing(m.supplier, id, 'supplier');
    C.needReadable(repo, m, ['contract'], "'" + s.name + "'");
    var contracts = m.refs.contractsOfSupplier.list(s.id).map(function (c) { return m.contract.get(c); });
    if (contracts.length) throw contractsError("'" + s.name + "' is used by " + plural(contracts.length, 'contract') + ", so it can't be deleted.", contracts);
    await repo.save([{ kind: 'suppliers', data: { suppliers: without(m.suppliers, s.id) } }]);
  }

  // ---- titles (CTR-0027)

  // @relation(CTR-0027, scope=function)
  async function save_title(repo, actor, id, fields) {
    C.need(actor, 'editor');
    var m = repo.model, self = existing(m.title, id, 'title');
    var v = form(function (add) {
      return { name: uniqueName(add, 'name', text(add, 'name', field(fields, 'name'), { required: true, max: 50 }), m.titles, 'name', self,
        { empty: "The title can't be empty.", taken: function (n) { return "There is already a title '" + n + "'."; } }) };
    });
    var rec = Object.assign({}, self || { id: repo.newId() }, v);
    await repo.save([peopleFile(replace(m.titles, rec), m.people)]);
    return repo.model.title.get(rec.id);
  }

  // A title is named by the people of people.toml, the file the delete writes: a problem in it refuses the save
  // ('blocked'), so no other file needs waiting for.
  // @relation(CTR-0027, scope=function)
  // @relation(CTR-0023, scope=function)
  // @relation(STO-0030, scope=function)
  async function delete_title(repo, actor, id) {
    C.need(actor, 'admin');
    await C.reread(repo);
    var m = repo.model, t = existing(m.title, id, 'title');
    var holders = m.refs.peopleOfTitle.list(t.id).map(function (p) { return m.person.get(p); });
    if (holders.length) {
      var n = holders.length;
      throw contractsError("'" + t.name + "' is held by " + n + ' ' + (n === 1 ? 'person' : 'people') + ", so it can't be deleted.", holders);
    }
    await repo.save([peopleFile(without(m.titles, t.id), m.people)]);
  }

  // The title called `text` (case and extra blanks ignored), null for blank text; refused when there is none
  // (CTR-0027). The first in the order of the titles (Lower("name")) wins, should two be the same.
  // @relation(CTR-0027, scope=function)
  function find_title(m, text) {
    var name = U.collapse(text === null || text === undefined ? '' : String(text));
    if (!name) return null;
    var found = m.titles.filter(function (t) { return C.sameName(t.name, name); })
      .sort(function (a, b) { return N.compare_lower_database(a.name, b.name) || U.compareIds(a.id, b.id); })[0];
    if (!found) throw contractsError("There is no title '" + name + "'. Add it on the Titles page first.");
    return found;
  }

  // ---- people (CTR-0008, CTR-0025, CTR-0027)

  function personLabel(p) { return J.person_label(p); }

  // The values of a person as the person form checks them, against `people` (the others as they are). Returns the
  // record, or throws with the errors of the fields. `people` may instead be a function (ref, self) -> taken.
  function checkPerson(m, people, self, fields, extra) {
    return form(function (add) {
      var ref = uniqueName(add, 'ref', text(add, 'ref', field(fields, 'ref'), { required: true, max: 30 }), people, 'ref', self,
        { empty: "The reference can't be empty.", taken: function (r) { return "There is already a person with the reference '" + r + "'."; } });
      var title = field(fields, 'title');
      if (title === '' || title === undefined) title = null;
      // the title the person has, sent back unchanged, is kept even when it is not in the folder (STO-0040)
      if (title !== null && !(typeof title === 'string' && (m.title.has(title) || (self && self.title === title)))) {
        add('title', [C.INVALID_CHOICE]);
        title = null;
      }
      return { ref: ref, name: text(add, 'name', field(fields, 'name'), { max: 200 }), title: title,
        organisation: text(add, 'organisation', field(fields, 'organisation'), { max: 100 }), role: text(add, 'role', field(fields, 'role'), { max: 100 }) };
    }, extra);
  }

  // `fields.title` is the id of a title, or empty.
  // @relation(CTR-0008, scope=function)
  // @relation(CTR-0027, scope=function)
  async function save_person(repo, actor, id, fields) {
    C.need(actor, 'editor');
    var m = repo.model, self = existing(m.person, id, 'person');
    var rec = Object.assign({}, self || { id: repo.newId() }, checkPerson(m, m.people, self, fields));
    await repo.save([peopleFile(m.titles, replace(m.people, rec))]);
    return repo.model.person.get(rec.id);
  }

  // A person who manages contracts, is a focal point of a tender or has a role in the folder (STO-0007) is not
  // deleted, nor while a contract, a tender or settings.toml (the roles) is not fully known (STO-0021, STO-0022).
  // Journal entries keep naming a deleted person, who reads as nobody (the original's SET NULL), so they hold nothing
  // back; nor does the history of moves of scopes.
  // @relation(CTR-0008, scope=function)
  // @relation(CTR-0023, scope=function)
  // @relation(STO-0021, scope=function)
  // @relation(STO-0022, scope=function)
  // @relation(STO-0030, scope=function)
  // @relation(INT-0006, scope=function)
  async function delete_person(repo, actor, id) {
    C.need(actor, 'admin');
    await C.reread(repo);
    var m = repo.model, p = existing(m.person, id, 'person'), label = personLabel(p);
    C.needReadable(repo, m, ['contract', 'tender', 'settings', 'task'], "'" + label + "'");
    // every contract the person manages, whatever its state, blocks the delete (CTR-0022)
    // @relation(CTR-0022, scope=line)
    var contracts = m.refs.contractsOfManager.list(p.id).map(function (c) { return m.contract.get(c); });
    if (contracts.length) throw contractsError("'" + label + "' is used by " + plural(contracts.length, 'contract') + ", so it can't be deleted.", contracts);
    var tenders = m.refs.tendersOfPerson.list(p.id).map(function (t) { return m.tender.get(t); })
      .sort(function (a, b) { return D.compare(J.tender_title(a), J.tender_title(b)); });
    if (tenders.length) throw contractsError("'" + label + "' is still in use elsewhere, so it can't be deleted.", tenders);
    var tasks = Array.from(new Set(m.refs.tasksOfPerson.list(p.id).concat(m.refs.tasksOfLink.list('person:' + p.id))))
      .map(function (t) { return m.task.get(t); });
    if (tasks.length) throw contractsError("'" + label + "' is assigned or linked in " + plural(tasks.length, 'task') + ", so it can't be deleted.", tasks);
    if (has(m.settings.roles, p.id)) {
      throw contractsError("'" + label + "' has the role " + m.settings.roles[p.id] + " in this folder, so it can't be deleted. Change the role in Settings first.");
    }
    await repo.save([peopleFile(m.titles, without(m.people, p.id))]);
  }

  // Set one field of several people at once, all or none (CTR-0025). `values` maps the id of a person to the new text;
  // each goes through the rules of the person form, in the order of the ids, each against the others as already
  // changed (two people can't take the same reference). A title is typed as its name. Returns the people changed.
  // @relation(CTR-0025, scope=function)
  async function set_person_field(repo, actor, name, values) {
    C.need(actor, 'editor');
    var m = repo.model;
    if (PERSON_FIELDS.indexOf(name) < 0) throw contractsError("'" + name + "' is not a field of a person.");
    var ids = values !== null && typeof values === 'object' && !Array.isArray(values) ? Object.keys(values) : [];
    if (!ids.length) throw contractsError('Nothing to change.');
    if (ids.length > MAX_BATCH) throw contractsError('At most ' + MAX_BATCH + ' people can be changed at once.');
    if (ids.some(function (id) { return !m.person.has(id); })) throw contractsError('A person no longer exists; reload the page and try again.');
    // the references in use, counted by name_key, and where each person is: linear in the people of the folder
    var people = m.people.slice(), changed = [], at = new Map(), refs = new Map();
    var count = function (ref, d) { var k = N.name_key(ref); refs.set(k, (refs.get(k) || 0) + d); };
    people.forEach(function (p, i) { at.set(p.id, i); count(p.ref, 1); });
    var taken = function (ref, self) {
      var k = N.name_key(ref);
      return (refs.get(k) || 0) - (self && N.name_key(self.ref) === k ? 1 : 0) > 0;
    };
    ids.sort(U.compareIds).forEach(function (id) {
      var person = people[at.get(id)];
      var data = { ref: person.ref, name: person.name, title: person.title || null, organisation: person.organisation, role: person.role };
      var raw = values[id] === null || values[id] === undefined ? '' : String(values[id]);
      if (name === 'title') {
        try {
          var t = find_title(m, raw);
          data.title = t ? t.id : null;
        } catch (e) {
          throw contractsError(person.ref + ': ' + e.message);
        }
      } else data[name] = raw;
      var rec;
      try {
        rec = Object.assign({}, person, checkPerson(m, taken, person, data));
      } catch (e) {
        throw contractsError(person.ref + ': ' + e.message);
      }
      count(person.ref, -1);
      count(rec.ref, 1);
      people[at.get(id)] = rec;
      changed.push(rec.id);
    });
    await repo.save([peopleFile(m.titles, people)]);
    return changed.map(function (id) { return repo.model.person.get(id); });
  }

  // ---- procedure types (TND-0002)

  function typeLabel(t) { return t.description ? t.code + ' - ' + t.description : t.code; }

  // `fields`: code, description, max_price (as typed, "1.250,50"), the whole numbers min_entities, days_go_to_ismn,
  // days_prep_to_done, days_total and months, and phase_offsets {phase: days} (TND-0007).
  // @relation(TND-0002, scope=function)
  async function save_type(repo, actor, id, fields) {
    C.need(actor, 'admin');
    var m = repo.model, self = existing(m.type, id, 'procedure type');
    var v = form(function (add) {
      var out = {
        code: uniqueName(add, 'code', text(add, 'code', field(fields, 'code'), { required: true, max: 30 }), m.types, 'code', self,
          { empty: "The code can't be empty.", taken: function (c) { return "There is already a type with the code '" + c + "'."; } }),
        description: text(add, 'description', field(fields, 'description'), { max: 200 }), max_price: null
      };
      try {
        out.max_price = MONEY.parse_euro(field(fields, 'max_price') === undefined ? null : field(fields, 'max_price'));
        if (out.max_price !== null && out.max_price < 0) { add('max_price', ["The value can't be negative."]); out.max_price = null; }
      } catch (e) {
        if (e.name !== 'MoneyError') throw e;
        add('max_price', [e.message]);
      }
      ['min_entities', 'days_go_to_ismn', 'days_prep_to_done', 'days_total', 'months'].forEach(function (k) {
        var r = C.intField(field(fields, k), { min: 0, max: SMALL });
        add(k, r.errors);
        out[k] = r.errors ? null : r.value;
      });
      var offsets = field(fields, 'phase_offsets') || {};
      out.phase_offsets = {};
      IO.PHASES.forEach(function (phase) {
        var r = C.intField(field(offsets, phase), { min: 0, max: MAX_DAYS });
        add('offset_' + phase, r.errors);
        if (!r.errors && r.value !== null) out.phase_offsets[phase] = r.value;
      });
      return out;
    });
    var rec = Object.assign({}, self || { id: repo.newId() }, v);
    await repo.save([{ kind: 'types', data: { types: replace(m.types, rec) } }]);
    return repo.model.type.get(rec.id);
  }

  // A procedure type is named by tenders.
  // @relation(TND-0002, scope=function)
  // @relation(STO-0022, scope=function)
  // @relation(STO-0030, scope=function)
  async function delete_type(repo, actor, id) {
    C.need(actor, 'admin');
    await C.reread(repo);
    var m = repo.model, t = existing(m.type, id, 'procedure type');
    C.needReadable(repo, m, ['tender'], "'" + typeLabel(t) + "'");
    var tenders = m.refs.tendersOfType.list(t.id).map(function (x) { return m.tender.get(x); });
    if (tenders.length) throw tendersError("'" + typeLabel(t) + "' is used by " + plural(tenders.length, 'tender') + ", so it can't be deleted.", tenders);
    await repo.save([{ kind: 'types', data: { types: without(m.types, t.id) } }]);
  }

  return {
    MAX_BATCH: MAX_BATCH, PERSON_FIELDS: PERSON_FIELDS,
    save_supplier: save_supplier, delete_supplier: delete_supplier, save_title: save_title, delete_title: delete_title,
    find_title: find_title, save_person: save_person, delete_person: delete_person, set_person_field: set_person_field,
    save_type: save_type, delete_type: delete_type
  };
});
