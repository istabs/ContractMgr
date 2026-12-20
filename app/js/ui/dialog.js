/*
 * Questions in a modal dialog (DOM): a native <dialog> opened with showModal(), so the keyboard stays in it, Escape
 * cancels, and the focus goes back to where it was when it closes. Styled with the original's modal classes
 * (.gw-modal, app.css). The wording is the caller's: the original's data-confirm texts ("Delete this record?").
 *
 *   ask(text, buttons)  a promise of the value of the button pressed, or null (Escape, closed)
 *   confirm(text, opts) a promise of true (OK) or false; opts {ok: label, danger: true}
 *   conflict(text)      'reload', 'overwrite' or null: a file was changed outside the application (STO-0006)
 */
// @relation(STO-0006, scope=file)
// @relation(SEC-0003, scope=file)
// @relation(UI-0022, scope=file)
// @relation(STO-0035, scope=file)
(function (root) {
  'use strict';
  var H = root.CM.html, html = H.html;

  function ask(text, buttons) {
    return new Promise(function (resolve) {
      var back = root.document.activeElement;
      var dlg = root.document.createElement('dialog');
      dlg.className = 'gw-modal cm-dialog';
      dlg.setAttribute('aria-modal', 'true');
      H.put(dlg, html`<form method="dialog"><p id="cm-dialog-text">${text}</p><div class="gw-modal-actions">${buttons.map(function (b, i) {
        return html`<button type="button" data-i="${i}"${H.attr('class', b.cls)}>${b.label}</button>`;
      })}</div></form>`);
      dlg.setAttribute('aria-labelledby', 'cm-dialog-text');
      var value = null;
      dlg.addEventListener('click', function (ev) {
        var b = ev.target.closest && ev.target.closest('button[data-i]');
        if (!b) return;
        value = buttons[Number(b.getAttribute('data-i'))].value;
        dlg.close();
      });
      dlg.addEventListener('close', function () {
        dlg.remove();
        if (back && typeof back.focus === 'function' && root.document.contains(back)) back.focus();
        resolve(value);
      });
      root.document.body.appendChild(dlg);
      dlg.showModal();
      var first = dlg.querySelector('button.default') || dlg.querySelector('button');
      if (first) first.focus();
    });
  }

  function confirm(text, opts) {
    opts = opts || {};
    return ask(text, [{ label: 'Cancel', value: false }, { label: opts.ok || 'OK', value: true, cls: (opts.danger ? 'danger ' : '') + 'default' }])
      .then(function (v) { return v === true; });
  }

  function conflict(text) {
    return ask(text, [{ label: 'Cancel', value: null }, { label: 'Overwrite', value: 'overwrite', cls: 'danger' }, { label: 'Reload', value: 'reload', cls: 'default' }]);
  }

  (root.CM = root.CM || {}).dialog = { ask: ask, confirm: confirm, conflict: conflict };
})(typeof self !== 'undefined' ? self : globalThis);
