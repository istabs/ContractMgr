/*
 * The data folder in memory: the records as read by toml-io.js, indexes by id, what is derived instead of stored
 * (the scope tree, every reverse relation, the journal of each tender) and the rules that involve several fields or
 * several records. Nothing here changes a record; a broken rule or a missing reference is reported as a warning and
 * the record is kept as written, so that nothing is lost when it is saved again.
 */
// @relation(STO-0013, scope=file)
// @relation(STO-0014, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('./util.js') : root.CM.util, node ? require('./toml-io.js') : root.CM.tomlIo,
    node ? require('./domain/names.js') : root.CM.names, node ? require('./domain/days.js') : root.CM.days,
    node ? require('./domain/sync.js') : root.CM.sync);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).model = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, IO, N, D, S) {
  'use strict';

  var GENERATED_NUMBER = /^ctr-(\p{Nd}{4})-(\p{Nd}+)$/iu; // CTR-0010; Python's \d: the decimal digits of any script
  var PERIOD = /^(\d{4})(?:-(?:Q([1-4])|M(0?[1-9]|1[0-2])))?(-e)?$/i; // CTR-0012, as contracts/execution.py KEY
  var SCOPE_YEARS = [1990, 2100]; // SCP-0013
  var CONTRACT_STATES = ['active', 'planned', 'archived'];
  var MAX_DEPTH = 32; // levels of scopes; real trees have a handful
  // a link or a picture of a note that still points at the ContractMgr server (/t/<slug>/...): nothing answers it here
  var SERVER_ADDRESS = /\b(?:href|src)\s*=\s*["']?\/t\//i;

  function emptySettings() { return { organisation: '', time_zone: '', counters: Object.create(null), roles: Object.create(null) }; }

  function multi() {
    var map = new Map();
    map.add = function (k, v) { if (!map.has(k)) map.set(k, []); map.get(k).push(v); };
    map.list = function (k) { return map.get(k) || []; };
    return map;
  }

  // The model of the files read by toml-io.parseFile (any order). Files that could not be read are skipped; their
  // problems are kept.
  function build(files) {
    var m = {
      settings: emptySettings(), scopes: [], moves: [], suppliers: [], titles: [], people: [], types: [], highlights: [],
      contracts: [], tenders: [], images: [], problems: [], blocked: new Set(),
      unread: new Set() // files left out whole: what they refer to is not known
    };
    var where = {}; // id of a record -> its file, for the messages
    var syncData = null; // wabs-sync.toml as read

    files.slice().sort(function (a, b) { return a.path < b.path ? -1 : a.path > b.path ? 1 : 0; }).forEach(function (file) {
      file.problems.forEach(function (p) { m.problems.push(p); });
      if (file.blocked) m.blocked.add(file.path);
      if (file.kind === 'image') { m.images.push({ id: file.id, ext: file.ext, path: file.path }); return; }
      var d = file.data;
      if (!d) { m.unread.add(file.path); return; }
      switch (file.kind) {
        case 'settings': m.settings = { organisation: d.organisation, time_zone: d.time_zone, counters: d.counters, roles: d.roles }; break;
        case 'scopes': m.scopes = d.scopes; break;
        case 'history': m.moves = d.moves; break;
        case 'suppliers': m.suppliers = d.suppliers; break;
        case 'people': m.titles = d.titles; m.people = d.people; break;
        case 'types': m.types = d.types; break;
        case 'highlights': m.highlights = d.highlights; break;
        case 'contract': m.contracts.push(d); where['contract ' + d.id] = file.path; break;
        case 'tender': m.tenders.push(d); where['tender ' + d.id] = file.path; break;
        case 'sync': syncData = d; break;
      }
    });

    function warn(file, at, message) { m.problems.push({ level: 'warning', file: file, where: at, message: message }); }
    function fileOf(kind, rec) { return where[kind + ' ' + rec.id] || IO.pathOf(kind, rec.id); }

    var index = function (list) { var map = new Map(); list.forEach(function (r) { map.set(r.id, r); }); return map; };
    m.scope = index(m.scopes); m.supplier = index(m.suppliers); m.title = index(m.titles); m.person = index(m.people);
    m.type = index(m.types); m.contract = index(m.contracts); m.tender = index(m.tenders); m.image = index(m.images);

    m.timeZone = timeZone(m.settings, warn);
    deriveTree(m, warn);
    deriveRefs(m, warn, fileOf);
    checkLookups(m, warn);
    checkContracts(m, warn, fileOf);
    checkTenders(m, warn, fileOf);
    deriveSync(m, syncData, warn, fileOf);
    return m;
  }

  /* --------------------------------- the scope tree --------------------------------- */

  // For each scope: its ancestors from the top, the ids path "/3/17/42/" (as the original's `path`), the names path
  // "/DGA/Apps/Adobe" (SCP-0001), depth and children. Only `parent` is stored. A parent that does not exist, a cycle of
  // parents, or a scope more than MAX_DEPTH levels deep is reported and the scope is shown at the top level.
  // @relation(SCP-0001, scope=function)
  // @relation(STO-0014, scope=function)
  function deriveTree(m, warn) {
    var r = scopeTree(m.scopes);
    m.scopes.forEach(function (s) {
      if (s.parent && !m.scope.has(s.parent)) warn('scopes.toml', 'scopes[id ' + s.id + '].parent', 'names scope ' + s.parent + ', which does not exist');
    });
    // a scope that names itself is said apart from a cycle of several
    var self = r.inCycle.filter(function (id) { return m.scope.get(id).parent === id; });
    var others = r.inCycle.filter(function (id) { return m.scope.get(id).parent !== id; });
    if (others.length) warn('scopes.toml', 'parent', 'scopes ' + others.join(', ') + ' are each other\'s parents; they are shown at the top level');
    if (self.length === 1) warn('scopes.toml', 'parent', 'scope ' + self[0] + ' is its own parent; it is shown at the top level');
    if (self.length > 1) warn('scopes.toml', 'parent', 'scopes ' + self.join(', ') + ' are each their own parent; they are shown at the top level');
    if (r.tooDeep.length) warn('scopes.toml', 'parent', r.tooDeep.length + ' scopes are more than ' + MAX_DEPTH + ' levels deep (' +
      r.tooDeep.slice(0, 3).join(', ') + (r.tooDeep.length > 3 ? ', ...' : '') + '); they are shown at the top level');
    m.tree = r.tree;
  }

  // The tree of `scopes` as the reader derives it: {tree: id -> {ancestors, depth, children, isLeaf, inCycle, path,
  // namePath}, inCycle: [ids], tooDeep: [ids]} (ids sorted). tooDeep: the scopes that would be at depth MAX_DEPTH (the
  // first level past the deepest) and are put at the top level instead; what is under one is placed under it again.
  // The services use it to refuse a tree the reader would cut (SCP-0016).
  // Linear: every scope is walked once (a hostile file of chained scopes must not hang the page; security review).
  // @relation(SCP-0001, scope=function)
  // @relation(SCP-0016, scope=function)
  function scopeTree(scopes) {
    var byId = new Map(), tree = new Map(), inCycle = new Set(), tooDeep = [];
    scopes.forEach(function (s) { byId.set(s.id, s); });
    scopes.forEach(function (s) {
      if (tree.has(s.id)) return;
      // walk up to a scope already placed, the top, a missing parent or a cycle
      var chain = [], onChain = new Set(), cur = s, above = null;
      for (;;) {
        chain.push(cur);
        onChain.add(cur.id);
        var parent = cur.parent ? byId.get(cur.parent) : null;
        if (!parent) break;
        if (tree.has(parent.id)) { above = parent.id; break; }
        if (onChain.has(parent.id)) {
          for (var i = chain.indexOf(parent); i < chain.length; i++) inCycle.add(chain[i].id);
          break;
        }
        cur = parent;
      }
      // place them from the top down
      for (var k = chain.length - 1; k >= 0; k--) {
        var x = chain[k], parentId = inCycle.has(x.id) ? null : k === chain.length - 1 ? above : chain[k + 1].id;
        var up = parentId ? tree.get(parentId) : null;
        if (up && up.depth + 1 >= MAX_DEPTH) { tooDeep.push(x.id); up = null; parentId = null; }
        tree.set(x.id, {
          ancestors: up ? up.ancestors.concat([parentId]) : [], depth: up ? up.depth + 1 : 0, children: [], inCycle: inCycle.has(x.id),
          path: (up ? up.path : '/') + x.id + '/', namePath: (up ? up.namePath : '') + '/' + x.name
        });
      }
    });
    scopes.forEach(function (s) {
      var n = tree.get(s.id);
      if (n.ancestors.length) tree.get(n.ancestors[n.ancestors.length - 1]).children.push(s.id);
    });
    tree.forEach(function (n) { n.children.sort(U.compareIds); n.isLeaf = n.children.length === 0; });
    return { tree: tree, inCycle: Array.from(inCycle).sort(U.compareIds), tooDeep: tooDeep.sort(U.compareIds) };
  }

  // The zone of "today" and of the day of a moment (the original computes them in Europe/Lisbon): the browser's own
  // zone could give two people different days (Gate A).
  // @relation(STO-0016, scope=function)
  function timeZone(settings, warn) {
    var zone = settings.time_zone;
    if (!zone) return IO.DEFAULT_TIME_ZONE;
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
      return zone;
    } catch (e) {
      warn('settings.toml', 'time_zone', 'is not a time zone (such as Europe/Lisbon); ' + IO.DEFAULT_TIME_ZONE + ' is used');
      return IO.DEFAULT_TIME_ZONE;
    }
  }

  // Links and pictures of notes are addresses of this application (#/contracts/12, images/12.png); one that still
  // points at the ContractMgr server is reported, to be converted (Gate A).
  function checkBody(e, file, warn) {
    if (SERVER_ADDRESS.test(e.body)) warn(file, 'journal[id ' + e.id + '].body', 'points at an address of the ContractMgr server (/t/...); it opens nothing here');
  }

  /* --------------------------------- reverse relations --------------------------------- */

  // Every relation is stored on one side (STO-0013); the other side is derived here. A reference to something that
  // does not exist is reported and left out of the derived lists. Journal authors and todo owners may name a person
  // that was deleted (the database's SET NULL): they are read as nobody, without a warning.
  function deriveRefs(m, warn, fileOf) {
    var r = m.refs = {
      contractsOfScope: multi(), tendersOfScope: multi(), contractsOfSupplier: multi(), contractsOfManager: multi(),
      tendersOfPerson: multi(), peopleOfTitle: multi(), tendersOfType: multi(), contractsOfTender: multi(),
      inheritedBy: multi(), lots: multi(), journalOfTender: multi(), tendersOfEntry: new Map()
    };
    function ref(kind, id, target, file, at) {
      if (!id) return false;
      if (m[target].has(id)) return true;
      warn(file, at, 'names ' + target + ' ' + id + ', which does not exist');
      return false;
    }
    m.people.forEach(function (p) {
      if (ref('person', p.title, 'title', 'people.toml', 'people[id ' + p.id + '].title')) r.peopleOfTitle.add(p.title, p.id);
    });
    m.contracts.forEach(function (c) {
      var file = fileOf('contract', c);
      if (ref('contract', c.scope, 'scope', file, 'scope')) r.contractsOfScope.add(c.scope, c.id);
      if (ref('contract', c.supplier, 'supplier', file, 'supplier')) r.contractsOfSupplier.add(c.supplier, c.id);
      if (ref('contract', c.manager, 'person', file, 'manager')) r.contractsOfManager.add(c.manager, c.id);
      if (ref('contract', c.tender, 'tender', file, 'tender')) r.contractsOfTender.add(c.tender, c.id);
      c.inherits.forEach(function (id) {
        if (id === c.id) warn(file, 'inherits', 'a contract can\'t inherit from itself');
        else if (ref('contract', id, 'contract', file, 'inherits')) r.inheritedBy.add(id, c.id);
      });
    });
    var pairs = new Set();
    m.tenders.forEach(function (t) {
      var file = fileOf('tender', t);
      if (ref('tender', t.scope, 'scope', file, 'scope')) r.tendersOfScope.add(t.scope, t.id);
      if (ref('tender', t.tender_type, 'type', file, 'tender_type')) r.tendersOfType.add(t.tender_type, t.id);
      var focal = [];
      ['focal_np', 'focal_nac', 'focal_umc'].forEach(function (f) {
        if (ref('tender', t[f], 'person', file, f) && focal.indexOf(t[f]) < 0) focal.push(t[f]);
      });
      focal.forEach(function (p) { r.tendersOfPerson.add(p, t.id); }); // a tender counted once per person (CTR-0026)
      // lots are symmetrical: a pair may be stored in either file
      t.lots.forEach(function (id) {
        if (id === t.id) { warn(file, 'lots', 'a tender can\'t be a lot of itself'); return; }
        if (!ref('tender', id, 'tender', file, 'lots')) return;
        var key = U.compareIds(t.id, id) < 0 ? t.id + ' ' + id : id + ' ' + t.id;
        if (pairs.has(key)) return;
        pairs.add(key);
        r.lots.add(t.id, id);
        r.lots.add(id, t.id);
      });
    });
    // a tender journal entry is stored once, in the file of its first tender, with the others in `also` (TND-0013)
    m.tenders.forEach(function (t) {
      var file = fileOf('tender', t);
      t.journal.forEach(function (e) {
        var at = 'journal[id ' + e.id + ']';
        if (r.tendersOfEntry.has(e.id)) {
          warn(file, at, 'is also in ' + fileOf('tender', m.tender.get(r.tendersOfEntry.get(e.id)[0])) + '; the copy in this file is ignored');
          return;
        }
        var tenders = [t.id];
        e.also.forEach(function (id) {
          if (id === t.id) warn(file, at + '.also', 'names the tender of this file');
          else if (ref('tender', id, 'tender', file, at + '.also')) tenders.push(id);
        });
        r.tendersOfEntry.set(e.id, tenders);
        tenders.forEach(function (id) { r.journalOfTender.add(id, { tender: t.id, entry: e }); });
      });
    });
    // a pair stored in both files counts once
    r.lots.forEach(function (list, k) { r.lots.set(k, Array.from(new Set(list)).sort(U.compareIds)); });
  }

  /* --------------------------------- rules --------------------------------- */

  // Names that must be unique, compared as the services compare them (names.name_key: composed Unicode, blanks
  // collapsed, PostgreSQL's upper()) (CTR-0008, CTR-0027, TND-0002, SCP-0012).
  // @relation(CTR-0008, scope=function)
  // @relation(CTR-0027, scope=function)
  // @relation(TND-0002, scope=function)
  // @relation(SCP-0012, scope=function)
  var SINGULAR = { suppliers: 'supplier', titles: 'title', people: 'person', types: 'type', scopes: 'scope' };
  function unique(list, field, file, array, what, warn, group) {
    var seen = new Map();
    list.forEach(function (rec) {
      var k = (group ? group(rec) + '\u0000' : '') + N.name_key(rec[field]);
      if (!U.collapse(rec[field])) return; // blank: reported by the field's own rule
      if (seen.has(k)) warn(file, array + '[id ' + rec.id + '].' + field, 'is the same as that of ' + SINGULAR[array] + ' ' + seen.get(k) + what);
      else seen.set(k, rec.id);
    });
  }

  function checkLookups(m, warn) {
    unique(m.suppliers, 'name', 'suppliers.toml', 'suppliers', '', warn);
    unique(m.titles, 'name', 'people.toml', 'titles', '', warn);
    unique(m.people, 'ref', 'people.toml', 'people', '', warn);
    unique(m.types, 'code', 'tender-types.toml', 'types', '', warn);
    // sibling scopes have different names (SCP-0012); the top level counts as one parent
    unique(m.scopes, 'name', 'scopes.toml', 'scopes', ' under the same parent', warn, function (s) { return s.parent || ''; });
    // @relation(SCP-0013, scope=line)
    m.scopes.forEach(function (s) {
      var at = 'scopes[id ' + s.id + ']';
      [['started', s.started], ['ended', s.ended]].forEach(function (d) {
        var year = d[1] ? +d[1].slice(0, 4) : null;
        if (year !== null && (year < SCOPE_YEARS[0] || year > SCOPE_YEARS[1])) warn('scopes.toml', at + '.' + d[0], 'is not between ' + SCOPE_YEARS.join(' and '));
      });
      if (s.started && s.ended && s.ended < s.started) warn('scopes.toml', at + '.ended', 'is before the start');
    });
    Object.keys(m.settings.roles).forEach(function (id) {
      if (!m.person.has(id)) warn('settings.toml', 'roles.' + id, 'names person ' + id + ', which does not exist');
    });
  }

  function isGenerated(number) { return GENERATED_NUMBER.test(U.collapse(number)); }
  // The year and the sequence of a generated number ({year, seq}, whole numbers), or null (CTR-0010).
  function generated(number) {
    var g = GENERATED_NUMBER.exec(U.collapse(number));
    return g ? { year: D.digits(g[1]), seq: D.digits(g[2]) } : null;
  }
  var yearKey = function (year) { return String(year).padStart(4, '0'); }; // the key of [counters]

  // The state of a contract (CTR-0002): archived wins over planned; planned is a generated number or none.
  // @relation(CTR-0002, scope=function)
  function contractState(c) {
    if (c.archived) return 'archived';
    return !U.collapse(c.number) || isGenerated(c.number) ? 'planned' : 'active';
  }

  // @relation(CTR-0004, scope=function)
  // @relation(CTR-0010, scope=function)
  // @relation(CTR-0012, scope=function)
  // @relation(CTR-0018, scope=function)
  // @relation(JTD-0002, scope=function)
  function checkContracts(m, warn, fileOf) {
    var numbers = new Map();
    m.contracts.forEach(function (c) {
      var file = fileOf('contract', c);
      [['starts_on', 'ends_on', 'contractual'], ['real_starts_on', 'real_ends_on', 'real']].forEach(function (p) {
        if (c[p[0]] && c[p[1]] && c[p[1]] < c[p[0]]) warn(file, p[1], 'the ' + p[2] + ' end is before the ' + p[2] + ' start');
      });
      if (c.scope && m.tree.has(c.scope) && !m.tree.get(c.scope).isLeaf) warn(file, 'scope', 'is a scope with sub-scopes');
      // a generated number is used by one contract only, and the counter of its year is past it
      var g = generated(c.number);
      if (g) {
        var k = N.upper(U.collapse(c.number)); // iexact
        if (numbers.has(k)) warn(file, 'number', 'is also the number of contract ' + numbers.get(k));
        else numbers.set(k, c.id);
        var last = m.settings.counters[yearKey(g.year)];
        if (!(last >= g.seq)) warn('settings.toml', 'counters.' + yearKey(g.year), 'is ' + (last === undefined ? 'missing' : last) +
          ', but contract ' + c.id + ' has the number ' + U.collapse(c.number) + ', which could be given again');
      }
      var keys = new Map();
      c.charges.forEach(function (ch) {
        var at = 'charges[key ' + ch.key + ']';
        if (!PERIOD.test(ch.key.trim())) warn(file, at, 'is not a period (YYYY, YYYY-Qn or YYYY-Mnn, with -e for effort)');
        var k = ch.key.trim().toUpperCase();
        if (keys.has(k)) warn(file, at, 'is the same period as ' + keys.get(k));
        else keys.set(k, ch.key);
      });
      c.journal.forEach(function (e) {
        checkEntry(e, file, warn);
        checkBody(e, file, warn);
        if (!U.collapse(e.description)) warn(file, 'journal[id ' + e.id + '].description', 'is blank');
      });
      checkEvents(c.events, file, CONTRACT_STATES, warn);
    });
    uniqueIds(m.contracts, 'journal', 'contract', fileOf, warn);
    uniqueIds(m.contracts, 'events', 'contract', fileOf, warn);
  }

  // A note has no owner, due date or completion (JTD-0002, JTD-0003).
  function checkEntry(e, file, warn) {
    if (e.kind === 'note' && (e.owner || e.due || e.done_at)) warn(file, 'journal[id ' + e.id + ']', 'is a note with an owner, a due date or a completion; only a todo has them');
  }

  function checkEvents(events, file, states, warn) {
    events.forEach(function (ev) {
      ['from_state', 'to_state'].forEach(function (f) {
        if (ev[f] && states.indexOf(ev[f]) < 0) warn(file, 'events[id ' + ev.id + '].' + f, 'is not a state: ' + ev[f]);
      });
    });
  }

  // Entries and events are found by id in the whole folder (to edit one, or complete a todo): ids are unique among
  // the contracts, and among the tenders. A tender journal entry seen twice is reported in deriveRefs.
  function uniqueIds(records, array, kind, fileOf, warn) {
    var seen = new Map();
    records.forEach(function (rec) {
      rec[array].forEach(function (x) {
        if (seen.has(x.id) && seen.get(x.id) !== rec.id) warn(fileOf(kind, rec), array + '[id ' + x.id + ']', 'has the same id as one of ' + kind + ' ' + seen.get(x.id));
        else seen.set(x.id, rec.id);
      });
    });
  }

  // @relation(TND-0009, scope=function)
  function checkTenders(m, warn, fileOf) {
    m.tenders.forEach(function (t) {
      var file = fileOf('tender', t);
      if (t.scope && m.tree.has(t.scope) && !m.tree.get(t.scope).isLeaf) warn(file, 'scope', 'is a scope with sub-scopes');
      t.journal.forEach(function (e) { checkEntry(e, file, warn); checkBody(e, file, warn); });
      checkEvents(t.events, file, IO.STATES, warn); // archiving writes no states (TND-0019)
    });
    uniqueIds(m.tenders, 'events', 'tender', fileOf, warn);
  }

  /* --------------------------------- the sync with WABS --------------------------------- */

  // m.sync: the bindings of wabs-sync.toml as the adapter uses them ({present, unread, url, byWorkflow}, domain/sync.js),
  // with what is left out of them reported; and the sync fields of each tender checked (SYN-0001, SYN-0002, SYN-0004).
  // @relation(SYN-0001, scope=function)
  // @relation(SYN-0002, scope=function)
  // @relation(SYN-0004, scope=function)
  function deriveSync(m, data, warn, fileOf) {
    var path = IO.pathOf('sync');
    m.sync = S.bindings(data, function (at, message) { warn(path, at, message); });
    m.sync.unread = m.unread.has(path);
    m.tenders.forEach(function (t) {
      var file = fileOf('tender', t);
      ['sync_workflow', 'sync_instance'].forEach(function (k) {
        if (t[k] && !S.isName(t[k])) warn(file, k, 'is not a WABS id (letters, digits, ".", "_" and "-", at most 200, not starting with a dot or a hyphen); the tender can\'t be synced');
        else if (t.sync && !t[k]) warn(file, k, 'is missing: the tender is marked for sync');
      });
      Object.keys(t.synced).forEach(function (k) {
        if (/^phases\.[a-z]+\.real_on$/.test(k) && t.synced[k] && !U.isDate(t.synced[k])) warn(file, 'synced.' + k, 'is not a day YYYY-MM-DD');
      });
    });
  }

  return {
    build: build, scopeTree: scopeTree, contractState: contractState, isGenerated: isGenerated, generated: generated, yearKey: yearKey, emptySettings: emptySettings,
    GENERATED_NUMBER: GENERATED_NUMBER, PERIOD: PERIOD, MAX_DEPTH: MAX_DEPTH
  };
});
