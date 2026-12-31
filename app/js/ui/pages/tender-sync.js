/*
 * The page "Sync with WABS" (#/tenders/sync, SYN-0015, SYN-0016; documentation/WABS Sync.md): every tender marked for
 * sync and not archived, checked against the WABS folder in one go. *Check now* shows the tenders that need sync with
 * their rows and a tick box each (and a choice for each conflict), the tenders in sync as a count and the ones that
 * could not be compared with the reason; *Apply* writes the ticked ones, one file each, through services/sync.apply.
 * For editors and administrators only; it needs a WABS folder (the demonstration's, or a browser that can choose one).
 * Everything read from either folder goes through html`` (escaped). The review is kept per data folder until Apply,
 * Close or the next check.
 */
// @relation(SYN-0015, scope=file)
// @relation(SYN-0016, scope=file)
// @relation(SYN-0022, scope=file)
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var CM = root.CM || {};
  var api = factory(node ? require('../html.js') : CM.html, node ? require('../router.js') : CM.router,
    node ? require('./shell-pages.js') : CM.pages, node ? require('../../services/sync.js') : CM.services.sync,
    node ? require('../wabs-folder.js') : CM.wabsFolder, node ? require('../../domain/formats.js') : CM.formats,
    node ? require('./tenders.js') : CM.parts.tenderSync);
  if (node) module.exports = api;
  else ((root.CM = root.CM || {}).pages = root.CM.pages || {})['tenders:sync'] = api.sync;
})(typeof self !== 'undefined' ? self : globalThis, function (H, R, P, SS, WF, FMT, TP) {
  'use strict';

  var html = H.html;
  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var reviews = new Map(); // folderKey -> {rev, at}: the last check of this data folder
  var key = function (ctx) { return String(ctx.folderKey); };

  var canSync = function (ctx) { return !!(ctx.can && ctx.can.edit) && !ctx.readOnly && WF.available(ctx); };
  var nameOf = function (ctx, id) { var t = TP.tenderOf(ctx.model, id); return t ? TP.titleOf(t) : id; };
  var link = function (ctx, id) { return html`<a href="${R.href('tenders:detail', { id: id })}">${nameOf(ctx, id)}</a>`; };

  // Entries Apply can write: those that need sync and those in sync whose file would still change (a date typed to
  // equal WABS's is remembered only by Apply, a new title is kept).
  function applicable(e) { return e.status === 'needs-sync' || (e.status === 'in-sync' && e.writes); }

  // @relation(SYN-0015, scope=function)
  function reviewHtml(ctx, rev) {
    var need = rev.tenders.filter(applicable);
    var failed = rev.tenders.filter(function (e) { return e.status === 'failed'; });
    var same = rev.tenders.length - need.length - failed.length;
    var head = html`<p class="muted">Checked ${FMT.datetime(rev.at, ctx.model.timeZone)}: ${need.length} to sync, ${same} in sync, ${failed.length} that could not be compared.</p>`;
    var failedHtml = failed.length ? html`<h2>Could not be compared</h2><ul>${failed.map(function (e) {
      return html`<li>${link(ctx, e.id)}: ${e.reason}</li>`;
    })}</ul>` : '';
    var rows = function (e) {
      return html`<tr class="sync-head"><td colspan="5"><label><input type="checkbox" name="t:${e.id}" checked> ${link(ctx, e.id)}</label>
        <span class="muted">${e.title} · ${e.path}</span></td></tr>${e.rows.filter(function (r) { return !TP.isEntry(r); }).map(function (r) {
        return html`<tr><td>${TP.fieldLabel(r)}</td><td class="nowrap">${r.wabs || '—'}</td><td class="nowrap">${r.tender || '—'}</td><td class="nowrap">${r.synced || '—'}</td>
        <td>${TP.verdictText(r.verdict)}${r.verdict === 'conflict' ? html`
          <label><input type="radio" name="c:${e.id}:${r.to}" value="wabs"> WABS</label> <label><input type="radio" name="c:${e.id}:${r.to}" value="keep"> Keep this tender's</label>` : ''}</td></tr>`;
      })}${e.rows.some(TP.isEntry) ? html`<tr><td colspan="5">${TP.entriesHtml(e, 'j:' + e.id + ':')}</td></tr>` : ''}`;
    };
    var foot = html`<button type="button" data-action="wabs-all-close">Close</button> <button type="button" data-action="wabs-all-other">Use another WABS folder…</button>`;
    if (!need.length) return html`${head}<p>${rev.tenders.length ? 'Nothing to sync: every tender that could be compared is in sync with WABS.' : 'No tender is marked for sync.'}</p>${failedHtml}<p>${foot}</p>`;
    return html`${head}<form method="post" data-form="wabs-apply-all">
<table class="data">
  <thead><tr><th>Field</th><th>WABS</th><th>Tender</th><th>Last sync</th><th></th></tr></thead>
  <tbody>${need.map(rows)}</tbody>
</table>
<p><button type="submit">Apply</button> ${foot}</p>
</form>${failedHtml}`;
  }

  // Does wabs-sync.toml bind the journal of any workflow (SYN-0020)?
  function journalBound(m) {
    return !!(m.sync && m.sync.byWorkflow) && Array.from(m.sync.byWorkflow.values()).some(function (list) { return list.some(function (b) { return b.type === 'journal'; }); });
  }

  function renderSync(ctx) {
    if (!ctx.readOnly && !ctx.can.edit) return P.forbidden.render(ctx);
    var marked = TP.markedCount(ctx.model), mine = ctx.can.edit ? reviews.get(key(ctx)) : null;
    var body = ctx.readOnly ? html`<p class="msg error">This folder is open for reading only: nothing can be synced.</p>`
      : !WF.available(ctx) ? html`<p class="msg error">This browser can't open a second folder: use Chrome or Edge to sync with WABS.</p>`
        : html`<p>${marked} tender${marked === 1 ? ' is' : 's are'} marked for sync with WABS and not archived.
  <button type="button" data-action="wabs-all-check">Check now</button></p>
<div id="wabs-all-review" aria-live="polite">${mine ? reviewHtml(ctx, mine) : ''}</div>`;
    return html`<p><a data-back href="${R.href('tenders:list')}">‹ Back</a></p>
<div class="page-head"><h1>Sync with WABS</h1></div>
<p class="muted">The real dates of the phases bound in wabs-sync.toml come from the WABS instance each tender names. ${journalBound(ctx.model) ? 'So do the entries of the journals of its activities, as notes of the tender. ' : ''}Nothing is written until Apply; WABS is only read.</p>
${body}`;
  }

  async function wabsOf(ctx, opts) {
    try { return await WF.get(ctx, opts); } catch (e) {
      if (e && e.name === 'AbortError') return null;
      ctx.say('The WABS folder could not be opened: ' + (e && e.message ? e.message : String(e)), 'error');
      return null;
    }
  }

  // Check now: every tender marked and not archived; nothing is written.
  // @relation(SYN-0015, scope=function)
  async function check(ctx, el, ev, opts) {
    if (!canSync(ctx)) return;
    var wabs = await wabsOf(ctx, opts);
    if (!wabs) return;
    var rev = await ctx.run(function (repo) { return SS.check(repo, wabs, null); });
    if (!rev) return;
    reviews.set(key(ctx), rev);
    ctx.render();
  }
  function other(ctx, el, ev) { return check(ctx, el, ev, { choose: true }); }
  function close(ctx) { reviews.delete(key(ctx)); ctx.render(); }

  // Apply: the ticked tenders, each with its choices; the review goes whatever happens (a failure in the middle leaves
  // the written ones written: check again to see what is left).
  // @relation(SYN-0016, scope=function)
  async function apply(ctx, values) {
    var rev = reviews.get(key(ctx));
    if (!rev || !canSync(ctx)) { ctx.render(); return; }
    values = values || {};
    var picks = [];
    rev.tenders.forEach(function (e) {
      if (!applicable(e) || !own(values, 't:' + e.id)) return;
      var choices = {};
      e.rows.forEach(function (r) { if (r.verdict === 'conflict' && own(values, 'c:' + e.id + ':' + r.to)) choices[r.to] = values['c:' + e.id + ':' + r.to]; });
      picks.push({ id: e.id, choices: choices, journal: TP.entriesPick(e, values, 'j:' + e.id + ':') });
    });
    if (!picks.length) { ctx.say('Tick at least one tender to apply.', 'error'); return; }
    var unchosen = picks.some(function (p) {
      var e = rev.tenders.filter(function (x) { return x.id === p.id; })[0];
      return e.rows.some(function (r) { return r.verdict === 'conflict' && p.choices[r.to] !== 'wabs' && p.choices[r.to] !== 'keep'; });
    });
    if (unchosen) { ctx.say('Choose WABS or keep for every field in conflict of the ticked tenders.', 'error'); return; } // the review stays
    var wabs = await wabsOf(ctx);
    if (!wabs) return;
    reviews.delete(key(ctx));
    var out = await ctx.run(function (repo) { return SS.apply(repo, wabs, ctx.actor, rev, picks); });
    if (out) {
      var n = out.written.length;
      var left = picks.some(function (p) { return rev.tenders.some(function (e) { return e.id === p.id && e.rows.filter(TP.isEntry).length > p.journal.length; }); });
      ctx.done(n ? 'Synced ' + n + ' tender' + (n === 1 ? '' : 's') + ' with WABS.' + TP.importedText(picks, out.written)
        : left ? 'Nothing changed: no journal entry was ticked.' : 'Nothing to change: the ticked tenders are in sync with WABS.');
    } else ctx.render();
  }

  var sync = {
    title: function () { return 'Sync with WABS'; },
    render: renderSync,
    forms: { 'wabs-apply-all': apply },
    actions: { 'wabs-all-check': check, 'wabs-all-other': other, 'wabs-all-close': close }
  };
  return { sync: sync, reviews: reviews, reviewHtml: reviewHtml };
});
