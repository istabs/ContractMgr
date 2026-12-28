/*
 * The Settings page (tenants/templates/tenants/settings.html, UI-0012): the links to the lists other pages choose
 * from, as in the original, and what the original kept outside the tenant and ContractMgr2 keeps in settings.toml:
 * the organisation's name and time zone (STO-0016) and the role of each person (STO-0007), which an administrator
 * changes (services/settings.js). Then the data folder: its name, how it is open, the problems found in it, and
 * closing it. Every value read from the folder is escaped (html``).
 */
// @relation(UI-0012, scope=file)
// @relation(STO-0007, scope=file)
// @relation(STO-0016, scope=file)
// @relation(STO-0041, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../html.js') : root.CM.html, node ? require('../forms.js') : root.CM.forms,
    node ? require('../who.js') : root.CM.who, node ? require('../../toml-io.js') : root.CM.tomlIo,
    node ? require('../../domain/names.js') : root.CM.names,
    node ? require('../../services/settings.js') : root.CM.services.settings);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).pages = root.CM.pages || {})['tenant-settings'] = api;
})(typeof self !== 'undefined' ? self : globalThis, function (H, F, W, IO, N, S) {
  'use strict';

  var html = H.html;
  var ORG_FIELDS = [
    { name: 'organisation', label: 'Organisation', max: 200, help: 'Its name, shown at the top of every page.' },
    { name: 'time_zone', label: 'Time zone', max: 64, help: 'Where "today" is decided and times are shown; empty means ' + IO.DEFAULT_TIME_ZONE + '.' }
  ];
  var ROLE_CHOICES = W.ROLES.map(function (r) { return { value: r, label: W.LABELS[r] }; });

  function modeText(ctx) {
    if (ctx.demo) return 'a demonstration with the example data, in memory: nothing is saved';
    if (ctx.readOnly) return 'for reading only: this browser cannot write a folder';
    return 'for reading and writing';
  }

  // The state of a form refused by its service: what was typed and the errors, for that form only.
  function stateOf(ctx, name) { return ctx.form && ctx.form.name === name ? ctx.form : null; }

  // @relation(UI-0012, scope=function)
  function render(ctx) {
    var m = ctx.model, admin = ctx.can.admin;
    var people = W.options(m, N.compare_lower_icu);
    var org = stateOf(ctx, 'organisation'), roles = stateOf(ctx, 'roles');
    var orgValues = org ? org.values : { organisation: m.settings.organisation, time_zone: m.settings.time_zone };
    var n = ctx.model.problems.length;
    return html`<div class="page-head"><h1>Settings</h1></div>
<ul class="settings-list">
  <li><a href="#/scopes">Scopes</a> <span class="muted">· the tree of areas that contracts and tenders belong to</span></li>
  <li><a href="#/contracts/suppliers">Suppliers</a> <span class="muted">· the companies contracts are signed with</span></li>
  <li><a href="#/contracts/people">People</a> <span class="muted">· managers and focal points of contracts and tenders</span></li>
  <li><a href="#/contracts/titles">Titles</a> <span class="muted">· the titles a person can hold (Director, Eng., Dr....)</span></li>
</ul>

<h2>Organisation</h2>
${admin ? html`${F.form({ name: 'organisation', id: 'organisation-form', fields: ORG_FIELDS, values: orgValues, errors: org ? org.errors : {} })}
<p class="form-actions"><button type="submit" form="organisation-form">Save</button></p>` : html`<dl class="facts">
  <dt>Organisation</dt><dd>${m.settings.organisation || '—'}</dd>
  <dt>Time zone</dt><dd>${m.timeZone}</dd>
</dl>`}

<h2>Roles</h2>
<p class="muted">The role of each person decides which controls the page shows to whoever chooses that person in
"Who am I?": an <strong>administrator</strong> does everything, an <strong>editor</strong> adds and changes records,
a <strong>viewer</strong> reads. ${W.hasRoles(m) ? 'A person without a role reads, like a viewer.' : html`<strong>No one has a role yet, so everyone is an administrator</strong> until roles are given.`}
This is not access control: whoever can write the data folder can change anything in it.</p>
${W.settingsProblem(m) ? html`<p class="msg error">settings.toml has a problem: ${W.settingsProblem(m)}. The roles it gives can't all be known, so a person without a role reads only, and nobody can change the roles here until the file is fixed in a text editor (<a href="#/problems">the problems of the folder</a> list it).</p>` : ''}
${people.length ? html`${admin ? H.raw('<form method="post" class="stack" id="roles-form" data-form="roles">') : ''}
<table class="data roles">
  <thead><tr><th scope="col">Person</th><th scope="col">Role</th></tr></thead>
  <tbody>
  ${people.map(function (p) {
    var name = 'role_' + p.id, errs = roles && roles.errors[name] ? roles.errors[name] : [];
    var value = roles && Object.prototype.hasOwnProperty.call(roles.values, name) ? roles.values[name] : (m.settings.roles[p.id] || '');
    return html`<tr${H.attr('class', errs.length ? 'has-error' : '')}><td><label for="id_${name}">${p.label}</label></td><td>${admin
      ? html`<select name="${name}" id="id_${name}"><option value=""${H.attr('selected', value === '')}>No role</option>${ROLE_CHOICES.map(function (c) {
          return html`<option value="${c.value}"${H.attr('selected', value === c.value)}>${c.label}</option>`;
        })}</select>${errs.map(function (e) { return html`<span class="field-error">${e}</span>`; })}`
      : html`${m.settings.roles[p.id] ? W.label(m.settings.roles[p.id]) : W.hasRoles(m) ? 'No role' : 'Administrator (no roles given)'}`}</td></tr>`;
  })}
  </tbody>
</table>
${admin ? H.raw('<p class="form-actions"><button type="submit" form="roles-form">Save roles</button></p>\n</form>') : ''}` : html`<p class="muted">There are no people yet: add them under People, then give them roles here.</p>`}

<h2>Data folder</h2>
<dl class="facts">
  <dt>Folder</dt><dd>${ctx.folderName}</dd>
  <dt>Open</dt><dd>${modeText(ctx)}</dd>
  <dt>Problems</dt><dd>${n ? html`<a href="#/problems">${n} ${n === 1 ? 'problem' : 'problems'}</a>` : 'none'}</dd>
  <dt>Version</dt><dd>ContractMgr2 ${ctx.version}</dd>
</dl>
${tasksSection(ctx)}
<p><button type="button" data-action="close-folder">${ctx.demo ? 'Leave the demonstration' : 'Close the folder'}</button></p>`;
  }

  // Where tasks are: on, a line that says so; off, the button that turns them on, for an administrator.
  // @relation(INT-0003, scope=function)
  function tasksSection(ctx) {
    if (ctx.tasks) return html`<h2>Tasks</h2><p>Tasks are kept in the folder <code>tasks</code> of this data folder.</p>`;
    if (!ctx.can.admin) return '';
    return html`<h2>Tasks</h2>
<p class="muted">This folder keeps no tasks. Once it does, the menu has Tasks in place of the count of todos.</p>
<p><button type="button" data-action="keep-tasks">Keep tasks in this folder</button></p>`;
  }

  // The values of the roles form, as the service takes them: only the people whose role changed.
  function changedRoles(m, values) {
    var out = {};
    Object.keys(values).forEach(function (k) {
      if (k.indexOf('role_') !== 0) return;
      var id = k.slice(5), now = Object.prototype.hasOwnProperty.call(m.settings.roles, id) ? m.settings.roles[id] : '';
      if (values[k] !== now) out[id] = values[k];
    });
    return out;
  }

  return {
    title: function () { return 'Settings'; },
    render: render,
    changedRoles: changedRoles,
    actions: {
      'keep-tasks': async function (ctx) {
        var done = await ctx.run(function (repo) { return S.keep_tasks(repo, ctx.actor); });
        if (done) ctx.done('Tasks are now kept in this folder.');
      }
    },
    forms: {
      organisation: async function (ctx, values) {
        var done = await ctx.run(function (repo) { return S.save_settings(repo, ctx.actor, values); }, { form: 'organisation', values: values, fields: F.names(ORG_FIELDS) });
        if (done) ctx.done('Saved the settings.');
      },
      roles: async function (ctx, values) {
        var changes = changedRoles(ctx.model, values);
        if (!Object.keys(changes).length) { ctx.done('Nothing to change.', null, 'info'); return; }
        var done = await ctx.run(function (repo) { return S.set_roles(repo, ctx.actor, changes); }, { form: 'roles', values: values, fields: Object.keys(values) });
        if (done) ctx.done('Saved the roles.');
      }
    }
  };
});
