/*
 * The Dashboard and the seven report pages (M8b), drawn as the original's dashboard/ templates draw them from the data
 * of the builders of domain/reports/ (M8a, Reports.md): the Dashboard (dashboard.html), Contracts Gantt (gantt.html),
 * Procurement Workflow (workflow.html), Procurement Priority (priority.html), Budget and Fulfilment Plan (budget.html),
 * Duration by procedure type (durations.html), the Activity report (activity.html and _activity_slides.html) and the
 * highlights of its chapter, their list with the form to add one and the form to change one (highlights.html,
 * highlight_form.html). Dashboard, Workflow, Durations, the Activity slides and the highlights are markup only; the
 * Gantt, Budget, Priority and Activity are drawn by the original's scripts (app/js/gantt-scopes.js, budget.js,
 * priority-map.js, activity.js, with the cores they use), which the shell calls once the view is drawn (`mount`): the
 * data are the builders' and the links their hash addresses. Highlights are written through services/highlights.js.
 *
 *   coarsen(bars, grain)                  the summary's bars of the Activity report, at most MAX_BARS (the page's own rule)
 *   MAX_BARS                              how many bars the summary of the Activity report draws at most
 *   styled(props)                         the only style these pages write: validated numbers and a colour
 *   home, gantt, workflow, priority, budget, fulfilment, durations, activity, highlights, highlightEdit   the pages
 *
 * Everything read from the folder goes through html`` (escaped); the original's `style` attributes (bar widths, the
 * colours of the durations, the height of the funnel) are written by styled() from numbers and hex colours only.
 */
