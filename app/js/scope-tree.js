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

  // ---- page wiring -----------------------------------------------------------

  function init() {
    const tree = document.getElementById("tree");
    const container = tree || document.getElementById("result_list");
    if (!container) return;
    const isWholeTree = Boolean(tree); // the admin list may be filtered or paginated

    const storageKey = "scopeTree:" + (tree ? tree.dataset.tenant || "" : "admin");
    let collapsed = new Set();
    try {
      collapsed = new Set(JSON.parse(localStorage.getItem(storageKey) || "[]"));
    } catch (e) { /* storage blocked or corrupt: start expanded */ }

    const save = () => {
      try { localStorage.setItem(storageKey, JSON.stringify([...collapsed])); } catch (e) { /* ignore */ }
    };
    const nodes = () => [...container.querySelectorAll(".scope-node")];
    const rowOf = node => node.closest("tr") || node;
    const rowsOf = list => list.map(node => ({
      id: node.dataset.id,
      ancestors: ancestorsOf(node.dataset.path, node.dataset.id),
      hasChildren: node.dataset.hasChildren === "true",
    }));

    function render() {
      const list = nodes();
      const rows = rowsOf(list);
      if (isWholeTree) collapsed = prune(collapsed, rows);
      const hidden = hiddenRows(rows, collapsed);
      list.forEach((node, i) => {
        rowOf(node).hidden = hidden[i];
        const button = node.querySelector(".toggle");
        if (button) {
          const isCollapsed = collapsed.has(rows[i].id);
          button.setAttribute("aria-expanded", String(!isCollapsed));
          button.textContent = isCollapsed ? "▸" : "▾";
        }
      });
      save();
    }

    document.addEventListener("click", event => {
      const button = event.target.closest(".toggle");
      if (button && container.contains(button)) {
        collapsed = toggled(collapsed, button.closest(".scope-node").dataset.id);
        render();
        return;
      }
      const action = event.target.closest("[data-action]");
      if (!action) return;
      if (action.dataset.action === "collapse-all") {
        event.preventDefault();
        collapsed = allCollapsed(rowsOf(nodes()));
        render();
      } else if (action.dataset.action === "expand-all") {
        event.preventDefault();
        collapsed = new Set();
        render();
      }
    });

    // Adding under a scope, or moving under one, opens it so the result can be seen.
    document.body.addEventListener("htmx:beforeRequest", event => {
      const target = event.detail.elt && event.detail.elt.querySelector &&
        event.detail.elt.querySelector("[name=parent]");
      if (target && target.value) collapsed = without(collapsed, target.value);
    });

    // Other scripts (drag and drop) ask for a scope to be opened before the tree is redrawn.
    document.addEventListener("scopetree:expand", event => {
      if (event.detail && event.detail.id) {
        collapsed = without(collapsed, String(event.detail.id));
        save(); // the admin list reloads right after a move, before any redraw would save it
      }
    });

    document.body.addEventListener("htmx:afterSwap", render);
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(this);
