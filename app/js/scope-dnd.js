/*
 * Drag and drop of scopes (requirements SCP-0009 and SCP-0011).
 *
 * Used by the scope tree (#tree, rows are li.node). ContractMgr2 (Architecture.md): the original posts the move
 * with HTMX; here the drop asks the page to make it (the hidden button #drop-move, whose data-ids and data-parent
 * it fills and clicks: the page's action "move-dropped" calls the service), and the page draws the tree again, so
 * the listeners are on the document and look for the tree when an event comes (the page is drawn after load and
 * again after every change). The administration list of the original does not exist here. Each row holds a
 * `.scope-node` with data-id and data-path.
 *
 * A row is dragged by its handle. If that row is ticked, every visible ticked row is dragged with it;
 * otherwise only that row. Dropping on a row moves them under that scope; dropping on the "top-level"
 * area makes them top-level. The server decides and validates everything (all or nothing, permissions,
 * tenants); the checks here only decide whether a drop target lights up. The pure functions are tested
 * under Node (scopes/tests/js).
 */
// @relation(SCP-0009, scope=file)
// @relation(SCP-0011, scope=file)
(function (root) {
  "use strict";

  // The ids dragged when `dragId` is picked up: the whole selection if it is part of it.
  function draggedIds(dragId, selectedIds) {
    return selectedIds.includes(dragId) ? selectedIds.slice() : [dragId];
  }

  // dragged: [{ id, path, tenant? }]; target: { id, path, tenant? } or null for the top level.
  // A scope cannot be dropped on itself or inside its own subtree (a path starts with its ancestors').
  // Where rows carry a tenant (the admin list shows several), scopes of different tenants are never moved
  // together, and a target in another tenant than the dragged scopes is not a target.
  function canDrop(dragged, target) {
    if (!dragged.length) return false;
    const tenants = new Set(dragged.map(d => d.tenant).filter(t => t !== undefined));
    if (tenants.size > 1) return false;
    if (target === null) return true;
    if (target.tenant !== undefined && tenants.size === 1 && !tenants.has(target.tenant)) return false;
    return !dragged.some(d => target.path.startsWith(d.path));
  }

  // entries: [{ id, checked, hidden }] in page order. A ticked row that a collapsed ancestor hides is
  // not part of the selection that is dragged: it would move without the person seeing it.
  function selectedVisible(entries) {
    return entries.filter(e => e.checked && !e.hidden).map(e => e.id);
  }

  const api = { draggedIds, canDrop, selectedVisible };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    return;
  }
  root.ScopeDnd = api;

  // ---- page wiring -----------------------------------------------------------

  let drag = null; // { items: [{ id, path }], rows: [row] } while something is being dragged

  const treeEl = () => document.getElementById("tree");
  // no #drop-move: this role may not move scopes, and no handles are drawn either
  const movable = () => { const t = treeEl(); return t && t.querySelector("#drop-move") ? t : null; };
  const rowOf = el => el.closest("li.node");
  const nodeOf = row => (row ? { id: row.dataset.id, path: row.dataset.path } : null);
  const inScope = el => Boolean(el.closest && (el.closest("#tree") || el.closest("[data-drop-root]")));
  const ticked = container => [...container.querySelectorAll(".select")].map(box => {
    const row = rowOf(box);
    const node = nodeOf(row);
    return { id: node ? node.id : null, checked: box.checked, hidden: !row || row.hidden };
  }).filter(e => e.id !== null);

  function targetOf(container, element) {
    const rootArea = element.closest("[data-drop-root]");
    if (rootArea) return { el: rootArea, node: null };
    const row = container.contains(element) ? rowOf(element) : null;
    const node = nodeOf(row);
    return node ? { el: row, node } : null;
  }
  const clearMarks = () => document.querySelectorAll(".drop-target").forEach(el => el.classList.remove("drop-target"));
  function finish() {
    clearMarks();
    if (drag) drag.rows.forEach(row => row.classList.remove("dragging"));
    drag = null;
  }

  document.addEventListener("dragstart", event => {
    const container = movable();
    const handle = container && event.target.closest && event.target.closest(".drag-handle");
    if (!handle || !container.contains(handle)) return;
    const row = rowOf(handle);
    const node = nodeOf(row);
    if (!node) return;
    const ids = draggedIds(node.id, selectedVisible(ticked(container)));
    const rows = ids
      .map(id => container.querySelector('li.node[data-id="' + CSS.escape(id) + '"]'))
      .filter(Boolean);
    drag = { items: rows.map(nodeOf), rows };
    rows.forEach(r => r.classList.add("dragging"));
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", ids.join(","));
    if (event.dataTransfer.setDragImage) event.dataTransfer.setDragImage(row, 12, 12);
  });

  document.addEventListener("dragover", event => {
    const container = drag && movable();
    if (!container || !inScope(event.target)) return;
    const target = targetOf(container, event.target);
    if (!target || !canDrop(drag.items, target.node)) return; // not preventing default = not a drop target
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (!target.el.classList.contains("drop-target")) {
      clearMarks();
      target.el.classList.add("drop-target");
    }
  });

  document.addEventListener("dragleave", event => {
    if (drag && (!event.relatedTarget || !inScope(event.relatedTarget))) clearMarks();
  });

  document.addEventListener("drop", event => {
    const container = drag && movable();
    if (!container || !inScope(event.target)) return;
    const target = targetOf(container, event.target);
    if (!target || !canDrop(drag.items, target.node)) return finish();
    event.preventDefault();
    const ids = drag.items.map(i => i.id);
    const parentId = target.node ? target.node.id : "";
    finish();
    move(container, ids, parentId);
  });

  document.addEventListener("dragend", finish);

  // The page makes the move: its action "move-dropped" reads the two attributes (the shell finds it by data-action).
  function move(container, ids, parentId) {
    const button = container.querySelector("#drop-move");
    button.setAttribute("data-ids", ids.join(","));
    button.setAttribute("data-parent", parentId);
    button.click();
  }

  // ---- selection ----
  function showSelection() {
    const container = treeEl();
    const info = container && container.querySelector("[data-selection-info]");
    if (!info) return;
    const count = selectedVisible(ticked(container)).length;
    info.hidden = count === 0;
    info.querySelector("[data-selection-count]").textContent = String(count);
  }
  document.addEventListener("change", event => {
    if (event.target.matches && event.target.matches(".select") && event.target.closest("#tree")) showSelection();
  });
  document.addEventListener("click", event => {
    const clear = event.target.closest && event.target.closest('[data-action="clear-selection"]');
    const container = treeEl();
    if (!clear || !container) return;
    container.querySelectorAll(".select:checked").forEach(box => { box.checked = false; });
    showSelection();
  });
  // collapsing hides rows: the count must follow (the page tells when it has painted them)
  document.addEventListener("scopetree:painted", showSelection);
})(typeof window !== "undefined" ? window : this);
