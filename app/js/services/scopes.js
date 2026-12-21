/*
 * The scope tree (scopes/services.py of the original, with its names): create, rename, dates, move (one or several,
 * all or none), undo the moves of a person, delete an empty scope; and the tree in order for the pages.
 *
 * Every function that changes something takes the repository and the person acting (common.js) and writes through
 * repo.save; it reads repo.model as it is at the call (the original's _fresh) and never changes it. A move writes
 * scopes.toml and then scopes-history.toml: if the second write fails the move is made but can't be undone, which a
 * later undo would also find out (Data Format, "Actions that write two files").
 */
// @relation(SCP-0001, scope=file)
// @relation(SCP-0002, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../util.js') : root.CM.util, node ? require('../domain/names.js') : root.CM.names,
    node ? require('../domain/days.js') : root.CM.days, node ? require('./common.js') : root.CM.services.common,
    node ? require('../model.js') : root.CM.model);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).services = root.CM.services || {}).scopes = api;
})(typeof self !== 'undefined' ? self : globalThis, function (U, N, D, C, M) {
  'use strict';

  var MAX_NAME = 200;
  var MIN_YEAR = 1990, MAX_YEAR = 2100; // SCP-0013
  var MAX_UNDO = 50; // SCP-0010

  function error(message, name) { return C.ServiceError(message, { name: name || 'ScopeError' }); }

  // ---- helpers

  function cleanName(name) {
    name = C.cleanName(name);
    if (!name) throw error("The name can't be empty.");
    if (U.charLength(name) > MAX_NAME) throw error("The name can't be longer than " + MAX_NAME + ' characters.');
    return name;
  }

  // The scope as it is now; a scope deleted meanwhile (or an id that is none) is refused.
  function fresh(m, id) {
    var s = typeof id === 'string' ? m.scope.get(id) : undefined;
    if (!s) throw error('That scope no longer exists.');
    return s;
  }

  var parentOf = function (s) { return s.parent || null; };

  // Sibling names are unique, ignoring case (SCP-0012); `scopes` is the tree as it would be.
  function ensureNameFree(scopes, parentId, name, excludeId) {
    var clash = scopes.some(function (s) { return parentOf(s) === parentId && s.id !== excludeId && C.sameName(s.name, name); });
    if (clash) throw error("There is already a scope called '" + name + "' there.");
  }

  // Would `scopeId` end up inside itself under `parentId`? The parents as stored are followed (a cycle written by
  // hand is not followed for ever).
  function isInside(m, parentId, scopeId) {
    var seen = new Set();
    for (var cur = parentId; cur && !seen.has(cur); cur = (m.scope.get(cur) || {}).parent) {
      if (cur === scopeId) return true;
      seen.add(cur);
    }
    return false;
  }

  // The tree holds model.MAX_DEPTH levels; a scope deeper is shown at the top level by the reader (SCP-0016). The first
  // scope (in the order of the file) that `scopes`, the tree as it would be, puts below the deepest level and the tree
  // as it is does not, or null: a tree written by hand already too deep does not stop other changes.
  // @relation(SCP-0016, scope=function)
  var TOO_DEEP = "A scope can't be more than " + M.MAX_DEPTH + ' levels deep: ';
  function tooDeep(m, scopes) {
    var before = new Set(M.scopeTree(m.scopes).tooDeep);
    var after = new Set(M.scopeTree(scopes).tooDeep.filter(function (id) { return !before.has(id); }));
    return scopes.filter(function (s) { return after.has(s.id); })[0] || null;
  }

  function withScopes(m, change) {
    return m.scopes.map(function (s) { return change(s) || s; });
  }
  function scopesFile(scopes) { return { kind: 'scopes', data: { scopes: scopes } }; }
  function historyFile(moves) { return { kind: 'history', data: { moves: moves } }; }

  // ---- changes

  // @relation(SCP-0002, scope=function)
  // @relation(SCP-0012, scope=function)
  // @relation(SCP-0016, scope=function)
  async function create_scope(repo, actor, fields) {
    C.need(actor, 'admin');
    var m = repo.model, name = cleanName(fields && fields.name);
    var parent = fields && fields.parent ? fresh(m, fields.parent) : null;
    ensureNameFree(m.scopes, parent ? parent.id : null, name, null);
    var scope = { id: repo.newId(), name: name, parent: parent ? parent.id : null, started: null, ended: null, created_at: repo.instant() };
    var scopes = m.scopes.concat([scope]);
    if (parent && tooDeep(m, scopes)) throw error(TOO_DEEP + quote(parent) + ' is at the deepest level.');
    await repo.save([scopesFile(scopes)]);
    return repo.model.scope.get(scope.id);
  }

  // @relation(SCP-0002, scope=function)
  // @relation(SCP-0012, scope=function)
  async function rename_scope(repo, actor, id, newName) {
    C.need(actor, 'admin');
    var m = repo.model, scope = fresh(m, id);
    newName = cleanName(newName);
    if (newName === scope.name) return scope;
    ensureNameFree(m.scopes, parentOf(scope), newName, scope.id);
    await repo.save([scopesFile(withScopes(m, function (s) { return s.id === scope.id ? Object.assign({}, s, { name: newName }) : null; }))]);
    return repo.model.scope.get(scope.id);
  }

  // When the scope started and ended: days YYYY-MM-DD, or null for unknown (SCP-0013).
  // @relation(SCP-0013, scope=function)
  async function set_scope_dates(repo, actor, id, started, ended) {
    C.need(actor, 'admin');
    var m = repo.model, scope = fresh(m, id);
    var days = [['start', started], ['end', ended]].map(function (d) {
      if (d[1] === null || d[1] === undefined || d[1] === '') return null;
      if (typeof d[1] !== 'string' || !U.isDate(d[1])) throw error('The ' + d[0] + ' date must be written like 2026-01-31.');
      return d[1];
    });
    [['start', days[0]], ['end', days[1]]].forEach(function (d) {
      var year = d[1] === null ? null : +d[1].slice(0, 4);
      if (year !== null && !(MIN_YEAR <= year && year <= MAX_YEAR)) throw error('The ' + d[0] + ' date must be between ' + MIN_YEAR + ' and ' + MAX_YEAR + '.');
    });
    if (days[0] && days[1] && days[1] < days[0]) throw error("The end can't be before the start.");
    if ((scope.started || null) === days[0] && (scope.ended || null) === days[1]) return scope;
    await repo.save([scopesFile(withScopes(m, function (s) { return s.id === scope.id ? Object.assign({}, s, { started: days[0], ended: days[1] }) : null; }))]);
    return repo.model.scope.get(scope.id);
  }

  // The selected scopes that have no selected ancestor: they carry the others along.
  function topMost(m, scopes) {
    var ids = new Set(scopes.map(function (s) { return s.id; }));
    return scopes.filter(function (s) {
      return !(m.tree.get(s.id).ancestors.some(function (a) { return ids.has(a); }) || isInsideSelected(m, s, ids));
    });
  }
  // a scope whose stored parents lead to another selected one (when the derived tree put it at the top level)
  function isInsideSelected(m, s, ids) {
    var seen = new Set([s.id]);
    for (var cur = s.parent; cur && !seen.has(cur); cur = (m.scope.get(cur) || {}).parent) {
      if (ids.has(cur)) return true;
      seen.add(cur);
    }
    return false;
  }

  var quote = function (s) { return "'" + s.name + "'"; };
  var MAX_SUMMARY = 300; // the field of the history file (the original's column: it fails on a longer one)
  function moveSummary(moved, parent) {
    var what = moved.length === 1 ? quote(moved[0]) : moved.length + ' scopes';
    var text = 'moved ' + what + ' ' + (parent ? 'into ' + quote(parent) : 'to the top level');
    var chars = Array.from(text);
    return chars.length > MAX_SUMMARY ? chars.slice(0, MAX_SUMMARY - 1).join('') + '…' : text;
  }

  // The moves of a person, newest first (the original's -pk: ids sort in the order they were made).
  function movesOf(m, person) {
    return m.moves.filter(function (b) { return person && b.by === person; }).sort(function (a, b) { return U.compareIds(b.id, a.id); });
  }

  // Move several scopes, each with its sub-scopes, under `parentId` (null: the top level), as one operation: every
  // one moves or none does (SCP-0009). A scope whose ancestor is also selected moves with it; one already there
  // stays. With a person acting, the move is recorded so that undo_last_move can revert it (SCP-0010); the history
  // of each person keeps their latest MAX_UNDO moves. Returns the scopes that moved (maybe none).
  // @relation(SCP-0009, scope=function)
  // @relation(SCP-0010, scope=function)
  // @relation(SCP-0016, scope=function)
  // @relation(STO-0020, scope=function)
  async function move_scopes(repo, actor, ids, parentId) {
    C.need(actor, 'admin');
    var m = repo.model, chosen = new Map();
    (ids || []).forEach(function (id) { var s = fresh(m, id); if (!chosen.has(s.id)) chosen.set(s.id, s); });
    if (!chosen.size) throw error('Select at least one scope to move.');
    var parent = parentId ? fresh(m, parentId) : null, destination = parent ? parent.id : null;

    var selected = topMost(m, Array.from(chosen.values()));
    selected.forEach(function (s) {
      if (destination && isInside(m, destination, s.id)) throw error("A scope can't be moved into itself or into one of its own sub-scopes.");
    });
    var toMove = selected.filter(function (s) { return parentOf(s) !== destination; });
    if (!toMove.length) return [];

    var seen = new Map();
    toMove.forEach(function (s) {
      var key = N.casefold(C.cleanName(s.name)); // a name written by hand may be decomposed
      if (seen.has(key)) throw error("'" + seen.get(key).name + "' and '" + s.name + "' would have the same name under the destination.");
      seen.set(key, s);
      ensureNameFree(m.scopes, destination, s.name, s.id);
    });

    var moving = new Set(toMove.map(function (s) { return s.id; }));
    var scopes = withScopes(m, function (s) { return moving.has(s.id) ? Object.assign({}, s, { parent: destination }) : null; });
    var deep = tooDeep(m, scopes); // the deepest scope carried along, which may be far below the one moved
    if (deep) throw error(TOO_DEEP + quote(deep) + ' would be below the deepest level.');
    var changes = [scopesFile(scopes)];
    if (actor.person) {
      var batch = {
        id: repo.newId(), by: actor.person, summary: moveSummary(toMove, parent), created_at: repo.instant(), undone_at: null,
        entries: toMove.map(function (s) { return { scope: s.id, name: s.name, from: parentOf(s), to: destination }; })
      };
      var old = new Set(movesOf(m, actor.person).slice(MAX_UNDO - 1).map(function (b) { return b.id; }));
      changes.push(historyFile(m.moves.filter(function (b) { return !old.has(b.id); }).concat([batch])));
    }
    await repo.save(changes);
    return toMove.map(function (s) { return repo.model.scope.get(s.id); });
  }

  // One scope (with its sub-scopes) under `parentId`, null for the top level; the scope as it is after.
  async function move_scope(repo, actor, id, parentId) {
    var moved = await move_scopes(repo, actor, [id], parentId);
    return moved.length ? moved[0] : fresh(repo.model, id);
  }

  // The move undo_last_move would revert for `person`, or null.
  // @relation(SCP-0010, scope=function)
  function next_undo(m, person) {
    return movesOf(m, person).filter(function (b) { return !b.undone_at; })[0] || null;
  }

  // Revert the most recent move of the person acting that is not undone yet (SCP-0010); returns its summary. All or
  // nothing. When the tree has changed since (a scope deleted or moved elsewhere, the previous parent gone) the move
  // can no longer be undone and is dropped from the history, so that the one before it can be reached. A name taken
  // meanwhile at the previous place is a conflict the person can fix, so the move is kept; so is a place that has
  // become so deep that the scopes put back would be below the deepest level (SCP-0016).
  // @relation(SCP-0010, scope=function)
  // @relation(SCP-0016, scope=function)
  async function undo_last_move(repo, actor) {
    C.need(actor, 'admin');
    var m = repo.model, batch = next_undo(m, actor.person);
    if (!batch) throw error('There is nothing to undo.', 'NothingToUndo');

    var plan = [], stale = null;
    batch.entries.slice().reverse().some(function (entry) {
      var scope = m.scope.get(entry.scope);
      if (!scope) { stale = "'" + entry.name + "' no longer exists"; return true; }
      if (parentOf(scope) !== (entry.to || null)) { stale = "'" + entry.name + "' has been moved elsewhere since"; return true; }
      if (entry.from && !m.scope.has(entry.from)) { stale = "the place '" + entry.name + "' came from no longer exists"; return true; }
      plan.push({ scope: scope, parent: entry.from || null });
      return false;
    });
    var back = new Map(plan.map(function (p) { return [p.scope.id, p.parent]; }));
    var scopes = withScopes(m, function (s) { return back.has(s.id) ? Object.assign({}, s, { parent: back.get(s.id) }) : null; });
    if (!stale) {
      // the old place may have been moved inside the scope since (or a history written by hand names the scope
      // itself): putting it back would make a cycle of parents
      var parentIn = new Map(scopes.map(function (s) { return [s.id, parentOf(s)]; }));
      plan.some(function (p) {
        var seen = new Set();
        for (var cur = p.parent; cur && !seen.has(cur); cur = parentIn.get(cur)) {
          if (cur === p.scope.id) {
            stale = p.parent === p.scope.id ? "'" + p.scope.name + "' would be inside itself"
              : "'" + m.scope.get(p.parent).name + "' is now inside '" + p.scope.name + "'";
            return true;
          }
          seen.add(cur);
        }
        return false;
      });
    }
    if (stale) {
      await repo.save([historyFile(m.moves.filter(function (b) { return b.id !== batch.id; }))]);
      throw error("Can't undo (" + batch.summary + '): ' + stale + '. It was removed from the history.', 'UndoImpossible');
    }
    plan.forEach(function (p) { ensureNameFree(scopes, p.parent, p.scope.name, p.scope.id); });
    var deep = tooDeep(m, scopes);
    if (deep) throw error("Can't undo (" + batch.summary + '): ' + TOO_DEEP + quote(deep) + ' would be below the deepest level.');
    var now = repo.instant();
    await repo.save([scopesFile(scopes), historyFile(m.moves.map(function (b) { return b.id === batch.id ? Object.assign({}, b, { undone_at: now }) : b; }))]);
    return batch.summary;
  }

  // What still uses the scope, as [[label, count]]: the contracts and the tenders in it. Sub-scopes are not counted
  // here; the history of moves does not count (its scopes may be deleted).
  function blocking_references(m, id) {
    return [['contracts', m.refs.contractsOfScope.list(id).length], ['tenders', m.refs.tendersOfScope.list(id).length]]
      .filter(function (r) { return r[1] > 0; });
  }

  // Delete a scope only when it is empty: no sub-scopes, and nothing refers to it: contracts and tenders name it (the
  // history of moves does not count); its sub-scopes are in scopes.toml, the file the delete writes. Decided on the
  // folder as it is now (STO-0030), and not while a contract or tender file is not fully known (STO-0022).
  // @relation(SCP-0002, scope=function)
  // @relation(STO-0022, scope=function)
  // @relation(STO-0030, scope=function)
  // @relation(CTR-0007, scope=function)
  async function delete_scope(repo, actor, id) {
    C.need(actor, 'admin');
    await C.reread(repo);
    var m = repo.model, scope = fresh(m, id);
    C.needReadable(repo, m, ['contract', 'tender'], "'" + scope.name + "'");
    var children = m.scopes.filter(function (s) { return s.parent === scope.id; }).length;
    if (children) throw error("'" + scope.name + "' still has " + children + ' sub-scope' + (children !== 1 ? 's' : '') + '.', 'ScopeNotEmpty');
    var refs = blocking_references(m, scope.id);
    if (refs.length) {
      throw error("'" + scope.name + "' is still used by " + refs.map(function (r) { return r[1] + ' ' + r[0]; }).join(', ') + '.', 'ScopeNotEmpty');
    }
    await repo.save([scopesFile(m.scopes.filter(function (s) { return s.id !== scope.id; }))]);
  }

  // ---- reading

  // The siblings of the tree in order: tree_key (case, accents and compatibility forms ignored; Python compares its
  // two texts by code point), then the name in the database's collation (the original sorts the scopes so read,
  // keeping their order on a tie), then the id.
  // @relation(STO-0019, scope=function)
  function bySortKey(a, b) {
    var x = N.tree_key(a.name), y = N.tree_key(b.name);
    return D.compare(x[0], y[0]) || D.compare(x[1], y[1]) || N.compare_database(a.name, b.name) || U.compareIds(a.id, b.id);
  }

  // The scopes in tree order (depth first, siblings by name) as [{scope, depth, child_count}]. With
  // `skip_subtree_of`, that scope and everything under it are left out (the places a scope may be moved to).
  // @relation(SCP-0004, scope=function)
  function tree_rows(m, opts) {
    var skip = opts && opts.skip_subtree_of, byParent = new Map();
    m.scopes.forEach(function (s) {
      var t = m.tree.get(s.id), p = t.ancestors.length ? t.ancestors[t.ancestors.length - 1] : null;
      if (!byParent.has(p)) byParent.set(p, []);
      byParent.get(p).push(s);
    });
    byParent.forEach(function (list) { list.sort(bySortKey); });
    var rows = [], stack = (byParent.get(null) || []).slice().reverse().map(function (s) { return [s, 0]; });
    while (stack.length) {
      var top = stack.pop(), s = top[0];
      if (skip && s.id === skip) continue;
      var kids = byParent.get(s.id) || [];
      rows.push({ scope: s, depth: top[1], child_count: kids.length });
      for (var i = kids.length - 1; i >= 0; i--) stack.push([kids[i], top[1] + 1]);
    }
    return rows;
  }

  // The location of a scope by names, "/DGA/Apps/Adobe" (SCP-0001).
  // @relation(SCP-0001, scope=function)
  function name_path(m, id) {
    var t = m.tree.get(id);
    return t ? t.namePath : '/';
  }

  // The scopes a contract or a tender may be in (those without sub-scopes) as [id, whole location], in tree order
  // (SCP-0014).
  // @relation(SCP-0014, scope=function)
  function leaf_choices(m) {
    return tree_rows(m).filter(function (r) { return r.child_count === 0; }).map(function (r) { return [r.scope.id, name_path(m, r.scope.id)]; });
  }

  return {
    MAX_NAME: MAX_NAME, MIN_YEAR: MIN_YEAR, MAX_YEAR: MAX_YEAR, MAX_UNDO: MAX_UNDO,
    create_scope: create_scope, rename_scope: rename_scope, set_scope_dates: set_scope_dates, move_scopes: move_scopes,
    move_scope: move_scope, next_undo: next_undo, undo_last_move: undo_last_move, blocking_references: blocking_references,
    delete_scope: delete_scope, tree_rows: tree_rows, name_path: name_path, leaf_choices: leaf_choices
  };
});
