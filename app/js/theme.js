/*
 * Day / night / system theme (requirement UI-0013).
 *
 * The choice is kept in this browser (localStorage) and shown as `data-theme="light|dark"` on <html>; "system"
 * (the default) removes the attribute, so the stylesheets follow the operating system's setting. The script is
 * loaded in <head>, without defer, so the theme is applied before the page is painted (no flash). The pure
 * functions are tested under Node (scopes/tests/js).
 */
// @relation(UI-0013, scope=file)
(function (root) {
  "use strict";

  const KEY = "theme";
  const CHOICES = ["system", "light", "dark"];

  // Anything that is not one of the three choices (missing, corrupted, an old value) means "system".
  function normalize(value) {
    return CHOICES.includes(value) ? value : "system";
  }

  // The value of <html data-theme>: null (no attribute) for "system".
  function attributeFor(choice) {
    const c = normalize(choice);
    return c === "system" ? null : c;
  }

  function apply(choice, element) {
    const attribute = attributeFor(choice);
    if (attribute) element.setAttribute("data-theme", attribute);
    else element.removeAttribute("data-theme");
  }

  // Storage may be missing or throw (private window, blocked site data): the page still works, with "system".
  function load(storage) {
    try { return normalize(storage.getItem(KEY)); } catch (e) { return "system"; }
  }

  function save(storage, choice) {
    try {
      if (normalize(choice) === "system") storage.removeItem(KEY);
      else storage.setItem(KEY, choice);
    } catch (e) { /* not kept; the choice still applies to this page */ }
  }

  if (typeof document !== "undefined") {
    let storage = null;
    try { storage = root.localStorage; } catch (e) { /* blocked */ }
    const html = document.documentElement;
    apply(storage ? load(storage) : "system", html);

    document.addEventListener("DOMContentLoaded", function () {
      const select = document.querySelector("[data-theme-select]");
      if (!select) return;
      select.value = storage ? load(storage) : "system";
      select.addEventListener("change", function () {
        const choice = normalize(select.value);
        apply(choice, html);
        if (storage) save(storage, choice);
      });
    });
  }

  const api = { KEY, CHOICES, normalize, attributeFor, apply, load, save };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ThemeSwitch = api;
})(typeof window !== "undefined" ? window : this);
