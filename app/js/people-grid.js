// The inline grid of the People page (CTR-0025): select cells of a column (click, drag, Shift-click,
// Shift+arrows), type in one (double-click / Enter), copy and paste into all the selected at once.
// The logic that decides which rows and values is in people-grid-core.js (tested under Node).
//
// ContractMgr2 (the original's people-grid.js with its data source changed, Architecture.md): the original posts the
// cells to the server; here a save asks the page to make it (the hidden button #grid-save, whose data-field and
// data-cells it fills and clicks: the page's action "grid-save" calls the service) and the page answers with the
// event "people-grid:saved" {ok, cells: {id: value}}. The page is drawn after the script has loaded and again after
// a refused or a changed record, so the listeners are on the document and look for the table when an event comes,
// and the selection is painted again when the table is drawn anew.
(function () {
  "use strict";
  var core = window.PeopleGridCore;
  var anchor = null, selected = [], column = null, dragging = false, editing = false, at = null;

  function table() { return document.getElementById("people-grid"); }
  function rows(t) { return Array.prototype.slice.call(t.tBodies[0].rows); }
  function cellAt(t, index, field) { var r = rows(t)[index]; return r ? r.querySelector('td.cell[data-field="' + field + '"]') : null; }
  function indexOf(t, td) { return rows(t).indexOf(td.parentNode); }
  function statusEl() { return document.getElementById("grid-status"); }

  function say(text, isError) {
    // @relation(CTR-0025, scope=function)
    var status = statusEl();
    if (!status) return;
    status.textContent = text;
    status.className = "grid-status" + (isError ? " is-error" : "");
  }

  function paint() {
    var t = table();
    if (!t) return;
    t.querySelectorAll("td.cell.is-selected").forEach(function (td) { td.classList.remove("is-selected"); });
    selected.forEach(function (i) { var td = cellAt(t, i, column); if (td) td.classList.add("is-selected"); });
  }

  function select(indices, field) { selected = indices; column = field; paint(); }
  function forget() { anchor = null; selected = []; column = null; dragging = false; editing = false; }

  // Ask the page to save {index: value} of one column in a single operation: all saved or none.
  function save(t, field, targets) {
    // @relation(CTR-0025, scope=function)
    var cells = {}, tds = [];
    targets.forEach(function (target) {
      var td = cellAt(t, target.index, field);
      if (td && td.dataset.value !== target.value) { cells[td.dataset.pk] = target.value; tds.push(td); }
    });
    var button = document.getElementById("grid-save");
    if (!tds.length || !button) return;
    tds.forEach(function (td) { td.classList.add("is-saving"); });
    button.setAttribute("data-field", field);
    button.setAttribute("data-cells", JSON.stringify(cells));
    button.click();
  }

  document.addEventListener("people-grid:saved", function (e) {
    var t = table();
    if (!t) return;
    t.querySelectorAll("td.cell.is-saving").forEach(function (td) { td.classList.remove("is-saving"); });
    var result = e.detail || {};
    if (!result.ok) { say("Not saved.", true); return; }  // nothing was changed
    var n = 0;
    Object.keys(result.cells || {}).forEach(function (pk) {
      var td = t.querySelector('td.cell[data-field="' + result.field + '"][data-pk="' + pk + '"]');
      if (!td) return;
      td.dataset.value = result.cells[pk]; td.textContent = result.cells[pk];
      n++;
    });
    say("Saved " + n + (n === 1 ? " cell." : " cells."), false);
  });

  function edit(t, td) {
    if (editing) return;
    editing = true;
    var input = document.createElement("input");
    input.type = "text"; input.value = td.dataset.value;
    input.setAttribute("aria-label", td.dataset.field);
    if (td.dataset.field === "title") input.setAttribute("list", "titles-list");  // the titles to choose from (CTR-0027)
    td.textContent = ""; td.appendChild(input); input.focus(); input.select();
    var done = false;
    function finish(commit) {
      if (done) return; done = true; editing = false;
      var value = input.value, field = td.dataset.field, index = indexOf(t, td);
      td.textContent = td.dataset.value;
      t.focus();
      if (commit) save(t, field, [{ index: index, value: value }]);
    }
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); finish(true); }
      else if (e.key === "Escape") { e.preventDefault(); finish(false); }
      e.stopPropagation();
    });
    input.addEventListener("blur", function () { finish(true); });
  }

  if (!core) return;

  var cellOf = function (e) { return e.target.closest && e.target.closest("#people-grid td.cell"); };

  document.addEventListener("mousedown", function (e) {
    var td = cellOf(e), t = table();
    if (!td || editing || e.button !== 0) return;
    var i = indexOf(t, td), f = td.dataset.field;
    t.tabIndex = 0;
    if (e.shiftKey && anchor !== null && column === f) select(core.rangeBetween(anchor, i, rows(t).length), f);
    else { anchor = i; select([i], f); }
    dragging = true; t.focus(); e.preventDefault();
  });
  document.addEventListener("mouseover", function (e) {
    var td = dragging && cellOf(e), t = table();
    if (td && td.dataset.field === column) select(core.rangeBetween(anchor, indexOf(t, td), rows(t).length), column);
  });
  document.addEventListener("mouseup", function () { dragging = false; });
  document.addEventListener("dblclick", function (e) {
    var td = cellOf(e), t = table();
    if (td) { select([indexOf(t, td)], td.dataset.field); anchor = indexOf(t, td); edit(t, td); }
  });

  document.addEventListener("keydown", function (e) {
    var t = table();
    if (!t || e.target !== t || editing || column === null || !selected.length) return;
    var last = selected[selected.length - 1], n = rows(t).length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      var to = Math.max(0, Math.min(n - 1, (e.shiftKey ? (anchor === selected[0] ? last : selected[0]) : selected[0]) + (e.key === "ArrowDown" ? 1 : -1)));
      if (e.shiftKey) select(core.rangeBetween(anchor, to, n), column); else { anchor = to; select([to], column); }
      e.preventDefault();
    } else if (e.key === "Enter" || e.key === "F2") {
      var td = cellAt(t, selected[0], column); if (td) edit(t, td); e.preventDefault();
    } else if (e.key === "Escape") { select([], null); anchor = null; }
  });

  document.addEventListener("copy", function (e) {
    var t = table();
    if (!t || editing || column === null || !selected.length || document.activeElement !== t) return;
    var values = selected.slice().sort(function (a, b) { return a - b; }).map(function (i) { return cellAt(t, i, column).dataset.value; });
    e.clipboardData.setData("text/plain", core.copyText(values)); e.preventDefault();
  });
  document.addEventListener("paste", function (e) {
    var t = table();
    if (!t || editing || column === null || !selected.length || document.activeElement !== t) return;
    e.preventDefault();
    var values = core.parseClipboard(e.clipboardData.getData("text/plain"));
    var targets = core.pasteTargets(selected, rows(t).length, values);
    if (!targets.length) return;
    select(targets.map(function (target) { return target.index; }), column);
    save(t, column, targets);
  });

  // The page draws the table anew (another sort, a change made elsewhere): the selection stays on the same address
  // and the same number of rows, else it is dropped.
  var view = document.getElementById("view"), count = null;
  if (view && window.MutationObserver) {
    new MutationObserver(function () {
      var t = table();
      if (!t || location.hash !== at || rows(t).length !== count) forget();
      at = location.hash; count = t ? rows(t).length : null;
      paint();
    }).observe(view, { childList: true });
  }
})();
