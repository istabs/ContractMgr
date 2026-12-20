// @relation(UI-0014, scope=file)
// Returning to the view one came from: the pure decisions (tested under Node). A stack of {url, scroll} entries
// (url = path + query, scroll = vertical offset) is kept per tab by return-to.js.
(function (root) {
  "use strict";

  var MAX = 30;

  // The stack as stored, or [] when it is not what we wrote.
  function clean(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter(function (e) {
      return e && typeof e.url === "string" && e.url.charAt(0) === "/" && e.url.charAt(1) !== "/" && isFinite(e.scroll);
    }).map(function (e) { return { url: e.url, scroll: Math.max(0, Math.round(e.scroll)), inner: cleanInner(e.inner), panel: cleanPanel(e.panel) }; });
  }

  // The address shown in the side panel when the view was left, or "" (none, or not a path of this application).
  function cleanPanel(raw) {
    return typeof raw === "string" && raw.charAt(0) === "/" && raw.charAt(1) !== "/" ? raw : "";
  }

  // Scroll offsets of inner scrolling boxes (e.g. the Gantt chart): {key: [left, top]}, numbers only.
  function cleanInner(raw) {
    var out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(function (k) {
      var v = raw[k];
      if (Array.isArray(v) && v.length === 2 && isFinite(v[0]) && isFinite(v[1])) out[k] = [Math.max(0, Math.round(v[0])), Math.max(0, Math.round(v[1]))];
    });
    return out;
  }

  function pathOf(url) { return String(url).split("?")[0].split("#")[0]; }

  // Leaving `current` for `target`: remember where we were, unless the target is the same page (sorting,
  // paging, an anchor) — that is still the same place for coming back.
  // `panel` is the address open in the side panel at that moment, if any, so that coming back reopens it.
  function leave(stack, current, scroll, target, inner, panel) {
    var next = clean(stack);
    if (typeof target !== "string" || target.charAt(0) !== "/" || target.charAt(1) === "/") return next;
    if (pathOf(target) === pathOf(current)) return next;
    next = next.filter(function (e) { return e.url !== current; }); // one entry per view: the latest position
    next.push({ url: current, scroll: Math.max(0, Math.round(scroll)), inner: cleanInner(inner), panel: cleanPanel(panel) });
    return next.slice(-MAX);
  }

  // Arriving at `current`: if it is a view we left earlier, we are back — forget it and what came after it and
  // say where to scroll; otherwise nothing is restored and the stack is unchanged.
  function arrive(stack, current) {
    var s = clean(stack), i = -1;
    for (var k = s.length - 1; k >= 0; k--) if (s[k].url === current) { i = k; break; }
    if (i < 0) return { stack: s, scroll: null, inner: {}, panel: "" };
    return { stack: s.slice(0, i), scroll: s[i].scroll, inner: s[i].inner, panel: s[i].panel };
  }

  // Where does a "‹ Back" link on `current` go? To the latest view we left that is another page, whichever it
  // was (a list with its filters, the dashboard, a contract...), else null and the link keeps its address.
  function backTarget(stack, current) {
    var s = clean(stack);
    for (var k = s.length - 1; k >= 0; k--) if (pathOf(s[k].url) !== pathOf(current)) return s[k].url;
    return null;
  }

  // A link that names its page ("‹ <title>") goes only to the latest view we left that is that page `home`
  // (with its filters, sort and page), else null: never to a page its label does not name.
  function backTargetOwn(stack, home) {
    var s = clean(stack);
    for (var k = s.length - 1; k >= 0; k--) if (pathOf(s[k].url) === pathOf(home)) return s[k].url;
    return null;
  }

  var api = { leave: leave, arrive: arrive, backTarget: backTarget, backTargetOwn: backTargetOwn, clean: clean, cleanInner: cleanInner, cleanPanel: cleanPanel, MAX: MAX };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ReturnToCore = api;
})(typeof window !== "undefined" ? window : this);
