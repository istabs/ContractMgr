/*
 * The shell of the application (DOM): opening a data folder, the menubar, the routes, the messages, refreshing on
 * focus, and the handling of every click and form of the pages by delegation (no inline handler: SEC-0003).
 * The decisions are in pure modules tested under Node (ui/router, ui/who, ui/errors, ui/table, ui/forms, ui/html,
 * ui/folders, return-to-core); this file wires them to the page. How a page plugs in: Architecture.md, "How a page
 * is built".
 */
// @relation(STO-0001, scope=file)
// @relation(STO-0002, scope=file)
// @relation(STO-0003, scope=file)
// @relation(STO-0004, scope=file)
// @relation(STO-0005, scope=file)
// @relation(STO-0006, scope=file)
// @relation(STO-0007, scope=file)
// @relation(STO-0014, scope=file)
// @relation(UI-0003, scope=file)
// @relation(UI-0014, scope=file)
// @relation(UI-0017, scope=file)
// @relation(SEC-0003, scope=file)
(function () {
  'use strict';
  var CM = window.CM, H = CM.html, html = H.html, R = CM.router, W = CM.who, E = CM.errors, F = CM.forms;
  var DLG = CM.dialog, DP = CM.detailPanel, FOLDERS = CM.folders, RT = window.ReturnToCore;
  var $ = function (id) { return document.getElementById(id); };
  var view = $('view'), messages = $('messages'), banner = $('banner');
  // shown from the start, also before a folder is open (UI-0030)
  $('version').textContent = 'v' + CM.version;

  var shell = {
    repo: null, storage: null, folder: null, demo: false, readOnly: false, who: null,
    route: null, page: null, formState: null, busy: false, dirty: false, panel: null, remembered: null
  };
  CM.shell = shell; // for the console and the tests in a browser

  /* ---------------- messages (UI-0003): confirmations become toasts (toast.js), errors stay ---------------- */

  function clearMessages() { messages.textContent = ''; refreshError = null; }

  // `tag`: success or info (a toast) or error (stays in the page until the next action); `links`: [{href, label}];
  // `choose`: a button to choose the data folder again (it is gone, STO-0037). Returns the message's element.
  function say(text, tag, links, choose) {
    var el = document.createElement('div');
    H.put(el, html`<p class="msg ${tag || 'success'}" role="status">${text}${links && links.length ? html` Change it in: ${H.join(links.map(function (l) {
      return html`<a href="${l.href}">${l.label}</a>`;
    }), ', ')}` : ''}${choose && CM.storage.canPick ? html` <button type="button" data-action="choose-folder">Choose the folder again…</button>` : ''}</p>`);
    var node = el.firstChild;
    messages.appendChild(node);
    // toast.js turns the confirmations it finds after a swap into toasts (it is the original's, unchanged)
    messages.dispatchEvent(new CustomEvent('htmx:afterSwap', { bubbles: true }));
    return node;
  }

  /* ---------------- the menubar ---------------- */

  function today() { try { return CM.services.common.today(shell.repo); } catch (e) { return null; } }

  // @relation(STO-0007, scope=function)
  // @relation(STO-0014, scope=function)
// @relation(STO-0033, scope=file)
// @relation(STO-0034, scope=file)
// @relation(STO-0035, scope=file)
// @relation(STO-0037, scope=file)
// @relation(STO-0044, scope=file)
// @relation(STO-0045, scope=file)
// @relation(UI-0019, scope=file)
// @relation(UI-0020, scope=file)
// @relation(UI-0021, scope=file)
// @relation(UI-0022, scope=file)
// @relation(SEC-0004, scope=file)
  function paintBar() {
    var open = !!shell.repo, nav = $('main-nav'), tenant = $('tenant'), who = $('who'), problems = $('problems-link');
    nav.hidden = tenant.hidden = who.hidden = !open;
    problems.hidden = true;
    if (!open) return;
    var m = shell.repo.model;
    tenant.textContent = m.settings.organisation || shell.storage.name;
    tenant.title = 'Data folder: ' + shell.storage.name;
    var n = 0;
    try { n = CM.services.todos.counts(m, today())[0]; } catch (e) { n = 0; }
    // the number of open todos on the menu's Todos entry
    // @relation(TOD-0011, scope=line)
    H.put($('nav-todos'), html`Todos${n ? html` <span class="badge">${n}</span>` : ''}`);
    var count = m.problems.length;
    if (count) {
      var errors = m.problems.filter(function (p) { return p.level === 'error'; }).length;
      problems.hidden = false;
      problems.className = 'problems-link' + (errors ? ' has-errors' : '');
      problems.textContent = '⚠ ' + count + (count === 1 ? ' problem' : ' problems');
      problems.title = errors + (errors === 1 ? ' error, ' : ' errors, ') + (count - errors) + (count - errors === 1 ? ' warning' : ' warnings') + ' in the data folder';
    }
    var actor = W.actor(m, shell.who);
    var options = W.options(m, CM.names.compare_lower_icu);
    H.put(who, html`<select data-who aria-label="Who am I?" title="Who you are: signs journal entries and changes of state; your role decides what the page shows. Kept in this browser only: it is not a sign-in.">
<option value=""${H.attr('selected', !actor.person)}>Who am I?</option>
${options.map(function (o) { return html`<option value="${o.id}"${H.attr('selected', o.id === actor.person)}>${o.label}</option>`; })}
</select> · ${W.roleText(m, actor)}${shell.readOnly ? ' · read only' : ''}`);
  }

  function paintBanner() {
    if (!shell.repo) { banner.textContent = ''; return; }
    if (shell.demo) {
      H.put(banner, html`<p class="banner demo" role="note"><strong>Demonstration.</strong> The example data, in memory: you can change
them, nothing is saved anywhere, and reloading the page starts again from the example. <a href="${location.pathname}">Leave the demonstration</a></p>`);
    } else if (shell.readOnly) {
      H.put(banner, html`<p class="banner read-only" role="note"><strong>Read only.</strong> This browser can't write a folder, so
"${shell.storage.name}" is open for reading only and no control changes a record. The pages show the folder as it was when it
was chosen: a change made to it since shows once it is chosen again, and reloading the page asks for it again. To edit, open it in
Chrome or Edge.</p>`);
    } else banner.textContent = '';
  }

  /* ---------------- return to the view one came from (UI-0014), with the hash's path and query ---------------- */

  var STACK = 'returnTo';
  function loadStack() { try { return RT.clean(JSON.parse(sessionStorage.getItem(STACK))); } catch (e) { return []; } }
  function saveStack(s) { try { sessionStorage.setItem(STACK, JSON.stringify(s)); } catch (e) { /* not kept: links keep their own address */ } }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  function panelUrl() {
    var p = view.querySelector('#detail-panel');
    return p && !p.hidden ? p.getAttribute('data-panel-url') || '' : '';
  }

  // @relation(UI-0014, scope=function)
  function leaving(a) {
    var href = a.getAttribute('href') || '';
    if (href.indexOf('#/') !== 0 || !shell.route) return;
    var inner = {};
    view.querySelectorAll('[data-keep-scroll]').forEach(function (box) { inner[box.getAttribute('data-keep-scroll')] = [box.scrollLeft, box.scrollTop]; });
    saveStack(RT.leave(loadStack(), shell.route.url, window.scrollY, R.parse(href).url, inner, panelUrl()));
  }

  // After a view is drawn: scroll back to where it was left, point "‹ Back" links at the view to go back to.
  function arrived(route, isNew) {
    var stack = loadStack(), back = RT.arrive(stack, route.url);
    if (back.scroll !== null) {
      saveStack(back.stack);
      // the panel first, as the original's return-to.js: the page with it is as tall as it was when it was left, so
      // the scroll is not cut (it puts the view back: the item is marked, not scrolled to)
      if (back.panel && shell.panel) shell.panel.reopen(back.panel, { restore: true });
      window.scrollTo(0, back.scroll);
      view.querySelectorAll('[data-keep-scroll]').forEach(function (box) {
        var at = back.inner[box.getAttribute('data-keep-scroll')];
        if (at) { box.scrollLeft = at[0]; box.scrollTop = at[1]; }
      });
      stack = back.stack;
    } else if (isNew) window.scrollTo(0, 0);
    view.querySelectorAll('a[data-back], a[data-back-own]').forEach(function (a) {
      var target = a.hasAttribute('data-back') ? RT.backTarget(stack, route.url) : RT.backTargetOwn(stack, R.parse(a.getAttribute('href')).url);
      if (target) a.setAttribute('href', '#' + target);
    });
  }

  /* ---------------- views ---------------- */

  function pageOf(route) {
    if (route.name === 'notfound') return CM.pages.notfound;
    return CM.pages[route.name] || CM.pages.placeholder;
  }

  // What a page is given (Architecture.md, "How a page is built").
  // `redraw`: the view is drawn again where it stands (a refresh, an action, "Who am I?"), not reached by navigation.
  function context(route, inPanel, redraw) {
    var m = shell.repo.model, actor = W.actor(m, shell.who);
    return {
      repo: shell.repo, model: m, route: route, actor: actor, can: W.permissions(actor, shell.readOnly),
      readOnly: shell.readOnly, demo: shell.demo, folderName: shell.storage.name, folderKey: shell.folder, version: CM.version,
      panel: !!inPanel, redraw: !!redraw,
      form: shell.formState && shell.formState.url === route.url ? shell.formState : null,
      today: today, href: R.href, withQuery: function (changes, keepPage) { return R.withQuery(route, changes, keepPage); },
      back: function (fallback) { var t = RT.backTarget(loadStack(), route.url); return t ? '#' + t : fallback; },
      // the view of page `hash` left last, with its sort, search and page (UI-0014), else `hash` itself
      backTo: function (hash) { var t = RT.backTargetOwn(loadStack(), R.parse(hash).url); return t ? '#' + t : hash; },
      run: run, done: done, say: say, go: go, render: rerender
    };
  }

  // A page that is drawn by a script (the Gantt, Budget, Priority map and Activity report, M8b) has `mount(view, ctx)`:
  // called once its markup is in the document, it returns what undoes it, called before the view is drawn again or left.
  var unmountPage = null;
  function unmount() {
    var fn = unmountPage;
    unmountPage = null;
    if (fn) { try { fn(); } catch (e) { console.error(e); } }
  }

  function draw(target, route, inPanel, redraw) {
    var page = pageOf(route), ctx = context(route, inPanel, redraw), body;
    try {
      body = page.render(ctx);
      document.title = (page.title ? page.title(ctx) : 'ContractMgr') + ' · ' + (shell.repo.model.settings.organisation || shell.storage.name);
    } catch (e) {
      console.error(e);
      body = html`<h1>This page could not be shown</h1><p class="msg error">${e && e.message ? e.message : String(e)}</p>`;
    }
    if (CM.pictures) { // the blob: addresses of the pictures of the view replaced, and of its side panel
      CM.pictures.release(target);
      var inner = inPanel ? null : target.querySelector('#detail-panel');
      if (inner) CM.pictures.release(inner);
    }
    H.put(target, inPanel ? html`${DP.bar('#' + route.url)}${body}` : body);
    if (CM.pictures) CM.pictures.show(target, shell.storage); // the pictures of the notes, read from the folder (JRN-0009)
    if (!inPanel && body && page.mount) {
      try { unmountPage = page.mount(target, ctx) || null; } catch (e) { console.error(e); H.put(target, html`<h1>This page could not be drawn</h1><p class="msg error">${e && e.message ? e.message : String(e)}</p>`); }
    }
    return { page: page, ctx: ctx };
  }

  // Draw the current route; `isNew`: reached by navigation (scroll to the top, or back to where it was left).
  // The same view drawn again keeps its side panel open on the item it shows (UI-0026); otherwise the panel is closed.
  // @relation(UI-0026, scope=function)
  function render(isNew) {
    if (!shell.repo) return;
    var route = R.parse(location.hash);
    var before = !isNew && shell.panel && shell.route && shell.route.url === route.url ? shell.panel.state() : null;
    shell.route = route;
    document.body.classList.remove('has-panel'); // the view is drawn with its panel closed; wire() opens it again
    unmount();
    var drawn = draw(view, route, false, !isNew);
    shell.page = drawn.page;
    // errors of a refused form that none of its fields shows (errors.leftOver)
    if (shell.formState && shell.formState.url === route.url && !shell.formState.shown) {
      shell.formState.shown = true;
      var left = E.leftOver(shell.formState.errors, shell.formState.fields || []);
      if (left) say(left, 'error');
    }
    shell.panel = DP.wire(view, function (panel, hash) { draw(panel, R.parse(hash), true); }, before);
    shell.dirty = false;
    arrived(route, isNew);
  }
  function rerender() { render(false); }

  function go(hash) {
    if (hash === null || hash === undefined) { rerender(); return; }
    if (location.hash === hash || (hash === '#/' && !location.hash)) rerender(); else location.hash = hash;
  }

  // After an action that succeeded: a confirmation, and the view to show (null: this one, drawn again).
  function done(text, hash, tag) {
    shell.formState = null;
    shell.dirty = false;
    if (text) say(text, tag || 'success');
    paintBar();
    go(hash === undefined ? null : hash);
  }

  /* ---------------- running a service: one way to show every refusal (ui/errors.js) ---------------- */

  // The repository with every save forced: "Overwrite" after a conflict (STO-0006).
  function forcing(repo) {
    var p = Object.create(repo);
    p.save = function (changes, opts) { return repo.save(changes, Object.assign({}, opts, { force: true })); };
    p.refresh = function (opts) { return repo.refresh(opts); };
    p.load = function () { return repo.load(); };
    return p;
  }

  // What the form being saved held when it was drawn from the records (set when it is submitted): a form drawn again with
  // what was typed keeps the first one, or what was typed would count as what the folder had (STO-0045).
  var formBase = {};
  function baseOf(name, form) {
    var s = shell.formState;
    return s && s.name === name && s.url === shell.route.url && s.base ? s.base : F.initial(form);
  }

  // The folder was read again after a conflict that can't be overwritten: the form is drawn again with what the person
  // had changed in it, over the records as they are now. Returns whether it could be (the form may be gone with its
  // record, or belong to no page's form at all).
  // @relation(STO-0045, scope=function)
  function keepTyped(opts) {
    var form = opts.form ? view.querySelector('form[data-form="' + opts.form + '"]') : null; // just drawn from the folder
    if (!form) return false;
    var now = F.initial(form);
    shell.formState = { url: shell.route.url, name: opts.form, values: F.merged(opts.values || {}, formBase, now), errors: {},
      fields: opts.fields || [], base: now, shown: true };
    rerender();
    shell.dirty = true; // not saved: the window's focus leaves the folder and the form as they are (STO-0035)
    return true;
  }

  // `fn(repo)` calls a service; opts {form, values, fields}: the form to show again with the errors of a FormError.
  // Returns the service's result (true when it gives none), or false when it was refused.
  // @relation(STO-0006, scope=function)
  // @relation(UI-0003, scope=function)
  async function run(fn, opts) {
    opts = opts || {};
    if (shell.busy) return false; // a second click while the first runs
    shell.busy = true;
    clearMessages();
    try {
      var result = await fn(shell.repo);
      return result === undefined ? true : result;
    } catch (e) {
      return await failed(e, fn, opts);
    } finally {
      shell.busy = false;
    }
  }

  async function failed(e, fn, opts) {
    var d = E.describe(e, shell.repo.model);
    if (d.unexpected) console.error(e);
    if (d.show === 'form' && opts.form) {
      shell.formState = { url: shell.route.url, name: opts.form, values: opts.values || {}, errors: d.errors, fields: opts.fields || [], base: formBase };
      rerender();
      return false;
    }
    if (d.show === 'conflict') {
      var choice = await DLG.conflict(d.text, d.overwrite);
      if (choice === 'overwrite' && d.overwrite) {
        try { var r = await fn(forcing(shell.repo)); return r === undefined ? true : r; } catch (e2) { return await failed(e2, fn, opts); }
      }
      if (choice === 'reload') {
        try { await shell.repo.refresh(); } catch (e3) { say(E.describe(e3).text, 'error'); }
        shell.formState = null;
        paintBar();
        rerender();
        // @relation(STO-0044, scope=line)
        if (!d.overwrite && keepTyped(opts)) say('The folder was read again; your change was not saved. The form keeps what you typed: check it and save again.', 'info');
        else say('The folder was read again; your change was not saved.', 'info');
      }
      return false;
    }
    say(d.text, 'error', d.links, d.gone);
    // written in part: a form keeps what was typed, as its record was not written (STO-0020)
    // @relation(STO-0020, scope=line)
    if (d.keep && opts.form) shell.formState = { url: shell.route.url, name: opts.form, values: opts.values || {}, errors: {}, fields: opts.fields || [], base: formBase, shown: true };
    if (d.reload) { paintBar(); rerender(); } // the folder was read again, or written in part: show it as it is
    return false;
  }

  /* ---------------- refresh when the window gets the focus (STO-0006) ---------------- */

  var refreshing = false, refreshError = null; // the message of a reading that failed, removed once one succeeds
  // @relation(STO-0006, scope=function)
  async function refreshNow() {
    if (!shell.repo || refreshing || shell.busy || document.querySelector('dialog[open]')) return;
    // a form being typed in keeps the folder as it was read when the form was drawn: reading it again now would make
    // its save compare with the new texts and overwrite a colleague's change without asking (STO-0035); the save
    // finds the change itself and asks to reload or overwrite
    if (shell.dirty) return;
    refreshing = true;
    var before = shell.repo.model;
    try {
      await shell.repo.refresh();
      if (refreshError) { refreshError.remove(); refreshError = null; } // the folder can be read again (F10)
      if (shell.repo.model === before) return;
      paintBar();
      if (shell.dirty) say('Files of the data folder changed outside the application. The page shows them once this form is saved or left.', 'info');
      else { rerender(); say('The data folder changed outside the application; the page shows it now.', 'info'); }
    } catch (e) {
      // @relation(STO-0037, scope=line)
      var failure = E.readFailed(e, shell.storage.name, 'refresh');
      if (refreshError) refreshError.remove();
      refreshError = say(failure.text, 'error', null, failure.gone);
    } finally {
      refreshing = false;
    }
  }
  window.addEventListener('focus', refreshNow);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refreshNow(); });

  /* ---------------- a new version of the application (UI-0028) ---------------- */

  // sw-register.js says that a new version is ready. Nothing is open on the start view: it reloads. Elsewhere the page
  // offers to reload, and asks first when that loses something (a form being typed in, the demonstration's changes).
  // @relation(UI-0028, scope=function)
  function updateReady() {
    if (!shell.repo && !shell.busy && !document.querySelector('dialog[open]')) { location.reload(); return; }
    H.put($('update'), html`<p class="banner update" role="status"><strong>A new version of ContractMgr is ready.</strong>
Reload the page to use it; the page may then ask to reopen the data folder. <button type="button" data-action="reload-app">Reload</button></p>`);
  }
  // @relation(UI-0028, scope=function)
  async function reloadApp() {
    var loses = shell.dirty ? 'The form has changes that are not saved: reloading the page loses them.'
      : shell.demo ? 'Reloading starts the demonstration again from the example data: the changes made in it are lost.' : '';
    if (loses && !(await DLG.confirm(loses + ' Reload anyway?', { danger: true, ok: 'Reload' }))) return;
    location.reload();
  }
  document.addEventListener('cm-update', updateReady);

  /* ---------------- opening a folder (STO-0001, STO-0003, STO-0004, STO-0005) ---------------- */

  function showStart(error) {
    unmount();
    shell.repo = null; shell.storage = null; shell.route = null;
    document.body.classList.remove('has-panel');
    paintBar(); paintBanner(); clearMessages();
    document.title = 'ContractMgr';
    var r = shell.remembered;
    if (CM.pictures) CM.pictures.release(view);
    H.put(view, html`<div class="start">
<h1>ContractMgr</h1>
<p>Contracts, tenders, their journals and budgets, kept as text files in a folder of your computer: no server and no database.
Choose the data folder to work with. <span class="muted">Version ${CM.version}.</span></p>
${error ? html`<p class="msg error">${error}</p>` : ''}
${r ? html`<p><button type="button" class="default" data-action="reopen-folder">Reopen folder “${r.name}”</button></p>` : ''}
${CM.storage.canPick
    ? html`<p><button type="button" data-action="choose-folder">${r ? 'Choose another folder…' : 'Choose a folder…'}</button>
<span class="muted">The folder is read and written; the browser asks to allow it.</span></p>`
    : html`<p class="banner read-only">This browser can't write a folder (only Chrome and Edge can), so a folder opens for reading only and no control changes a record.</p>
<p><label class="button">Open a folder (read only)…<input type="file" webkitdirectory multiple hidden data-change="open-files"></label></p>`}
<p><a href="?demo">Try it with the example data</a> <span class="muted">(a demonstration in memory: nothing is saved)</span></p>
</div>`);
  }

  // @relation(STO-0001, scope=function)
  async function open(storage, folderKey, opts) {
    opts = opts || {};
    var repo = new CM.repo.Repo(storage);
    try {
      await repo.load();
    } catch (e) {
      showStart(E.readFailed(e, storage.name, 'load').text); // a folder gone is said so, with Reopen and Choose (STO-0037)
      return;
    }
    shell.repo = repo; shell.storage = storage; shell.folder = folderKey; shell.demo = !!opts.demo; shell.readOnly = !!storage.readOnly;
    shell.formState = null;
    try { shell.who = localStorage.getItem(W.key(folderKey)); } catch (e) { shell.who = null; }
    paintBar(); paintBanner(); clearMessages();
    render(true);
  }

  async function chooseFolder() {
    try {
      var picked = await FOLDERS.pick();
      shell.remembered = { key: picked.key, name: picked.handle.name, handle: picked.handle };
      await open(new CM.storage.FolderStorage(picked.handle), 'folder:' + picked.key);
    } catch (e) {
      if (e && e.name === 'AbortError') return; // the chooser was closed
      showStart('Could not use the folder: ' + (e && e.message ? e.message : String(e)));
    }
  }

  // @relation(STO-0003, scope=function)
  async function reopenFolder() {
    var r = shell.remembered;
    if (!r) return;
    try {
      await FOLDERS.reopen(r);
      await open(new CM.storage.FolderStorage(r.handle), 'folder:' + r.key);
    } catch (e) {
      showStart(e && e.message ? e.message : String(e));
    }
  }

  // @relation(STO-0004, scope=function)
  function openFiles(input) {
    if (!input.files || !input.files.length) return;
    var storage = new CM.storage.FileListStorage(input.files);
    open(storage, 'files:' + storage.name);
  }

  function closeFolder() {
    if (shell.demo) { location.href = location.pathname; return; }
    showStart();
  }

  /* ---------------- events, by delegation (SEC-0003) ---------------- */

  // The page and the context of the element: the side panel draws another route than the view.
  function owner(el) {
    var panel = el.closest && el.closest('#detail-panel');
    var route = panel ? R.parse('#' + panel.getAttribute('data-panel-url')) : shell.route;
    return { page: pageOf(route), ctx: context(route, !!panel) };
  }

  // An action of the page that owns `el`, called by a script of the page rather than by a click (the notes editor
  // gives a picture's bytes: journal.js 'rt-picture'). Returns what the action returns, or null.
  shell.invoke = async function (el, name, arg) {
    if (!shell.repo || !el) return null;
    var o = owner(el), fn = o.page.actions && Object.prototype.hasOwnProperty.call(o.page.actions, name) ? o.page.actions[name] : null;
    return fn ? fn(o.ctx, el, arg) : null;
  };

  var SHELL_ACTIONS = { 'choose-folder': chooseFolder, 'reopen-folder': reopenFolder, 'close-folder': closeFolder, 'reload-app': reloadApp };

  document.addEventListener('click', async function (ev) {
    if (ev.defaultPrevented) return;
    var a = ev.target.closest && ev.target.closest('a[href]');
    // a link that is an action of the page (the "+" of a journal opens a modal) leaves nothing
    if (a && !ev.button && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey && !a.hasAttribute('data-back') && !a.hasAttribute('data-back-own') &&
      !a.hasAttribute('data-action')) leaving(a);
    var el = ev.target.closest && ev.target.closest('[data-action]');
    if (!el || el.tagName === 'INPUT') return;
    var name = el.getAttribute('data-action');
    ev.preventDefault();
    if (el.hasAttribute('data-confirm') && !(await DLG.confirm(el.getAttribute('data-confirm'), { danger: true }))) return;
    if (Object.prototype.hasOwnProperty.call(SHELL_ACTIONS, name)) { SHELL_ACTIONS[name](); return; }
    if (!shell.repo) return;
    var o = owner(el), fn = o.page.actions && Object.prototype.hasOwnProperty.call(o.page.actions, name) ? o.page.actions[name] : null;
    if (fn) await fn(o.ctx, el, ev);
  });

  document.addEventListener('submit', async function (ev) {
    var form = ev.target;
    if (!form || !form.matches || !form.matches('form[data-form]')) return;
    ev.preventDefault(); // nothing is sent anywhere (the policy forbids it: form-action 'none')
    if (!shell.repo) return;
    var name = form.getAttribute('data-form'), o = owner(form), values = F.values(form);
    // the button pressed, with its name and value, as a browser sends it (the distribution's mode, a period's Delete)
    // @relation(CTR-0034, scope=line)
    var by = ev.submitter;
    if (by && by.name && !by.disabled && by.form === form) values[by.name] = by.value;
    if (name === 'table-filter') { go(R.withQuery(o.ctx.route, { q: values.q || '' })); return; }
    if (form.hasAttribute('data-confirm') && !(await DLG.confirm(form.getAttribute('data-confirm'), { danger: true }))) return;
    var fn = o.page.forms && Object.prototype.hasOwnProperty.call(o.page.forms, name) ? o.page.forms[name] : null;
    if (!fn) return;
    if (!shell.busy) formBase = baseOf(name, form);
    await fn(o.ctx, values, form);
  });

  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.matches('select[data-who]')) {
      // @relation(STO-0007, scope=function)
      shell.who = t.value || null;
      try { if (shell.who) localStorage.setItem(W.key(shell.folder), shell.who); else localStorage.removeItem(W.key(shell.folder)); } catch (e) { /* this page only */ }
      paintBar();
      rerender();
    } else if (t.matches('input[data-change="open-files"]')) openFiles(t);
  });

  document.addEventListener('input', function (ev) {
    if (ev.target.closest && ev.target.closest('#view form[data-form]:not([data-form="table-filter"])')) shell.dirty = true;
  });

  // A page that saves by itself (the grid of real dates) sets shell.settled: a promise while its changes are being
  // saved, null when none is. The next page waits for them: a save that ended under a form already drawn would read
  // the folder again, and the form would no longer see what somebody else changed (STO-0035).
  // @relation(STO-0035, scope=function)
  // @relation(TND-0034, scope=function)
  window.addEventListener('hashchange', async function () {
    if (!shell.repo) return;
    clearMessages();
    var saving = shell.settled ? shell.settled() : null;
    if (saving) await saving;
    if (!shell.repo) return;
    if (shell.formState && shell.route && shell.formState.url !== R.parse(location.hash).url) shell.formState = null;
    document.body.classList.remove('has-panel');
    render(true);
  });

  // The menubar's height for what sticks below it (UI-0017), as the original's topbar.js.
  // @relation(UI-0017, scope=function)
  (function () {
    var bar = document.querySelector('header.top');
    function publish() { document.documentElement.style.setProperty('--top-h', bar.getBoundingClientRect().height + 'px'); }
    publish();
    if (window.ResizeObserver) new ResizeObserver(publish).observe(bar); else window.addEventListener('resize', publish);
  })();

  /* ---------------- start ---------------- */

  (async function start() {
    var query = new URLSearchParams(location.search);
    if (query.has('demo')) { await open(CM.storage.demoStorage(CM.exampleData), 'demo', { demo: true }); return; }
    var list = await FOLDERS.load();
    shell.remembered = list[0] || null;
    if (shell.remembered && CM.storage.canPick && (await FOLDERS.permission(shell.remembered)) === 'granted') {
      await open(new CM.storage.FolderStorage(shell.remembered.handle), 'folder:' + shell.remembered.key);
      return;
    }
    if (!CM.storage.canPick) shell.remembered = null;
    showStart();
  })();
})();
