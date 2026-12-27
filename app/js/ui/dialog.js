/*
 * Questions in a modal dialog (DOM): a native <dialog> opened with showModal(), so the keyboard stays in it, Escape
 * cancels, and the focus goes back to where it was when it closes. Styled with the original's modal classes
 * (.gw-modal, app.css). The wording is the caller's: the original's data-confirm texts ("Delete this record?").
 *
 *   ask(text, buttons)  a promise of the value of the button pressed, or null (Escape, closed)
 *   close()             the question that is open gets no answer: the page behind it changed (STO-0047)
 *   confirm(text, opts) a promise of true (OK) or false; opts {ok: label, danger: true}
 *   conflict(text, overwrite)  'reload', 'overwrite' or null: a file was changed outside the application (STO-0006);
 *                       overwrite false: it may not be written over, so only reloading is offered (STO-0044)
 */
// @relation(STO-0006, scope=file)
// @relation(SEC-0003, scope=file)
// @relation(UI-0022, scope=file)
// @relation(STO-0035, scope=file)
// @relation(STO-0044, scope=file)
(function (root) {
  'use strict';
  var H = root.CM.html, html = H.html;
  var open = null; // ends the question that is open
  function close() { if (open) open(null); }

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
      // @relation(UI-0022, scope=function)
      // The answer is given when the button is pressed or Escape is (`cancel`), not in the `close` event, which Chrome
      // sends with the next frame: a tab that is not painted never sends it (M9). `close` alone is a dialog closed some
      // other way: no answer. Given once.
      var answered = false;
      function finish(value) {
        if (answered) return;
        answered = true;
        if (open === finish) open = null;
        if (dlg.open) dlg.close();
        dlg.remove();
        if (back && typeof back.focus === 'function' && root.document.contains(back)) back.focus();
        resolve(value);
      }
      dlg.addEventListener('click', function (ev) {
        var b = ev.target.closest && ev.target.closest('button[data-i]');
        if (!b) return;
        finish(buttons[Number(b.getAttribute('data-i'))].value);
      });
      dlg.addEventListener('cancel', function (ev) { ev.preventDefault(); finish(null); });
      dlg.addEventListener('close', function () { finish(null); });
      root.document.body.appendChild(dlg);
      dlg.showModal();
      open = finish;
      var first = dlg.querySelector('button.default') || dlg.querySelector('button');
      if (first) first.focus();
    });
  }

  function confirm(text, opts) {
    opts = opts || {};
    return ask(text, [{ label: 'Cancel', value: false }, { label: opts.ok || 'OK', value: true, cls: (opts.danger ? 'danger ' : '') + 'default' }])
      .then(function (v) { return v === true; });
  }

  function conflict(text, overwrite) {
    var buttons = [{ label: 'Cancel', value: null }, { label: 'Overwrite', value: 'overwrite', cls: 'danger' }, { label: 'Reload', value: 'reload', cls: 'default' }];
    return ask(text, overwrite === false ? [buttons[0], buttons[2]] : buttons);
  }

  (root.CM = root.CM || {}).dialog = { ask: ask, close: close, confirm: confirm, conflict: conflict };
})(typeof self !== 'undefined' ? self : globalThis);
