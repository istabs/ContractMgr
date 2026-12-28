/*
 * The scope pages: the original's scopes/views.py (tree, create, rename, dates, move, move_targets, move_many, undo,
 * delete, detail), drawn as its templates draw them (tree.html, _tree.html, _move_options.html, detail.html).
 * Collapsing is kept as the original keeps it (scope-tree.js, localStorage, per folder); dragging is scope-dnd.js.
 * What differs from the original is where the page is drawn and the move is made: both are in Architecture.md.
 *
 *   treeData(model, actor)       {rows, undo}: the scopes in tree order with {scope, depth, child_count, path,
 *                                ancestors}, and the move Undo would revert (administrators only)
 *   foldView(rows, folded)       [{id, hidden, collapsed}]: which rows a set of collapsed ids hides (scope-tree.js)
 *   moveOptions(model, id)       _move_options.html: the choices of "Move under" for one scope
 *   detailData(model, id, today) {scope, location, hasChildren, lead, cols, won, chart} (SCP-0015), or null
 *   setStore(store)              where the collapsed ids are kept ({get(key), set(key, ids)}; localStorage in a page)
 *   lazyFold(details)            a fold of a row opened: its form, kept in a <template> until then, put in place (SCP-0017)
 *   tree, detail                 the two pages (scopes:tree, scopes:detail)
 *
 * Every value read from the folder goes through html`` (escaped).
 */
