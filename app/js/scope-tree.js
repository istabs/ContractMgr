/*
 * Collapsible scope lists (requirements SCP-0005 and SCP-0006).
 *
 * Used by the tenant's scope tree (#tree) and by the administration list of
 * scopes (#result_list). Every scope row holds a `.scope-node` element with
 * data-id, data-path (the ids from the root, "/3/17/42/") and data-has-children,
 * and, when it has children, a `.toggle` button.
 *
 * A row is hidden when ANY of its ancestors is collapsed. That depends only on
 * the row's own path, never on the rows around it, so it stays right under any
 * ordering, filter, search or page. The pure functions below hold that logic and
 * are tested under Node (scopes/tests/js); the rest wires them to the page.
 */
// @relation(SCP-0005, scope=file)
// @relation(SCP-0006, scope=file)
(function (root) {
  "use strict";

  // "/3/17/42/" and id "42" -> ["3", "17"]: the ids above the scope itself.
  function ancestorsOf(path, id) {
    const ids = String(path || "").split("/").filter(Boolean);
    if (ids.length && ids[ids.length - 1] === String(id)) ids.pop();
    return ids;
  }

  // rows: [{ id, ancestors: [id...] }]; collapsed: Set of ids.
  // Returns one boolean per row: true when the row is hidden.
  function hiddenRows(rows, collapsed) {
    return rows.map(row => row.ancestors.some(id => collapsed.has(id)));
  }

  // Keep only ids that still are rows with children (scopes get deleted, or lose their last child).
  // Only valid where every row is present, i.e. not on a filtered or paginated list.
  function prune(collapsed, rows) {
    const collapsible = new Set(rows.filter(r => r.hasChildren).map(r => r.id));
    return new Set([...collapsed].filter(id => collapsible.has(id)));
  }

  function toggled(collapsed, id) {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  }

  function without(collapsed, id) {
    const next = new Set(collapsed);
    next.delete(id);
    return next;
  }

  function allCollapsed(rows) {
    return new Set(rows.filter(r => r.hasChildren).map(r => r.id));
  }

  const api = { ancestorsOf, hiddenRows, prune, toggled, without, allCollapsed };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    return;
  }

  // ContractMgr2 (recorded in Architecture.md): the original wires the page here, once, when it loads, to the #tree it
  // finds. The tree of ContractMgr2 is drawn after the page has loaded and again after every change, so the page
  // (app/js/ui/pages/scopes.js) keeps what is collapsed and draws it, and only these functions are published.
  root.ScopeTree = api;
})(this);
