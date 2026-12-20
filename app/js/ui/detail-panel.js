// @relation(UI-0005, scope=file)
// The detail of an item as a page (default) or in a panel at the right of a list (UI-0005): the original's
// detail-panel.js, with the panel filled by the shell's own rendering of the item's route instead of an HTMX request.
// A view that offers it has, as contracts/list.html, the switch of detail_mode.html (switchHtml), a
// <div id="split-layout" class="split-layout"><div class="split-main">...</div><aside id="detail-panel" ...></aside></div>
// (layout), and links `a[data-detail]` to the items. The pure decisions are tested under Node; the rest is wiring.
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(root, node ? require('./html.js') : root.CM.html);
  if (node) module.exports = api;
  else (root.CM = root.CM || {}).detailPanel = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root, H) {
  'use strict';

  var KEY = 'detailMode';
  var MIN_WIDTH = 900; // narrower windows have no room for two columns: always a page
  var html = H.html;

  function normalizeMode(raw) {
    return raw === 'panel' ? 'panel' : 'page';
  }

  // Should a click on a detail link open the panel instead of following the link?
  // @relation(UI-0005, scope=function)
  function opensInPanel(mode, ev, width) {
    if (normalizeMode(mode) !== 'panel') return false;
    if (width < MIN_WIDTH) return false;
    if (!ev) return false;
    if (ev.button !== undefined && ev.button !== 0) return false;
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return false; // "open in a new tab" keeps working
    if (ev.defaultPrevented) return false;
    return true;
  }

  // detail_mode.html
  function switchHtml() {
    return html`<span class="mode-switch" role="group" aria-label="Open details as">
  <span class="muted">Open as</span>
  <button type="button" data-detail-mode="page" aria-pressed="true" title="Replace the list with the detail page">Page</button>
  <button type="button" data-detail-mode="panel" aria-pressed="false" title="Show the detail in a panel at the right of the list">Side panel</button>
</span>`;
  }

  // The list and the panel beside it (contracts/list.html).
  function layout(main) {
    return html`<div id="split-layout" class="split-layout"><div class="split-main">${main}</div>
<aside id="detail-panel" class="detail-panel" hidden aria-label="Detail"></aside></div>`;
  }

  // The bar of the panel (contracts/_detail.html when `panel`): open the item as a page, close the panel.
  function bar(href) {
    return html`<div class="panel-bar"><a href="${href}">Open as page</a><button type="button" data-panel-close aria-label="Close panel">✕</button></div>`;
  }

  function mode() {
    try { return normalizeMode(root.localStorage.getItem(KEY)); } catch (e) { return 'page'; } // a private window: the default
  }

  // Browser: the wiring of a view drawn into `view`. `show(panelElement, hash)` draws the item of `hash` into the
  // panel (the shell renders its route with ctx.panel). Returns {open(hash), close()}; called after each render.
  function wire(view, show) {
    var layoutEl = view.querySelector('#split-layout'), panel = view.querySelector('#detail-panel');
    if (!layoutEl || !panel) return null;
    var buttons = view.querySelectorAll('[data-detail-mode]'), current = mode();

    function selected(link) {
      layoutEl.querySelectorAll('tr.selected').forEach(function (row) { row.classList.remove('selected'); });
      var row = link && link.closest('tr');
      if (row) row.classList.add('selected');
    }
    function close() {
      panel.hidden = true;
      panel.removeAttribute('data-panel-url');
      panel.textContent = '';
      root.document.body.classList.remove('has-panel');
      selected(null);
      root.document.dispatchEvent(new CustomEvent('detail-panel:change', { detail: { href: null } }));
    }
    function setMode(next, remember) {
      current = normalizeMode(next);
      buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-detail-mode') === current)); });
      if (current === 'page') close();
      if (remember) { try { root.localStorage.setItem(KEY, current); } catch (e) { /* not kept */ } }
    }
    function open(link, hash) {
      panel.hidden = false;
      panel.setAttribute('data-panel-url', hash.replace(/^#/, '')); // return-to remembers it when a link leaves the view
      root.document.body.classList.add('has-panel');
      selected(link);
      root.document.dispatchEvent(new CustomEvent('detail-panel:change', { detail: { href: hash } }));
      show(panel, hash);
    }
    buttons.forEach(function (b) { b.addEventListener('click', function () { setMode(b.getAttribute('data-detail-mode'), true); }); });
    layoutEl.addEventListener('click', function (ev) {
      if (ev.target.closest && ev.target.closest('[data-panel-close]')) { close(); return; }
      var link = ev.target.closest && ev.target.closest('a[data-detail]');
      if (!link || panel.contains(link) || !opensInPanel(current, ev, root.innerWidth)) return;
      ev.preventDefault();
      open(link, link.getAttribute('href'));
    });
    setMode(current, false);
    return {
      // Coming back to a view that was left with the panel open (return-to): open it again, if panels are in use.
      reopen: function (url) {
        if (current !== 'panel' || root.innerWidth < MIN_WIDTH || typeof url !== 'string' || url.charAt(0) !== '/' || url.charAt(1) === '/') return;
        var hash = '#' + url;
        var link = Array.prototype.filter.call(layoutEl.querySelectorAll('a[data-detail]'), function (a) { return a.getAttribute('href') === hash; })[0];
        open(link || null, hash);
      },
      close: close
    };
  }

  return { KEY: KEY, MIN_WIDTH: MIN_WIDTH, normalizeMode: normalizeMode, opensInPanel: opensInPanel, switchHtml: switchHtml,
    layout: layout, bar: bar, wire: wire };
});
