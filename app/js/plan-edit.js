// Editing the plan on the workflow Gantt of a tender (TND-0016 to TND-0018). The original's static/js/plan-edit.js,
// adapted where it touched the server: the review of a change is drawn by the tender page's action 'plan-preview'
// (CM.shell.invoke) instead of a POST to the preview address, and its Apply is the page's form 'plan-apply'; the
// positions are written by the page's place() (CM.parts.tenderPlan), which accepts numbers only; Escape in the review
// is heard by a document listener, as every other event here, because the page is drawn again after each action. The
// arithmetic is in plan-edit-core.js, unchanged. Nothing is saved from here: the due dates are replaced only when the
// person confirms the review.
// @relation(TND-0016, scope=file)
// @relation(TND-0017, scope=file)
// @relation(TND-0018, scope=file)
// @relation(TND-0028, scope=file)
// @relation(SEC-0003, scope=file)
// @relation(SEC-0004, scope=file)
(function () {
  "use strict";
  var Core = window.PlanEditCore;
  if (!Core) return;

  var HINTS = {
    "": "",
    push: "Drag the end of a bar, or focus its handle and use the arrow keys (Shift: a week). The bars after it move along.",
    squeeze: "1. Click a bar to select it.  2. Drag the end of the plan (arrow keys work too): the selected bar and all after it are scaled in proportion."
  };
  var state = new WeakMap(); // .gw -> { mode, selected, pending }

  function place(props, el, unit) { window.CM.parts.tenderPlan.place(props, el, unit); }

  function st(gw) {
    if (!state.has(gw)) state.set(gw, { mode: "", selected: -1, pending: null });
    return state.get(gw);
  }

  function model(gw) {
    // @relation(TND-0016, scope=function)
    var chart = gw.querySelector(".gw-chart");
    var rows = Array.prototype.slice.call(gw.querySelectorAll(".gw-phase[data-phase]"));
    return {
      chart: chart, rows: rows,
      t0: Core.parse(chart.dataset.t0), days: parseInt(chart.dataset.days, 10), go: Core.parse(chart.dataset.go),
      dues: rows.map(function (r) { return Core.parse(r.dataset.due); }),
      reals: rows.map(function (r) { return Core.parse(r.dataset.real); })
    };
  }

  function pos(m, day) { return Math.round((day - m.t0) / m.days * 100000) / 1000; }

  // Draw the planned bars for these due dates (the same shapes the page draws).
  function draw(gw, m, dues) {
    m.rows.forEach(function (row, i) {
      var bar = row.querySelector(".gw-planned");
      var handle = row.querySelector(".gw-handle");
      if (!dues[i]) return;
      var from = i === 0 ? m.go : dues[i - 1];
      if (from === null || from === undefined) return;
      var to = dues[i] > from ? dues[i] : from + 1;
      if (bar) { place({ left: pos(m, from), width: pos(m, to) - pos(m, from) }, bar); bar.classList.toggle("is-moved", dues[i] !== m.dues[i]); }
      if (handle) place({ left: pos(m, to) }, handle);
    });
    var dated = dues.filter(function (d) { return d !== null && d !== undefined; });
    var end = gw.querySelector(".gw-end-planned");
    if (end && dated.length) place({ left: pos(m, dated[dated.length - 1]) }, end);
  }

  function hint(gw, text, isError) {
    var el = gw.querySelector("[data-plan-hint]");
    if (!el) return;
    el.textContent = text;
    el.classList.toggle("is-error", !!isError);
  }

  function tip(gw, handle, text) {
    var chart = gw.querySelector(".gw-chart");
    var el = chart.querySelector(".gw-drag-tip");
    if (!text) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.className = "gw-drag-tip"; chart.appendChild(el); }
    el.textContent = text;
    var c = chart.getBoundingClientRect(), h = handle.getBoundingClientRect();
    place({ left: Math.max(0, Math.min(h.left - c.left + 10, c.width - el.offsetWidth - 4)), top: h.top - c.top - el.offsetHeight - 2 }, el, "px");
  }

  function review(gw) { return gw.querySelector("#plan-review") || document.getElementById("plan-review"); }

  function reset(gw) {
    var s = st(gw), m = model(gw);
    s.pending = null;
    draw(gw, m, m.dues);
    m.rows.forEach(function (r) { var b = r.querySelector(".gw-planned"); if (b) b.classList.remove("is-moved"); });
    tip(gw, null, "");
    var box = review(gw);
    if (box) box.textContent = "";
    hint(gw, HINTS[s.mode], false);
  }

  function setMode(gw, mode) {
    var s = st(gw);
    s.mode = mode;
    s.selected = -1;
    gw.dataset.mode = mode;
    gw.querySelectorAll("[data-plan-mode]").forEach(function (b) {
      var on = b.dataset.planMode === mode;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    select(gw, -1);
    reset(gw);
  }

  // Squeeze: the selected bar and the ones after it; the end handle of the plan is armed once a bar is selected.
  function select(gw, index) {
    var s = st(gw), m = model(gw);
    s.selected = index;
    var handles = gw.querySelectorAll(".gw-phase[data-editable] .gw-handle");
    handles.forEach(function (h, k) { h.classList.toggle("is-end", k === handles.length - 1); h.classList.toggle("is-armed", index >= 0 && k === handles.length - 1); });
    m.rows.forEach(function (row, i) {
      row.classList.toggle("is-selected", i === index);
      row.classList.toggle("in-range", index >= 0 && i > index && row.hasAttribute("data-editable"));
    });
    if (index >= 0) hint(gw, "Selected: " + m.rows[index].dataset.name + ". Now drag the end of the plan.", false);
  }

  function dayAt(m, track, clientX) {
    var r = track.getBoundingClientRect();
    var day = m.t0 + Math.round((clientX - r.left) / r.width * m.days);
    return Math.max(m.t0, Math.min(m.t0 + m.days, day)); // whole days, inside the chart
  }

  // The new dues for an end dragged to `day`, or an explanation of why not.
  function attempt(gw, m, index, day) {
    var s = st(gw);
    try {
      var out = s.mode === "squeeze" ? Core.squeeze(m.go, m.dues, m.reals, s.selected, day) : Core.push(m.go, m.dues, m.reals, index, day);
      return { dues: out };
    } catch (e) {
      if (e.name === "PlanError") return { error: e.message };
      throw e;
    }
  }

  function move(gw, handle, index, day) {
    var m = model(gw), s = st(gw);
    var result = attempt(gw, m, index, day);
    if (result.error) { hint(gw, result.error, true); return false; }
    var base = m.dues[s.mode === "squeeze" ? lastDated(m) : index];
    var delta = day - base;
    s.pending = { index: s.mode === "squeeze" ? s.selected : index, day: day, dues: result.dues };
    draw(gw, m, result.dues);
    tip(gw, handle, Core.format(day) + " (" + (delta > 0 ? "+" : "") + delta + " d)");
    hint(gw, HINTS[s.mode], false);
    return true;
  }

  function lastDated(m) {
    for (var i = m.dues.length - 1; i >= 0; i--) if (m.dues[i] !== null && m.dues[i] !== undefined) return i;
    return -1;
  }

  // The review of the change: the page draws _plan_review.html for it (the original asked the server).
  function ask(gw) {
    var s = st(gw), m = model(gw), shell = window.CM && window.CM.shell;
    if (!s.pending || !shell) return;
    var values = { mode: s.mode, phase: m.rows[s.pending.index].dataset.phase, end: Core.format(s.pending.day), base: m.chart.dataset.base };
    Promise.resolve().then(function () { return shell.invoke(gw, "plan-preview", values); })
      .then(function (markup) {
        var box = review(gw);
        if (!box || !markup) return;
        window.CM.html.put(box, markup);
        var modal = box.querySelector("[data-plan-modal]");
        if (modal) { if (modal.showModal) modal.showModal(); else modal.setAttribute("open", ""); }
      })
      .catch(function () { hint(gw, "The review could not be loaded. Try again.", true); });
  }

  var drag = null;

  document.addEventListener("pointerdown", function (e) {
    var handle = e.target.closest && e.target.closest(".gw-handle");
    if (!handle) return;
    var gw = handle.closest(".gw"), s = st(gw);
    if (!s.mode || (s.mode === "squeeze" && !handle.classList.contains("is-armed"))) return;
    e.preventDefault();
    var m = model(gw), row = handle.closest(".gw-phase");
    drag = { gw: gw, handle: handle, index: m.rows.indexOf(row), track: handle.parentElement };
    handle.setPointerCapture(e.pointerId);
    gw.classList.add("is-dragging");
  });

  document.addEventListener("pointermove", function (e) {
    if (!drag) return;
    move(drag.gw, drag.handle, drag.index, dayAt(model(drag.gw), drag.track, e.clientX));
  });

  function finish() {
    if (!drag) return;
    var gw = drag.gw;
    gw.classList.remove("is-dragging");
    tip(gw, null, "");
    drag = null;
    ask(gw);
  }
  document.addEventListener("pointerup", finish);
  document.addEventListener("pointercancel", function () { if (drag) { var gw = drag.gw; drag = null; gw.classList.remove("is-dragging"); reset(gw); } });

  document.addEventListener("keydown", function (e) {
    var handle = e.target.closest && e.target.closest(".gw-handle");
    if (!handle) return;
    var gw = handle.closest(".gw"), s = st(gw);
    if (!s.mode || (s.mode === "squeeze" && !handle.classList.contains("is-armed"))) return;
    var m = model(gw), index = m.rows.indexOf(handle.closest(".gw-phase"));
    var current = s.pending ? s.pending.day : m.dues[s.mode === "squeeze" ? lastDated(m) : index];
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      var step = (e.shiftKey ? 7 : 1) * (e.key === "ArrowLeft" ? -1 : 1);
      move(gw, handle, index, current + step);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      ask(gw);
    } else if (e.key === "Escape") {
      reset(gw);
    }
  });

  // Escape in the review window (the original listened on the window itself)
  document.addEventListener("cancel", function (e) {
    var modal = e.target && e.target.closest && e.target.closest("[data-plan-modal]");
    if (modal) reset(modal.closest(".gw") || document.querySelector(".gw"));
  }, true);

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t.closest) return;
    var toggle = t.closest("[data-plan-toggle]");
    if (toggle) {
      var g = toggle.closest(".gw"), open = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.textContent = open ? "Done" : "Edit plan";
      g.querySelector(".gw-modes").hidden = !open;
      setMode(g, open ? "push" : "");
      return;
    }
    var modeButton = t.closest("[data-plan-mode]");
    if (modeButton) { setMode(modeButton.closest(".gw"), modeButton.dataset.planMode); return; }
    var cancel = t.closest("[data-plan-cancel]");
    if (cancel) { reset(cancel.closest(".gw") || document.querySelector(".gw")); return; }
    var row = t.closest(".gw-phase[data-editable]");
    if (row && !t.closest(".gw-handle")) {
      var gw = row.closest(".gw");
      if (st(gw).mode === "squeeze") select(gw, model(gw).rows.indexOf(row));
    }
  });
})();