// @relation(DSH-0001, scope=file)
// @relation(DSH-0006, scope=file)
// @relation(GNT-0001, scope=file)
// @relation(WFL-0001, scope=file)
// @relation(PRI-0001, scope=file)
// @relation(BUD-0001, scope=file)
// @relation(FUL-0001, scope=file)
// @relation(DUR-0001, scope=file)
// @relation(ACT-0001, scope=file)
// @relation(ACT-0008, scope=file)
// @relation(UI-0005, scope=file)
// @relation(UI-0024, scope=file)
// @relation(SEC-0001, scope=file)
// @relation(SEC-0003, scope=file)
// @relation(SEC-0004, scope=file)
// @relation(STO-0042, scope=file)
// @relation(UI-0025, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CM = root.CM || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router,
    node ? require('../forms.js') : CM.forms, node ? require('../detail-panel.js') : CM.detailPanel,
    node ? require('../../domain/formats.js') : CM.formats, node ? require('../../domain/money.js') : CM.money,
    node ? require('../../domain/days.js') : CM.days, node ? require('../../domain/names.js') : CM.names,
    node ? require('../../domain/workflow.js') : CM.workflow,
    node ? require('../../domain/reports/common.js') : CM.reports.common,
    node ? require('../../domain/reports/dashboard.js') : CM.reports.dashboard,
    node ? require('../../domain/reports/gantt.js') : CM.reports.gantt,
    node ? require('../../domain/reports/budget.js') : CM.reports.budget,
    node ? require('../../domain/reports/priority.js') : CM.reports.priority,
    node ? require('../../domain/reports/durations.js') : CM.reports.durations,
    node ? require('../../domain/reports/activity.js') : CM.reports.activity,
    node ? require('../../domain/reports/workflow.js') : CM.reports.workflow,
    node ? require('../../services/todos.js') : CM.services.todos, node ? require('../../services/highlights.js') : CM.services.highlights,
    node ? require('./shell-pages.js') : CM.pages);
  if (node) module.exports = api;
  else {
    var pages = (root.CM = root.CM || {}).pages = root.CM.pages || {};
    pages.home = api.home;
    pages.gantt = api.gantt;
    pages.workflow = api.workflow;
    pages.priority = api.priority;
    pages.budget = api.budget;
    pages.fulfilment = api.fulfilment;
    pages.durations = api.durations;
    pages.activity = api.activity;
    pages['activity-highlights'] = api.highlights;
    pages['activity-highlight-edit'] = api.highlightEdit;
  }
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, F, DP, FMT, MONEY, D, N, W, C, DASH, GANTT, BUDGET, PRIORITY, DURATIONS, ACTIVITY, WORKFLOW, TODOS, HL, P) {
  'use strict';

  var html = H.html, attr = H.attr, G = typeof self !== 'undefined' ? self : globalThis;
  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var euro = function (cents) { return MONEY.format_euro(cents); };
  var pluralize = function (n, one, many) { return n === 1 ? (one === undefined ? '' : one) : (many === undefined ? 's' : many); };
  var MAX_BARS = 120; // the bars of the summary of the Activity report: more would be unreadable (and 0001-9999 gives 120 000)
  var DEFAULT_EURO = '0,00 €'; // |default:"0,00 €"

  /* ---------------- what the original writes in `style` ---------------- */

  // The only style of these pages: a height or a max-width in pixels, a width in percent, a flex-grow, a background
  // colour: numbers and a hex colour, nothing else (html`` refuses a style in a template).
  // @relation(SEC-0004, scope=function)
  function styled(props) {
    var parts = Object.keys(props).map(function (k) {
      var v = props[k];
      if (k === 'background') {
        if (typeof v !== 'string' || !/^#[0-9a-fA-F]{3,8}$/.test(v)) throw new Error('styled: not a colour');
        return 'background: ' + v;
      }
      var n = typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
      if (typeof n !== 'number' || !isFinite(n)) throw new Error('styled: not a number: ' + k);
      if (k === 'height' || k === 'max-width') return k + ': ' + n + 'px';
      if (k === 'width') return 'width: ' + n + '%';
      if (k === 'flex') return 'flex: ' + n + ' 0 0';
      throw new Error('styled: not a property: ' + k);
    });
    return attr('style', parts.join('; '));
  }

  var today = function (ctx) { return ctx.today ? ctx.today() : null; };
  var login = function (ctx) { var p = ctx.actor && ctx.actor.person ? ctx.model.person.get(ctx.actor.person) : null; return p ? p.ref : ''; };

  /* ---------------- the Dashboard (dashboard.html) ---------------- */

  var ICONS = {
    gantt: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M3 10h18M8 2v4M17 14h-6M13 18H7M7 14h.01M17 18h.01"/>',
    workflow: '<rect width="8" height="8" x="3" y="3" rx="2"/><path d="M7 11v4a2 2 0 0 0 2 2h4"/><rect width="8" height="8" x="13" y="13" rx="2"/>',
    priority: '<path d="m12 14 4-4M3.34 19a10 10 0 1 1 17.32 0"/>',
    budget: '<path d="M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2z"/><path d="M2 9v1a2 2 0 0 0 2 2h1M16 11h.01"/>',
    todos: '<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'
  };
  var icon = function (name) {
    return H.raw('<span class="db-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + '</svg></span>');
  };

  // What the dashboard shows: the overview, next year's budget card and the todos' counts (dashboard view).
  // @relation(DSH-0001, scope=function)
  // @relation(DSH-0006, scope=function)
  function dashboardData(m, day) {
    var o = DASH.overview(m, day), b = BUDGET.build(m, day, null, 'budget'), t = TODOS.counts(m, day);
    return Object.assign({}, o, { budget_year: b.year, budget_total: BUDGET.total(b), todo_open: t[0], todo_overdue: t[1] });
  }

  var ROW_LINK = function (r) { return R.href('contracts:detail', { id: r.pk }); };

  // @relation(DSH-0001, scope=function)
  // @relation(DSH-0002, scope=function)
  // @relation(DSH-0003, scope=function)
  // @relation(DSH-0004, scope=function)
  // @relation(DSH-0005, scope=function)
  // @relation(DSH-0006, scope=function)
  // @relation(ACT-0004, scope=function)
  // @relation(FUL-0003, scope=function)
  // @relation(DUR-0003, scope=function)
  function renderHome(ctx) {
    var d = dashboardData(ctx.model, today(ctx));
    var budget = euro(D.round(d.budget_total * 100, 0)) || DEFAULT_EURO; // the budget is in euros, format_euro takes cents
    var map = function (route, ico, title, text, sum) {
      return html`<a class="db-map" href="${R.href(route)}">
        <span class="db-map-head">${icon(ico)}<span class="db-map-title">${title}</span></span>
        <span class="db-map-text">${text}</span>
        <span class="db-map-sum">${sum}</span>
      </a>`;
    };
    var row = function (r, meta) {
      return html`<div class="db-row">
        <a class="db-row-nr" href="${ROW_LINK(r)}">${r.nr}</a>
        <span class="db-row-name">${r.name}</span>
        ${r.scope ? html`<span class="db-row-scope"${attr('title', r.scope)}>${r.scope}</span>` : ''}
        ${meta}
      </div>`;
    };
    return html`<div class="page-head"><h1>Dashboard</h1><span class="muted">as of ${d.today} (w${FMT.week(d.today)})</span></div>
<div class="db">

  <section class="db-section">
    <h2 class="db-title">Maps</h2>
    <div class="db-maps">
      ${map('gantt', 'gantt', 'Contracts Gantt', 'Contracts and tenders by scope, over time', d.live_count + ' in force · ' + d.active_count + ' active tenders')}
      ${map('workflow', 'workflow', 'Procurement Workflow', 'Tenders by state of the workflow, from Lead to the end', d.active_count + ' active · ' + d.lead_count + ' in Lead')}
      ${map('priority', 'priority', 'Procurement Priority', 'Tenders to treat first, by their impact on next year\'s execution', d.at_risk.length + ' contract' + pluralize(d.at_risk.length) + ' at risk')}
      ${map('budget', 'budget', 'Budget', 'The charges of the contracts in a year, by scope and period', budget + ' in ' + d.budget_year)}
      ${ctx.tasks
        ? map('tasks:list', 'todos', 'Tasks', 'What is to be done, by whom and by when', ctx.tasks.summary ? ctx.tasks.summary.open + ' open · ' + ctx.tasks.summary.overdue + ' overdue' : 'the tasks folder is not connected')
        : map('todos:list', 'todos', 'Todos', 'What is still to be done, from the journals and the list', d.todo_open + ' open · ' + d.todo_overdue + ' overdue')}
    </div>
    <div class="db-links">
      <a class="db-link" href="${R.href('activity')}">Activity report</a>
      <a class="db-link" href="${R.href('fulfilment')}">Fulfilment Plan</a>
      <a class="db-link" href="${R.href('durations')}">Duration by procedure type</a>
    </div>
  </section>

  <section class="db-section">
    <h2 class="db-title">Overview</h2>
    <div class="db-tiles">
      <div class="db-tile">
        <div class="db-tile-label"><a class="db-tile-link" href="${R.href('tenders:list')}">Active tenders</a></div>
        <span class="db-tile-info" tabindex="0" aria-label="What is counted">ⓘ<span class="db-tip" role="tooltip">
          <span>Tenders that are not archived and have moved past Lead: in Go, Start, Modelação, ISMN, Preparação, Tramitação, Contrato, TdC or BASE.</span>
          <span>Those still in Lead (no decision yet), the closed ones and the archived ones are not counted; the Leads are shown below.</span></span></span>
        <div class="db-tile-value">${d.active_count}</div>
        <div class="db-tile-detail">${d.lead_count} in Lead · ${d.tramitacao_count} in Tramitação</div>
      </div>
      <div class="db-tile">
        <div class="db-tile-label"><a class="db-tile-link" href="${R.href('contracts:list')}">Contracts in force</a></div>
        <span class="db-tile-info" tabindex="0" aria-label="What is counted">ⓘ<span class="db-tip" role="tooltip">
          <span>Contracts that are not archived and whose term includes today: start today or before, end today or after.</span>
          <span>The term is the real dates and, where missing, the contractual ones (with no start, the contract date). The value is the sum of the contract values.</span></span></span>
        <div class="db-tile-value">${d.live_count}</div>
        <div class="db-tile-detail">${euro(d.live_value) || DEFAULT_EURO} contracted</div>
      </div>
    </div>
    <a class="db-funnel" href="${R.href('workflow')}" title="Open the procurement workflow">
      ${d.funnel.map(function (step) {
        return html`<span class="db-step${step.count ? '' : ' db-step-zero'}">
        <span class="db-step-count">${step.count}</span>
        <span class="db-step-bar"${styled({ height: step.height })}></span>
        <span class="db-step-name">${step.label}</span>
      </span>`;
      })}
    </a>
  </section>

  <section class="db-section">
    <h2 class="db-title">Attention</h2>
    <div class="db-list">
      <div class="db-list-title">Ending in the next ${d.horizon_months} months with no continuity (${d.ending_total})</div>
      ${d.ending.length ? d.ending.map(function (r) { return row(r, html`<span class="db-row-meta">ends ${r.end}</span>`); }) : html`<div class="db-empty">No contract.</div>`}
      ${d.ending_more ? html`<div class="db-empty">… and ${d.ending_more} more.</div>` : ''}
    </div>
    <div class="db-list">
      <div class="db-list-title">Contracts at risk (tender ending after the planned start)${d.at_risk.length ? ' (' + d.at_risk.length + ')' : ''}</div>
      ${d.at_risk.length ? d.at_risk.map(function (r) {
        return row(r, html`<span class="db-row-meta">planned ${r.planned} · ${r.delay} d late · estimated ${r.estimated}
          · <a href="${R.href('tenders:detail', { id: r.tender.id })}">${C.tenderTitle(r.tender)}</a></span>`);
      }) : html`<div class="db-empty">No contract.</div>`}
    </div>
  </section>
</div>`;
  }

  /* ---------------- the pages drawn by the original's scripts ---------------- */

  var drawn = null; // what render computed for mount: {name, data}

  // The data as the copied cores take them (STO-0042). gantt-core.js and budget-core.js are the original's, where ids
  // are numbers: they file scopes in plain objects by id or by path of ids, and the key "none" is "No scope". A folder's
  // ids are text, and "constructor" is one (a property every object has), and "none" another; so the scope ids of the
  // Gantt and the keys of the Budget's levels are handed over as "#<id>", which no object has and which never equals
  // "none". Only keys change: what is shown and every address are the builder's. Other pages' data are given as they are.
  // @relation(STO-0042, scope=function)
  function forCore(name, data, m) {
    var key = function (id) { return id === null || id === undefined ? id : '#' + id; };
    if (name === 'gantt') {
      return Object.assign({}, data, {
        scopes: data.scopes.map(function (s) { return Object.assign({}, s, { id: key(s.id) }); }),
        contracts: data.contracts.map(function (c) { return Object.assign({}, c, { scope: key(c.scope) }); }),
        tenders: data.tenders.map(function (t) { return Object.assign({}, t, { scope: key(t.scope) }); })
      });
    }
    if (name === 'budget') {
      return Object.assign({}, data, { contracts: data.contracts.map(function (c) {
        var rec = m && m.contract ? m.contract.get(c.id) : null, scoped = !!(rec && C.scopeOf(m, rec));
        // a contract without a scope keeps "none", the core's "No scope"; every scope's key is "#<path of ids>"
        return Object.assign({}, c, { levels: c.levels.map(function (l) { return scoped ? Object.assign({}, l, { key: key(l.key) }) : l; }) });
      }) });
    }
    return data;
  }
  function ganttData(m, day) { return GANTT.build(m, day); }
  function budgetData(m, day, year, source) { return BUDGET.build(m, day, year, source); }

  var NOSCRIPT = function (what) { return html`<noscript><p class="msg error">The ${what} needs JavaScript.</p></noscript>`; };

  // gantt.html
  // @relation(GNT-0001, scope=function)
  // @relation(UI-0005, scope=function)
  function renderGantt(ctx) {
    drawn = { name: 'gantt', data: forCore('gantt', ganttData(ctx.model, today(ctx)), ctx.model) };
    return html`<div class="page-head">
  <h1>Contracts Gantt</h1>
  <span class="actions-row">
    ${DP.switchHtml()}
  </span>
</div>
<p class="muted">Contracts in a row per scope, tenders below, and an arrow from each tender to the contract it led to. Click a scope or group to fold it.</p>
${DP.layout(html`<div id="gantt-root">${NOSCRIPT('Gantt')}</div>`)}`;
  }

  // budget.html: the Budget and the Fulfilment Plan are one page; `source` and `title` tell them apart
  // @relation(BUD-0001, scope=function)
  // @relation(FUL-0001, scope=function)
  // @relation(UI-0005, scope=function)
  function renderBudget(ctx, source, title) {
    var data = budgetData(ctx.model, today(ctx), BUDGET.year_param(R.get(ctx.route.query, 'year')), source);
    drawn = { name: 'budget', data: forCore('budget', data, ctx.model) };
    return html`<div class="page-head">
  <h1>${title} · ${data.year}</h1>
  <span class="actions-row">
    ${DP.switchHtml()}
  </span>
</div>
<p class="muted">The charges of the contracts in ${data.year} (${data.source === 'tracking' ? 'the real and, where there is none, the plan' : 'the plan and, where there is none, the forecast'}), spread over the months of the term and filed under the scopes. Calculated on ${data.today}.</p>
${DP.layout(html`<div id="budget-root">${NOSCRIPT('budget')}</div>`)}`;
  }

  // priority.html
  // @relation(PRI-0001, scope=function)
  function renderPriority(ctx) {
    var data = PRIORITY.build(ctx.model, today(ctx), BUDGET.year_param(R.get(ctx.route.query, 'year')));
    drawn = { name: 'priority', data: data };
    return html`<div class="page-head"><h1>Procurement Priority · impact in <span id="pm-year">${data.year}</span></h1></div>
<p class="muted">The expected delay of each tender against the start of its contract, and the charge of ${data.year - 1} that moves into ${data.year} and the charge of ${data.year} that is not executed in it. Calculated on ${data.today}.</p>
<div id="priority-root">${NOSCRIPT('priority map')}</div>`;
  }

  /* ---------------- the Activity report ---------------- */

  // The bars of the summary, at most MAX_BARS: a period of many months (a custom one of centuries gives a bar per month)
  // is drawn by year, and one of more than MAX_BARS years by runs of years, each bar the sum of the entries it covers.
  // A recorded deviation from the original, which draws every bar (Differences from ContractMgr.md). `coarsened` also
  // gives what one bar is, for the heading "Entries per …": the grain, "year", or "<n> years" (ACT-0009).
  // @relation(ACT-0003, scope=function)
  // @relation(ACT-0009, scope=function)
  function coarsen(bars, grain) { return coarsened(bars, grain).bars; }
  function coarsened(bars, grain) {
    if (bars.length <= MAX_BARS) return { bars: bars, grain: grain };
    var groups = [], run;
    if (grain === 'month') {
      bars.forEach(function (b) {
        var year = b.label.slice(-4);
        if (!run || run.key !== year) { run = { key: year, from: year, to: year, value: 0 }; groups.push(run); }
        run.value += b.value;
      });
    } else groups = bars.map(function (b) { return { from: b.label, to: b.label, value: b.value }; });
    var size = Math.ceil(groups.length / MAX_BARS), out = [];
    var unit = grain === 'month' ? 'year' : grain;
    for (var i = 0; i < groups.length; i += size) {
      var part = groups.slice(i, i + size), last = part[part.length - 1];
      out.push({ label: part[0].from === last.to ? part[0].from : part[0].from + '–' + last.to, value: part.reduce(function (s, g) { return s + g.value; }, 0), weekend: false });
    }
    var top = Math.max.apply(null, [1].concat(out.map(function (b) { return b.value; })));
    out.forEach(function (b) { b.width = D.fixed(b.value / top * 100, 2); });
    return { bars: out, grain: size === 1 ? unit : size + ' ' + unit + 's' };
  }

  // The user of the report: the one named in the address if the folder knows it, else the person who is using the page
  // if named there, else the first (the original's view).
  // @relation(ACT-0001, scope=function)
  // @relation(ACT-0010, scope=function)
  function activityData(ctx) {
    var m = ctx.model, q = ctx.route.query, names = ACTIVITY.users(m), user = R.get(q, 'user');
    if (names.indexOf(user) < 0) user = ACTIVITY.default_user(names, login(ctx));
    var sel = {};
    ['month', 'quarter', 'year', 'from', 'to'].forEach(function (k) { sel[k] = R.get(q, k); });
    var day = today(ctx), data = ACTIVITY.build(m, day, user, R.get(q, 'period'), sel), options = ACTIVITY.choices(day);
    var extras = Object.keys(options).map(function (k) {
      var o = options[k];
      return { key: k, options: o, current: o.some(function (x) { return x[0] === sel[k]; }) ? sel[k] : o[0][0] };
    });
    return { data: data, users: names, extras: extras };
  }

  // _activity_entry.html: a todo is marked and ends with its date only: the due date if open, the day done if done
  function entryLine(m, e) {
    var zone = m.timeZone || 'Europe/Lisbon', todo = e.kind === 'todo';
    return html`${todo ? html`<span class="ar-todo">Todo</span> ` : ''}<span>${e.description || '(no description)'}</span>${todo ? (e.done_at ? html` <span class="ar-ev-proc ar-todo-state">· ${D.parts(e.done_at, zone).date}</span>` : e.due ? html` <span class="ar-ev-proc ar-todo-state">· ${e.due}</span>` : '') : ''}`;
  }

  // _activity_slides.html: one slide per block; activity.js numbers them in their footers
  // @relation(ACT-0003, scope=function)
  // @relation(ACT-0004, scope=function)
  // @relation(ACT-0006, scope=function)
  // @relation(ACT-0007, scope=function)
  // @relation(ACT-0008, scope=function)
  function slides(ctx, data) {
    var m = ctx.model, foot = data.user + ' · ' + data.start + ' to ' + data.end, s = data.summary, summary = coarsened(data.bars, data.grain);
    var footer = function (what) { return html`<div class="ar-footer"><span>${foot}${what ? ' · ' + what : ''}</span></div>`; };
    var barRow = function (b) {
      return html`<div class="ar-bar-row${b.weekend ? ' ar-weekend' : ''}"><span class="ar-bar-label">${b.label}</span>
          <div class="ar-bar-track"><div class="ar-bar-fill"${styled({ width: b.width })}></div></div><span class="ar-bar-value">${b.value}</span></div>`;
    };
    var plainBar = function (b) {
      return html`<div class="ar-bar-row"><span class="ar-bar-label">${b.label}</span><div class="ar-bar-track"><div class="ar-bar-fill"${styled({ width: b.width })}></div></div><span class="ar-bar-value">${b.value}</span></div>`;
    };
    var cover = function (kicker, title, sub, foottext) {
      return html`<section class="ar-slide ar-cover-slide">
  <div class="ar-body">
    <div class="ar-kicker">${kicker}</div>
    <div class="ar-cover-title">${title}</div>
    <div class="ar-cover-sub">${sub}</div>
  </div>${foottext === null ? '' : footer(foottext)}
</section>`;
    };
    var when = function (day) { return FMT.weekdayDayMonth(day); };
    var timeline = function (items) { return html`<div class="ar-body"><ul class="ar-timeline">${items}</ul></div>`; };
    var out = [];
    out.push(cover('Activity report', 'Procurement + Project Management', foot, null));
    out.push(html`<section class="ar-slide">
  <div class="ar-title">Summary of the period</div>
  <div class="ar-body">
    <div class="ar-tiles">
      <div class="ar-tile"><div class="ar-tile-value">${s.tenders}</div><div class="ar-tile-label">Tenders</div></div>
      <div class="ar-tile"><div class="ar-tile-value">${s.contracts}</div><div class="ar-tile-label">Contracts</div></div>
      <div class="ar-tile"><div class="ar-tile-value">${s.changes}</div><div class="ar-tile-label">Changes of state</div><div class="ar-tile-detail">in the tenders</div></div>
    </div>
    <div class="ar-chart">
      <div class="ar-chart-title">Entries per ${summary.grain}</div>
      <div class="ar-bars">
        ${summary.bars.map(barRow)}
      </div>
    </div>
  </div>
  ${footer('')}
</section>`);
    if (data.tenders.length || data.events.length || data.idle.length) {
      out.push(cover('Section', 'Procurement', s.tenders + ' tender' + pluralize(s.tenders) + ' · ' + s.entries + ' entr' + pluralize(s.entries, 'y', 'ies'), 'Procurement'));
    }
    data.events.forEach(function (page, i) {
      out.push(html`<section class="ar-slide">
  <div class="ar-title">Changes of state${i ? ' (cont.)' : ''}</div>
  ${timeline(page.map(function (ev) {
    return html`<li><span class="ar-when">${when(ev.date)}</span> <span class="ar-ev-proc">${ev.name}</span> <a href="${R.href('tenders:detail', { id: ev.tender.id })}">${ev.from} → ${ev.to}</a></li>`;
  }))}
  ${footer('Procurement')}
</section>`);
    });
    if (data.state_bars.length) {
      out.push(html`<section class="ar-slide">
  <div class="ar-title">Activity by workflow state</div>
  <div class="ar-body"><div class="ar-bars">
    ${data.state_bars.map(plainBar)}
  </div></div>
  ${footer('Procurement')}
</section>`);
    }
    var proc = function (row, kind, link, metaLine, what) {
      row.pages.forEach(function (page, i) {
        out.push(html`<section class="ar-slide">
  <div class="ar-proc-head">
    <div class="ar-title ar-proc-title"><a href="${link}">${row.name}</a>${row.pages.length > 1 ? html` <span class="ar-proc-page">(${i + 1}/${row.pages.length})</span>` : ''}</div>
    <div class="ar-proc-meta">${metaLine}</div>
    ${row.detail ? html`<div class="ar-proc-desc">${row.detail}</div>` : ''}
  </div>
  ${timeline(page.map(function (e) { return html`<li><span class="ar-when">${when(e.date)}</span> ${entryLine(m, e)}</li>`; }))}
  ${footer(what)}
</section>`);
      });
    };
    data.tenders.forEach(function (row) {
      proc(row, 'tenders', R.href('tenders:detail', { id: row.tender.id }),
        row.state + (row.price_base ? ' · base price ' + euro(row.price_base) : '') + (row.due ? ' · completion due ' + row.due : ''), 'Procurement');
    });
    data.idle.forEach(function (page, i) {
      out.push(html`<section class="ar-slide">
  <div class="ar-title">Tenders assigned with no changes (${data.idle_count})${i ? ' — cont.' : ''}</div>
  ${timeline(page.map(function (r) {
    return html`<li><span class="ar-when">${r.state}</span> <a href="${R.href('tenders:detail', { id: r.tender.id })}">${r.name}</a>${r.detail ? html` <span class="ar-ev-proc">${r.detail}</span>` : ''}${r.due ? html` <span class="ar-ev-proc">· completion due ${r.due}</span>` : ''}</li>`;
  }))}
  ${footer('Procurement')}
</section>`);
    });
    if (data.contracts.length || data.contract_idle.length) {
      out.push(cover('Section', 'Project Management', s.contracts + ' contract' + pluralize(s.contracts) + ' · ' + s.contract_entries + ' entr' + pluralize(s.contract_entries, 'y', 'ies'), 'Project Management'));
    }
    if (data.contract_bars.length) {
      out.push(html`<section class="ar-slide">
  <div class="ar-title">Activity by contract state</div>
  <div class="ar-body"><div class="ar-bars">
    ${data.contract_bars.map(plainBar)}
  </div></div>
  ${footer('Project Management')}
</section>`);
    }
    data.contracts.forEach(function (row) {
      proc(row, 'contracts', R.href('contracts:detail', { id: row.contract.id }),
        row.state + (row.value ? ' · value ' + euro(row.value) : '') + (row.ends ? ' · contractual end ' + row.ends : ''), 'Project Management');
    });
    data.contract_idle.forEach(function (page, i) {
      out.push(html`<section class="ar-slide">
  <div class="ar-title">Contracts managed with no entries (${data.contract_idle_count})${i ? ' — cont.' : ''}</div>
  ${timeline(page.map(function (r) {
    return html`<li><span class="ar-when">${r.state}</span> <a href="${R.href('contracts:detail', { id: r.contract.id })}">${r.name}</a>${r.detail ? html` <span class="ar-ev-proc">${r.detail}</span>` : ''}${r.ends ? html` <span class="ar-ev-proc">· contractual end ${r.ends}</span>` : ''}</li>`;
  }))}
  ${footer('Project Management')}
</section>`);
    });
    if (data.highlights.length) {
      out.push(cover('Section', data.highlights_title, data.highlights_count + ' highlight' + pluralize(data.highlights_count), 'Highlights'));
    }
    data.highlights.forEach(function (page, i) {
      out.push(html`<section class="ar-slide">
  <div class="ar-title">${data.highlights_title}${i ? ' (cont.)' : ''}</div>
  ${timeline(page.map(function (h) { return html`<li><span class="ar-when">${when(h.date)}</span> <span>${h.text}</span></li>`; }))}
  ${footer('Highlights')}
</section>`);
    });
    if (!s.total_entries && !data.highlights_count) {
      out.push(html`<section class="ar-slide">
  <div class="ar-title">No activity</div>
  <div class="ar-body"><p class="ar-empty">No journal entries of ${data.user || 'anyone'} in this period.</p></div>
  ${footer('')}
</section>`);
    }
    return out;
  }

  // activity.html
  // @relation(ACT-0001, scope=function)
  // @relation(ACT-0002, scope=function)
  // @relation(ACT-0004, scope=function)
  // @relation(ACT-0005, scope=function)
  function renderActivity(ctx) {
    var a = activityData(ctx), data = a.data;
    return html`<div class="page-head"><h1>Activity report</h1></div>
<div id="ar" class="ar">
  <form class="ar-toolbar" method="get" id="ar-form">
    <label class="ar-select">User
      <select name="user">${a.users.length ? a.users.map(function (u) { return html`<option value="${u}"${attr('selected', u === data.user)}>${u}</option>`; }) : html`<option value="">—</option>`}</select>
    </label>
    <label class="ar-select">Period
      <select name="period" id="ar-period">${Object.keys(ACTIVITY.PERIODS).map(function (key) { return html`<option value="${key}"${attr('selected', key === data.key)}>${ACTIVITY.PERIODS[key]}</option>`; })}</select>
    </label>
    ${a.extras.map(function (extra) {
      return html`<label class="ar-select ar-extra" data-for="${extra.key}"${attr('hidden', data.key !== extra.key)}>${extra.key.charAt(0).toUpperCase() + extra.key.slice(1)}
      <select name="${extra.key}">${extra.options.map(function (o) { return html`<option value="${o[0]}"${attr('selected', o[0] === extra.current)}>${o[1]}</option>`; })}</select>
    </label>`;
    })}
    <span class="ar-extra" data-for="custom"${attr('hidden', data.key !== 'custom')}>
      <label class="ar-select">From <input type="date" name="from" value="${data.start}"></label>
      <label class="ar-select">to <input type="date" name="to" value="${data.end}"></label>
    </span>
    <a class="ar-present" id="ar-highlights" href="${R.href('activity-highlights', {}, { user: data.user, from: data.start, to: data.end })}">Highlights</a>
    <button type="button" id="ar-present" class="ar-present">Present</button>
    <span class="muted ar-hint">Arrows or space to move · a number and Enter to jump · b / w black / white screen · Esc to leave</span>
  </form>

  <div class="ar-deck" id="ar-deck">
    ${slides(ctx, data)}
  </div>
  <div class="ar-cover" id="ar-cover"></div>
  <div class="ar-goto" id="ar-goto"></div>
</div>`;
  }

  /* ---------------- the Procurement Workflow (workflow.html) ---------------- */

  // @relation(WFL-0001, scope=function)
  // @relation(WFL-0003, scope=function)
  function renderWorkflow(ctx) {
    var data = WORKFLOW.build(ctx.model), g = data.diagram, n = FMT.svg, total = data.total;
    return html`<div class="page-head"><h1>Procurement Workflow</h1><span class="muted">${total} tender${pluralize(total)}, not archived</span></div>
<p class="muted">The states a tender goes through and which may follow which. The number on each box is how many tenders are in that state; click a box to list them. Dashed arrows end a tender (lost or cancelled).</p>
<svg class="wf" viewBox="0 0 ${n(g.width)} ${n(g.height)}" role="img" aria-label="Workflow of a tender"${styled({ 'max-width': Number(n(g.width)) })}>
  ${g.boxes.map(function (b) {
    return html`
  <rect class="wf-group" x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" rx="10"/>
  <text class="wf-group-name" x="${n(b.tx)}" y="${n(b.ty)}">${b.name}</text>`;
  })}
  ${g.edges.map(function (e) {
    return html`
  <path class="wf-edge${e.dashed ? ' wf-dashed' : ''}" d="${e.d}"/>
  <polygon class="wf-head${e.dashed ? ' wf-dashed' : ''}" points="${e.head}"/>`;
  })}
  ${g.nodes.map(function (x) {
    return html`
  <a href="${R.href('tenders:list', {}, R.readQuery(x.query.replace(/^\?/, '')))}" class="wf-node">
    <title>${x.label}: ${x.count} tender${pluralize(x.count)}</title>
    <rect x="${n(x.x)}" y="${n(x.y)}" width="${g.node_w}" height="${g.node_h}" rx="8"/>
    <text x="${n(x.cx)}" y="${n(x.cy)}" class="wf-label">${x.label}</text>
    <g class="wf-badge${x.count ? ' wf-on' : ''}">
      <circle cx="${n(x.bx)}" cy="${n(x.by)}" r="${x.count ? 10 : 8}"/>
      <text x="${n(x.bx)}" y="${n(x.by)}">${x.count}</text>
    </g>
  </a>`;
  })}
</svg>`;
  }

  /* ---------------- Duration by procedure type (durations.html) ---------------- */

  // @relation(DUR-0001, scope=function)
  // @relation(DUR-0002, scope=function)
  // @relation(DUR-0003, scope=function)
  // @relation(DUR-0004, scope=function)
  function renderDurations(ctx) {
    var data = DURATIONS.build(ctx.model, R.get(ctx.route.query, 'type') || null), t = data.type;
    var dash = function (v) { return v === null || v === undefined ? '—' : v; };
    // the values that are Python floats in the original (dashboard/durations.py) are written as Django writes a float
    // (141,0; FMT.floatText, DUR-0004); the offsets, counts and months are ints and written as they are. The total of the bar of
    // the records is a float when some state has an average (a sum of floats), else the int 0.
    var float = function (v) { return v === null || v === undefined ? v : FMT.floatText(v); };
    var recorded = data.rows ? data.rows.some(function (r) { return !!r.avg; }) : false;
    var head = html`<div class="page-head"><h1>Duration by procedure type</h1></div>
<p class="muted">The days each state of the workflow is estimated to take (the offsets of the type) against the average of its tenders (the real dates of their phases). Cancelled and lost tenders are not counted.</p>`;
    if (!data.buttons.length) return html`${head}<p class="muted">No procedure type.</p>`;
    return html`${head}
<div class="cd-buttons">
  ${data.buttons.map(function (b) {
    return html`<a class="cd-button${t && b.code === t.code ? ' cd-on' : ''}" href="${R.href('durations', {}, { type: b.code })}"${attr('title', b.description)}>${b.code} (${b.count})</a>`;
  })}
</div>
<div class="cd-title">${t.code}${t.description ? ' — ' + t.description : ''} · ${t.count} procedure${pluralize(t.count)}</div>
<div class="cd-total">${data.summary.map(function (s) { return s.label + ': ' + dash(s.estimated) + ' d' + (s.verified !== null && s.verified !== undefined ? ' (verified ' + float(s.verified) + ' d)' : '') + ' · '; }).join('')}${t.months !== null && t.months !== undefined ? t.months + ' months ≈ ' + float(t.months_in_days) + ' d' : H.raw('&nbsp;')}</div>
${data.bars.map(function (bar, i) {
    var total = i === data.bars.length - 1 && recorded ? float(bar.total) : bar.total;
    return html`
<div class="cd-bar-row">
  <span>${bar.label}</span>
  <div class="cd-holder">
    <div class="cd-bar"${styled({ width: bar.width })}>
      ${bar.segments.map(function (s) { return html`<div class="cd-seg"${styled({ flex: s.grow, background: s.color })}${attr('title', s.title)}>${s.text}</div>`; })}
    </div>
    <span class="cd-total">${total} d${bar.months !== null && bar.months !== undefined ? ' · ' + bar.months + ' m' : ''}</span>
  </div>
</div>`;
  })}
<table class="cd-table">
  <thead><tr><th>State</th><th>Estimated (d)</th><th>Verified (average, d)</th><th>Deviation (d)</th><th>No.</th></tr></thead>
  <tbody>
  ${data.rows.map(function (r) {
    return html`
  <tr>
    <td><span class="cd-dot"${styled({ background: r.color })}></span>${r.label}</td>
    <td>${dash(r.est)}</td>
    <td>${dash(float(r.avg))}</td>
    ${r.diff === null || r.diff === undefined ? html`<td>—</td>` : html`<td class="${r.diff > 0 ? 'cd-over' : 'cd-under'}">${r.diff > 0 ? '+' : ''}${float(r.diff)}</td>`}
    <td>${r.n}</td>
  </tr>`;
  })}
  </tbody>
</table>`;
  }

  /* ---------------- the highlights of the Activity report (highlights.html, highlight_form.html) ---------------- */

  var FIELDS = [
    { name: 'user', label: 'User', max: HL.USER_MAX, required: true },
    { name: 'date', label: 'Date', type: 'dateinput', required: true },
    { name: 'text', label: 'Text', type: 'textarea', rows: 3, max: HL.TEXT_MAX, required: true }
  ];

  var highlightsHref = function (user, start, end) { return R.href('activity-highlights', {}, { user: user, from: start, to: end }); };

  // The user and the period of the list: the address's, else the person using the page and the last seven days
  // (date.fromisoformat's answer for a day that is not one is the default).
  // @relation(ACT-0008, scope=function)
  function highlightsData(ctx) {
    var m = ctx.model, q = ctx.route.query, day = today(ctx), names = ACTIVITY.users(m);
    var user = R.get(q, 'user') || ACTIVITY.default_user(names, login(ctx));
    var parse = function (text, fallback) { var d = ACTIVITY.fromisoformat(text); return d === null ? fallback : d; };
    var start = parse(R.get(q, 'from'), D.add(day, -6)), end = parse(R.get(q, 'to'), day);
    var rows = m.highlights.filter(function (h) { return h.date >= start && h.date <= end && N.casefold(h.user) === N.casefold(user); })
      .sort(function (a, b) { return D.compare(a.date, b.date) || byId(a, b); });
    return { user: user, start: start, end: end, rows: rows, initial: day < start ? start : day > end ? end : day };
  }
  function byId(a, b) { return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0; }

  // @relation(ACT-0008, scope=function)
  function renderHighlights(ctx) {
    var d = highlightsData(ctx), refused = ctx.form && ctx.form.name === 'highlight' ? ctx.form : null;
    var values = refused ? refused.values : { user: d.user, date: d.initial, text: '' };
    var report = R.href('activity', {}, { user: d.user, period: 'custom', from: d.start, to: d.end });
    return html`<p><a href="${report}">‹ Activity report</a></p>
<div class="page-head"><h1>Highlights of ${d.user}</h1><span class="muted">${d.start} to ${d.end}</span></div>
<p class="muted">Notes for the chapter <em>Highlights of the week</em> of this person's activity report: they belong to no tender or contract and appear in every report of this person whose period includes their date.</p>
${d.rows.length ? html`<table class="data">
  <thead><tr><th>Date</th><th>Highlight</th>${ctx.can.edit ? html`<th></th>` : ''}</tr></thead>
  <tbody>
  ${d.rows.map(function (h) {
    return html`
    <tr>
      <td class="nowrap">${h.date}</td><td>${h.text}</td>
      ${ctx.can.edit ? html`<td class="row-actions"><a href="${R.href('activity-highlight-edit', { id: h.id })}">Edit</a>
        ${ctx.can.admin ? html`<form method="post" class="inline" data-form="highlight-delete" data-confirm="Delete this highlight?"><input type="hidden" name="id" value="${h.id}"><button type="submit" class="danger">Delete</button></form>` : ''}</td>` : ''}
    </tr>`;
  })}
  </tbody>
</table>` : html`<p class="muted">No highlights in this period.</p>`}
${ctx.can.edit ? html`<h2>Add a highlight</h2>
<form method="post" class="stack narrow" data-form="highlight">
  ${FIELDS.map(function (f) { return F.field(f, own(values, f.name) ? values[f.name] : '', refused ? refused.errors : {}); })}
  <p><button type="submit">Add</button></p>
</form>` : ''}`;
  }

  // The list as it was asked (user, from, to) and, after a save, as the original redirects (the user as saved).
  // @relation(ACT-0008, scope=function)
  async function addHighlight(ctx, values) {
    var d = highlightsData(ctx);
    var saved = await ctx.run(function (repo) { return HL.save_highlight(repo, ctx.actor, null, values); },
      { form: 'highlight', values: values, fields: F.names(FIELDS) });
    if (saved) ctx.done('Highlight added.', highlightsHref(saved.user, d.start, d.end));
  }

  // highlight_delete: administrators; back to the list of the note's day
  // @relation(ACT-0008, scope=function)
  async function deleteHighlight(ctx, id, after) {
    var h = typeof id === 'string' ? ctx.model.highlights.filter(function (x) { return x.id === id; })[0] : null;
    if (await ctx.run(function (repo) { return HL.delete_highlight(repo, ctx.actor, id); })) ctx.done('Highlight deleted.', after || (h ? highlightsHref(h.user, h.date, h.date) : null));
  }

  var noteOf = function (ctx) { return ctx.model.highlights.filter(function (h) { return h.id === ctx.route.params.id; })[0] || null; };

  // highlight_form.html
  // @relation(ACT-0008, scope=function)
  function renderHighlightEdit(ctx) {
    if (!ctx.can.edit) return P.forbidden.render(ctx);
    var note = noteOf(ctx);
    if (!note) return P.notfound.render(ctx);
    var refused = ctx.form && ctx.form.name === 'highlight' ? ctx.form : null;
    var values = refused ? refused.values : { user: note.user, date: note.date, text: note.text };
    return html`<p><a data-back href="${highlightsHref(note.user, note.date, note.date)}">‹ Back</a></p>
<h1>Edit highlight</h1>
${F.form({ name: 'highlight', fields: FIELDS, values: values, errors: refused ? refused.errors : {} })}
${F.actions({ canDelete: ctx.can.admin, deleteMessage: 'Delete this highlight?' })}`;
  }

  // @relation(ACT-0008, scope=function)
  async function saveHighlight(ctx, values) {
    var id = ctx.route.params.id;
    var saved = await ctx.run(function (repo) { return HL.save_highlight(repo, ctx.actor, id, values); },
      { form: 'highlight', values: values, fields: F.names(FIELDS) });
    if (saved) ctx.done('Highlight saved.', highlightsHref(saved.user, saved.date, saved.date));
  }

  /* ---------------- the pages ---------------- */

  // `mount` (the shell calls it once the view is in the document): the original's script over the markup, with the
  // builders' data; it returns what undoes it. `host`: the view's address, the Year box, `redraw` (the view drawn again
  // where it stands: the script keeps its search, folds and choices, UI-0026) and `store`, the key of the data folder
  // under which what names its records (folds, scopes left out) is kept in localStorage (STO-0043).
  // @relation(UI-0025, scope=function)
  // @relation(UI-0026, scope=function)
  // @relation(STO-0043, scope=function)
  function drawer(name) {
    return function (view, ctx) {
      if (!drawn || drawn.name !== name || !G.CM || !G.CM.draw || !G.CM.draw[name]) return null;
      var holder = view.querySelector('#' + name + '-root'), data = drawn.data;
      var host = { url: ctx.route.url, redraw: !!ctx.redraw, store: ctx.folderKey ? String(ctx.folderKey) : '',
        year: function (y) { ctx.go(R.href(ctx.route.name, {}, { year: y })); } };
      return holder ? G.CM.draw[name](holder, data, host) : null;
    };
  }

  var home = { title: function () { return 'Dashboard'; }, render: renderHome };
  var gantt = { title: function () { return 'Contracts Gantt'; }, render: renderGantt, mount: drawer('gantt') };
  var workflow = { title: function () { return 'Procurement Workflow'; }, render: renderWorkflow };
  var priority = { title: function () { return 'Procurement Priority'; }, render: renderPriority, mount: drawer('priority') };
  var budget = { title: function () { return 'Budget'; }, render: function (ctx) { return renderBudget(ctx, 'budget', 'Budget'); }, mount: drawer('budget') };
  var fulfilment = { title: function () { return 'Fulfilment Plan'; }, render: function (ctx) { return renderBudget(ctx, 'tracking', 'Fulfilment Plan'); }, mount: drawer('budget') };
  var durations = { title: function () { return 'Duration by procedure type'; }, render: renderDurations };
  var activity = {
    title: function () { return 'Activity report'; },
    render: renderActivity,
    mount: function (view, ctx) {
      var el = view.querySelector('#ar');
      if (!el || !G.CM || !G.CM.draw || !G.CM.draw.activity) return null;
      // the selectors go to the address (ACT-0010)
      // @relation(ACT-0010, scope=line)
      return G.CM.draw.activity(el, { go: function (values) {
        var query = {};
        Object.keys(values).forEach(function (k) { query[k] = values[k]; });
        ctx.go(R.href('activity', {}, query));
      } });
    }
  };
  var highlights = {
    title: function () { return 'Highlights'; },
    render: renderHighlights,
    forms: { highlight: addHighlight, 'highlight-delete': function (ctx, values) { return deleteHighlight(ctx, values.id, null); } }
  };
  var highlightEdit = {
    title: function (ctx) { return !ctx.can.edit ? P.forbidden.title(ctx) : noteOf(ctx) ? 'Edit highlight' : P.notfound.title(ctx); },
    render: renderHighlightEdit,
    forms: {
      highlight: saveHighlight,
      delete: function (ctx) {
        var n = noteOf(ctx);
        return deleteHighlight(ctx, ctx.route.params.id, n ? ctx.backTo(highlightsHref(n.user, n.date, n.date)) : null);
      }
    }
  };

  return { MAX_BARS: MAX_BARS, styled: styled, coarsen: coarsen, coarsened: coarsened, dashboardData: dashboardData, activityData: activityData,
    highlightsData: highlightsData, slides: slides, home: home, gantt: gantt, workflow: workflow, priority: priority, budget: budget,
    fulfilment: fulfilment, durations: durations, activity: activity, highlights: highlights, highlightEdit: highlightEdit,
    forCore: forCore, ganttData: ganttData, budgetData: budgetData };
});
