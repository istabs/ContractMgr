/*
 * Confirmation messages as toasts (requirement UI-0003).
 *
 * Django messages and the application's own are rendered in the page as `.msg.<tag>` (tenant pages) or
 * `ul.messagelist > li.<tag>` (admin). Where this script runs, the ones that confirm or inform (success,
 * info) are moved into a stack of toasts that fades out by itself; errors and warnings stay where they are.
 * Where it does not run, every message simply stays in the page. The pure functions are tested under Node
 * (scopes/tests/js).
 */
// @relation(UI-0003, scope=file)
(function (root) {
  "use strict";

  const BASE_MS = 3500;      // shortest a toast is shown
  const PER_CHAR_MS = 35;    // longer messages take longer to read
  const MAX_MS = 8000;       // and never longer than this
  const ACTION_MS = 10000;   // a toast that offers something (Undo) leaves the time to reach it
  const FADE_MS = 300;

  // Only what confirms or informs disappears; an error or a warning has to be read.
  function isConfirmation(classNames) {
    const names = Array.isArray(classNames) ? classNames : String(classNames || "").split(/\s+/);
    return names.includes("success") || names.includes("info");
  }

  function lifetime(text, offers) {
    if (offers) return ACTION_MS;
    const length = String(text === undefined || text === null ? "" : text).trim().length;
    return Math.min(MAX_MS, BASE_MS + length * PER_CHAR_MS);
  }

  // Time left on a toast that was running for `elapsedMs` of its `remainingMs` (never below zero).
  function remainingAfter(remainingMs, elapsedMs) {
    return Math.max(0, remainingMs - Math.max(0, elapsedMs));
  }

  const api = { isConfirmation, lifetime, remainingAfter, BASE_MS, PER_CHAR_MS, MAX_MS, ACTION_MS };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    return;
  }

  // ---- page wiring -----------------------------------------------------------

  let stack = null;
  function stackElement() {
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "toast-stack";
      stack.setAttribute("role", "status");
      stack.setAttribute("aria-live", "polite");
      document.body.appendChild(stack);
    }
    return stack;
  }

  // `button`: what the message offers (Undo), or null; a press on it is the page's to handle, and closes the toast.
  function show(text, tag, button) {
    const toast = document.createElement("div");
    toast.className = "toast " + tag;
    const label = document.createElement("span");
    label.textContent = text;
    const close = document.createElement("button");
    close.type = "button";
    close.className = "toast-close";
    close.setAttribute("aria-label", "Dismiss");
    close.textContent = "×";
    if (button) toast.append(label, button, close);
    else toast.append(label, close);
    stackElement().appendChild(toast);

    let remaining = lifetime(text, !!button);
    let startedAt = 0;
    let timer = null;
    const dismiss = () => {
      clearTimeout(timer);
      toast.classList.add("leaving");
      setTimeout(() => toast.remove(), FADE_MS);
    };
    const start = () => {
      startedAt = Date.now();
      timer = setTimeout(dismiss, remaining);
    };
    const pause = () => {
      if (!timer) return;
      clearTimeout(timer);
      timer = null;
      remaining = remainingAfter(remaining, Date.now() - startedAt);
    };
    toast.addEventListener("mouseenter", pause);
    toast.addEventListener("focusin", pause);
    toast.addEventListener("mouseleave", start);
    toast.addEventListener("focusout", start);
    toast.addEventListener("click", dismiss);
    start();
  }

  // Move the confirming messages found in `scope` into toasts.
  function convert(scope) {
    scope.querySelectorAll(".msg, ul.messagelist > li").forEach(message => {
      if (!isConfirmation([...message.classList])) return;
      const tag = message.classList.contains("info") ? "info" : "success";
      const button = message.querySelector("button[data-action]");
      if (button) button.remove();
      const text = message.textContent.replace(/\s+/g, " ").trim();
      const list = message.parentElement;
      message.remove();
      if (list && list.matches("ul.messagelist") && !list.children.length) list.remove();
      if (text) show(text, tag, button);
    });
  }

  function init() {
    convert(document);
    document.body.addEventListener("htmx:afterSwap", event => convert(event.target || document));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(this);
