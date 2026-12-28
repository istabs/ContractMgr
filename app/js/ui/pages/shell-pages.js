/*
 * The views of the shell that are not pages of the original: a page that arrives in a later milestone, an address
 * that is no page (Django's 404), a page the role may not open (Django's 403), and the problems of the data folder
 * (STO-0014). Pure: render(ctx) gives markup.
 */
// @relation(STO-0014, scope=file)
// @relation(STO-0034, scope=file)
// @relation(UI-0019, scope=file)
// @relation(UI-0020, scope=file)
// @relation(UI-0023, scope=file)
// @relation(STO-0041, scope=file)
// @relation(INT-0007, scope=file)
// @relation(INT-0008, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../html.js') : root.CM.html, node ? require('../router.js') : root.CM.router, node ? require('../who.js') : root.CM.who);
  if (node) module.exports = api;
  else {
    var pages = (root.CM = root.CM || {}).pages = root.CM.pages || {};
    pages.placeholder = api.placeholder;
    pages.notfound = api.notfound;
    pages.problems = api.problems;
    pages.forbidden = api.forbidden;
    pages['tasks-away'] = api.tasksAway;
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, W) {
  'use strict';

  var html = H.html;

  // The title of each page of the original, for the menu and the pages still to come.
  var TITLES = {
    home: 'Dashboard', activity: 'Activity', 'activity-highlights': 'Highlights', 'activity-highlight-edit': 'Edit highlight',
    budget: 'Budget', durations: 'Durations', fulfilment: 'Fulfilment Plan', gantt: 'Contracts Gantt', priority: 'Procurement Priority',
    workflow: 'Procurement Workflow', 'scopes:tree': 'Scopes', 'scopes:detail': 'Scope', 'contracts:list': 'Contracts',
    'contracts:create': 'New contract', 'contracts:suppliers': 'Suppliers', 'contracts:supplier-new': 'New supplier',
    'contracts:supplier-detail': 'Supplier', 'contracts:supplier-edit': 'Edit supplier', 'contracts:people': 'People',
    'contracts:person-new': 'New person', 'contracts:person-edit': 'Edit person', 'contracts:titles': 'Titles',
    'contracts:title-new': 'New title', 'contracts:title-edit': 'Edit title', 'contracts:detail': 'Contract', 'contracts:edit': 'Edit contract',
    'contracts:journal-add': 'New journal entry', 'contracts:journal-edit': 'Edit journal entry', 'contracts:event-edit': 'Edit change of state',
    'contracts:journal-notes': 'Notes', 'tenders:list': 'Tenders', 'tenders:create': 'New tender', 'tenders:sync': 'Sync with WABS', 'tenders:dates': 'Real dates of the tenders', 'tenders:types': 'Procedure types',
    'tenders:type-new': 'New procedure type', 'tenders:type-edit': 'Edit procedure type', 'tenders:detail': 'Tender', 'tenders:edit': 'Edit tender',
    'tenders:journal-add': 'New journal entry', 'tenders:journal-edit': 'Edit journal entry', 'tenders:event-edit': 'Edit change of state',
    'tenders:journal-notes': 'Notes', 'todos:list': 'Todos', 'todos:move': 'Move todos to tasks', today: 'Today', upcoming: 'Upcoming', overdue: 'Overdue', done: 'Done', 'tasks:list': 'Tasks',
    'tasks:create': 'New task', 'tasks:detail': 'Task', 'tasks:edit': 'Edit task', board: 'Board', calendar: 'Calendar', alerts: 'Alerts',
    'lists:list': 'Lists', 'lists:create': 'New list', 'lists:edit': 'Edit list', 'tenant-settings': 'Settings', problems: 'Problems of the data folder'
  };

  function titleOf(name) { return Object.prototype.hasOwnProperty.call(TITLES, name) ? TITLES[name] : 'ContractMgr'; }

  var placeholder = {
    title: function (ctx) { return titleOf(ctx.route.name); },
    render: function (ctx) {
      var r = R.routeOf(ctx.route.name);
      return html`<div class="page-head"><h1>${titleOf(ctx.route.name)}</h1></div>
<p class="muted placeholder">This page arrives in a later version${r ? ` (milestone ${r.milestone})` : ''}. Until then, keep using ContractMgr for it.</p>`;
    }
  };

  var notfound = {
    title: function () { return 'Not Found'; },
    render: function () {
      return html`<h1>Not Found</h1>
<p>The requested resource was not found on this server.</p>
<p><a href="#/">Dashboard</a></p>`;
    }
  };

  // Django's answer to a page the role may not open (PermissionDenied: the original's tenant_view with edit or admin):
  // its 403 page, and what to do, since here the role comes from "Who am I?" (STO-0007). When the role is not the
  // reason, the page says what is: a folder open for reading only, or settings.toml, whose roles can't be known
  // while it has a problem (STO-0041).
  // @relation(UI-0023, scope=function)
  // @relation(STO-0041, scope=function)
  var forbidden = {
    title: function () { return '403 Forbidden'; },
    render: function (ctx) {
      var why = ctx && ctx.model ? W.why(ctx.model, ctx.actor, ctx.readOnly) : 'role';
      // a page of tasks kept in a folder of its own: the roles are that folder's
      // @relation(INT-0008, scope=line)
      if (ctx && ctx.apart && why === 'role') return html`<h1>403 Forbidden</h1>
<p class="muted">Your role can't open this page. The tasks are kept in the folder “${ctx.apart}”, with its own people and roles: there you are the person with your reference${ctx.actor.person ? '' : ', and nobody has it'}. An administrator of that folder gives roles, in TABS or in its settings.toml.</p>`;
      return html`<h1>403 Forbidden</h1>
${why === 'read-only' ? html`<p class="muted">This browser can't write a folder, so the data folder is open for reading only and no page that changes a record opens. To edit, open the folder in Chrome or Edge.</p>`
    : why === 'settings' ? html`<p class="muted">The roles of this folder can't be known while settings.toml has a problem: ${W.settingsProblem(ctx.model)}. Until it is fixed, a person whose role it does not give reads only. Fix that file in a text editor (<a href="#/problems">the problems of the folder</a> list it); the page reads it again when its window gets the focus.</p>`
    : html`<p class="muted">Your role can't open this page. Choose yourself in "Who am I?"; if your role is not enough, an administrator gives roles in Settings.</p>`}`;
    }
  };

  // Errors first, then warnings; by file and place, in the order the model found them otherwise.
  function sorted(problems) {
    return problems.map(function (p, i) { return { p: p, i: i }; }).sort(function (a, b) {
      var la = a.p.level === 'error' ? 0 : 1, lb = b.p.level === 'error' ? 0 : 1;
      return la - lb || (a.p.file < b.p.file ? -1 : a.p.file > b.p.file ? 1 : 0) || a.i - b.i;
    }).map(function (x) { return x.p; });
  }

  function counts(problems) {
    var errors = problems.filter(function (p) { return p.level === 'error'; }).length;
    return { errors: errors, warnings: problems.length - errors };
  }

  var plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : many); };

  function problemTable(list) {
    return html`<table class="data problems">
  <thead><tr><th scope="col">Level</th><th scope="col">File</th><th scope="col">Where</th><th scope="col">Problem</th></tr></thead>
  <tbody>
  ${list.map(function (p) {
    return html`<tr class="problem-${p.level === 'error' ? 'error' : 'warning'}"><td>${p.level === 'error' ? 'Error' : 'Warning'}</td><td class="nowrap"><code>${p.file}</code></td><td><code>${p.where || ''}</code></td><td>${p.message}</td></tr>`;
  })}
  </tbody>
</table>`;
  }
  function countText(list) { var n = counts(list); return plural(n.errors, 'error', 'errors') + ', ' + plural(n.warnings, 'warning', 'warnings'); }

  // @relation(STO-0014, scope=function)
  // @relation(INT-0009, scope=function)
  var problems = {
    title: function () { return titleOf('problems'); },
    render: function (ctx) {
      var list = sorted(ctx.model.problems), apart = ctx.tasks && !ctx.tasks.same ? ctx.tasks : null, theirs = apart && apart.connected ? sorted(apart.model.problems) : [];
      return html`<p><a data-back href="#/settings">‹ Back</a></p>
<div class="page-head"><h1>Problems of the data folder</h1></div>
${list.length ? html`<p class="muted">${countText(list)}.
An <strong>error</strong> is something left out: the application does not write that file until it is fixed.
A <strong>warning</strong> is a rule the file breaks: the value is kept as written. Fix the files in a text editor; the page reads them again when its window gets the focus.</p>
${problemTable(list)}` : html`<p class="muted">The data folder has no problems.</p>`}${apart ? html`
<h2>The tasks folder “${apart.name}”</h2>
${!apart.connected ? html`<p class="muted">It is not connected, so its problems are not known.</p>`
    : theirs.length ? html`<p class="muted">${countText(theirs)}. These files are in that folder.</p>
${problemTable(theirs)}` : html`<p class="muted">It has no problems.</p>`}` : ''}`;
    }
  };

  // In place of a page of tasks while the folder of its own of the tasks is not open: the browser forgot the permission,
  // or the folder could not be read (INT-0007).
  // @relation(INT-0007, scope=function)
  var tasksAway = {
    title: function (ctx) { return titleOf(ctx.route.name); },
    render: function (ctx) {
      var t = ctx.tasks;
      return html`<div class="page-head"><h1>${titleOf(ctx.route.name)}</h1></div>
<p>The tasks are kept in the folder “${t.name}”, which is not connected now. ${awayText(t)}</p>
<p>${t.why === 'reading' ? '' : html`<button type="button" class="default" data-action="reconnect-tasks">Reconnect the tasks folder</button>`}
<button type="button" data-action="connect-tasks">Choose another folder…</button></p>`;
    },
    actions: {}, forms: {}, awayText: awayText
  };
  // Why it is not connected, here and in Settings.
  function awayText(t) {
    if (t.why === 'reading') return 'It is being read.';
    return t.why === 'permission' || t.why === 'unused' || !t.why ? 'The browser asks again to allow it.' : t.why;
  }

  return { TITLES: TITLES, titleOf: titleOf, placeholder: placeholder, notfound: notfound, forbidden: forbidden, problems: problems, tasksAway: tasksAway, counts: counts, sorted: sorted };
});
