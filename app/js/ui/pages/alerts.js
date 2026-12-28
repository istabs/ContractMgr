/*
 * The alerts centre: what waits for the person and what is coming, what this device alerts about and how, and the
 * calendar file. What it shows and changes comes from ctx.alerts (alerts.js); only the calendar kept in the folder is
 * written there, by a service.
 */
// @relation(ALR-0003, scope=file)
// @relation(ALR-0007, scope=file)
// @relation(ALR-0011, scope=file)
// @relation(SEC-0004, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../html.js') : root.TABS.html, node ? require('./task-views.js') : root.TABS.taskViews,
    node ? require('../../domain/days.js') : root.TABS.days, node ? require('../../domain/tasks/status.js') : root.TABS.taskStatus,
    node ? require('../../services/alerts.js') : root.TABS.services.alerts, node ? require('../../toml-io.js') : root.TABS.tomlIo);
  if (node) module.exports = api;
  else ((root.TABS = root.TABS || {}).pages = root.TABS.pages || {}).alerts = api;
})(typeof self !== 'undefined' ? self : globalThis, function (H, TV, D, S, C, IO) {
  'use strict';

  var html = H.html, attr = H.attr;
  var MOST = 20; // coming alerts shown
  var WHOSE = [['mine', 'Mine and nobody\'s'], ['assigned', 'Only mine'], ['all', 'Everybody\'s']];
  var BEFORE = [['none', 'No reminder'], ['0', 'When it is due'], ['10', '10 minutes before'], ['60', '1 hour before'], ['1440', '1 day before']];
  var LATER = [['10', '10 min', 'in 10 minutes'], ['60', '1 hour', 'in 1 hour'], ['tomorrow', 'Tomorrow', 'tomorrow']];

  function minutes(n) { return n === 0 ? 'when it is due' : n + (n === 1 ? ' minute before' : ' minutes before'); }

  // The moment a reminder is put off to: so many minutes from now, or tomorrow at the hour a day's tasks are due.
  // @relation(ALR-0007, scope=function)
  function until(ctx, how) {
    if (how !== 'tomorrow') return new Date(new Date(ctx.now).getTime() + Number(how) * 60000);
    return S.momentBefore(ctx.model, D.add(S.today(ctx.model, ctx.now), 1), ctx.model.defaults.remind_at, 0);
  }

  // The alerts whose task the page has: one deleted a moment ago is about to go.
  function known(ctx, list) { return list.filter(function (x) { return ctx.model.task.has(x.alert.task); }); }

  function waitingRow(ctx, x) {
    var t = ctx.model.task.get(x.alert.task), name = t.title || '(no title)';
    return html`<tr>
  <td class="tick-cell">${TV.tick(ctx, t, 'done-')}</td>
  <td class="row-link"><a href="${ctx.href('tasks:detail', { id: t.id })}">${name}</a>${TV.folderBadge(ctx.model, 'task', t.id)}</td>
  <td class="nowrap">${TV.dueCell(ctx, t)}</td>
  <td class="nowrap">${TV.momentText(ctx.model, x.at, ctx.now)}</td>
  <td class="row-actions">${LATER.map(function (l) {
    return html`<button type="button" data-action="snooze" data-until="${l[0]}" data-key="${x.alert.key}" aria-label="Remind me of ${name} ${l[2]}">${l[1]}</button> `;
  })}<button type="button" data-action="dismiss" data-id="${t.id}" aria-label="Dismiss the reminder of ${name}">Dismiss</button></td>
</tr>`;
  }

  function waiting(ctx, list) {
    if (!list.length) return html`<p class="muted">No reminder waits for you.</p>`;
    return html`<table class="data alerts">
<thead><tr><th scope="col"><span class="sr">Done</span></th><th scope="col">Task</th><th scope="col">Due</th><th scope="col">Reminded</th><th scope="col">Put off, or dismiss</th></tr></thead>
<tbody>${list.map(function (x) { return waitingRow(ctx, x); })}</tbody></table>
${list.length > 1 ? html`<p><button type="button" data-action="dismiss-all">Dismiss all ${list.length}</button></p>` : ''}`;
  }

  function coming(ctx, list) {
    if (!list.length) return html`<p class="muted">No reminder is set for later.</p>`;
    return html`<table class="data">
<thead><tr><th scope="col">Task</th><th scope="col">Reminder</th></tr></thead>
<tbody>${list.slice(0, MOST).map(function (x) {
      return html`<tr><td class="row-link"><a href="${ctx.href('tasks:detail', { id: x.alert.task })}">${x.alert.title || '(no title)'}</a>${TV.folderBadge(ctx.model, 'task', x.alert.task)}</td>
<td class="nowrap">${TV.momentText(ctx.model, x.at, ctx.now)}${x.at === x.alert.at ? '' : html` <span class="muted">put off</span>`}</td></tr>`;
    })}</tbody></table>${list.length > MOST ? html`<p class="muted">and ${list.length - MOST} more</p>` : ''}`;
  }

  // What reaches the person when the page is not looked at, and what to do about it.
  // @relation(ALR-0008, scope=function)
  // @relation(ALR-0010, scope=function)
  function reach(ctx, v) {
    var test = html`<button type="button" data-action="test">Show a test notification</button>`;
    var allowed = {
      granted: html`<p>Notifications are allowed: a reminder also comes while ContractMgr is behind other windows or minimised. ${test}</p>`,
      default: html`<p>Reminders show in this page only. To get them while ContractMgr is behind other windows or minimised: <button type="button" class="default" data-action="allow">Allow notifications…</button></p>`,
      denied: html`<p class="msg warning">This browser was told not to show notifications of ContractMgr, so reminders show in this page only. Change it in the site settings of the browser (the icon beside the address), then load the page again.</p>`,
      none: html`<p>Reminders show in this page only: notifications need ContractMgr to be opened from a web address (http://localhost or https), not from a file.</p>`
    }[v.permission];
    var closed = ctx.demo ? 'The demonstration reminds only while it is open.'
      : v.permission === 'granted' && v.periodic ? 'While ContractMgr is closed, the browser looks for reminders now and then: hours apart, when it decides. For one that must not come late, use the calendar file.'
        : 'While ContractMgr is closed, no reminder comes. Installed in Chrome or Edge, with notifications allowed, the browser may look for them now and then; the calendar file reminds on any device.';
    return html`${allowed || ''}<p class="muted">${closed}</p>`;
  }

  function choices(ctx, v) {
    var folder = ctx.model.defaults.remind_before, none = folder === null || folder === undefined;
    var before = v.before === undefined ? '' : v.before === null ? 'none' : String(v.before);
    var options = [['', 'As the folder says (' + (none ? 'no reminder' : minutes(folder)) + ')']].concat(BEFORE);
    if (!options.some(function (o) { return o[0] === before; })) options.push([before, minutes(v.before)]);
    return html`<form class="filters" data-form="choices">
  <label>Remind me of the tasks that are ${TV.select('whose', 'Whose tasks', v.whose, WHOSE)}</label>
  <label>A task with a due date and no reminder ${TV.select('before', 'Default reminder', before, options)}</label>
  <button type="submit">Save</button>
</form>
<p class="muted">Kept in this browser, for this folder. ${ctx.actor.person ? '' : 'While “Who am I?” has no answer, the reminders of every task come. '}The number on the icon of the installed application counts the same tasks: overdue, and due today.</p>`;
  }

  // The folders whose calendar the person may save: [[key, name]]. Each has the tasks of that folder only.
  function keepers(ctx) {
    var may = ctx.actor.role === 'admin' || ctx.actor.role === 'editor';
    return (ctx.can.edit ? [['', 'the data folder']] : []).concat((ctx.folders || []).filter(function (f) { return may && f.state === 'open'; })
      .map(function (f) { return [f.key, f.label]; }));
  }
  function calendar(ctx) {
    var into = keepers(ctx), several = (ctx.folders || []).length > 0;
    return html`<form class="filters" data-form="calendar" data-keep>
  <label>As ${TV.select('kind', 'Kind of entry', 'events', [['events', 'events'], ['todos', 'to-dos']])}</label>
  <button type="submit" name="to" value="file">Download</button>
  ${!into.length ? '' : several ? html`<label>Folder ${TV.select('folder', 'Folder of the calendar', into[0][0], into)}</label>
  <button type="submit" name="to" value="folder">Save in that folder</button>` : html`<button type="submit" name="to" value="folder">Save in the ${ctx.apart ? 'tasks' : 'data'} folder</button>`}
</form>
<p class="muted">The open tasks with a due date, with alarms, for a calendar program: it reminds with ContractMgr closed, on a phone too. The download has
the tasks chosen above${several ? ', those of the restricted folders too: keep it where only you can open it' : ''}; the one in ${several ? 'a folder' : ctx.apart ? 'the tasks folder' : 'the data folder'} (${IO.CALENDAR}) has everybody's${several ? ', of that folder only' : ''}. Neither changes by itself${several ? ', but for a task moved to another folder, which is taken out of it' : ''}: make it again after the tasks change.</p>`;
  }

  function render(ctx) {
    var v = ctx.alerts.view(), now = known(ctx, v.waiting);
    return html`<div class="page-head"><h1 id="alerts-title" tabindex="-1">Alerts</h1></div>
${waiting(ctx, now)}
<h2>Coming</h2>
${coming(ctx, known(ctx, v.coming))}
<h2>On this device</h2>
${reach(ctx, v)}
${choices(ctx, v)}
<h2>Calendar file</h2>
${calendar(ctx)}`;
  }

  return {
    title: function () { return 'Alerts'; },
    render: render,
    until: until,
    actions: {
      toggle: TV.toggle,
      // @relation(ALR-0007, scope=function)
      dismiss: async function (ctx, el) {
        await ctx.alerts.dismiss([el.getAttribute('data-id')]);
      },
      'dismiss-all': async function (ctx) {
        await ctx.alerts.dismiss(ctx.alerts.view().waiting.map(function (x) { return x.alert.task; }));
      },
      // @relation(ALR-0007, scope=function)
      snooze: async function (ctx, el) {
        var at = until(ctx, el.getAttribute('data-until'));
        await ctx.alerts.snooze(el.getAttribute('data-key'), at);
        ctx.done('Put off until ' + TV.momentText(ctx.model, at, ctx.now) + '.');
      },
      // @relation(ALR-0008, scope=function)
      allow: async function (ctx) {
        var got = await ctx.alerts.ask();
        if (got === 'granted') ctx.done('Notifications are allowed.'); else ctx.render();
      },
      test: async function (ctx) {
        try { await ctx.alerts.test(); } catch (e) { ctx.say('The notification could not be shown: ' + (e && e.message ? e.message : String(e)), 'error'); return; }
        ctx.say('Sent. If nothing showed, the system keeps the notifications of this browser off or silent: see its notification settings.', 'info');
      }
    },
    forms: {
      // @relation(ALR-0003, scope=function)
      choices: async function (ctx, values) {
        var before = values.before === '' || values.before === undefined ? undefined : values.before === 'none' ? null : Number(values.before);
        await ctx.alerts.choose(values.whose, before);
        ctx.done('Saved for this device.');
      },
      // @relation(ALR-0011, scope=function)
      calendar: async function (ctx, values) {
        if (values.to === 'folder') {
          var r = await ctx.run(function (repo) { return C.save_calendar(repo, ctx.actor, values.kind, values.folder); });
          var f = (ctx.folders || []).filter(function (x) { return x.key === values.folder; })[0];
          if (r) ctx.done(r.written ? 'Saved ' + IO.CALENDAR + ' in ' + (f ? 'the restricted folder “' + f.label + '”' : ctx.apart ? 'the tasks folder' : 'the data folder') + '.' : IO.CALENDAR + ' already says the same.', null, r.written ? 'success' : 'info');
          return;
        }
        var v = ctx.alerts.view();
        ctx.alerts.download('tasks.ics', 'text/calendar', C.calendar(ctx.repo, ctx.actor, { kind: values.kind, whose: v.whose, before: v.before }));
      }
    }
  };
});
