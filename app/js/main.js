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
// @relation(UI-0032, scope=file)
// @relation(STO-0047, scope=file)
// @relation(STO-0050, scope=file)
// @relation(SEC-0003, scope=file)
// @relation(INT-0007, scope=file)
// @relation(INT-0008, scope=file)
// @relation(INT-0009, scope=file)
(function () {
  'use strict';
  var CM = window.CM, H = CM.html, html = H.html, R = CM.router, W = CM.who, E = CM.errors, F = CM.forms;
  var DLG = CM.dialog, DP = CM.detailPanel, FOLDERS = CM.folders, TF = CM.tasksFolder, RT = window.ReturnToCore;
  var $ = function (id) { return document.getElementById(id); };
  var own = function (o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); };
  var view = $('view'), messages = $('messages'), banner = $('banner');
  // shown from the start, also before a folder is open (UI-0030)
  $('version').textContent = 'v' + CM.version;

  // visit: counts the views reached by navigation, so that an action that ends after the person left its view knows it;
  // day: the day the view was drawn on; drawn: the models it was drawn from; stale: a folder was read again since and
  // the view was not drawn ('data', or 'tasks' when it is only the folder of its own of the tasks); reading, idle: promises, while the folder is read again and while an action runs;
  // formState: what was typed in a form and is not saved; refused: the one the view was drawn with; submitted: the form
  // being saved; dirty: something typed would be lost; chosen: a list of choices was only left with the keyboard;
  // apart: the folder of its own for the tasks that this browser remembers for the data folder (INT-0007), or null:
  // {name, handle, repo, why}: repo null when it could not be opened, and `why` ('permission', 'unused' or a text).
  var shell = {
    repo: null, storage: null, folder: null, demo: false, readOnly: false, who: null,
    apart: null, route: null, page: null, visit: 0, day: null, drawn: [], stale: false, idle: null,
    formState: null, refused: null, submitted: null, busy: false, dirty: false, chosen: false, panel: null, remembered: null, title: 'ContractMgr', waiting: 0, alertsShown: ''
  };
  CM.shell = shell; // for the console and the tests in a browser

  /* ---------------- messages (UI-0003): confirmations become toasts (toast.js), errors stay ---------------- */

  // the message of a reading that failed, of the data folder ('data') and of the tasks folder ('tasks'): {text, el},
  // removed once one succeeds
  var unread = {};
  function clearMessages() { messages.textContent = ''; unread = {}; }

  // What a message offers to do (Undo, Put back what I typed): number -> {run(ctx), tasks}. A toast outlives the next
  // action, so the last ones are kept, and its page: `tasks` says that a page of tasks offered it (INT-0007), and `repo`
  // from which folder.
  var offers = new Map(), lastOffer = 0;
  function offer(button) {
    offers.set(String(++lastOffer), { run: button.run, tasks: !!button.tasks, repo: button.tasks ? tasksRepo() : null });
    if (offers.size > 20) offers.delete(offers.keys().next().value);
    return lastOffer;
  }

  // `tag`: success or info (a toast), error or warning (stays in the page until the next action); `links`: [{href,
  // label}]; `choose`: a button to choose the data folder again (it is gone, STO-0037), or, 'tasks', that of the tasks;
  // `button`: {label, run(ctx), tasks},
  // something to do about it. Returns the message's element.
  // @relation(UI-0003, scope=function)
  // @relation(UI-0033, scope=function)
  function say(text, tag, links, choose, button) {
    var el = document.createElement('div');
    H.put(el, html`<p class="msg ${tag || 'success'}" role="status">${text}${links && links.length ? html` Change it in: ${H.join(links.slice(0, 20).map(function (l) {
      return html`<a href="${l.href}">${l.label}</a>`;
    }), ', ')}${links.length > 20 ? ' and ' + (links.length - 20) + ' more' : ''}` : ''}${choose && CM.storage.canPick ? html` <button type="button" data-action="${choose === 'tasks' ? 'connect-tasks' : 'choose-folder'}">${choose === 'tasks' ? 'Choose the tasks folder again…' : 'Choose the folder again…'}</button>` : ''}${button
      ? html` <button type="button" data-action="offer" data-offer="${offer(button)}">${button.label}</button>` : ''}</p>`);
    var node = el.firstChild;
    messages.appendChild(node);
    // toast.js turns the confirmations it finds after a swap into toasts (the event is the original's)
    messages.dispatchEvent(new CustomEvent('htmx:afterSwap', { bubbles: true }));
    return node;
  }

  /* ---------------- the menubar ---------------- */

  function today(repo) { try { return CM.services.common.today(repo || shell.repo); } catch (e) { return null; } }
  // today of the contracts and of the tasks: a tasks folder has a time zone of its own
  function days() { var t = tasksSide(); return today() + (t && t.repo && !t.same ? ' ' + today(t.repo) : ''); }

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
  // The menu's Todos entry with the number of open todos; where tasks are on, Tasks, with the number that are overdue
  // or due today for the person. Apart from the rest of the bar: it changes with the clock, and drawing "Who am I?" again
  // would close it under the person's hand.
  // @relation(TOD-0011, scope=function)
  // @relation(UI-0031, scope=function)
  function paintCounts() {
    if (!shell.repo) return;
    var m = shell.repo.model, entry = $('nav-todos'), on = tasksSide();
    entry.setAttribute('href', on ? '#/today' : '#/todos');
    if (on) {
      if (!on.connected) { H.put(entry, html`Tasks`); return; }
      var n = TABS.taskStatus.counts(on.repo.model, tasksActor(on).person, on.repo.instant()), all = n.overdue + n.today;
      H.put(entry, html`Tasks${all ? html` <span class="badge${n.overdue ? ' overdue' : ''}" title="${n.overdue} overdue, ${n.today} due today">${all}</span>` : ''}`);
      return;
    }
    var open = 0;
    try { open = CM.services.todos.counts(m, today())[0]; } catch (e) { open = 0; }
    H.put(entry, html`Todos${open ? html` <span class="badge">${open}</span>` : ''}`);
  }

  /* ---------------- alerts (app/js/alerts.js): the bell, the title, the page of alerts ---------------- */

  // The alerts are over the tasks where they are on and their folder is open, whichever folder that is; the state this
  // device keeps of them is under the key of the data folder, so that a notification finds the page that shows it.
  var alertsOver = null;
  var ALERTS = TABS.alerts ? TABS.alerts.create({ root: window, now: function () { return shell.repo ? tasksClock() : new Date().toISOString(); }, say: say, open: openAlert,
    changed: alertsChanged, minute: paintCounts, folder: function () { return shell.repo ? shell.folder : null; } }) : null;
  function tasksClock() { var repo = tasksRepo(); return (repo || shell.repo).instant(); }

  // Opened, or looked at again, after every drawing of the bar; closed where there are no tasks to remind of.
  // @relation(ALR-0009, scope=function)
  // @relation(INT-0015, scope=function)
  function paintAlerts() {
    if (!ALERTS) return;
    var side = tasksSide(), repo = side && side.connected ? side.repo : null;
    $('bell').hidden = !side;
    if (repo === alertsOver) { if (repo) ALERTS.look(); return; }
    alertsOver = repo;
    if (!repo) { ALERTS.close(); return; }
    unclean = null; // what is kept for the worker is written anew
    ALERTS.open({ repo: repo, key: shell.folder, demo: shell.demo, person: function () { var s = tasksSide(); return s && s.connected ? tasksActor(s).person || null : null; } });
  }

  // The tasks folder is taken away, or is another: what was left for the worker has its titles, which go, and the
  // notifications shown of it are closed. `anew`: the tasks are another folder's from now on, so what this device
  // showed and dismissed says nothing of them; its choices stay.
  // @relation(SEC-0006, scope=function)
  // @relation(INT-0015, scope=function)
  function dropAlerts(anew) {
    if (!ALERTS) return;
    var key = shell.folder, worker = window.navigator && window.navigator.serviceWorker;
    alertsOver = null;
    ALERTS.close();
    if (shell.demo) return;
    if (worker) {
      worker.ready.then(function (r) { return r.getNotifications(); }).then(function (all) {
        all.forEach(function (n) { if (n.data && n.data.folder === key) n.close(); });
      }).catch(function () { /* they stay until the person closes them */ });
    }
    if (!TABS.idb.here()) return;
    if (anew) {
      TABS.idb.update(TABS.alertsDevice.keyOf(key), function (kept) {
        if (!kept) return undefined;
        var out = { whose: kept.whose };
        if (kept.before !== undefined) out.before = kept.before;
        return out;
      }).catch(function () { /* the reminders of the folder before count as shown */ });
    }
    removeSnapshot(key);
  }

  // Removes what the worker would show of the data folder `key`; one the browser could not remove is said, and tried
  // again at each refresh until it is, or the reminders of a tasks folder are written over it.
  // @relation(SEC-0006, scope=function)
  var unclean = null;
  function removeSnapshot(key) {
    TABS.idb.update(TABS.alertsDevice.SNAPSHOT, function (kept) { return kept && kept.folder === key ? null : undefined; }).then(function () {
      if (unclean === key) unclean = null;
    }, function () {
      if (unclean !== key) say('This browser could not remove the reminders of the tasks folder that was here. It will try again.', 'warning');
      unclean = key;
    });
  }

  // Go where an alert leads, asking first when something typed would be lost; on the start view, once a folder is open.
  // @relation(ALR-0008, scope=function)
  async function openAlert(hash) {
    if (!shell.repo) { location.hash = hash; return; }
    if (!(await mayLose('opening the reminder'))) return;
    go(hash);
  }

  function paintTitle() { document.title = (shell.waiting ? '(' + shell.waiting + ') ' : '') + shell.title; }

  // `n` alerts wait. The page of alerts is drawn again when what it shows is no longer so, unless the person is busy in it.
  // @relation(ALR-0009, scope=function)
  function alertsChanged(n) {
    var bell = $('bell'), text = n === 0 ? 'Alerts' : 'Alerts: ' + n + (n === 1 ? ' reminder waits' : ' reminders wait'), v = JSON.stringify(ALERTS.view());
    shell.waiting = n;
    paintTitle();
    bell.title = text;
    bell.setAttribute('aria-label', text);
    H.put($('bell-count'), n ? html`<span class="badge overdue">${n}</span>` : html``);
    if (v === shell.alertsShown) return;
    shell.alertsShown = v;
    if (shell.repo && shell.route && shell.route.name === 'alerts' && !(shell.dirty && handling()) && !shell.busy && !document.querySelector('dialog[open]')) {
      var active = document.activeElement, inside = !!active && view.contains(active);
      again(); // a choice of this device not yet saved is kept
      if (inside && !view.contains(document.activeElement) && $('alerts-title')) $('alerts-title').focus(); // its line is gone
    }
  }

  // The second row of links, above the pages of tasks only.
  var TASK_LINKS = [['today', 'Today', ['today', 'overdue']], ['upcoming', 'Upcoming', ['upcoming']], ['tasks:list', 'Tasks', ['tasks:list', 'tasks:create', 'tasks:detail', 'tasks:edit', 'done']],
    ['board', 'Board', ['board']], ['calendar', 'Calendar', ['calendar']], ['lists:list', 'Lists', ['lists:list', 'lists:create', 'lists:edit']]];
  // @relation(INT-0004, scope=function)
  function paintTaskNav(route) {
    var nav = $('task-nav'), side = taskPage(route) ? tasksSide() : null, show = !!side;
    nav.hidden = !show;
    H.put(nav, show ? html`${H.join(TASK_LINKS.map(function (l) {
      return html`<a href="${R.href(l[0])}"${H.attr('aria-current', l[2].indexOf(route.name) >= 0 && 'page')}>${l[1]}</a>`;
    }), ' ')}${side.same ? '' : whoThere(side)}` : html``);
  }

  // Beside the links of the pages of tasks, with a folder of its own: which it is and who the person is in it (INT-0008).
  // @relation(INT-0008, scope=function)
  function whoThere(side) {
    if (!side.connected) return html` <span class="muted task-folder">${side.name}: not connected</span>`;
    var m = side.repo.model, a = tasksActor(side), p = a.person ? m.person.get(a.person) : null;
    return html` <span class="muted task-folder" title="The tasks are kept in a folder of their own, with its people and roles. You are the person there with your reference.">${side.name} · ${
      p ? p.ref : W.chosen(shell.repo.model, shell.who) ? 'nobody there has your reference' : 'nobody chosen'} · ${W.roleText(m, a)}</span>`;
  }

  function paintBar() {
    var open = !!shell.repo, nav = $('main-nav'), tenant = $('tenant'), who = $('who'), problems = $('problems-link');
    nav.hidden = tenant.hidden = who.hidden = !open;
    problems.hidden = true;
    if (!open) { who.textContent = ''; paintAlerts(); return; } // nobody of a folder that is closed
    var m = shell.repo.model;
    tenant.textContent = m.settings.organisation || shell.storage.name;
    tenant.title = 'Data folder: ' + shell.storage.name;
    paintCounts();
    paintAlerts();
    var apart = apartRepo(), found = apart ? m.problems.concat(apart.model.problems) : m.problems, count = found.length;
    if (count) {
      var errors = found.filter(function (p) { return p.level === 'error'; }).length;
      problems.hidden = false;
      problems.className = 'problems-link' + (errors ? ' has-errors' : '');
      problems.textContent = '⚠ ' + count + (count === 1 ? ' problem' : ' problems');
      problems.title = errors + (errors === 1 ? ' error, ' : ' errors, ') + (count - errors) + (count - errors === 1 ? ' warning' : ' warnings') + ' in the data folder' + (apart ? ' and the tasks folder' : '');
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
them, nothing is saved anywhere, and reloading the page starts again from the example. <a href="?">Leave the demonstration</a></p>`);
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

  function taskPage(route) { return !!route && !!CM.taskPages && own(CM.taskPages, route.name); }

  // Where the tasks of this data folder are: in it (tasks/, which wins), or in the folder of its own remembered for it;
  // null: tasks are off, and their pages are not there. `connected` false: that folder is not open now (`why`).
  // @relation(INT-0003, scope=function)
  // @relation(INT-0007, scope=function)
  function tasksSide() {
    if (!shell.repo) return null;
    if (CM.services.settings.tasks_on(shell.repo)) return { repo: shell.repo, same: true, connected: true, name: shell.storage.name, why: null };
    var a = shell.apart;
    return a ? { repo: a.repo, same: false, connected: !!a.repo, name: a.name, why: a.why } : null;
  }

  // The repository of the tasks when it is open and is another than the contracts', else null.
  function apartRepo() { var t = tasksSide(); return t && !t.same ? t.repo : null; }

  // The repository of the tasks when they are on and it is open, whichever folder it is of, else null.
  function tasksRepo() { var t = tasksSide(); return t ? t.repo : null; }

  // Where the tasks were when each view was drawn, by its address: tasks/ may appear in the data folder, by another
  // person, while a form of a task of the other folder is open (INT-0007).
  var drawnSide = {};

  // The tasks are of another folder than the one a view, or what a message offers, was made from: nothing is done, or it
  // would be written in the wrong folder, with the ids of the people of the other.
  // @relation(INT-0007, scope=function)
  function sideChanged() {
    clearMessages();
    say('The tasks are now kept in another folder than the one this page was drawn from, so nothing was saved.' + (shell.dirty ? ' Copy what you typed, then leave this page and open it again.' : ''), 'error');
    if (!shell.dirty) rerender();
  }

  // Who the person is for the tasks: with a folder of its own, its person with the same reference and the role that
  // folder gives (STO-0031).
  // @relation(INT-0008, scope=function)
  function tasksActor(side) {
    var m = shell.repo.model, person = W.chosen(m, shell.who);
    return side.same ? W.actor(m, shell.who) : W.actor(side.repo.model, TF.me(m, person, side.repo.model));
  }

  // The model of the contracts when the tasks are of another folder: what a link of a task to a contract is looked up in
  // (tabs-pages.js); null when both are in one.
  shell.records = function () { return apartRepo() ? shell.repo.model : null; };

  // How many tasks are open and how many of them are late, everyone's, for the dashboard (as its count of todos).
  function taskSummary(repo) {
    var m = repo.model, now = repo.instant(), open = 0, late = 0;
    m.tasks.forEach(function (t) {
      if (t.archived || !TABS.taskStatus.isOpen(t)) return;
      open++;
      if (TABS.taskStatus.dueState(m, t, now) === 'overdue') late++;
    });
    return { open: open, overdue: late };
  }

  function pageOf(route) {
    if (route.name === 'notfound') return CM.pages.notfound;
    if (taskPage(route)) {
      var side = tasksSide();
      if (!side) return CM.pages.notfound;
      if (!side.connected) return CM.pages['tasks-away']; // Reconnect
    }
    return own(CM.pages, route.name) ? CM.pages[route.name] : CM.pages.placeholder;
  }

  // The texts of the files the forms of a view were drawn from, by the view's address: {'task:n1': text or null}. The
  // page asks for them with ctx.seen while it draws, and with the same words when the form is sent (STO-0050).
  var drawnFrom = {};
  // @relation(STO-0050, scope=function)
  function seenIn(url, repo, drawing) {
    return function (kind, id) {
      var key = kind + ':' + (id || ''), texts = drawnFrom[url] || {};
      if (own(texts, key)) return texts[key];
      // asked only now, it would be the text as it is, not the one the form shows: a mistake of the page, said at once
      if (!drawing()) throw new Error('The page did not ask for ctx.seen(' + key + ') when it was drawn.');
      texts[key] = repo.seen(kind, id);
      return texts[key];
    };
  }

  // The files as each view was drawn from them, by its address: what an action of a row was decided on. The repository may
  // read them again without the view being drawn (a box being typed in has the keyboard).
  var drawnOver = {};
  // The same of the files of the tasks, which may be another folder's, for the page of a record that shows its tasks
  var tasksOver = {};

  // What was typed in the form of the view at `url` and is not saved, or null.
  function typedAt(url) { return shell.formState && shell.formState.url === url ? shell.formState : null; }

  // What a page is given (Architecture.md, "How a page is built").
  // `redraw`: the view is drawn again where it stands (a refresh, an action, "Who am I?"), not reached by navigation.
  // `by`: what the person did, when they did it (owner): {visit, over, tasksOver, side, form, key, box}, or {visit, offer, tasks}; none
  // while the view is drawn, whose context a script of the page may keep.
  // A page of tasks, and what one of its messages offers, are given the side of the tasks: with a folder of its own the
  // repository, the model, the person, the role and today are that folder's (INT-0007), so the page itself does not know.
  // @relation(INT-0007, scope=function)
  // @relation(INT-0008, scope=function)
  function context(route, inPanel, redraw, by) {
    var side = tasksSide(), tasks = null;
    if (side) {
      var there = side.connected ? tasksActor(side) : { person: null, role: null }, closed = side.connected ? side.repo.readOnly : true;
      tasks = { repo: side.repo, model: side.connected ? side.repo.model : null, actor: there, can: W.permissions(there, closed), same: side.same,
        connected: side.connected, name: side.name, why: side.why, summary: side.connected ? taskSummary(side.repo) : null,
        // this view, or what the person did in it, with the tasks' side: for the tasks shown on the page of a contract
        // @relation(INT-0012, scope=line)
        context: function () { return context(route, inPanel, redraw, Object.assign({}, by, { tasks: true })); } };
    }
    var ofTasks = taskPage(route) || !!(by && by.tasks), apart = ofTasks && !!tasks && !tasks.same && tasks.connected;
    var repo = apart ? tasks.repo : shell.repo, m = repo.model, actor = apart ? tasks.actor : W.actor(m, shell.who), readOnly = apart ? repo.readOnly : shell.readOnly;
    var form = typedAt(route.url);
    var at = Object.assign({ page: !by, visit: shell.visit }, by, { url: route.url, repo: repo, tasks: ofTasks });
    var ctx = {
      repo: repo, model: m, route: route, actor: actor, can: W.permissions(actor, readOnly),
      readOnly: readOnly, demo: shell.demo, folderName: shell.storage.name, folderKey: shell.folder, version: CM.version,
      panel: !!inPanel, redraw: !!redraw, drawing: false,
      // @relation(INT-0001, scope=line)
      tasks: tasks,
      // the name of the folder of its own this page is of, or null; the one remembered (used or not); can one be connected?
      apart: apart ? tasks.name : null, tasksFolder: shell.apart ? shell.apart.name : null, canConnect: TF.available({ demo: shell.demo }),
      canEdit: function (record) { return W.canEdit(m, actor, readOnly, [], record); }, folders: [], canAttach: false,
      // are the tasks still those of the folder this page showed when the person acted? (sameSide, for the page of a contract)
      // @relation(INT-0007, scope=line)
      sameTasks: function () { return !by || !own(by, 'side') || tasksRepo() === by.side; },
      form: form,
      // the values a form shows, the record's (`stored`) or what was typed, and the errors under its fields
      fill: function (name, stored) { return form && form.name === name ? form.values : stored; },
      errors: function (name) { return form && form.name === name ? form.errors : {}; },
      seen: seenIn(route.url, repo, function () { return ctx.drawing; }),
      // the text of a record's file that the view was drawn from, for an action of a row (STO-0047)
      // @relation(STO-0047, scope=line)
      shown: function (kind, id) { var over = by && (ofTasks ? by.tasksOver : by.over); return over ? repo.seen.call({ files: over }, kind, id) : undefined; },
      now: repo.instant(), today: function () { return today(repo); }, href: R.href, withQuery: function (changes, keepPage) { return R.withQuery(route, changes, keepPage); },
      back: function (fallback) { var t = RT.backTarget(loadStack(), route.url); return t ? '#' + t : fallback; },
      // the view of page `hash` left last, with its sort, search and page (UI-0014), else `hash` itself
      backTo: function (hash) { var t = RT.backTargetOwn(loadStack(), R.parse(hash).url); return t ? '#' + t : hash; },
      run: function (fn, opts) { return run(fn, opts, at); },
      done: function (text, hash, tag, button) { return done(text, hash, tag, button, at); },
      alerts: ALERTS,
      say: function (text, tag, links, choose, button) { return say(text, tag, links, choose, button && ofTasks ? { label: button.label, run: button.run, tasks: true } : button); },
      go: go, render: function () { again(at); }
    };
    return ctx;
  }

  // A page that is drawn by a script (the Gantt, Budget, Priority map and Activity report, M8b) has `mount(view, ctx)`:
  // called once its markup is in the document, it returns what undoes it, called before the view is drawn again or left.
  var unmountPage = null;
  function unmount() {
    var fn = unmountPage;
    unmountPage = null;
    if (fn) { try { fn(); } catch (e) { console.error(e); } }
  }

  // What a view is drawn from: the model of the data folder, and that of the tasks when it is another (a page of tasks
  // shows the titles of contracts, the Dashboard the count of tasks).
  function models() { var t = apartRepo(); return t ? [shell.repo.model, t.model] : [shell.repo.model]; }

  function draw(target, route, inPanel, redraw) {
    var page = pageOf(route), ctx = context(route, inPanel, redraw), body, form = ctx.form;
    if (!inPanel) { shell.drawn = models(); shell.stale = false; shell.refused = null; }
    if (form) shell.refused = form; // its fields are drawn as typed: only `changed` says that they were
    // a form shown again is still the one drawn from the older text
    drawnFrom[route.url] = form && form.seen ? form.seen : {};
    drawnOver[route.url] = new Map(ctx.repo.files);
    drawnSide[route.url] = tasksRepo();
    tasksOver[route.url] = ctx.tasks && ctx.tasks.connected ? new Map(ctx.tasks.repo.files) : null;
    ctx.drawing = true;
    try {
      body = page.render(ctx);
      shell.title = (page.title ? page.title(ctx) : 'ContractMgr') + ' · ' + (shell.repo.model.settings.organisation || shell.storage.name);
      paintTitle();
    } catch (e) {
      console.error(e);
      body = html`<h1>This page could not be shown</h1><p class="msg error">${e && e.message ? e.message : String(e)}</p>`;
    }
    ctx.drawing = false;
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
    if (form && !form.shown) {
      form.shown = true;
      var left = E.leftOver(form.errors, form.fields || []); // the errors that none of its fields shows
      if (left) say(left, 'error');
      // @relation(UI-0021, scope=line)
      var wrong = target.querySelector('.has-error input, .has-error select, .has-error textarea');
      if (wrong) wrong.focus();
    }
    return page;
  }

  // A view drawn again where it stands loses its elements: which had the focus, and what was typed in a form that is
  // no record's (`data-keep`: a box that adds a task), are put back.
  // @relation(UI-0026, scope=function)
  function standing() {
    var active = document.activeElement, id = active && active.id && view.contains(active) ? active.id : null, kept = [];
    view.querySelectorAll('form[data-keep]').forEach(function (f) { kept.push([f.getAttribute('data-form'), F.values(f)]); });
    return function () {
      view.querySelectorAll('form[data-keep]').forEach(function (f) {
        kept.filter(function (k) { return k[0] === f.getAttribute('data-form'); }).forEach(function (k) {
          Array.prototype.forEach.call(f.elements, function (el) { if ((el.type === 'text' || el.tagName === 'SELECT') && own(k[1], el.name)) el.value = k[1][el.name]; });
        });
      });
      var el = id ? $(id) : null;
      if (el && view.contains(el) && (!document.activeElement || !view.contains(document.activeElement))) el.focus({ preventScroll: true });
    };
  }

  // Draw the current route; `isNew`: reached by navigation (scroll to the top, or back to where it was left).
  // The same view drawn again keeps its side panel open on the item it shows (UI-0026); otherwise the panel is closed.
  // @relation(UI-0026, scope=function)
  function render(isNew) {
    if (!shell.repo) return;
    var route = R.parse(location.hash), same = !isNew && !!shell.route && shell.route.url === route.url;
    var before = same && shell.panel ? shell.panel.state() : null, putBack = same ? standing() : null;
    if (isNew) { shell.visit++; drawnFrom = {}; drawnOver = {}; drawnSide = {}; tasksOver = {}; }
    shell.route = route;
    shell.day = days();
    document.body.classList.remove('has-panel'); // the view is drawn with its panel closed; wire() opens it again
    unmount();
    paintTaskNav(route);
    paintCounts();
    shell.page = draw(view, route, false, !isNew);
    shell.panel = DP.wire(view, function (panel, hash) { draw(panel, R.parse(hash), true); }, before);
    // what was typed and refused is still not saved
    shell.dirty = !!(typedAt(route.url) || (before && typedAt(before.url)));
    arrived(route, isNew);
    if (putBack) putBack();
  }
  function rerender() { render(false); }

  // The forms whose content is a record's, to be saved with a button: not a filter, whose fields go to the address, nor
  // the box of a todo, which is saved when it is ticked, nor a box that adds a task (`data-keep`).
  // @relation(UI-0032, scope=line)
  var RECORDS = 'form[data-form]:not([data-form="table-filter"]):not(.filters:not([data-form="choices"])):not(.todo-check):not([data-keep])';

  // Which form of the view: a page may have one of the same name in each row, told apart by its hidden fields.
  function keyOf(form) {
    return JSON.stringify([form.getAttribute('data-form')].concat(Array.prototype.filter.call(form.elements, function (el) { return el.type === 'hidden' && el.name; })
      .map(function (el) { return [el.name, el.value]; })));
  }

  // The view drawn again without losing what is typed in its forms, but for the one just saved, refused or taken back,
  // which the shell deals with apart: `except`, {name} or {key}.
  // @relation(UI-0032, scope=function)
  function again(except) {
    var form = shell.refused, kept = [], but = except || {};
    if (shell.dirty) {
      view.querySelectorAll(RECORDS).forEach(function (f) {
        var name = f.getAttribute('data-form'), key = keyOf(f);
        if (name === but.name || key === but.key) return;
        var changes = F.changes(f, form && form.name === name ? form.changed : []);
        if (Object.keys(changes).length) kept.push([key, changes]);
      });
    }
    rerender();
    if (!kept.length) return;
    view.querySelectorAll(RECORDS).forEach(function (f) {
      var key = keyOf(f), i = kept.findIndex(function (k) { return k[0] === key; });
      if (i < 0) return;
      F.putBack(f, kept.splice(i, 1)[0][1]);
      shell.dirty = true;
    });
  }

  // For a script of a page that takes a form away (Cancel in the Log window): is something still typed in the others?
  shell.settle = function () {
    var form = shell.refused;
    shell.dirty = !!(shell.route && typedAt(shell.route.url)) || Array.prototype.some.call(view.querySelectorAll(RECORDS), function (f) {
      return Object.keys(F.changes(f, form && form.name === f.getAttribute('data-form') ? form.changed : [])).length > 0;
    });
  };

  function go(hash) {
    if (hash === null || hash === undefined) { rerender(); return; }
    if (location.hash === hash || (hash === '#/' && !location.hash)) rerender(); else location.hash = hash;
  }

  // Has the person left the view of `at` for another?
  function moved(at) { return at.visit !== shell.visit; }

  // After an action that succeeded: a confirmation, which may offer something ({label, run(ctx)}: Undo), and the view to
  // show (null: this one, drawn again). A person who left meanwhile stays where they are, with what they type.
  // @relation(UI-0032, scope=function)
  function done(text, hash, tag, button, at) {
    if (text) say(text, tag || 'success', null, false, button && at.tasks ? { label: button.label, run: button.run, tasks: true } : button);
    paintBar();
    if (moved(at)) { if (!shell.dirty) rerender(); return; }
    if (hash === null || hash === undefined) {
      // beside a form being typed in, an action of a message (Undo), or any action when the form is compared with the
      // text it was drawn from (ctx.seen): drawn again, the form would no longer be the one of that text
      if (shell.dirty && !at.form && (at.offer || Object.keys(drawnFrom[at.url] || {}).length)) return;
      if (shell.formState && (!at.form || shell.formState.name === at.form)) shell.formState = null;
      again(at);
      return;
    }
    shell.formState = null;
    shell.dirty = false;
    go(hash);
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

  // What the form being saved held when it was drawn from the records: a form drawn again with what was typed keeps the
  // first one, or what was typed would count as what the folder had (STO-0045).
  function baseOf(name, form) {
    var s = typedAt(shell.route.url);
    return s && s.name === name && s.base ? s.base : F.initial(form);
  }

  // The form drawn again with what the person had changed in it (`sent`: shell.submitted), over the records as they are
  // now. Returns whether it could be (the form may be gone with its record, or belong to no page's form at all).
  // @relation(STO-0045, scope=function)
  // @relation(UI-0032, scope=function)
  function keepTyped(opts, sent) {
    var form = opts.form && sent ? view.querySelector('form[data-form="' + opts.form + '"]') : null; // as drawn from the folder
    if (!form) return false;
    var now = F.initial(form), values = F.merged(opts.values || {}, sent.base, now);
    (opts.typed || []).forEach(function (k) { values[k] = opts.values[k]; });
    shell.formState = { url: shell.route.url, name: opts.form, values: values, errors: {}, fields: opts.fields || [], base: now,
      changed: Object.keys(Object.assign({}, now, values)).filter(function (k) { return JSON.stringify(now[k]) !== JSON.stringify(values[k]); }),
      seen: null, shown: true };
    again({ name: opts.form }); // still not saved: the window's focus leaves the folder and the form as they are (STO-0035)
    return true;
  }

  // While an action runs the page says so, once it takes long enough to be seen (shell.css).
  // @relation(UI-0034, scope=function)
  function working(on) {
    document.body.classList[on ? 'add' : 'remove']('working');
    view.setAttribute('aria-busy', String(on));
  }

  // `fn(repo)` calls a service; opts {form, values, fields, typed}: the form to show again with the errors of a
  // FormError; typed: the fields a script of the page fills when it is sent (the notes), always counted as changed.
  // Returns the service's result (true when it gives none), or false when it was refused.
  // @relation(STO-0006, scope=function)
  // @relation(UI-0003, scope=function)
  // @relation(UI-0034, scope=function)
  async function run(fn, opts, at) {
    if (shell.busy || !shell.repo) return false; // a second click while the first runs
    var free, repo = at.repo || shell.repo, result = false, before;
    if (repo !== shell.repo && repo !== apartRepo()) return false; // of a folder that is no longer open
    shell.busy = true;
    shell.idle = new Promise(function (resolve) { free = resolve; });
    working(true);
    clearMessages();
    try {
      if (reads.has(repo)) await reads.get(repo); // or the save would find the folder read again under it
      before = repo.model;
      result = await attempt(fn, repo, opts || {}, at);
      return result;
    } finally {
      // refused after the folder was read again, and the page not drawn from it: at a later look (refreshNow)
      if (result === false && repo.model !== before && shell.drawn.indexOf(repo.model) < 0) shell.stale = repo === shell.repo ? 'data' : shell.stale || 'tasks';
      shell.busy = false;
      working(false);
      free();
    }
  }

  async function attempt(fn, repo, opts, at) {
    try {
      var result = await fn(repo);
      return result === undefined ? true : result;
    } catch (e) {
      return await failed(e, fn, repo, opts, at);
    }
  }

  async function ask(question) {
    working(false); // it is the person's turn
    var answer = await question();
    working(true);
    return answer;
  }

  // @relation(UI-0021, scope=function)
  // @relation(UI-0032, scope=function)
  // @relation(STO-0044, scope=function)
  async function failed(e, fn, repo, opts, at) {
    var d = E.describe(e, repo.model), sent = shell.submitted;
    if (d.unexpected) console.error(e);
    // said by code of TABS, which has one folder (INT-0009)
    if (e && e.name === 'ReadFailed' && repo !== shell.repo) d.text = d.text.replace(/^The data folder /, 'The tasks folder ');
    if (sent && (sent.url !== at.url || sent.name !== opts.form)) sent = null;
    var but = opts.form ? { name: opts.form } : at;
    // what was typed, to be shown again with the `errors` of its fields; the texts the form was drawn from stay (STO-0050)
    var typed = function (errors) {
      shell.formState = { url: at.url, name: opts.form, values: opts.values || {}, errors: errors, fields: opts.fields || [],
        base: sent ? sent.base : null, changed: sent ? Object.keys(sent.changes) : [], seen: (sent && sent.seen) || drawnFrom[at.url] || {}, shown: false };
    };
    if (d.show === 'form' && opts.form) {
      if (moved(at)) { say(d.text, 'error'); return false; }
      typed(d.errors);
      again(but);
      return false;
    }
    if (d.show === 'conflict') {
      var choice = await ask(function () { return DLG.conflict(d.text, d.overwrite); });
      if (moved(at)) return false; // the page asked about was left: nobody answered
      if (choice === 'overwrite' && d.overwrite) return await attempt(fn, forcing(repo), opts, at);
      if (choice === 'reload') await reloaded(d, repo, opts, sent, at); else asSaved(opts, at);
      return false;
    }
    say(d.text, 'error', d.links, d.gone && (repo === shell.repo ? true : 'tasks'));
    // written in part, or the folder read again: a form keeps what was typed, as its record was not written
    // @relation(STO-0020, scope=line)
    if (d.keep && opts.form && !moved(at)) typed({});
    // read again, or written in part: show it as it is
    if (d.reload) { paintBar(); if (!moved(at)) again(but); else if (!shell.dirty) rerender(); } else asSaved(opts, at);
    return false;
  }

  // An action refused from a box of the page, or from a script of it (a drag), leaves the box as the person set it: the
  // view is drawn again, so that it shows what is saved.
  // @relation(UI-0034, scope=function)
  function asSaved(opts, at) { if (!opts.form && (at.box || at.page) && !shell.dirty && !moved(at)) rerender(); }

  // "Reload" after a conflict: the folder as it is now, with what the person had changed in the form when its file can't
  // be written over (STO-0045), else one click away (UI-0032).
  // @relation(STO-0045, scope=function)
  // @relation(UI-0032, scope=function)
  async function reloaded(d, repo, opts, sent, at) {
    var which = repo === shell.repo ? 'data' : 'tasks';
    try { await repo.refresh(); } catch (e) {
      var failure = E.readFailed(e, repo.storage.name, 'refresh', which);
      say(failure.text, 'error', null, failure.gone && (which === 'data' ? true : 'tasks'));
      return; // the page stays as it is, with what was typed
    }
    paintBar();
    if (moved(at)) { if (!shell.dirty) rerender(); return; }
    shell.formState = null;
    again(opts.form ? { name: opts.form } : at);
    // @relation(STO-0044, scope=line)
    if (!d.overwrite && keepTyped(opts, sent)) { say('The folder was read again; your change was not saved. The form keeps what you typed: check it and save again.', 'info'); return; }
    if (!sent || !(opts.typed || Object.keys(sent.changes)).length) { say('The folder was read again; your change was not saved.', 'info'); return; }
    say('The folder was read again; your change was not saved.', 'warning', null, false, { label: 'Put back what I typed', run: function () {
      if (moved(at) || (repo !== shell.repo && repo !== apartRepo())) return;
      clearMessages();
      if (!keepTyped(opts, sent)) say('The form is no longer on this page, so nothing was put back.', 'info');
    } });
  }

  /* ---------------- refresh when the window gets the focus (STO-0006), and each minute (STO-0051) ---------------- */

  // The folders being read again now: repository -> the promise of its end. What acts on a folder waits for that one only.
  var reads = new Map();

  // Each folder on its own: one that can't be read, or does not answer, leaves the other as it is now (INT-0009).
  // @relation(STO-0006, scope=function)
  // @relation(STO-0035, scope=function)
  // @relation(STO-0051, scope=function)
  // @relation(INT-0009, scope=function)
  async function refreshNow() {
    if (unclean) removeSnapshot(unclean);
    if (!shell.repo || shell.busy || document.querySelector('dialog[open]')) return;
    // a form being typed in keeps the folder as it was read when the form was drawn: reading it again now would make
    // its save compare with the new texts and overwrite a colleague's change without asking (STO-0035); the save
    // finds the change itself and asks to reload or overwrite
    // a reminder may have come due while the window was away, whatever the folder says
    // @relation(INT-0015, scope=line)
    if (shell.dirty) { if (ALERTS) ALERTS.look(); return; }
    var apart = apartRepo();
    await Promise.all([look(shell.repo, 'data'), apart ? look(apart, 'tasks') : null]);
    if (ALERTS) ALERTS.look();
  }

  // `repo` read again and, when it changed, the view drawn from it; `which`: 'data' or 'tasks'.
  async function look(repo, which) {
    if (reads.has(repo)) return;
    var before = repo.model, side = tasksRepo(), read, ok;
    reads.set(repo, new Promise(function (resolve) { read = resolve; }));
    try { ok = await readAgain(repo, which); } finally { reads.delete(repo); read(); }
    while (shell.busy) await shell.idle; // the other folder's action, which did not wait for this one
    if (repo !== shell.repo && repo !== apartRepo()) return; // another folder was opened meanwhile
    if (repo.model !== before && shell.drawn.indexOf(repo.model) < 0 && shell.stale !== 'data') shell.stale = which;
    if (tasksRepo() !== side) sideMoved();
    if (!ok) return; // the page stays as it is until the folder can be read
    if (!shell.stale) {
      // midnight has passed: what is late is another thing
      if (shell.day !== days() && !shell.dirty && !handling()) { paintBar(); rerender(); }
      return;
    }
    // drawing the view ends a drag and closes a list of choices: it is drawn at a later look
    if (handling()) return;
    var changed = shell.stale === 'tasks' ? 'tasks' : 'data';
    paintBar();
    if (shell.dirty) say('Files of the ' + changed + ' folder changed outside the application. The page shows them once this form is saved or left.', 'info');
    else { rerender(); say('The ' + changed + ' folder changed outside the application; the page shows it now.', 'info'); }
  }

  // tasks/ appeared in the data folder, or is no longer there: the tasks are another folder's from now on. The page may
  // not be drawn again yet (someone is typing in it), and what was offered was of the other.
  // @relation(INT-0007, scope=function)
  function sideMoved() {
    var t = tasksSide();
    dropAlerts(true);
    paintAlerts();
    offers.forEach(function (o, k) { if (o.tasks) offers.delete(k); });
    if (t && t.same && shell.apart) say('The tasks of this data folder are now kept in it, and no longer in “' + shell.apart.name + '”.', 'warning');
    else if (!t || !t.same) say('This data folder no longer keeps tasks.' + (t ? ' Its tasks are now those of “' + t.name + '”.' : ''), 'warning');
  }

  // One folder read again; false, with a message that stays until it can be read, when it could not.
  // @relation(STO-0037, scope=function)
  // @relation(INT-0009, scope=function)
  async function readAgain(repo, which) {
    try { await repo.refresh(); } catch (e) {
      if (repo !== shell.repo && repo !== apartRepo()) return false;
      var failure = E.readFailed(e, repo.storage.name, 'refresh', which), said = unread[which];
      if (said && said.text === failure.text) return false; // said once while it lasts, not again each minute
      if (said) said.el.remove();
      unread[which] = { text: failure.text, el: say(failure.text, 'error', null, failure.gone && (which === 'tasks' ? 'tasks' : true)) };
      return false;
    }
    if (unread[which]) { unread[which].el.remove(); delete unread[which]; } // the folder can be read again (F10)
    return true;
  }

  // Is the person in the middle of something that drawing the view again would end: a scope, a due date or the width of
  // the Gantt's names being dragged, a list of choices open, a box or the notes being typed in? A box that adds a task is
  // kept as it is (`data-keep`).
  // @relation(STO-0051, scope=function)
  function handling() {
    if (view.querySelector('.dragging, .is-dragging, .gs-dragging')) return true;
    var el = document.activeElement;
    if (!el) return false;
    if (el.isContentEditable || (el.classList && el.classList.contains('gw-handle'))) return true; // the notes; a due date moved with the arrows
    if (el.tagName === 'SELECT' && shell.chosen) return false; // chosen, and only left with the keyboard
    if (!/^(SELECT|TEXTAREA|INPUT)$/.test(el.tagName) || /^(checkbox|radio|button|submit)$/.test(el.type)) return false;
    return !el.closest('form[data-keep]');
  }

  // Each minute while the page is seen: what others changed in a shared folder reaches the views.
  // @relation(STO-0051, scope=line)
  setInterval(function () {
    if (document.visibilityState !== 'visible') return;
    paintCounts(); // a due time, or midnight, may have passed
    if (!handling()) refreshNow();
  }, 60000);
  window.addEventListener('focus', refreshNow);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refreshNow(); });

  /* ---------------- what is typed is not lost without asking (UI-0032) ---------------- */

  // True when nothing typed would be lost, or the person agrees to lose it.
  // @relation(UI-0032, scope=function)
  async function mayLose(what) {
    if (!shell.dirty) return true;
    if (!(await DLG.confirm('The form has changes that are not saved: ' + what + ' loses them.', { danger: true, ok: 'Lose them' }))) return false;
    shell.dirty = false;
    shell.formState = null;
    return true;
  }
  // @relation(UI-0032, scope=line)
  window.addEventListener('beforeunload', function (ev) { if (shell.dirty) { ev.preventDefault(); ev.returnValue = ''; } });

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
    shell.dirty = false; // answered: the browser does not ask again
    location.reload();
  }
  document.addEventListener('cm-update', updateReady);

  /* ---------------- opening a folder (STO-0001, STO-0003, STO-0004, STO-0005) ---------------- */

  // Nothing of the folder that is left is kept: what was typed, the messages and what they offer.
  function forget() {
    unmount();
    shell.formState = shell.refused = shell.submitted = null;
    shell.dirty = shell.stale = false;
    offers.clear();
    clearMessages();
  }

  function showStart(error) {
    forget();
    shell.repo = shell.storage = shell.route = shell.panel = shell.apart = null;
    shell.drawn = [];
    document.body.classList.remove('has-panel');
    paintBar(); paintBanner();
    shell.title = 'ContractMgr';
    paintTitle();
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
    var apart = opts.apart ? await readApart(opts.apart, null) : opts.demo ? null : await rememberedApart(repo, folderKey);
    forget();
    shell.apart = apart;
    shell.repo = repo; shell.storage = storage; shell.folder = folderKey; shell.demo = !!opts.demo; shell.readOnly = !!storage.readOnly;
    try { shell.who = localStorage.getItem(W.key(folderKey)); } catch (e) { shell.who = null; }
    paintBar(); paintBanner();
    render(true);
    if (apart && apart.why === 'reading') readRemembered(apart); // not waited for: the contracts are there already
  }

  /* ---------------- a folder of its own for the tasks (INT-0007; ui/tasks-folder.js) ---------------- */

  // The folder `storage` read for its tasks, as shell.apart: a failure is kept in it, never thrown, as the contracts
  // open whatever the tasks folder has.
  // @relation(INT-0007, scope=function)
  // @relation(INT-0009, scope=function)
  async function readApart(storage, handle) {
    var repo = TF.repository(storage), a = { name: storage.name, handle: handle, repo: null, why: null };
    try { await repo.load(); a.repo = repo; } catch (e) { a.why = E.readFailed(e, storage.name, 'load').text; }
    return a;
  }

  // The one this browser remembers for a data folder: open when the permission lasts, and tasks/ in the data folder
  // does not win over it.
  // @relation(INT-0007, scope=function)
  async function rememberedApart(repo, folderKey) {
    var handle = await TF.remembered(folderKey);
    if (!handle) return null;
    if (CM.services.settings.tasks_on(repo)) return { name: handle.name, handle: handle, repo: null, why: 'unused' };
    if (!(await TF.allowed(handle, false))) return { name: handle.name, handle: handle, repo: null, why: 'permission' };
    return { name: handle.name, handle: handle, repo: null, why: 'reading' };
  }

  // Reads the folder `a` that is remembered, after the page is there, and shows its tasks.
  // @relation(INT-0009, scope=function)
  async function readRemembered(a) {
    var next = await readApart(TF.storageOf(a.handle), a.handle);
    while (shell.busy) await shell.idle;
    if (shell.apart !== a) return; // another was connected, or it was disconnected
    shell.apart = next;
    paintBar();
    if (shell.dirty || handling()) shell.stale = shell.stale || 'tasks'; else rerender();
  }

  // The folder of the tasks was connected, reconnected or taken away: what is on the page is of another folder now, and
  // so is what a message offers (an Undo).
  function tasksChanged(text, anew) {
    offers.clear();
    dropAlerts(anew);
    paintBar();
    again();
    if (text) say(text);
  }

  // An action of the shell on the tasks folder, with the one-at-a-time and the messages of every other.
  function onTasks(fn) { return run(fn, {}, { visit: shell.visit, url: shell.route.url }); }

  // Choose the folder of the tasks. The data folder itself keeps its tasks in it, as Settings does (INT-0003); a folder
  // with no tasks is asked about, as it may be the wrong one. What was connected stays until the new one is read.
  // @relation(INT-0007, scope=function)
  async function connectTasks() {
    var dirty = shell.dirty, typed = shell.formState, visit = shell.visit, key = shell.folder;
    if (!shell.repo || shell.busy || !(await mayLose('choosing the tasks folder'))) return;
    var here = function (repo) { return shell.repo === repo; }; // is the data folder still the one it is chosen for?
    var text = await onTasks(async function (repo) {
      var S = CM.services.settings, handle = null, storage;
      if (S.tasks_on(repo)) throw CM.services.common.ServiceError('This data folder keeps its own tasks.');
      if (shell.demo) storage = demoTasks();
      else {
        handle = await ask(function () { return TF.choose(); });
        if (!handle || !here(repo)) return false; // the chooser was closed
        var is = await TF.relation(shell.storage.root, handle);
        if (is === 'same') {
          await S.keep_tasks(repo, W.actor(repo.model, shell.who));
          return '“' + handle.name + '” is this data folder itself: its tasks are now kept in it.';
        }
        if (is) throw CM.services.common.ServiceError('“' + handle.name + '” is one of the folders where this data folder keeps its records. Choose a folder apart from it.');
        storage = TF.storageOf(handle);
      }
      var next = await readApart(storage, handle);
      if (!next.repo) throw CM.services.common.ServiceError(next.why);
      if (!S.tasks_on(next.repo) && !(await ask(function () { return DLG.confirm('The folder “' + next.name + '” holds no tasks yet. Keep the tasks of this data folder in it?', { ok: 'Keep them there' }); }))) return false;
      if (!here(repo)) return false;
      if (handle) await TF.remember(key, handle);
      if (!here(repo)) return false;
      shell.apart = next;
      return 'The tasks are now those of the folder “' + next.name + '”.';
    });
    if (text) tasksChanged(text, true);
    else if (visit === shell.visit && dirty) { shell.dirty = dirty; shell.formState = typed; } // none was connected: the form is still there
  }

  // The permission asked again, or a folder that could not be read tried again.
  // @relation(INT-0007, scope=function)
  async function reconnectTasks() {
    if (!shell.repo || !shell.apart || shell.busy) return;
    var ok = await onTasks(async function () {
      var a = shell.apart;
      if (!(await ask(function () { return TF.allowed(a.handle, true); }))) {
        throw CM.services.common.ServiceError('The browser was not allowed to use the tasks folder “' + a.name + '”. Press Reconnect to be asked again.');
      }
      var next = await readApart(TF.storageOf(a.handle), a.handle);
      if (shell.apart !== a) return false;
      shell.apart = next;
      return true;
    });
    if (ok) tasksChanged(shell.apart.repo ? 'The tasks folder “' + shell.apart.name + '” is connected.' : null); // else the page says why
  }

  // Forgotten in this browser; its files stay as they are.
  // @relation(INT-0007, scope=function)
  async function disconnectTasks() {
    if (!shell.repo || !shell.apart || shell.busy) return;
    var a = shell.apart, name = a.name, key = shell.folder;
    if (await onTasks(async function () { if (!shell.demo) await TF.forget(key); if (shell.apart === a) shell.apart = null; return true; })) tasksChanged('The tasks folder “' + name + '” is no longer connected. Its files are as they were.', true);
  }

  // @relation(UI-0032, scope=function)
  async function chooseFolder() {
    var dirty = shell.dirty, typed = shell.formState;
    if (shell.busy || !(await mayLose('choosing another folder'))) return;
    try {
      var picked = await FOLDERS.pick();
      shell.remembered = { key: picked.key, name: picked.handle.name, handle: picked.handle };
      await open(new CM.storage.FolderStorage(picked.handle), 'folder:' + picked.key);
    } catch (e) {
      if (e && e.name === 'AbortError') { shell.dirty = dirty; shell.formState = typed; return; } // the chooser was closed: the form is still there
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

  // @relation(UI-0032, scope=function)
  async function closeFolder() {
    if (shell.busy || !(await mayLose('closing the folder'))) return;
    if (shell.demo) { location.href = '?'; return; } // not location.pathname: "//x/" would name a site
    showStart();
  }

  /* ---------------- events, by delegation (SEC-0003) ---------------- */

  // The page and the context of the element: the side panel draws another route than the view. Asked when the person
  // acts: after a question or a wait the view may be another, or drawn again from newer files. `form`: the form sent;
  // `box`: a box or a choice that acts when it is changed.
  // @relation(STO-0047, scope=function)
  function owner(el, form, box) {
    var panel = el.closest && el.closest('#detail-panel');
    var route = panel ? R.parse('#' + panel.getAttribute('data-panel-url')) : shell.route, repo = shell.repo, apart = shell.apart, side = drawnSide[route.url];
    var by = { visit: shell.visit, over: drawnOver[route.url], tasksOver: tasksOver[route.url], side: side, box: !!box };
    if (form) { by.form = form.getAttribute('data-form'); by.key = keyOf(form); }
    return {
      page: pageOf(route), context: function () { return context(route, !!panel, false, by); },
      // is the page the person acted on still the one shown?
      stands: function () {
        if (shell.repo === repo && shell.apart === apart && !moved(by)) return true;
        if (shell.repo) say('The page changed while the question was open, so nothing was done.', 'info');
        return false;
      },
      // a page of tasks: are they still those of the folder it was drawn from? Asked last, after any wait.
      // @relation(INT-0007, scope=line)
      sameSide: function () {
        if (!shell.repo || !taskPage(route) || tasksRepo() === side) return true;
        sideChanged();
        return false;
      }
    };
  }

  // An action of the page that owns `el`, called by a script of the page rather than by a click (the notes editor
  // gives a picture's bytes: journal.js 'rt-picture'). Returns what the action returns, or null.
  shell.invoke = async function (el, name, arg) {
    if (!shell.repo || !el) return null;
    var o = owner(el);
    return own(o.page.actions, name) && o.sameSide() ? o.page.actions[name](o.context(), el, arg) : null;
  };

  // @relation(UI-0033, scope=function)
  async function takeOffer(el) {
    var key = el.getAttribute('data-offer');
    while (shell.busy) await shell.idle; // or it would be used up and do nothing
    var offered = offers.get(key);
    offers.delete(key); // once: a second press finds nothing
    if (offered && offered.tasks && offered.repo !== tasksRepo()) { sideChanged(); return; }
    if (offered && shell.repo) await offered.run(context(shell.route, false, false, { visit: shell.visit, offer: true, tasks: offered.tasks }));
  }

  var SHELL_ACTIONS = { 'choose-folder': chooseFolder, 'reopen-folder': reopenFolder, 'close-folder': closeFolder, 'reload-app': reloadApp, offer: takeOffer,
    'connect-tasks': connectTasks, 'reconnect-tasks': reconnectTasks, 'disconnect-tasks': disconnectTasks };

  async function act(el, ev) {
    var name = el.getAttribute('data-action'), o = shell.repo ? owner(el, null, ev.type === 'change') : null; // before the question and the wait
    if (el.hasAttribute('data-confirm') && (!(await DLG.confirm(el.getAttribute('data-confirm'), { danger: true })) || (o && !o.stands()))) return;
    if (own(SHELL_ACTIONS, name)) { await SHELL_ACTIONS[name](el); return; }
    if (!o) return;
    // a box ticked while another action runs already shows its tick: it waits; a second press of a button is dropped (run)
    // @relation(UI-0034, scope=line)
    while (ev.type === 'change' && shell.busy) await shell.idle;
    if (shell.repo && own(o.page.actions, name) && o.sameSide()) await o.page.actions[name](o.context(), el, ev);
  }

  document.addEventListener('click', async function (ev) {
    if (ev.defaultPrevented) return;
    var a = ev.target.closest && ev.target.closest('a[href]');
    // a link that is an action of the page (the "+" of a journal opens a modal) leaves nothing
    if (a && !ev.button && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey && !a.hasAttribute('data-action')) {
      var back = a.hasAttribute('data-back') || a.hasAttribute('data-back-own'), href = a.getAttribute('href') || '';
      // @relation(UI-0032, scope=line)
      if (shell.dirty && href.indexOf('#/') === 0) { // the link waits for the answer
        ev.preventDefault();
        if (!(await mayLose('leaving this page'))) return;
        if (!back) leaving(a);
        go(href);
        return;
      }
      if (!back) leaving(a);
    }
    var el = ev.target.closest && ev.target.closest('[data-action]');
    if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT') return; // those act when they change
    ev.preventDefault();
    await act(el, ev);
  });

  // The fields of a filter go to the address, so that it can be kept and come back to (UI-0014, UI-0019).
  // @relation(UI-0019, scope=function)
  function filterBy(form) {
    var changes = {}, values = F.values(form);
    Array.prototype.forEach.call(form.elements, function (el) { if (el.name) changes[el.name] = own(values, el.name) ? values[el.name] : null; });
    go(owner(form).context().withQuery(changes));
  }

  document.addEventListener('submit', async function (ev) {
    var form = ev.target;
    if (!form || !form.matches || !form.matches('form[data-form]')) return;
    ev.preventDefault(); // nothing is sent anywhere (the policy forbids it: form-action 'none')
    if (!shell.repo) return;
    var name = form.getAttribute('data-form'), values = F.values(form), box = form.matches('.todo-check'); // the box of a todo
    if (name === 'table-filter') { filterBy(form); return; }
    // the button pressed, with its name and value, as a browser sends it (the distribution's mode, a period's Delete)
    // @relation(CTR-0034, scope=line)
    var by = ev.submitter;
    if (by && by.name && !by.disabled && by.form === form) values[by.name] = by.value;
    var o = owner(form, form, box);
    if (form.hasAttribute('data-confirm') && (!(await DLG.confirm(form.getAttribute('data-confirm'), { danger: true })) || !o.stands())) return;
    while (box && shell.busy) await shell.idle; // it already shows its tick
    if (shell.busy || !shell.repo || !own(o.page.forms, name)) return; // busy: the same form, sent twice
    if (!o.sameSide()) return;
    var ctx = o.context(), before = ctx.form && ctx.form.name === name ? ctx.form.changed : [];
    shell.submitted = { url: ctx.route.url, name: name, base: baseOf(name, form), changes: F.changes(form, before), seen: drawnFrom[ctx.route.url] };
    await o.page.forms[name](ctx, values, form);
  });

  // @relation(STO-0007, scope=function)
  // @relation(UI-0032, scope=function)
  async function chooseWho(id) {
    if (!(await mayLose('changing who you are'))) { paintBar(); return; }
    shell.who = id || null;
    try { if (shell.who) localStorage.setItem(W.key(shell.folder), shell.who); else localStorage.removeItem(W.key(shell.folder)); } catch (e) { /* this page only */ }
    paintBar();
    rerender();
    var chosen = document.querySelector('select[data-who]');
    if (chosen) chosen.focus(); // it was drawn again under the person's hand
  }

  document.addEventListener('change', async function (ev) {
    var t = ev.target;
    if (t.tagName === 'SELECT') shell.chosen = true;
    if (t.matches('select[data-who]')) await chooseWho(t.value);
    else if (t.matches('input[data-change="open-files"]')) openFiles(t);
    else if (t.matches('form[data-form="table-filter"] select, form[data-form="table-filter"] input[type="checkbox"]')) filterBy(t.form);
    else if (t.matches('input[data-action], select[data-action]')) await act(t, ev);
  });

  // A list of choices keeps the keyboard after the choice: the person is no longer in it until they touch it again.
  // @relation(STO-0051, scope=line)
  ['keydown', 'pointerdown'].forEach(function (type) { document.addEventListener(type, function () { shell.chosen = false; }, true); });

  document.addEventListener('input', function (ev) {
    if (ev.target.closest && ev.target.closest('#view ' + RECORDS)) shell.dirty = true;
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
    // a question about the page left (Back does not wait for it) ends without an answer; one about a change of the grid
    // being saved is answered first
    // @relation(STO-0047, scope=line)
    if (!saving) DLG.close();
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

  // The example data; with its tasks, their dates moved so that they are about today (STO-0046), unless `?tasks=off`
  // (none) or `?tasks=apart` (in a folder of their own, INT-0007).
  // @relation(STO-0046, scope=function)
  // @relation(INT-0005, scope=function)
  function demoData(withTasks) {
    var data = CM.exampleData;
    if (!withTasks || !data.tasks) return data;
    return Object.assign({}, data, { files: Object.assign({}, data.files, movedTasks(data)) });
  }
  function movedTasks(data) {
    var tasks = TABS.demoDates.shift(Object.assign({ 'settings.toml': data.files['settings.toml'] }, data.tasks), new Date().toISOString());
    delete tasks['settings.toml'];
    return tasks;
  }
  // The folder of its own of the demonstration: the tasks, and the people and roles they name.
  function demoTasks() {
    var data = CM.exampleData;
    var s = CM.storage.demoStorage({ files: Object.assign({ 'settings.toml': data.files['settings.toml'], 'people.toml': data.files['people.toml'] }, movedTasks(data)) });
    s.name = 'tasks demonstration';
    return s;
  }

  (async function start() {
    var query = new URLSearchParams(location.search);
    if (query.has('demo')) {
      var where = query.get('tasks');
      await open(CM.storage.demoStorage(demoData(where !== 'off' && where !== 'apart')), 'demo', { demo: true, apart: where === 'apart' ? demoTasks() : null });
      return;
    }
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
