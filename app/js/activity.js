// @relation(ACT-0002, scope=file)
// @relation(ACT-0005, scope=file)
// The Activity report: the selectors reload the page, "Present" shows the slides one by one in full screen.
// The original's static/js/activity.js, changed only where it touched the server or had to run again after a
// navigation: CM.draw.activity(root, host) works on the markup the page drew; the selectors go to host.go(values)
// (the page's address) instead of submitting the form, and it returns what undoes its document listener and leaves
// the full screen. The key decisions are in activity-core.js.
(function () {
  "use strict";
  var core = window.ActivityCore;

  function mount(root, host) {
  var form = document.getElementById("ar-form");
  var period = document.getElementById("ar-period");
  var slides = Array.prototype.slice.call(root.querySelectorAll(".ar-slide"));
  var cover = document.getElementById("ar-cover");
  var gotoBox = document.getElementById("ar-goto");
  var present = document.getElementById("ar-present");
  var state = { index: 0, goto: "", cover: null };

  // Month, quarter, year or custom dates appear with their period; any change reloads the report.
  function extras() {
    Array.prototype.forEach.call(form.querySelectorAll("[data-for]"), function (el) {
      el.hidden = el.getAttribute("data-for") !== period.value;
    });
  }
  period.addEventListener("change", extras);
  form.addEventListener("change", function () {
    // the hidden selectors of other periods are not sent
    var values = {};
    Array.prototype.forEach.call(form.querySelectorAll("select[name], input[name]"), function (el) {
      if (!el.closest("[data-for][hidden]")) values[el.name] = el.value;
    });
    host.go(values);
  });
  extras();

  // The page number of each slide, in a footer (the cover slides have none yet).
  slides.forEach(function (s, n) {
    var footer = s.querySelector(".ar-footer");
    if (!footer) {
      footer = document.createElement("div");
      footer.className = "ar-footer";
      s.appendChild(footer);
    }
    var page = document.createElement("span");
    page.className = "ar-page";
    page.textContent = (n + 1) + " / " + slides.length;
    footer.appendChild(page);
  });

  function paint() {
    slides.forEach(function (s, n) { s.classList.toggle("is-current", n === state.index); });
    cover.className = "ar-cover" + (state.cover ? " is-" + state.cover : "");
    gotoBox.textContent = state.goto;
    gotoBox.classList.toggle("is-on", state.goto !== "");
  }

  function onKey(ev) {
    if (document.fullscreenElement !== root) {
      document.removeEventListener("keydown", onKey, true);
      return;
    }
    var r = core.press(state, ev.key, slides.length, { ctrl: ev.ctrlKey, meta: ev.metaKey, alt: ev.altKey });
    if (!r.handled) return;
    ev.preventDefault();
    ev.stopPropagation();
    state = r.state;
    if (r.exit) document.exitFullscreen();
    else paint();
  }

  root.addEventListener("fullscreenchange", function () {
    var on = document.fullscreenElement === root;
    root.classList.toggle("is-presenting", on);
    present.textContent = on ? "Leave" : "Present";
    if (on) {
      document.addEventListener("keydown", onKey, true);
      paint();
    } else {
      document.removeEventListener("keydown", onKey, true);
      state = { index: state.index, goto: "", cover: null };
      paint();
    }
  });

  present.addEventListener("click", function () {
    if (document.fullscreenElement) document.exitFullscreen();
    else {
      state = { index: 0, goto: "", cover: null };
      root.requestFullscreen();
    }
  });

  // A click advances, or lifts the black or white screen; links are left to work.
  root.addEventListener("click", function (ev) {
    if (!root.classList.contains("is-presenting") || ev.target.closest("a")) return;
    state = state.cover ? { index: state.index, goto: "", cover: null } : core.press(state, "ArrowRight", slides.length).state;
    paint();
  });

  return function unmount() {
    document.removeEventListener("keydown", onKey, true);
    if (document.fullscreenElement === root) document.exitFullscreen();
  };
  }

  (window.CM = window.CM || {}).draw = Object.assign(window.CM.draw || {}, { activity: mount });
})();
