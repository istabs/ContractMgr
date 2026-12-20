/*
 * The scripts of the journal forms (DOM, browser only): the original's richtext.js (the notes editor: toolbar,
 * pictures, the link picker in the editor) and journal-link.js (the link picker in the description of the entry form
 * and of the Log modal), and the search of _link_picker.html that the original made with htmx. Wired once, by
 * delegation, because the pages are drawn again and again (SEC-0003: no handler in the markup). The logic that can be
 * tested without a browser is in richtext-core.js, journal-link-core.js, ui/pictures.js and pages/journal.js.
 *
 * What differs from the original (Differences from ContractMgr.md): a picture is written to images/ of the data
 * folder through the page's action 'rt-picture' (journal.js addPicture, the service add_journal_image) and shown from
 * a blob: address; a picture can also be pasted or dropped in; HTML pasted or dropped is cleaned by the sanitiser
 * (domain/richtext.js) before it enters the editor; and the editor's HTML is turned back into the stored form (each
 * picture as images/<id>.<ext>) before it is sent to the service, which cleans it again.
 */
// @relation(JRN-0001, scope=file)
// @relation(JRN-0002, scope=file)
// @relation(JRN-0003, scope=file)
// @relation(JRN-0005, scope=file)
// @relation(JRN-0008, scope=file)
// @relation(JRN-0009, scope=file)
// @relation(JRN-0010, scope=file)
// @relation(CTR-0019, scope=file)
// @relation(SEC-0003, scope=file)
(function (root) {
  'use strict';
  var doc = root.document;
  if (!doc) return;
  var CM = root.CM, core = root.RichTextCore, links = root.JournalLinkCore;

  var editorOf = function () { return doc.querySelector('[data-rt-editor]'); };
  var statusOf = function () { return doc.querySelector('[data-rt-status]'); };
  var idle = null, saved = null, lastField = null;

  function say(text, bad) {
    var status = statusOf();
    if (!status) return;
    if (idle === null || !status.hasAttribute('data-rt-idle')) { idle = status.textContent; status.setAttribute('data-rt-idle', ''); }
    status.textContent = text || idle;
    status.classList.toggle('error', !!bad);
  }
  function exec(cmd, value) { var e = editorOf(); if (e) e.focus(); doc.execCommand(cmd, false, value); }
  // A change made to the editor's elements directly (rows, columns, a table deleted) fires no input event: it is told,
  // so that the shell knows the form has a change to keep (STO-0035).
  function changed() { var e = editorOf(); if (e) e.dispatchEvent(new Event('input', { bubbles: true })); }
  function cell() {
    var sel = root.getSelection(), node = sel && sel.anchorNode, editor = editorOf();
    if (node && node.nodeType === 3) node = node.parentNode;
    return node && editor && editor.contains(node) && node.closest ? node.closest('td, th') : null;
  }
  function setup() {
    try { doc.execCommand('styleWithCSS', false, false); doc.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* older browsers */ }
  }

  // The cursor is kept while the focus is on a toolbar button or on the picker.
  doc.addEventListener('selectionchange', function () {
    var sel = root.getSelection(), editor = editorOf();
    if (editor && sel.rangeCount && editor.contains(sel.anchorNode)) saved = sel.getRangeAt(0).cloneRange();
  });
  function restore() {
    var editor = editorOf();
    if (!editor) return;
    editor.focus();
    if (!saved || !editor.contains(saved.startContainer)) return;
    var sel = root.getSelection();
    sel.removeAllRanges();
    sel.addRange(saved);
  }
  doc.addEventListener('mousedown', function (e) {
    if (e.target.closest && e.target.closest('[data-rt-toolbar] button, [data-link-token]')) e.preventDefault();
  });

  var actions = {
    bold: function () { exec('bold'); },
    italic: function () { exec('italic'); },
    h2: function () { exec('formatBlock', '<h2>'); },
    h3: function () { exec('formatBlock', '<h3>'); },
    p: function () { exec('formatBlock', '<p>'); },
    ul: function () { exec('insertUnorderedList'); },
    ol: function () { exec('insertOrderedList'); },
    unlink: function () { exec('unlink'); },
    link: function () {
      var typed = root.prompt('Web address (https://…, mailto:… or a page of this application)');
      if (typed === null) return;
      var url = core.normalizeUrl(typed);
      if (!url) { say('That is not a web address I can link to.', true); return; }
      // The name is what the link says (as in [name](address)); by default the selected text, else the address itself.
      restore();
      var sel = root.getSelection(), selected = sel.isCollapsed ? '' : sel.toString();
      var name = root.prompt('Name of the link (the text it shows)', selected || url);
      if (name === null) return;
      say();
      restore();
      doc.execCommand('insertHTML', false, core.linkHtml(url, name));
    },
    table: function () {
      var rows = root.prompt('Rows (the first one is the header)', '3');
      if (rows === null) return;
      var cols = root.prompt('Columns', '3');
      if (cols === null) return;
      var markup = core.tableHtml(rows, cols);
      if (!markup) { say('Use whole numbers: up to ' + core.MAX_ROWS + ' rows and ' + core.MAX_COLS + ' columns.', true); return; }
      say();
      exec('insertHTML', markup);
    },
    row: function () {
      var c = cell();
      if (!c) { say('Put the cursor in a table cell first.', true); return; }
      var tr = c.parentNode, copy = tr.cloneNode(true);
      Array.prototype.forEach.call(copy.children, function (td) { td.textContent = ''; td.appendChild(doc.createElement('br')); td.removeAttribute('colspan'); });
      if (copy.querySelector('th') && tr.parentNode.querySelectorAll('tr').length === 1) {
        Array.prototype.forEach.call(copy.children, function (th) { var td = doc.createElement('td'); td.appendChild(doc.createElement('br')); th.replaceWith(td); });
      }
      tr.parentNode.insertBefore(copy, tr.nextSibling);
      changed();
    },
    col: function () {
      var c = cell();
      if (!c) { say('Put the cursor in a table cell first.', true); return; }
      var at = c.cellIndex;
      Array.prototype.forEach.call(c.closest('table').rows, function (row) {
        var ref = row.cells[at], made = doc.createElement(ref && ref.tagName === 'TH' ? 'th' : 'td');
        made.appendChild(doc.createElement('br'));
        row.insertBefore(made, ref ? ref.nextSibling : null);
      });
      changed();
    },
    deltable: function () {
      var c = cell();
      if (!c) { say('Put the cursor in a table cell first.', true); return; }
      if (root.confirm('Delete this table?')) { c.closest('table').remove(); changed(); }
    },
    image: function () {
      var file = doc.querySelector('[data-rt-file]');
      if (file) { file.value = ''; file.click(); }
    }
  };

  doc.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-rt-toolbar] button[data-rt]');
    if (!b || !Object.prototype.hasOwnProperty.call(actions, b.getAttribute('data-rt'))) return;
    setup();
    say();
    actions[b.getAttribute('data-rt')]();
  });

  /* ---------------- pictures (JRN-0005, JRN-0010) ---------------- */

  var view = function () { return doc.getElementById('view'); };

  // A picture is written to images/ of the data folder first; the note keeps only its path (JRN-0005), and the
  // editor shows it from a blob: address made from the same bytes.
  async function addPicture(f) {
    var editor = editorOf();
    if (!editor || !f) return;
    var max = parseInt(editor.getAttribute('data-max-mb'), 10) * 1024 * 1024;
    if (f.size > max) { say('The picture is too big: at most ' + editor.getAttribute('data-max-mb') + ' MB.', true); return; }
    say('Saving the picture…');
    var bytes;
    try { bytes = new Uint8Array(await f.arrayBuffer()); } catch (e) { say('The picture could not be read.', true); return; }
    var r = await CM.shell.invoke(editor, 'rt-picture', bytes);
    if (!r || r.error !== undefined) { say(r && r.error ? r.error : 'The picture was not accepted.', true); return; }
    if (!editor.isConnected) return;
    say();
    var url = root.URL.createObjectURL(new root.Blob([bytes], { type: CM.pictures.MIME[r.ext] }));
    CM.pictures.adopt(view(), url);
    restore();
    doc.execCommand('insertImage', false, url);
    Array.prototype.forEach.call(editor.querySelectorAll('img'), function (img) {
      if (img.getAttribute('src') === url && !img.hasAttribute('data-folder-src')) {
        img.setAttribute('data-folder-src', r.src);
        img.setAttribute('data-folder-state', 'shown');
        img.setAttribute('alt', '');
      }
    });
  }
  async function addPictures(files) {
    for (var i = 0; i < files.length; i++) await addPicture(files[i]);
  }
  var picturesIn = function (list) {
    return Array.prototype.filter.call(list || [], function (f) { return f && /^image\//.test(f.type || ''); });
  };

  doc.addEventListener('change', function (e) {
    var file = e.target;
    if (!file.matches || !file.matches('[data-rt-file]') || !file.files || !file.files[0]) return;
    addPicture(file.files[0]);
  });

  // HTML from outside (pasted or dropped) enters the editor only cleaned by the sanitiser: what the toolbar can make,
  // no style, no script, no foreign picture (JRN-0010).
  function insertClean(markup) {
    var clean = CM.parts.journal.folderPictures(CM.richtext.clean(markup));
    if (clean) doc.execCommand('insertHTML', false, clean);
    CM.pictures.show(view(), CM.shell.storage);
  }

  doc.addEventListener('paste', function (e) {
    var editor = editorOf();
    if (!editor || !editor.contains(e.target)) return;
    var cd = e.clipboardData;
    if (!cd) return;
    var files = picturesIn(cd.files);
    if (files.length) { e.preventDefault(); addPictures(files); return; }
    var markup = cd.getData('text/html');
    if (markup) { e.preventDefault(); insertClean(markup); return; }
    var plain = cd.getData('text/plain');
    if (plain) { e.preventDefault(); doc.execCommand('insertText', false, plain); }
  });

  doc.addEventListener('dragover', function (e) {
    var editor = editorOf();
    if (editor && editor.contains(e.target) && e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) e.preventDefault();
  });
  doc.addEventListener('drop', function (e) {
    var editor = editorOf();
    if (!editor || !editor.contains(e.target) || !e.dataTransfer) return;
    var files = picturesIn(e.dataTransfer.files), markup = e.dataTransfer.getData('text/html');
    if (!files.length && !markup) return;
    e.preventDefault();
    // the cursor where the picture was dropped
    var range = doc.caretRangeFromPoint ? doc.caretRangeFromPoint(e.clientX, e.clientY) : null;
    if (range) { var sel = root.getSelection(); sel.removeAllRanges(); sel.addRange(range); saved = range.cloneRange(); }
    if (files.length) addPictures(files); else { editor.focus(); insertClean(markup); }
  });

  // Sending the notes: the editor's HTML with each picture of the folder as images/<id>.<ext> (its blob: address is
  // only the page's) and anything else that is not one dropped; the service cleans it again. Before the shell reads
  // the form (capture), as the original's submit listener.
  doc.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form.matches || !form.matches('form[data-rich-form]')) return;
    var editor = form.querySelector('[data-rt-editor]'), input = form.querySelector('[data-rt-input]');
    if (!editor || !input) return;
    // a copy in a document of its own, which loads nothing: an <img> of the page would ask for images/… at once
    var copy = doc.implementation.createHTMLDocument('').importNode(editor, true);
    Array.prototype.forEach.call(copy.querySelectorAll('img'), function (img) {
      var path = CM.pictures.folderPath(img.getAttribute('data-folder-src'));
      if (!path) { img.remove(); return; }
      var alt = img.getAttribute('alt') || '';
      Array.prototype.slice.call(img.attributes).forEach(function (a) { img.removeAttribute(a.name); });
      img.setAttribute('src', path);
      img.setAttribute('alt', alt);
    });
    input.value = copy.innerHTML;
  }, true);

  /* ---------------- the link picker (CTR-0019) ---------------- */

  // The fields a token goes into outside the editor: the description of the entry form and of the Log modal.
  function fields() { return [doc.getElementById('id_description'), doc.getElementById('id_body')].filter(Boolean); }
  doc.addEventListener('focusin', function (e) { if (fields().indexOf(e.target) >= 0) lastField = e.target; });

  doc.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-link-token]');
    if (!b) return;
    var token = b.getAttribute('data-link-token'), editor = editorOf();
    if (editor) { restore(); doc.execCommand('insertText', false, token); return; }
    var all = fields();
    var field = lastField && all.indexOf(lastField) >= 0 ? lastField : all[all.length - 1];
    if (!field) return;
    var r = links.insertToken(field.value, field.selectionStart, field.selectionEnd, token);
    if (field.maxLength > 0 && r.text.length > field.maxLength) return; // the description is at most 300 characters
    field.value = r.text;
    field.focus();
    field.setSelectionRange(r.caret, r.caret);
  });

  // The search: as one types (after 300 ms) and when the kind changes, as the original's hx-get; Enter searches and
  // does not send the form around it.
  var timer = null;
  function search(picker) {
    var results = picker.querySelector('.link-results'), kind = picker.querySelector('select[name="kind"]'), q = picker.querySelector('input[name="q"]');
    if (!results || !kind || !q || !CM.shell.repo) return;
    CM.html.put(results, CM.parts.journal.linkResults(CM.shell.repo.model, kind.value, q.value));
  }
  doc.addEventListener('input', function (e) {
    var picker = e.target.closest && e.target.closest('[data-link-picker]');
    if (!picker || e.target.name !== 'q') return;
    clearTimeout(timer);
    timer = setTimeout(function () { search(picker); }, 300);
  });
  doc.addEventListener('change', function (e) {
    var picker = e.target.closest && e.target.closest('[data-link-picker]');
    if (picker && e.target.name === 'kind') search(picker);
  });
  doc.addEventListener('keydown', function (e) {
    var picker = e.target.closest && e.target.closest('[data-link-picker]');
    if (picker && e.key === 'Enter' && e.target.name === 'q') { e.preventDefault(); clearTimeout(timer); search(picker); }
  });
})(typeof self !== 'undefined' ? self : globalThis);