// @relation(SCP-0001, scope=file)
// @relation(SCP-0002, scope=file)
// @relation(SCP-0004, scope=file)
// @relation(SCP-0005, scope=file)
// @relation(SCP-0009, scope=file)
// @relation(SCP-0010, scope=file)
// @relation(SCP-0013, scope=file)
// @relation(SCP-0015, scope=file)
// @relation(SCP-0017, scope=file)
// @relation(UI-0014, scope=file)
// @relation(UI-0023, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CM = root.CM || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router,
    node ? require('../../scope-tree.js') : root.ScopeTree, node ? require('../../domain/by-year.js') : CM.byYear,
    node ? require('../../domain/price-chart.js') : CM.priceChart, node ? require('./shell-pages.js') : CM.pages,
    node ? require('../../services/scopes.js') : CM.services.scopes, node ? require('../../services/common.js') : CM.services.common,
    node ? require('./suppliers.js') : CM.parts, node ? require('./record-tasks.js') : CM.parts.recordTasks);
  if (node) module.exports = api;
  else {
    var pages = (root.CM = root.CM || {}).pages = root.CM.pages || {};
    pages['scopes:tree'] = api.tree;
    pages['scopes:detail'] = api.detail;
    api.wire(root.document);
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, ST, BY, PC, P, SC, C, S, TK) {
  'use strict';

  var html = H.html, attr = H.attr;
  var LIST = 'scopes:tree';
  var NBSP2 = '\u00a0\u00a0';

  var listHref = function () { return R.href(LIST); };

  /* ---------------- what is collapsed (scope-tree.js keeps it in localStorage, per organisation: here per folder) ---------------- */

  var memory = {};
  var store = {
    get: function (key) {
      try { return JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(key)) || '[]'); } catch (e) { return memory[key] || []; }
    },
    set: function (key, ids) {
      memory[key] = ids;
      try { if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(ids)); } catch (e) { /* storage blocked: kept until the page is closed */ }
    }
  };
  function setStore(s) { store = s; }
  // The shell's key of the folder (as "Who am I?": `demo`, `files:<name>`, `folder:<key of the handle>`), not its name:
  // two folders called "data" are two organisations (SCP-0005, STO-0043).
  // @relation(SCP-0005, scope=function)
  // @relation(STO-0043, scope=function)
  var storeKey = function (ctx) { return 'scopeTree:' + String(ctx.folderKey || ctx.folderName || ''); };
  function readFolded(ctx) {
    var ids = store.get(storeKey(ctx));
    return new Set(Array.isArray(ids) ? ids.filter(function (id) { return typeof id === 'string'; }) : []);
  }
  function writeFolded(ctx, set) { store.set(storeKey(ctx), Array.from(set)); }
  // "Adding under a scope, or moving under one, opens it so the result can be seen."
  function unfold(ctx, id) {
    if (id) writeFolded(ctx, ST.without(readFolded(ctx), String(id)));
  }

  /* ---------------- the view data (pure) ---------------- */

  // @relation(SCP-0004, scope=function)
  function treeData(m, actor) {
    var rows = SC.tree_rows(m).map(function (r) {
      var path = m.tree.get(r.scope.id).path;
      return { scope: r.scope, depth: r.depth, child_count: r.child_count, path: path, ancestors: ST.ancestorsOf(path, r.scope.id) };
    });
    // @relation(SCP-0002, scope=line)
    var undo = actor && actor.role === 'admin' ? SC.next_undo(m, actor.person) : null;
    return { rows: rows, undo: undo };
  }

  var foldRows = function (rows) {
    return rows.map(function (r) { return { id: r.scope.id, ancestors: r.ancestors, hasChildren: r.child_count > 0 }; });
  };

  // Which rows are hidden, and which toggles show ▸ (only a scope with sub-scopes can be collapsed: prune).
  // @relation(SCP-0005, scope=function)
  function foldView(rows, folded) {
    var list = foldRows(rows), kept = ST.prune(folded, list), hidden = ST.hiddenRows(list, kept);
    return list.map(function (r, i) { return { id: r.id, hidden: hidden[i], collapsed: kept.has(r.id) }; });
  }

  // The location, and the day the scope ended: its own, else that of the nearest group above it that has one.
  function endOf(m, scope) {
    if (scope.ended) return scope.ended;
    var above = m.tree.get(scope.id).ancestors.slice().reverse();
    for (var i = 0; i < above.length; i++) {
      var s = m.scope.get(above[i]);
      if (s && s.ended) return s.ended;
    }
    return null;
  }

  // The contracts of the scope and of every scope under it (the path of the scope is the start of theirs).
  // @relation(SCP-0015, scope=function)
  function contractsIn(m, scope) {
    var path = m.tree.get(scope.id).path;
    return m.contracts.filter(function (c) {
      var t = typeof c.scope === 'string' ? m.tree.get(c.scope) : undefined;
      return !!t && t.path.indexOf(path) === 0;
    });
  }

  // scopes.detail: the contracts of the scope by year (planned ones included) and their price chart.
  // @relation(SCP-0015, scope=function)
  function detailData(m, id, today) {
    var scope = typeof id === 'string' ? m.scope.get(id) : undefined;
    if (!scope) return null;
    var hasChildren = m.tree.get(scope.id).children.length > 0;
    var lead = hasChildren ? 4 : 3; // columns before the value; the table has two more
    var won = BY.by_year(contractsIn(m, scope));
    var shown = [].concat.apply([], won.groups.map(function (g) { return g.rows; }));
    return { scope: scope, location: SC.name_path(m, scope.id), hasChildren: hasChildren, lead: lead, cols: lead + 2, won: won,
      // the supplier in each step's tooltip, as on a supplier's page (CTR-0030: the original's builder names it)
      chart: PC.build(shown, today || null, endOf(m, scope), function (c) { var s = typeof c.supplier === 'string' ? m.supplier.get(c.supplier) : undefined; return s ? s.name : ''; }) };
  }

  /* ---------------- markup ---------------- */

  // scopes/_move_options.html: every scope except itself and its subtree, indented; the current parent selected.
  // @relation(SCP-0002, scope=function)
  function moveOptions(m, id) {
    var scope = m.scope.get(id);
    if (!scope) return html``;
    var parent = scope.parent || null;
    return html`<option value=""${attr('selected', parent === null)}>— top level —</option>
${SC.tree_rows(m, { skip_subtree_of: scope.id }).map(function (r) {
    return html`<option value="${r.scope.id}"${attr('selected', r.scope.id === parent)}>${NBSP2.repeat(r.depth)}${r.scope.name}</option>
`;
  })}`;
  }

  function dates(scope) {
    if (!scope.started && !scope.ended) return '';
    return html`<span class="dates">${scope.started || '…'}${scope.ended ? ' → ' + scope.ended : ''}</span>`;
  }

  // the controls of a row, administrators only (_tree.html). The form of each fold waits in a <template> until the fold
  // is opened (lazyFold): a browser lays the page out again for every form with a field in a closed <details> (SCP-0017).
  // @relation(SCP-0002, scope=function)
  // @relation(SCP-0017, scope=function)
  function rowActions(ctx, scope, row) {
    return html`<span class="actions">
      <details>
        <summary title="Add a sub-scope">Add</summary>
        <template data-lazy>
        <form method="post" data-form="add" class="row">
          <input type="hidden" name="parent" value="${scope.id}">
          <input name="name" required maxlength="200" placeholder="Sub-scope name" aria-label="Sub-scope name">
          <button type="submit">Add</button>
        </form>
        </template>
      </details>

      <details>
        <summary title="Rename">Rename</summary>
        <template data-lazy>
        <form method="post" data-form="rename" class="row">
          <input type="hidden" name="id" value="${scope.id}">
          <input name="name" required maxlength="200" value="${scope.name}" aria-label="New name">
          <button type="submit">Rename</button>
        </form>
        </template>
      </details>

      <details>
        <summary title="Start and end dates">Dates</summary>
        <template data-lazy>
        <form method="post" data-form="dates" class="row">
          <input type="hidden" name="id" value="${scope.id}">
          <input type="date" name="started" value="${scope.started || ''}" aria-label="Start date">
          <input type="date" name="ended" value="${scope.ended || ''}" aria-label="End date">
          <button type="submit">Save</button>
        </form>
        </template>
      </details>

      <details data-move-for="${scope.id}">
        <summary title="Move under another scope">Move</summary>
        <template data-lazy>
        <form method="post" data-form="move" class="row">
          <input type="hidden" name="id" value="${scope.id}">
          <select name="parent" aria-label="Move under"><option value="">Loading…</option></select>
          <button type="submit">Move</button>
        </form>
        </template>
      </details>

      <form method="post" data-form="delete" data-confirm="Delete '${scope.name}'?${TK.question(ctx, 'scope', scope.id, '')}" class="inline">
        <input type="hidden" name="id" value="${scope.id}">
        <button type="submit" class="danger"${attr('disabled', row.child_count > 0)}${attr('title', row.child_count ? 'Only empty scopes can be deleted' : '')}>Delete</button>
      </form>
    </span>`;
  }

  // scopes/_tree.html (without the messages: the shell shows them)
  // @relation(SCP-0005, scope=function)
  function renderTree(ctx, data) {
    var manage = ctx.can.admin, view = foldView(data.rows, readFolded(ctx));
    return html`${manage ? html`<div class="tree-tools">
  <form method="post" data-form="undo" class="inline">
    <button type="submit" class="undo"${attr('disabled', !data.undo)}${attr('title', data.undo ? '' : 'Nothing to undo')}>↶ Undo${data.undo ? ': ' + data.undo.summary : ''}</button>
  </form>
  <span class="selection-info" data-selection-info hidden><span data-selection-count></span> selected
    <button type="button" data-action="clear-selection">Clear</button></span>
  <div class="drop-root" data-drop-root>Drop here to make top-level</div>
  <button type="button" id="drop-move" data-action="move-dropped" hidden aria-hidden="true" tabindex="-1">Move</button>
</div>` : ''}
${data.rows.length ? html`<ul class="tree">
  ${data.rows.map(function (row, i) {
    var scope = row.scope, v = view[i];
    return html`<li class="node scope-node" data-id="${scope.id}" data-path="${row.path}" data-has-children="${row.child_count ? 'true' : 'false'}"${attr('style', '--depth: ' + row.depth)}${attr('hidden', v.hidden)}>
    ${manage ? html`<input type="checkbox" class="select" aria-label="Select ${scope.name}"><span class="drag-handle" draggable="true" title="Drag to move (drags every selected scope if this one is selected)">⠿</span>` : ''}
        ${row.child_count ? html`<button type="button" class="toggle" data-action="toggle" data-id="${scope.id}" aria-expanded="${v.collapsed ? 'false' : 'true'}" aria-label="Sub-scopes of ${scope.name}">${v.collapsed ? '▸' : '▾'}</button>` : html`<span class="toggle-spacer"></span>`}
    <span class="name"><a href="${R.href('scopes:detail', { id: scope.id })}" draggable="false">${scope.name}</a></span>
    ${row.child_count ? html`<span class="count" title="Direct sub-scopes">${row.child_count}</span>` : ''}
    ${dates(scope)}

    ${manage ? rowActions(ctx, scope, row) : ''}
  </li>`;
  })}
</ul>` : html`<p class="muted">No scopes yet.</p>`}`;
  }

  // tree.html
  // @relation(SCP-0001, scope=function)
  // @relation(SCP-0005, scope=function)
  function renderPage(ctx) {
    var data = treeData(ctx.model, ctx.actor);
    return html`<h1>Scopes</h1>

${ctx.can.admin ? html`<form method="post" data-form="create" class="row">
  <input name="name" required maxlength="200" placeholder="New top-level scope" aria-label="New top-level scope">
  <button type="submit">Add</button>
</form>` : ''}

<p class="tree-controls">
  <button type="button" data-action="collapse-all">Collapse all</button>
  <button type="button" data-action="expand-all">Expand all</button>
</p>

<div id="tree" data-tenant="${ctx.folderName || ''}">${renderTree(ctx, data)}</div>`;
  }

  // detail.html
  // @relation(SCP-0015, scope=function)
  function renderDetail(ctx) {
    var d = detailData(ctx.model, ctx.route.params.id, ctx.today ? ctx.today() : null);
    if (!d) return P.notfound.render(ctx);
    return html`<p><a data-back href="${listHref()}">‹ Back</a></p>
<h1>${d.scope.name}</h1>
<p class="muted">${d.location}</p>
${S.priceChart(ctx, d.chart)}
<h2>Contracts${d.hasChildren ? ' in this scope and its sub-scopes' : ''}</h2>
${S.byYearTable(ctx, d.won, { show_supplier: true, show_scope: d.hasChildren, lead: d.lead, cols: d.cols })}`;
  }

  /* ---------------- the actions ---------------- */

  var nameOf = function (m, id) { var s = typeof id === 'string' ? m.scope.get(id) : undefined; return s ? s.name : ''; };
  var text = function (v) { return v === null || v === undefined ? '' : String(v); };

  // Run a service; refused: the message is shown (errors.js) and the tree is drawn again, as the original swaps the
  // tree back with the message; done: the message of the original and the same view drawn again.
  async function attempt(ctx, fn, success) {
    var result = await ctx.run(fn);
    if (result === false) { ctx.render(); return false; }
    ctx.done(typeof success === 'function' ? success(result) : success, null);
    return true;
  }

  // @relation(SCP-0002, scope=function)
  async function create(ctx, values) {
    var parent = text(values.parent) || null;
    if (parent) unfold(ctx, parent);
    await attempt(ctx, function (repo) { return SC.create_scope(repo, ctx.actor, { name: text(values.name), parent: parent }); },
      function (saved) { return "Created '" + saved.name + "'."; });
  }
  // @relation(SCP-0002, scope=function)
  async function rename(ctx, values) {
    await attempt(ctx, function (repo) { return SC.rename_scope(repo, ctx.actor, text(values.id), text(values.name)); }, 'Renamed.');
  }
  // @relation(SCP-0013, scope=function)
  async function setDates(ctx, values) {
    var id = text(values.id), name = nameOf(ctx.model, id);
    await attempt(ctx, function (repo) {
      return SC.set_scope_dates(repo, ctx.actor, id, text(values.started).trim(), text(values.ended).trim());
    }, "Dates of '" + name + "' saved.");
  }
  // @relation(SCP-0002, scope=function)
  async function move(ctx, values) {
    var id = text(values.id), parent = text(values.parent) || null, name = nameOf(ctx.model, id);
    if (parent) unfold(ctx, parent);
    await attempt(ctx, function (repo) { return SC.move_scope(repo, ctx.actor, id, parent); }, "Moved '" + name + "'.");
  }
  // @relation(SCP-0002, scope=function)
  async function remove(ctx, values) {
    var id = text(values.id), name = nameOf(ctx.model, id);
    await attempt(ctx, function (repo) { return SC.delete_scope(repo, ctx.actor, id); }, "Deleted '" + name + "'.");
  }
  // @relation(SCP-0010, scope=function)
  async function undo(ctx) {
    await attempt(ctx, function (repo) { return SC.undo_last_move(repo, ctx.actor); }, function (summary) { return 'Undid: ' + summary + '.'; });
  }

  // The drop of the scopes dragged onto a scope (data-parent) or the "top level" area (empty), all or none; the
  // button #drop-move carries them (scope-dnd.js). move_many of the original, with its messages.
  // @relation(SCP-0009, scope=function)
  async function moveDropped(ctx, el) {
    var ids = text(el.getAttribute('data-ids')).split(',').filter(Boolean), parent = text(el.getAttribute('data-parent')) || null;
    var parentName = parent ? nameOf(ctx.model, parent) : '';
    if (parent) unfold(ctx, parent);
    await attempt(ctx, function (repo) {
      if (!ids.length) throw C.ServiceError('Select at least one scope to move.', { name: 'ScopeError' });
      if (ids.some(function (id) { return !repo.model.scope.has(id); })) throw C.ServiceError('Some of the selected scopes no longer exist.', { name: 'ScopeError' });
      return SC.move_scopes(repo, ctx.actor, ids, parent);
    }, function (moved) {
      if (!moved.length) return 'Nothing to move: the scopes are already there.';
      var what = moved.length === 1 ? "'" + moved[0].name + "'" : moved.length + ' scopes';
      return 'Moved ' + what + ' ' + (parent ? "into '" + parentName + "'" : 'to the top level') + '.';
    });
  }

  // Collapsing is the person's own view of the tree (anyone, any role): the rows are shown or hidden where they are.
  function setFolded(ctx, set) {
    writeFolded(ctx, ST.prune(set, allRows(ctx))); // only scopes that have sub-scopes can be collapsed
    paint(ctx);
  }
  function paint(ctx) {
    var doc = typeof document !== 'undefined' ? document : null, tree = doc && doc.getElementById('tree');
    if (!tree) return;
    var data = treeData(ctx.model, ctx.actor), view = foldView(data.rows, readFolded(ctx));
    var byId = new Map(view.map(function (v) { return [v.id, v]; }));
    tree.querySelectorAll('li.scope-node').forEach(function (li) {
      var v = byId.get(li.getAttribute('data-id'));
      if (!v) return;
      li.hidden = v.hidden;
      var button = li.querySelector('.toggle');
      if (button) { button.setAttribute('aria-expanded', String(!v.collapsed)); button.textContent = v.collapsed ? '▸' : '▾'; }
    });
    doc.dispatchEvent(new CustomEvent('scopetree:painted'));
  }
  var allRows = function (ctx) { return foldRows(treeData(ctx.model, null).rows); };

  var tree = {
    title: function () { return 'Scopes'; },
    render: renderPage,
    actions: {
      toggle: function (ctx, el) { setFolded(ctx, ST.toggled(ST.prune(readFolded(ctx), allRows(ctx)), text(el.getAttribute('data-id')))); },
      'collapse-all': function (ctx) { setFolded(ctx, ST.allCollapsed(allRows(ctx))); },
      'expand-all': function (ctx) { setFolded(ctx, new Set()); },
      'move-dropped': moveDropped
    },
    forms: { create: create, add: create, rename: rename, dates: setDates, move: move, delete: remove, undo: undo }
  };

  var scopeOf = function (ctx) { var id = ctx.route.params.id; return typeof id === 'string' ? ctx.model.scope.get(id) || null : null; };
  var detail = {
    title: function (ctx) { var s = scopeOf(ctx); return s ? s.name : P.notfound.title(ctx); },
    render: renderDetail
  };

  // A fold of a row opened for the first time: the form waiting in its template is put in place. true when it was.
  // @relation(SCP-0017, scope=function)
  function lazyFold(d) {
    if (!d || !d.open || !d.querySelector) return false;
    var tpl = d.querySelector(':scope > template[data-lazy]');
    if (!tpl) return false;
    d.appendChild(tpl.content.cloneNode(true));
    tpl.remove();
    return true;
  }

  // The page in a browser: a fold makes its form when it is first opened (lazyFold), and "Move" fills its choices then,
  // as the original's hx-get "toggle once" does.
  function wire(doc) {
    if (!doc || !doc.addEventListener) return;
    doc.addEventListener('toggle', function (ev) {
      var d = ev.target;
      if (!d || !d.matches || !d.matches('details')) return;
      if (d.closest && d.closest('#tree')) lazyFold(d);
      if (!d.matches('details[data-move-for]') || !d.open || d.getAttribute('data-loaded')) return;
      var shell = (doc.defaultView && doc.defaultView.CM || {}).shell, select = d.querySelector('select');
      if (!shell || !shell.repo || !select) return;
      d.setAttribute('data-loaded', 'true');
      H.put(select, moveOptions(shell.repo.model, d.getAttribute('data-move-for')));
    }, true);
  }

  return { treeData: treeData, foldView: foldView, moveOptions: moveOptions, detailData: detailData, endOf: endOf, setStore: setStore,
    lazyFold: lazyFold, wire: wire, tree: tree, detail: detail };
});
