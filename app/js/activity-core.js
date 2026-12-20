// @relation(ACT-0005, scope=file)
// The Activity report in presentation mode: what a key does (move, jump to a slide, black or white screen, leave).
// Pure functions, tested under Node; activity.js wires them to the page.
(function (root) {
  "use strict";

  var MAX_GOTO = 4; // digits of a slide number being typed

  function clamp(index, count) {
    return Math.max(0, Math.min(count - 1, index));
  }

  // The state is { index, goto, cover }; `count` is the number of slides. Returns { state, handled, exit }:
  // `handled` tells the page to swallow the key. Keys with ctrl, meta or alt are left alone.
  function press(state, key, count, mods) {
    var s = { index: state.index, goto: state.goto || "", cover: state.cover || null };
    if (mods && (mods.ctrl || mods.meta || mods.alt)) return { state: s, handled: false, exit: false };
    if (key === "Escape") return { state: s, handled: true, exit: true };
    if (/^[0-9]$/.test(key)) {
      s.goto = (s.goto + key).slice(0, MAX_GOTO);
    } else if (key === "Enter") {
      if (s.goto) s.index = clamp(parseInt(s.goto, 10) - 1, count);
      s.goto = "";
    } else if (/^[bBwW]$/.test(key)) {
      var color = key.toLowerCase() === "b" ? "black" : "white";
      s.cover = s.cover === color ? null : color;
    } else if (key === "Backspace") {
      if (s.goto) s.goto = s.goto.slice(0, -1);
      else s.index = clamp(s.index - 1, count);
    } else if (key === "ArrowRight" || key === "ArrowDown" || key === "PageDown" || key === " ") {
      s.goto = "";
      s.index = clamp(s.index + 1, count);
    } else if (key === "ArrowLeft" || key === "ArrowUp" || key === "PageUp") {
      s.goto = "";
      s.index = clamp(s.index - 1, count);
    } else {
      return { state: s, handled: false, exit: false };
    }
    return { state: s, handled: true, exit: false };
  }

  var api = { press: press, clamp: clamp, MAX_GOTO: MAX_GOTO };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ActivityCore = api;
})(typeof window !== "undefined" ? window : this);
