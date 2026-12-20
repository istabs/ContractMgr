// UI-0009: a click anywhere in the leftmost cell of a table row opens that record, as a click on the
// link inside it would (so the side panel of the lists still works).
(function (root) {
  // Should a click on `target` inside the cell follow the cell's link? Not when the click was on a
  // link or control of its own, used a modifier key or another button, or ended a text selection.
  function shouldFollow(info) {
    // @relation(UI-0009, scope=function)
    if (info.button > 0 || info.modifier || info.selectionText) return false;
    return !info.onInteractive;
  }
  var api = { shouldFollow: shouldFollow };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  root.RowLink = api;
  document.addEventListener("click", function (ev) {
    var cell = ev.target.closest && ev.target.closest("td.row-link");
    if (!cell) return;
    var link = cell.querySelector("a[href]");
    if (!link) return;
    var sel = window.getSelection ? String(window.getSelection()) : "";
    var onInteractive = !!ev.target.closest("a, button, input, select, textarea, label");
    if (shouldFollow({ button: ev.button, modifier: ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey, selectionText: sel, onInteractive: onInteractive }))
      link.click();
  });
})(typeof window !== "undefined" ? window : globalThis);
